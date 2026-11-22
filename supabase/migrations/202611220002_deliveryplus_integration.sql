-- Credenciais DeliveryPlus por restaurante, criptografadas em repouso.
-- O backend usa PIXELS_ENCRYPTION_KEY para criptografar/descriptografar o token.
create table if not exists public.integracoes_deliveryplus (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null unique references public.restaurantes(id) on delete cascade,
  webhook_url text not null,
  access_token_encrypted text not null,
  access_token_last4 text,
  ativo boolean not null default true,
  conectado_em timestamptz not null default now(),
  ultimo_envio_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.integracoes_deliveryplus enable row level security;
-- Sem políticas para clientes: leitura e escrita exclusivamente pelo backend com service role.
