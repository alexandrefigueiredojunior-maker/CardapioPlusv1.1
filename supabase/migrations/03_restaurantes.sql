-- 03: restaurantes
CREATE TABLE IF NOT EXISTS public.restaurantes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  telefone VARCHAR(30),
  endereco TEXT,
  cidade VARCHAR(100),
  estado VARCHAR(2),
  cep VARCHAR(15),
  logo_url TEXT,
  descricao TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'bloqueado')),
  aceita_pedidos BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_restaurantes_updated_at
  BEFORE UPDATE ON public.restaurantes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_restaurantes_empresa_id ON public.restaurantes(empresa_id);
CREATE INDEX IF NOT EXISTS idx_restaurantes_slug ON public.restaurantes(slug);
CREATE INDEX IF NOT EXISTS idx_restaurantes_status ON public.restaurantes(status);
CREATE INDEX IF NOT EXISTS idx_restaurantes_created_at ON public.restaurantes(created_at);
