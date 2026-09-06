-- ==============================================================================
-- CARDÁPIO PLUS — BANCO DE DADOS & SCHEMA SUPABASE
-- Arquivo Completo para Execução no Supabase SQL Editor
-- Compatível com: PostgreSQL 15+ / Supabase Auth
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. EXTENSÕES E FUNÇÕES AUXILIARES
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Função trigger para atualizar timestamp updated_at automaticamente
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------------------------
-- 2. TABELA: empresas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome VARCHAR(255) NOT NULL,
  cnpj_cpf VARCHAR(20),
  telefone VARCHAR(30),
  email VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'bloqueado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_empresas_updated_at
  BEFORE UPDATE ON public.empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_empresas_status ON public.empresas(status);
CREATE INDEX IF NOT EXISTS idx_empresas_created_at ON public.empresas(created_at);

-- ------------------------------------------------------------------------------
-- 3. TABELA: restaurantes
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.restaurantes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  telefone VARCHAR(30),
  endereco TEXT,
  numero VARCHAR(30),
  bairro VARCHAR(100),
  cidade VARCHAR(100),
  estado VARCHAR(2),
  cep VARCHAR(15),
  logo_url TEXT,
  descricao TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'bloqueado')),
  aceita_pedidos BOOLEAN NOT NULL DEFAULT TRUE,
  tempo_estimado_min_minutos INTEGER DEFAULT 30,
  tempo_estimado_max_minutos INTEGER DEFAULT 50,
  taxa_entrega_padrao NUMERIC(10,2) DEFAULT 0.00,
  pedido_minimo NUMERIC(10,2) DEFAULT 0.00,
  aceita_delivery BOOLEAN DEFAULT TRUE,
  aceita_retirada BOOLEAN DEFAULT TRUE,
  aceita_mesa BOOLEAN DEFAULT TRUE,
  aceita_pix BOOLEAN DEFAULT TRUE,
  aceita_cartao_credito BOOLEAN DEFAULT TRUE,
  aceita_cartao_debito BOOLEAN DEFAULT TRUE,
  aceita_dinheiro BOOLEAN DEFAULT TRUE,
  chave_pix VARCHAR(255),
  tipo_chave_pix VARCHAR(50) DEFAULT 'cnpj',
  mensagem_fechado TEXT DEFAULT 'Nosso restaurante está fechado no momento. Confira nosso horário de atendimento.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_restaurantes_updated_at
  BEFORE UPDATE ON public.restaurantes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_restaurantes_empresa_id ON public.restaurantes(empresa_id);
CREATE INDEX IF NOT EXISTS idx_restaurantes_slug ON public.restaurantes(slug);
CREATE INDEX IF NOT EXISTS idx_restaurantes_status ON public.restaurantes(status);
CREATE INDEX IF NOT EXISTS idx_restaurantes_created_at ON public.restaurantes(created_at);

-- ------------------------------------------------------------------------------
-- 4. TABELA: usuarios_empresas
-- Vincula um usuário do Supabase Auth (auth.users) a uma Empresa e Restaurante
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usuarios_empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID REFERENCES public.restaurantes(id) ON DELETE SET NULL,
  nome VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  perfil VARCHAR(30) NOT NULL DEFAULT 'restaurante_usuario' CHECK (
    perfil IN ('super_admin', 'empresa_admin', 'restaurante_admin', 'restaurante_usuario')
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'bloqueado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_usuarios_empresas_updated_at
  BEFORE UPDATE ON public.usuarios_empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_user_id ON public.usuarios_empresas(user_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_empresa_id ON public.usuarios_empresas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_restaurante_id ON public.usuarios_empresas(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresas_perfil ON public.usuarios_empresas(perfil);

-- ------------------------------------------------------------------------------
-- FUNÇÕES DE APOIO RLS (SECURITY DEFINER)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_auth_user_profile()
RETURNS TABLE (
  empresa_id UUID,
  restaurante_id UUID,
  perfil VARCHAR,
  status VARCHAR
) AS $$
BEGIN
  RETURN QUERY
  SELECT ue.empresa_id, ue.restaurante_id, ue.perfil, ue.status
  FROM public.usuarios_empresas ue
  WHERE ue.user_id = auth.uid()
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 5. TABELA: configuracoes_empresas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.configuracoes_empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  tempo_estimado_min_minutos INTEGER DEFAULT 30,
  tempo_estimado_max_minutos INTEGER DEFAULT 50,
  taxa_entrega_padrao NUMERIC(10,2) DEFAULT 0.00,
  pedido_minimo NUMERIC(10,2) DEFAULT 0.00,
  aceita_retirada BOOLEAN DEFAULT TRUE,
  aceita_delivery BOOLEAN DEFAULT TRUE,
  aceita_mesa BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_configuracoes_empresas_updated_at
  BEFORE UPDATE ON public.configuracoes_empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_configuracoes_empresa_id ON public.configuracoes_empresas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_configuracoes_restaurante_id ON public.configuracoes_empresas(restaurante_id);

-- ------------------------------------------------------------------------------
-- 6. TABELA: horarios_funcionamento
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.horarios_funcionamento (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6), -- 0 = Domingo, 6 = Sábado
  abertura TIME NOT NULL,
  fechamento TIME NOT NULL,
  fechado BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_horarios_restaurante_id ON public.horarios_funcionamento(restaurante_id);

-- ------------------------------------------------------------------------------
-- 7. TABELA: categorias
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categorias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  nome VARCHAR(150) NOT NULL,
  descricao TEXT,
  imagem_url TEXT,
  ordem INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_categorias_updated_at
  BEFORE UPDATE ON public.categorias
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_categorias_empresa_id ON public.categorias(empresa_id);
CREATE INDEX IF NOT EXISTS idx_categorias_restaurante_id ON public.categorias(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_categorias_ordem ON public.categorias(ordem);

-- ------------------------------------------------------------------------------
-- 8. TABELA: produtos
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.produtos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  categoria_id UUID NOT NULL REFERENCES public.categorias(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  descricao TEXT,
  preco NUMERIC(10,2) NOT NULL,
  preco_promocional NUMERIC(10,2),
  imagem_url TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_produtos_updated_at
  BEFORE UPDATE ON public.produtos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_produtos_empresa_id ON public.produtos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_produtos_restaurante_id ON public.produtos(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_produtos_categoria_id ON public.produtos(categoria_id);
CREATE INDEX IF NOT EXISTS idx_produtos_status ON public.produtos(status);

-- ------------------------------------------------------------------------------
-- 9. TABELA: grupos_adicionais (ex: 'Escolha seu Ponto', 'Molhos Extras')
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grupos_adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  nome VARCHAR(150) NOT NULL,
  descricao TEXT,
  obrigatorio BOOLEAN NOT NULL DEFAULT FALSE,
  minimo INTEGER NOT NULL DEFAULT 0,
  maximo INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grupos_adicionais_restaurante_id ON public.grupos_adicionais(restaurante_id);

-- ------------------------------------------------------------------------------
-- 10. TABELA: adicionais (itens individuais dentro de um grupo)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  grupo_id UUID NOT NULL REFERENCES public.grupos_adicionais(id) ON DELETE CASCADE,
  nome VARCHAR(150) NOT NULL,
  preco NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adicionais_grupo_id ON public.adicionais(grupo_id);
CREATE INDEX IF NOT EXISTS idx_adicionais_restaurante_id ON public.adicionais(restaurante_id);

-- ------------------------------------------------------------------------------
-- 11. TABELA: produtos_grupos_adicionais (Vínculo N:N entre Produto e Grupo)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.produtos_grupos_adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  grupo_id UUID NOT NULL REFERENCES public.grupos_adicionais(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL DEFAULT 0,
  UNIQUE(produto_id, grupo_id)
);

CREATE INDEX IF NOT EXISTS idx_pga_produto_id ON public.produtos_grupos_adicionais(produto_id);
CREATE INDEX IF NOT EXISTS idx_pga_grupo_id ON public.produtos_grupos_adicionais(grupo_id);

-- ------------------------------------------------------------------------------
-- 12. TABELA: clientes
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID REFERENCES public.restaurantes(id) ON DELETE SET NULL,
  nome VARCHAR(255) NOT NULL,
  telefone VARCHAR(30) NOT NULL,
  email VARCHAR(255),
  documento VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_clientes_updated_at
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_clientes_empresa_id ON public.clientes(empresa_id);
CREATE INDEX IF NOT EXISTS idx_clientes_restaurante_id ON public.clientes(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_clientes_telefone ON public.clientes(telefone);

-- ------------------------------------------------------------------------------
-- 13. TABELA: enderecos_clientes
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enderecos_clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  logradouro VARCHAR(255) NOT NULL,
  numero VARCHAR(30) NOT NULL,
  complemento VARCHAR(100),
  bairro VARCHAR(100) NOT NULL,
  cidade VARCHAR(100) NOT NULL,
  estado VARCHAR(2) NOT NULL,
  cep VARCHAR(15),
  referencia TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enderecos_cliente_id ON public.enderecos_clientes(cliente_id);

-- ------------------------------------------------------------------------------
-- 14. TABELA: pedidos
-- Base sólida para integração com entregas, motoboys e pagamentos
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  restaurante_id UUID NOT NULL REFERENCES public.restaurantes(id) ON DELETE CASCADE,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  numero_sequencial BIGSERIAL,
  codigo_pedido VARCHAR(20), -- ex: "#1042"
  tipo_entrega VARCHAR(20) NOT NULL DEFAULT 'delivery' CHECK (tipo_entrega IN ('delivery', 'retirada', 'mesa')),
  status VARCHAR(30) NOT NULL DEFAULT 'pendente' CHECK (
    status IN (
      'pendente',
      'confirmado',
      'em_preparo',
      'pronto',
      'aguardando_motoboy',
      'em_entrega',
      'entregue',
      'cancelado',
      'novo',
      'preparo',
      'em_rota',
      'finalizado'
    )
  ),
  mesa_numero VARCHAR(30),
  endereco_entrega TEXT,
  valor_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  valor_desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  valor_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  forma_pagamento VARCHAR(30) NOT NULL DEFAULT 'pix' CHECK (
    forma_pagamento IN ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro')
  ),
  status_pagamento VARCHAR(30) NOT NULL DEFAULT 'pendente' CHECK (
    status_pagamento IN ('pendente', 'pago', 'reembolsado', 'cancelado')
  ),
  observacao TEXT,
  motivo_cancelamento TEXT,
  horario_saida_entrega TIMESTAMPTZ,
  data_conclusao TIMESTAMPTZ,
  motoboy_id UUID, -- Campo preparado para integração com sistema de entregas
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_pedidos_updated_at
  BEFORE UPDATE ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_id ON public.pedidos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_restaurante_id ON public.pedidos(restaurante_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_id ON public.pedidos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_status ON public.pedidos(status);
CREATE INDEX IF NOT EXISTS idx_pedidos_created_at ON public.pedidos(created_at DESC);

-- ------------------------------------------------------------------------------
-- 15. TABELA: pedido_itens
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pedido_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  produto_id UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
  nome_produto VARCHAR(255) NOT NULL,
  quantidade INTEGER NOT NULL DEFAULT 1,
  preco_unitario NUMERIC(10,2) NOT NULL,
  valor_total NUMERIC(10,2) NOT NULL,
  observacao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pedido_itens_pedido_id ON public.pedido_itens(pedido_id);
CREATE INDEX IF NOT EXISTS idx_pedido_itens_produto_id ON public.pedido_itens(produto_id);

-- ------------------------------------------------------------------------------
-- 16. TABELA: pedido_item_adicionais
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pedido_item_adicionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_item_id UUID NOT NULL REFERENCES public.pedido_itens(id) ON DELETE CASCADE,
  adicional_id UUID REFERENCES public.adicionais(id) ON DELETE SET NULL,
  nome_adicional VARCHAR(150) NOT NULL,
  preco NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pedido_item_adicionais_item_id ON public.pedido_item_adicionais(pedido_item_id);

-- ------------------------------------------------------------------------------
-- ATIVAÇÃO DE ROW LEVEL SECURITY (RLS) EM TODAS AS TABELAS
-- ------------------------------------------------------------------------------
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_funcionamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupos_adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos_grupos_adicionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enderecos_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_item_adicionais ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: usuarios_empresas
-- Usuário autenticado pode ler seus próprios dados de vínculo
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuário pode visualizar seu próprio perfil corporativo" ON public.usuarios_empresas;
CREATE POLICY "Usuário pode visualizar seu próprio perfil corporativo"
  ON public.usuarios_empresas
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.usuarios_empresas admin_u
      WHERE admin_u.user_id = auth.uid()
      AND (
        admin_u.perfil = 'super_admin'
        OR (admin_u.perfil = 'empresa_admin' AND admin_u.empresa_id = public.usuarios_empresas.empresa_id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: empresas
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuário acessa empresa vinculada" ON public.empresas;
CREATE POLICY "Usuário acessa empresa vinculada"
  ON public.empresas
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR ue.empresa_id = public.empresas.id
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: restaurantes
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuário acessa restaurante vinculado" ON public.restaurantes;
CREATE POLICY "Usuário acessa restaurante vinculado"
  ON public.restaurantes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.restaurantes.empresa_id)
        OR (ue.restaurante_id = public.restaurantes.id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: pedidos
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Operador acessa pedidos do seu restaurante" ON public.pedidos;
CREATE POLICY "Operador acessa pedidos do seu restaurante"
  ON public.pedidos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.pedidos.empresa_id)
        OR (ue.restaurante_id = public.pedidos.restaurante_id)
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.pedidos.empresa_id)
        OR (ue.restaurante_id = public.pedidos.restaurante_id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: pedido_itens & pedido_item_adicionais
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Operador acessa itens dos pedidos permitidos" ON public.pedido_itens;
CREATE POLICY "Operador acessa itens dos pedidos permitidos"
  ON public.pedido_itens
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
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

DROP POLICY IF EXISTS "Operador acessa adicionais dos itens permitidos" ON public.pedido_item_adicionais;
CREATE POLICY "Operador acessa adicionais dos itens permitidos"
  ON public.pedido_item_adicionais
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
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

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: categorias, produtos, grupos e adicionais
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Acesso as categorias do restaurante" ON public.categorias;
CREATE POLICY "Acesso as categorias do restaurante"
  ON public.categorias
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.categorias.empresa_id)
        OR (ue.restaurante_id = public.categorias.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso aos produtos do restaurante" ON public.produtos;
CREATE POLICY "Acesso aos produtos do restaurante"
  ON public.produtos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.produtos.empresa_id)
        OR (ue.restaurante_id = public.produtos.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso aos grupos de adicionais do restaurante" ON public.grupos_adicionais;
CREATE POLICY "Acesso aos grupos de adicionais do restaurante"
  ON public.grupos_adicionais
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.grupos_adicionais.empresa_id)
        OR (ue.restaurante_id = public.grupos_adicionais.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso aos adicionais do restaurante" ON public.adicionais;
CREATE POLICY "Acesso aos adicionais do restaurante"
  ON public.adicionais
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.adicionais.empresa_id)
        OR (ue.restaurante_id = public.adicionais.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso aos vínculos produto-adicional" ON public.produtos_grupos_adicionais;
CREATE POLICY "Acesso aos vínculos produto-adicional"
  ON public.produtos_grupos_adicionais
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.produtos p
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE p.id = public.produtos_grupos_adicionais.produto_id
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = p.empresa_id)
        OR (ue.restaurante_id = p.restaurante_id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: clientes e endereços
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Acesso aos clientes do restaurante" ON public.clientes;
CREATE POLICY "Acesso aos clientes do restaurante"
  ON public.clientes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.clientes.empresa_id)
        OR (ue.restaurante_id = public.clientes.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso aos endereços dos clientes" ON public.enderecos_clientes;
CREATE POLICY "Acesso aos endereços dos clientes"
  ON public.enderecos_clientes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clientes c
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE c.id = public.enderecos_clientes.cliente_id
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = c.empresa_id)
        OR (ue.restaurante_id = c.restaurante_id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- POLICIES DE RLS: horarios_funcionamento & configuracoes_empresas
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Acesso aos horários de funcionamento do restaurante" ON public.horarios_funcionamento;
CREATE POLICY "Acesso aos horários de funcionamento do restaurante"
  ON public.horarios_funcionamento
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.horarios_funcionamento.empresa_id)
        OR (ue.restaurante_id = public.horarios_funcionamento.restaurante_id)
      )
    )
  );

DROP POLICY IF EXISTS "Acesso as configurações de empresa" ON public.configuracoes_empresas;
CREATE POLICY "Acesso as configurações de empresa"
  ON public.configuracoes_empresas
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = public.configuracoes_empresas.empresa_id)
        OR (ue.restaurante_id = public.configuracoes_empresas.restaurante_id)
      )
    )
  );

-- ------------------------------------------------------------------------------
-- STORAGE BUCKET: cardapio-imagens & POLICIES
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cardapio-imagens',
  'cardapio-imagens',
  TRUE,
  5242880, -- 5MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Imagens de cardápio são públicas para leitura" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem fazer upload de imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem atualizar imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Usuários autenticados podem excluir imagens do cardápio" ON storage.objects;

DROP POLICY IF EXISTS "Leitura pública de imagens do cardápio" ON storage.objects;
DROP POLICY IF EXISTS "Upload de imagens por membros do restaurante" ON storage.objects;
DROP POLICY IF EXISTS "Atualização de imagens por membros do restaurante" ON storage.objects;
DROP POLICY IF EXISTS "Exclusão de imagens por membros do restaurante" ON storage.objects;

CREATE POLICY "Leitura pública de imagens do cardápio"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'cardapio-imagens');

CREATE POLICY "Upload de imagens por membros do restaurante"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );

CREATE POLICY "Atualização de imagens por membros do restaurante"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );

CREATE POLICY "Exclusão de imagens por membros do restaurante"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'cardapio-imagens'
    AND (
      split_part(name, '/', 1) = 'restaurantes'
      AND (
        EXISTS (
          SELECT 1 FROM public.usuarios_empresas ue
          WHERE ue.user_id = auth.uid()
            AND ue.status = 'ativo'
            AND (
              ue.perfil = 'super_admin'
              OR ue.restaurante_id::text = split_part(name, '/', 2)
              OR (
                ue.perfil = 'empresa_admin'
                AND EXISTS (
                  SELECT 1 FROM public.restaurantes r
                  WHERE r.id::text = split_part(name, '/', 2)
                    AND r.empresa_id = ue.empresa_id
                )
              )
            )
        )
      )
    )
  );

-- Habilitar Realtime para pedidos
ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos;
