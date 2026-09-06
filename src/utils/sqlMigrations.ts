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
