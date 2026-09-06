-- ==============================================================================
-- MIGRATION 24: CONSULTA SEGURA DE PEDIDOS DO CLIENTE & ISOLAMENTO POR RESTAURANTE
-- ==============================================================================

-- 1. Remover policies públicas permissivas anteriores que utilizavam USING (TRUE)
DROP POLICY IF EXISTS "Leitura pública de pedidos para acompanhamento" ON public.pedidos;
DROP POLICY IF EXISTS "Leitura pública de itens do pedido" ON public.pedido_itens;
DROP POLICY IF EXISTS "Leitura pública de adicionais do pedido" ON public.pedido_item_adicionais;

-- 2. Garantir Policy Restritiva de SELECT para Clientes Autenticados e Operadores em public.pedidos
DROP POLICY IF EXISTS "cliente_autenticado_leitura_pedidos" ON public.pedidos;
CREATE POLICY "cliente_autenticado_leitura_pedidos"
  ON public.pedidos
  FOR SELECT
  TO authenticated
  USING (
    -- Cliente autenticado acessando seus próprios pedidos neste restaurante
    EXISTS (
      SELECT 1 FROM public.clientes c
      WHERE c.auth_user_id = auth.uid()
        AND c.id = public.pedidos.cliente_id
        AND c.restaurante_id = public.pedidos.restaurante_id
    )
    -- Operadores/Administradores do restaurante
    OR EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
        AND (
          ue.perfil = 'super_admin'
          OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.pedidos.empresa_id)
          OR (ue.restaurante_id = public.pedidos.restaurante_id)
        )
    )
  );

-- 3. Garantir Policy Restritiva de SELECT para Clientes Autenticados e Operadores em public.pedido_itens
DROP POLICY IF EXISTS "cliente_autenticado_leitura_pedido_itens" ON public.pedido_itens;
CREATE POLICY "cliente_autenticado_leitura_pedido_itens"
  ON public.pedido_itens
  FOR SELECT
  TO authenticated
  USING (
    -- Cliente autenticado acessando itens de seu próprio pedido
    EXISTS (
      SELECT 1 FROM public.pedidos p
      JOIN public.clientes c ON c.id = p.cliente_id
      WHERE p.id = public.pedido_itens.pedido_id
        AND c.auth_user_id = auth.uid()
        AND c.restaurante_id = p.restaurante_id
    )
    -- Operadores/Administradores do restaurante
    OR EXISTS (
      SELECT 1 FROM public.pedidos p
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE p.id = public.pedido_itens.pedido_id
        AND (
          ue.perfil = 'super_admin'
          OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = p.empresa_id)
          OR (ue.restaurante_id = p.restaurante_id)
        )
    )
  );

-- 4. Garantir Policy Restritiva de SELECT para Clientes Autenticados e Operadores em public.pedido_item_adicionais
DROP POLICY IF EXISTS "cliente_autenticado_leitura_pedido_item_adicionais" ON public.pedido_item_adicionais;
CREATE POLICY "cliente_autenticado_leitura_pedido_item_adicionais"
  ON public.pedido_item_adicionais
  FOR SELECT
  TO authenticated
  USING (
    -- Cliente autenticado acessando adicionais dos itens de seu próprio pedido
    EXISTS (
      SELECT 1 FROM public.pedido_itens pi
      JOIN public.pedidos p ON p.id = pi.pedido_id
      JOIN public.clientes c ON c.id = p.cliente_id
      WHERE pi.id = public.pedido_item_adicionais.pedido_item_id
        AND c.auth_user_id = auth.uid()
        AND c.restaurante_id = p.restaurante_id
    )
    -- Operadores/Administradores do restaurante
    OR EXISTS (
      SELECT 1 FROM public.pedido_itens pi
      JOIN public.pedidos p ON p.id = pi.pedido_id
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE pi.id = public.pedido_item_adicionais.pedido_item_id
        AND (
          ue.perfil = 'super_admin'
          OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = p.empresa_id)
          OR (ue.restaurante_id = p.restaurante_id)
        )
    )
  );

-- 5. RPC SECURITY DEFINER: Consultar pedidos do cliente no restaurante específico
-- Suporta:
--   a) Cliente autenticado via Auth (auth.uid() -> clientes.auth_user_id -> cliente_id)
--   b) Cliente_id validado para o restaurante_id
--   c) Cliente anônimo via telefone normalizado estritamente no restaurante_id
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
  -- Validação de segurança: restaurante_id é obrigatório
  IF p_restaurante_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  -- 1. Se chamador for autenticado no Supabase Auth, buscar cliente associado neste restaurante
  v_auth_uid := auth.uid();
  IF v_auth_uid IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE auth_user_id = v_auth_uid
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- 2. Se cliente_id foi passado como parâmetro e ainda não identificou, validar pertencimento ao restaurante
  IF v_target_cliente_id IS NULL AND p_cliente_id IS NOT NULL THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE id = p_cliente_id
      AND restaurante_id = p_restaurante_id
    LIMIT 1;
  END IF;

  -- 3. Se telefone foi fornecido, normalizar dígitos
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');

  -- Se não identificou cliente pelo ID mas o telefone for válido, buscar cliente deste restaurante
  IF v_target_cliente_id IS NULL AND LENGTH(v_clean_phone) >= 10 THEN
    SELECT id INTO v_target_cliente_id
    FROM public.clientes
    WHERE restaurante_id = p_restaurante_id
      AND regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') = v_clean_phone
    LIMIT 1;
  END IF;

  -- Se não encontrou cliente e também não há telefone válido, aborta com lista vazia
  IF v_target_cliente_id IS NULL AND (v_clean_phone = '' OR LENGTH(v_clean_phone) < 10) THEN
    RETURN '[]'::jsonb;
  END IF;

  -- 4. Construir o JSON de retorno com pedidos e itens com isolamento estrito por restaurante
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'codigo_pedido', COALESCE(p.codigo_pedido, '#' || LPAD(COALESCE(p.numero_pedido, p.numero_sequencial, 1)::TEXT, 4, '0')),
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

-- 6. Conceder permissão de execução da RPC para anon, authenticated e service_role
GRANT EXECUTE ON FUNCTION public.consultar_pedidos_cliente_publico(UUID, TEXT, UUID) TO anon, authenticated, service_role;
