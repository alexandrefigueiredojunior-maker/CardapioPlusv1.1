-- ==============================================================================
-- Migration 26: Configuração de Faixas de Entrega por Distância/Raio (Estilo iFood)
-- ==============================================================================

-- 1. Colunas de controle na tabela restaurantes
ALTER TABLE public.restaurantes 
  ADD COLUMN IF NOT EXISTS usar_taxa_distancia BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(10,7);

-- 2. Tabela de Faixas de Entrega
CREATE TABLE IF NOT EXISTS public.faixas_entrega (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  distancia_maxima_km NUMERIC(6,2) NOT NULL,
  taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  tempo_minimo INTEGER NOT NULL DEFAULT 20,
  tempo_maximo INTEGER NOT NULL DEFAULT 40,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger de updated_at
CREATE TRIGGER set_faixas_entrega_updated_at
  BEFORE UPDATE ON public.faixas_entrega
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_faixas_entrega_restaurante 
  ON public.faixas_entrega(restaurante_id, distancia_maxima_km);

-- 3. Habilitar RLS e criar Policies
ALTER TABLE public.faixas_entrega ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura pública de faixas de entrega" ON public.faixas_entrega;
CREATE POLICY "Leitura pública de faixas de entrega"
  ON public.faixas_entrega
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Gestão de faixas de entrega por restaurante" ON public.faixas_entrega;
CREATE POLICY "Gestão de faixas de entrega por restaurante"
  ON public.faixas_entrega
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.auth_user_id = auth.uid()
        AND (
          ue.perfil = 'super_admin'
          OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = (SELECT r.empresa_id FROM public.restaurantes r WHERE r.id = public.faixas_entrega.restaurante_id))
          OR (ue.restaurante_id = public.faixas_entrega.restaurante_id)
        )
    )
  );

-- 4. Atualizar RPC pública de criação de pedidos com cálculo e validação por distância
CREATE OR REPLACE FUNCTION public.criar_pedido_publico(
  p_dados JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_restaurante_id UUID;
  v_empresa_id UUID;
  v_cliente_id UUID;
  v_tipo_entrega VARCHAR(20);
  v_forma_pagamento VARCHAR(50);
  v_troco_para NUMERIC(10,2);
  v_observacao TEXT;
  v_mesa_numero VARCHAR(20);
  v_cliente_nome TEXT;
  v_cliente_telefone TEXT;
  v_cliente_cpf TEXT;
  v_endereco_entrega JSONB;
  v_clean_phone TEXT;
  v_taxa_entrega_padrao NUMERIC(10,2) := 0.00;
  v_usar_taxa_distancia BOOLEAN := FALSE;
  v_distancia_km NUMERIC(6,2);
  v_distancia_maxima NUMERIC(6,2);
  v_pedido_minimo NUMERIC(10,2) := 0.00;
  v_taxa_percentual_aplicada NUMERIC(5,2) := 0.00;
  v_taxa_entrega NUMERIC(10,2) := 0.00;
  v_subtotal NUMERIC(10,2) := 0.00;
  v_desconto NUMERIC(10,2) := 0.00;
  v_valor_total NUMERIC(10,2) := 0.00;
  v_cupom_codigo TEXT;
  v_cupom RECORD;
  v_numero_pedido INTEGER;
  v_codigo_pedido TEXT;
  v_pedido_id UUID;
  v_item JSONB;
  v_item_id UUID;
  v_item_subtotal NUMERIC(10,2);
  v_prod_preco NUMERIC(10,2);
  v_prod_nome TEXT;
  v_prod_disponivel BOOLEAN;
  v_adicional JSONB;
  v_adicionais_total NUMERIC(10,2);
  v_adic_preco NUMERIC(10,2);
  v_adic_disponivel BOOLEAN;
  v_adic_nome TEXT;
  v_endereco_salvar JSONB;
  v_auth_uid UUID;
BEGIN
  -- 1. Validar e obter restaurante
  IF (p_dados->>'restaurante_id') IS NULL OR (p_dados->>'restaurante_id') = '' THEN
    RAISE EXCEPTION 'restaurante_id é obrigatório';
  END IF;

  v_restaurante_id := (p_dados->>'restaurante_id')::UUID;

  SELECT 
    r.empresa_id,
    COALESCE(r.taxa_entrega_padrao, c.taxa_entrega_padrao, 0.00),
    COALESCE(r.pedido_minimo, c.pedido_minimo, 0.00),
    COALESCE(r.usar_taxa_distancia, FALSE)
  INTO 
    v_empresa_id,
    v_taxa_entrega_padrao,
    v_pedido_minimo,
    v_usar_taxa_distancia
  FROM public.restaurantes r
  LEFT JOIN public.configuracoes_empresas c ON c.empresa_id = r.empresa_id
  WHERE r.id = v_restaurante_id;

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante % não encontrado', v_restaurante_id;
  END IF;

  -- 2. Extrair dados básicos do pedido
  v_tipo_entrega := COALESCE(p_dados->>'tipo_entrega', 'delivery');
  v_forma_pagamento := COALESCE(p_dados->>'forma_pagamento', 'pix');
  v_troco_para := (p_dados->>'troco_para')::NUMERIC;
  v_observacao := TRIM(p_dados->>'observacao');
  v_mesa_numero := TRIM(p_dados->>'mesa_numero');
  v_cliente_nome := COALESCE(TRIM(p_dados->>'cliente_nome'), 'Cliente');
  v_cliente_telefone := TRIM(p_dados->>'cliente_telefone');
  v_cliente_cpf := TRIM(p_dados->>'cliente_cpf');
  v_clean_phone := regexp_replace(COALESCE(v_cliente_telefone, ''), '\D', '', 'g');
  v_auth_uid := auth.uid();

  -- Snapshot de endereço recebido
  v_endereco_entrega := p_dados->'endereco_entrega';

  -- 3. Identificar ou criar/atualizar cliente com isolamento estrito por restaurante
  IF (p_dados->>'cliente_id') IS NOT NULL AND (p_dados->>'cliente_id') <> '' THEN
    SELECT id INTO v_cliente_id
    FROM public.clientes
    WHERE id = (p_dados->>'cliente_id')::UUID
      AND restaurante_id = v_restaurante_id;
  END IF;

  IF v_cliente_id IS NULL AND v_auth_uid IS NOT NULL THEN
    SELECT id INTO v_cliente_id
    FROM public.clientes
    WHERE auth_user_id = v_auth_uid
      AND restaurante_id = v_restaurante_id;
  END IF;

  IF v_cliente_id IS NULL AND LENGTH(v_clean_phone) >= 10 THEN
    SELECT id INTO v_cliente_id
    FROM public.clientes
    WHERE restaurante_id = v_restaurante_id
      AND regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = v_clean_phone
    LIMIT 1;
  END IF;

  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (
      empresa_id,
      restaurante_id,
      auth_user_id,
      nome,
      telefone,
      cpf,
      has_password,
      pontos_saldo,
      total_pedidos,
      total_gasto
    ) VALUES (
      v_empresa_id,
      v_restaurante_id,
      v_auth_uid,
      v_cliente_nome,
      v_cliente_telefone,
      v_cliente_cpf,
      FALSE,
      0,
      0,
      0.00
    )
    RETURNING id INTO v_cliente_id;
  ELSE
    UPDATE public.clientes
    SET 
      nome = CASE WHEN v_cliente_nome <> 'Cliente' AND v_cliente_nome <> '' THEN v_cliente_nome ELSE nome END,
      telefone = COALESCE(NULLIF(v_cliente_telefone, ''), telefone),
      cpf = COALESCE(NULLIF(v_cliente_cpf, ''), cpf),
      auth_user_id = COALESCE(auth_user_id, v_auth_uid),
      updated_at = NOW()
    WHERE id = v_cliente_id;
  END IF;

  -- 4. Persistir endereço estruturado na tabela enderecos_clientes se informado no checkout
  IF v_tipo_entrega = 'delivery' AND v_endereco_entrega IS NOT NULL AND v_cliente_id IS NOT NULL THEN
    v_endereco_salvar := v_endereco_entrega;
    IF (v_endereco_salvar->>'logradouro') IS NOT NULL AND TRIM(v_endereco_salvar->>'logradouro') <> '' THEN
      IF (p_dados->>'salvar_endereco_perfil')::BOOLEAN IS TRUE OR NOT EXISTS (
        SELECT 1 FROM public.enderecos_clientes WHERE cliente_id = v_cliente_id
      ) THEN
        INSERT INTO public.enderecos_clientes (
          cliente_id,
          empresa_id,
          restaurante_id,
          logradouro,
          numero,
          complemento,
          bairro,
          cidade,
          estado,
          cep,
          ponto_referencia,
          is_padrao
        ) VALUES (
          v_cliente_id,
          v_empresa_id,
          v_restaurante_id,
          TRIM(v_endereco_salvar->>'logradouro'),
          COALESCE(TRIM(v_endereco_salvar->>'numero'), 'S/N'),
          NULLIF(TRIM(COALESCE(v_endereco_salvar->>'complemento', '')), ''),
          COALESCE(TRIM(v_endereco_salvar->>'bairro'), 'Bairro'),
          COALESCE(TRIM(v_endereco_salvar->>'cidade'), 'Cidade'),
          COALESCE(TRIM(v_endereco_salvar->>'estado'), 'UF'),
          NULLIF(TRIM(COALESCE(v_endereco_salvar->>'cep', '')), ''),
          NULLIF(TRIM(COALESCE(v_endereco_salvar->>'ponto_referencia', v_endereco_salvar->>'referencia', '')), ''),
          TRUE
        );
      END IF;
    END IF;
  END IF;

  -- 5. Validar e calcular itens do pedido
  IF p_dados->'itens' IS NULL OR jsonb_array_length(p_dados->'itens') = 0 THEN
    RAISE EXCEPTION 'O pedido deve conter ao menos 1 item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    IF (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN
      SELECT preco, status, nome
      INTO v_prod_preco, v_prod_nome, v_prod_nome
      FROM public.produtos
      WHERE id = (v_item->>'produto_id')::UUID
        AND restaurante_id = v_restaurante_id;

      IF v_prod_preco IS NULL THEN
        RAISE EXCEPTION 'Produto "%" não encontrado neste restaurante', COALESCE(v_item->>'nome_produto', 'desconhecido');
      END IF;
    ELSE
      v_prod_preco := COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00);
    END IF;

    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        IF (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN
          SELECT preco INTO v_adic_preco
          FROM public.adicionais
          WHERE id = (v_adicional->>'adicional_id')::UUID
            AND restaurante_id = v_restaurante_id;

          IF v_adic_preco IS NOT NULL THEN
            v_adicionais_total := v_adicionais_total + v_adic_preco;
          ELSE
            v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
          END IF;
        ELSE
          v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
        END IF;
      END LOOP;
    END IF;

    v_item_subtotal := (v_prod_preco + v_adicionais_total) * COALESCE((v_item->>'quantidade')::INTEGER, 1);
    v_subtotal := v_subtotal + v_item_subtotal;
  END LOOP;

  -- Validar pedido mínimo
  IF v_pedido_minimo > 0 AND v_subtotal < v_pedido_minimo THEN
    RAISE EXCEPTION 'O valor mínimo para pedidos neste restaurante é R$ %', TRIM(TO_CHAR(v_pedido_minimo, '999990.00'));
  END IF;

  -- 6. Taxa de entrega (Cálculo por distância ou taxa padrão)
  IF v_tipo_entrega = 'delivery' THEN
    IF v_usar_taxa_distancia IS TRUE AND EXISTS (SELECT 1 FROM public.faixas_entrega WHERE restaurante_id = v_restaurante_id) THEN
      v_distancia_km := (p_dados->>'distancia_km')::NUMERIC;
      
      IF v_distancia_km IS NOT NULL AND v_distancia_km >= 0 THEN
        -- Verificar limite máximo
        SELECT MAX(distancia_maxima_km) INTO v_distancia_maxima
        FROM public.faixas_entrega
        WHERE restaurante_id = v_restaurante_id;

        IF v_distancia_maxima IS NOT NULL AND v_distancia_km > v_distancia_maxima THEN
          RAISE EXCEPTION 'Este endereço está fora da área de entrega deste restaurante.';
        END IF;

        -- Buscar taxa correspondente à faixa
        SELECT taxa_entrega INTO v_taxa_entrega
        FROM public.faixas_entrega
        WHERE restaurante_id = v_restaurante_id
          AND distancia_maxima_km >= v_distancia_km
        ORDER BY distancia_maxima_km ASC
        LIMIT 1;

        IF v_taxa_entrega IS NULL THEN
          SELECT taxa_entrega INTO v_taxa_entrega
          FROM public.faixas_entrega
          WHERE restaurante_id = v_restaurante_id
          ORDER BY distancia_maxima_km DESC
          LIMIT 1;
        END IF;
      ELSE
        -- Se não informou distância, pega a primeira faixa ou padrão
        SELECT taxa_entrega INTO v_taxa_entrega
        FROM public.faixas_entrega
        WHERE restaurante_id = v_restaurante_id
        ORDER BY distancia_maxima_km ASC
        LIMIT 1;

        IF v_taxa_entrega IS NULL THEN
          v_taxa_entrega := v_taxa_entrega_padrao;
        END IF;
      END IF;
    ELSE
      v_taxa_entrega := v_taxa_entrega_padrao;
    END IF;
  ELSE
    v_taxa_entrega := 0.00;
  END IF;

  -- 7. Validar cupom de desconto
  v_cupom_codigo := NULLIF(UPPER(TRIM(COALESCE(p_dados->>'cupom_codigo', ''))), '');
  IF v_cupom_codigo IS NOT NULL THEN
    SELECT * INTO v_cupom
    FROM public.cupons
    WHERE restaurante_id = v_restaurante_id
      AND UPPER(TRIM(codigo)) = v_cupom_codigo
      AND status = 'ativo'
      AND (valido_ate IS NULL OR valido_ate >= NOW());

    IF v_cupom.id IS NOT NULL THEN
      IF v_subtotal >= COALESCE(v_cupom.valor_minimo_pedido, 0.00) THEN
        IF v_cupom.tipo_desconto = 'porcentagem' THEN
          v_desconto := ROUND((v_subtotal * (v_cupom.valor_desconto / 100.0)), 2);
        ELSE
          v_desconto := LEAST(v_cupom.valor_desconto, v_subtotal);
        END IF;
      END IF;
    END IF;
  END IF;

  -- 8. Calcular valor total final
  v_valor_total := GREATEST(0.00, v_subtotal - v_desconto + v_taxa_entrega);

  -- 9. Geração ATÔMICA e CONCORRENCY-SAFE do número do pedido por restaurante
  UPDATE public.restaurantes
  SET ultimo_numero_pedido = ultimo_numero_pedido + 1
  WHERE id = v_restaurante_id
  RETURNING ultimo_numero_pedido INTO v_numero_pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Falha ao gerar numeração: Restaurante % não encontrado', v_restaurante_id;
  END IF;

  v_codigo_pedido := '#' || LPAD(v_numero_pedido::TEXT, 4, '0');

  -- 10. Inserir pedido no banco gravando numero_pedido e codigo_pedido explicitamente
  INSERT INTO public.pedidos (
    empresa_id,
    restaurante_id,
    cliente_id,
    numero_pedido,
    codigo_pedido,
    tipo_entrega,
    status_operacional,
    forma_pagamento,
    status_pagamento,
    endereco_entrega,
    mesa_numero,
    troco_para,
    observacao,
    valor_subtotal,
    desconto,
    taxa_entrega,
    valor_total,
    taxa_percentual_aplicada,
    cupom_id
  ) VALUES (
    v_empresa_id,
    v_restaurante_id,
    v_cliente_id,
    v_numero_pedido,
    v_codigo_pedido,
    v_tipo_entrega,
    'recebido',
    v_forma_pagamento,
    CASE WHEN v_forma_pagamento = 'pix' THEN 'pendente' ELSE 'aguardando' END,
    v_endereco_entrega,
    v_mesa_numero,
    v_troco_para,
    v_observacao,
    v_subtotal,
    v_desconto,
    v_taxa_entrega,
    v_valor_total,
    v_taxa_percentual_aplicada,
    v_cupom.id
  )
  RETURNING id INTO v_pedido_id;

  -- 11. Inserir itens do pedido
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    IF (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN
      SELECT preco, nome INTO v_prod_preco, v_prod_nome
      FROM public.produtos
      WHERE id = (v_item->>'produto_id')::UUID;
    ELSE
      v_prod_preco := COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00);
      v_prod_nome := COALESCE(v_item->>'nome_produto', 'Item');
    END IF;

    INSERT INTO public.pedido_itens (
      pedido_id,
      produto_id,
      nome_produto,
      quantidade,
      preco_unitario,
      observacao
    ) VALUES (
      v_pedido_id,
      (v_item->>'produto_id')::UUID,
      COALESCE(v_item->>'nome_produto', v_prod_nome),
      COALESCE((v_item->>'quantidade')::INTEGER, 1),
      v_prod_preco,
      NULLIF(TRIM(COALESCE(v_item->>'observacao', '')), '')
    )
    RETURNING id INTO v_item_id;

    -- Inserir adicionais do item
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        IF (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN
          SELECT preco, nome INTO v_adic_preco, v_adic_nome
          FROM public.adicionais
          WHERE id = (v_adicional->>'adicional_id')::UUID;
        ELSE
          v_adic_preco := COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
          v_adic_nome := COALESCE(v_adicional->>'nome_adicional', 'Adicional');
        END IF;

        INSERT INTO public.pedido_item_adicionais (
          pedido_item_id,
          adicional_id,
          nome_adicional,
          preco
        ) VALUES (
          v_item_id,
          (v_adicional->>'adicional_id')::UUID,
          COALESCE(v_adicional->>'nome_adicional', v_adic_nome),
          COALESCE(v_adic_preco, (v_adicional->>'preco')::NUMERIC, 0.00)
        );
      END LOOP;
    END IF;
  END LOOP;

  -- 12. Atualizar estatísticas e fidelidade do cliente
  IF v_cliente_id IS NOT NULL THEN
    UPDATE public.clientes
    SET 
      total_pedidos = total_pedidos + 1,
      total_gasto = total_gasto + v_valor_total,
      pontos_saldo = pontos_saldo + FLOOR(v_subtotal)::INTEGER,
      updated_at = NOW()
    WHERE id = v_cliente_id;

    -- Registrar histórico de pontos
    IF FLOOR(v_subtotal) > 0 THEN
      INSERT INTO public.pontos_historico (
        restaurante_id,
        cliente_id,
        pedido_id,
        pontos,
        tipo,
        descricao
      ) VALUES (
        v_restaurante_id,
        v_cliente_id,
        v_pedido_id,
        FLOOR(v_subtotal)::INTEGER,
        'ganho_pedido',
        'Pontos ganhos com o pedido ' || v_codigo_pedido
      );
    END IF;
  END IF;

  -- 13. Retornar payload completo do pedido criado
  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'numero_pedido', v_numero_pedido,
    'codigo_pedido', v_codigo_pedido,
    'restaurante_id', v_restaurante_id,
    'empresa_id', v_empresa_id,
    'cliente_id', v_cliente_id,
    'tipo_entrega', v_tipo_entrega,
    'status_operacional', 'recebido',
    'status_pagamento', CASE WHEN v_forma_pagamento = 'pix' THEN 'pendente' ELSE 'aguardando' END,
    'forma_pagamento', v_forma_pagamento,
    'subtotal', v_subtotal,
    'desconto', v_desconto,
    'taxa_entrega', v_taxa_entrega,
    'valor_total', v_valor_total,
    'created_at', NOW()
  );
END;
$$;
