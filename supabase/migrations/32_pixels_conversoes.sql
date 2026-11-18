-- ==============================================================================
-- MIGRATION 32: MÓDULO PIXELS E CONVERSÕES (META PIXEL + CONVERSIONS API)
-- Versão revisada para o schema atual do MenuJunior.
-- Execute no SQL Editor do Supabase. Não altera tabelas antigas.
-- ==============================================================================

BEGIN;

-- 1. Configurações do Pixel por restaurante
CREATE TABLE IF NOT EXISTS public.restaurantes_pixels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  plataforma VARCHAR(30) NOT NULL DEFAULT 'meta' CHECK (plataforma IN ('meta')),
  pixel_id VARCHAR(64) NOT NULL,
  capi_access_token_encrypted TEXT,
  capi_token_last4 VARCHAR(8),
  has_capi_token BOOLEAN NOT NULL DEFAULT FALSE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  test_event_code VARCHAR(64),
  connected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_restaurantes_pixels_restaurante_plataforma
    UNIQUE (restaurante_id, plataforma)
);

-- Garante que o trigger possa ser recriado sem erro em uma nova execução.
DROP TRIGGER IF EXISTS set_restaurantes_pixels_updated_at
  ON public.restaurantes_pixels;

CREATE TRIGGER set_restaurantes_pixels_updated_at
  BEFORE UPDATE ON public.restaurantes_pixels
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_restaurantes_pixels_empresa_id
  ON public.restaurantes_pixels(empresa_id);

CREATE INDEX IF NOT EXISTS idx_restaurantes_pixels_restaurante_id
  ON public.restaurantes_pixels(restaurante_id);

-- 2. Histórico de eventos e diagnóstico
CREATE TABLE IF NOT EXISTS public.pixels_eventos_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  plataforma VARCHAR(30) NOT NULL DEFAULT 'meta' CHECK (plataforma IN ('meta')),
  event_name VARCHAR(50) NOT NULL CHECK (
    event_name IN ('PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase')
  ),
  event_id VARCHAR(150) NOT NULL,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  origem VARCHAR(20) NOT NULL DEFAULT 'capi' CHECK (origem IN ('capi', 'teste')),
  status VARCHAR(20) NOT NULL CHECK (status IN ('enviado', 'erro', 'ignorado')),
  http_status INTEGER,
  error_message TEXT,
  events_received INTEGER,
  fbtrace_id VARCHAR(120),
  test_event_code VARCHAR(64),
  event_source_url TEXT,
  valor NUMERIC(10,2),
  moeda VARCHAR(10) DEFAULT 'BRL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pixels_eventos_logs_restaurante_created
  ON public.pixels_eventos_logs(restaurante_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pixels_eventos_logs_event_lookup
  ON public.pixels_eventos_logs(restaurante_id, event_name, event_id);

-- Barreira adicional contra múltiplos registros de Purchase enviado para o mesmo pedido.
CREATE UNIQUE INDEX IF NOT EXISTS idx_pixels_eventos_logs_purchase_pedido_unique
  ON public.pixels_eventos_logs(restaurante_id, pedido_id)
  WHERE event_name = 'Purchase'
    AND origem = 'capi'
    AND status = 'enviado'
    AND pedido_id IS NOT NULL;

-- 3. RLS
ALTER TABLE public.restaurantes_pixels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pixels_eventos_logs ENABLE ROW LEVEL SECURITY;

-- Remove as policies desta migration, inclusive as versões anteriores.
DROP POLICY IF EXISTS "restaurantes_pixels_tenant_policy"
  ON public.restaurantes_pixels;
DROP POLICY IF EXISTS "restaurantes_pixels_tenant_select"
  ON public.restaurantes_pixels;
DROP POLICY IF EXISTS "restaurantes_pixels_tenant_insert"
  ON public.restaurantes_pixels;
DROP POLICY IF EXISTS "restaurantes_pixels_tenant_update"
  ON public.restaurantes_pixels;

DROP POLICY IF EXISTS "pixels_eventos_logs_tenant_select"
  ON public.pixels_eventos_logs;
DROP POLICY IF EXISTS "pixels_eventos_logs_tenant_insert"
  ON public.pixels_eventos_logs;

-- SELECT: o usuário só vê a configuração se o restaurante realmente pertencer
-- à empresa gravada na linha e se tiver vínculo válido com esse restaurante/empresa.
CREATE POLICY "restaurantes_pixels_tenant_select"
  ON public.restaurantes_pixels
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = restaurantes_pixels.restaurante_id
        AND r.empresa_id = restaurantes_pixels.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = restaurantes_pixels.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = restaurantes_pixels.empresa_id
          )
        )
    )
  );

-- INSERT: além do vínculo do usuário, valida a relação real restaurante/empresa.
CREATE POLICY "restaurantes_pixels_tenant_insert"
  ON public.restaurantes_pixels
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = restaurantes_pixels.restaurante_id
        AND r.empresa_id = restaurantes_pixels.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = restaurantes_pixels.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = restaurantes_pixels.empresa_id
          )
        )
    )
  );

-- UPDATE: valida a linha antiga (USING) e também os novos valores (WITH CHECK).
CREATE POLICY "restaurantes_pixels_tenant_update"
  ON public.restaurantes_pixels
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = restaurantes_pixels.restaurante_id
        AND r.empresa_id = restaurantes_pixels.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = restaurantes_pixels.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = restaurantes_pixels.empresa_id
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = restaurantes_pixels.restaurante_id
        AND r.empresa_id = restaurantes_pixels.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = restaurantes_pixels.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = restaurantes_pixels.empresa_id
          )
        )
    )
  );

-- Logs: usuários autenticados podem consultar somente eventos dos seus restaurantes.
-- INSERT autenticado é reservado ao endpoint de teste e protegido por RLS;
-- os eventos reais da CAPI são gravados pelo backend com SUPABASE_SERVICE_ROLE_KEY.
CREATE POLICY "pixels_eventos_logs_tenant_select"
  ON public.pixels_eventos_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = pixels_eventos_logs.restaurante_id
        AND r.empresa_id = pixels_eventos_logs.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = pixels_eventos_logs.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = pixels_eventos_logs.empresa_id
          )
        )
    )
  );

-- INSERT: mantém compatibilidade com o endpoint autenticado de teste da Meta,
-- mas exige que restaurante_id e empresa_id correspondam à relação real.
CREATE POLICY "pixels_eventos_logs_tenant_insert"
  ON public.pixels_eventos_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.restaurantes r
      WHERE r.id = pixels_eventos_logs.restaurante_id
        AND r.empresa_id = pixels_eventos_logs.empresa_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND ue.status = 'ativo'
        AND (
          ue.perfil = 'super_admin'
          OR ue.restaurante_id = pixels_eventos_logs.restaurante_id
          OR (
            ue.perfil = 'empresa_admin'
            AND ue.empresa_id = pixels_eventos_logs.empresa_id
          )
        )
    )
  );

-- 4. Privilégios explícitos: sem acesso anônimo às tabelas.
REVOKE ALL ON TABLE public.restaurantes_pixels FROM anon, authenticated;
REVOKE ALL ON TABLE public.pixels_eventos_logs FROM anon, authenticated;

-- O painel consulta e grava configurações por meio das rotas autenticadas.
GRANT SELECT, INSERT, UPDATE
  ON TABLE public.restaurantes_pixels TO authenticated;

-- O painel consulta logs e o endpoint autenticado de teste pode inserir logs.
-- Atualização e exclusão continuam exclusivas do backend privilegiado.
GRANT SELECT, INSERT ON TABLE public.pixels_eventos_logs TO authenticated;

-- O backend usa a service_role para processar eventos e gravar logs.
GRANT ALL ON TABLE public.restaurantes_pixels TO service_role;
GRANT ALL ON TABLE public.pixels_eventos_logs TO service_role;

-- 5. RPC pública: retorna somente Pixel ID e status, nunca o token CAPI.
CREATE OR REPLACE FUNCTION public.obter_pixel_publico_restaurante(
  p_restaurante_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF p_restaurante_id IS NULL THEN
    RETURN jsonb_build_object(
      'ativo', FALSE,
      'pixel_id', NULL,
      'plataforma', 'meta'
    );
  END IF;

  SELECT rp.pixel_id, rp.ativo, rp.plataforma
    INTO v_row
  FROM public.restaurantes_pixels rp
  INNER JOIN public.restaurantes r
    ON r.id = rp.restaurante_id
   AND r.empresa_id = rp.empresa_id
  WHERE rp.restaurante_id = p_restaurante_id
    AND rp.plataforma = 'meta'
    AND rp.ativo = TRUE
    AND r.status = 'ativo'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ativo', FALSE,
      'pixel_id', NULL,
      'plataforma', 'meta'
    );
  END IF;

  RETURN jsonb_build_object(
    'ativo', TRUE,
    'pixel_id', v_row.pixel_id,
    'plataforma', v_row.plataforma
  );
END;
$$;

-- Remove o privilégio padrão PUBLIC e libera apenas os papéis necessários.
REVOKE ALL ON FUNCTION public.obter_pixel_publico_restaurante(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_pixel_publico_restaurante(UUID)
  TO anon, authenticated, service_role;

COMMENT ON TABLE public.restaurantes_pixels IS
  'Configurações isoladas de Pixel e Token criptografado da Conversions API por restaurante.';
COMMENT ON TABLE public.pixels_eventos_logs IS
  'Histórico e diagnóstico de eventos enviados à Meta Conversions API por restaurante.';

COMMIT;
