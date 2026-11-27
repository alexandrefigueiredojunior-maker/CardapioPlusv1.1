-- Mercado Pago Marketplace OAuth (Split 1:1, sem comissão da plataforma).
-- OAuth states are short-lived and single-use. Seller tokens remain backend-only.

create table public.integracoes_mercado_pago (
  restaurante_id uuid primary key references public.restaurantes(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  mp_user_id text not null,
  mp_public_key text,
  access_token_encrypted text not null,
  refresh_token_encrypted text not null,
  token_expires_at timestamptz,
  live_mode boolean not null default true,
  status text not null default 'connected'
    check (status in ('connected', 'disconnected', 'reauthorization_required')),
  conectado_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mercadopago_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  code_verifier_encrypted text not null,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index mercadopago_oauth_states_expires_at_idx
  on public.mercadopago_oauth_states (expires_at);

alter table public.integracoes_mercado_pago enable row level security;
alter table public.mercadopago_oauth_states enable row level security;

revoke all on table public.integracoes_mercado_pago from anon, authenticated;
revoke all on table public.mercadopago_oauth_states from anon, authenticated;
grant all on table public.integracoes_mercado_pago to service_role;
grant all on table public.mercadopago_oauth_states to service_role;

do $$
begin
  if not exists (
    select 1 from vault.secrets
    where name = 'menjunior_mercadopago_token_encryption_v1'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'base64'),
      'menjunior_mercadopago_token_encryption_v1',
      'Encryption key for Mercado Pago OAuth tokens in MenuJunior'
    );
  end if;
end
$$;

create or replace function public.mercadopago_get_encryption_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ds.decrypted_secret
  from vault.decrypted_secrets as ds
  where ds.name = 'menjunior_mercadopago_token_encryption_v1'
  limit 1;
$$;

revoke all on function public.mercadopago_get_encryption_key() from public, anon, authenticated;
grant execute on function public.mercadopago_get_encryption_key() to service_role;
