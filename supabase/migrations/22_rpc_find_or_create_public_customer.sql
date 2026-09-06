-- ==============================================================================
-- MIGRATION 22: RPC FIND_OR_CREATE_PUBLIC_CUSTOMER E PROTEÇÃO DE DUPLICIDADE
-- ==============================================================================

-- 1. Consulta para identificar clientes duplicados (restaurante_id + telefone):
-- SELECT restaurante_id, telefone, COUNT(*) AS total, ARRAY_AGG(id) AS ids
-- FROM public.clientes
-- WHERE telefone IS NOT NULL AND telefone <> ''
-- GROUP BY restaurante_id, telefone
-- HAVING COUNT(*) > 1;

-- 2. RPC SECURITY DEFINER: find_or_create_public_customer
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

  -- Retornar os dados do cliente de forma segura em JSON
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

-- Permissões de execução
GRANT EXECUTE ON FUNCTION public.find_or_create_public_customer(UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;
