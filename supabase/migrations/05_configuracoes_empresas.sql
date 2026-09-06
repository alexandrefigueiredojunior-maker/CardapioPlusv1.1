-- 05: configuracoes_empresas
CREATE TABLE IF NOT EXISTS public.configuracoes_empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  tempo_estimado_min_minutos INTEGER DEFAULT 30,
  tempo_estimado_max_minutos INTEGER DEFAULT 50,
  taxa_entrega_padrao NUMERIC(10,2) DEFAULT 0.00,
  pedido_minimo NUMERIC(10,2) DEFAULT 0.00,
  aceita_retirada BOOLEAN DEFAULT TRUE,
  aceita_delivery BOOLEAN DEFAULT TRUE,
  aceita_mesa BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_configuracoes_empresas_updated_at
  BEFORE UPDATE ON public.configuracoes_empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_configuracoes_empresa_id ON public.configuracoes_empresas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_configuracoes_restaurante_id ON public.configuracoes_empresas(restaurante_id);
