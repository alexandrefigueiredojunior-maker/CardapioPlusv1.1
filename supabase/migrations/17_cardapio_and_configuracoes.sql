-- ==============================================================================
-- 17: Ajustes do Cardápio, Configurações e Storage Bucket cardapio-imagens
-- ==============================================================================

-- 1. Adicionar imagem_url em categorias se não existir
ALTER TABLE public.categorias 
ADD COLUMN IF NOT EXISTS imagem_url TEXT;

-- 2. Padronizar status em produtos ('ativo' | 'inativo') e remover campo disponivel
ALTER TABLE public.produtos 
ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo'));

-- Se a coluna legada disponivel existir, sincroniza o status e remove
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'produtos' AND column_name = 'disponivel'
  ) THEN
    UPDATE public.produtos SET status = CASE WHEN disponivel = FALSE THEN 'inativo' ELSE 'ativo' END;
    ALTER TABLE public.produtos DROP COLUMN IF EXISTS disponivel;
  END IF;
END $$;

-- 3. Padronizar status em adicionais
ALTER TABLE public.adicionais 
ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'adicionais' AND column_name = 'disponivel'
  ) THEN
    UPDATE public.adicionais SET status = CASE WHEN disponivel = FALSE THEN 'inativo' ELSE 'ativo' END;
    ALTER TABLE public.adicionais DROP COLUMN IF EXISTS disponivel;
  END IF;
END $$;

-- 4. Adicionar colunas de endereço completo, pagamentos e parâmetros na tabela restaurantes
ALTER TABLE public.restaurantes
ADD COLUMN IF NOT EXISTS numero VARCHAR(30),
ADD COLUMN IF NOT EXISTS bairro VARCHAR(100),
ADD COLUMN IF NOT EXISTS tempo_estimado_min_minutos INTEGER DEFAULT 30,
ADD COLUMN IF NOT EXISTS tempo_estimado_max_minutos INTEGER DEFAULT 50,
ADD COLUMN IF NOT EXISTS taxa_entrega_padrao NUMERIC(10,2) DEFAULT 0.00,
ADD COLUMN IF NOT EXISTS pedido_minimo NUMERIC(10,2) DEFAULT 0.00,
ADD COLUMN IF NOT EXISTS aceita_pix BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_cartao_credito BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_cartao_debito BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS aceita_dinheiro BOOLEAN DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS chave_pix VARCHAR(255),
ADD COLUMN IF NOT EXISTS tipo_chave_pix VARCHAR(50) DEFAULT 'cnpj',
ADD COLUMN IF NOT EXISTS mensagem_fechado TEXT DEFAULT 'Nosso restaurante está fechado no momento. Confira nosso horário de atendimento.';

-- 5. Criar bucket de armazenamento público 'cardapio-imagens' no Supabase Storage
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cardapio-imagens',
  'cardapio-imagens',
  TRUE,
  5242880, -- 5MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];

-- 6. Políticas de RLS para o Storage Bucket cardapio-imagens
DROP POLICY IF EXISTS "Imagens de cardápio são públicas para leitura" ON storage.objects;
CREATE POLICY "Imagens de cardápio são públicas para leitura"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'cardapio-imagens');

DROP POLICY IF EXISTS "Usuários autenticados podem fazer upload de imagens do cardápio" ON storage.objects;
CREATE POLICY "Usuários autenticados podem fazer upload de imagens do cardápio"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'cardapio-imagens');

DROP POLICY IF EXISTS "Usuários autenticados podem atualizar imagens do cardápio" ON storage.objects;
CREATE POLICY "Usuários autenticados podem atualizar imagens do cardápio"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'cardapio-imagens');

DROP POLICY IF EXISTS "Usuários autenticados podem excluir imagens do cardápio" ON storage.objects;
CREATE POLICY "Usuários autenticados podem excluir imagens do cardápio"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'cardapio-imagens');
