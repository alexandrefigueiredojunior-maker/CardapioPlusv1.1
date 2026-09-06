-- ==============================================================================
-- MIGRATION 23: ENDEREÇO DE ENTREGA NO CLIENTE E ATUALIZAÇÃO DAS RPCS
-- ==============================================================================

-- 1. Garantir que a coluna endereco_entrega JSONB exista na tabela public.clientes
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS endereco_entrega JSONB;

-- 2. Atualizar RPC find_or_create_public_customer para retornar o endereco_entrega
CREATE OR REPLACE FUNCTION public.find_or_create_public_customer(
  p_restaurante_id UUID,
  p_empresa_id UUID DEFAULT NULL,
  p_nome TEXT DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_empresa_id UUID := p_empresa_id;
  v_clean_phone TEXT;
  v_clean_name TEXT;
  v_cliente RECORD;
BEGIN
  -- Validar e normalizar telefone
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 OR LENGTH(v_clean_phone) > 11 THEN
    RAISE EXCEPTION 'Telefone inválido. Informe DDD + número.';
  END IF;

  -- Se p_empresa_id não foi passado, resolver a partir do restaurante
  IF v_empresa_id IS NULL THEN
    SELECT empresa_id INTO v_empresa_id
    FROM public.restaurantes
    WHERE id = p_restaurante_id;
  END IF;

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado ou inválido';
  END IF;

  -- Normalizar nome
  v_clean_name := TRIM(COALESCE(p_nome, 'Cliente'));
  IF v_clean_name = '' THEN
    v_clean_name := 'Cliente';
  END IF;

  -- 1. Procurar cliente por restaurante_id e telefone normalizado
  SELECT * INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND telefone = v_clean_phone
  ORDER BY created_at ASC
  LIMIT 1;

  -- 2. Se existir, atualizar nome se for mais relevante e retornar
  IF v_cliente.id IS NOT NULL THEN
    IF v_clean_name <> 'Cliente' AND LENGTH(v_clean_name) > LENGTH(COALESCE(v_cliente.nome, '')) THEN
      UPDATE public.clientes
      SET nome = v_clean_name, updated_at = NOW()
      WHERE id = v_cliente.id;
      v_cliente.nome := v_clean_name;
    END IF;
  ELSE
    -- 3. Se não existir, criar um novo cliente estritamente isolado para este restaurante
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

  -- Retornar os dados do cliente de forma segura em JSON incluindo endereco_entrega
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
    'endereco_entrega', v_cliente.endereco_entrega,
    'created_at', v_cliente.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_or_create_public_customer(UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 3. Atualizar RPC criar_pedido_publico para salvar endereco_entrega em public.clientes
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

  v_prod_preco NUMERIC(10,2);
  v_prod_disponivel BOOLEAN;
  v_prod_nome TEXT;

  v_adic_preco NUMERIC(10,2);
  v_adic_disponivel BOOLEAN;
  v_adic_nome TEXT;

  v_pedido_id UUID;
  v_numero_pedido INTEGER;
  v_numero_formatado TEXT;
  v_taxa_percentual_aplicada NUMERIC(5,2) := 0.00;

  v_pontos_ganhos INTEGER := 0;
  v_pontos_por_real NUMERIC(10,2) := 1.00;
  v_fidelidade_ativa BOOLEAN := FALSE;
  v_endereco_detalhes JSONB := NULL;
BEGIN
  -- 1. Validar e obter restaurante
  IF (p_dados->>'restaurante_id') IS NULL THEN
    RAISE EXCEPTION 'ID do restaurante não informado';
  END IF;
  v_restaurante_id := (p_dados->>'restaurante_id')::UUID;

  SELECT
    empresa_id,
    COALESCE(status, 'ativo'),
    COALESCE(aceita_pedidos, true),
    COALESCE(taxa_entrega_padrao, 0.00),
    COALESCE(pedido_minimo, 0.00)
  INTO
    v_empresa_id,
    v_rest_status,
    v_aceita_pedidos,
    v_taxa_entrega_padrao,
    v_pedido_minimo
  FROM public.restaurantes
  WHERE id = v_restaurante_id;

  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado';
  END IF;

  IF v_rest_status <> 'ativo' OR NOT v_aceita_pedidos THEN
    RAISE EXCEPTION 'Este restaurante está temporariamente fechado para novos pedidos';
  END IF;

  -- 2. Validar dados do cliente
  v_cliente_telefone := regexp_replace(COALESCE(p_dados->>'cliente_telefone', ''), '\D', '', 'g');
  IF LENGTH(v_cliente_telefone) < 10 OR LENGTH(v_cliente_telefone) > 11 THEN
    RAISE EXCEPTION 'Telefone do cliente inválido. Informe DDD + número.';
  END IF;

  v_cliente_nome := TRIM(COALESCE(p_dados->>'cliente_nome', 'Cliente'));
  IF v_cliente_nome = '' THEN
    v_cliente_nome := 'Cliente';
  END IF;

  -- 3. Localizar ou criar cliente isolado para este restaurante
  SELECT id INTO v_cliente_id
  FROM public.clientes
  WHERE restaurante_id = v_restaurante_id
    AND telefone = v_cliente_telefone
  ORDER BY created_at ASC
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
  v_endereco_detalhes := p_dados->'endereco_detalhes';

  IF (p_dados->>'troco_para') IS NOT NULL AND (p_dados->>'troco_para') <> '' THEN
    v_troco_para := (p_dados->>'troco_para')::NUMERIC;
  ELSE
    v_troco_para := NULL;
  END IF;

  -- Atualizar endereco_entrega do cliente se for delivery e houver detalhes
  IF v_tipo_entrega = 'delivery' AND v_endereco_detalhes IS NOT NULL AND v_endereco_detalhes <> 'null'::jsonb THEN
    BEGIN
      UPDATE public.clientes
      SET endereco_entrega = v_endereco_detalhes,
          updated_at = NOW()
      WHERE id = v_cliente_id;
    EXCEPTION WHEN OTHERS THEN
      -- Silencia falha não crítica de atualização de endereço no cliente
    END;

    -- Salvar também na tabela auxiliar se configurada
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
        COALESCE(v_endereco_detalhes->>'logradouro', v_endereco_detalhes->>'rua', 'Rua'),
        COALESCE(v_endereco_detalhes->>'numero', 'S/N'),
        NULLIF(v_endereco_detalhes->>'complemento', ''),
        COALESCE(v_endereco_detalhes->>'bairro', 'Bairro'),
        COALESCE(v_endereco_detalhes->>'cidade', 'Cidade'),
        COALESCE(v_endereco_detalhes->>'estado', 'MG'),
        NULLIF(v_endereco_detalhes->>'cep', ''),
        NULLIF(v_endereco_detalhes->>'referencia', '')
      );
    EXCEPTION WHEN OTHERS THEN
      -- Silencia falha de inserção secundária
    END;
  END IF;

  -- 5. Calcular subtotal a partir dos itens recebidos
  IF p_dados->'itens' IS NULL OR jsonb_array_length(p_dados->'itens') = 0 THEN
    RAISE EXCEPTION 'O pedido deve conter pelo menos um item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    IF (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN
      SELECT preco, disponivel, nome
      INTO v_prod_preco, v_prod_disponivel, v_prod_nome
      FROM public.produtos
      WHERE id = (v_item->>'produto_id')::UUID
        AND restaurante_id = v_restaurante_id;

      IF v_prod_preco IS NULL THEN
        RAISE EXCEPTION 'Produto "%" não encontrado neste restaurante', COALESCE(v_item->>'nome_produto', 'desconhecido');
      END IF;

      IF NOT v_prod_disponivel THEN
        RAISE EXCEPTION 'O produto "%" está indisponível no momento', v_prod_nome;
      END IF;
    ELSE
      v_prod_preco := COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00);
    END IF;

    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        IF (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN
          SELECT preco, disponivel, nome
          INTO v_adic_preco, v_adic_disponivel, v_adic_nome
          FROM public.adicionais
          WHERE id = (v_adicional->>'adicional_id')::UUID
            AND restaurante_id = v_restaurante_id;

          IF v_adic_preco IS NOT NULL THEN
            v_adicionais_total := v_adicionais_total + v_adic_preco;
          ELSE
            v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
          END IF;
        ELSE
          v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
        END IF;
      END LOOP;
    END IF;

    v_item_subtotal := (v_prod_preco + v_adicionais_total) * COALESCE((v_item->>'quantidade')::INTEGER, 1);
    v_subtotal := v_subtotal + v_item_subtotal;
  END LOOP;

  -- Validar pedido mínimo
  IF v_pedido_minimo > 0 AND v_subtotal < v_pedido_minimo THEN
    RAISE EXCEPTION 'O valor mínimo para pedidos neste restaurante é R$ %', TRIM(TO_CHAR(v_pedido_minimo, '999990.00'));
  END IF;

  -- 6. Taxa de entrega
  IF v_tipo_entrega = 'delivery' THEN
    v_taxa_entrega := v_taxa_entrega_padrao;
  ELSE
    v_taxa_entrega := 0.00;
  END IF;

  -- 7. Validar cupom de desconto
  v_cupom_codigo := NULLIF(UPPER(TRIM(COALESCE(p_dados->>'cupom_codigo', ''))), '');
  IF v_cupom_codigo IS NOT NULL THEN
    SELECT * INTO v_cupom
    FROM public.cupons
    WHERE restaurante_id = v_restaurante_id
      AND UPPER(TRIM(codigo)) = v_cupom_codigo
      AND status = 'ativo'
      AND (valido_ate IS NULL OR valido_ate >= NOW());

    IF v_cupom.id IS NOT NULL THEN
      IF v_subtotal >= COALESCE(v_cupom.valor_minimo_pedido, 0.00) THEN
        IF v_cupom.tipo_desconto = 'porcentagem' THEN
          v_desconto := ROUND((v_subtotal * (v_cupom.valor_desconto / 100.0)), 2);
        ELSE
          v_desconto := LEAST(v_cupom.valor_desconto, v_subtotal);
        END IF;
      END IF;
    END IF;
  END IF;

  -- 8. Calcular valor total final
  v_valor_total := GREATEST(0.00, v_subtotal - v_desconto + v_taxa_entrega);

  -- 9. Gerar número sequencial do pedido
  SELECT COALESCE(MAX(numero_pedido), 0) + 1 INTO v_numero_pedido
  FROM public.pedidos
  WHERE restaurante_id = v_restaurante_id;

  v_numero_formatado := '#' || LPAD(v_numero_pedido::TEXT, 4, '0');

  -- 10. Inserir pedido no banco (preservando endereco_entrega como snapshot textual)
  INSERT INTO public.pedidos (
    empresa_id,
    restaurante_id,
    cliente_id,
    numero_pedido,
    tipo_entrega,
    status_operacional,
    forma_pagamento,
    status_pagamento,
    endereco_entrega,
    mesa_numero,
    troco_para,
    observacao,
    valor_subtotal,
    desconto,
    taxa_entrega,
    valor_total,
    taxa_percentual_aplicada,
    cupom_id
  ) VALUES (
    v_empresa_id,
    v_restaurante_id,
    v_cliente_id,
    v_numero_pedido,
    v_tipo_entrega,
    'recebido',
    v_forma_pagamento,
    CASE WHEN v_forma_pagamento = 'pix' THEN 'pendente' ELSE 'aguardando' END,
    v_endereco_entrega,
    v_mesa_numero,
    v_troco_para,
    v_observacao,
    v_subtotal,
    v_desconto,
    v_taxa_entrega,
    v_valor_total,
    v_taxa_percentual_aplicada,
    v_cupom.id
  )
  RETURNING id INTO v_pedido_id;

  -- 11. Inserir itens e adicionais do pedido
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_dados->'itens')
  LOOP
    IF (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN
      SELECT preco, nome INTO v_prod_preco, v_prod_nome
      FROM public.produtos
      WHERE id = (v_item->>'produto_id')::UUID;
    ELSE
      v_prod_preco := COALESCE((v_item->>'preco_unitario')::NUMERIC, 0.00);
      v_prod_nome := COALESCE(v_item->>'nome_produto', 'Item');
    END IF;

    v_adicionais_total := 0.00;
    IF v_item->'adicionais' IS NOT NULL AND jsonb_array_length(v_item->'adicionais') > 0 THEN
      FOR v_adicional IN SELECT * FROM jsonb_array_elements(v_item->'adicionais')
      LOOP
        v_adicionais_total := v_adicionais_total + COALESCE((v_adicional->>'preco')::NUMERIC, 0.00);
      END LOOP;
    END IF;

    v_item_subtotal := (v_prod_preco + v_adicionais_total) * COALESCE((v_item->>'quantidade')::INTEGER, 1);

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
      CASE WHEN (v_item->>'produto_id') IS NOT NULL AND (v_item->>'produto_id') <> '' THEN (v_item->>'produto_id')::UUID ELSE NULL END,
      COALESCE(v_item->>'nome_produto', v_prod_nome),
      COALESCE((v_item->>'quantidade')::INTEGER, 1),
      v_prod_preco,
      v_item_subtotal,
      NULLIF(TRIM(COALESCE(v_item->>'observacao', '')), '')
    )
    RETURNING id INTO v_item_id;

    -- Inserir adicionais deste item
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
          CASE WHEN (v_adicional->>'adicional_id') IS NOT NULL AND (v_adicional->>'adicional_id') <> '' THEN (v_adicional->>'adicional_id')::UUID ELSE NULL END,
          COALESCE(v_adicional->>'nome_adicional', 'Adicional'),
          COALESCE((v_adicional->>'preco')::NUMERIC, 0.00)
        );
      END LOOP;
    END IF;
  END LOOP;

  -- 12. Atualizar métricas do cliente e creditar pontos de fidelidade
  UPDATE public.clientes
  SET total_pedidos = COALESCE(total_pedidos, 0) + 1,
      total_gasto = COALESCE(total_gasto, 0.00) + v_valor_total,
      updated_at = NOW()
  WHERE id = v_cliente_id;

  -- Retornar resultado estruturado para o frontend
  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'numero_pedido', v_numero_pedido,
    'numero_formatado', v_numero_formatado,
    'status_operacional', 'recebido',
    'tipo_entrega', v_tipo_entrega,
    'valor_subtotal', v_subtotal,
    'desconto', v_desconto,
    'taxa_entrega', v_taxa_entrega,
    'valor_total', v_valor_total,
    'forma_pagamento', v_forma_pagamento,
    'cliente_id', v_cliente_id,
    'cliente_nome', v_cliente_nome,
    'cliente_telefone', v_cliente_telefone,
    'endereco_entrega', v_endereco_entrega
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_pedido_publico(JSONB) TO anon, authenticated, service_role;
