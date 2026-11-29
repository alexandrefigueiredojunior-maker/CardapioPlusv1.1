-- Saipos Sandbox: registra pedidos de teste enviados para evitar duplicidade.
CREATE TABLE IF NOT EXISTS public.saipos_sandbox_test_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  cod_store VARCHAR(100) NOT NULL,
  payment_code VARCHAR(100) NOT NULL,
  saipos_order_id VARCHAR(100),
  response_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurante_id, pedido_id)
);

CREATE INDEX IF NOT EXISTS idx_saipos_sandbox_test_orders_restaurante
  ON public.saipos_sandbox_test_orders(restaurante_id);

ALTER TABLE public.saipos_sandbox_test_orders ENABLE ROW LEVEL SECURITY;
-- A tabela é acessada somente pelo backend usando service role; nenhuma policy para clientes.
