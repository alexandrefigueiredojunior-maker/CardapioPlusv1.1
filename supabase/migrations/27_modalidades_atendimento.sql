-- ==============================================================================
-- 27: Modalidades de Atendimento (Delivery, Retirada no local, Atendimento em mesa)
-- ==============================================================================

-- 1. Garantir que a tabela restaurantes contenha os campos booleanos com DEFAULT TRUE
ALTER TABLE public.restaurantes
ADD COLUMN IF NOT EXISTS aceita_delivery BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_retirada BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_mesa BOOLEAN DEFAULT TRUE;

-- 2. Garantir que a tabela configuracoes_empresas também mantenha os mesmos campos
ALTER TABLE public.configuracoes_empresas
ADD COLUMN IF NOT EXISTS aceita_delivery BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_retirada BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_mesa BOOLEAN DEFAULT TRUE;
