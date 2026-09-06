-- ==============================================================================
-- MIGRATION 18: ATUALIZAÇÃO DO FLUXO OPERACIONAL DE PEDIDOS
-- Status oficiais: pendente, confirmado, em_preparo, pronto, aguardando_motoboy, em_entrega, entregue, cancelado
-- ==============================================================================

-- 1. Adicionar colunas de rastreamento operacional e cancelamento se não existirem
ALTER TABLE public.pedidos 
  ADD COLUMN IF NOT EXISTS motivo_cancelamento TEXT,
  ADD COLUMN IF NOT EXISTS horario_saida_entrega TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS data_conclusao TIMESTAMPTZ;

-- 2. Atualizar a constraint de status para permitir os 8 status oficiais
ALTER TABLE public.pedidos 
  DROP CONSTRAINT IF EXISTS pedidos_status_check;

ALTER TABLE public.pedidos 
  ADD CONSTRAINT pedidos_status_check CHECK (
    status IN (
      'pendente',
      'confirmado',
      'em_preparo',
      'pronto',
      'aguardando_motoboy',
      'em_entrega',
      'entregue',
      'cancelado',
      -- Legado para compatibilidade retroativa
      'novo',
      'preparo',
      'em_rota',
      'finalizado'
    )
  );

-- 3. Índices adicionais para agilizar consultas nas novas abas
CREATE INDEX IF NOT EXISTS idx_pedidos_data_conclusao ON public.pedidos(data_conclusao);
CREATE INDEX IF NOT EXISTS idx_pedidos_restaurante_status ON public.pedidos(restaurante_id, status);
