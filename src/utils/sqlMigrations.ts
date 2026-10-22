/**
 * Script SQL completo e idempotente para habilitar Cupons, Fidelidade e Promoções no Supabase.
 */
export const PROMOCOES_FIDELIDADE_SQL = `-- ==============================================================================
-- MIGRAÇÃO: CUPONS, FIDELIDADE, RECOMPENSAS E PROMOÇÕES (IDEMPOTENTE)
-- Cole e execute este script no SQL Editor do Supabase do seu projeto.
-- ==============================================================================

-- 1. Helper function para verificação de acesso multi-tenant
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

-- 2. Atualizar tabela de restaurantes com configurações de fidelidade
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS fidelidade_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pontos_por_real NUMERIC(10,2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS pontos_boas_vindas INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS regras_fidelidade TEXT;

-- 3. Atualizar tabela de clientes para fidelidade
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS pontos_saldo INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pedidos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_gasto NUMERIC(10,2) NOT NULL DEFAULT 0.00;

-- 4. Tabela de Cupons de Desconto
CREATE TABLE IF NOT EXISTS public.cupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  codigo VARCHAR(50) NOT NULL,
  descricao TEXT,
  tipo_desconto VARCHAR(20) NOT NULL DEFAULT 'porcentagem' CHECK (tipo_desconto IN ('porcentagem', 'fixo')),
  valor_desconto NUMERIC(10,2) NOT NULL,
  valor_minimo_pedido NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  limite_uso_total INTEGER,
  limite_uso_por_cliente INTEGER NOT NULL DEFAULT 1,
  valido_ate TIMESTAMPTZ,
  visivel_no_cardapio BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cupons_restaurante_codigo_unique UNIQUE (restaurante_id, codigo)
);

CREATE INDEX IF NOT EXISTS idx_cupons_restaurante_id ON public.cupons(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_cupons_codigo ON public.cupons(codigo);
CREATE INDEX IF NOT EXISTS idx_cupons_status ON public.cupons(status);

-- 5. Tabela de Registro de Uso de Cupons
CREATE TABLE IF NOT EXISTS public.cupons_usos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cupom_id UUID NOT NULL REFERENCES public.cupons(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  valor_desconto_aplicado NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cupons_usos_cupom_id ON public.cupons_usos(cupom_id);
CREATE INDEX IF NOT EXISTS idx_cupons_usos_cliente ON public.cupons_usos(restaurante_id, cliente_id);

-- 6. Tabela de Elegibilidade de Cupons para Clientes Específicos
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

-- 7. Tabela de Histórico e Extrato de Pontos
CREATE TABLE IF NOT EXISTS public.pontos_historico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  pontos INTEGER NOT NULL,
  tipo VARCHAR(30) NOT NULL DEFAULT 'ganho_pedido',
  descricao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pontos_historico_cliente ON public.pontos_historico(restaurante_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_pontos_historico_pedido ON public.pontos_historico(pedido_id);

-- 8. Tabela de Recompensas de Fidelidade
CREATE TABLE IF NOT EXISTS public.recompensas_fidelidade (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  titulo VARCHAR(255) NOT NULL,
  descricao TEXT,
  pontos_necessarios INTEGER NOT NULL,
  tipo VARCHAR(50) NOT NULL DEFAULT 'desconto_reais',
  valor_desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recompensas_fidelidade_restaurante ON public.recompensas_fidelidade(restaurante_id);

-- 9. Tabela de Promoções de Acúmulo de Valor
CREATE TABLE IF NOT EXISTS public.promocoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  descricao TEXT,
  tipo VARCHAR(50) NOT NULL DEFAULT 'acumulo_valor',
  valor_meta NUMERIC(10,2) NOT NULL,
  valor_beneficio NUMERIC(10,2) NOT NULL,
  data_inicio TIMESTAMPTZ,
  data_fim TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado', 'encerrado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promocoes_restaurante_status ON public.promocoes(restaurante_id, status);

-- 10. Tabela de Progresso do Cliente nas Promoções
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

CREATE INDEX IF NOT EXISTS idx_promocao_progresso_cliente ON public.promocao_progresso_clientes(cliente_id);
CREATE INDEX IF NOT EXISTS idx_promocao_progresso_promocao ON public.promocao_progresso_clientes(promocao_id);
CREATE INDEX IF NOT EXISTS idx_promocao_progresso_restaurante ON public.promocao_progresso_clientes(restaurante_id);

-- 11. Habilitar Row Level Security (RLS)
ALTER TABLE public.cupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupons_usos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupom_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pontos_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recompensas_fidelidade ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocao_progresso_clientes ENABLE ROW LEVEL SECURITY;

-- 12. Políticas RLS
DROP POLICY IF EXISTS "Leitura pública de cupons ativos" ON public.cupons;
CREATE POLICY "Leitura pública de cupons ativos" ON public.cupons FOR SELECT TO public USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de cupons por membros do restaurante" ON public.cupons;
CREATE POLICY "Gestão de cupons por membros do restaurante" ON public.cupons FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura de cupons_usos autenticados" ON public.cupons_usos;
CREATE POLICY "Leitura de cupons_usos autenticados" ON public.cupons_usos FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura pública de cupons_usos para validação" ON public.cupons_usos;
CREATE POLICY "Leitura pública de cupons_usos para validação" ON public.cupons_usos FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Gestão de cupom_clientes por membros do restaurante" ON public.cupom_clientes;
CREATE POLICY "Gestão de cupom_clientes por membros do restaurante" ON public.cupom_clientes FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura de cupom_clientes para checagem pública" ON public.cupom_clientes;
CREATE POLICY "Leitura de cupom_clientes para checagem pública" ON public.cupom_clientes FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Leitura de pontos_historico por membros do restaurante" ON public.pontos_historico;
CREATE POLICY "Leitura de pontos_historico por membros do restaurante" ON public.pontos_historico FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura de pontos_historico pública do cliente" ON public.pontos_historico;
CREATE POLICY "Leitura de pontos_historico pública do cliente" ON public.pontos_historico FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Leitura pública de recompensas ativas" ON public.recompensas_fidelidade;
CREATE POLICY "Leitura pública de recompensas ativas" ON public.recompensas_fidelidade FOR SELECT TO public USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de recompensas por membros do restaurante" ON public.recompensas_fidelidade;
CREATE POLICY "Gestão de recompensas por membros do restaurante" ON public.recompensas_fidelidade FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura pública de promocoes ativas" ON public.promocoes;
CREATE POLICY "Leitura pública de promocoes ativas" ON public.promocoes FOR SELECT TO public USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de promocoes por membros do restaurante" ON public.promocoes;
CREATE POLICY "Gestão de promocoes por membros do restaurante" ON public.promocoes FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));

DROP POLICY IF EXISTS "Leitura pública de progresso de promoções" ON public.promocao_progresso_clientes;
CREATE POLICY "Leitura pública de progresso de promoções" ON public.promocao_progresso_clientes FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Gestão de progresso de promoções por membros do restaurante" ON public.promocao_progresso_clientes;
CREATE POLICY "Gestão de progresso de promoções por membros do restaurante" ON public.promocao_progresso_clientes FOR ALL TO authenticated USING (public.pode_acessar_restaurante(restaurante_id));
`;

/**
 * Script SQL focado na atualização das RPCs de fidelidade e crédito retroativo de pontos no Supabase.
 */
export const FIDELIDADE_ATUALIZACAO_RPC_SQL = `-- ==============================================================================
-- CORREÇÃO E ATIVAÇÃO COMPLETA DO PROGRAMA DE PONTOS DE FIDELIDADE (SUPABASE)
-- Execute este script no SQL Editor do Supabase do seu projeto.
-- ==============================================================================

-- 0. Garantir colunas de identificação e numeração de pedidos na tabela pedidos e restaurantes
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS ultimo_numero_pedido INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS numero_pedido INTEGER,
  ADD COLUMN IF NOT EXISTS codigo_pedido VARCHAR(20);

-- 1. Garantir colunas necessárias na tabela restaurantes
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS fidelidade_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pontos_por_real NUMERIC(10,2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS pontos_boas_vindas INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS regras_fidelidade TEXT;

-- 2. Garantir colunas necessárias na tabela clientes
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS pontos_saldo INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pedidos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_gasto NUMERIC(10,2) NOT NULL DEFAULT 0.00;

-- 3. Garantir tabela de histórico de pontos
CREATE TABLE IF NOT EXISTS public.pontos_historico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  pontos INTEGER NOT NULL,
  tipo VARCHAR(30) NOT NULL DEFAULT 'ganho_pedido',
  descricao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pontos_historico_cliente ON public.pontos_historico(restaurante_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_pontos_historico_pedido ON public.pontos_historico(pedido_id);

ALTER TABLE public.pontos_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura de histórico de pontos" ON public.pontos_historico;
CREATE POLICY "Leitura de histórico de pontos" ON public.pontos_historico FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Inserção de pontos no fluxo de pedidos" ON public.pontos_historico;
CREATE POLICY "Inserção de pontos no fluxo de pedidos" ON public.pontos_historico FOR INSERT TO public WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Gestão de histórico de pontos por membros" ON public.pontos_historico;
CREATE POLICY "Gestão de histórico de pontos por membros" ON public.pontos_historico FOR ALL TO authenticated USING (TRUE);

-- 4. RPC atualizada: find_or_create_public_customer com busca resiliente por telefone
CREATE OR REPLACE FUNCTION public.find_or_create_public_customer(
  p_restaurante_id UUID,
  p_empresa_id UUID DEFAULT NULL,
  p_nome TEXT DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_empresa_id UUID := p_empresa_id;
  v_clean_phone TEXT;
  v_clean_name TEXT;
  v_cliente RECORD;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 OR LENGTH(v_clean_phone) > 13 THEN
    RAISE EXCEPTION 'Telefone inválido. Informe DDD + número.';
  END IF;

  IF v_empresa_id IS NULL THEN
    SELECT empresa_id INTO v_empresa_id
    FROM public.restaurantes
    WHERE id = p_restaurante_id;
  END IF;

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado ou inválido';
  END IF;

  v_clean_name := TRIM(COALESCE(p_nome, 'Cliente'));
  IF v_clean_name = '' THEN
    v_clean_name := 'Cliente';
  END IF;

  -- Buscar por telefone normalizado
  SELECT * INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND (
      regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = v_clean_phone
      OR telefone = v_clean_phone
      OR telefone = p_telefone
    )
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_cliente.id IS NOT NULL THEN
    IF v_clean_name <> 'Cliente' AND LENGTH(v_clean_name) > LENGTH(COALESCE(v_cliente.nome, '')) THEN
      UPDATE public.clientes
      SET nome = v_clean_name, updated_at = NOW()
      WHERE id = v_cliente.id;
      v_cliente.nome := v_clean_name;
    END IF;
  ELSE
    INSERT INTO public.clientes (
      empresa_id,
      restaurante_id,
      nome,
      telefone,
      pontos_saldo,
      total_pedidos,
      total_gasto,
      has_password
    )
    VALUES (
      v_empresa_id,
      p_restaurante_id,
      v_clean_name,
      v_clean_phone,
      0,
      0,
      0.00,
      FALSE
    )
    RETURNING * INTO v_cliente;
  END IF;

  RETURN jsonb_build_object(
    'id', v_cliente.id,
    'empresa_id', v_cliente.empresa_id,
    'restaurante_id', v_cliente.restaurante_id,
    'nome', v_cliente.nome,
    'telefone', v_cliente.telefone,
    'email', v_cliente.email,
    'documento', v_cliente.documento,
    'pontos_saldo', COALESCE(v_cliente.pontos_saldo, 0),
    'total_pedidos', COALESCE(v_cliente.total_pedidos, 0),
    'total_gasto', COALESCE(v_cliente.total_gasto, 0.00),
    'has_password', COALESCE(v_cliente.has_password, FALSE),
    'created_at', v_cliente.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_or_create_public_customer(UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 5. Atualizar retroativamente os pontos dos pedidos já realizados (inclusive associando por telefone)
DO $$
DECLARE
  r_rest RECORD;
  r_ped RECORD;
  v_pts INTEGER;
  v_cli_id UUID;
BEGIN
  FOR r_rest IN 
    SELECT id, COALESCE(pontos_por_real, 1.00) as p_real 
    FROM public.restaurantes 
    WHERE fidelidade_ativa = TRUE
  LOOP
    FOR r_ped IN
      SELECT p.id, p.cliente_id, p.cliente_telefone, p.valor_subtotal, p.codigo_pedido
      FROM public.pedidos p
      WHERE p.restaurante_id = r_rest.id
        AND p.status <> 'cancelado'
        AND NOT EXISTS (
          SELECT 1 FROM public.pontos_historico ph 
          WHERE ph.pedido_id = p.id
        )
    LOOP
      v_cli_id := r_ped.cliente_id;
      
      IF v_cli_id IS NULL AND r_ped.cliente_telefone IS NOT NULL THEN
        SELECT id INTO v_cli_id
        FROM public.clientes
        WHERE restaurante_id = r_rest.id
          AND regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = regexp_replace(r_ped.cliente_telefone, '\D', '', 'g')
        LIMIT 1;
      END IF;

      IF v_cli_id IS NOT NULL THEN
        v_pts := FLOOR(COALESCE(r_ped.valor_subtotal, 0) * r_rest.p_real)::INTEGER;
        IF v_pts > 0 THEN
          INSERT INTO public.pontos_historico (
            restaurante_id,
            cliente_id,
            pedido_id,
            pontos,
            tipo,
            descricao
          ) VALUES (
            r_rest.id,
            v_cli_id,
            r_ped.id,
            v_pts,
            'ganho_pedido',
            'Pontos retroativos do pedido ' || COALESCE(r_ped.codigo_pedido, '#' || r_ped.id::TEXT)
          );

          UPDATE public.clientes
          SET pontos_saldo = COALESCE(pontos_saldo, 0) + v_pts,
              updated_at = NOW()
          WHERE id = v_cli_id;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

-- 6. Garantir aplicação imediata do desconto de recompensa resgatada no pedido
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

-- ==============================================================================
-- MIGRATION 29: RESOLUÇÃO DE DUPLICIDADE DE CLIENTES E SINCRONIZAÇÃO DE PHONE NO AUTH
-- ==============================================================================

-- 1. Unificar e mesclar registros duplicados existentes em public.clientes
DO $$
DECLARE
  r_dup RECORD;
  v_master_id UUID;
  v_dup_id UUID;
  v_best_nome TEXT;
BEGIN
  FOR r_dup IN 
    SELECT 
      restaurante_id, 
      regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') AS clean_phone,
      COUNT(*) AS total,
      ARRAY_AGG(id ORDER BY created_at ASC) AS client_ids
    FROM public.clientes
    WHERE telefone IS NOT NULL AND length(regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')) >= 10
    GROUP BY restaurante_id, regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')
    HAVING COUNT(*) > 1
  LOOP
    v_master_id := r_dup.client_ids[1];

    SELECT nome INTO v_best_nome
    FROM public.clientes
    WHERE id = ANY(r_dup.client_ids)
      AND nome IS NOT NULL 
      AND TRIM(nome) <> 'Cliente'
      AND TRIM(nome) <> ''
    ORDER BY length(nome) DESC
    LIMIT 1;

    IF v_best_nome IS NOT NULL THEN
      UPDATE public.clientes 
      SET nome = v_best_nome, updated_at = NOW() 
      WHERE id = v_master_id;
    END IF;

    FOREACH v_dup_id IN ARRAY r_dup.client_ids[2:array_length(r_dup.client_ids, 1)]
    LOOP
      UPDATE public.pedidos 
      SET cliente_id = v_master_id 
      WHERE cliente_id = v_dup_id;

      UPDATE public.pontos_historico 
      SET cliente_id = v_master_id 
      WHERE cliente_id = v_dup_id;

      BEGIN
        UPDATE public.cupons_usos 
        SET cliente_id = v_master_id 
        WHERE cliente_id = v_dup_id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;

      BEGIN
        UPDATE public.promocao_progresso_clientes 
        SET cliente_id = v_master_id 
        WHERE cliente_id = v_dup_id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;

      DELETE FROM public.clientes WHERE id = v_dup_id;
    END LOOP;
  END LOOP;
END;
$$;

-- 2. Garantir coluna telefone contendo apenas dígitos
UPDATE public.clientes
SET telefone = regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')
WHERE telefone IS NOT NULL 
  AND telefone <> regexp_replace(COALESCE(telefone, ''), '\D', '', 'g');

-- 3. Índice único para evitar novas duplicidades
CREATE UNIQUE INDEX IF NOT EXISTS idx_clientes_restaurante_telefone_unique
  ON public.clientes (restaurante_id, telefone);

-- 4. RPC atualizada: find_or_create_public_customer com ON CONFLICT
CREATE OR REPLACE FUNCTION public.find_or_create_public_customer(
  p_restaurante_id UUID,
  p_empresa_id UUID DEFAULT NULL,
  p_nome TEXT DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_empresa_id UUID := p_empresa_id;
  v_clean_phone TEXT;
  v_clean_name TEXT;
  v_cliente RECORD;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 OR LENGTH(v_clean_phone) > 13 THEN
    RAISE EXCEPTION 'Telefone inválido. Informe DDD + número.';
  END IF;

  IF v_empresa_id IS NULL THEN
    SELECT empresa_id INTO v_empresa_id
    FROM public.restaurantes
    WHERE id = p_restaurante_id;
  END IF;

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado ou inválido';
  END IF;

  v_clean_name := TRIM(COALESCE(p_nome, 'Cliente'));
  IF v_clean_name = '' THEN
    v_clean_name := 'Cliente';
  END IF;

  SELECT * INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND (telefone = v_clean_phone OR regexp_replace(telefone, '\D', '', 'g') = v_clean_phone)
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_cliente.id IS NOT NULL THEN
    IF v_clean_name <> 'Cliente' AND LENGTH(v_clean_name) > LENGTH(COALESCE(v_cliente.nome, '')) THEN
      UPDATE public.clientes
      SET nome = v_clean_name, updated_at = NOW()
      WHERE id = v_cliente.id;
      v_cliente.nome := v_clean_name;
    END IF;
  ELSE
    INSERT INTO public.clientes (
      empresa_id,
      restaurante_id,
      nome,
      telefone,
      pontos_saldo,
      total_pedidos,
      total_gasto,
      has_password
    )
    VALUES (
      v_empresa_id,
      p_restaurante_id,
      v_clean_name,
      v_clean_phone,
      0,
      0,
      0.00,
      FALSE
    )
    ON CONFLICT (restaurante_id, telefone) DO UPDATE
      SET nome = CASE 
        WHEN EXCLUDED.nome <> 'Cliente' AND LENGTH(EXCLUDED.nome) > LENGTH(public.clientes.nome) 
        THEN EXCLUDED.nome 
        ELSE public.clientes.nome 
      END,
      updated_at = NOW()
    RETURNING * INTO v_cliente;
  END IF;

  RETURN jsonb_build_object(
    'id', v_cliente.id,
    'empresa_id', v_cliente.empresa_id,
    'restaurante_id', v_cliente.restaurante_id,
    'nome', v_cliente.nome,
    'telefone', v_cliente.telefone,
    'email', v_cliente.email,
    'documento', v_cliente.documento,
    'pontos_saldo', COALESCE(v_cliente.pontos_saldo, 0),
    'total_pedidos', COALESCE(v_cliente.total_pedidos, 0),
    'total_gasto', COALESCE(v_cliente.total_gasto, 0.00),
    'has_password', COALESCE(v_cliente.has_password, FALSE),
    'endereco_entrega', v_cliente.endereco_entrega,
    'created_at', v_cliente.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_or_create_public_customer(UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 4.1 RPC SECURITY DEFINER de LEITURA: consultar_cliente_por_telefone (Zero Writes)
CREATE OR REPLACE FUNCTION public.consultar_cliente_por_telefone(
  p_restaurante_id UUID,
  p_telefone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone TEXT;
  v_cliente RECORD;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 THEN
    RETURN NULL;
  END IF;

  SELECT 
    id, empresa_id, restaurante_id, nome, telefone, email, documento, 
    pontos_saldo, total_pedidos, total_gasto, has_password, endereco_entrega, created_at
  INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND (telefone = v_clean_phone OR regexp_replace(telefone, '\D', '', 'g') = v_clean_phone)
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_cliente.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_cliente.id,
    'empresa_id', v_cliente.empresa_id,
    'restaurante_id', v_cliente.restaurante_id,
    'nome', v_cliente.nome,
    'telefone', v_cliente.telefone,
    'email', v_cliente.email,
    'documento', v_cliente.documento,
    'pontos_saldo', COALESCE(v_cliente.pontos_saldo, 0),
    'total_pedidos', COALESCE(v_cliente.total_pedidos, 0),
    'total_gasto', COALESCE(v_cliente.total_gasto, 0.00),
    'has_password', COALESCE(v_cliente.has_password, FALSE),
    'endereco_entrega', v_cliente.endereco_entrega,
    'created_at', v_cliente.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.consultar_cliente_por_telefone(UUID, TEXT) TO anon, authenticated, service_role;

-- 5. RPC para vincular o telefone na coluna 'phone' de auth.users
CREATE OR REPLACE FUNCTION public.vincular_telefone_auth_usuario(
  p_user_id UUID,
  p_telefone TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean_phone TEXT;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF v_clean_phone = '' THEN
    RETURN FALSE;
  END IF;

  UPDATE auth.users
  SET 
    phone = v_clean_phone,
    phone_confirmed_at = COALESCE(phone_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = p_user_id;

  RETURN TRUE;
EXCEPTION WHEN OTHERS THEN
  RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.vincular_telefone_auth_usuario(UUID, TEXT) TO anon, authenticated, service_role;

-- 6. Trigger em auth.users para garantir coluna 'phone'
CREATE OR REPLACE FUNCTION public.sync_auth_user_phone()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF (NEW.phone IS NULL OR NEW.phone = '') AND NEW.raw_user_meta_data->>'telefone' IS NOT NULL THEN
    NEW.phone := regexp_replace(NEW.raw_user_meta_data->>'telefone', '\D', '', 'g');
    NEW.phone_confirmed_at := COALESCE(NEW.phone_confirmed_at, NOW());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_phone ON auth.users;
CREATE TRIGGER trg_sync_auth_user_phone
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_phone();

-- 7. Atualização retroativa em auth.users
UPDATE auth.users
SET 
  phone = regexp_replace(raw_user_meta_data->>'telefone', '\D', '', 'g'),
  phone_confirmed_at = COALESCE(phone_confirmed_at, NOW())
WHERE (phone IS NULL OR phone = '')
  AND raw_user_meta_data->>'telefone' IS NOT NULL
  AND length(regexp_replace(raw_user_meta_data->>'telefone', '\D', '', 'g')) >= 10;
`;

export const AVALIACOES_CLIENTES_SQL = `-- ==============================================================================
-- MIGRAÇÃO 30: AVALIAÇÕES DE CLIENTES E CONFIGURAÇÕES DE AVALIAÇÃO
-- ==============================================================================

-- 1. Colunas de configurações de avaliação na tabela restaurantes
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS avaliacoes_visiveis_cardapio BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS avaliacoes_permitir_clientes BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS avaliacoes_periodo_calculo VARCHAR(20) NOT NULL DEFAULT '30_dias',
  ADD COLUMN IF NOT EXISTS nota_media NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  ADD COLUMN IF NOT EXISTS total_avaliacoes INTEGER NOT NULL DEFAULT 0;

-- 2. Tabela de Avaliações
CREATE TABLE IF NOT EXISTS public.avaliacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  avaliacao INTEGER NOT NULL CHECK (avaliacao >= 1 AND avaliacao <= 5),
  comentario TEXT,
  cliente_nome VARCHAR(255),
  cliente_telefone VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Índices para buscas otimizadas
CREATE INDEX IF NOT EXISTS idx_avaliacoes_restaurante_id ON public.avaliacoes(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_empresa_id ON public.avaliacoes(empresa_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_cliente_id ON public.avaliacoes(cliente_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_pedido_id ON public.avaliacoes(pedido_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_created_at ON public.avaliacoes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_nota ON public.avaliacoes(avaliacao);

CREATE UNIQUE INDEX IF NOT EXISTS idx_avaliacoes_pedido_unique
  ON public.avaliacoes (pedido_id)
  WHERE pedido_id IS NOT NULL;

-- 4. Função para recalcular a nota média do restaurante baseada no período configurado
CREATE OR REPLACE FUNCTION public.recalcular_nota_restaurante(p_restaurante_id UUID)
RETURNS TABLE (
  nova_nota_media NUMERIC(3,2),
  novo_total_avaliacoes INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_periodo VARCHAR(20);
  v_dias INTEGER := 30;
  v_media NUMERIC(3,2) := 5.0;
  v_total INTEGER := 0;
BEGIN
  SELECT COALESCE(avaliacoes_periodo_calculo, '30_dias')
  INTO v_periodo
  FROM public.restaurantes
  WHERE id = p_restaurante_id;

  IF v_periodo = '60_dias' THEN
    v_dias := 60;
  ELSIF v_periodo = '90_dias' THEN
    v_dias := 90;
  ELSE
    v_dias := 30;
  END IF;

  SELECT
    COALESCE(ROUND(AVG(avaliacao)::numeric, 1), 5.0),
    COUNT(*)
  INTO
    v_media,
    v_total
  FROM public.avaliacoes
  WHERE restaurante_id = p_restaurante_id
    AND created_at >= (NOW() - (v_dias || ' days')::INTERVAL);

  IF v_total = 0 THEN
    SELECT
      COALESCE(ROUND(AVG(avaliacao)::numeric, 1), 5.0),
      COUNT(*)
    INTO
      v_media,
      v_total
    FROM public.avaliacoes
    WHERE restaurante_id = p_restaurante_id;
  END IF;

  UPDATE public.restaurantes
  SET
    nota_media = v_media,
    total_avaliacoes = v_total,
    updated_at = NOW()
  WHERE id = p_restaurante_id;

  RETURN QUERY SELECT v_media, v_total;
END;
$$;

-- 5. RLS
ALTER TABLE public.avaliacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "avaliacoes_select_restaurant_users" ON public.avaliacoes;
CREATE POLICY "avaliacoes_select_restaurant_users"
  ON public.avaliacoes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = avaliacoes.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = avaliacoes.empresa_id)
      )
    )
  );

DROP POLICY IF EXISTS "avaliacoes_select_public_visible" ON public.avaliacoes;
CREATE POLICY "avaliacoes_select_public_visible"
  ON public.avaliacoes
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.restaurantes r
      WHERE r.id = avaliacoes.restaurante_id
      AND r.avaliacoes_visiveis_cardapio = TRUE
    )
  );

DROP POLICY IF EXISTS "avaliacoes_insert_public" ON public.avaliacoes;
CREATE POLICY "avaliacoes_insert_public"
  ON public.avaliacoes
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.restaurantes r
      WHERE r.id = avaliacoes.restaurante_id
      AND r.avaliacoes_permitir_clientes = TRUE
    )
  );
`;

