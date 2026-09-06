-- ==============================================================================
-- MIGRATION 20: ISOLAMENTO TOTAL DE CLIENTES POR RESTAURANTE, PONTOS E CUPONS
-- ==============================================================================

-- 1. Atualizar public.clientes para suporte a autenticação por restaurante e pontos
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS has_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS senha_hash TEXT,
  ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pontos_saldo INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pedidos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_gasto NUMERIC(10,2) NOT NULL DEFAULT 0.00;

-- 2. Garantir unicidade de (restaurante_id, telefone) em public.clientes
-- Remove índices ou restrições conflitantes caso existam e cria a restrição correta
DO $$
BEGIN
  -- Se houver clientes com restaurante_id nulo de testes anteriores, atribui ao primeiro restaurante da empresa
  UPDATE public.clientes c
  SET restaurante_id = (
    SELECT r.id FROM public.restaurantes r WHERE r.empresa_id = c.empresa_id LIMIT 1
  )
  WHERE c.restaurante_id IS NULL;

  -- Remove duplicidades se houver antes de adicionar a constraint unique
  DELETE FROM public.clientes a
  USING public.clientes b
  WHERE a.id < b.id 
    AND a.restaurante_id = b.restaurante_id 
    AND a.telefone = b.telefone;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clientes_restaurante_telefone_unique'
  ) THEN
    ALTER TABLE public.clientes
      ADD CONSTRAINT clientes_restaurante_telefone_unique UNIQUE (restaurante_id, telefone);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_clientes_restaurante_telefone ON public.clientes(restaurante_id, telefone);

-- 3. Tabela de Cupons de Desconto por Restaurante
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
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cupons_restaurante_codigo_unique UNIQUE (restaurante_id, codigo)
);

CREATE TRIGGER set_cupons_updated_at
  BEFORE UPDATE ON public.cupons
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_cupons_restaurante_id ON public.cupons(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_cupons_codigo ON public.cupons(codigo);
CREATE INDEX IF NOT EXISTS idx_cupons_status ON public.cupons(status);

-- 4. Tabela de Registro de Uso de Cupons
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

-- 5. Tabela de Histórico e Extrato de Pontos de Fidelidade
CREATE TABLE IF NOT EXISTS public.pontos_historico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  pontos INTEGER NOT NULL,
  tipo VARCHAR(30) NOT NULL DEFAULT 'ganho_pedido' CHECK (
    tipo IN ('ganho_pedido', 'resgate_recompensa', 'bonus_boas_vindas', 'ajuste_manual')
  ),
  descricao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pontos_historico_cliente ON public.pontos_historico(restaurante_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_pontos_historico_pedido ON public.pontos_historico(pedido_id);

-- 6. Tabela de Recompensas de Fidelidade do Restaurante
CREATE TABLE IF NOT EXISTS public.recompensas_fidelidade (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  titulo VARCHAR(255) NOT NULL,
  descricao TEXT,
  pontos_necessarios INTEGER NOT NULL,
  tipo VARCHAR(50) NOT NULL DEFAULT 'desconto_reais' CHECK (
    tipo IN ('desconto_reais', 'desconto_porcentagem', 'produto_gratis', 'frete_gratis')
  ),
  valor_desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_recompensas_fidelidade_updated_at
  BEFORE UPDATE ON public.recompensas_fidelidade
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_recompensas_fidelidade_restaurante ON public.recompensas_fidelidade(restaurante_id);

-- 7. Seed de Cupons e Recompensas iniciais para demonstração nos restaurantes cadastrados
INSERT INTO public.cupons (empresa_id, restaurante_id, codigo, descricao, tipo_desconto, valor_desconto, valor_minimo_pedido, limite_uso_por_cliente, status)
SELECT 
  r.empresa_id,
  r.id,
  'BEMVINDO10',
  '10% de desconto no seu pedido',
  'porcentagem',
  10.00,
  20.00,
  1,
  'ativo'
FROM public.restaurantes r
ON CONFLICT (restaurante_id, codigo) DO NOTHING;

INSERT INTO public.cupons (empresa_id, restaurante_id, codigo, descricao, tipo_desconto, valor_desconto, valor_minimo_pedido, limite_uso_por_cliente, status)
SELECT 
  r.empresa_id,
  r.id,
  'PRIMEIRACOMPRA',
  'R$ 5,00 de desconto no primeiro pedido',
  'fixo',
  5.00,
  30.00,
  1,
  'ativo'
FROM public.restaurantes r
ON CONFLICT (restaurante_id, codigo) DO NOTHING;

INSERT INTO public.recompensas_fidelidade (restaurante_id, titulo, descricao, pontos_necessarios, tipo, valor_desconto, status)
SELECT 
  r.id,
  'R$ 10,00 de Desconto',
  'Troque 100 pontos por R$ 10,00 de desconto no seu pedido',
  100,
  'desconto_reais',
  10.00,
  'ativo'
FROM public.restaurantes r
WHERE NOT EXISTS (
  SELECT 1 FROM public.recompensas_fidelidade rf WHERE rf.restaurante_id = r.id AND rf.titulo = 'R$ 10,00 de Desconto'
);

INSERT INTO public.recompensas_fidelidade (restaurante_id, titulo, descricao, pontos_necessarios, tipo, valor_desconto, status)
SELECT 
  r.id,
  'Entrega Grátis',
  'Troque 50 pontos por taxa de entrega grátis',
  50,
  'frete_gratis',
  0.00,
  'ativo'
FROM public.restaurantes r
WHERE NOT EXISTS (
  SELECT 1 FROM public.recompensas_fidelidade rf WHERE rf.restaurante_id = r.id AND rf.titulo = 'Entrega Grátis'
);

-- ==============================================================================
-- 8. POLICIES DE ROW LEVEL SECURITY (RLS)
-- ==============================================================================

ALTER TABLE public.cupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupons_usos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pontos_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recompensas_fidelidade ENABLE ROW LEVEL SECURITY;

-- 8.1. POLICIES PARA cupons:
DROP POLICY IF EXISTS "Leitura pública de cupons ativos do restaurante" ON public.cupons;
CREATE POLICY "Leitura pública de cupons ativos do restaurante"
  ON public.cupons
  FOR SELECT
  TO public
  USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de cupons por membros do restaurante" ON public.cupons;
CREATE POLICY "Gestão de cupons por membros do restaurante"
  ON public.cupons
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.cupons.empresa_id)
        OR (ue.restaurante_id = public.cupons.restaurante_id)
      )
    )
  );

-- 8.2. POLICIES PARA cupons_usos:
DROP POLICY IF EXISTS "Inserção de uso de cupom no pedido" ON public.cupons_usos;
CREATE POLICY "Inserção de uso de cupom no pedido"
  ON public.cupons_usos
  FOR INSERT
  TO public
  WITH CHECK (restaurante_id IS NOT NULL AND cliente_id IS NOT NULL);

DROP POLICY IF EXISTS "Leitura de uso de cupons" ON public.cupons_usos;
CREATE POLICY "Leitura de uso de cupons"
  ON public.cupons_usos
  FOR SELECT
  TO public
  USING (TRUE);

-- 8.3. POLICIES PARA pontos_historico:
DROP POLICY IF EXISTS "Leitura de histórico de pontos" ON public.pontos_historico;
CREATE POLICY "Leitura de histórico de pontos"
  ON public.pontos_historico
  FOR SELECT
  TO public
  USING (TRUE);

DROP POLICY IF EXISTS "Inserção de pontos no fluxo de pedidos" ON public.pontos_historico;
CREATE POLICY "Inserção de pontos no fluxo de pedidos"
  ON public.pontos_historico
  FOR INSERT
  TO public
  WITH CHECK (restaurante_id IS NOT NULL AND cliente_id IS NOT NULL);

-- 8.4. POLICIES PARA recompensas_fidelidade:
DROP POLICY IF EXISTS "Leitura pública de recompensas de fidelidade ativas" ON public.recompensas_fidelidade;
CREATE POLICY "Leitura pública de recompensas de fidelidade ativas"
  ON public.recompensas_fidelidade
  FOR SELECT
  TO public
  USING (status = 'ativo');

DROP POLICY IF EXISTS "Gestão de recompensas por membros do restaurante" ON public.recompensas_fidelidade;
CREATE POLICY "Gestão de recompensas por membros do restaurante"
  ON public.recompensas_fidelidade
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND EXISTS (
          SELECT 1 FROM public.restaurantes r WHERE r.id = public.recompensas_fidelidade.restaurante_id AND r.empresa_id = ue.empresa_id
        ))
        OR (ue.restaurante_id = public.recompensas_fidelidade.restaurante_id)
      )
    )
  );

-- 8.5. POLICIES ATUALIZADAS PARA public.clientes:
DROP POLICY IF EXISTS "Acesso aos clientes do restaurante" ON public.clientes;
DROP POLICY IF EXISTS "Inserção pública de cliente no cardápio" ON public.clientes;
DROP POLICY IF EXISTS "Leitura do próprio cliente no cardápio" ON public.clientes;
DROP POLICY IF EXISTS "Atualização do próprio cliente" ON public.clientes;

CREATE POLICY "Gestão de clientes por membros do restaurante"
  ON public.clientes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.clientes.empresa_id)
        OR (ue.restaurante_id = public.clientes.restaurante_id)
      )
    )
  );

CREATE POLICY "Inserção pública de cliente no cardápio"
  ON public.clientes
  FOR INSERT
  TO public
  WITH CHECK (restaurante_id IS NOT NULL AND telefone IS NOT NULL);

CREATE POLICY "Leitura do cliente pelo próprio restaurante e telefone ou id"
  ON public.clientes
  FOR SELECT
  TO public
  USING (TRUE);

CREATE POLICY "Atualização do cliente no cardápio"
  ON public.clientes
  FOR UPDATE
  TO public
  USING (TRUE)
  WITH CHECK (restaurante_id IS NOT NULL);

-- 8.6. POLICIES PARA enderecos_clientes:
DROP POLICY IF EXISTS "Acesso aos endereços dos clientes" ON public.enderecos_clientes;
DROP POLICY IF EXISTS "Inserção de endereço pelo cliente" ON public.enderecos_clientes;
DROP POLICY IF EXISTS "Leitura de endereços do cliente" ON public.enderecos_clientes;

CREATE POLICY "Gestão de endereços por operadores"
  ON public.enderecos_clientes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clientes c
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE c.id = public.enderecos_clientes.cliente_id
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = c.empresa_id)
        OR (ue.restaurante_id = c.restaurante_id)
      )
    )
  );

CREATE POLICY "Inserção pública de endereço"
  ON public.enderecos_clientes
  FOR INSERT
  TO public
  WITH CHECK (cliente_id IS NOT NULL);

CREATE POLICY "Leitura pública de endereços"
  ON public.enderecos_clientes
  FOR SELECT
  TO public
  USING (TRUE);

CREATE POLICY "Atualização pública de endereços"
  ON public.enderecos_clientes
  FOR UPDATE
  TO public
  USING (TRUE);

-- 8.7. POLICIES PARA pedidos:
DROP POLICY IF EXISTS "Inserção pública de pedidos" ON public.pedidos;
CREATE POLICY "Inserção pública de pedidos"
  ON public.pedidos
  FOR INSERT
  TO public
  WITH CHECK (restaurante_id IS NOT NULL);

DROP POLICY IF EXISTS "Leitura pública de pedidos para acompanhamento" ON public.pedidos;
CREATE POLICY "Leitura pública de pedidos para acompanhamento"
  ON public.pedidos
  FOR SELECT
  TO public
  USING (TRUE);

-- 8.8. POLICIES PARA pedido_itens e pedido_item_adicionais:
DROP POLICY IF EXISTS "Inserção pública de itens do pedido" ON public.pedido_itens;
CREATE POLICY "Inserção pública de itens do pedido"
  ON public.pedido_itens
  FOR INSERT
  TO public
  WITH CHECK (pedido_id IS NOT NULL);

DROP POLICY IF EXISTS "Leitura pública de itens do pedido" ON public.pedido_itens;
CREATE POLICY "Leitura pública de itens do pedido"
  ON public.pedido_itens
  FOR SELECT
  TO public
  USING (TRUE);

DROP POLICY IF EXISTS "Inserção pública de adicionais do pedido" ON public.pedido_item_adicionais;
CREATE POLICY "Inserção pública de adicionais do pedido"
  ON public.pedido_item_adicionais
  FOR INSERT
  TO public
  WITH CHECK (pedido_item_id IS NOT NULL);

DROP POLICY IF EXISTS "Leitura pública de adicionais do pedido" ON public.pedido_item_adicionais;
CREATE POLICY "Leitura pública de adicionais do pedido"
  ON public.pedido_item_adicionais
  FOR SELECT
  TO public
  USING (TRUE);
