-- 04: usuarios_empresas
CREATE TABLE IF NOT EXISTS public.usuarios_empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID REFERENCES public.restaurantes(id) ON DELETE SET NULL,
  nome VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  perfil VARCHAR(30) NOT NULL DEFAULT 'restaurante_usuario' CHECK (
    perfil IN ('super_admin', 'empresa_admin', 'restaurante_admin', 'restaurante_usuario')
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'bloqueado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_usuarios_empresas_updated_at
  BEFORE UPDATE ON public.usuarios_empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_user_id ON public.usuarios_empresas(user_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_empresa_id ON public.usuarios_empresas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_restaurante_id ON public.usuarios_empresas(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_perfil ON public.usuarios_empresas(perfil);
