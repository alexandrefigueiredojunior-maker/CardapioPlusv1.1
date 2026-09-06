-- 16: pedido_item_adicionais e Ativação de RLS & Policies
CREATE TABLE IF NOT EXISTS public.pedido_item_adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_item_id UUID NOT NULL REFERENCES public.pedido_itens(id) ON DELETE CASCADE,
  adicional_id UUID REFERENCES public.adicionais(id) ON DELETE SET NULL,
  nome_adicional VARCHAR(150) NOT NULL,
  preco NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pedido_item_adicionais_item_id ON public.pedido_item_adicionais(pedido_item_id);

-- Ativação de RLS em todas as tabelas
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_funcionamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupos_adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos_grupos_adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enderecos_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_item_adicionais ENABLE ROW LEVEL SECURITY;

-- Policy de Leitura em usuarios_empresas para o próprio usuário autenticado
CREATE POLICY "usuarios_empresas_select_policy"
  ON public.usuarios_empresas
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.usuarios_empresas admin_u
      WHERE admin_u.user_id = auth.uid()
      AND (
        admin_u.perfil = 'super_admin'
        OR (admin_u.perfil = 'empresa_admin' AND admin_u.empresa_id = public.usuarios_empresas.empresa_id)
      )
    )
  );

-- Policy nos pedidos: operador vê e edita pedidos do seu restaurante ou sua empresa
CREATE POLICY "pedidos_tenant_policy"
  ON public.pedidos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.pedidos.empresa_id)
        OR (ue.restaurante_id = public.pedidos.restaurante_id)
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.pedidos.empresa_id)
        OR (ue.restaurante_id = public.pedidos.restaurante_id)
      )
    )
  );

-- Policy nos pedido_itens
CREATE POLICY "pedido_itens_tenant_policy"
  ON public.pedido_itens
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.pedidos p
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE p.id = public.pedido_itens.pedido_id
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = p.empresa_id)
        OR (ue.restaurante_id = p.restaurante_id)
      )
    )
  );

-- Habilitar Realtime para pedidos
ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos;
