-- ==============================================================================
-- MIGRATION 28: PROMOÇÕES, CUPONS, FIDELIDADE, ELEGIBILIDADE E AUDITORIA
-- ==============================================================================

-- 1. Helper Function para Verificação RLS Multi-Tenant
CREATE OR REPLACE FUNCTION public.pode_acessar_restaurante(p_restaurante_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios_empresas ue
    WHERE ue.user_id = auth.uid()
    AND (
      ue.perfil = 'super_admin'
      OR (ue.perfil = 'empresa_admin' AND EXISTS (
        SELECT 1 FROM public.restaurantes r WHERE r.id = p_restaurante_id AND r.empresa_id = ue.empresa_id
      ))
      OR (ue.restaurante_id = p_restaurante_id)
    )
  );
$$;

-- 2. Atualizar public.cupons com visibilidade no cardápio
ALTER TABLE public.cupons
  ADD COLUMN IF NOT EXISTS visivel_no_cardapio BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Tabela de Elegibilidade de Cupons para Clientes Específicos
CREATE TABLE IF NOT EXISTS public.cupom_clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cupom_id UUID NOT NULL REFERENCES public.cupons(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cupom_clientes_unique UNIQUE (cupom_id, cliente_id)
);

CREATE INDEX IF NOT EXISTS idx_cupom_clientes_cupom ON public.cupom_clientes(cupom_id);
CREATE INDEX IF NOT EXISTS idx_cupom_clientes_cliente ON public.cupom_clientes(cliente_id);
CREATE INDEX IF NOT EXISTS idx_cupom_clientes_restaurante ON public.cupom_clientes(restaurante_id);

-- 4. Tabela de Promoções de Acúmulo de Valor
CREATE TABLE IF NOT EXISTS public.promocoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  descricao TEXT,
  tipo VARCHAR(50) NOT NULL DEFAULT 'acumulo_valor' CHECK (tipo IN ('acumulo_valor')),
  valor_meta NUMERIC(10,2) NOT NULL CHECK (valor_meta > 0),
  valor_beneficio NUMERIC(10,2) NOT NULL CHECK (valor_beneficio > 0),
  data_inicio TIMESTAMPTZ,
  data_fim TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado', 'encerrado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_promocoes_updated_at
  BEFORE UPDATE ON public.promocoes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_promocoes_restaurante_status ON public.promocoes(restaurante_id, status);

-- 5. Tabela de Progresso e Benefício do Cliente nas Promoções
CREATE TABLE IF NOT EXISTS public.promocao_progresso_clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promocao_id UUID NOT NULL REFERENCES public.promocoes(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  valor_acumulado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  beneficio_disponivel NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_beneficio_resgatado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT promocao_progresso_cliente_unique UNIQUE (promocao_id, cliente_id)
);

CREATE TRIGGER set_promocao_progresso_clientes_updated_at
  BEFORE UPDATE ON public.promocao_progresso_clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_promocao_progresso_cliente ON public.promocao_progresso_clientes(cliente_id);
CREATE INDEX IF NOT EXISTS idx_promocao_progresso_promocao ON public.promocao_progresso_clientes(promocao_id);
CREATE INDEX IF NOT EXISTS idx_promocao_progresso_restaurante ON public.promocao_progresso_clientes(restaurante_id);

-- 6. Configurações de Fidelidade na Tabela de Restaurantes
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS fidelidade_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pontos_por_real NUMERIC(10,2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS pontos_boas_vindas INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS regras_fidelidade TEXT;

-- 7. Ajuste de Constraints em public.pontos_historico para aceitar novos tipos
DO $$
BEGIN
  ALTER TABLE public.pontos_historico DROP CONSTRAINT IF EXISTS pontos_historico_tipo_check;
  ALTER TABLE public.pontos_historico ADD CONSTRAINT pontos_historico_tipo_check CHECK (
    tipo IN ('ganho_pedido', 'resgate_recompensa', 'bonus_boas_vindas', 'ajuste_manual', 'estorno_cancelamento', 'credito_pedido', 'bonus_manual')
  );
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

-- 8. Row Level Security (RLS)
ALTER TABLE public.cupom_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocao_progresso_clientes ENABLE ROW LEVEL SECURITY;

-- 8.1. RLS para cupom_clientes
DROP POLICY IF EXISTS "Gestão de cupom_clientes por membros do restaurante" ON public.cupom_clientes;
CREATE POLICY "Gestão de cupom_clientes por membros do restaurante"
  ON public.cupom_clientes
  FOR ALL
  TO authenticated
  USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura de cupom_clientes para checagem publica" ON public.cupom_clientes;
CREATE POLICY "Leitura de cupom_clientes para checagem publica"
  ON public.cupom_clientes
  FOR SELECT
  TO public
  USING (TRUE);

-- 8.2. RLS para promocoes
DROP POLICY IF EXISTS "Leitura publica de promocoes ativas" ON public.promocoes;
CREATE POLICY "Leitura publica de promocoes ativas"
  ON public.promocoes
  FOR SELECT
  TO public
  USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de promocoes por membros do restaurante" ON public.promocoes;
CREATE POLICY "Gestão de promocoes por membros do restaurante"
  ON public.promocoes
  FOR ALL
  TO authenticated
  USING (public.pode_acessar_restaurante(restaurante_id));

-- 8.3. RLS para promocao_progresso_clientes
DROP POLICY IF EXISTS "Leitura publica de progresso de promocoes" ON public.promocao_progresso_clientes;
CREATE POLICY "Leitura publica de progresso de promocoes"
  ON public.promocao_progresso_clientes
  FOR SELECT
  TO public
  USING (TRUE);

DROP POLICY IF EXISTS "Gestão de progresso de promocoes por membros do restaurante" ON public.promocao_progresso_clientes;
CREATE POLICY "Gestão de progresso de promocoes por membros do restaurante"
  ON public.promocao_progresso_clientes
  FOR ALL
  TO authenticated
  USING (public.pode_acessar_restaurante(restaurante_id));

-- 9. RPC de Cancelamento Transacional de Pedido com Estorno de Pontos e Cupons
CREATE OR REPLACE FUNCTION public.cancelar_pedido_admin(
  p_pedido_id UUID,
  p_motivo TEXT DEFAULT 'Cancelado pelo estabelecimento'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pedido RECORD;
  v_pontos_ganhos INTEGER := 0;
  v_subtotal NUMERIC(10,2);
  v_valor_total NUMERIC(10,2);
  v_promocao RECORD;
BEGIN
  -- 1. Buscar pedido
  SELECT * INTO v_pedido
  FROM public.pedidos
  WHERE id = p_pedido_id;

  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'Pedido % não encontrado', p_pedido_id;
  END IF;

  IF v_pedido.status_operacional = 'cancelado' OR v_pedido.status = 'cancelado' THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Pedido já estava cancelado',
      'pedido_id', p_pedido_id
    );
  END IF;

  -- 2. Atualizar status do pedido
  UPDATE public.pedidos
  SET 
    status = 'cancelado',
    status_operacional = 'cancelado',
    motivo_cancelamento = COALESCE(NULLIF(TRIM(p_motivo), ''), 'Cancelado pelo estabelecimento'),
    updated_at = NOW()
  WHERE id = p_pedido_id;

  -- 3. Identificar pontos creditados por este pedido em pontos_historico
  SELECT COALESCE(SUM(pontos), 0) INTO v_pontos_ganhos
  FROM public.pontos_historico
  WHERE pedido_id = p_pedido_id AND tipo = 'ganho_pedido';

  -- 4. Realizar estorno de pontos se houver
  IF v_pontos_ganhos > 0 AND v_pedido.cliente_id IS NOT NULL THEN
    -- Registrar débito de estorno
    INSERT INTO public.pontos_historico (
      restaurante_id,
      cliente_id,
      pedido_id,
      pontos,
      tipo,
      descricao
    ) VALUES (
      v_pedido.restaurante_id,
      v_pedido.cliente_id,
      p_pedido_id,
      -v_pontos_ganhos,
      'estorno_cancelamento',
      'Estorno de ' || v_pontos_ganhos || ' pontos pelo cancelamento do pedido ' || COALESCE(v_pedido.codigo_pedido, '#' || v_pedido.numero_pedido)
    );

    -- Atualizar saldo do cliente e total gasto
    UPDATE public.clientes
    SET 
      pontos_saldo = GREATEST(0, pontos_saldo - v_pontos_ganhos),
      total_pedidos = GREATEST(0, total_pedidos - 1),
      total_gasto = GREATEST(0.00, total_gasto - COALESCE(v_pedido.valor_total, 0.00)),
      updated_at = NOW()
    WHERE id = v_pedido.cliente_id;
  ELSIF v_pedido.cliente_id IS NOT NULL THEN
    UPDATE public.clientes
    SET 
      total_pedidos = GREATEST(0, total_pedidos - 1),
      total_gasto = GREATEST(0.00, total_gasto - COALESCE(v_pedido.valor_total, 0.00)),
      updated_at = NOW()
    WHERE id = v_pedido.cliente_id;
  END IF;

  -- 5. Liberar uso de cupom caso tenha sido registrado
  DELETE FROM public.cupons_usos
  WHERE pedido_id = p_pedido_id;

  -- 6. Ajustar progresso das promoções de acúmulo
  IF v_pedido.cliente_id IS NOT NULL AND v_pedido.valor_subtotal > 0 THEN
    UPDATE public.promocao_progresso_clientes
    SET 
      valor_acumulado = GREATEST(0.00, valor_acumulado - v_pedido.valor_subtotal),
      updated_at = NOW()
    WHERE cliente_id = v_pedido.cliente_id AND restaurante_id = v_pedido.restaurante_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'pedido_id', p_pedido_id,
    'pontos_estornados', v_pontos_ganhos,
    'mensagem', 'Pedido cancelado e benefícios estornados com sucesso'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancelar_pedido_admin(UUID, TEXT) TO authenticated, service_role;

-- 10. Atualizar RPC criar_pedido_publico com validação de elegibilidade, concorrência e fidelidade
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
  v_cupom_usos_total INTEGER := 0;
  v_cupom_usos_cliente INTEGER := 0;
  v_cupom_tem_clientes_especificos BOOLEAN := FALSE;
  v_cliente_elegivel BOOLEAN := FALSE;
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
  v_is_novo_cliente BOOLEAN := FALSE;
  -- Fidelidade e Promoções
  v_fidelidade_ativa BOOLEAN := FALSE;
  v_pontos_por_real NUMERIC(10,2) := 1.00;
  v_pontos_boas_vindas INTEGER := 0;
  v_pontos_ganhos INTEGER := 0;
  v_promocao RECORD;
  v_novo_acumulado NUMERIC(10,2);
  v_ciclos_meta INTEGER;
  v_beneficio_a_liberar NUMERIC(10,2);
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
    COALESCE(r.usar_taxa_distancia, FALSE),
    COALESCE(r.fidelidade_ativa, FALSE),
    COALESCE(r.pontos_por_real, 1.00),
    COALESCE(r.pontos_boas_vindas, 0)
  INTO 
    v_empresa_id,
    v_taxa_entrega_padrao,
    v_pedido_minimo,
    v_usar_taxa_distancia,
    v_fidelidade_ativa,
    v_pontos_por_real,
    v_pontos_boas_vindas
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
    v_is_novo_cliente := TRUE;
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
        SELECT MAX(distancia_maxima_km) INTO v_distancia_maxima
        FROM public.faixas_entrega
        WHERE restaurante_id = v_restaurante_id;

        IF v_distancia_maxima IS NOT NULL AND v_distancia_km > v_distancia_maxima THEN
          RAISE EXCEPTION 'Este endereço está fora da área de entrega deste restaurante.';
        END IF;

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

  -- 7. Validar cupom de desconto com ELEGIBILIDADE e CONCORRÊNCIA SEGURA
  v_cupom_codigo := NULLIF(UPPER(TRIM(COALESCE(p_dados->>'cupom_codigo', ''))), '');
  IF v_cupom_codigo IS NOT NULL THEN
    -- Lock no cupom para prevenir race conditions em limites de uso
    SELECT * INTO v_cupom
    FROM public.cupons
    WHERE restaurante_id = v_restaurante_id
      AND UPPER(TRIM(codigo)) = v_cupom_codigo
      AND status = 'ativo'
      AND (valido_ate IS NULL OR valido_ate >= NOW())
    FOR UPDATE;

    IF v_cupom.id IS NULL THEN
      RAISE EXCEPTION 'Cupom "%" não encontrado ou expirado.', v_cupom_codigo;
    END IF;

    -- Validar valor mínimo do pedido
    IF v_subtotal < COALESCE(v_cupom.valor_minimo_pedido, 0.00) THEN
      RAISE EXCEPTION 'O valor mínimo do pedido para utilizar o cupom % é R$ %', 
        v_cupom_codigo, TRIM(TO_CHAR(v_cupom.valor_minimo_pedido, '999990.00'));
    END IF;

    -- Validar elegibilidade de clientes específicos
    SELECT EXISTS (
      SELECT 1 FROM public.cupom_clientes WHERE cupom_id = v_cupom.id
    ) INTO v_cupom_tem_clientes_especificos;

    IF v_cupom_tem_clientes_especificos IS TRUE THEN
      SELECT EXISTS (
        SELECT 1 FROM public.cupom_clientes 
        WHERE cupom_id = v_cupom.id AND cliente_id = v_cliente_id
      ) INTO v_cliente_elegivel;

      IF v_cliente_elegivel IS FALSE THEN
        RAISE EXCEPTION 'Este cupom não está disponível para você.';
      END IF;
    END IF;

    -- Validar limite de uso total
    IF v_cupom.limite_uso_total IS NOT NULL AND v_cupom.limite_uso_total > 0 THEN
      SELECT COUNT(*) INTO v_cupom_usos_total
      FROM public.cupons_usos
      WHERE cupom_id = v_cupom.id;

      IF v_cupom_usos_total >= v_cupom.limite_uso_total THEN
        RAISE EXCEPTION 'O limite total de utilizações do cupom % foi atingido.', v_cupom_codigo;
      END IF;
    END IF;

    -- Validar limite de uso por cliente
    IF v_cupom.limite_uso_por_cliente IS NOT NULL AND v_cupom.limite_uso_por_cliente > 0 THEN
      SELECT COUNT(*) INTO v_cupom_usos_cliente
      FROM public.cupons_usos
      WHERE cupom_id = v_cupom.id AND cliente_id = v_cliente_id;

      IF v_cupom_usos_cliente >= v_cupom.limite_uso_por_cliente THEN
        RAISE EXCEPTION 'Você já atingiu o limite de utilizações para o cupom %.', v_cupom_codigo;
      END IF;
    END IF;

    -- Calcular desconto do cupom
    IF v_cupom.tipo_desconto = 'porcentagem' THEN
      v_desconto := ROUND((v_subtotal * (v_cupom.valor_desconto / 100.0)), 2);
    ELSE
      v_desconto := LEAST(v_cupom.valor_desconto, v_subtotal);
    END IF;
  END IF;

  -- 7.1. Somar desconto de recompensa de fidelidade resgatada ou desconto direto enviado
  IF (p_dados->>'valor_desconto') IS NOT NULL OR (p_dados->>'desconto') IS NOT NULL THEN
    v_desconto := GREATEST(v_desconto, COALESCE((p_dados->>'valor_desconto')::NUMERIC, (p_dados->>'desconto')::NUMERIC, 0.00));
  END IF;

  -- Recompensa de frete grátis zera a taxa de entrega
  IF (p_dados->>'recompensa_tipo') = 'frete_gratis' THEN
    v_taxa_entrega := 0.00;
  END IF;

  v_desconto := LEAST(v_desconto, v_subtotal);

  -- 8. Calcular valor total final
  v_valor_total := GREATEST(0.00, v_subtotal - v_desconto + v_taxa_entrega);

  -- 9. Geração ATÔMICA do número do pedido por restaurante
  UPDATE public.restaurantes
  SET ultimo_numero_pedido = ultimo_numero_pedido + 1
  WHERE id = v_restaurante_id
  RETURNING ultimo_numero_pedido INTO v_numero_pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Falha ao gerar numeração: Restaurante % não encontrado', v_restaurante_id;
  END IF;

  v_codigo_pedido := '#' || LPAD(v_numero_pedido::TEXT, 4, '0');

  -- 10. Inserir pedido no banco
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

  -- Registrar uso do cupom em cupons_usos
  IF v_cupom.id IS NOT NULL AND v_desconto > 0 THEN
    INSERT INTO public.cupons_usos (
      cupom_id,
      restaurante_id,
      cliente_id,
      pedido_id,
      valor_desconto_aplicado
    ) VALUES (
      v_cupom.id,
      v_restaurante_id,
      v_cliente_id,
      v_pedido_id,
      v_desconto
    );
  END IF;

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

  -- 12. Atualizar estatísticas, fidelidade e promoções do cliente
  IF v_cliente_id IS NOT NULL THEN
    -- Bônus de boas-vindas para novo cliente caso a fidelidade esteja ativa
    IF v_is_novo_cliente IS TRUE AND v_fidelidade_ativa IS TRUE AND v_pontos_boas_vindas > 0 THEN
      INSERT INTO public.pontos_historico (
        restaurante_id,
        cliente_id,
        pontos,
        tipo,
        descricao
      ) VALUES (
        v_restaurante_id,
        v_cliente_id,
        v_pontos_boas_vindas,
        'bonus_boas_vindas',
        'Bônus de boas-vindas pelo cadastro'
      );
    END IF;

    -- Calcular pontos pelo pedido atual
    IF v_fidelidade_ativa IS TRUE AND v_subtotal > 0 THEN
      v_pontos_ganhos := FLOOR(v_subtotal * v_pontos_por_real)::INTEGER;
      
      IF v_pontos_ganhos > 0 THEN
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
          v_pontos_ganhos,
          'ganho_pedido',
          'Pontos ganhos com o pedido ' || v_codigo_pedido
        );
      END IF;
    END IF;

    -- Atualizar saldo de pontos e totais do cliente
    UPDATE public.clientes
    SET 
      total_pedidos = total_pedidos + 1,
      total_gasto = total_gasto + v_valor_total,
      pontos_saldo = pontos_saldo + v_pontos_ganhos + (CASE WHEN v_is_novo_cliente IS TRUE AND v_fidelidade_ativa IS TRUE THEN v_pontos_boas_vindas ELSE 0 END),
      updated_at = NOW()
    WHERE id = v_cliente_id;

    -- 12.1. Processar promoções de acúmulo de valor vigentes
    FOR v_promocao IN
      SELECT * FROM public.promocoes
      WHERE restaurante_id = v_restaurante_id
        AND status = 'ativo'
        AND tipo = 'acumulo_valor'
        AND (data_inicio IS NULL OR data_inicio <= NOW())
        AND (data_fim IS NULL OR data_fim >= NOW())
    LOOP
      -- Inserir ou atualizar registro de progresso do cliente
      INSERT INTO public.promocao_progresso_clientes (
        promocao_id,
        cliente_id,
        restaurante_id,
        valor_acumulado,
        beneficio_disponivel,
        total_beneficio_resgatado
      ) VALUES (
        v_promocao.id,
        v_cliente_id,
        v_restaurante_id,
        v_subtotal,
        CASE WHEN v_subtotal >= v_promocao.valor_meta THEN FLOOR(v_subtotal / v_promocao.valor_meta) * v_promocao.valor_beneficio ELSE 0.00 END,
        0.00
      )
      ON CONFLICT (promocao_id, cliente_id)
      DO UPDATE SET
        valor_acumulado = public.promocao_progresso_clientes.valor_acumulado + v_subtotal,
        beneficio_disponivel = public.promocao_progresso_clientes.beneficio_disponivel + 
          (FLOOR((public.promocao_progresso_clientes.valor_acumulado + v_subtotal) / v_promocao.valor_meta) - 
           FLOOR(public.promocao_progresso_clientes.valor_acumulado / v_promocao.valor_meta)) * v_promocao.valor_beneficio,
        updated_at = NOW();
    END LOOP;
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
    'pontos_ganhos', v_pontos_ganhos,
    'created_at', NOW()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_pedido_publico(JSONB) TO anon, authenticated, service_role;

-- 14. Função para garantir atualização atômica de desconto e total em caso de recompensa
CREATE OR REPLACE FUNCTION public.aplicar_desconto_recompensa_pedido(
  p_pedido_id UUID,
  p_desconto NUMERIC(10,2),
  p_recompensa_titulo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ped RECORD;
  v_novo_tot NUMERIC(10,2);
  v_obs TEXT;
BEGIN
  SELECT * INTO v_ped FROM public.pedidos WHERE id = p_pedido_id FOR UPDATE;
  IF v_ped.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pedido não encontrado');
  END IF;

  v_novo_tot := GREATEST(0.00, COALESCE(v_ped.valor_subtotal, 0.00) - p_desconto + COALESCE(v_ped.taxa_entrega, 0.00));
  v_obs := COALESCE(v_ped.observacao, '');
  IF p_recompensa_titulo IS NOT NULL AND v_obs NOT LIKE '%' || p_recompensa_titulo || '%' THEN
    v_obs := TRIM('[Recompensa: ' || p_recompensa_titulo || ' (-R$ ' || p_desconto::TEXT || ')] ' || v_obs);
  END IF;

  UPDATE public.pedidos
  SET 
    desconto = p_desconto,
    valor_desconto = p_desconto,
    valor_total = v_novo_tot,
    observacao = v_obs,
    updated_at = NOW()
  WHERE id = p_pedido_id;

  RETURN jsonb_build_object('success', true, 'valor_total', v_novo_tot, 'valor_desconto', p_desconto);
END;
$$;

GRANT EXECUTE ON FUNCTION public.aplicar_desconto_recompensa_pedido(UUID, NUMERIC, TEXT) TO anon, authenticated, service_role;
