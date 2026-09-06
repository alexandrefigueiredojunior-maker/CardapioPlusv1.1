-- 14: pedidos
CREATE TABLE IF NOT EXISTS public.pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  numero_sequencial BIGSERIAL,
  codigo_pedido VARCHAR(20),
  tipo_entrega VARCHAR(20) NOT NULL DEFAULT 'delivery' CHECK (tipo_entrega IN ('delivery', 'retirada', 'mesa')),
  status VARCHAR(30) NOT NULL DEFAULT 'novo' CHECK (
    status IN ('novo', 'preparo', 'pronto', 'em_rota', 'entregue', 'finalizado', 'cancelado')
  ),
  mesa_numero VARCHAR(30),
  endereco_entrega TEXT,
  valor_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  valor_desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  valor_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  forma_pagamento VARCHAR(30) NOT NULL DEFAULT 'pix' CHECK (
    forma_pagamento IN ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro')
  ),
  status_pagamento VARCHAR(30) NOT NULL DEFAULT 'pendente' CHECK (
    status_pagamento IN ('pendente', 'pago', 'reembolsado', 'cancelado')
  ),
  observacao TEXT,
  motoboy_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_pedidos_updated_at
  BEFORE UPDATE ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_id ON public.pedidos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_restaurante_id ON public.pedidos(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_id ON public.pedidos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_status ON public.pedidos(status);
CREATE INDEX IF NOT EXISTS idx_pedidos_created_at ON public.pedidos(created_at DESC);
