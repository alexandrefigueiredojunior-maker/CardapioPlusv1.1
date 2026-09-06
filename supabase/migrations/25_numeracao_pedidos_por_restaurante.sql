-- ==============================================================================
-- Migration 25: Numeração de Pedidos Sequencial e Independente por Restaurante
-- ==============================================================================

-- 1. Adicionar coluna contadora atômica na tabela restaurantes
ALTER TABLE public.restaurantes 
  ADD COLUMN IF NOT EXISTS ultimo_numero_pedido INTEGER NOT NULL DEFAULT 0;

-- 2. Garantir existência das colunas numero_pedido e codigo_pedido na tabela pedidos
ALTER TABLE public.pedidos 
  ADD COLUMN IF NOT EXISTS numero_pedido INTEGER;

ALTER TABLE public.pedidos 
  ADD COLUMN IF NOT EXISTS codigo_pedido VARCHAR(20);

CREATE INDEX IF NOT EXISTS idx_pedidos_restaurante_numero 
  ON public.pedidos(restaurante_id, numero_pedido);

-- 3. Backfill ordenado dos pedidos antigos por restaurante (created_at ASC, id ASC)
WITH pedidos_ordenados AS (
  SELECT 
    id, 
    restaurante_id,
    ROW_NUMBER() OVER (
      PARTITION BY restaurante_id 
      ORDER BY created_at ASC, id ASC
    ) AS seq_num
  FROM public.pedidos
)
UPDATE public.pedidos p
SET 
  numero_pedido = po.seq_num,
  codigo_pedido = '#' || LPAD(po.seq_num::TEXT, 4, '0')
FROM pedidos_ordenados po
WHERE p.id = po.id;

-- 4. Sincronizar o contador ultimo_numero_pedido para cada restaurante
UPDATE public.restaurantes r
SET ultimo_numero_pedido = COALESCE(
  (SELECT MAX(p.numero_pedido) FROM public.pedidos p WHERE p.restaurante_id = r.id),
  0
);

-- 5. Atualizar RPC pública de criação de pedidos com geração atômica e segura contra concorrência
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
    COALESCE(c.taxa_entrega_padrao, 0.00),
    COALESCE(c.pedido_minimo, 0.00)
  INTO 
    v_empresa_id,
    v_taxa_entrega_padrao,
    v_pedido_minimo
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
      SELECT preco, disponivel, nome
      INTO v_prod_preco, v_prod_disponivel, v_prod_nome
      FROM public.produtos
      WHERE id = (v_item->>'produto_id')::UUID
        AND restaurante_id = v_restaurante_id;

      IF v_prod_preco IS NULL THEN
        RAISE EXCEPTION 'Produto "%" não encontrado neste restaurante', COALESCE(v_item->>'nome_produto', 'desconhecido');
      END IF;

      IF NOT v_prod_disponivel THEN
        RAISE EXCEPTION 'O produto "%" está indisponível no momento', v_prod_nome;
      END IF;
    ELSE
      v_prod_preco := COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00);
    END IF;

    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        IF (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN
          SELECT preco, disponivel, nome
          INTO v_adic_preco, v_adic_disponivel, v_adic_nome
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

  -- 6. Taxa de entrega
  IF v_tipo_entrega = 'delivery' THEN
    v_taxa_entrega := v_taxa_entrega_padrao;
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

  -- 11. Inserir itens e adicionais do pedido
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

    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
      END LOOP;
    END IF;

    v_item_subtotal := (v_prod_preco + v_adicionais_total) * COALESCE((v_item->>'quantidade')::INTEGER, 1);

    INSERT INTO public.pedido_itens (
      pedido_id,
      produto_id,
      nome_produto,
      quantidade,
      preco_unitario,
      valor_total,
      observacao
    ) VALUES (
      v_pedido_id,
      CASE WHEN (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN (v_item->>'produto_id')::UUID ELSE NULL END,
      COALESCE(v_item->>'nome_produto', v_prod_nome),
      COALESCE((v_item->>'quantidade')::INTEGER, 1),
      v_prod_preco,
      v_item_subtotal,
      NULLIF(TRIM(COALESCE(v_item->>'observacao', '')), '')
    )
    RETURNING id INTO v_item_id;

    -- Inserir adicionais deste item
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        INSERT INTO public.pedido_item_adicionais (
          pedido_item_id,
          adicional_id,
          nome_adicional,
          preco
        ) VALUES (
          v_item_id,
          CASE WHEN (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN (v_adicional->>'adicional_id')::UUID ELSE NULL END,
          COALESCE(v_adicional->>'nome_adicional', 'Adicional'),
          COALESCE((v_adicional->>'preco')::NUMERIC, 0.00)
        );
      END LOOP;
    END IF;
  END LOOP;

  -- 12. Atualizar métricas do cliente
  UPDATE public.clientes
  SET total_pedidos = COALESCE(total_pedidos, 0) + 1,
      total_gasto = COALESCE(total_gasto, 0.00) + v_valor_total,
      updated_at = NOW()
  WHERE id = v_cliente_id;

  -- Retornar resultado estruturado para o frontend
  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'numero_pedido', v_numero_pedido,
    'codigo_pedido', v_codigo_pedido,
    'numero_formatado', v_codigo_pedido,
    'status_operacional', 'recebido',
    'tipo_entrega', v_tipo_entrega,
    'valor_subtotal', v_subtotal,
    'desconto', v_desconto,
    'taxa_entrega', v_taxa_entrega,
    'valor_total', v_valor_total,
    'forma_pagamento', v_forma_pagamento,
    'cliente_id', v_cliente_id,
    'cliente_nome', v_cliente_nome,
    'cliente_telefone', v_cliente_telefone,
    'endereco_entrega', v_endereco_entrega
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_pedido_publico(JSONB) TO anon, authenticated, service_role;

-- 6. Atualizar RPC consultar_pedidos_cliente_publico para retornar a numeração oficial sem COALESCE(..., 1)
CREATE OR REPLACE FUNCTION public.consultar_pedidos_cliente_publico(
  p_restaurante_id UUID,
  p_telefone TEXT DEFAULT NULL,
  p_cliente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID;
  v_target_cliente_id UUID := NULL;
  v_clean_phone TEXT := '';
  v_result JSONB;
BEGIN
  -- Validação obrigatória: restaurante_id
  IF p_restaurante_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Prioridade 1: Cliente autenticado via Supabase Auth
  v_auth_uid := auth.uid();
  IF v_auth_uid IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE auth_user_id = v_auth_uid
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- Prioridade 2: cliente_id fornecido e pertencente a este restaurante
  IF v_target_cliente_id IS NULL AND p_cliente_id IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE id = p_cliente_id
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- Prioridade 3: Identificação por telefone deste restaurante
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');

  IF v_target_cliente_id IS NULL AND LENGTH(v_clean_phone) >= 10 THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE restaurante_id = p_restaurante_id
      AND regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = v_clean_phone
    LIMIT 1;
  END IF;

  -- Se não localizou nenhum cliente nem possui telefone válido, encerra com lista vazia []
  IF v_target_cliente_id IS NULL AND (v_clean_phone = '' OR LENGTH(v_clean_phone) < 10) THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Consulta de pedidos com isolamento estrito por restaurante_id e formatação correta
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'codigo_pedido', COALESCE(
          p.codigo_pedido,
          CASE WHEN p.numero_pedido IS NOT NULL THEN '#' || LPAD(p.numero_pedido::TEXT, 4, '0') ELSE NULL END
        ),
        'numero_pedido', p.numero_pedido,
        'numero_sequencial', p.numero_sequencial,
        'restaurante_id', p.restaurante_id,
        'empresa_id', p.empresa_id,
        'cliente_id', p.cliente_id,
        'cliente_nome', COALESCE(c.nome, p.cliente_nome, 'Cliente'),
        'cliente_telefone', COALESCE(c.telefone, p.cliente_telefone, v_clean_phone),
        'tipo_entrega', p.tipo_entrega,
        'status', p.status,
        'status_operacional', COALESCE(p.status_operacional, p.status, 'recebido'),
        'mesa_numero', p.mesa_numero,
        'endereco_entrega', p.endereco_entrega,
        'valor_subtotal', p.valor_subtotal,
        'valor_desconto', COALESCE(p.valor_desconto, p.desconto, 0.00),
        'desconto', COALESCE(p.desconto, p.valor_desconto, 0.00),
        'taxa_entrega', COALESCE(p.taxa_entrega, 0.00),
        'valor_total', p.valor_total,
        'forma_pagamento', p.forma_pagamento,
        'status_pagamento', p.status_pagamento,
        'troco_para', p.troco_para,
        'observacao', p.observacao,
        'motivo_cancelamento', p.motivo_cancelamento,
        'horario_saida_entrega', p.horario_saida_entrega,
        'data_conclusao', p.data_conclusao,
        'created_at', p.created_at,
        'updated_at', p.updated_at,
        'itens', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', pi.id,
                'produto_id', pi.produto_id,
                'nome_produto', pi.nome_produto,
                'quantidade', pi.quantidade,
                'preco_unitario', pi.preco_unitario,
                'valor_total', pi.valor_total,
                'observacao', pi.observacao,
                'adicionais', (
                  SELECT COALESCE(
                    jsonb_agg(
                      jsonb_build_object(
                        'id', pia.id,
                        'nome_adicional', pia.nome_adicional,
                        'preco', pia.preco
                      )
                    ),
                    '[]'::jsonb
                  )
                  FROM public.pedido_item_adicionais pia
                  WHERE pia.pedido_item_id = pi.id
                )
              )
            ),
            '[]'::jsonb
          )
          FROM public.pedido_itens pi
          WHERE pi.pedido_id = p.id
        )
      )
      ORDER BY p.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM public.pedidos p
  LEFT JOIN public.clientes c ON c.id = p.cliente_id
  WHERE p.restaurante_id = p_restaurante_id
    AND (
      (v_target_cliente_id IS NOT NULL AND p.cliente_id = v_target_cliente_id)
      OR (v_clean_phone <> '' AND regexp_replace(COALESCE(c.telefone, p.cliente_telefone, ''), '\D', '', 'g') = v_clean_phone)
    );

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consultar_pedidos_cliente_publico(UUID, TEXT, UUID) TO anon, authenticated, service_role;
