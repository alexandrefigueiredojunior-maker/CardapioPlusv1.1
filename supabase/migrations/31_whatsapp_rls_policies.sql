-- ==============================================================================
-- Migration 31: Políticas de RLS para conversas_whatsapp e mensagens_whatsapp
-- Garante o isolamento estrito entre restaurantes e permite que atendentes/operadores autenticados enviem mensagens
-- ==============================================================================

-- 1. Habilitar RLS em ambas as tabelas (garantia de integridade e isolamento multi-tenant)
ALTER TABLE public.conversas_whatsapp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensagens_whatsapp ENABLE ROW LEVEL SECURITY;

-- 2. Políticas para conversas_whatsapp
DROP POLICY IF EXISTS "Operador acessa conversas do seu restaurante" ON public.conversas_whatsapp;
CREATE POLICY "Operador acessa conversas do seu restaurante"
  ON public.conversas_whatsapp
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = public.conversas_whatsapp.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = (
          SELECT r.empresa_id FROM public.restaurantes r WHERE r.id = public.conversas_whatsapp.restaurante_id
        ))
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.usuarios_empresas ue
      WHERE ue.user_id = auth.uid()
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = public.conversas_whatsapp.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = (
          SELECT r.empresa_id FROM public.restaurantes r WHERE r.id = public.conversas_whatsapp.restaurante_id
        ))
      )
    )
  );

-- 3. Políticas para mensagens_whatsapp
DROP POLICY IF EXISTS "Operador acessa mensagens das conversas do restaurante" ON public.mensagens_whatsapp;
CREATE POLICY "Operador acessa mensagens das conversas do restaurante"
  ON public.mensagens_whatsapp
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversas_whatsapp cw
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE cw.id = public.mensagens_whatsapp.conversa_id
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = cw.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = (
          SELECT r.empresa_id FROM public.restaurantes r WHERE r.id = cw.restaurante_id
        ))
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversas_whatsapp cw
      JOIN public.usuarios_empresas ue ON ue.user_id = auth.uid()
      WHERE cw.id = public.mensagens_whatsapp.conversa_id
      AND (
        ue.perfil = 'super_admin'
        OR ue.restaurante_id = cw.restaurante_id
        OR (ue.perfil = 'empresa_admin' AND ue.empresa_id = (
          SELECT r.empresa_id FROM public.restaurantes r WHERE r.id = cw.restaurante_id
        ))
      )
    )
  );

-- 4. Função auxiliar SECURITY DEFINER para gravação oficial de mensagens pelo atendente
CREATE OR REPLACE FUNCTION public.inserir_mensagem_atendente_whatsapp(
  p_conversa_id UUID,
  p_conteudo TEXT,
  p_dapi_message_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted_id UUID;
  v_result JSONB;
BEGIN
  INSERT INTO public.mensagens_whatsapp (
    conversa_id,
    remetente,
    conteudo,
    tipo,
    created_at,
    dapi_message_id
  )
  VALUES (
    p_conversa_id,
    'atendente',
    p_conteudo,
    'texto',
    NOW(),
    p_dapi_message_id
  )
  RETURNING id INTO v_inserted_id;

  UPDATE public.conversas_whatsapp
  SET ultima_mensagem = p_conteudo,
      updated_at = NOW()
  WHERE id = p_conversa_id;

  SELECT to_jsonb(m.*) INTO v_result
  FROM public.mensagens_whatsapp m
  WHERE m.id = v_inserted_id;

  RETURN v_result;
END;
$$;
