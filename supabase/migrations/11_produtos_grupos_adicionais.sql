-- 11: produtos_grupos_adicionais
CREATE TABLE IF NOT EXISTS public.produtos_grupos_adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  grupo_id UUID NOT NULL REFERENCES public.grupos_adicionais(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL DEFAULT 0,
  UNIQUE(produto_id, grupo_id)
);

CREATE INDEX IF NOT EXISTS idx_pga_produto_id ON public.produtos_grupos_adicionais(produto_id);
CREATE INDEX IF NOT EXISTS idx_pga_grupo_id ON public.produtos_grupos_adicionais(grupo_id);
