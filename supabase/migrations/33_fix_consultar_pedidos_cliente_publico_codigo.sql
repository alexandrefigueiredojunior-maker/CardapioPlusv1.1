-- ==============================================================================
-- MIGRATION 33: GARANTIR NUMERAÇÃO OFICIAL NA RPC consultar_pedidos_cliente_publico
-- Retorna sempre codigo_pedido, numero_pedido e numero_sequencial reais da tabela pedidos
-- para que o número exibido no cardápio público seja idêntico ao painel do restaurante.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.consultar_pedidos_cliente_publico(
  p_restaurante_id UUID,
  p_telefone TEXT DEFAULT NULL,
  p_cliente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID;
  v_target_cliente_id UUID := NULL;
  v_clean_phone TEXT := '';
  v_result JSONB;
BEGIN
  IF p_restaurante_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Prioridade 1: Cliente autenticado via Supabase Auth
  v_auth_uid := auth.uid();
  IF v_auth_uid IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE auth_user_id = v_auth_uid
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- Prioridade 2: cliente_id fornecido e pertencente a este restaurante
  IF v_target_cliente_id IS NULL AND p_cliente_id IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE id = p_cliente_id
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- Prioridade 3: Identificação por telefone deste restaurante
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');

  IF v_target_cliente_id IS NULL AND LENGTH(v_clean_phone) >= 10 THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE restaurante_id = p_restaurante_id
      AND regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = v_clean_phone
    LIMIT 1;
  END IF;

  IF v_target_cliente_id IS NULL AND (v_clean_phone = '' OR LENGTH(v_clean_phone) < 10) THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'codigo_pedido', COALESCE(
          NULLIF(TRIM(p.codigo_pedido), ''),
          CASE WHEN p.numero_pedido IS NOT NULL THEN '#' || LPAD(p.numero_pedido::TEXT, 4, '0') ELSE NULL END,
          CASE WHEN p.numero_sequencial IS NOT NULL THEN '#' || LPAD(p.numero_sequencial::TEXT, 4, '0') ELSE NULL END
        ),
        'numero_pedido', p.numero_pedido,
        'numero_sequencial', p.numero_sequencial,
        'restaurante_id', p.restaurante_id,
        'empresa_id', p.empresa_id,
        'cliente_id', p.cliente_id,
        'cliente_nome', COALESCE(c.nome, p.cliente_nome, 'Cliente'),
        'cliente_telefone', COALESCE(c.telefone, p.cliente_telefone, v_clean_phone),
        'tipo_entrega', p.tipo_entrega,
        'status', p.status,
        'status_operacional', COALESCE(p.status_operacional, p.status, 'recebido'),
        'mesa_numero', p.mesa_numero,
        'endereco_entrega', p.endereco_entrega,
        'valor_subtotal', p.valor_subtotal,
        'valor_desconto', COALESCE(p.valor_desconto, p.desconto, 0.00),
        'desconto', COALESCE(p.desconto, p.valor_desconto, 0.00),
        'taxa_entrega', COALESCE(p.taxa_entrega, 0.00),
        'valor_total', p.valor_total,
        'forma_pagamento', p.forma_pagamento,
        'status_pagamento', p.status_pagamento,
        'troco_para', p.troco_para,
        'observacao', p.observacao,
        'motivo_cancelamento', p.motivo_cancelamento,
        'horario_saida_entrega', p.horario_saida_entrega,
        'data_conclusao', p.data_conclusao,
        'created_at', p.created_at,
        'updated_at', p.updated_at,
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
      (v_target_cliente_id IS NOT NULL AND p.cliente_id = v_target_cliente_id)
      OR (v_clean_phone <> '' AND regexp_replace(COALESCE(c.telefone, p.cliente_telefone, ''), '\D', '', 'g') = v_clean_phone)
    );

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consultar_pedidos_cliente_publico(UUID, TEXT, UUID) TO anon, authenticated, service_role;
