-- ==============================================================================
-- CARDÁPIO PLUS — SCRIPT DE SEED / PRIMEIRO USUÁRIO ADMINISTRADOR
-- Execute no Supabase SQL Editor APÓS criar o usuário no Supabase Auth
-- ==============================================================================

/*
PASSO A PASSO PARA O PRIMEIRO ACESSO:
1. No painel do seu Supabase, acesse: Authentication -> Users -> Add User (Create user).
2. Crie o usuário com:
   - Email: admin@saborebrasa.com.br (ou seu e-mail de preferência)
   - Password: sua senha forte
   - Auto Confirm User: Marcado (Sim)
3. Copie o UUID (ID) gerado para o usuário criado.
4. Substitua 'SUBSTITUA_PELO_UUID_DO_AUTH_USER' na variável abaixo e execute este script!
*/

DO $$
DECLARE
  v_auth_user_id UUID := 'SUBSTITUA_PELO_UUID_DO_AUTH_USER'; -- Ex: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'
  v_empresa_id UUID;
  v_restaurante_id UUID;
  v_cat_burgers UUID;
  v_cat_bebidas UUID;
  v_cat_porcoes UUID;
  v_prod_burger1 UUID;
  v_prod_burger2 UUID;
  v_prod_fritas UUID;
  v_prod_coca UUID;
  v_cliente1 UUID;
  v_pedido1 UUID;
  v_pedido2 UUID;
BEGIN
  -- Se o ID não foi alterado e estamos em modo template, podemos buscar o primeiro usuário do auth.users se existir
  IF v_auth_user_id = 'SUBSTITUA_PELO_UUID_DO_AUTH_USER' THEN
    SELECT id INTO v_auth_user_id FROM auth.users ORDER BY created_at ASC LIMIT 1;
    IF v_auth_user_id IS NULL THEN
      RAISE NOTICE 'Nenhum usuário encontrado em auth.users. Crie primeiro um usuário em Authentication -> Users no Supabase!';
      RETURN;
    END IF;
    RAISE NOTICE 'Utilizando o usuário auth.users encontrado: %', v_auth_user_id;
  END IF;

  -- 1. Criar Empresa Matriz
  INSERT INTO public.empresas (nome, cnpj_cpf, telefone, email, status)
  VALUES ('Grupo Gastronômico Sabor & Brasa Ltda', '12.345.678/0001-90', '(11) 3322-4455', 'contato@saborebrasa.com.br', 'ativo')
  RETURNING id INTO v_empresa_id;

  -- 2. Criar Restaurante / Unidade
  INSERT INTO public.restaurantes (empresa_id, nome, slug, telefone, endereco, cidade, estado, cep, descricao, status, aceita_pedidos)
  VALUES (
    v_empresa_id,
    'Sabor & Brasa Grill',
    'sabor-e-brasa-grill',
    '(11) 98765-4321',
    'Rua dos Pinheiros, 850',
    'São Paulo',
    'SP',
    '05422-001',
    'Carnes nobres, hambúrgueres artesanais na brasa e porções selecionadas.',
    'ativo',
    TRUE
  )
  RETURNING id INTO v_restaurante_id;

  -- 3. Vincular o Usuário como 'restaurante_admin'
  INSERT INTO public.usuarios_empresas (user_id, empresa_id, restaurante_id, nome, email, perfil, status)
  VALUES (
    v_auth_user_id,
    v_empresa_id,
    v_restaurante_id,
    'Administrador Sabor & Brasa',
    (SELECT email FROM auth.users WHERE id = v_auth_user_id),
    'restaurante_admin',
    'ativo'
  )
  ON CONFLICT (user_id) DO UPDATE
  SET empresa_id = EXCLUDED.empresa_id,
      restaurante_id = EXCLUDED.restaurante_id,
      perfil = 'restaurante_admin';

  -- 4. Criar Categorias Iniciais
  INSERT INTO public.categorias (empresa_id, restaurante_id, nome, ordem, status)
  VALUES (v_empresa_id, v_restaurante_id, 'Hambúrgueres Artesanais', 1, 'ativo')
  RETURNING id INTO v_cat_burgers;

  INSERT INTO public.categorias (empresa_id, restaurante_id, nome, ordem, status)
  VALUES (v_empresa_id, v_restaurante_id, 'Porções & Acompanhamentos', 2, 'ativo')
  RETURNING id INTO v_cat_porcoes;

  INSERT INTO public.categorias (empresa_id, restaurante_id, nome, ordem, status)
  VALUES (v_empresa_id, v_restaurante_id, 'Bebidas Geladas', 3, 'ativo')
  RETURNING id INTO v_cat_bebidas;

  -- 5. Criar Produtos Iniciais
  INSERT INTO public.produtos (empresa_id, restaurante_id, categoria_id, nome, descricao, preco, status, ordem)
  VALUES (v_empresa_id, v_restaurante_id, v_cat_burgers, 'Burger Artesanal Especial', 'Pão brioche, blend 180g na brasa, queijo cheddar inglês e bacon crocante.', 34.00, 'ativo', 1)
  RETURNING id INTO v_prod_burger1;

  INSERT INTO public.produtos (empresa_id, restaurante_id, categoria_id, nome, descricao, preco, status, ordem)
  VALUES (v_empresa_id, v_restaurante_id, v_cat_burgers, 'Smash Burger Duplo', 'Dois smash burgers de 90g, queijo prato derretido e maionese da casa.', 32.00, 'ativo', 2)
  RETURNING id INTO v_prod_burger2;

  INSERT INTO public.produtos (empresa_id, restaurante_id, categoria_id, nome, descricao, preco, status, ordem)
  VALUES (v_empresa_id, v_restaurante_id, v_cat_porcoes, 'Batata Rústica com Alecrim', 'Batatas crocantes temperadas com alecrim fresco e flor de sal.', 18.00, 'ativo', 1)
  RETURNING id INTO v_prod_fritas;

  INSERT INTO public.produtos (empresa_id, restaurante_id, categoria_id, nome, descricao, preco, status, ordem)
  VALUES (v_empresa_id, v_restaurante_id, v_cat_bebidas, 'Coca-Cola Zero 350ml', 'Lata 350ml trincando de gelada.', 7.00, 'ativo', 1)
  RETURNING id INTO v_prod_coca;

  -- 6. Criar Horários de Funcionamento (Segunda Fechado, Terça a Domingo Aberto)
  INSERT INTO public.horarios_funcionamento (empresa_id, restaurante_id, dia_semana, abertura, fechamento, fechado)
  VALUES
    (v_empresa_id, v_restaurante_id, 0, '18:00', '23:30', FALSE),
    (v_empresa_id, v_restaurante_id, 1, '18:00', '23:30', TRUE),
    (v_empresa_id, v_restaurante_id, 2, '18:00', '23:30', FALSE),
    (v_empresa_id, v_restaurante_id, 3, '18:00', '23:30', FALSE),
    (v_empresa_id, v_restaurante_id, 4, '18:00', '23:30', FALSE),
    (v_empresa_id, v_restaurante_id, 5, '18:00', '00:00', FALSE),
    (v_empresa_id, v_restaurante_id, 6, '18:00', '00:00', FALSE);

  -- 7. Criar Cliente Teste
  INSERT INTO public.clientes (empresa_id, restaurante_id, nome, telefone, email)
  VALUES (v_empresa_id, v_restaurante_id, 'Mariana Souza', '(11) 98765-4321', 'mariana.souza@gmail.com')
  RETURNING id INTO v_cliente1;

  -- 8. Criar Pedidos Iniciais Reais
  INSERT INTO public.pedidos (
    empresa_id, restaurante_id, cliente_id, codigo_pedido, tipo_entrega, status,
    endereco_entrega, valor_subtotal, taxa_entrega, valor_total, forma_pagamento, status_pagamento, observacao
  ) VALUES (
    v_empresa_id, v_restaurante_id, v_cliente1, '#1001', 'delivery', 'novo',
    'Rua das Palmeiras, 342 - Apto 54, Pinheiros', 86.00, 8.00, 94.00, 'pix', 'pago', 'Campainha com defeito, por favor buzinar.'
  ) RETURNING id INTO v_pedido1;

  INSERT INTO public.pedido_itens (pedido_id, produto_id, nome_produto, quantidade, preco_unitario, valor_total, observacao)
  VALUES
    (v_pedido1, v_prod_burger1, 'Burger Artesanal Especial', 2, 34.00, 68.00, 'Ao ponto'),
    (v_pedido1, v_prod_fritas, 'Batata Rústica com Alecrim', 1, 18.00, 18.00, NULL);

  INSERT INTO public.pedidos (
    empresa_id, restaurante_id, cliente_id, codigo_pedido, tipo_entrega, status,
    valor_subtotal, taxa_entrega, valor_total, forma_pagamento, status_pagamento
  ) VALUES (
    v_empresa_id, v_restaurante_id, v_cliente1, '#1002', 'retirada', 'preparo',
    39.00, 0.00, 39.00, 'cartao_credito', 'pago'
  ) RETURNING id INTO v_pedido2;

  INSERT INTO public.pedido_itens (pedido_id, produto_id, nome_produto, quantidade, preco_unitario, valor_total)
  VALUES
    (v_pedido2, v_prod_burger2, 'Smash Burger Duplo', 1, 32.00, 32.00),
    (v_pedido2, v_prod_coca, 'Coca-Cola Zero 350ml', 1, 7.00, 7.00);

  RAISE NOTICE 'Base inicial Cardápio Plus configurada com sucesso para o usuário %!', v_auth_user_id;
END;
$$;
