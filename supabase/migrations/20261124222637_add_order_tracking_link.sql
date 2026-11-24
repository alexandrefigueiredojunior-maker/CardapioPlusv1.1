alter table public.pedidos
  add column if not exists link_rastreamento text;

comment on column public.pedidos.link_rastreamento is
  'Link público temporário para acompanhar a localização do entregador; removido ao finalizar/cancelar a corrida.';