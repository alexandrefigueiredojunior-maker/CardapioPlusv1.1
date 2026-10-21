-- ==============================================================================
-- MIGRATION 29: RESOLUÇÃO DE DUPLICIDADE DE CLIENTES E SINCRONIZAÇÃO DE PHONE NO AUTH
-- 1. Unificação de clientes duplicados existentes
-- 2. Normalização e índice UNIQUE em public.clientes (restaurante_id, telefone)
-- 3. Atualização da RPC find_or_create_public_customer com ON CONFLICT
-- 4. Trigger e RPC para preenchimento da coluna phone em auth.users
-- ==============================================================================

-- 1. Unificar e mesclar registros duplicados existentes em public.clientes
DO $$
DECLARE
  r_dup RECORD;
  v_master_id UUID;
  v_dup_id UUID;
  v_best_nome TEXT;
BEGIN
  -- Percorrer restaurantes e telefones que possuem mais de 1 registro
  FOR r_dup IN 
    SELECT 
      restaurante_id, 
      regexp_replace(COALESCE(telefone, ''), '\D', '', 'g') AS clean_phone,
      COUNT(*) AS total,
      ARRAY_AGG(id ORDER BY created_at ASC) AS client_ids
    FROM public.clientes
    WHERE telefone IS NOT NULL AND length(regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')) >= 10
    GROUP BY restaurante_id, regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')
    HAVING COUNT(*) > 1
  LOOP
    -- O primeiro ID criado é o master
    v_master_id := r_dup.client_ids[1];

    -- Encontrar o melhor nome entre os duplicados
    SELECT nome INTO v_best_nome
    FROM public.clientes
    WHERE id = ANY(r_dup.client_ids)
      AND nome IS NOT NULL 
      AND TRIM(nome) <> 'Cliente'
      AND TRIM(nome) <> ''
    ORDER BY length(nome) DESC
    LIMIT 1;

    IF v_best_nome IS NOT NULL THEN
      UPDATE public.clientes 
      SET nome = v_best_nome, updated_at = NOW() 
      WHERE id = v_master_id;
    END IF;

    -- Re-vincular pedidos e pontos de todos os IDs duplicados para o ID master
    FOREACH v_dup_id IN ARRAY r_dup.client_ids[2:array_length(r_dup.client_ids, 1)]
    LOOP
      UPDATE public.pedidos 
      SET cliente_id = v_master_id 
      WHERE cliente_id = v_dup_id;

      UPDATE public.pontos_historico 
      SET cliente_id = v_master_id 
      WHERE cliente_id = v_dup_id;

      BEGIN
        UPDATE public.cupons_usos 
        SET cliente_id = v_master_id 
        WHERE cliente_id = v_dup_id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;

      BEGIN
        UPDATE public.promocao_progresso_clientes 
        SET cliente_id = v_master_id 
        WHERE cliente_id = v_dup_id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;

      -- Deletar o registro duplicado secundário
      DELETE FROM public.clientes WHERE id = v_dup_id;
    END LOOP;
  END LOOP;
END;
$$;

-- 2. Garantir que a coluna telefone na tabela clientes contenha apenas dígitos
UPDATE public.clientes
SET telefone = regexp_replace(COALESCE(telefone, ''), '\D', '', 'g')
WHERE telefone IS NOT NULL 
  AND telefone <> regexp_replace(COALESCE(telefone, ''), '\D', '', 'g');

-- 3. Criar índice único de proteção contra duplicidades em public.clientes (restaurante_id, telefone)
CREATE UNIQUE INDEX IF NOT EXISTS idx_clientes_restaurante_telefone_unique
  ON public.clientes (restaurante_id, telefone);

-- 4. RPC atualizada: find_or_create_public_customer com ON CONFLICT para proteção atômica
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
  -- Validar e normalizar telefone (apenas números)
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 OR LENGTH(v_clean_phone) > 13 THEN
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

  -- 1. Procurar cliente existente por restaurante_id e telefone normalizado
  SELECT * INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND (telefone = v_clean_phone OR regexp_replace(telefone, '\D', '', 'g') = v_clean_phone)
  ORDER BY created_at ASC
  LIMIT 1;

  -- 2. Se existir, atualizar nome se o novo nome for mais completo
  IF v_cliente.id IS NOT NULL THEN
    IF v_clean_name <> 'Cliente' AND LENGTH(v_clean_name) > LENGTH(COALESCE(v_cliente.nome, '')) THEN
      UPDATE public.clientes
      SET nome = v_clean_name, updated_at = NOW()
      WHERE id = v_cliente.id;
      v_cliente.nome := v_clean_name;
    END IF;
  ELSE
    -- 3. Se não existir, inserir com tratamento atômico de conflito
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
    ON CONFLICT (restaurante_id, telefone) DO UPDATE
      SET nome = CASE 
        WHEN EXCLUDED.nome <> 'Cliente' AND LENGTH(EXCLUDED.nome) > LENGTH(public.clientes.nome) 
        THEN EXCLUDED.nome 
        ELSE public.clientes.nome 
      END,
      updated_at = NOW()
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
    'endereco_entrega', v_cliente.endereco_entrega,
    'created_at', v_cliente.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_or_create_public_customer(UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 4.1 RPC SECURITY DEFINER de LEITURA: consultar_cliente_por_telefone (Zero Writes)
-- Consulta se o cliente já possui cadastro por restaurante e telefone sem criar nenhum registro
CREATE OR REPLACE FUNCTION public.consultar_cliente_por_telefone(
  p_restaurante_id UUID,
  p_telefone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone TEXT;
  v_cliente RECORD;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF LENGTH(v_clean_phone) < 10 THEN
    RETURN NULL;
  END IF;

  SELECT 
    id, empresa_id, restaurante_id, nome, telefone, email, documento, 
    pontos_saldo, total_pedidos, total_gasto, has_password, endereco_entrega, created_at
  INTO v_cliente
  FROM public.clientes
  WHERE restaurante_id = p_restaurante_id
    AND (telefone = v_clean_phone OR regexp_replace(telefone, '\D', '', 'g') = v_clean_phone)
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_cliente.id IS NULL THEN
    RETURN NULL;
  END IF;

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

GRANT EXECUTE ON FUNCTION public.consultar_cliente_por_telefone(UUID, TEXT) TO anon, authenticated, service_role;

-- 5. RPC para vincular o telefone diretamente na coluna 'phone' de auth.users no Supabase
CREATE OR REPLACE FUNCTION public.vincular_telefone_auth_usuario(
  p_user_id UUID,
  p_telefone TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean_phone TEXT;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
  IF v_clean_phone = '' THEN
    RETURN FALSE;
  END IF;

  UPDATE auth.users
  SET 
    phone = v_clean_phone,
    phone_confirmed_at = COALESCE(phone_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = p_user_id;

  RETURN TRUE;
EXCEPTION WHEN OTHERS THEN
  RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.vincular_telefone_auth_usuario(UUID, TEXT) TO anon, authenticated, service_role;

-- 6. Trigger em auth.users para garantir preenchimento automático da coluna 'phone'
CREATE OR REPLACE FUNCTION public.sync_auth_user_phone()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF (NEW.phone IS NULL OR NEW.phone = '') AND NEW.raw_user_meta_data->>'telefone' IS NOT NULL THEN
    NEW.phone := regexp_replace(NEW.raw_user_meta_data->>'telefone', '\D', '', 'g');
    NEW.phone_confirmed_at := COALESCE(NEW.phone_confirmed_at, NOW());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_phone ON auth.users;
CREATE TRIGGER trg_sync_auth_user_phone
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_phone();

-- 7. Atualização retroativa para usuários já cadastrados no Supabase Auth
UPDATE auth.users
SET 
  phone = regexp_replace(raw_user_meta_data->>'telefone', '\D', '', 'g'),
  phone_confirmed_at = COALESCE(phone_confirmed_at, NOW())
WHERE (phone IS NULL OR phone = '')
  AND raw_user_meta_data->>'telefone' IS NOT NULL
  AND length(regexp_replace(raw_user_meta_data->>'telefone', '\D', '', 'g')) >= 10;
