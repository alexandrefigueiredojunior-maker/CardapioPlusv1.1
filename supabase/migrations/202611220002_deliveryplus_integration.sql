-- Credenciais da integração DeliveryPlus: acesso somente pelo backend/service role.
create table if not exists public.integracoes_deliveryplus (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null unique references public.restaurantes(id) on delete cascade,
  webhook_url text not null default 'https://YOUR_PROJECT.supabase.co/functions/v1/menujunior-webhook',
  access_token text not null,
  ativo boolean not null default true,
  conectado_em timestamptz not null default now(),
  ultimo_envio_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.integracoes_deliveryplus enable row level security;
