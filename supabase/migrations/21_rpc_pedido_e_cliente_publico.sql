-- ==============================================================================
-- MIGRATION 21: RPCs COM SECURITY DEFINER PARA FLUXO PÚBLICO SEGURO E ISOLADO
-- Permite que clientes façam pedidos e consultem seus dados anonimamente no
-- cardápio público sem depender da sessão/autenticação da conta do restaurante.
-- ==============================================================================

-- 1. RPC: Obter ou criar cliente público isolado por restaurante
CREATE OR REPLACE FUNCTION public.obter_ou_criar_cliente_publico(
  p_restaurante_id UUID,
  p_telefone TEXT,
  p_nome TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_empresa_id UUID;
  v_clean_phone TEXT;
  v_clean_name TEXT;
  v_cliente RECORD;
BEGIN
  -- 1. Validar e obter a empresa do restaurante
  SELECT empresa_id INTO v_empresa_id
  FROM public.restaurantes
  WHERE id = p_restaurante_id AND status = 'ativo';

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado ou inativo';
  END IF;

  -- 2. Limpar e validar telefone
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 OR LENGTH(v_clean_phone) > 11 THEN
    RAISE EXCEPTION 'Telefone inválido. Informe DDD + 8 ou 9 dígitos.';
  END IF;

  v_clean_name := TRIM(COALESCE(p_nome, 'Cliente'));
  IF v_clean_name = '' THEN
    v_clean_name := 'Cliente';
  END IF;

  -- 3. Localizar cliente existente no restaurante
  SELECT * INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id AND telefone = v_clean_phone
  LIMIT 1;

  IF v_cliente.id IS NOT NULL THEN
    -- Atualizar nome se foi informado um nome mais completo
    IF v_clean_name <> 'Cliente' AND LENGTH(v_clean_name) > LENGTH(COALESCE(v_cliente.nome, '')) THEN
      UPDATE public.clientes
      SET nome = v_clean_name, updated_at = NOW()
      WHERE id = v_cliente.id;
      v_cliente.nome := v_clean_name;
    END IF;
  ELSE
    -- Inserir novo cliente vinculado estritamente a este restaurante
    INSERT INTO public.clientes (
      empresa_id,
      restaurante_id,
      nome,
      telefone,
      pontos_saldo,
      total_pedidos,
      total_gasto,
      has_password
    )
    VALUES (
      v_empresa_id,
      p_restaurante_id,
      v_clean_name,
      v_clean_phone,
      0,
      0,
      0.00,
      FALSE
    )
    RETURNING * INTO v_cliente;
  END IF;

  -- 4. Retornar apenas dados públicos/não sensíveis do cliente para a sessão do cardápio
  RETURN jsonb_build_object(
    'id', v_cliente.id,
    'empresa_id', v_cliente.empresa_id,
    'restaurante_id', v_cliente.restaurante_id,
    'nome', v_cliente.nome,
    'telefone', v_cliente.telefone,
    'email', v_cliente.email,
    'documento', v_cliente.documento,
    'pontos_saldo', COALESCE(v_cliente.pontos_saldo, 0),
    'total_pedidos', COALESCE(v_cliente.total_pedidos, 0),
    'total_gasto', COALESCE(v_cliente.total_gasto, 0.00),
    'has_password', COALESCE(v_cliente.has_password, FALSE),
    'created_at', v_cliente.created_at
  );
END;
$$;

-- Conceder permissão de execução para visitantes anônimos e autenticados
GRANT EXECUTE ON FUNCTION public.obter_ou_criar_cliente_publico(UUID, TEXT, TEXT) TO anon, authenticated, service_role;


-- 2. RPC: Criar pedido público completo e seguro
CREATE OR REPLACE FUNCTION public.criar_pedido_publico(p_dados JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_restaurante_id UUID;
  v_empresa_id UUID;
  v_rest_status TEXT;
  v_aceita_pedidos BOOLEAN;
  v_taxa_entrega_padrao NUMERIC(10,2);
  v_pedido_minimo NUMERIC(10,2);

  v_cliente_telefone TEXT;
  v_cliente_nome TEXT;
  v_cliente_id UUID;

  v_tipo_entrega TEXT;
  v_forma_pagamento TEXT;
  v_endereco_entrega TEXT;
  v_mesa_numero TEXT;
  v_troco_para NUMERIC(10,2);
  v_observacao TEXT;
  v_cupom_codigo TEXT;

  v_subtotal NUMERIC(10,2) := 0.00;
  v_desconto NUMERIC(10,2) := 0.00;
  v_taxa_entrega NUMERIC(10,2) := 0.00;
  v_valor_total NUMERIC(10,2) := 0.00;

  v_cupom RECORD;
  v_item JSONB;
  v_adicional JSONB;
  v_item_id UUID;
  v_item_subtotal NUMERIC(10,2);
  v_adicionais_total NUMERIC(10,2);

  v_pedido_id UUID;
  v_num_seq BIGINT;
  v_codigo_pedido TEXT;
BEGIN
  -- 1. Extrair e validar dados do restaurante
  v_restaurante_id := (p_dados->>'restaurante_id')::UUID;
  IF v_restaurante_id IS NULL THEN
    RAISE EXCEPTION 'Identificador do restaurante é obrigatório';
  END IF;

  SELECT 
    empresa_id, status, aceita_pedidos, COALESCE(taxa_entrega_padrao, 0.00), COALESCE(pedido_minimo, 0.00)
  INTO 
    v_empresa_id, v_rest_status, v_aceita_pedidos, v_taxa_entrega_padrao, v_pedido_minimo
  FROM public.restaurantes
  WHERE id = v_restaurante_id;

  IF v_empresa_id IS NULL OR v_rest_status <> 'ativo' THEN
    RAISE EXCEPTION 'Restaurante indisponível ou inativo no momento';
  END IF;

  IF v_aceita_pedidos = FALSE THEN
    RAISE EXCEPTION 'O restaurante não está aceitando pedidos no momento';
  END IF;

  -- 2. Limpar e validar telefone e nome do cliente
  v_cliente_telefone := regexp_replace(COALESCE(p_dados->>'cliente_telefone', ''), '\D', '', 'g');
  IF LENGTH(v_cliente_telefone) < 10 OR LENGTH(v_cliente_telefone) > 11 THEN
    RAISE EXCEPTION 'Telefone do cliente é obrigatório e deve ter DDD válido';
  END IF;

  v_cliente_nome := TRIM(COALESCE(p_dados->>'cliente_nome', 'Cliente'));
  IF v_cliente_nome = '' THEN
    v_cliente_nome := 'Cliente';
  END IF;

  -- 3. Identificar ou criar cliente vinculado ao restaurante
  SELECT id INTO v_cliente_id
  FROM public.clientes
  WHERE restaurante_id = v_restaurante_id AND telefone = v_cliente_telefone
  LIMIT 1;

  IF v_cliente_id IS NOT NULL THEN
    IF v_cliente_nome <> 'Cliente' THEN
      UPDATE public.clientes 
      SET nome = v_cliente_nome, updated_at = NOW() 
      WHERE id = v_cliente_id;
    END IF;
  ELSE
    INSERT INTO public.clientes (empresa_id, restaurante_id, nome, telefone)
    VALUES (v_empresa_id, v_restaurante_id, v_cliente_nome, v_cliente_telefone)
    RETURNING id INTO v_cliente_id;
  END IF;

  -- 4. Parâmetros de entrega e pagamento
  v_tipo_entrega := COALESCE(p_dados->>'tipo_entrega', 'delivery');
  IF v_tipo_entrega NOT IN ('delivery', 'retirada', 'mesa') THEN
    v_tipo_entrega := 'delivery';
  END IF;

  v_forma_pagamento := COALESCE(p_dados->>'forma_pagamento', 'pix');
  IF v_forma_pagamento NOT IN ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro') THEN
    v_forma_pagamento := 'pix';
  END IF;

  v_mesa_numero := NULLIF(TRIM(COALESCE(p_dados->>'mesa_numero', '')), '');
  v_endereco_entrega := NULLIF(TRIM(COALESCE(p_dados->>'endereco_entrega', '')), '');
  v_observacao := NULLIF(TRIM(COALESCE(p_dados->>'observacao', '')), '');

  IF (p_dados->>'troco_para') IS NOT NULL AND (p_dados->>'troco_para') <> '' THEN
    v_troco_para := (p_dados->>'troco_para')::NUMERIC;
  ELSE
    v_troco_para := NULL;
  END IF;

  -- Salvar endereço detalhado em enderecos_clientes se informado
  IF v_tipo_entrega = 'delivery' AND p_dados->'endereco_detalhes' IS NOT NULL THEN
    BEGIN
      INSERT INTO public.enderecos_clientes (
        cliente_id,
        logradouro,
        numero,
        complemento,
        bairro,
        cidade,
        estado,
        cep,
        referencia
      ) VALUES (
        v_cliente_id,
        COALESCE(p_dados->'endereco_detalhes'->>'logradouro', 'Rua'),
        COALESCE(p_dados->'endereco_detalhes'->>'numero', 'S/N'),
        NULLIF(p_dados->'endereco_detalhes'->>'complemento', ''),
        COALESCE(p_dados->'endereco_detalhes'->>'bairro', 'Bairro'),
        COALESCE(p_dados->'endereco_detalhes'->>'cidade', 'Cidade'),
        COALESCE(p_dados->'endereco_detalhes'->>'estado', 'MG'),
        NULLIF(p_dados->'endereco_detalhes'->>'cep', ''),
        NULLIF(p_dados->'endereco_detalhes'->>'referencia', '')
      );
    EXCEPTION WHEN OTHERS THEN
      -- Silencia falha não crítica de endereço detalhado
    END;
  END IF;

  -- 5. Calcular subtotal a partir dos itens recebidos
  IF p_dados->'itens' IS NULL OR jsonb_array_length(p_dados->'itens') = 0 THEN
    RAISE EXCEPTION 'O pedido deve conter pelo menos um item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
      END LOOP;
    END IF;

    v_item_subtotal := (COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00)) * COALESCE((v_item->>'quantidade')::INT, 1);
    v_subtotal := v_subtotal + v_item_subtotal;
  END LOOP;

  -- 6. Validar pedido mínimo do restaurante
  IF v_pedido_minimo > 0 AND v_subtotal < v_pedido_minimo THEN
    RAISE EXCEPTION 'O valor mínimo do pedido neste restaurante é de R$ %', TO_CHAR(v_pedido_minimo, 'FM999990.00');
  END IF;

  -- 7. Taxa de entrega
  IF v_tipo_entrega = 'delivery' THEN
    v_taxa_entrega := v_taxa_entrega_padrao;
  ELSE
    v_taxa_entrega := 0.00;
  END IF;

  -- 8. Validar e aplicar cupom de desconto se houver
  v_cupom_codigo := NULLIF(UPPER(TRIM(COALESCE(p_dados->>'cupom_codigo', ''))), '');
  IF v_cupom_codigo IS NOT NULL THEN
    SELECT * INTO v_cupom
    FROM public.cupons
    WHERE restaurante_id = v_restaurante_id 
      AND UPPER(codigo) = v_cupom_codigo 
      AND status = 'ativo'
      AND (valido_ate IS NULL OR valido_ate >= NOW())
    LIMIT 1;

    IF v_cupom.id IS NOT NULL THEN
      IF v_subtotal >= COALESCE(v_cupom.valor_minimo_pedido, 0.00) THEN
        IF v_cupom.tipo_desconto = 'porcentagem' THEN
          v_desconto := ROUND((v_subtotal * (v_cupom.valor_desconto / 100.0)), 2);
        ELSE
          v_desconto := LEAST(v_subtotal, v_cupom.valor_desconto);
        END IF;
      END IF;
    END IF;
  END IF;

  v_valor_total := GREATEST(0.00, v_subtotal - v_desconto + v_taxa_entrega);

  -- 9. Inserir Pedido Principal em public.pedidos
  INSERT INTO public.pedidos (
    empresa_id,
    restaurante_id,
    cliente_id,
    tipo_entrega,
    status,
    mesa_numero,
    endereco_entrega,
    valor_subtotal,
    valor_desconto,
    taxa_entrega,
    valor_total,
    forma_pagamento,
    status_pagamento,
    observacao
  ) VALUES (
    v_empresa_id,
    v_restaurante_id,
    v_cliente_id,
    v_tipo_entrega,
    'novo',
    v_mesa_numero,
    v_endereco_entrega,
    v_subtotal,
    v_desconto,
    v_taxa_entrega,
    v_valor_total,
    v_forma_pagamento,
    'pendente',
    v_observacao
  )
  RETURNING id, numero_sequencial INTO v_pedido_id, v_num_seq;

  -- 10. Atualizar código do pedido legível (#1042)
  v_codigo_pedido := '#' || (1000 + v_num_seq)::TEXT;
  UPDATE public.pedidos 
  SET codigo_pedido = v_codigo_pedido 
  WHERE id = v_pedido_id;

  -- 11. Inserir Itens do Pedido e Adicionais
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    INSERT INTO public.pedido_itens (
      pedido_id,
      produto_id,
      nome_produto,
      quantidade,
      preco_unitario,
      valor_total,
      observacao
    ) VALUES (
      v_pedido_id,
      NULLIF(v_item->>'produto_id', '')::UUID,
      COALESCE(v_item->>'nome_produto', 'Item'),
      COALESCE((v_item->>'quantidade')::INT, 1),
      COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00),
      (COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00)) * COALESCE((v_item->>'quantidade')::INT, 1),
      NULLIF(v_item->>'observacao', '')
    )
    RETURNING id INTO v_item_id;

    -- Inserir Adicionais deste item
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        INSERT INTO public.pedido_item_adicionais (
          pedido_item_id,
          adicional_id,
          nome_adicional,
          preco
        ) VALUES (
          v_item_id,
          NULLIF(v_adicional->>'adicional_id', '')::UUID,
          COALESCE(v_adicional->>'nome_adicional', 'Adicional'),
          COALESCE((v_adicional->>'preco')::NUMERIC, 0.00)
        );
      END LOOP;
    END IF;
  END LOOP;

  -- 12. Registrar uso do cupom se aplicável
  IF v_cupom.id IS NOT NULL AND v_desconto > 0 THEN
    BEGIN
      INSERT INTO public.cupons_usos (
        cupom_id,
        restaurante_id,
        cliente_id,
        pedido_id,
        valor_desconto_aplicado
      ) VALUES (
        v_cupom.id,
        v_restaurante_id,
        v_cliente_id,
        v_pedido_id,
        v_desconto
      );
    EXCEPTION WHEN OTHERS THEN
      -- Falha não bloqueia o pedido
    END;
  END IF;

  -- 13. Acumular pontos de fidelidade (1 ponto por real gasto no subtotal) e estatísticas do cliente
  IF v_cliente_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.pontos_historico (
        restaurante_id,
        cliente_id,
        pedido_id,
        pontos,
        tipo,
        descricao
      ) VALUES (
        v_restaurante_id,
        v_cliente_id,
        v_pedido_id,
        FLOOR(v_subtotal)::INT,
        'ganho_pedido',
        'Pontos ganhos no pedido ' || v_codigo_pedido
      );

      UPDATE public.clientes
      SET 
        pontos_saldo = COALESCE(pontos_saldo, 0) + FLOOR(v_subtotal)::INT,
        total_pedidos = COALESCE(total_pedidos, 0) + 1,
        total_gasto = COALESCE(total_gasto, 0.00) + v_valor_total,
        updated_at = NOW()
      WHERE id = v_cliente_id;
    EXCEPTION WHEN OTHERS THEN
      -- Não bloqueia finalização do pedido
    END;
  END IF;

  -- 14. Retornar resposta completa em JSON
  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'codigo_pedido', v_codigo_pedido,
    'numero_sequencial', v_num_seq,
    'empresa_id', v_empresa_id,
    'restaurante_id', v_restaurante_id,
    'cliente_id', v_cliente_id,
    'cliente_nome', v_cliente_nome,
    'cliente_telefone', v_cliente_telefone,
    'tipo_entrega', v_tipo_entrega,
    'status', 'novo',
    'mesa_numero', v_mesa_numero,
    'endereco_entrega', v_endereco_entrega,
    'valor_subtotal', v_subtotal,
    'valor_desconto', v_desconto,
    'taxa_entrega', v_taxa_entrega,
    'valor_total', v_valor_total,
    'forma_pagamento', v_forma_pagamento,
    'status_pagamento', 'pendente',
    'observacao', v_observacao,
    'created_at', NOW()
  );
END;
$$;

-- Conceder permissão de execução para visitantes anônimos e autenticados
GRANT EXECUTE ON FUNCTION public.criar_pedido_publico(JSONB) TO anon, authenticated, service_role;


-- 3. RPC: Consultar pedidos do cliente no restaurante específico
CREATE OR REPLACE FUNCTION public.consultar_pedidos_cliente_publico(
  p_restaurante_id UUID,
  p_telefone TEXT,
  p_cliente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone TEXT;
  v_result JSONB;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');

  IF (v_clean_phone = '' OR LENGTH(v_clean_phone) < 10) AND p_cliente_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'codigo_pedido', p.codigo_pedido,
        'numero_sequencial', p.numero_sequencial,
        'restaurante_id', p.restaurante_id,
        'cliente_id', p.cliente_id,
        'cliente_nome', COALESCE(c.nome, 'Cliente'),
        'cliente_telefone', COALESCE(c.telefone, v_clean_phone),
        'tipo_entrega', p.tipo_entrega,
        'status', p.status,
        'mesa_numero', p.mesa_numero,
        'endereco_entrega', p.endereco_entrega,
        'valor_subtotal', p.valor_subtotal,
        'valor_desconto', p.valor_desconto,
        'taxa_entrega', p.taxa_entrega,
        'valor_total', p.valor_total,
        'forma_pagamento', p.forma_pagamento,
        'status_pagamento', p.status_pagamento,
        'observacao', p.observacao,
        'created_at', p.created_at,
        'itens', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', pi.id,
                'produto_id', pi.produto_id,
                'nome_produto', pi.nome_produto,
                'quantidade', pi.quantidade,
                'preco_unitario', pi.preco_unitario,
                'valor_total', pi.valor_total,
                'observacao', pi.observacao,
                'adicionais', (
                  SELECT COALESCE(
                    jsonb_agg(
                      jsonb_build_object(
                        'id', pia.id,
                        'nome_adicional', pia.nome_adicional,
                        'preco', pia.preco
                      )
                    ),
                    '[]'::jsonb
                  )
                  FROM public.pedido_item_adicionais pia
                  WHERE pia.pedido_item_id = pi.id
                )
              )
            ),
            '[]'::jsonb
          )
          FROM public.pedido_itens pi
          WHERE pi.pedido_id = p.id
        )
      )
      ORDER BY p.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM public.pedidos p
  LEFT JOIN public.clientes c ON c.id = p.cliente_id
  WHERE p.restaurante_id = p_restaurante_id
    AND (
      (p_cliente_id IS NOT NULL AND p.cliente_id = p_cliente_id)
      OR (v_clean_phone <> '' AND c.telefone = v_clean_phone)
    );

  RETURN v_result;
END;
$$;

-- Conceder permissão de execução para visitantes anônimos e autenticados
GRANT EXECUTE ON FUNCTION public.consultar_pedidos_cliente_publico(UUID, TEXT, UUID) TO anon, authenticated, service_role;
