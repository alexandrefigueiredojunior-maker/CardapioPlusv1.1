-- 10: adicionais
CREATE TABLE IF NOT EXISTS public.adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  grupo_id UUID NOT NULL REFERENCES public.grupos_adicionais(id) ON DELETE CASCADE,
  nome VARCHAR(150) NOT NULL,
  preco NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  disponivel BOOLEAN NOT NULL DEFAULT TRUE,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adicionais_grupo_id ON public.adicionais(grupo_id);
CREATE INDEX IF NOT EXISTS idx_adicionais_restaurante_id ON public.adicionais(restaurante_id);
