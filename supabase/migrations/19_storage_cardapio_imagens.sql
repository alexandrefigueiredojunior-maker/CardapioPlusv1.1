-- ==============================================================================
-- MIGRATION 19: CONFIGURAÇÃO DO STORAGE BUCKET 'cardapio-imagens' E POLICIES RLS
-- ==============================================================================

-- 1. Criar o bucket 'cardapio-imagens' com acesso público ativado e limites de arquivo (5MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cardapio-imagens',
  'cardapio-imagens',
  TRUE,
  5242880, -- 5MB em bytes (5 * 1024 * 1024)
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];

-- 2. Garantir que RLS está habilitado na tabela de objetos do storage
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- 3. Remover políticas antigas para evitar conflitos de nomes
DROP POLICY IF EXISTS "Imagens de cardápio são públicas para leitura" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem fazer upload de imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem atualizar imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem excluir imagens do cardápio" ON storage.objects;

DROP POLICY IF EXISTS "Leitura pública de imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Upload de imagens por membros do restaurante" ON storage.objects;
DROP POLICY IF EXISTS "Atualização de imagens por membros do restaurante" ON storage.objects;
DROP POLICY IF EXISTS "Exclusão de imagens por membros do restaurante" ON storage.objects;

-- 4. Política de Leitura Pública (SELECT): Qualquer usuário (incluindo clientes do cardápio público) pode visualizar as imagens
CREATE POLICY "Leitura pública de imagens do cardápio"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'cardapio-imagens');

-- 5. Política de Inserção (INSERT): Somente usuários autenticados vinculados ao restaurante correspondente
-- Padrão de pastas: restaurantes/{restaurante_id}/categorias/, restaurantes/{restaurante_id}/produtos/, restaurantes/{restaurante_id}/logo/
CREATE POLICY "Upload de imagens por membros do restaurante"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );

-- 6. Política de Atualização (UPDATE): Somente usuários autenticados vinculados ao restaurante correspondente
CREATE POLICY "Atualização de imagens por membros do restaurante"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );

-- 7. Política de Exclusão (DELETE): Somente usuários autenticados vinculados ao restaurante correspondente
CREATE POLICY "Exclusão de imagens por membros do restaurante"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );
