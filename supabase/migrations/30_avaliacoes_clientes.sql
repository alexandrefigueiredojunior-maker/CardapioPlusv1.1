-- ==============================================================================
-- MIGRAÇÃO 30: AVALIAÇÕES DE CLIENTES E CONFIGURAÇÕES DE AVALIAÇÃO
-- ==============================================================================

-- 1. Colunas de configurações de avaliação na tabela restaurantes
ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS avaliacoes_visiveis_cardapio BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS avaliacoes_permitir_clientes BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS avaliacoes_periodo_calculo VARCHAR(20) NOT NULL DEFAULT '30_dias',
  ADD COLUMN IF NOT EXISTS nota_media NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  ADD COLUMN IF NOT EXISTS total_avaliacoes INTEGER NOT NULL DEFAULT 0;

-- 2. Tabela de Avaliações
CREATE TABLE IF NOT EXISTS public.avaliacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  pedido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  avaliacao INTEGER NOT NULL CHECK (avaliacao >= 1 AND avaliacao <= 5),
  comentario TEXT,
  cliente_nome VARCHAR(255),
  cliente_telefone VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Índices para buscas otimizadas
CREATE INDEX IF NOT EXISTS idx_avaliacoes_restaurante_id ON public.avaliacoes(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_empresa_id ON public.avaliacoes(empresa_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_cliente_id ON public.avaliacoes(cliente_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_pedido_id ON public.avaliacoes(pedido_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_created_at ON public.avaliacoes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_nota ON public.avaliacoes(avaliacao);

-- Índice único parcial para garantir que cada pedido tenha no máximo 1 avaliação
CREATE UNIQUE INDEX IF NOT EXISTS idx_avaliacoes_pedido_unique
  ON public.avaliacoes (pedido_id)
  WHERE pedido_id IS NOT NULL;

-- 4. Função para recalcular a nota média do restaurante baseada no período configurado
CREATE OR REPLACE FUNCTION public.recalcular_nota_restaurante(p_restaurante_id UUID)
RETURNS TABLE (
  nova_nota_media NUMERIC(3,2),
  novo_total_avaliacoes INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_periodo VARCHAR(20);
  v_dias INTEGER := 30;
  v_media NUMERIC(3,2) := 5.0;
  v_total INTEGER := 0;
BEGIN
  -- Busca o período configurado no restaurante
  SELECT COALESCE(avaliacoes_periodo_calculo, '30_dias')
  INTO v_periodo
  FROM public.restaurantes
  WHERE id = p_restaurante_id;

  IF v_periodo = '60_dias' THEN
    v_dias := 60;
  ELSIF v_periodo = '90_dias' THEN
    v_dias := 90;
  ELSE
    v_dias := 30;
  END IF;

  -- Calcula nota média e total dentro da janela de dias selecionada
  SELECT
    COALESCE(ROUND(AVG(avaliacao)::numeric, 1), 5.0),
    COUNT(*)
  INTO
    v_media,
    v_total
  FROM public.avaliacoes
  WHERE restaurante_id = p_restaurante_id
    AND created_at >= (NOW() - (v_dias || ' days')::INTERVAL);

  -- Se não houver avaliações no período, busca histórico geral se existir
  IF v_total = 0 THEN
    SELECT
      COALESCE(ROUND(AVG(avaliacao)::numeric, 1), 5.0),
      COUNT(*)
    INTO
      v_media,
      v_total
    FROM public.avaliacoes
    WHERE restaurante_id = p_restaurante_id;
  END IF;

  -- Atualiza o restaurante
  UPDATE public.restaurantes
  SET
    nota_media = v_media,
    total_avaliacoes = v_total,
    updated_at = NOW()
  WHERE id = p_restaurante_id;

  RETURN QUERY SELECT v_media, v_total;
END;
$$;

-- 5. Habilitar RLS na tabela avaliacoes
ALTER TABLE public.avaliacoes ENABLE ROW LEVEL SECURITY;

-- Política 1: Usuários do restaurante podem ver todas as avaliações de sua empresa/restaurante
DROP POLICY IF EXISTS "avaliacoes_select_restaurant_users" ON public.avaliacoes;
CREATE POLICY "avaliacoes_select_restaurant_users"
  ON public.avaliacoes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = avaliacoes.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = avaliacoes.empresa_id)
      )
    )
  );

-- Política 2: Leitura pública das avaliações do restaurante quando visíveis no cardápio
DROP POLICY IF EXISTS "avaliacoes_select_public_visible" ON public.avaliacoes;
CREATE POLICY "avaliacoes_select_public_visible"
  ON public.avaliacoes
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.restaurantes r
      WHERE r.id = avaliacoes.restaurante_id
      AND r.avaliacoes_visiveis_cardapio = TRUE
    )
  );

-- Política 3: Inserção de avaliação pelo cliente (público / anon)
DROP POLICY IF EXISTS "avaliacoes_insert_public" ON public.avaliacoes;
CREATE POLICY "avaliacoes_insert_public"
  ON public.avaliacoes
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.restaurantes r
      WHERE r.id = avaliacoes.restaurante_id
      AND r.avaliacoes_permitir_clientes = TRUE
    )
  );

-- Comentário explicativo
COMMENT ON TABLE public.avaliacoes IS 'Avaliações e comentários enviados por clientes após conclusão/entrega dos pedidos.';
