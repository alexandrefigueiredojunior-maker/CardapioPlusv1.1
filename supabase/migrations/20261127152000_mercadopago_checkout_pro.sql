-- Mercado Pago Checkout Pro por restaurante.
-- Tokens ficam no armazenamento OAuth criptografado da primeira migração.
-- Esta migração adiciona sessões privadas, recalcula preços no servidor e só cria pedidos após aprovação confirmada.

begin;

alter table public.pedidos
  add column if not exists status_pagamento text,
  add column if not exists mp_payment_id text,
  add column if not exists mp_preference_id text,
  add column if not exists mp_checkout_url text,
  add column if not exists mp_payment_type text,
  add column if not exists mp_session_id uuid,
  add column if not exists mp_pagamento_at timestamptz;

create unique index if not exists idx_pedidos_mp_payment_id_unique
  on public.pedidos (mp_payment_id)
  where mp_payment_id is not null;

create table if not exists public.mercadopago_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  cupom_id uuid references public.cupons(id) on delete set null,
  valor_subtotal numeric(12,2) not null,
  valor_desconto numeric(12,2) not null default 0,
  taxa_entrega numeric(12,2) not null default 0,
  valor_total numeric(12,2) not null,
  currency_id text not null default 'BRL',
  payment_status text not null default 'pending'
    check (payment_status in ('pending','approved','rejected','cancelled','expired','failed')),
  order_data jsonb not null,
  preference_id text,
  init_point text,
  payment_id text,
  payment_type text,
  pedido_id uuid references public.pedidos(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mp_checkout_sessions_restaurant_created
  on public.mercadopago_checkout_sessions (restaurante_id, created_at desc);

create index if not exists idx_mp_checkout_sessions_coupon_pending
  on public.mercadopago_checkout_sessions (cupom_id, cliente_id, expires_at)
  where payment_status = 'pending';

create unique index if not exists idx_mp_checkout_sessions_payment_id_unique
  on public.mercadopago_checkout_sessions (payment_id)
  where payment_id is not null;

alter table public.mercadopago_checkout_sessions enable row level security;
revoke all on table public.mercadopago_checkout_sessions from anon, authenticated;
grant all on table public.mercadopago_checkout_sessions to service_role;

CREATE OR REPLACE FUNCTION public.mercadopago_criar_sessao_checkout(p_dados jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_restaurante_id uuid;
  v_empresa_id uuid;
  v_restaurante record;
  v_cliente_id uuid;
  v_cliente_nome text;
  v_cliente_telefone text;
  v_telefone_limpo text;
  v_tipo_entrega text;
  v_mesa_numero text;
  v_endereco_entrega jsonb;
  v_endereco_detalhes jsonb;
  v_observacao text;
  v_distancia_km numeric;
  v_itens jsonb;
  v_item jsonb;
  v_adicional jsonb;
  v_produto record;
  v_adicional_db record;
  v_grupo record;
  v_selecionados_grupo integer;
  v_quantidade integer;
  v_subtotal numeric(12,2) := 0;
  v_taxa_entrega numeric(12,2) := 0;
  v_valor_desconto numeric(12,2) := 0;
  v_valor_total numeric(12,2) := 0;
  v_unit_base numeric(12,2);
  v_total_adicionais numeric(12,2);
  v_item_snapshot jsonb;
  v_itens_snapshot jsonb := '[]'::jsonb;
  v_adicionais_snapshot jsonb;
  v_cupom_codigo text;
  v_cupom record;
  v_cupom_id uuid := null;
  v_cupom_codigo_final text := null;
  v_uso_total bigint;
  v_uso_cliente bigint;
  v_cupom_discount numeric(12,2) := 0;
  v_session_id uuid;
begin
  v_restaurante_id := nullif(p_dados->>'restaurante_id','')::uuid;
  if v_restaurante_id is null then
    raise exception 'Restaurante não informado.';
  end if;

  select *
    into v_restaurante
  from public.restaurantes
  where id = v_restaurante_id
    and status = 'ativo'
    and coalesce(aceita_pedidos, true) = true;

  if not found then
    raise exception 'Restaurante indisponível para receber pedidos.';
  end if;

  v_empresa_id := v_restaurante.empresa_id;
  v_cliente_nome := trim(coalesce(p_dados->>'cliente_nome','Cliente'));
  v_telefone_limpo := regexp_replace(coalesce(p_dados->>'cliente_telefone',''), '\D', '', 'g');
  if length(v_telefone_limpo) < 10 or length(v_telefone_limpo) > 11 then
    raise exception 'Telefone inválido.';
  end if;

  v_tipo_entrega := coalesce(p_dados->>'tipo_entrega','delivery');
  if v_tipo_entrega not in ('delivery','retirada','mesa') then
    raise exception 'Modalidade de entrega inválida.';
  end if;

  v_mesa_numero := nullif(trim(p_dados->>'mesa_numero'),'');
  if v_tipo_entrega = 'mesa' and v_mesa_numero is null then
    raise exception 'Informe o número da mesa.';
  end if;

  v_distancia_km := nullif(p_dados->>'distancia_km','')::numeric;
  v_endereco_detalhes := case
    when jsonb_typeof(p_dados->'endereco_detalhes') = 'object' then p_dados->'endereco_detalhes'
    else null
  end;
  if v_tipo_entrega = 'delivery' and v_endereco_detalhes is null and nullif(p_dados->>'endereco_entrega','') is null then
    raise exception 'Endereço de entrega não informado.';
  end if;

  v_observacao := nullif(trim(coalesce(p_dados->>'observacao','')),'');
  v_itens := p_dados->'itens';
  if v_itens is null or jsonb_typeof(v_itens) <> 'array' or jsonb_array_length(v_itens) = 0 then
    raise exception 'O pedido não possui itens.';
  end if;
  if jsonb_array_length(v_itens) > 60 then
    raise exception 'O pedido contém itens demais.';
  end if;

  -- Reutiliza o cliente apenas quando o vínculo pertence a este restaurante.
  if nullif(p_dados->>'cliente_id','') is not null then
    -- A ID do perfil enviada pelo navegador também precisa corresponder ao telefone informado.
    select id into v_cliente_id
    from public.clientes
    where id = (p_dados->>'cliente_id')::uuid
      and restaurante_id = v_restaurante_id
      and regexp_replace(coalesce(telefone,''), '[^0-9]', '', 'g') = v_telefone_limpo;
  end if;

  if v_cliente_id is null then
    select id into v_cliente_id
    from public.clientes
    where restaurante_id = v_restaurante_id
      and regexp_replace(telefone, '\D', '', 'g') = v_telefone_limpo
    order by created_at asc
    limit 1;
  end if;

  if v_cliente_id is null then
    insert into public.clientes (empresa_id, restaurante_id, nome, telefone)
    values (v_empresa_id, v_restaurante_id, coalesce(nullif(v_cliente_nome,''),'Cliente'), v_telefone_limpo)
    returning id into v_cliente_id;
  end if;

  -- Recalcula todos os preços no banco; não confia nos valores enviados pelo navegador.
  for v_item in select * from jsonb_array_elements(v_itens)
  loop
    if nullif(v_item->>'produto_id','') is null then
      raise exception 'Produto inválido no carrinho.';
    end if;

    v_quantidade := coalesce(nullif(v_item->>'quantidade','')::integer, 1);
    if v_quantidade < 1 or v_quantidade > 50 then
      raise exception 'Quantidade de produto inválida.';
    end if;

    select id, nome, coalesce(preco_promocional, preco) as preco, adicionais_ids
      into v_produto
    from public.produtos
    where id = (v_item->>'produto_id')::uuid
      and restaurante_id = v_restaurante_id
      and ativo = true;

    if not found then
      raise exception 'Um dos produtos não está mais disponível.';
    end if;

    v_unit_base := v_produto.preco;
    v_total_adicionais := 0;
    v_adicionais_snapshot := '[]'::jsonb;

    for v_adicional in
      select * from jsonb_array_elements(coalesce(v_item->'adicionais','[]'::jsonb))
    loop
      if nullif(v_adicional->>'adicional_id','') is null then
        raise exception 'Adicional inválido no carrinho.';
      end if;

      select id, nome, preco
        into v_adicional_db
      from public.adicionais
      where id = (v_adicional->>'adicional_id')::uuid
        and restaurante_id = v_restaurante_id
        and ativo = true;

      if not found then
        raise exception 'Um dos adicionais não está mais disponível.';
      end if;

      if not (v_adicional_db.id = any(coalesce(v_produto.adicionais_ids, '{}'::uuid[]))) then
        raise exception 'Adicional não pertence ao produto selecionado.';
      end if;

      v_total_adicionais := v_total_adicionais + v_adicional_db.preco;
      v_adicionais_snapshot := v_adicionais_snapshot || jsonb_build_array(jsonb_build_object(
        'adicional_id', v_adicional_db.id,
        'nome_adicional', v_adicional_db.nome,
        'preco', v_adicional_db.preco
      ));
    end loop;


    -- Verifica limites e obrigatoriedade exatamente como no modal de adicionais do cardápio.
    for v_grupo in
      select
        g.id,
        g.nome,
        coalesce(g.obrigatorio, false) as obrigatorio,
        case
          when coalesce(g.minimo, '') ~ '^[0-9]+$' then g.minimo::integer
          else 0
        end as minimo,
        case
          when coalesce(g.maximo, '') ~ '^[0-9]+$' then g.maximo::integer
          else 1
        end as maximo
      from public.grupos_adicionais g
      where g.restaurante_id = v_restaurante_id
        and coalesce(g.status, 'ativo') = 'ativo'
        and exists (
          select 1
          from public.adicionais a
          where a.grupo_id = g.id
            and a.restaurante_id = v_restaurante_id
            and a.id = any(coalesce(v_produto.adicionais_ids, '{}'::uuid[]))
            and coalesce(a.ativo, true) = true
        )
    loop
      select count(*)::integer
        into v_selecionados_grupo
      from jsonb_array_elements(coalesce(v_item->'adicionais','[]'::jsonb)) s
      join public.adicionais a
        on a.id = (s->>'adicional_id')::uuid
       and a.grupo_id = v_grupo.id
       and a.restaurante_id = v_restaurante_id
       and coalesce(a.ativo, true) = true;

      if v_grupo.obrigatorio
         and v_selecionados_grupo < greatest(v_grupo.minimo, 1) then
        raise exception 'O grupo "%" é obrigatório. Selecione pelo menos % opção(ões).',
          v_grupo.nome, greatest(v_grupo.minimo, 1);
      end if;

      if v_selecionados_grupo > v_grupo.maximo then
        raise exception 'O grupo "%" permite no máximo % opção(ões).',
          v_grupo.nome, v_grupo.maximo;
      end if;
    end loop;

    v_subtotal := v_subtotal + ((v_unit_base + v_total_adicionais) * v_quantidade);

    v_item_snapshot := jsonb_build_object(
      'produto_id', v_produto.id,
      'nome_produto', v_produto.nome,
      'quantidade', v_quantidade,
      'preco_unitario', v_unit_base,
      'valor_total', (v_unit_base + v_total_adicionais) * v_quantidade,
      'observacao', nullif(trim(coalesce(v_item->>'observacao','')),''),
      'adicionais', v_adicionais_snapshot
    );
    v_itens_snapshot := v_itens_snapshot || jsonb_build_array(v_item_snapshot);
  end loop;

  if v_tipo_entrega = 'delivery' then
    if coalesce(v_restaurante.usar_taxa_distancia,false) = true and v_distancia_km is not null then
      select taxa_entrega
        into v_taxa_entrega
      from public.faixas_entrega
      where restaurante_id = v_restaurante_id
        and distancia_maxima_km >= v_distancia_km
      order by distancia_maxima_km asc
      limit 1;

      if v_taxa_entrega is null then
        raise exception 'Endereço fora da área de entrega deste restaurante.';
      end if;
    else
      v_taxa_entrega := coalesce(v_restaurante.taxa_entrega_padrao,0);
    end if;
  end if;

  if v_subtotal < coalesce(v_restaurante.pedido_minimo,0) then
    raise exception 'Pedido abaixo do valor mínimo de R$ %.', to_char(coalesce(v_restaurante.pedido_minimo,0),'FM999999990D00');
  end if;

  -- Recompensas resgatadas são bloqueadas neste primeiro fluxo para não consumir pontos antes de o pagamento ser aprovado.
  if nullif(p_dados->>'recompensa_id','') is not null then
    raise exception 'Para pagar online, remova a recompensa de fidelidade e tente novamente.';
  end if;

  v_cupom_codigo := upper(trim(coalesce(p_dados->>'cupom_codigo','')));
  if v_cupom_codigo <> '' then
    select *
      into v_cupom
    from public.cupons
    where restaurante_id = v_restaurante_id
      and upper(codigo) = v_cupom_codigo
    limit 1;

    if not found or v_cupom.status <> 'ativo' then
      raise exception 'Cupom inválido ou inativo.';
    end if;
    if v_cupom.valido_ate is not null and v_cupom.valido_ate < now() then
      raise exception 'Este cupom expirou.';
    end if;
    if v_subtotal < coalesce(v_cupom.valor_minimo_pedido,0) then
      raise exception 'O pedido não atingiu o mínimo para utilizar este cupom.';
    end if;


    -- Cupons vinculados a clientes em cupom_clientes são restritos.
    if exists (
      select 1
      from public.cupom_clientes cc
      where cc.cupom_id = v_cupom.id
        and cc.restaurante_id = v_restaurante_id
    ) and not exists (
      select 1
      from public.cupom_clientes cc
      where cc.cupom_id = v_cupom.id
        and cc.restaurante_id = v_restaurante_id
        and cc.cliente_id = v_cliente_id
    ) then
      raise exception 'Este cupom é exclusivo para outro cliente.';
    end if;

    perform pg_advisory_xact_lock(hashtext(v_cupom.id::text));


    select count(*) into v_uso_total
    from public.cupons_usos
    where cupom_id = v_cupom.id;

    select count(*) into v_uso_cliente
    from public.cupons_usos
    where cupom_id = v_cupom.id
      and cliente_id = v_cliente_id;

    select v_uso_total + count(*) into v_uso_total
    from public.mercadopago_checkout_sessions
    where cupom_id = v_cupom.id
      and payment_status = 'pending'
      and expires_at > now();

    select v_uso_cliente + count(*) into v_uso_cliente
    from public.mercadopago_checkout_sessions
    where cupom_id = v_cupom.id
      and cliente_id = v_cliente_id
      and payment_status = 'pending'
      and expires_at > now();

    if v_cupom.limite_uso_total is not null and v_uso_total >= v_cupom.limite_uso_total then
      raise exception 'O limite de utilização deste cupom foi atingido.';
    end if;
    if coalesce(v_cupom.limite_uso_por_cliente,1) > 0 and v_uso_cliente >= v_cupom.limite_uso_por_cliente then
      raise exception 'Você já atingiu o limite de uso deste cupom.';
    end if;

    if v_cupom.tipo_desconto = 'porcentagem' then
      v_cupom_discount := round(v_subtotal * v_cupom.valor_desconto / 100, 2);
    else
      v_cupom_discount := least(v_subtotal, v_cupom.valor_desconto);
    end if;
    v_valor_desconto := least(v_subtotal, v_cupom_discount);
    v_cupom_id := v_cupom.id;
    v_cupom_codigo_final := v_cupom.codigo;
  end if;

  v_valor_total := greatest(0, v_subtotal - v_valor_desconto + v_taxa_entrega);
  if v_valor_total <= 0 then
    raise exception 'O total do pedido precisa ser maior que zero para pagamento online.';
  end if;

  insert into public.mercadopago_checkout_sessions (
    restaurante_id, empresa_id, cliente_id, cupom_id,
    valor_subtotal, valor_desconto, taxa_entrega, valor_total,
    order_data, expires_at
  )
  values (
    v_restaurante_id, v_empresa_id, v_cliente_id, v_cupom_id,
    v_subtotal, v_valor_desconto, v_taxa_entrega, v_valor_total,
    jsonb_build_object(
      'cliente_nome', v_cliente_nome,
      'cliente_telefone', v_telefone_limpo,
      'cliente_id', v_cliente_id,
      'tipo_entrega', v_tipo_entrega,
      'mesa_numero', v_mesa_numero,
      'distancia_km', v_distancia_km,
      'endereco_entrega', case when v_tipo_entrega = 'mesa' then to_jsonb('Mesa ' || v_mesa_numero) else coalesce(to_jsonb(p_dados->>'endereco_entrega'), v_endereco_detalhes) end,
      'endereco_detalhes', v_endereco_detalhes,
      'observacao', v_observacao,
      'itens', v_itens_snapshot,
      'cupom_id', v_cupom.id,
      'cupom_codigo', v_cupom_codigo_final
    ),
    now() + interval '60 minutes'
  )
  returning id into v_session_id;

  return jsonb_build_object(
    'session_id', v_session_id,
    'restaurante_id', v_restaurante_id,
    'valor_subtotal', v_subtotal,
    'valor_desconto', v_valor_desconto,
    'taxa_entrega', v_taxa_entrega,
    'valor_total', v_valor_total,
    'currency_id', 'BRL',
    'expires_at', now() + interval '60 minutes'
  );
end;
$function$


CREATE OR REPLACE FUNCTION public.mercadopago_finalizar_checkout(p_session_id uuid, p_payment_id text, p_payment_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_session public.mercadopago_checkout_sessions%rowtype;
  v_order_data jsonb;
  v_order_id uuid;
  v_order_number integer;
  v_codigo text;
  v_item jsonb;
  v_adicional jsonb;
  v_item_id uuid;
  v_cliente_id uuid;
  v_points integer := 0;
  v_rest record;
begin
  if p_session_id is null or nullif(p_payment_id,'') is null then
    raise exception 'Dados de pagamento inválidos.';
  end if;

  select * into v_session
  from public.mercadopago_checkout_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Sessão de checkout não encontrada.';
  end if;

  if v_session.pedido_id is not null then
    return jsonb_build_object('success',true,'pedido_id',v_session.pedido_id,'already_processed',true);
  end if;

  if v_session.payment_status <> 'pending' then
    raise exception 'Esta sessão de checkout não está pendente.';
  end if;


  v_order_data := v_session.order_data;
  v_cliente_id := v_session.cliente_id;

  update public.restaurantes
  set ultimo_numero_pedido = coalesce(ultimo_numero_pedido,0) + 1
  where id = v_session.restaurante_id
  returning ultimo_numero_pedido into v_order_number;

  v_codigo := lpad(v_order_number::text,4,'0');

  insert into public.pedidos (
    empresa_id, restaurante_id, cliente_id, cliente_nome, cliente_telefone,
    codigo_pedido, numero_pedido, tipo_entrega, status,
    valor_subtotal, valor_desconto, taxa_entrega, valor_total,
    forma_pagamento, observacao, endereco_entrega, mesa_numero,
    distancia_km, status_pagamento, mp_payment_id, mp_payment_type, mp_session_id, mp_pagamento_at, mp_preference_id, mp_checkout_url
  )
  values (
    v_session.empresa_id, v_session.restaurante_id, v_cliente_id,
    v_order_data->>'cliente_nome', v_order_data->>'cliente_telefone',
    v_codigo, v_order_number, v_order_data->>'tipo_entrega', 'pendente',
    v_session.valor_subtotal, v_session.valor_desconto, v_session.taxa_entrega, v_session.valor_total,
    case
      when p_payment_type = 'bank_transfer' then 'pix'
      when p_payment_type = 'credit_card' then 'cartao_credito'
      when p_payment_type = 'debit_card' then 'cartao_debito'
      else 'mercado_pago_online'
    end,
    nullif(v_order_data->>'observacao',''),
    v_order_data->'endereco_entrega',
    nullif(v_order_data->>'mesa_numero',''),
    nullif(v_order_data->>'distancia_km','')::numeric,
    'pago', p_payment_id, p_payment_type, v_session.id, now(), v_session.preference_id, v_session.init_point
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(v_order_data->'itens')
  loop
    insert into public.pedido_itens (
      pedido_id, produto_id, nome_produto, quantidade, preco_unitario, valor_total, observacao
    )
    values (
      v_order_id,
      (v_item->>'produto_id')::uuid,
      v_item->>'nome_produto',
      (v_item->>'quantidade')::integer,
      (v_item->>'preco_unitario')::numeric,
      (v_item->>'valor_total')::numeric,
      nullif(v_item->>'observacao','')
    )
    returning id into v_item_id;

    for v_adicional in select * from jsonb_array_elements(coalesce(v_item->'adicionais','[]'::jsonb))
    loop
      insert into public.pedido_item_adicionais (
        pedido_item_id, adicional_id, nome_adicional, preco
      )
      values (
        v_item_id,
        nullif(v_adicional->>'adicional_id','')::uuid,
        v_adicional->>'nome_adicional',
        (v_adicional->>'preco')::numeric
      );
    end loop;
  end loop;

  if v_session.cupom_id is not null then
    insert into public.cupons_usos (
      cupom_id, restaurante_id, cliente_id, pedido_id, valor_desconto_aplicado
    )
    values (
      v_session.cupom_id, v_session.restaurante_id, v_cliente_id, v_order_id, v_session.valor_desconto
    );
  end if;

  update public.clientes
  set total_pedidos = coalesce(total_pedidos,0) + 1,
      total_gasto = coalesce(total_gasto,0) + v_session.valor_total,
      updated_at = now()
  where id = v_cliente_id
    and restaurante_id = v_session.restaurante_id;

  select fidelidade_ativa, pontos_por_real
    into v_rest
  from public.restaurantes
  where id = v_session.restaurante_id;

  if coalesce(v_rest.fidelidade_ativa,false) then
    v_points := floor(v_session.valor_subtotal * coalesce(v_rest.pontos_por_real,1));
    if v_points > 0 then
      insert into public.pontos_historico (
        restaurante_id, cliente_id, pedido_id, pontos, tipo, descricao
      )
      values (
        v_session.restaurante_id, v_cliente_id, v_order_id, v_points, 'ganho_pedido',
        'Pontos ganhos com o pedido #' || v_codigo
      );

      update public.clientes
      set pontos_saldo = coalesce(pontos_saldo,0) + v_points,
          updated_at = now()
      where id = v_cliente_id
        and restaurante_id = v_session.restaurante_id;
    end if;
  end if;

  update public.mercadopago_checkout_sessions
  set payment_status = 'approved',
      payment_id = p_payment_id,
      payment_type = p_payment_type,
      pedido_id = v_order_id,
      updated_at = now()
  where id = v_session.id;

  return jsonb_build_object(
    'success',true,
    'pedido_id',v_order_id,
    'codigo_pedido',v_codigo,
    'valor_total',v_session.valor_total,
    'already_processed',false
  );
end;
$function$


revoke all on function public.mercadopago_criar_sessao_checkout(jsonb) from public, anon, authenticated;
revoke all on function public.mercadopago_finalizar_checkout(uuid,text,text) from public, anon, authenticated;
grant execute on function public.mercadopago_criar_sessao_checkout(jsonb) to service_role;
grant execute on function public.mercadopago_finalizar_checkout(uuid,text,text) to service_role;

comment on table public.mercadopago_checkout_sessions is
  'Checkout Pro sessions. Order records are created only after the Mercado Pago payment is verified as approved.';

commit;
