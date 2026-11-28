import { createClient } from '@supabase/supabase-js';
import {
  Order,
  OrderItem,
  RestaurantUser,
  OrderStatus,
  UsuarioEmpresa,
  Restaurante,
  Categoria,
  Produto,
  GrupoAdicional,
  Adicional,
  HorarioFuncionamento,
  DeliveryType,
  Cupom,
  RecompensaFidelidade,
  PontosHistorico,
  PromocaoAcumulo,
  PromocaoProgressoCliente,
  ClienteResumoFidelidade,
  PublicCustomerProfile,
  CustomerAddress,
  FaixaEntrega,
  ClienteCRMItem,
  Avaliacao,
  AvaliacoesConfig,
} from '../types';
import { processClientesCRM } from '../utils/clienteCrm';

const metaEnv = (import.meta as any).env || {};
const supabaseUrl = metaEnv.VITE_SUPABASE_URL || '';
const supabaseAnonKey = metaEnv.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl !== 'https://your-project-id.supabase.co' &&
  !supabaseUrl.includes('your-project-id')
);

// Preferência de proxy caso o ambiente (iframe AI Studio, ad-blockers, rede) bloqueie chamadas diretas cross-origin
let preferProxy = false;

// Executa teste preventivo em segundo plano no browser para já direcionar ao proxy se cross-origin for bloqueado
if (typeof window !== 'undefined' && supabaseUrl && isSupabaseConfigured) {
  fetch(`${supabaseUrl}/auth/v1/health`, {
    headers: { apikey: supabaseAnonKey },
  })
    .then((r) => {
      if (!r.ok) preferProxy = true;
    })
    .catch(() => {
      console.warn('[Supabase] Conexão direta cross-origin bloqueada pelo navegador. Ativando proxy /api/supabase.');
      preferProxy = true;
    });
}

export const resilientFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;

  if (preferProxy && supabaseUrl && urlStr.startsWith(supabaseUrl)) {
    const proxiedUrl = urlStr.replace(supabaseUrl, '/api/supabase');
    return fetch(proxiedUrl, init);
  }

  try {
    const directResp = await fetch(input, init);
    // Se a chamada direta para Edge Function retornar 404 (ex: DAPI-SEND-MESSAGE ainda não publicada no Supabase),
    // tenta através do proxy do backend onde há resolução garantida
    if (directResp.status === 404 && supabaseUrl && urlStr.includes('DAPI-SEND-MESSAGE')) {
      const proxiedUrl = urlStr.replace(supabaseUrl, '/api/supabase');
      console.warn(`[Supabase Resilient Fetch] DAPI-SEND-MESSAGE retornou 404 direto. Alternando para proxy ${proxiedUrl}...`);
      return fetch(proxiedUrl, init);
    }
    return directResp;
  } catch (err: any) {
    if (supabaseUrl && urlStr.startsWith(supabaseUrl)) {
      preferProxy = true;
      const proxiedUrl = urlStr.replace(supabaseUrl, '/api/supabase');
      console.warn(
        `[Supabase Resilient Fetch] Chamada direta falhou (${err?.message || 'Failed to fetch'}). Alternando para proxy ${proxiedUrl}...`
      );
      return fetch(proxiedUrl, init);
    }
    throw err;
  }
};

// Cria o cliente Supabase apenas se as credenciais estiverem disponíveis
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: false, // Desabilitado para o teste solicitado
      },
      global: {
        fetch: resilientFetch,
      },
    })
  : null;

// Desativação explícita do listener de visibilitychange do GoTrueClient para o teste
if (supabase && typeof window !== 'undefined') {
  try {
    const authAny = (supabase.auth as any);
    if (authAny && authAny.visibilityChangedCallback) {
      window.removeEventListener('visibilitychange', authAny.visibilityChangedCallback);
    }
    // Sobrescreve _handleVisibilityChange e _onVisibilityChanged para evitar qualquer reação à troca de aba/app
    if (authAny) {
      authAny._handleVisibilityChange = () => false;
      authAny._onVisibilityChanged = async () => {};
    }
  } catch (e) {
    console.warn('Erro ao desabilitar visibilitychange do Supabase Auth:', e);
  }
}

// ============================================================================
// SERVIÇOS DE AUTENTICAÇÃO
// ============================================================================

export async function loginWithEmailPassword(email: string, password: string) {
  if (!supabase) {
    throw new Error(
      'O Supabase ainda não foi configurado com as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.'
    );
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      throw error;
    }

    return data;
  } catch (err: any) {
    // Se o cliente lançar AuthRetryableFetchError ou Failed to fetch, faz o fallback direto na rota do servidor
    if (err?.message?.includes('Failed to fetch') || err?.name === 'AuthRetryableFetchError') {
      console.warn('[loginWithEmailPassword] Tentando fallback direto via /api/auth/login...');
      const fallbackRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const fallbackData = await fallbackRes.json();
      if (!fallbackRes.ok) {
        throw new Error(fallbackData.error || fallbackData.msg || 'Credenciais inválidas.');
      }

      if (fallbackData.access_token && fallbackData.refresh_token) {
        await supabase.auth.setSession({
          access_token: fallbackData.access_token,
          refresh_token: fallbackData.refresh_token,
        });
      }
      return { user: fallbackData.user, session: fallbackData };
    }

    throw err;
  }
}

export async function logoutUser() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

/**
 * Solicita o envio de código OTP de recuperação de senha por e-mail no Supabase
 */
export async function requestPasswordResetCode(email: string): Promise<{
  success: boolean;
  error?: string;
  retryAfterSeconds?: number;
  alreadySentRecently?: boolean;
}> {
  if (!supabase) {
    throw new Error('Supabase não configurado. Verifique as credenciais no arquivo .env.');
  }

  const cleanEmail = email.trim().toLowerCase();
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    if (error) {
      console.warn('[requestPasswordResetCode] Supabase aviso/erro:', error.message);
      let msg = error.message || '';
      const secondsMatch = msg.match(/after (\d+) seconds?/i);
      const retryAfter = secondsMatch ? parseInt(secondsMatch[1], 10) : 15;

      if (
        msg.includes('security purposes') ||
        msg.includes('only request this after') ||
        msg.includes('rate limit') ||
        msg.includes('Too many requests') ||
        (error as any)?.status === 429
      ) {
        return {
          success: false,
          error: `Por segurança, aguarde ${retryAfter} segundo${retryAfter > 1 ? 's' : ''} antes de solicitar outro código.`,
          retryAfterSeconds: retryAfter,
          alreadySentRecently: true,
        };
      } else if (msg.includes('User not found')) {
        return { success: false, error: 'Nenhum usuário cadastrado com este e-mail.' };
      }
      return { success: false, error: msg };
    }
    return { success: true, retryAfterSeconds: 60 };
  } catch (err: any) {
    console.warn('[requestPasswordResetCode] Exceção capturada:', err);
    let msg = err?.message || 'Falha ao solicitar código de recuperação.';
    const secondsMatch = msg.match(/after (\d+) seconds?/i);
    const retryAfter = secondsMatch ? parseInt(secondsMatch[1], 10) : 15;

    if (
      msg.includes('security purposes') ||
      msg.includes('only request this after') ||
      msg.includes('rate limit')
    ) {
      return {
        success: false,
        error: `Por segurança, aguarde ${retryAfter} segundo${retryAfter > 1 ? 's' : ''} antes de solicitar outro código.`,
        retryAfterSeconds: retryAfter,
        alreadySentRecently: true,
      };
    }
    return { success: false, error: msg };
  }
}

/**
 * Valida o código OTP de recuperação recebido por e-mail e atualiza a senha no Supabase
 */
export async function resetPasswordWithCode(
  email: string,
  code: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.trim().replace(/\s/g, '');

  if (!cleanEmail) {
    return { success: false, error: 'E-mail não informado.' };
  }

  if (!cleanCode) {
    return { success: false, error: 'Por favor, digite o código de 6 dígitos recebido por e-mail.' };
  }

  if (newPassword.length < 6) {
    return { success: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
  }

  try {
    // 1. Tenta verificar OTP com tipo 'recovery'
    let verifyResult = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanCode,
      type: 'recovery',
    });

    // Se falhar como 'recovery', tenta fallback como 'email'
    if (verifyResult.error) {
      const fallbackResult = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'email',
      });
      if (!fallbackResult.error) {
        verifyResult = fallbackResult;
      }
    }

    if (verifyResult.error) {
      console.error('[resetPasswordWithCode] Erro verifyOtp:', verifyResult.error);
      let msg = verifyResult.error.message;
      if (msg.includes('Token has expired') || msg.includes('expired') || (verifyResult.error as any).code === 'otp_expired') {
        msg = 'O código informado expirou ou é inválido. Solicite um novo código.';
      } else if (msg.includes('invalid') || msg.includes('Token')) {
        msg = 'Código de verificação incorreto. Confira os números recebidos no seu e-mail.';
      }
      return { success: false, error: msg };
    }

    // 2. Com a sessão estabelecida pela verificação do token, atualiza a senha
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      console.error('[resetPasswordWithCode] Erro updateUser:', updateError);
      return { success: false, error: updateError.message || 'Falha ao gravar a nova senha.' };
    }

    return { success: true };
  } catch (err: any) {
    console.error('[resetPasswordWithCode] Exceção:', err);
    return { success: false, error: err?.message || 'Falha ao redefinir senha com o código.' };
  }
}

/**
 * Obtém a sessão completa do usuário autenticado:
 * 1. Obter authUser do Supabase Auth
 * 2. Buscar vínculo ativo em public.usuarios_empresas
 * 3. Buscar os dados do restaurante em public.restaurantes
 */
export async function fetchUserSessionData(): Promise<{
  currentUser: RestaurantUser | null;
  vinculo: UsuarioEmpresa | null;
  restaurante: Restaurante | null;
}> {
  if (!supabase) {
    return { currentUser: null, vinculo: null, restaurante: null };
  }

  // 1. Obter usuário autenticado
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    return { currentUser: null, vinculo: null, restaurante: null };
  }

  const authUser = authData.user;
  const userEmail = authUser.email || '';

  // 2. Buscar vínculo em public.usuarios_empresas com user_id = authUser.id e status = 'ativo'
  let vinculo: any = null;
  const { data: vinculoById, error: vinculoError } = await supabase
    .from('usuarios_empresas')
    .select('id, user_id, empresa_id, restaurante_id, nome, email, perfil, status, created_at, updated_at')
    .eq('user_id', authUser.id)
    .eq('status', 'ativo')
    .maybeSingle();

  if (vinculoError) {
    console.warn('Aviso ao consultar usuarios_empresas por user_id:', vinculoError.message);
  }

  if (vinculoById) {
    vinculo = vinculoById;
  } else if (userEmail) {
    // 2b. Tentativa de busca em usuarios_empresas por email
    const { data: vinculoByEmail } = await supabase
      .from('usuarios_empresas')
      .select('id, user_id, empresa_id, restaurante_id, nome, email, perfil, status, created_at, updated_at')
      .eq('email', userEmail)
      .eq('status', 'ativo')
      .maybeSingle();

    if (vinculoByEmail) {
      vinculo = vinculoByEmail;
    }
  }

  // Se não encontrar vínculo ativo no banco, busca o restaurante ativo cadastrado no Supabase
  if (!vinculo) {
    console.info('Buscando restaurante ativo cadastrado no banco para usuário:', authUser.id);
    let fallbackRest: any = null;

    // 1. Consulta direta no Supabase
    try {
      const { data, error } = await supabase
        .from('restaurantes')
        .select('*')
        .eq('status', 'ativo')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        fallbackRest = data;
      } else if (error) {
        console.warn('Aviso na consulta direta de restaurantes:', error.message);
      }
    } catch (e) {
      console.warn('Exceção ao consultar restaurantes diretamente:', e);
    }

    // 2. Fallback via endpoint do servidor (não sofre restrição de RLS com token de cliente)
    if (!fallbackRest) {
      try {
        const resp = await fetch('/api/restaurante-ativo');
        if (resp.ok) {
          const json = await resp.json();
          if (json.success && json.restaurante) {
            fallbackRest = json.restaurante;
          }
        }
      } catch (apiErr) {
        console.warn('Aviso ao consultar /api/restaurante-ativo:', apiErr);
      }
    }

    if (fallbackRest) {
      console.info('Associando usuário ao restaurante ativo:', fallbackRest.nome);
      const syntheticVinculo: UsuarioEmpresa = {
        id: authUser.id,
        user_id: authUser.id,
        empresa_id: fallbackRest.empresa_id,
        restaurante_id: fallbackRest.id,
        nome: authUser.user_metadata?.nome || userEmail.split('@')[0],
        email: userEmail,
        perfil: (authUser.user_metadata?.role as any) || 'admin',
        status: 'ativo',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const resolvedUser: RestaurantUser = {
        id: syntheticVinculo.id,
        userId: authUser.id,
        empresaId: fallbackRest.empresa_id,
        restauranteId: fallbackRest.id,
        name: syntheticVinculo.nome,
        email: userEmail,
        role: syntheticVinculo.perfil,
        restaurantName: fallbackRest.nome,
        restaurantLogoUrl: fallbackRest.logo_url,
        dapi_session_id: fallbackRest.dapi_session_id || fallbackRest.id,
        dapi_status: fallbackRest.dapi_status || 'disconnected',
      };

      return {
        currentUser: resolvedUser,
        vinculo: syntheticVinculo,
        restaurante: fallbackRest as Restaurante,
      };
    }

    // Se nenhum restaurante foi localizado após todos os fallbacks:
    console.warn('[fetchUserSessionData] Usuário autenticado sem restaurante ativo associado:', authUser.id, userEmail);
    // Limpa a sessão órfã do Supabase Auth para permitir retorno limpo à tela inicial/login
    await supabase.auth.signOut().catch(() => {});
    return { currentUser: null, vinculo: null, restaurante: null };
  }

  let realRestauranteId = vinculo.restaurante_id;
  let restauranteData: Restaurante | null = null;

  // 3. Se restaurante_id não veio direto no vínculo mas possui empresa_id (ex: perfis empresa_admin ou super_admin)
  if (!realRestauranteId && vinculo.empresa_id) {
    const { data: restEmpresa, error: restEmpresaError } = await supabase
      .from('restaurantes')
      .select('*')
      .eq('empresa_id', vinculo.empresa_id)
      .eq('status', 'ativo')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (restEmpresaError) {
      console.warn('Erro ao consultar restaurante por empresa_id:', restEmpresaError);
    }
    if (restEmpresa) {
      realRestauranteId = restEmpresa.id;
      restauranteData = restEmpresa as Restaurante;
    }
  }

  // 3b. Se possui restaurante_id, buscar os dados reais do restaurante em public.restaurantes
  if (realRestauranteId && !restauranteData) {
    const { data: restRow, error: restError } = await supabase
      .from('restaurantes')
      .select('*')
      .eq('id', realRestauranteId)
      .maybeSingle();

    if (restError) {
      console.warn('Aviso ao consultar restaurante em public.restaurantes:', restError);
    }
    if (restRow) {
      restauranteData = restRow as Restaurante;
    }
  }

  // 3c. Fallback via /api/restaurante-ativo se ainda não carregou
  if (!restauranteData) {
    try {
      const resp = await fetch('/api/restaurante-ativo');
      if (resp.ok) {
        const json = await resp.json();
        if (json.success && json.restaurante) {
          restauranteData = json.restaurante as Restaurante;
          realRestauranteId = restauranteData.id;
        }
      }
    } catch (apiErr) {
      console.warn('Aviso ao consultar fallback /api/restaurante-ativo:', apiErr);
    }
  }

  if (!realRestauranteId || !restauranteData) {
    console.warn('[fetchUserSessionData] Restaurante vinculado não localizado. Limpando sessão.');
    await supabase.auth.signOut().catch(() => {});
    return { currentUser: null, vinculo: null, restaurante: null };
  }

  const resolvedUser: RestaurantUser = {
    id: vinculo.id,
    userId: vinculo.user_id,
    empresaId: vinculo.empresa_id,
    restauranteId: realRestauranteId,
    name: vinculo.nome || userEmail.split('@')[0],
    email: vinculo.email || userEmail,
    role: vinculo.perfil,
    restaurantName: restauranteData.nome,
    restaurantLogoUrl: restauranteData.logo_url,
    dapi_session_id: restauranteData.dapi_session_id || restauranteData.id,
    dapi_status: restauranteData.dapi_status || 'disconnected',
  };

  return {
    currentUser: resolvedUser,
    vinculo: vinculo as UsuarioEmpresa,
    restaurante: restauranteData,
  };
}

export async function getCurrentUserProfile(): Promise<RestaurantUser | null> {
  const sessionData = await fetchUserSessionData();
  return sessionData.currentUser;
}

export async function fetchUserProfile(userId: string, userEmail: string): Promise<RestaurantUser | null> {
  const sessionData = await fetchUserSessionData();
  return sessionData.currentUser;
}

// ============================================================================
// SERVIÇOS DE PEDIDOS (DATABASE REALTIME)
// ============================================================================

export async function fetchOrdersFromDatabase(restauranteId: string): Promise<Order[]> {
  if (!supabase || !restauranteId) return [];

  const { data, error } = await supabase
    .from('pedidos')
    .select(`
      *,
      clientes (
        id,
        nome,
        telefone,
        email
      ),
      pedido_itens (
        id,
        nome_produto,
        quantidade,
        preco_unitario,
        valor_total,
        observacao,
        pedido_item_adicionais (
          id,
          nome_adicional,
          preco
        )
      )
    `)
    .eq('restaurante_id', restauranteId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar pedidos do Supabase:', error);
    throw error;
  }

  if (!data) return [];

  return data.map(mapDbOrderToAppOrder);
}

async function notifyDeliveryPlusOrderEvent(orderId: string, event: string): Promise<void> {
  if (!supabase || typeof window === 'undefined') return;
  try {
    const [{ data: sessionData }, { data: order }] = await Promise.all([
      supabase.auth.getSession(),
      supabase.from('pedidos').select('restaurante_id').eq('id', orderId).maybeSingle(),
    ]);
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken || !order?.restaurante_id) return;
    const response = await fetch('/api/integracoes/deliveryplus/event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        restaurante_id: order.restaurante_id,
        order_id: orderId,
        event,
      }),
    });
    if (!response.ok) {
      console.warn('[DeliveryPlus] Não foi possível sincronizar o evento:', response.status);
    }
  } catch (error) {
    console.warn('[DeliveryPlus] Falha na sincronização; operação local foi salva:', error);
  }
}

export async function updateDbOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  extraData?: {
    motivo_cancelamento?: string;
    horario_saida_entrega?: string;
    data_conclusao?: string;
  }
) {
  if (!supabase) return;

  const updatePayload: any = {
    status: newStatus,
    updated_at: new Date().toISOString(),
  };

  if (newStatus === 'em_entrega') {
    updatePayload.horario_saida_entrega = extraData?.horario_saida_entrega || new Date().toISOString();
  } else if (newStatus === 'entregue') {
    updatePayload.data_conclusao = extraData?.data_conclusao || new Date().toISOString();
  } else if (newStatus === 'cancelado' && extraData?.motivo_cancelamento) {
    updatePayload.motivo_cancelamento = extraData.motivo_cancelamento;
  }

  const { error } = await supabase
    .from('pedidos')
    .update(updatePayload)
    .eq('id', orderId);

  if (error) {
    console.error('Erro ao atualizar status do pedido:', error);
    throw error;
  }

  const deliveryPlusEvents: Record<string, string> = {
    em_preparo: 'order.preparing',
    pronto: 'order.ready',
  };
  const integrationEvent = deliveryPlusEvents[newStatus];
  if (integrationEvent) await notifyDeliveryPlusOrderEvent(orderId, integrationEvent);
}

export async function cancelDbOrder(
  orderId: string,
  motivo?: string
): Promise<{
  success: boolean;
  pontosEstornados: number;
  pontosRecompensasReembolsados: number;
  cupomLiberado: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { success: false, pontosEstornados: 0, pontosRecompensasReembolsados: 0, cupomLiberado: false, error: 'Supabase não conectado' };
  }

  const result = {
    success: false,
    pontosEstornados: 0,
    pontosRecompensasReembolsados: 0,
    cupomLiberado: false,
  };

  const finalMotivo = motivo && motivo.trim() ? motivo.trim() : 'Cancelado pelo estabelecimento';

  // 1. Tentar RPC cancelar_pedido_admin no Supabase se existir
  try {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('cancelar_pedido_admin', {
      p_pedido_id: orderId,
      p_motivo: finalMotivo,
    });

    if (!rpcErr && rpcRes && rpcRes.success) {
      await notifyDeliveryPlusOrderEvent(orderId, 'order.cancelled');
      return {
        success: true,
        pontosEstornados: Number(rpcRes.pontos_estornados || 0),
        pontosRecompensasReembolsados: Number(rpcRes.pontos_recompensas_reembolsados || 0),
        cupomLiberado: Boolean(rpcRes.cupom_liberado ?? true),
      };
    }
  } catch {
    // Falha silenciosa para prosseguir no fluxo resiliente e atômico
  }

  // 2. Buscar detalhes completos do pedido para identificar cliente, valores e benefícios aplicados
  let pedido: any = null;
  try {
    const { data: pedData, error: pedErr } = await supabase
      .from('pedidos')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (!pedErr && pedData) {
      pedido = pedData;
    }
  } catch (fetchPedErr) {
    console.warn('Aviso ao buscar pedido para estorno:', fetchPedErr);
  }

  // 3. Atualizar o status do pedido para 'cancelado'
  // ATENÇÃO: NÃO incluir 'status_operacional' no payload para evitar erro 400 (Bad Request)
  const updatePayload: any = {
    status: 'cancelado',
    motivo_cancelamento: finalMotivo,
    updated_at: new Date().toISOString(),
  };

  const { error: updateErr } = await supabase
    .from('pedidos')
    .update(updatePayload)
    .eq('id', orderId);

  if (updateErr) {
    console.error('Erro ao atualizar status do pedido para cancelado:', updateErr);
    throw updateErr;
  }
  result.success = true;
  await notifyDeliveryPlusOrderEvent(orderId, 'order.cancelled');

  if (!pedido) {
    return result;
  }

  const restauranteId = pedido.restaurante_id;
  let clienteId = pedido.cliente_id;

  // Se o cliente_id não estiver preenchido no pedido, resolver pelo telefone
  if (!clienteId && pedido.cliente_telefone && restauranteId) {
    try {
      const cleanPhone = pedido.cliente_telefone.replace(/\D/g, '');
      const { data: cliRow } = await supabase
        .from('clientes')
        .select('id, pontos_saldo, total_pedidos, total_gasto')
        .eq('restaurante_id', restauranteId)
        .or(`telefone.eq.${cleanPhone},telefone.eq.${pedido.cliente_telefone}`)
        .limit(1)
        .maybeSingle();

      if (cliRow?.id) {
        clienteId = cliRow.id;
      }
    } catch (cliFindErr) {
      console.warn('Aviso ao buscar cliente por telefone para estorno:', cliFindErr);
    }
  }

  // 4. ESTORNO AUTOMÁTICO DE CUPONS:
  // Excluir registro de cupons_usos vinculado a este pedido, liberando o cupom para novo uso pelo cliente
  try {
    const { error: cupomDelErr } = await supabase
      .from('cupons_usos')
      .delete()
      .eq('pedido_id', orderId);

    if (!cupomDelErr) {
      result.cupomLiberado = true;
    }
  } catch (cupomErr) {
    console.warn('Aviso ao estornar uso do cupom:', cupomErr);
  }

  // 5. ESTORNO AUTOMÁTICO DE PONTOS DE FIDELIDADE E RECOMPENSAS:
  if (clienteId && restauranteId) {
    try {
      // 5.1. Identificar pontos ganhos com este pedido em pontos_historico
      let pontosGanhos = 0;
      try {
        const { data: histGanhos } = await supabase
          .from('pontos_historico')
          .select('id, pontos')
          .eq('pedido_id', orderId)
          .eq('tipo', 'ganho_pedido');

        if (histGanhos && histGanhos.length > 0) {
          pontosGanhos = histGanhos.reduce((sum: number, r: any) => sum + (Number(r.pontos) || 0), 0);
        }
      } catch (histReadErr) {
        console.warn('Aviso ao ler histórico de pontos ganhos:', histReadErr);
      }

      // Se não havia registro explícito em pontos_historico mas fidelidade estiver ativa, calcular pelos pontos do restaurante
      if (pontosGanhos === 0 && Number(pedido.valor_subtotal || 0) > 0) {
        try {
          const { data: restRow } = await supabase
            .from('restaurantes')
            .select('fidelidade_ativa, pontos_por_real')
            .eq('id', restauranteId)
            .maybeSingle();

          if (restRow?.fidelidade_ativa) {
            const pPorReal = Number(restRow.pontos_por_real != null ? restRow.pontos_por_real : 1);
            pontosGanhos = Math.floor(Number(pedido.valor_subtotal) * pPorReal);
          }
        } catch {}
      }

      // 5.2. Identificar se houve resgate de recompensa / débito de pontos para este pedido
      let pontosResgatados = 0;
      let recompensaTitulo = '';

      try {
        const { data: histResgates } = await supabase
          .from('pontos_historico')
          .select('id, pontos, descricao')
          .eq('pedido_id', orderId)
          .or('tipo.eq.resgate_recompensa,pontos.lt.0');

        if (histResgates && histResgates.length > 0) {
          pontosResgatados = Math.abs(histResgates.reduce((sum: number, r: any) => sum + (Number(r.pontos) || 0), 0));
        }
      } catch {}

      // Tentar também extrair da observação do pedido se o cliente usou uma recompensa
      if (pontosResgatados === 0 && pedido.observacao && pedido.observacao.includes('[Recompensa de Fidelidade:')) {
        const match = pedido.observacao.match(/\[Recompensa de Fidelidade:\s*([^\(\]\-]+)/i);
        if (match && match[1]) {
          recompensaTitulo = match[1].trim();
          try {
            const { data: recompensaRow } = await supabase
              .from('recompensas_fidelidade')
              .select('pontos_necessarios')
              .eq('restaurante_id', restauranteId)
              .ilike('titulo', `%${recompensaTitulo}%`)
              .maybeSingle();

            if (recompensaRow?.pontos_necessarios) {
              pontosResgatados = Number(recompensaRow.pontos_necessarios);
            }
          } catch {}
        }
      }

      // 5.3. Buscar saldo e métricas atuais do cliente
      const { data: curCli } = await supabase
        .from('clientes')
        .select('id, pontos_saldo, total_pedidos, total_gasto')
        .eq('id', clienteId)
        .maybeSingle();

      const currentBalance = Number(curCli?.pontos_saldo || 0);

      // Calcular novo saldo:
      // Subtrai os pontos que o cliente havia ganhado pelo pedido
      // Devolve os pontos que o cliente havia gasto resgatando recompensa deste pedido
      const netDelta = -pontosGanhos + pontosResgatados;
      const newBalance = Math.max(0, currentBalance + netDelta);

      const codPedidoStr = pedido.codigo_pedido
        ? ` #${pedido.codigo_pedido}`
        : (pedido.numero_pedido ? ` #${pedido.numero_pedido}` : '');

      // 5.4. Registrar o estorno dos pontos ganhos em pontos_historico
      if (pontosGanhos > 0) {
        const estornoPayload = {
          restaurante_id: restauranteId,
          cliente_id: clienteId,
          pedido_id: orderId,
          pontos: -pontosGanhos,
          tipo: 'estorno_cancelamento',
          descricao: `Estorno de ${pontosGanhos} pontos pelo cancelamento do pedido${codPedidoStr}`,
        };

        const { error: insertEstornoErr } = await supabase
          .from('pontos_historico')
          .insert(estornoPayload);

        // Se o tipo 'estorno_cancelamento' violar a constraint legada da tabela, usar 'ajuste_manual'
        if (insertEstornoErr) {
          await supabase.from('pontos_historico').insert({
            ...estornoPayload,
            tipo: 'ajuste_manual',
          });
        }
        result.pontosEstornados = pontosGanhos;
      }

      // 5.5. Registrar a devolução dos pontos da recompensa resgatada em pontos_historico
      if (pontosResgatados > 0) {
        const descRecompensa = recompensaTitulo ? ` (${recompensaTitulo})` : '';
        const recompensaPayload = {
          restaurante_id: restauranteId,
          cliente_id: clienteId,
          pedido_id: orderId,
          pontos: pontosResgatados,
          tipo: 'ajuste_manual',
          descricao: `Devolução de ${pontosResgatados} pontos de recompensa${descRecompensa} pelo cancelamento do pedido${codPedidoStr}`,
        };

        await supabase
          .from('pontos_historico')
          .insert(recompensaPayload);

        result.pontosRecompensasReembolsados = pontosResgatados;
      }

      // 5.6. Atualizar a tabela clientes com o novo saldo e ajustar métricas de gastos e pedidos
      const updatedTotalPedidos = Math.max(0, Number(curCli?.total_pedidos || 1) - 1);
      const updatedTotalGasto = Math.max(0, Number(curCli?.total_gasto || 0) - Number(pedido.valor_total || 0));

      await supabase
        .from('clientes')
        .update({
          pontos_saldo: newBalance,
          total_pedidos: updatedTotalPedidos,
          total_gasto: updatedTotalGasto,
          updated_at: new Date().toISOString(),
        })
        .eq('id', clienteId);

      // 5.7. Reverter acúmulo em promocao_progresso_clientes se houver subtotal
      if (Number(pedido.valor_subtotal || 0) > 0) {
        try {
          const { data: progRow } = await supabase
            .from('promocao_progresso_clientes')
            .select('id, valor_acumulado')
            .eq('cliente_id', clienteId)
            .eq('restaurante_id', restauranteId)
            .maybeSingle();

          if (progRow && progRow.valor_acumulado != null) {
            const updatedProg = Math.max(0, Number(progRow.valor_acumulado) - Number(pedido.valor_subtotal));
            await supabase
              .from('promocao_progresso_clientes')
              .update({
                valor_acumulado: updatedProg,
                updated_at: new Date().toISOString(),
              })
              .eq('id', progRow.id);
          }
        } catch (progErr) {
          console.warn('Aviso ao ajustar progresso de promoção:', progErr);
        }
      }
    } catch (fidelidadeErr) {
      console.warn('Aviso durante o estorno de pontos de fidelidade:', fidelidadeErr);
    }
  }

  return result;
}

export async function createDbOrder(params: {
  empresaId: string;
  restauranteId: string;
  customerName: string;
  customerPhone?: string;
  clienteId?: string;
  deliveryType: 'delivery' | 'retirada' | 'mesa';
  tableNumber?: string;
  deliveryAddress?: string;
  distanciaKm?: number;
  deliveryFee?: number;
  orderNumber?: string | number;
  items: {
    id?: string;
    productId?: string;
    name: string;
    quantity: number;
    price: number;
    notes?: string;
    adicionais?: { id?: string; name: string; price: number }[];
    complements?: { name: string; price: number }[];
  }[];
  paymentMethod: 'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro';
  generalNotes?: string;
}): Promise<Order | null> {
  if (!supabase) return null;

  // 1. Criar ou buscar cliente
  let clienteId: string | null = params.clienteId || null;
  const cleanPhone = params.customerPhone ? params.customerPhone.replace(/\D/g, '') : '';

  if (!clienteId && cleanPhone && cleanPhone.length >= 10) {
    try {
      const existing = await findCustomerByPhoneOnly({
        restauranteId: params.restauranteId,
        telefone: cleanPhone,
      });
      if (existing?.id) {
        clienteId = existing.id;
        if (params.customerName && params.customerName.trim() !== '' && (!existing.nome || existing.nome.toLowerCase() === 'cliente')) {
          await supabase.from('clientes').update({ nome: params.customerName.trim(), updated_at: new Date().toISOString() }).eq('id', clienteId);
        }
      } else {
        const createdCustomer = await findOrCreateCustomerByPhone({
          empresaId: params.empresaId,
          restauranteId: params.restauranteId,
          telefone: cleanPhone,
          nome: params.customerName.trim() || 'Cliente',
        });
        if (createdCustomer?.id) {
          clienteId = createdCustomer.id;
        }
      }
    } catch (lookupErr) {
      console.warn('Aviso ao consultar/criar cliente por telefone no createDbOrder:', lookupErr);
    }
  }

  if (!clienteId && params.customerName) {
    const { data: existingClient } = await supabase
      .from('clientes')
      .select('id')
      .eq('empresa_id', params.empresaId)
      .eq('nome', params.customerName.trim())
      .maybeSingle();

    if (existingClient) {
      clienteId = existingClient.id;
    } else {
      const newClientId = crypto.randomUUID();
      const { error: insertErr } = await supabase
        .from('clientes')
        .insert({
          id: newClientId,
          empresa_id: params.empresaId,
          restaurante_id: params.restauranteId,
          nome: params.customerName.trim(),
          telefone: cleanPhone || params.customerPhone || '(11) 99999-0000',
          has_password: false,
        });
      if (!insertErr) clienteId = newClientId;
    }
  }

  // 2. Calcular totais
  const subtotal = params.items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const deliveryFee =
    params.deliveryType === 'delivery'
      ? (params.deliveryFee !== undefined ? Number(params.deliveryFee) : 5.0)
      : 0.0;
  const total = subtotal + deliveryFee;

  // 3. Determinar número sequencial único do pedido
  let targetOrderNum = 1001;
  if (params.orderNumber) {
    const parsedNum = parseInt(String(params.orderNumber).replace(/\D/g, ''), 10);
    if (!isNaN(parsedNum) && parsedNum > 0) {
      targetOrderNum = parsedNum;
    }
  }

  // Consulta pedidos recentes para garantir que o número gerado é estritamente maior que qualquer pedido anterior
  try {
    const { data: recentOrders } = await supabase
      .from('pedidos')
      .select('codigo_pedido, numero_pedido')
      .eq('restaurante_id', params.restauranteId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (recentOrders && recentOrders.length > 0) {
      const existingNums = recentOrders
        .map((p: any) => {
          const fromCodigo = parseInt(String(p.codigo_pedido || '').replace(/\D/g, ''), 10);
          const fromNumero = parseInt(String(p.numero_pedido || ''), 10);
          const valids = [fromCodigo, fromNumero].filter((n) => !isNaN(n) && n > 0);
          return valids.length > 0 ? Math.max(...valids) : 0;
        })
        .filter((n) => n > 0);

      if (existingNums.length > 0) {
        const maxDbNum = Math.max(...existingNums);
        if (targetOrderNum <= maxDbNum) {
          targetOrderNum = maxDbNum + 1;
        }
      }
    }
  } catch (numLookupErr) {
    console.warn('Aviso ao consultar pedidos para numeração sequencial:', numLookupErr);
  }

  const codigo = `#${targetOrderNum}`;

  // 4. Inserir Pedido
  let observacaoFinal = params.generalNotes?.trim() || '';
  if (params.deliveryType === 'mesa' && params.tableNumber) {
    const mesaNote = `[Mesa ${params.tableNumber}]`;
    observacaoFinal = observacaoFinal ? `${mesaNote} ${observacaoFinal}` : mesaNote;
  }

  const baseOrderPayload: any = {
    empresa_id: params.empresaId,
    restaurante_id: params.restauranteId,
    cliente_id: clienteId,
    cliente_nome: params.customerName.trim() || 'Cliente',
    cliente_telefone: params.customerPhone || '',
    tipo_entrega: params.deliveryType,
    status: 'novo',
    distancia_km: params.distanciaKm !== undefined ? params.distanciaKm : null,
    codigo_pedido: codigo,
    numero_pedido: targetOrderNum,
    mesa_numero: params.deliveryType === 'mesa' ? (params.tableNumber || null) : (params.tableNumber || null),
    endereco_entrega:
      params.deliveryType === 'mesa' && params.tableNumber
        ? `Mesa ${params.tableNumber}`
        : params.deliveryAddress || null,
    valor_subtotal: subtotal,
    taxa_entrega: deliveryFee,
    valor_total: total,
    forma_pagamento: params.paymentMethod,
    observacao: observacaoFinal || null,
  };

  const { data: pedido, error: pedidoError } = await supabase
    .from('pedidos')
    .insert(baseOrderPayload)
    .select('*')
    .single();

  if (pedidoError || !pedido) {
    console.error('Erro ao criar pedido:', pedidoError);
    throw pedidoError;
  }

  // Garantir atualização de codigo_pedido e numero_pedido
  try {
    await supabase
      .from('pedidos')
      .update({ codigo_pedido: codigo, numero_pedido: targetOrderNum })
      .eq('id', pedido.id);
  } catch {}

  // 4. Inserir Itens do Pedido e Adicionais
  const createdItemsList: any[] = [];
  for (const item of params.items) {
    const generatedItemId = crypto.randomUUID();
    const itemAdicionais = item.adicionais || (item.complements as any[]) || [];
    const itemRow = {
      id: generatedItemId,
      pedido_id: pedido.id,
      nome_produto: item.name,
      quantidade: item.quantity,
      preco_unitario: item.price,
      valor_total: item.price * item.quantity,
      observacao: item.notes || null,
    };

    const { error: itemError } = await supabase.from('pedido_itens').insert(itemRow);

    if (!itemError) {
      const addedAdicionais: any[] = [];
      if (itemAdicionais.length > 0) {
        const adicionaisPayload = itemAdicionais.map((ad: any) => ({
          pedido_item_id: generatedItemId,
          adicional_id: ad.id || null,
          nome_adicional: ad.name,
          preco: ad.price || 0,
          quantidade: 1,
        }));
        try {
          await supabase.from('pedido_item_adicionais').insert(adicionaisPayload);
          addedAdicionais.push(...adicionaisPayload);
        } catch (adErr) {
          console.warn('Aviso ao registrar pedido_item_adicionais:', adErr);
        }
      }
      createdItemsList.push({
        ...itemRow,
        pedido_item_adicionais: addedAdicionais,
      });
    } else {
      console.error('Erro ao criar item do pedido:', itemError);
    }
  }

  return mapDbOrderToAppOrder({
    ...pedido,
    codigo_pedido: codigo,
    clientes: {
      nome: params.customerName,
      telefone: params.customerPhone,
    },
    pedido_itens: createdItemsList,
  });
}

function normalizeOrderStatus(dbStatus: string): OrderStatus {
  switch (dbStatus) {
    case 'novo':
      return 'pendente';
    case 'preparo':
      return 'em_preparo';
    case 'em_rota':
      return 'em_entrega';
    case 'finalizado':
      return 'entregue';
    case 'pendente':
    case 'confirmado':
    case 'em_preparo':
    case 'pronto':
    case 'aguardando_motoboy':
    case 'em_entrega':
    case 'entregue':
    case 'cancelado':
      return dbStatus as OrderStatus;
    default:
      return 'pendente';
  }
}

// Converte o formato do banco de dados para a estrutura de renderização do MenuJunior
/**
 * Converte de forma resiliente qualquer objeto ou string de endereço em uma string formatada para renderização no React
 */
export function formatAddressObjectToString(rawAddress: any): string {
  if (!rawAddress) return '';
  if (typeof rawAddress === 'string') return rawAddress;
  if (typeof rawAddress === 'object') {
    const street = rawAddress.logradouro || rawAddress.rua || '';
    const num = rawAddress.numero || '';
    const rawComp = (rawAddress.complemento || '').trim();
    const isPostalRange =
      /^(de\s+\d+|até\s+\d+|ate\s+\d+)/i.test(rawComp) ||
      /^(lado\s+(par|ímpar|impar)|\(lado\s+(par|ímpar|impar)\))/i.test(rawComp) ||
      /ao fim$/i.test(rawComp) ||
      /de\s+\d+.*(a|ao fim)\s*/i.test(rawComp);
    const comp = !isPostalRange && rawComp ? ` - ${rawComp}` : '';
    const neigh = rawAddress.bairro ? `, ${rawAddress.bairro}` : '';
    const city = rawAddress.cidade ? `, ${rawAddress.cidade}` : '';
    const state = rawAddress.estado ? ` - ${rawAddress.estado}` : '';
    const zip = rawAddress.cep ? ` (CEP: ${rawAddress.cep})` : '';
    const ref = rawAddress.referencia ? ` | Ref: ${rawAddress.referencia}` : '';
    const full = `${[street, num].filter(Boolean).join(', ')}${comp}${neigh}${city}${state}${zip}${ref}`.trim();
    if (full) return full;
    return Object.values(rawAddress)
      .filter((v) => typeof v === 'string' && v.trim())
      .join(', ');
  }
  return String(rawAddress);
}

export function mapDbOrderToAppOrder(raw: any): Order {
  const createdAtDate = new Date(raw.created_at || Date.now());
  const timeString = createdAtDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const updatedAtDate = raw.updated_at ? new Date(raw.updated_at) : undefined;
  const dispatchDate = raw.horario_saida_entrega ? new Date(raw.horario_saida_entrega) : undefined;
  const finishedDate = raw.data_conclusao
    ? new Date(raw.data_conclusao)
    : raw.status === 'entregue' || raw.status === 'finalizado' || raw.status_operacional === 'entregue'
    ? updatedAtDate
    : undefined;
  const cancelledDate = raw.status === 'cancelado' || raw.status_operacional === 'cancelado' ? updatedAtDate : undefined;

  const rawItems = raw.pedido_itens || raw.itens || [];
  const items: OrderItem[] = rawItems.map((pi: any) => {
    const rawAdicionais = pi.pedido_item_adicionais || pi.adicionais || [];
    return {
      id: pi.id,
      name: pi.nome_produto || pi.nome || 'Produto',
      quantity: Number(pi.quantidade || 1),
      price: Number(pi.preco_unitario ?? pi.preco ?? 0),
      notes: pi.observacao || undefined,
      adicionais: rawAdicionais.map((pa: any) => ({
        id: pa.id || pa.adicional_id,
        name: pa.nome_adicional || pa.nome || 'Adicional',
        price: Number(pa.preco ?? 0),
      })),
    };
  });

  const orderNum = formatOrderNumberFromRaw(raw);
  const customerName = raw.cliente_nome || raw.clientes?.nome || 'Cliente';
  const customerPhone = raw.cliente_telefone || raw.clientes?.telefone;
  const addressFormatted = formatAddressObjectToString(raw.endereco_entrega || raw.deliveryAddress || raw.endereco_detalhes);

  const rawStatus = raw.status_operacional || raw.status;

  return {
    id: raw.id,
    empresaId: raw.empresa_id,
    restauranteId: raw.restaurante_id,
    orderNumber: orderNum,
    customerName: customerName,
    customerPhone: customerPhone,
    deliveryType: raw.tipo_entrega || 'delivery',
    tableNumber: raw.mesa_numero,
    deliveryAddress: addressFormatted,
    distanciaKm: raw.distancia_km !== null && raw.distancia_km !== undefined ? Number(raw.distancia_km) : undefined,
    items: items,
    subtotal: Number(raw.valor_subtotal || 0),
    deliveryFee: Number(raw.taxa_entrega || 0),
    discount: Number(raw.valor_desconto ?? raw.desconto ?? 0),
    totalValue: Number(raw.valor_total || 0),
    paymentMethod: raw.forma_pagamento || 'pix',
    paymentStatus: raw.status_pagamento || (raw.forma_pagamento === 'pix' ? 'pago' : 'pendente'),
    createdAt: timeString,
    createdTimestamp: createdAtDate.getTime(),
    updatedAt: updatedAtDate ? updatedAtDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : undefined,
    updatedTimestamp: updatedAtDate ? updatedAtDate.getTime() : undefined,
    status: normalizeOrderStatus(rawStatus),
    generalNotes: raw.observacao,
    cancellationReason: raw.motivo_cancelamento,
    dispatchTime: dispatchDate ? dispatchDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : undefined,
    dispatchTimestamp: dispatchDate ? dispatchDate.getTime() : undefined,
    finishedTime: finishedDate ? finishedDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : undefined,
    finishedTimestamp: finishedDate ? finishedDate.getTime() : undefined,
    cancelledTime: cancelledDate ? cancelledDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : undefined,
    cancelledTimestamp: cancelledDate ? cancelledDate.getTime() : undefined,
  };
}

function formatOrderNumberFromRaw(raw: any): string {
  const candidates = [
    raw?.codigo_pedido,
    raw?.numero_pedido,
    raw?.numero_sequencial,
    raw?.orderNumber,
    raw?.order_number,
    raw?.order_code,
    raw?.pedido_numero,
    raw?.codigo,
    raw?.numero,
  ];

  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue;
    const cleaned = String(candidate).replace(/^#+/, '').trim();
    if (!cleaned || /^-+$/.test(cleaned)) continue;
    if (/^\d+$/.test(cleaned) && cleaned.length < 4) {
      return `#${cleaned.padStart(4, '0')}`;
    }
    return `#${cleaned}`;
  }

  return '#----';
}

// ============================================================================
// SERVIÇOS DE STORAGE (cardapio-imagens)
// ============================================================================

export async function uploadImageToStorage(
  file: File,
  folder: 'produtos' | 'categorias' | 'logo' | 'logos' | 'banner' | 'capa' = 'produtos',
  restauranteIdHint?: string
): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase não configurado');
  }

  // 1. Validação no frontend de tipos de imagem permitidos
  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Formato de arquivo inválido. Formatos suportados: JPG, PNG, WEBP, GIF ou SVG.');
  }

  // 2. Validação no frontend de tamanho máximo de arquivo (5MB)
  const MAX_FILE_SIZE = 5 * 1024 * 1024;
  if (file.size > MAX_FILE_SIZE) {
    throw new Error('A imagem deve ter no máximo 5MB.');
  }

  // 3. Buscar o usuário autenticado pelo Supabase Auth
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    throw new Error('Usuário não autenticado. Faça login novamente para enviar imagens.');
  }

  const authUserId = authData.user.id;

  // 4. Consultar public.usuarios_empresas usando user_id = authUser.id
  const { data: vinculo, error: vinculoError } = await supabase
    .from('usuarios_empresas')
    .select('id, user_id, empresa_id, restaurante_id, perfil, status')
    .eq('user_id', authUserId)
    .eq('status', 'ativo')
    .maybeSingle();

  if (vinculoError) {
    console.error('Erro ao consultar vínculo do usuário em usuarios_empresas:', vinculoError);
    throw new Error(`Erro ao verificar vínculo corporativo: ${vinculoError.message}`);
  }

  if (!vinculo) {
    throw new Error('Seu usuário não está vinculado a um restaurante');
  }

  // 5. Obter o UUID real de restaurante_id
  let realRestauranteId = vinculo.restaurante_id;

  // Se o usuário for empresa_admin ou super_admin e não tiver restaurante_id direto no vínculo:
  if (!realRestauranteId && vinculo.empresa_id) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (restauranteIdHint && uuidRegex.test(restauranteIdHint.trim())) {
      realRestauranteId = restauranteIdHint.trim();
    } else {
      const { data: restRow } = await supabase
        .from('restaurantes')
        .select('id')
        .eq('empresa_id', vinculo.empresa_id)
        .eq('status', 'ativo')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (restRow?.id) {
        realRestauranteId = restRow.id;
      }
    }
  }

  // Validar se temos um UUID real e válido de restaurante_id
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!realRestauranteId || !uuidRegex.test(realRestauranteId)) {
    throw new Error('Seu usuário não está vinculado a um restaurante');
  }

  // 6. Normalizar pasta para o padrão oficial: 'logo', 'banner', 'produtos', 'categorias'
  let normalizedFolder: string = folder;
  if (folder === 'logos') normalizedFolder = 'logo';
  if (folder === 'capa') normalizedFolder = 'banner';

  // 7. Gerar nome de arquivo único
  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 9);
  const nomeArquivoUnico = `${timestamp}_${randomSuffix}.${fileExt}`;

  // 8. Montar o caminho exato: restaurantes/${vinculo.restaurante_id}/${pasta}/${nomeArquivoUnico}
  const path = `restaurantes/${realRestauranteId}/${normalizedFolder}/${nomeArquivoUnico}`;

  // Exibir no console, apenas durante desenvolvimento, o restaurante_id e o caminho final enviado ao Storage
  if (import.meta.env.DEV || process.env.NODE_ENV !== 'production') {
    console.log('[Storage Upload] restaurante_id:', realRestauranteId);
    console.log('[Storage Upload] Caminho final:', path);
  }

  // 9. Upload seguro para o bucket 'cardapio-imagens' com upsert: false
  const { error: uploadError } = await supabase.storage
    .from('cardapio-imagens')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    console.error('Erro ao fazer upload no bucket cardapio-imagens:', uploadError);
    if (uploadError.message?.toLowerCase().includes('bucket not found')) {
      throw new Error('Falha no upload: Bucket "cardapio-imagens" não encontrado. Verifique se a migration de storage foi executada no Supabase.');
    }
    if (
      uploadError.message?.toLowerCase().includes('row-level security') ||
      uploadError.message?.toLowerCase().includes('violates row-level security')
    ) {
      throw new Error('Permissão negada pelo Storage: O usuário autenticado não possui autorização RLS para este restaurante.');
    }
    throw new Error(`Falha no upload: ${uploadError.message}`);
  }

  // 10. Obter e retornar a URL pública retornada pelo Storage
  const { data: publicUrlData } = supabase.storage
    .from('cardapio-imagens')
    .getPublicUrl(path);

  if (!publicUrlData?.publicUrl) {
    throw new Error('Não foi possível obter a URL pública da imagem enviada.');
  }

  return publicUrlData.publicUrl;
}

// ============================================================================
// SERVIÇOS DE CATEGORIAS
// ============================================================================

export async function fetchCategorias(restauranteId: string): Promise<Categoria[]> {
  if (!supabase || !restauranteId) return [];

  const { data, error } = await supabase
    .from('categorias')
    .select('*, produtos(id)')
    .eq('restaurante_id', restauranteId)
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Erro ao buscar categorias:', error);
    throw error;
  }

  return (data || []).map((cat: any) => ({
    id: cat.id,
    empresa_id: cat.empresa_id,
    restaurante_id: cat.restaurante_id,
    nome: cat.nome,
    descricao: cat.descricao,
    imagem_url: cat.imagem_url,
    ordem: cat.ordem || 0,
    status: cat.status || 'ativo',
    created_at: cat.created_at,
    updated_at: cat.updated_at,
    produtos_count: cat.produtos?.length || 0,
  }));
}

export async function createCategoria(params: {
  empresaId: string;
  restauranteId: string;
  nome: string;
  descricao?: string;
  imagem_url?: string;
  status?: 'ativo' | 'inativo';
  ordem?: number;
}): Promise<Categoria> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase
    .from('categorias')
    .insert({
      empresa_id: params.empresaId,
      restaurante_id: params.restauranteId,
      nome: params.nome.trim(),
      descricao: params.descricao?.trim() || null,
      imagem_url: params.imagem_url || null,
      status: params.status || 'ativo',
      ordem: params.ordem ?? 0,
    })
    .select('*')
    .single();

  if (error || !data) {
    console.error('Erro ao criar categoria:', error);
    throw error;
  }

  return data as Categoria;
}

export async function updateCategoria(id: string, data: Partial<Categoria>): Promise<Categoria> {
  if (!supabase) throw new Error('Supabase não configurado');

  const updatePayload: any = { ...data };
  delete updatePayload.id;
  delete updatePayload.empresa_id;
  delete updatePayload.restaurante_id;
  delete updatePayload.created_at;
  delete updatePayload.produtos_count;

  const { data: updated, error } = await supabase
    .from('categorias')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !updated) {
    console.error('Erro ao atualizar categoria:', error);
    throw error;
  }

  return updated as Categoria;
}

export async function deleteCategoria(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { error } = await supabase.from('categorias').delete().eq('id', id);
  if (error) {
    console.error('Erro ao excluir categoria:', error);
    throw error;
  }
}

export async function reorderCategorias(items: { id: string; ordem: number }[]): Promise<void> {
  if (!supabase) return;

  for (const item of items) {
    await supabase.from('categorias').update({ ordem: item.ordem }).eq('id', item.id);
  }
}

// ============================================================================
// SERVIÇOS DE PRODUTOS
// ============================================================================

export async function fetchProdutos(restauranteId: string, categoriaId?: string): Promise<Produto[]> {
  if (!supabase || !restauranteId) return [];

  let query = supabase
    .from('produtos')
    .select('*, categorias(id, nome)')
    .eq('restaurante_id', restauranteId)
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true });

  if (categoriaId && categoriaId !== 'all') {
    query = query.eq('categoria_id', categoriaId);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Erro ao buscar produtos:', error);
    throw error;
  }

  return (data || []).map((p: any) => {
    const isAvailable =
      p.disponivel !== undefined
        ? Boolean(p.disponivel)
        : p.ativo !== undefined
        ? Boolean(p.ativo)
        : p.status !== 'inativo';

    return {
      id: p.id,
      empresa_id: p.empresa_id,
      restaurante_id: p.restaurante_id,
      categoria_id: p.categoria_id,
      nome: p.nome,
      descricao: p.descricao,
      preco: Number(p.preco || 0),
      preco_promocional: p.preco_promocional ? Number(p.preco_promocional) : null,
      imagem_url: p.imagem_url,
      status: isAvailable ? 'ativo' : 'inativo',
      disponivel: isAvailable,
      ativo: isAvailable,
      ordem: p.ordem || 0,
      adicionais_ids: Array.isArray(p.adicionais_ids) ? p.adicionais_ids : [],
      created_at: p.created_at,
      updated_at: p.updated_at,
      categoria: p.categorias ? { id: p.categorias.id, nome: p.categorias.nome } : undefined,
    };
  });
}

export async function createProduto(params: {
  empresaId: string;
  restauranteId: string;
  categoriaId: string;
  nome: string;
  descricao?: string;
  preco: number;
  preco_promocional?: number | null;
  imagem_url?: string;
  status?: 'ativo' | 'inativo';
  disponivel?: boolean;
  ordem?: number;
  adicionais_ids?: string[];
}): Promise<Produto> {
  if (!supabase) throw new Error('Supabase não configurado');

  const isAvailable =
    params.disponivel !== undefined
      ? Boolean(params.disponivel)
      : params.status !== 'inativo';

  const basePayload = {
    empresa_id: params.empresaId,
    restaurante_id: params.restauranteId,
    categoria_id: params.categoriaId,
    nome: params.nome.trim(),
    descricao: params.descricao?.trim() || null,
    preco: params.preco,
    preco_promocional: params.preco_promocional ?? null,
    imagem_url: params.imagem_url || null,
    ordem: params.ordem ?? 0,
    adicionais_ids: params.adicionais_ids || [],
  };

  // 1. Tenta inserir com a coluna padrão da migration (disponivel)
  let res = await supabase
    .from('produtos')
    .insert({
      ...basePayload,
      disponivel: isAvailable,
    })
    .select('*, categorias(id, nome)')
    .single();

  // 2. Se a coluna 'disponivel' não existir na tabela (ex: migration 17 status), tenta com 'status'
  if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('disponivel'))) {
    res = await supabase
      .from('produtos')
      .insert({
        ...basePayload,
        status: isAvailable ? 'ativo' : 'inativo',
      })
      .select('*, categorias(id, nome)')
      .single();

    // 3. Se for coluna 'ativo'
    if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('status'))) {
      res = await supabase
        .from('produtos')
        .insert({
          ...basePayload,
          ativo: isAvailable,
        })
        .select('*, categorias(id, nome)')
        .single();
    }
  }

  if (res.error || !res.data) {
    console.error('Erro ao criar produto:', res.error);
    throw res.error;
  }

  const data = res.data;
  const isProdAvailable =
    data.disponivel !== undefined
      ? Boolean(data.disponivel)
      : data.ativo !== undefined
      ? Boolean(data.ativo)
      : data.status !== 'inativo';

  return {
    id: data.id,
    empresa_id: data.empresa_id,
    restaurante_id: data.restaurante_id,
    categoria_id: data.categoria_id,
    nome: data.nome,
    descricao: data.descricao,
    preco: Number(data.preco || 0),
    preco_promocional: data.preco_promocional ? Number(data.preco_promocional) : null,
    imagem_url: data.imagem_url,
    status: isProdAvailable ? 'ativo' : 'inativo',
    disponivel: isProdAvailable,
    ativo: isProdAvailable,
    ordem: data.ordem || 0,
    adicionais_ids: Array.isArray(data.adicionais_ids) ? data.adicionais_ids : [],
    created_at: data.created_at,
    updated_at: data.updated_at,
    categoria: data.categorias ? { id: data.categorias.id, nome: data.categorias.nome } : undefined,
  };
}

export async function updateProduto(id: string, data: Partial<Produto>): Promise<Produto> {
  if (!supabase) throw new Error('Supabase não configurado');

  const updatePayload: any = { ...data };
  delete updatePayload.id;
  delete updatePayload.empresa_id;
  delete updatePayload.restaurante_id;
  delete updatePayload.created_at;
  delete updatePayload.categoria;

  if (data.adicionais_ids !== undefined) {
    updatePayload.adicionais_ids = Array.isArray(data.adicionais_ids) ? data.adicionais_ids : [];
  }

  let desiredAvailable: boolean | undefined = undefined;
  if (updatePayload.status !== undefined) {
    desiredAvailable = updatePayload.status === 'ativo';
    delete updatePayload.status;
  } else if (updatePayload.disponivel !== undefined) {
    desiredAvailable = Boolean(updatePayload.disponivel);
    delete updatePayload.disponivel;
  } else if (updatePayload.ativo !== undefined) {
    desiredAvailable = Boolean(updatePayload.ativo);
    delete updatePayload.ativo;
  }

  // 1. Tenta atualizar com 'disponivel'
  const payloadWithDisponivel = {
    ...updatePayload,
    ...(desiredAvailable !== undefined ? { disponivel: desiredAvailable } : {}),
  };

  let res = await supabase
    .from('produtos')
    .update(payloadWithDisponivel)
    .eq('id', id)
    .select('*, categorias(id, nome)')
    .single();

  // 2. Se a coluna 'disponivel' não existir na tabela, tenta com 'status' ou 'ativo'
  if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('disponivel'))) {
    const payloadWithStatus = {
      ...updatePayload,
      ...(desiredAvailable !== undefined ? { status: desiredAvailable ? 'ativo' : 'inativo' } : {}),
    };
    res = await supabase
      .from('produtos')
      .update(payloadWithStatus)
      .eq('id', id)
      .select('*, categorias(id, nome)')
      .single();

    if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('status'))) {
      const payloadWithAtivo = {
        ...updatePayload,
        ...(desiredAvailable !== undefined ? { ativo: desiredAvailable } : {}),
      };
      res = await supabase
        .from('produtos')
        .update(payloadWithAtivo)
        .eq('id', id)
        .select('*, categorias(id, nome)')
        .single();
    }
  }

  if (res.error || !res.data) {
    console.error('Erro ao atualizar produto:', res.error);
    throw res.error;
  }

  const updated = res.data;
  const isProdAvailable =
    updated.disponivel !== undefined
      ? Boolean(updated.disponivel)
      : updated.ativo !== undefined
      ? Boolean(updated.ativo)
      : updated.status !== 'inativo';

  return {
    id: updated.id,
    empresa_id: updated.empresa_id,
    restaurante_id: updated.restaurante_id,
    categoria_id: updated.categoria_id,
    nome: updated.nome,
    descricao: updated.descricao,
    preco: Number(updated.preco || 0),
    preco_promocional: updated.preco_promocional ? Number(updated.preco_promocional) : null,
    imagem_url: updated.imagem_url,
    status: isProdAvailable ? 'ativo' : 'inativo',
    disponivel: isProdAvailable,
    ativo: isProdAvailable,
    ordem: updated.ordem || 0,
    adicionais_ids: Array.isArray(updated.adicionais_ids) ? updated.adicionais_ids : [],
    created_at: updated.created_at,
    updated_at: updated.updated_at,
    categoria: updated.categorias ? { id: updated.categorias.id, nome: updated.categorias.nome } : undefined,
  };
}

export async function deleteProduto(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { error } = await supabase.from('produtos').delete().eq('id', id);
  if (error) {
    console.error('Erro ao excluir produto:', error);
    throw error;
  }
}

export async function reorderProdutos(items: { id: string; ordem: number }[]): Promise<void> {
  if (!supabase) return;

  for (const item of items) {
    await supabase.from('produtos').update({ ordem: item.ordem }).eq('id', item.id);
  }
}

// ============================================================================
// SERVIÇOS DE GRUPOS DE ADICIONAIS & ADICIONAIS
// ============================================================================

export async function fetchGruposAdicionais(restauranteId: string): Promise<GrupoAdicional[]> {
  if (!supabase || !restauranteId) return [];

  const { data, error } = await supabase
    .from('grupos_adicionais')
    .select(`
      *,
      adicionais (
        *
      )
    `)
    .eq('restaurante_id', restauranteId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Erro ao buscar grupos de adicionais:', error);
    throw error;
  }

  return (data || []).map((g: any) => ({
    id: g.id,
    empresa_id: g.empresa_id,
    restaurante_id: g.restaurante_id,
    nome: g.nome,
    descricao: g.descricao,
    obrigatorio: Boolean(g.obrigatorio),
    minimo: Number(g.minimo || 0),
    maximo: Number(g.maximo || 1),
    status: g.status || 'ativo',
    created_at: g.created_at,
    updated_at: g.updated_at,
    adicionais: (g.adicionais || [])
      .sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0))
      .map((a: any) => {
        const isAvailable =
          a.disponivel !== undefined
            ? Boolean(a.disponivel)
            : a.ativo !== undefined
            ? Boolean(a.ativo)
            : a.status !== 'inativo';

        return {
          id: a.id,
          restaurante_id: a.restaurante_id,
          grupo_id: a.grupo_id,
          nome: a.nome,
          descricao: a.descricao,
          preco: Number(a.preco || 0),
          ordem: a.ordem || 0,
          ativo: isAvailable,
          disponivel: isAvailable,
          status: isAvailable ? 'ativo' : 'inativo',
          created_at: a.created_at,
        };
      }),
  }));
}

export async function createGrupoAdicional(params: {
  empresaId: string;
  restauranteId: string;
  nome: string;
  descricao?: string;
  obrigatorio: boolean;
  minimo: number;
  maximo: number;
  status: 'ativo' | 'inativo';
}): Promise<GrupoAdicional> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase
    .from('grupos_adicionais')
    .insert({
      empresa_id: params.empresaId,
      restaurante_id: params.restauranteId,
      nome: params.nome.trim(),
      descricao: params.descricao?.trim() || null,
      obrigatorio: params.obrigatorio,
      minimo: params.minimo,
      maximo: params.maximo,
      status: params.status,
    })
    .select('*')
    .single();

  if (error || !data) {
    console.error('Erro ao criar grupo de adicionais:', error);
    throw error;
  }

  return {
    ...data,
    adicionais: [],
  };
}

export async function updateGrupoAdicional(id: string, data: Partial<GrupoAdicional>): Promise<GrupoAdicional> {
  if (!supabase) throw new Error('Supabase não configurado');

  const updatePayload: any = { ...data };
  delete updatePayload.id;
  delete updatePayload.empresa_id;
  delete updatePayload.restaurante_id;
  delete updatePayload.created_at;
  delete updatePayload.adicionais;

  const { data: updated, error } = await supabase
    .from('grupos_adicionais')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !updated) {
    console.error('Erro ao atualizar grupo de adicionais:', error);
    throw error;
  }

  return updated as GrupoAdicional;
}

export async function deleteGrupoAdicional(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { error } = await supabase.from('grupos_adicionais').delete().eq('id', id);
  if (error) {
    console.error('Erro ao excluir grupo de adicionais:', error);
    throw error;
  }
}

export async function createAdicional(params: {
  empresaId?: string;
  restauranteId: string;
  grupoId: string;
  nome: string;
  descricao?: string;
  preco: number;
  ordem?: number;
  status: 'ativo' | 'inativo';
}): Promise<Adicional> {
  if (!supabase) throw new Error('Supabase não configurado');

  const isAvailable = params.status !== 'inativo';
  const basePayload = {
    restaurante_id: params.restauranteId,
    grupo_id: params.grupoId,
    nome: params.nome.trim(),
    descricao: params.descricao?.trim() || null,
    preco: params.preco,
    ordem: params.ordem ?? 0,
  };

  // 1. Tenta com 'disponivel'
  let res = await supabase
    .from('adicionais')
    .insert({
      ...basePayload,
      disponivel: isAvailable,
    })
    .select('*')
    .single();

  // 2. Se falhar por nome de coluna, tenta 'ativo'
  if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('disponivel'))) {
    res = await supabase
      .from('adicionais')
      .insert({
        ...basePayload,
        ativo: isAvailable,
      })
      .select('*')
      .single();

    // 3. Se falhar, tenta 'status'
    if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('ativo'))) {
      res = await supabase
        .from('adicionais')
        .insert({
          ...basePayload,
          status: isAvailable ? 'ativo' : 'inativo',
        })
        .select('*')
        .single();
    }
  }

  if (res.error || !res.data) {
    console.error('Erro ao criar adicional:', res.error);
    throw res.error;
  }

  const data = res.data;
  const isAdicAvailable =
    data.disponivel !== undefined
      ? Boolean(data.disponivel)
      : data.ativo !== undefined
      ? Boolean(data.ativo)
      : data.status !== 'inativo';

  return {
    id: data.id,
    restaurante_id: data.restaurante_id,
    grupo_id: data.grupo_id,
    nome: data.nome,
    descricao: data.descricao,
    preco: Number(data.preco || 0),
    ordem: data.ordem || 0,
    ativo: isAdicAvailable,
    status: isAdicAvailable ? 'ativo' : 'inativo',
    created_at: data.created_at,
  };
}

export async function updateAdicional(id: string, data: Partial<Adicional>): Promise<Adicional> {
  if (!supabase) throw new Error('Supabase não configurado');

  const updatePayload: any = {};
  if (data.nome !== undefined) updatePayload.nome = data.nome.trim();
  if (data.descricao !== undefined) updatePayload.descricao = data.descricao?.trim() || null;
  if (data.preco !== undefined) updatePayload.preco = data.preco;
  if (data.ordem !== undefined) updatePayload.ordem = data.ordem;

  let desiredAvailable: boolean | undefined = undefined;
  if (data.disponivel !== undefined) {
    desiredAvailable = Boolean(data.disponivel);
  } else if (data.ativo !== undefined) {
    desiredAvailable = Boolean(data.ativo);
  } else if (data.status !== undefined) {
    desiredAvailable = data.status === 'ativo';
  }

  // 1. Tenta com 'disponivel'
  const payloadWithDisponivel = {
    ...updatePayload,
    ...(desiredAvailable !== undefined ? { disponivel: desiredAvailable } : {}),
  };

  let res = await supabase
    .from('adicionais')
    .update(payloadWithDisponivel)
    .eq('id', id)
    .select('*')
    .single();

  // 2. Se falhar, tenta com 'ativo'
  if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('disponivel'))) {
    const payloadWithAtivo = {
      ...updatePayload,
      ...(desiredAvailable !== undefined ? { ativo: desiredAvailable } : {}),
    };
    res = await supabase
      .from('adicionais')
      .update(payloadWithAtivo)
      .eq('id', id)
      .select('*')
      .single();

    // 3. Se falhar, tenta com 'status'
    if (res.error && (res.error.code === 'PGRST204' || res.error.message?.toLowerCase().includes('ativo'))) {
      const payloadWithStatus = {
        ...updatePayload,
        ...(desiredAvailable !== undefined ? { status: desiredAvailable ? 'ativo' : 'inativo' } : {}),
      };
      res = await supabase
        .from('adicionais')
        .update(payloadWithStatus)
        .eq('id', id)
        .select('*')
        .single();
    }
  }

  if (res.error || !res.data) {
    console.error('Erro ao atualizar adicional:', res.error);
    throw res.error;
  }

  const updated = res.data;
  const isAdicAvailable =
    updated.disponivel !== undefined
      ? Boolean(updated.disponivel)
      : updated.ativo !== undefined
      ? Boolean(updated.ativo)
      : updated.status !== 'inativo';

  return {
    id: updated.id,
    restaurante_id: updated.restaurante_id,
    grupo_id: updated.grupo_id,
    nome: updated.nome,
    descricao: updated.descricao,
    preco: Number(updated.preco || 0),
    ordem: updated.ordem || 0,
    ativo: isAdicAvailable,
    status: isAdicAvailable ? 'ativo' : 'inativo',
    created_at: updated.created_at,
  };
}

export async function deleteAdicional(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { error } = await supabase.from('adicionais').delete().eq('id', id);
  if (error) {
    console.error('Erro ao excluir adicional:', error);
    throw error;
  }
}

// ============================================================================
// SERVIÇOS DE RESTAURANTE & CONFIGURAÇÕES
// ============================================================================

export async function fetchRestauranteDetails(restauranteId: string): Promise<Restaurante | null> {
  if (!supabase || !restauranteId) return null;

  const { data, error } = await supabase
    .from('restaurantes')
    .select('*')
    .eq('id', restauranteId)
    .maybeSingle();

  if (error) {
    console.error('Erro ao buscar dados do restaurante:', error);
    throw error;
  }

  if (!data) return null;

  const rest = data as Restaurante;

  // Se algum dos campos de modalidades de atendimento estiver indefinido/nulo na tabela restaurantes, busca em configuracoes_empresas
  if (
    rest.aceita_delivery === undefined ||
    rest.aceita_delivery === null ||
    rest.aceita_retirada === undefined ||
    rest.aceita_retirada === null ||
    rest.aceita_mesa === undefined ||
    rest.aceita_mesa === null
  ) {
    try {
      const { data: configData } = await supabase
        .from('configuracoes_empresas')
        .select('aceita_delivery, aceita_retirada, aceita_mesa')
        .eq('restaurante_id', restauranteId)
        .maybeSingle();

      if (configData) {
        if (rest.aceita_delivery === undefined || rest.aceita_delivery === null) {
          rest.aceita_delivery = configData.aceita_delivery !== false;
        }
        if (rest.aceita_retirada === undefined || rest.aceita_retirada === null) {
          rest.aceita_retirada = configData.aceita_retirada !== false;
        }
        if (rest.aceita_mesa === undefined || rest.aceita_mesa === null) {
          rest.aceita_mesa = configData.aceita_mesa !== false;
        }
      }
    } catch (cfgErr) {
      console.warn('Verificação secundária em configuracoes_empresas:', cfgErr);
    }
  }

  // Padrão default: se ainda assim for undefined/null, assume true
  if (rest.aceita_delivery === undefined || rest.aceita_delivery === null) rest.aceita_delivery = true;
  if (rest.aceita_retirada === undefined || rest.aceita_retirada === null) rest.aceita_retirada = true;
  if (rest.aceita_mesa === undefined || rest.aceita_mesa === null) rest.aceita_mesa = true;

  return rest;
}

export async function checkSlugAvailability(slug: string, currentRestauranteId: string): Promise<boolean> {
  if (!supabase || !slug.trim()) return true;

  const { data, error } = await supabase
    .from('restaurantes')
    .select('id')
    .eq('slug', slug.trim().toLowerCase())
    .neq('id', currentRestauranteId)
    .maybeSingle();

  if (error) {
    console.error('Erro ao checar disponibilidade de slug:', error);
    return false;
  }

  return !data; // Se não encontrou, está disponível
}

export async function updateRestauranteDetails(
  restauranteId: string,
  data: Partial<Restaurante>
): Promise<Restaurante> {
  if (!supabase) throw new Error('Supabase não configurado');
  if (!restauranteId) throw new Error('ID do restaurante não fornecido');

  // Remove campos restritos e quaisquer chaves com valor undefined ou colunas que pertencem a faixas_entrega
  const updatePayload: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (
      value !== undefined &&
      key !== 'id' &&
      key !== 'empresa_id' &&
      key !== 'created_at' &&
      key !== 'tempo_estimado_max_minutos' &&
      key !== 'tempo_estimado_min_minutos'
    ) {
      updatePayload[key] = value;
    }
  }

  // Tenta atualizar a tabela restaurantes
  let { data: updated, error } = await supabase
    .from('restaurantes')
    .update(updatePayload)
    .eq('id', restauranteId)
    .select('*')
    .maybeSingle();

  // Caso falhe por alguma coluna que não existe no banco remoto (ex: se aceita_delivery não existir na tabela restaurantes)
  if (error && (error.code === 'PGRST204' || error.message?.includes('column') || error.message?.includes('does not exist'))) {
    console.warn('Tentativa com payload simplificado em restaurantes:', error.message);
    const simplifiedPayload = { ...updatePayload };
    delete simplifiedPayload.aceita_delivery;
    delete simplifiedPayload.aceita_retirada;
    delete simplifiedPayload.aceita_mesa;

    const retryRes = await supabase
      .from('restaurantes')
      .update(simplifiedPayload)
      .eq('id', restauranteId)
      .select('*')
      .maybeSingle();

    if (!retryRes.error && retryRes.data) {
      updated = {
        ...retryRes.data,
        aceita_delivery: data.aceita_delivery !== undefined ? data.aceita_delivery : true,
        aceita_retirada: data.aceita_retirada !== undefined ? data.aceita_retirada : true,
        aceita_mesa: data.aceita_mesa !== undefined ? data.aceita_mesa : true,
      };
      error = null;
    }
  }

  // Sincroniza também na tabela configuracoes_empresas para manter total integridade e persistência
  if (
    data.aceita_delivery !== undefined ||
    data.aceita_retirada !== undefined ||
    data.aceita_mesa !== undefined ||
    data.taxa_entrega_padrao !== undefined ||
    data.pedido_minimo !== undefined
  ) {
    try {
      const configPayload: Record<string, any> = {};
      if (data.aceita_delivery !== undefined) configPayload.aceita_delivery = data.aceita_delivery;
      if (data.aceita_retirada !== undefined) configPayload.aceita_retirada = data.aceita_retirada;
      if (data.aceita_mesa !== undefined) configPayload.aceita_mesa = data.aceita_mesa;
      if (data.taxa_entrega_padrao !== undefined) configPayload.taxa_entrega_padrao = data.taxa_entrega_padrao;
      if (data.pedido_minimo !== undefined) configPayload.pedido_minimo = data.pedido_minimo;

      // Verifica se já existe registro em configuracoes_empresas
      const { data: existingConfig } = await supabase
        .from('configuracoes_empresas')
        .select('id, empresa_id')
        .eq('restaurante_id', restauranteId)
        .maybeSingle();

      if (existingConfig) {
        await supabase
          .from('configuracoes_empresas')
          .update(configPayload)
          .eq('restaurante_id', restauranteId);
      } else {
        // Se ainda não existir e tivermos empresa_id do restaurante
        const empId = updated?.empresa_id || data.empresa_id;
        if (empId) {
          await supabase
            .from('configuracoes_empresas')
            .insert({
              empresa_id: empId,
              restaurante_id: restauranteId,
              ...configPayload,
            });
        }
      }
    } catch (cfgErr) {
      console.warn('Erro não impeditivo ao sincronizar configuracoes_empresas:', cfgErr);
    }
  }

  if (error) {
    console.error('Erro detalhado ao atualizar restaurante:', error);
    throw error;
  }

  if (updated) {
    return updated as Restaurante;
  }

  // Fallback seguro caso o maybeSingle() retorne null
  const { data: verifyData, error: verifyError } = await supabase
    .from('restaurantes')
    .select('*')
    .eq('id', restauranteId)
    .maybeSingle();

  if (verifyData) {
    return verifyData as Restaurante;
  }

  throw new Error('Não foi possível carregar os dados atualizados do restaurante após salvar.');
}

export async function fetchHorariosFuncionamento(restauranteId: string): Promise<HorarioFuncionamento[]> {
  if (!supabase || !restauranteId) return [];

  const { data, error } = await supabase
    .from('horarios_funcionamento')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .order('dia_semana', { ascending: true })
    .order('abertura', { ascending: true });

  if (error) {
    console.error('Erro ao buscar horários:', error);
    throw error;
  }

  // Se já tiver horários salvos, retorna
  if (data && data.length > 0) {
    return data.map((h: any) => ({
      id: h.id,
      empresa_id: h.empresa_id,
      restaurante_id: h.restaurante_id,
      dia_semana: h.dia_semana,
      abertura: h.abertura ? h.abertura.substring(0, 5) : '18:00',
      fechamento: h.fechamento ? h.fechamento.substring(0, 5) : '23:30',
      fechado: Boolean(h.fechado),
    }));
  }

  // Padrão de 7 dias (0 a 6) caso ainda não cadastrado no banco
  return [0, 1, 2, 3, 4, 5, 6].map((dia) => ({
    empresa_id: '',
    restaurante_id: restauranteId,
    dia_semana: dia,
    abertura: '18:00',
    fechamento: '23:30',
    fechado: dia === 1, // Segunda-feira fechado por padrão
  }));
}

export async function saveHorariosFuncionamento(
  empresaId: string,
  restauranteId: string,
  horarios: HorarioFuncionamento[]
): Promise<void> {
  if (!supabase || !restauranteId) throw new Error('Supabase não configurado');

  // Deleta horários anteriores e recria os 7 dias
  const { error: deleteError } = await supabase
    .from('horarios_funcionamento')
    .delete()
    .eq('restaurante_id', restauranteId);

  if (deleteError) {
    console.error('Erro ao deletar horários anteriores:', deleteError);
    throw deleteError;
  }

  const payload = horarios.map((h) => ({
    empresa_id: empresaId,
    restaurante_id: restauranteId,
    dia_semana: h.dia_semana,
    abertura: h.abertura.length === 5 ? `${h.abertura}:00` : h.abertura,
    fechamento: h.fechamento.length === 5 ? `${h.fechamento}:00` : h.fechamento,
    fechado: Boolean(h.fechado),
  }));

  const { error: insertError } = await supabase.from('horarios_funcionamento').insert(payload);

  if (insertError) {
    console.error('Erro ao salvar horários de funcionamento:', insertError);
    throw insertError;
  }
}

export async function fetchFaixasEntrega(restauranteId: string): Promise<FaixaEntrega[]> {
  if (!supabase || !restauranteId) return [];

  const { data, error } = await supabase
    .from('faixas_entrega')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .order('distancia_maxima_km', { ascending: true });

  if (error) {
    console.warn('Erro ao carregar faixas de entrega:', error);
    return [];
  }

  return (data || []).map((f: any) => ({
    id: f.id,
    restaurante_id: f.restaurante_id,
    distancia_maxima_km: Number(f.distancia_maxima_km || 0),
    taxa_entrega: Number(f.taxa_entrega || 0),
    tempo_minimo: Number(f.tempo_minimo || 20),
    tempo_maximo: Number(f.tempo_maximo || 40),
    created_at: f.created_at,
    updated_at: f.updated_at,
  }));
}

export async function saveFaixasEntrega(
  restauranteId: string,
  faixas: Array<{
    distancia_maxima_km: number;
    taxa_entrega: number;
    tempo_minimo: number;
    tempo_maximo: number;
  }>
): Promise<FaixaEntrega[]> {
  if (!supabase || !restauranteId) throw new Error('Supabase não configurado');

  // Deleta faixas existentes do restaurante
  const { error: deleteError } = await supabase
    .from('faixas_entrega')
    .delete()
    .eq('restaurante_id', restauranteId);

  if (deleteError) {
    console.error('Erro ao remover faixas de entrega anteriores:', deleteError);
    throw deleteError;
  }

  if (!faixas || faixas.length === 0) {
    return [];
  }

  // Ordena por distância máxima crescente
  const sorted = [...faixas].sort((a, b) => Number(a.distancia_maxima_km) - Number(b.distancia_maxima_km));

  const payload = sorted.map((f) => ({
    restaurante_id: restauranteId,
    distancia_maxima_km: Number(f.distancia_maxima_km),
    taxa_entrega: Number(f.taxa_entrega || 0),
    tempo_minimo: Number(f.tempo_minimo || 20),
    tempo_maximo: Number(f.tempo_maximo || 40),
  }));

  const { data: inserted, error: insertError } = await supabase
    .from('faixas_entrega')
    .insert(payload)
    .select('*')
    .order('distancia_maxima_km', { ascending: true });

  if (insertError) {
    console.error('Erro ao inserir faixas de entrega:', insertError);
    throw insertError;
  }

  return (inserted || []).map((f: any) => ({
    id: f.id,
    restaurante_id: f.restaurante_id,
    distancia_maxima_km: Number(f.distancia_maxima_km || 0),
    taxa_entrega: Number(f.taxa_entrega || 0),
    tempo_minimo: Number(f.tempo_minimo || 20),
    tempo_maximo: Number(f.tempo_maximo || 40),
    created_at: f.created_at,
    updated_at: f.updated_at,
  }));
}

// ============================================================================
// SERVIÇOS DO CARDÁPIO PÚBLICO (CLIENTE FINAL)
// ============================================================================

export interface PublicMenuData {
  restaurante: Restaurante;
  categorias: Categoria[];
  produtos: Produto[];
  gruposAdicionais: GrupoAdicional[];
  horarios: HorarioFuncionamento[];
  faixasEntrega: FaixaEntrega[];
}

export interface PublicOrderItemPayload {
  produtoId: string;
  nomeProduto: string;
  quantidade: number;
  precoUnitario: number;
  observacao?: string;
  adicionais?: {
    adicionalId: string;
    nomeAdicional: string;
    preco: number;
  }[];
}

export interface CreatePublicOrderParams {
  empresaId: string;
  restauranteId: string;
  clienteId?: string;
  customerName: string;
  customerPhone: string;
  deliveryType: DeliveryType;
  deliveryAddress: string;
  distanciaKm?: number;
  customerAddressDetails?: {
    logradouro: string;
    numero: string;
    bairro: string;
    cidade: string;
    estado: string;
    cep?: string;
    complemento?: string;
    referencia?: string;
  };
  tableNumber?: string;
  paymentMethod: 'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro';
  changeFor?: number | string;
  generalNotes?: string;
  appliedCoupon?: {
    id: string;
    codigo: string;
    valorDesconto: number;
  };
  appliedReward?: {
    id: string;
    titulo: string;
    tipo?: string;
    valorDesconto: number;
  };
  discountAmount?: number;
  items: PublicOrderItemPayload[];
}

export interface PublicMenuFetchResult {
  success: boolean;
  data?: PublicMenuData;
  errorType?: 'not_found' | 'inactive' | 'error';
  errorMessage?: string;
}

/**
 * Busca todos os dados públicos do restaurante, categorias, produtos ativos,
 * grupos de adicionais e horários para o cliente final.
 * Identifica o restaurante por slug ou id e valida se está ativo.
 */
export async function fetchPublicMenuBySlug(
  slug?: string,
  restauranteIdHint?: string
): Promise<PublicMenuFetchResult> {
  if (!supabase) {
    return {
      success: false,
      errorType: 'error',
      errorMessage: 'Conexão com o banco de dados indisponível.',
    };
  }

  try {
    let restQuery = supabase.from('restaurantes').select('*');

    const cleanSlug = slug ? slug.trim().toLowerCase() : '';
    if (cleanSlug) {
      restQuery = restQuery.eq('slug', cleanSlug);
    } else if (restauranteIdHint && restauranteIdHint.trim()) {
      restQuery = restQuery.eq('id', restauranteIdHint.trim());
    } else {
      // Caso padrão: busca o primeiro restaurante cadastrado
      restQuery = restQuery.order('created_at', { ascending: true }).limit(1);
    }

    const { data: restaurante, error: restError } = await restQuery.maybeSingle();

    if (restError) {
      console.error('[PUBLIC CARDAPIO] erro ao buscar restaurante:', restError);
      return {
        success: false,
        errorType: 'error',
        errorMessage: 'Erro ao consultar restaurante no banco de dados.',
      };
    }

    if (!restaurante) {
      console.warn('[PUBLIC CARDAPIO] Restaurante não encontrado para:', cleanSlug || restauranteIdHint);
      return {
        success: false,
        errorType: 'not_found',
        errorMessage: 'Restaurante não encontrado.',
      };
    }

    if (restaurante.status !== 'ativo') {
      console.warn('[PUBLIC CARDAPIO] Restaurante inativo:', restaurante.nome, restaurante.status);
      return {
        success: false,
        errorType: 'inactive',
        errorMessage: 'Este restaurante está temporariamente indisponível',
      };
    }

    const restauranteId = restaurante.id;

    // Busca paralela de Categorias, Produtos, Grupos de Adicionais, Horários, Faixas de Entrega e Configurações
    // Alinhada com a busca do Cardápio administrativo para não bloquear categorias por status nulo
    const [catRes, prodRes, gruposRes, horariosRes, faixasRes, configRes] = await Promise.all([
      supabase
        .from('categorias')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('ordem', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('produtos')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('ordem', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('grupos_adicionais')
        .select(`
          *,
          adicionais (
            *
          )
        `)
        .eq('restaurante_id', restauranteId)
        .order('created_at', { ascending: true }),
      supabase
        .from('horarios_funcionamento')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('dia_semana', { ascending: true })
        .order('abertura', { ascending: true }),
      supabase
        .from('faixas_entrega')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('distancia_maxima_km', { ascending: true }),
      fetch(`/api/public/modalidades?restauranteId=${encodeURIComponent(restauranteId)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      }).then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.success !== true || !payload?.modalidades) {
          throw new Error(payload?.error || 'Não foi possível carregar as modalidades públicas.');
        }
        return payload.modalidades;
      }).catch((configError: any) => {
        console.warn('[PUBLIC CARDAPIO] Falha ao consultar modalidades públicas:', configError);
        return null;
      }),
    ]);

    if (catRes.error) console.error('[PUBLIC CARDAPIO] erro categorias:', catRes.error);
    if (prodRes.error) console.error('[PUBLIC CARDAPIO] erro produtos:', prodRes.error);
    if (gruposRes.error) console.error('[PUBLIC CARDAPIO] erro grupos adicionais:', gruposRes.error);

    const configData = configRes || null;
    const restauranteCompleto: Restaurante = {
      ...restaurante,
      // A API pública lê apenas esses três indicadores no servidor, pois
      // configuracoes_empresas não permite SELECT para usuários anônimos via RLS.
      // A configuração da tabela dedicada tem prioridade sobre campos legados do restaurante.
      aceita_delivery:
        typeof configData?.aceita_delivery === 'boolean'
          ? configData.aceita_delivery
          : typeof restaurante.aceita_delivery === 'boolean'
          ? restaurante.aceita_delivery
          : true,
      aceita_retirada:
        typeof configData?.aceita_retirada === 'boolean'
          ? configData.aceita_retirada
          : typeof restaurante.aceita_retirada === 'boolean'
          ? restaurante.aceita_retirada
          : false,
      aceita_mesa:
        typeof configData?.aceita_mesa === 'boolean'
          ? configData.aceita_mesa
          : typeof restaurante.aceita_mesa === 'boolean'
          ? restaurante.aceita_mesa
          : false,
      fidelidade_ativa: Boolean(restaurante.fidelidade_ativa),
      pontos_por_real: restaurante.pontos_por_real != null ? Number(restaurante.pontos_por_real) : 1,
      pontos_boas_vindas: restaurante.pontos_boas_vindas != null ? Number(restaurante.pontos_boas_vindas) : 0,
      regras_fidelidade: restaurante.regras_fidelidade || undefined,
    };

    const faixasEntrega: FaixaEntrega[] = (faixasRes?.data || []).map((f: any) => ({
      id: f.id,
      restaurante_id: f.restaurante_id,
      distancia_maxima_km: Number(f.distancia_maxima_km || 0),
      taxa_entrega: Number(f.taxa_entrega || 0),
      tempo_minimo: Number(f.tempo_minimo || 20),
      tempo_maximo: Number(f.tempo_maximo || 40),
      created_at: f.created_at,
      updated_at: f.updated_at,
    }));

    const categorias: Categoria[] = (catRes.data || [])
      .filter((c: any) => c.status !== 'inativo')
      .map((c: any) => ({
        id: c.id,
        empresa_id: c.empresa_id,
        restaurante_id: c.restaurante_id,
        nome: c.nome,
        descricao: c.descricao,
        imagem_url: c.imagem_url,
        ordem: c.ordem || 0,
        status: c.status || 'ativo',
        created_at: c.created_at,
        updated_at: c.updated_at,
      }));

    const produtos: Produto[] = (prodRes.data || [])
      .filter((p: any) => {
        // Mesma verificação de disponibilidade adotada pelo admin
        if (p.disponivel !== undefined) return Boolean(p.disponivel);
        if (p.ativo !== undefined) return Boolean(p.ativo);
        if (p.status !== undefined) return p.status !== 'inativo';
        return true;
      })
      .map((p: any) => ({
        id: p.id,
        empresa_id: p.empresa_id,
        restaurante_id: p.restaurante_id,
        categoria_id: p.categoria_id,
        nome: p.nome,
        descricao: p.descricao,
        preco: Number(p.preco || 0),
        preco_promocional: p.preco_promocional ? Number(p.preco_promocional) : null,
        imagem_url: p.imagem_url,
        status: 'ativo' as const,
        disponivel: true,
        ativo: true,
        ordem: p.ordem || 0,
        adicionais_ids: Array.isArray(p.adicionais_ids) ? p.adicionais_ids : [],
        created_at: p.created_at,
        updated_at: p.updated_at,
      }));

    const gruposAdicionais: GrupoAdicional[] = (gruposRes.data || [])
      .filter((g: any) => g.status !== 'inativo')
      .map((g: any) => ({
        id: g.id,
        empresa_id: g.empresa_id,
        restaurante_id: g.restaurante_id,
        nome: g.nome,
        descricao: g.descricao,
        obrigatorio: Boolean(g.obrigatorio),
        minimo: Number(g.minimo || 0),
        maximo: Number(g.maximo || 1),
        status: g.status || 'ativo',
        created_at: g.created_at,
        updated_at: g.updated_at,
        adicionais: (g.adicionais || [])
          .filter((a: any) => {
            if (a.disponivel !== undefined) return Boolean(a.disponivel);
            if (a.ativo !== undefined) return Boolean(a.ativo);
            if (a.status !== undefined) return a.status !== 'inativo';
            return true;
          })
          .sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0))
          .map((a: any) => ({
            id: a.id,
            restaurante_id: a.restaurante_id,
            grupo_id: a.grupo_id,
            nome: a.nome,
            descricao: a.descricao,
            preco: Number(a.preco || 0),
            ordem: a.ordem || 0,
            ativo: true,
            disponivel: true,
            status: 'ativo' as const,
            created_at: a.created_at,
          })),
      }));

    const horarios: HorarioFuncionamento[] =
      horariosRes.data && horariosRes.data.length > 0
        ? horariosRes.data.map((h: any) => ({
            id: h.id,
            empresa_id: h.empresa_id,
            restaurante_id: h.restaurante_id,
            dia_semana: h.dia_semana,
            abertura: h.abertura ? h.abertura.substring(0, 5) : '18:00',
            fechamento: h.fechamento ? h.fechamento.substring(0, 5) : '23:30',
            fechado: Boolean(h.fechado),
          }))
        : [0, 1, 2, 3, 4, 5, 6].map((dia) => ({
            empresa_id: restaurante.empresa_id,
            restaurante_id: restauranteId,
            dia_semana: dia,
            abertura: '18:00',
            fechamento: '23:30',
            fechado: dia === 1,
          }));

    return {
      success: true,
      data: {
        restaurante: restauranteCompleto,
        categorias,
        produtos,
        gruposAdicionais,
        horarios,
        faixasEntrega,
      },
    };
  } catch (err: any) {
    console.error('[PUBLIC CARDAPIO] Exceção ao carregar cardápio:', err);
    return {
      success: false,
      errorType: 'error',
      errorMessage: err?.message || 'Erro inesperado ao carregar dados do cardápio.',
    };
  }
}

/**
 * Busca dados frescos e coordenadas de origem (latitude e longitude) diretamente da tabela 'restaurantes'.
 */
export interface RestaurantOriginData {
  id: string;
  nome: string;
  latitude: number | null;
  longitude: number | null;
  usar_taxa_distancia: boolean;
  taxa_entrega_padrao: number;
  tempo_estimado_min_minutos: number;
  tempo_estimado_max_minutos: number;
  endereco?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  cep?: string;
}

export async function fetchRestaurantOriginData(restauranteId: string): Promise<RestaurantOriginData | null> {
  if (!supabase || !restauranteId) return null;
  try {
    const { data, error } = await supabase
      .from('restaurantes')
      .select('id, nome, latitude, longitude, usar_taxa_distancia, taxa_entrega_padrao, tempo_estimado_min_minutos, tempo_estimado_max_minutos, endereco, numero, bairro, cidade, estado, cep')
      .eq('id', restauranteId)
      .maybeSingle();

    if (error || !data) {
      console.warn('[RESTAURANTE ORIGEM] Falha ao consultar coordenadas na tabela restaurantes:', error);
      return null;
    }

    const rawLat = data.latitude !== null && data.latitude !== undefined && data.latitude !== '' ? Number(data.latitude) : null;
    const rawLng = data.longitude !== null && data.longitude !== undefined && data.longitude !== '' ? Number(data.longitude) : null;

    return {
      id: data.id,
      nome: data.nome,
      latitude: rawLat !== null && !isNaN(rawLat) ? rawLat : null,
      longitude: rawLng !== null && !isNaN(rawLng) ? rawLng : null,
      usar_taxa_distancia: Boolean(data.usar_taxa_distancia),
      taxa_entrega_padrao: Number(data.taxa_entrega_padrao || 0),
      tempo_estimado_min_minutos: Number(data.tempo_estimado_min_minutos || 30),
      tempo_estimado_max_minutos: Number(data.tempo_estimado_max_minutos || 50),
      endereco: data.endereco,
      numero: data.numero,
      bairro: data.bairro,
      cidade: data.cidade,
      estado: data.estado,
      cep: data.cep,
    };
  } catch (err) {
    console.error('[RESTAURANTE ORIGEM] Exceção ao consultar tabela restaurantes:', err);
    return null;
  }
}

/**
 * Garante que os pontos de fidelidade de um pedido público sejam calculados e creditados com segurança,
 * de forma estritamente idempotente (não duplica caso a RPC do banco já tenha gravado o registro).
 */
export async function ensureOrderFidelityPoints(params: {
  restauranteId: string;
  pedidoId: string;
  clienteId?: string | null;
  clienteTelefone?: string | null;
  clienteNome?: string | null;
  subtotal: number;
  codigoPedido?: string;
}): Promise<number> {
  if (!supabase || !params.restauranteId || !params.pedidoId || params.subtotal <= 0) {
    return 0;
  }

  try {
    // 1. Checar se fidelidade está ativa no restaurante
    const { data: restFid, error: restErr } = await supabase
      .from('restaurantes')
      .select('fidelidade_ativa, pontos_por_real, pontos_boas_vindas')
      .eq('id', params.restauranteId)
      .maybeSingle();

    if (restErr || !restFid || !restFid.fidelidade_ativa) {
      return 0;
    }

    // 2. Verificar se este pedido já pontuou em pontos_historico (idempotência)
    const { data: existingHist } = await supabase
      .from('pontos_historico')
      .select('id, pontos')
      .eq('pedido_id', params.pedidoId)
      .maybeSingle();

    if (existingHist && existingHist.id) {
      return Number(existingHist.pontos || 0);
    }

    // 3. Resolver clienteId
    let resolvedClienteId = params.clienteId;
    const cleanPhone = (params.clienteTelefone || '').replace(/\D/g, '');

    if (!resolvedClienteId && cleanPhone) {
      const { data: cliRow } = await supabase
        .from('clientes')
        .select('id')
        .eq('restaurante_id', params.restauranteId)
        .or(`telefone.eq.${cleanPhone},telefone.eq.${params.clienteTelefone}`)
        .limit(1)
        .maybeSingle();

      if (cliRow?.id) {
        resolvedClienteId = cliRow.id;
      }
    }

    if (!resolvedClienteId) {
      return 0;
    }

    const pPorReal = Number(restFid.pontos_por_real != null ? restFid.pontos_por_real : 1);
    const ptsGanhos = Math.floor(params.subtotal * pPorReal);

    if (ptsGanhos <= 0) {
      return 0;
    }

    const codStr = params.codigoPedido ? ` #${params.codigoPedido}` : '';

    // 4. Inserir em pontos_historico
    const { error: histErr } = await supabase.from('pontos_historico').insert({
      restaurante_id: params.restauranteId,
      cliente_id: resolvedClienteId,
      pedido_id: params.pedidoId,
      pontos: ptsGanhos,
      tipo: 'ganho_pedido',
      descricao: `Pontos ganhos com o pedido${codStr}`,
    });

    if (histErr) {
      console.warn('Aviso ao inserir pontos_historico:', histErr);
    }

    // 5. Atualizar saldo em clientes
    const { data: curCli } = await supabase
      .from('clientes')
      .select('pontos_saldo')
      .eq('id', resolvedClienteId)
      .maybeSingle();

    const curBalance = Number(curCli?.pontos_saldo || 0);
    const newBalance = curBalance + ptsGanhos;

    await supabase
      .from('clientes')
      .update({
        pontos_saldo: newBalance,
        updated_at: new Date().toISOString(),
      })
      .eq('id', resolvedClienteId);

    return ptsGanhos;
  } catch (err) {
    console.warn('Aviso ao garantir pontos de fidelidade do pedido:', err);
    return 0;
  }
}

/**
 * Reconcilia e credita retroativamente pontos de pedidos anteriores de um cliente que não haviam sido pontuados
 * devido a funções legadas no banco, restaurando o saldo correto e exibindo-o na tela.
 */
export async function syncAndReconcileCustomerFidelidade(
  restauranteId: string,
  clienteId: string
): Promise<{ addedPoints: number; currentBalance: number }> {
  if (!supabase || !restauranteId || !clienteId) {
    return { addedPoints: 0, currentBalance: 0 };
  }

  try {
    const { data: restFid } = await supabase
      .from('restaurantes')
      .select('fidelidade_ativa, pontos_por_real, pontos_boas_vindas')
      .eq('id', restauranteId)
      .maybeSingle();

    if (!restFid || !restFid.fidelidade_ativa) {
      const { data: curCli } = await supabase
        .from('clientes')
        .select('pontos_saldo')
        .eq('id', clienteId)
        .maybeSingle();
      return { addedPoints: 0, currentBalance: Number(curCli?.pontos_saldo || 0) };
    }

    const pPorReal = Number(restFid.pontos_por_real != null ? restFid.pontos_por_real : 1);
    const pontosBoasVindas = Number(restFid.pontos_boas_vindas || 0);

    // Buscar cliente para verificar telefone e resolver possíveis cadastros duplicados com o mesmo número
    const { data: curCliRow } = await supabase
      .from('clientes')
      .select('id, telefone, pontos_saldo')
      .eq('id', clienteId)
      .maybeSingle();

    const cleanCliPhone = curCliRow?.telefone ? String(curCliRow.telefone).replace(/\D/g, '') : null;
    let allMatchingClientIds: string[] = [clienteId];

    if (cleanCliPhone && cleanCliPhone.length >= 10) {
      const { data: dupClients } = await supabase
        .from('clientes')
        .select('id')
        .eq('restaurante_id', restauranteId)
        .or(`telefone.eq.${cleanCliPhone},telefone.eq.${curCliRow?.telefone}`);

      if (dupClients && dupClients.length > 0) {
        allMatchingClientIds = Array.from(new Set([clienteId, ...dupClients.map((c: any) => c.id)]));
      }
    }

    // Buscar histórico existente de pontos do cliente em todos os IDs vinculados
    let existingHist: any[] = [];
    try {
      const { data: histData } = await supabase
        .from('pontos_historico')
        .select('pedido_id, tipo, pontos')
        .eq('restaurante_id', restauranteId)
        .in('cliente_id', allMatchingClientIds);
      existingHist = histData || [];
    } catch (histErr) {
      console.warn('Aviso ao consultar histórico existente:', histErr);
    }

    const histTotal = existingHist.reduce((acc: number, h: any) => acc + Number(h.pontos || 0), 0);
    const curCliBalance = Number(curCliRow?.pontos_saldo || 0);
    const baseBalance = Math.max(curCliBalance, histTotal);

    // Se o extrato registrar mais pontos do que a coluna pontos_saldo, sincronizar a coluna
    if (histTotal > curCliBalance) {
      try {
        await supabase
          .from('clientes')
          .update({ pontos_saldo: histTotal, updated_at: new Date().toISOString() })
          .eq('id', clienteId);
      } catch {}
    }

    const creditedOrderIds = new Set(
      existingHist
        .map((h) => h.pedido_id)
        .filter((id): id is string => Boolean(id))
    );

    const hasWelcomeBonus = existingHist.some((h) => h.tipo === 'bonus_boas_vindas');

    // Buscar pedidos realizados pelo cliente neste restaurante via fetchCustomerOrders (que usa RPC SECURITY DEFINER e não é bloqueada pelo RLS)
    let ordersList: { id: string; codigo_pedido?: string; valor_subtotal?: number }[] = [];
    try {
      const fetched = await fetchCustomerOrders({
        restauranteId,
        clienteId,
        telefone: cleanCliPhone || undefined,
      });
      if (fetched && fetched.length > 0) {
        ordersList = fetched
          .filter((o) => o.status !== 'cancelado')
          .map((o) => ({
            id: o.id,
            codigo_pedido: o.orderNumber,
            valor_subtotal: o.subtotal,
          }));
      }
    } catch (orderErr) {
      console.warn('Aviso ao consultar pedidos na reconciliação:', orderErr);
    }

    // Fallback: se fetchCustomerOrders não retornar pedidos, tentar consulta direta à tabela
    if (ordersList.length === 0) {
      try {
        const { data: directOrders } = await supabase
          .from('pedidos')
          .select('id, codigo_pedido, valor_subtotal, status')
          .eq('restaurante_id', restauranteId)
          .in('cliente_id', allMatchingClientIds)
          .neq('status', 'cancelado');
        if (directOrders && directOrders.length > 0) {
          ordersList = directOrders.map((o: any) => ({
            id: o.id,
            codigo_pedido: o.codigo_pedido,
            valor_subtotal: Number(o.valor_subtotal || 0),
          }));
        }
      } catch {}
    }

    let totalPointsToAdd = 0;
    const itemsToInsert: any[] = [];

    // Checar bônus de boas-vindas se configurado e nunca concedido
    if (pontosBoasVindas > 0 && !hasWelcomeBonus && ordersList && ordersList.length > 0) {
      totalPointsToAdd += pontosBoasVindas;
      itemsToInsert.push({
        restaurante_id: restauranteId,
        cliente_id: clienteId,
        pedido_id: null,
        pontos: pontosBoasVindas,
        tipo: 'bonus_boas_vindas',
        descricao: 'Bônus de boas-vindas pelo cadastro no programa',
      });
    }

    // Processar pedidos que ainda não pontuaram
    if (ordersList && ordersList.length > 0) {
      for (const order of ordersList) {
        if (!creditedOrderIds.has(order.id)) {
          const subtotal = Number(order.valor_subtotal || 0);
          const pts = Math.floor(subtotal * pPorReal);
          if (pts > 0) {
            totalPointsToAdd += pts;
            itemsToInsert.push({
              restaurante_id: restauranteId,
              cliente_id: clienteId,
              pedido_id: order.id,
              pontos: pts,
              tipo: 'ganho_pedido',
              descricao: `Pontos ganhos com o pedido ${order.codigo_pedido ? `#${order.codigo_pedido}` : ''}`.trim(),
            });
          }
        }
      }
    }

    if (itemsToInsert.length > 0) {
      try {
        await supabase.from('pontos_historico').insert(itemsToInsert);
      } catch (insErr) {
        console.warn('Aviso ao inserir pontos na reconciliação:', insErr);
      }

      const newBalance = baseBalance + totalPointsToAdd;

      try {
        await supabase
          .from('clientes')
          .update({
            pontos_saldo: newBalance,
            updated_at: new Date().toISOString(),
          })
          .eq('id', clienteId);
      } catch {}

      return { addedPoints: totalPointsToAdd, currentBalance: newBalance };
    }

    return { addedPoints: 0, currentBalance: baseBalance };
  } catch (err) {
    console.warn('Aviso ao conciliar pontos de fidelidade do cliente:', err);
    // Preservar saldo existente em caso de erro de rede ou permissão temporária
    return { addedPoints: 0, currentBalance: -1 };
  }
}

/**
 * Cria o pedido público do cliente final com cálculo seguro de subtotal, desconto e taxa de entrega,
 * garantindo que o cliente pertença estritamente ao restaurante do pedido.
 * Utiliza prioritariamente a RPC SECURITY DEFINER 'criar_pedido_publico' para permitir checkout 100% anônimo.
 */
export interface MercadoPagoPublicCheckoutStatus {
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired' | 'failed' | string;
  order_id?: string | null;
  order_code?: string | null;
  amount?: number;
  expires_at?: string;
}

export async function isMercadoPagoConnectedPublic(restauranteId: string): Promise<boolean> {
  if (!supabase || !restauranteId) return false;
  const { data, error } = await supabase.functions.invoke('mercadopago-public-status', {
    body: { restaurante_id: restauranteId },
  });
  if (error) {
    console.warn('[Mercado Pago] Não foi possível consultar status público da conexão:', error);
    return false;
  }
  return Boolean(data?.connected && data?.status === 'connected');
}

export async function createMercadoPagoCheckout(params: {
  restaurante_id: string;
  cliente_id?: string;
  cliente_nome: string;
  cliente_telefone: string;
  cliente_email: string;
  tipo_entrega: 'delivery' | 'retirada' | 'mesa';
  mesa_numero?: string;
  distancia_km?: number;
  endereco_entrega?: string;
  endereco_detalhes?: {
    logradouro: string;
    numero: string;
    complemento?: string;
    bairro: string;
    cidade: string;
    estado: string;
    cep?: string;
    referencia?: string;
  };
  observacao?: string;
  cupom_codigo?: string;
  recompensa_id?: string;
  itens: {
    produto_id: string;
    nome_produto?: string;
    quantidade: number;
    observacao?: string;
    adicionais?: { adicional_id: string }[];
  }[];
}): Promise<{ init_point: string; session_id: string; amount: number }> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase.functions.invoke('mercadopago-checkout-create', {
    body: params,
  });

  if (error) {
    let serverMessage = '';
    try {
      const response = (error as any).context;
      if (response && typeof response.json === 'function') {
        const body = await response.json();
        serverMessage = body?.message || body?.error || '';
      }
    } catch {}
    throw new Error(serverMessage || error.message || 'Não foi possível iniciar o pagamento online.');
  }

  if (!data?.success || typeof data?.init_point !== 'string' || !data?.session_id) {
    throw new Error(data?.message || data?.error || 'O Mercado Pago não retornou o link de pagamento.');
  }

  return {
    init_point: data.init_point,
    session_id: String(data.session_id),
    amount: Number(data.amount || 0),
  };
}

export async function fetchMercadoPagoCheckoutStatus(
  restauranteId: string,
  sessionId: string
): Promise<MercadoPagoPublicCheckoutStatus> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase.functions.invoke('mercadopago-checkout-status', {
    body: { restaurante_id: restauranteId, session_id: sessionId },
  });

  if (error) throw new Error(error.message || 'Não foi possível consultar o pagamento.');
  if (!data || typeof data.status !== 'string') {
    throw new Error('Resposta inválida ao consultar o pagamento.');
  }
  return data as MercadoPagoPublicCheckoutStatus;
}

export interface MercadoPagoPixCheckout {
  session_id: string;
  payment_id: string;
  qr_code: string;
  qr_code_base64: string;
  ticket_url?: string | null;
  amount: number;
  expires_at?: string;
  status?: string;
}

export async function createMercadoPagoPix(params: {
  restaurante_id: string;
  cliente_id?: string;
  cliente_nome: string;
  cliente_telefone: string;
  tipo_entrega: 'delivery' | 'retirada' | 'mesa';
  mesa_numero?: string;
  distancia_km?: number;
  endereco_entrega?: string;
  endereco_detalhes?: {
    logradouro: string;
    numero: string;
    complemento?: string;
    bairro: string;
    cidade: string;
    estado: string;
    cep?: string;
    referencia?: string;
  };
  observacao?: string;
  cupom_codigo?: string;
  recompensa_id?: string;
  itens: {
    produto_id: string;
    nome_produto?: string;
    quantidade: number;
    observacao?: string;
    adicionais?: { adicional_id: string }[];
  }[];
}): Promise<MercadoPagoPixCheckout> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase.functions.invoke('mercadopago-pix-create', {
    body: params,
  });

  if (error) {
    let serverMessage = '';
    try {
      const response = (error as any).context;
      if (response && typeof response.json === 'function') {
        const body = await response.json();
        serverMessage = body?.message || body?.error || '';
      }
    } catch {}
    throw new Error(serverMessage || error.message || 'Não foi possível gerar o Pix.');
  }

  if (
    !data?.success ||
    typeof data?.session_id !== 'string' ||
    typeof data?.payment_id !== 'string' ||
    typeof data?.qr_code !== 'string' ||
    typeof data?.qr_code_base64 !== 'string'
  ) {
    throw new Error(data?.message || data?.error || 'O Mercado Pago não retornou o QR Code Pix.');
  }

  return {
    session_id: data.session_id,
    payment_id: data.payment_id,
    qr_code: data.qr_code,
    qr_code_base64: data.qr_code_base64,
    ticket_url: typeof data.ticket_url === 'string' ? data.ticket_url : null,
    amount: Number(data.amount || 0),
    expires_at: typeof data.expires_at === 'string' ? data.expires_at : undefined,
    status: typeof data.status === 'string' ? data.status : 'pending',
  };
}

export async function fetchMercadoPagoPixStatus(
  restauranteId: string,
  sessionId: string
): Promise<MercadoPagoPublicCheckoutStatus & {
  qr_code?: string | null;
  qr_code_base64?: string | null;
}> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase.functions.invoke('mercadopago-pix-status', {
    body: { restaurante_id: restauranteId, session_id: sessionId },
  });

  if (error) throw new Error(error.message || 'Não foi possível consultar o Pix.');
  if (!data || typeof data.status !== 'string') {
    throw new Error('Resposta inválida ao consultar o Pix.');
  }
  return data as MercadoPagoPublicCheckoutStatus & {
    qr_code?: string | null;
    qr_code_base64?: string | null;
  };
}

export async function createPublicOrder(params: CreatePublicOrderParams): Promise<Order> {
  if (!supabase) throw new Error('Supabase não configurado');

  const cleanPhone = params.customerPhone.replace(/\D/g, '');
  const cleanName = params.customerName.trim();

  const couponDiscount = params.appliedCoupon ? Number(params.appliedCoupon.valorDesconto) || 0 : 0;
  const rewardDiscount = params.appliedReward ? Number(params.appliedReward.valorDesconto) || 0 : (Number(params.discountAmount) || 0);
  const totalDiscount = couponDiscount + rewardDiscount;

  let observacaoFinal = params.generalNotes?.trim() || '';
  if (params.appliedReward) {
    const rewardNote = `[Recompensa de Fidelidade: ${params.appliedReward.titulo} (-R$ ${rewardDiscount.toFixed(2)})]`;
    observacaoFinal = observacaoFinal ? `${rewardNote} ${observacaoFinal}` : rewardNote;
  }
  if (params.deliveryType === 'mesa' && params.tableNumber) {
    const mesaNote = `[Mesa ${params.tableNumber}]`;
    observacaoFinal = observacaoFinal ? `${mesaNote} ${observacaoFinal}` : mesaNote;
  }

  // 1. Tentar criação via RPC SECURITY DEFINER (Fluxo 100% autônomo, anônimo e atômico)
  const rpcPayload = {
    restaurante_id: params.restauranteId,
    cliente_id: params.clienteId || null,
    cliente_nome: cleanName || params.customerName || 'Cliente',
    cliente_telefone: cleanPhone || params.customerPhone,
    tipo_entrega: params.deliveryType,
    forma_pagamento: params.paymentMethod,
    distancia_km: typeof params.distanciaKm === 'number' ? params.distanciaKm : null,
    endereco_entrega:
      params.deliveryType === 'mesa' && params.tableNumber
        ? `Mesa ${params.tableNumber}`
        : params.deliveryAddress || null,
    endereco_detalhes:
      params.deliveryType === 'delivery' && params.customerAddressDetails
        ? {
            logradouro: params.customerAddressDetails.logradouro.trim(),
            numero: params.customerAddressDetails.numero.trim(),
            complemento: params.customerAddressDetails.complemento?.trim() || null,
            bairro: params.customerAddressDetails.bairro.trim(),
            cidade: params.customerAddressDetails.cidade.trim(),
            estado: (params.customerAddressDetails.estado?.trim() || 'MG').toUpperCase().substring(0, 2),
            cep: params.customerAddressDetails.cep?.trim() || null,
            referencia: params.customerAddressDetails.referencia?.trim() || null,
          }
        : null,
    mesa_numero: params.deliveryType === 'mesa' ? (params.tableNumber || null) : null,
    troco_para: params.changeFor ? Number(params.changeFor) : null,
    observacao: observacaoFinal || null,
    cupom_codigo: params.appliedCoupon ? params.appliedCoupon.codigo : null,
    desconto: totalDiscount,
    valor_desconto: totalDiscount,
    recompensa_id: params.appliedReward ? params.appliedReward.id : null,
    recompensa_titulo: params.appliedReward ? params.appliedReward.titulo : null,
    recompensa_tipo: params.appliedReward ? params.appliedReward.tipo : null,
    itens: params.items.map((item) => ({
      produto_id: item.produtoId || null,
      nome_produto: item.nomeProduto,
      quantidade: item.quantidade,
      preco_unitario: item.precoUnitario,
      observacao: item.observacao || null,
      adicionais: (item.adicionais || []).map((ad) => ({
        adicional_id: ad.adicionalId || null,
        nome_adicional: ad.nomeAdicional,
        preco: Number(ad.preco || 0),
      })),
    })),
  };

  try {
    const { data: rpcResult, error: rpcErr } = await supabase.rpc('criar_pedido_publico', {
      p_dados: rpcPayload,
    });

    if (!rpcErr && rpcResult && rpcResult.id) {
      // Se a RPC no banco for versão legada e não tiver subtraído o desconto da recompensa, atualizar o registro
      if (totalDiscount > 0 && Number(rpcResult.desconto || 0) < totalDiscount) {
        const finalDisc = Math.min(Number(rpcResult.valor_subtotal || 0), totalDiscount);
        const finalTot = Math.max(0, Number(rpcResult.valor_subtotal || 0) - finalDisc + Number(rpcResult.taxa_entrega || 0));
        try {
          await supabase.rpc('aplicar_desconto_recompensa_pedido', {
            p_pedido_id: rpcResult.id,
            p_desconto: finalDisc,
            p_recompensa_titulo: params.appliedReward?.titulo || null,
          });
        } catch {}
        try {
          await supabase
            .from('pedidos')
            .update({
              desconto: finalDisc,
              valor_desconto: finalDisc,
              valor_total: finalTot,
            })
            .eq('id', rpcResult.id);
        } catch {}
        rpcResult.desconto = finalDisc;
        rpcResult.valor_desconto = finalDisc;
        rpcResult.valor_total = finalTot;
      }

      const createdOrder = mapDbOrderToAppOrder({
        ...rpcResult,
        desconto: Math.max(Number(rpcResult.desconto || 0), totalDiscount),
        valor_desconto: Math.max(Number(rpcResult.valor_desconto || 0), totalDiscount),
        valor_total: Math.max(0, Number(rpcResult.valor_subtotal || 0) - Math.max(Number(rpcResult.desconto || 0), totalDiscount) + Number(rpcResult.taxa_entrega || 0)),
        pedido_itens: (rpcPayload.itens || []).map((i: any) => ({
          id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          nome_produto: i.nome_produto,
          quantidade: i.quantidade,
          preco_unitario: i.preco_unitario,
          observacao: i.observacao,
          pedido_item_adicionais: (i.adicionais || []).map((a: any) => ({
            id: a.adicional_id || `ad-${Date.now()}`,
            nome_adicional: a.nome_adicional,
            preco: a.preco || 0,
          })),
        })),
      });

      // Garantir crédito imediato de pontos de fidelidade (garantia dupla mesmo se a RPC do banco for legada)
      try {
        await ensureOrderFidelityPoints({
          restauranteId: params.restauranteId,
          pedidoId: createdOrder.id,
          clienteId: rpcResult.cliente_id || params.clienteId || null,
          clienteTelefone: cleanPhone || params.customerPhone,
          clienteNome: cleanName || params.customerName,
          subtotal: createdOrder.subtotal,
          codigoPedido: createdOrder.orderNumber,
        });
      } catch (fidErr) {
        console.warn('Aviso ao garantir pontos após RPC de pedido:', fidErr);
      }

      return createdOrder;
    }

    if (rpcErr) {
      console.warn('[RPC criar_pedido_publico] Aviso retornado pela RPC:', rpcErr);
      if (rpcErr.message && !rpcErr.message.includes('function') && !rpcErr.message.includes('does not exist')) {
        throw new Error(rpcErr.message);
      }
    }
  } catch (rpcCallErr: any) {
    if (rpcCallErr.message && !rpcCallErr.message.includes('function') && !rpcCallErr.message.includes('does not exist')) {
      throw rpcCallErr;
    }
    console.warn('Fallback resiliente para checkout público:', rpcCallErr);
  }

  // 2. Fallback resiliente caso a RPC ainda não esteja instalada no banco
  const isValidUuid = typeof params.clienteId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.clienteId);
  let clienteId: string | null = isValidUuid ? params.clienteId! : null;
  if (!clienteId && cleanPhone) {
    // 1. Tentar localizar cliente existente pelo telefone no restaurante
    try {
      const { data: existingCli } = await supabase
        .from('clientes')
        .select('id, nome')
        .eq('restaurante_id', params.restauranteId)
        .or(`telefone.eq.${cleanPhone},telefone.eq.${params.customerPhone}`)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (existingCli?.id) {
        clienteId = existingCli.id;
        if (cleanName && cleanName !== 'Cliente' && cleanName !== existingCli.nome) {
          await supabase
            .from('clientes')
            .update({ nome: cleanName, updated_at: new Date().toISOString() })
            .eq('id', clienteId);
        }
      }
    } catch (cliLookupErr) {
      console.warn('Aviso ao buscar cliente existente no fallback:', cliLookupErr);
    }

    // 2. Apenas se realmente não existir, cria um novo cliente
    if (!clienteId) {
      let clienteEmpresaId = params.empresaId;
      if (!clienteEmpresaId) {
        try {
          const { data: restRow } = await supabase
            .from('restaurantes')
            .select('empresa_id')
            .eq('id', params.restauranteId)
            .maybeSingle();
          if (restRow?.empresa_id) {
            clienteEmpresaId = restRow.empresa_id;
          }
        } catch {}
      }

      const newGeneratedClientId = crypto.randomUUID();
      const clientePayload = {
        id: newGeneratedClientId,
        empresa_id: clienteEmpresaId,
        restaurante_id: params.restauranteId,
        nome: cleanName || 'Cliente',
        telefone: cleanPhone,
      };

      try {
        const { error: insertCliErr } = await supabase
          .from('clientes')
          .insert(clientePayload);

        if (!insertCliErr) {
          clienteId = newGeneratedClientId;
        }
      } catch (insertErr) {
        console.warn('Aviso ao criar cliente no fallback:', insertErr);
      }
    }
  }

  if (clienteId && params.customerAddressDetails && params.deliveryType === 'delivery') {
    try {
      await supabase.from('enderecos_clientes').insert({
        cliente_id: clienteId,
        logradouro: params.customerAddressDetails.logradouro.trim(),
        numero: params.customerAddressDetails.numero.trim(),
        complemento: params.customerAddressDetails.complemento?.trim() || null,
        bairro: params.customerAddressDetails.bairro.trim(),
        cidade: params.customerAddressDetails.cidade.trim(),
        estado: (params.customerAddressDetails.estado?.trim() || 'MG').toUpperCase().substring(0, 2),
        cep: params.customerAddressDetails.cep?.trim() || null,
        referencia: params.customerAddressDetails.referencia?.trim() || null,
      });
    } catch (addrErr) {
      console.warn('Aviso ao salvar em enderecos_clientes:', addrErr);
    }
  }

  let taxaEntrega = 0;
  if (params.deliveryType === 'delivery') {
    try {
      const { data: restRow } = await supabase
        .from('restaurantes')
        .select('taxa_entrega_padrao, usar_taxa_distancia')
        .eq('id', params.restauranteId)
        .maybeSingle();

      if (restRow?.usar_taxa_distancia && typeof params.distanciaKm === 'number') {
        const { data: faixas } = await supabase
          .from('faixas_entrega')
          .select('*')
          .eq('restaurante_id', params.restauranteId)
          .order('distancia_maxima_km', { ascending: true });

        if (faixas && faixas.length > 0) {
          const maxDist = Number(faixas[faixas.length - 1].distancia_maxima_km);
          if (params.distanciaKm > maxDist) {
            throw new Error('Este endereço está fora da área de entrega deste restaurante.');
          }
          const matched = faixas.find((f: any) => params.distanciaKm! <= Number(f.distancia_maxima_km));
          taxaEntrega = matched ? Number(matched.taxa_entrega || 0) : Number(faixas[faixas.length - 1].taxa_entrega || 0);
        } else {
          taxaEntrega = restRow?.taxa_entrega_padrao ? Number(restRow.taxa_entrega_padrao) : 0;
        }
      } else {
        taxaEntrega = restRow?.taxa_entrega_padrao ? Number(restRow.taxa_entrega_padrao) : 0;
      }
    } catch (calcErr: any) {
      if (calcErr.message && calcErr.message.includes('fora da área')) {
        throw calcErr;
      }
    }
  }

  const subtotal = params.items.reduce((acc, item) => {
    const itemAdicionaisTotal = (item.adicionais || []).reduce((aSum, a) => aSum + (a.preco || 0), 0);
    const itemTotalUnit = item.precoUnitario || itemAdicionaisTotal;
    return acc + itemTotalUnit * item.quantidade;
  }, 0);

  const discountAmount = totalDiscount;
  const total = Math.max(0, subtotal - discountAmount + taxaEntrega);

  const generatedOrderId = crypto.randomUUID();
  const baseOrderPayload: any = {
    id: generatedOrderId,
    empresa_id: params.empresaId,
    restaurante_id: params.restauranteId,
    cliente_id: clienteId,
    cliente_nome: cleanName || params.customerName || 'Cliente',
    cliente_telefone: cleanPhone || params.customerPhone || '',
    tipo_entrega: params.deliveryType,
    status: 'novo',
    mesa_numero: params.deliveryType === 'mesa' ? (params.tableNumber || null) : null,
    endereco_entrega:
      params.deliveryType === 'mesa' && params.tableNumber
        ? `Mesa ${params.tableNumber}`
        : params.deliveryAddress || null,
    valor_subtotal: subtotal,
    distancia_km: typeof params.distanciaKm === 'number' ? params.distanciaKm : null,
    valor_desconto: discountAmount,
    taxa_entrega: taxaEntrega,
    valor_total: total,
    forma_pagamento: params.paymentMethod,
    troco_para: params.changeFor ? Number(params.changeFor) : null,
    observacao: observacaoFinal || null,
  };

  const { error: pedidoError } = await supabase
    .from('pedidos')
    .insert(baseOrderPayload);

  if (pedidoError) {
    console.error('Erro ao inserir pedido público:', pedidoError);
    throw pedidoError;
  }

  const codigo = `#${1000 + Math.floor(Math.random() * 8999) + 1000}`;

  for (const item of params.items) {
    const itemValorTotal = item.precoUnitario * item.quantidade;
    const generatedItemId = crypto.randomUUID();

    try {
      const { error: itemError } = await supabase
        .from('pedido_itens')
        .insert({
          id: generatedItemId,
          pedido_id: generatedOrderId,
          produto_id: item.produtoId || null,
          nome_produto: item.nomeProduto,
          quantidade: item.quantidade,
          preco_unitario: item.precoUnitario,
          valor_total: itemValorTotal,
          observacao: item.observacao || null,
        });

      if (!itemError && item.adicionais && item.adicionais.length > 0) {
        const adicionaisPayload = item.adicionais.map((ad) => ({
          pedido_item_id: generatedItemId,
          adicional_id: ad.adicionalId || null,
          nome_adicional: ad.nomeAdicional,
          preco: ad.preco,
          quantidade: 1,
        }));

        await supabase
          .from('pedido_item_adicionais')
          .insert(adicionaisPayload);
      }
    } catch (itemErr) {
      console.warn('Aviso ao registrar itens do pedido:', itemErr);
    }
  }

  // Atribuição de pontos de fidelidade no fallback resiliente
  if (clienteId && subtotal > 0) {
    try {
      const { data: restFid } = await supabase
        .from('restaurantes')
        .select('fidelidade_ativa, pontos_por_real, pontos_boas_vindas')
        .eq('id', params.restauranteId)
        .maybeSingle();

      if (restFid?.fidelidade_ativa) {
        const pPorReal = restFid.pontos_por_real != null ? Number(restFid.pontos_por_real) : 1;
        const ptsGanhos = Math.floor(subtotal * pPorReal);
        if (ptsGanhos > 0) {
          await supabase.from('pontos_historico').insert({
            restaurante_id: params.restauranteId,
            cliente_id: clienteId,
            pedido_id: generatedOrderId,
            pontos: ptsGanhos,
            tipo: 'ganho_pedido',
            descricao: `Pontos ganhos com o pedido ${codigo}`,
          });

          const { data: curCli } = await supabase
            .from('clientes')
            .select('pontos_saldo')
            .eq('id', clienteId)
            .maybeSingle();
          const curBalance = Number(curCli?.pontos_saldo || 0);

          await supabase
            .from('clientes')
            .update({
              pontos_saldo: curBalance + ptsGanhos,
              updated_at: new Date().toISOString(),
            })
            .eq('id', clienteId);
        }
      }
    } catch (ptsFallbackErr) {
      console.warn('Aviso ao atribuir pontos no fallback do pedido:', ptsFallbackErr);
    }
  }

  // Registro de uso de cupom no fallback resiliente
  if (clienteId && params.appliedCoupon?.id) {
    try {
      await supabase.from('cupons_usos').insert({
        cupom_id: params.appliedCoupon.id,
        restaurante_id: params.restauranteId,
        cliente_id: clienteId,
        pedido_id: generatedOrderId,
        valor_desconto_aplicado: couponDiscount,
      });
    } catch (cupomUsosErr) {
      console.warn('Aviso ao registrar uso do cupom no fallback:', cupomUsosErr);
    }
  }

  return mapDbOrderToAppOrder({
    ...baseOrderPayload,
    id: generatedOrderId,
    codigo_pedido: codigo,
    valor_subtotal: subtotal,
    valor_desconto: discountAmount,
    taxa_entrega: taxaEntrega,
    valor_total: total,
    clientes: {
      nome: params.customerName,
      telefone: params.customerPhone,
    },
    pedido_itens: params.items.map((i) => ({
      nome_produto: i.nomeProduto,
      quantidade: i.quantidade,
      preco_unitario: i.precoUnitario,
      observacao: i.observacao,
    })),
  });
}

// ============================================================================
// SERVIÇOS DE CLIENTE PÚBLICO COM ISOLAMENTO ESTRITO POR RESTAURANTE
// ============================================================================

export type { PublicCustomerProfile };

/**
 * Converte o registro bruto de endereço para a interface CustomerAddress
 */
export function parseCustomerAddress(addr: any): CustomerAddress | null {
  if (!addr || typeof addr !== 'object') return null;
  const rua = (addr.rua || addr.logradouro || '').trim();
  const bairro = (addr.bairro || '').trim();
  const numero = (addr.numero || '').trim();
  const cidade = (addr.cidade || '').trim();
  const estado = (addr.estado || 'MG').trim().toUpperCase().substring(0, 2);
  const cep = (addr.cep || '').trim();
  const rawComp = (addr.complemento || '').trim();
  const isPostalRange =
    /^(de\s+\d+|até\s+\d+|ate\s+\d+)/i.test(rawComp) ||
    /^(lado\s+(par|ímpar|impar)|\(lado\s+(par|ímpar|impar)\))/i.test(rawComp) ||
    /ao fim$/i.test(rawComp) ||
    /de\s+\d+.*(a|ao fim)\s*/i.test(rawComp);
  const complemento = isPostalRange ? '' : rawComp;
  const referencia = (addr.referencia || '').trim();

  if (!rua && !bairro) return null;

  return {
    cep,
    rua,
    numero,
    bairro,
    cidade,
    estado,
    complemento: complemento || undefined,
    referencia: referencia || undefined,
    latitude: typeof addr.latitude === 'number' ? addr.latitude : undefined,
    longitude: typeof addr.longitude === 'number' ? addr.longitude : undefined,
  };
}

// Mapa de requisições em voo para evitar criação concorrente do mesmo cliente no mesmo restaurante
const inFlightCustomerLookups = new Map<string, Promise<PublicCustomerProfile>>();

/**
 * Consulta estritamente em modo LEITURA se já existe uma conta/cliente vinculada àquele telefone
 * no restaurante especificado.
 * NÃO realiza nenhuma inserção ou alteração na tabela de clientes (Zero Writes).
 */
export async function findCustomerByPhoneOnly(params: {
  restauranteId: string;
  telefone: string;
}): Promise<PublicCustomerProfile | null> {
  const cleanPhone = params.telefone.replace(/\D/g, '');
  if (!cleanPhone || !params.restauranteId || cleanPhone.length < 10) {
    return null;
  }

  // 1. Tentar endpoint do servidor backend (não é barrado por RLS do Supabase e não gera escritas)
  try {
    const res = await fetch(
      `/api/public/cliente-por-telefone?restauranteId=${encodeURIComponent(params.restauranteId)}&telefone=${encodeURIComponent(cleanPhone)}`
    );
    if (res.ok) {
      const json = await res.json();
      if (json && json.success && json.customer) {
        const c = json.customer;
        const parsedAddress = parseCustomerAddress(c.endereco_entrega || c.enderecoEntrega);
        return {
          id: c.id,
          empresaId: c.empresa_id || '',
          restauranteId: c.restaurante_id || params.restauranteId,
          nome: c.nome || 'Cliente',
          telefone: c.telefone || cleanPhone,
          email: c.email || undefined,
          documento: c.documento || undefined,
          pontos: Number(c.pontos_saldo || 0),
          pontos_saldo: Number(c.pontos_saldo || 0),
          pontos_fidelidade: Number(c.pontos_saldo || 0),
          hasPassword: Boolean(c.has_password),
          has_password: Boolean(c.has_password),
          totalPedidos: Number(c.total_pedidos || 0),
          total_pedidos: Number(c.total_pedidos || 0),
          totalGasto: Number(c.total_gasto || 0),
          total_gasto: Number(c.total_gasto || 0),
          endereco_entrega: parsedAddress,
          enderecoEntrega: parsedAddress,
          createdAt: c.created_at || new Date().toISOString(),
        };
      } else if (json && json.success && json.customer === null) {
        return null;
      }
    }
  } catch (apiErr) {
    console.warn('Aviso na chamada da API /api/public/cliente-por-telefone:', apiErr);
  }

  if (!supabase) return null;

  try {
    // 2. Tentar RPC SECURITY DEFINER consultar_cliente_por_telefone caso exista no banco
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('consultar_cliente_por_telefone', {
        p_restaurante_id: params.restauranteId,
        p_telefone: cleanPhone,
      });

      if (!rpcErr && rpcData && rpcData.id) {
        const parsedAddress = parseCustomerAddress(rpcData.endereco_entrega || rpcData.enderecoEntrega);
        return {
          id: rpcData.id,
          empresaId: rpcData.empresa_id || '',
          restauranteId: rpcData.restaurante_id || params.restauranteId,
          nome: rpcData.nome || 'Cliente',
          telefone: rpcData.telefone || cleanPhone,
          email: rpcData.email || undefined,
          documento: rpcData.documento || undefined,
          pontos: Number(rpcData.pontos_saldo || 0),
          pontos_saldo: Number(rpcData.pontos_saldo || 0),
          pontos_fidelidade: Number(rpcData.pontos_saldo || 0),
          hasPassword: Boolean(rpcData.has_password),
          has_password: Boolean(rpcData.has_password),
          totalPedidos: Number(rpcData.total_pedidos || 0),
          total_pedidos: Number(rpcData.total_pedidos || 0),
          totalGasto: Number(rpcData.total_gasto || 0),
          total_gasto: Number(rpcData.total_gasto || 0),
          endereco_entrega: parsedAddress,
          enderecoEntrega: parsedAddress,
          createdAt: rpcData.created_at || new Date().toISOString(),
        };
      }
    } catch {}

    // 3. Tentar RPC consultar_pedidos_cliente_publico (já existente no banco) para recuperar nome do cliente
    try {
      const { data: rpcOrders, error: ordersErr } = await supabase.rpc('consultar_pedidos_cliente_publico', {
        p_restaurante_id: params.restauranteId,
        p_telefone: cleanPhone,
      });

      if (!ordersErr && rpcOrders && Array.isArray(rpcOrders) && rpcOrders.length > 0) {
        const firstOrder = rpcOrders[0];
        if (firstOrder && firstOrder.cliente_nome && firstOrder.cliente_nome.trim() !== '' && firstOrder.cliente_nome !== 'Cliente') {
          return {
            id: firstOrder.cliente_id || `found-${cleanPhone}`,
            empresaId: firstOrder.empresa_id || '',
            restauranteId: params.restauranteId,
            nome: firstOrder.cliente_nome,
            telefone: firstOrder.cliente_telefone || cleanPhone,
            pontos: 0,
            hasPassword: false,
            totalPedidos: rpcOrders.length,
            totalGasto: 0,
            endereco_entrega: parseCustomerAddress(firstOrder.endereco_entrega),
            enderecoEntrega: parseCustomerAddress(firstOrder.endereco_entrega),
            createdAt: firstOrder.created_at || new Date().toISOString(),
          };
        }
      }
    } catch {}

    // 4. Consulta direta SELECT na tabela clientes com ilike seguro (sem quebra de sintaxe PostgREST)
    const last8 = cleanPhone.slice(-8);
    const { data: directList, error: directErr } = await supabase
      .from('clientes')
      .select('id, empresa_id, restaurante_id, nome, telefone, email, documento, pontos_saldo, total_pedidos, total_gasto, has_password, endereco_entrega, created_at')
      .eq('restaurante_id', params.restauranteId)
      .ilike('telefone', `%${last8}%`)
      .order('created_at', { ascending: true })
      .limit(5);

    if (!directErr && directList && directList.length > 0) {
      const matched = directList.find((c: any) => {
        const cClean = String(c.telefone || '').replace(/\D/g, '');
        return cClean === cleanPhone || (cClean.length >= 10 && cClean.slice(-8) === last8);
      });

      if (matched && matched.nome && matched.nome.trim() !== '') {
        const parsedAddress = parseCustomerAddress(matched.endereco_entrega);
        return {
          id: matched.id,
          empresaId: matched.empresa_id || '',
          restauranteId: matched.restaurante_id || params.restauranteId,
          nome: matched.nome || 'Cliente',
          telefone: matched.telefone || cleanPhone,
          email: matched.email || undefined,
          documento: matched.documento || undefined,
          pontos: Number(matched.pontos_saldo || 0),
          pontos_saldo: Number(matched.pontos_saldo || 0),
          pontos_fidelidade: Number(matched.pontos_saldo || 0),
          hasPassword: Boolean(matched.has_password),
          has_password: Boolean(matched.has_password),
          totalPedidos: Number(matched.total_pedidos || 0),
          total_pedidos: Number(matched.total_pedidos || 0),
          totalGasto: Number(matched.total_gasto || 0),
          total_gasto: Number(matched.total_gasto || 0),
          endereco_entrega: parsedAddress,
          enderecoEntrega: parsedAddress,
          createdAt: matched.created_at || new Date().toISOString(),
        };
      }
    }

    return null;
  } catch (err) {
    console.warn('Aviso ao consultar cliente por telefone:', err);
    return null;
  }
}

/**
 * Localiza um cliente existente pelo restaurante e telefone, ou cria um novo cliente vinculado exclusivamente àquele restaurante.
 * Garante que cada restaurante tenha contas de clientes independentes.
 * Utiliza prioritariamente a RPC SECURITY DEFINER 'find_or_create_public_customer' para permitir identificação segura e anônima.
 */
export async function findOrCreateCustomerByPhone(params: {
  empresaId: string;
  restauranteId: string;
  telefone: string;
  nome: string;
}): Promise<PublicCustomerProfile> {
  const cleanPhone = params.telefone.replace(/\D/g, '');
  const cleanName = params.nome.trim();

  if (!supabase || !cleanPhone || !params.restauranteId) {
    return {
      id: `local-${params.restauranteId}-${cleanPhone || 'anon'}`,
      empresaId: params.empresaId,
      restauranteId: params.restauranteId,
      nome: cleanName || params.nome || 'Cliente',
      telefone: cleanPhone,
      pontos: 0,
      hasPassword: false,
      totalPedidos: 0,
      totalGasto: 0,
      endereco_entrega: null,
      enderecoEntrega: null,
      createdAt: new Date().toISOString(),
    };
  }

  // Chave de desduplicação por restaurante e telefone limpo
  const lookupKey = `${params.restauranteId}_${cleanPhone}`;
  if (inFlightCustomerLookups.has(lookupKey)) {
    try {
      const inFlightResult = await inFlightCustomerLookups.get(lookupKey)!;
      if (cleanName && cleanName !== 'Cliente' && inFlightResult && inFlightResult.nome === 'Cliente') {
        inFlightResult.nome = cleanName;
        Promise.resolve(
          supabase
            .from('clientes')
            .update({ nome: cleanName, updated_at: new Date().toISOString() })
            .eq('id', inFlightResult.id)
        ).catch(() => {});
      }
      return inFlightResult;
    } catch {}
  }

  const lookupPromise = (async (): Promise<PublicCustomerProfile> => {

  // 1. Tentar obter/criar via RPC SECURITY DEFINER find_or_create_public_customer
  try {
    const { data: rpcCli, error: rpcErr } = await supabase.rpc('find_or_create_public_customer', {
      p_restaurante_id: params.restauranteId,
      p_empresa_id: params.empresaId || null,
      p_nome: cleanName || 'Cliente',
      p_telefone: cleanPhone,
    });

    if (!rpcErr && rpcCli && rpcCli.id) {
      let pontosSaldo = Number(rpcCli.pontos_saldo || 0);
      let allIds = [rpcCli.id];

      try {
        const { data: dupList } = await supabase
          .from('clientes')
          .select('id, pontos_saldo')
          .eq('restaurante_id', params.restauranteId)
          .or(`telefone.eq.${cleanPhone},telefone.eq.${params.telefone}`);
        if (dupList && dupList.length > 0) {
          allIds = Array.from(new Set([rpcCli.id, ...dupList.map((d: any) => d.id)]));
          const maxSaldo = Math.max(...dupList.map((d: any) => Number(d.pontos_saldo || 0)));
          if (maxSaldo > pontosSaldo) {
            pontosSaldo = maxSaldo;
          }
        }
      } catch {}

      try {
        const { data: histRows } = await supabase
          .from('pontos_historico')
          .select('pontos')
          .eq('restaurante_id', params.restauranteId)
          .in('cliente_id', allIds);
        if (histRows && histRows.length > 0) {
          const sumHist = histRows.reduce((acc: number, r: any) => acc + Number(r.pontos || 0), 0);
          if (sumHist > pontosSaldo) {
            pontosSaldo = sumHist;
          }
        }
      } catch {}

      const parsedAddress = parseCustomerAddress(rpcCli.endereco_entrega || rpcCli.enderecoEntrega);
      return {
        id: rpcCli.id,
        empresaId: rpcCli.empresa_id || params.empresaId,
        restauranteId: rpcCli.restaurante_id || params.restauranteId,
        nome: rpcCli.nome || cleanName || 'Cliente',
        telefone: rpcCli.telefone || cleanPhone,
        email: rpcCli.email || undefined,
        documento: rpcCli.documento || undefined,
        pontos: pontosSaldo,
        pontos_saldo: pontosSaldo,
        pontos_fidelidade: pontosSaldo,
        hasPassword: Boolean(rpcCli.has_password),
        has_password: Boolean(rpcCli.has_password),
        totalPedidos: Number(rpcCli.total_pedidos || 0),
        total_pedidos: Number(rpcCli.total_pedidos || 0),
        totalGasto: Number(rpcCli.total_gasto || 0),
        total_gasto: Number(rpcCli.total_gasto || 0),
        endereco_entrega: parsedAddress,
        enderecoEntrega: parsedAddress,
        createdAt: rpcCli.created_at || new Date().toISOString(),
      };
    }
  } catch (rpcErr) {
    console.warn('Aviso na RPC find_or_create_public_customer:', rpcErr);
  }

  // 2. Fallback de RPC alternativa 'obter_ou_criar_cliente_publico'
  try {
    const { data: rpcCli2, error: rpcErr2 } = await supabase.rpc('obter_ou_criar_cliente_publico', {
      p_restaurante_id: params.restauranteId,
      p_telefone: cleanPhone,
      p_nome: cleanName || 'Cliente',
    });

    if (!rpcErr2 && rpcCli2 && rpcCli2.id) {
      let pontosSaldo = Number(rpcCli2.pontos_saldo || 0);
      let allIds2 = [rpcCli2.id];

      try {
        const { data: dupList } = await supabase
          .from('clientes')
          .select('id, pontos_saldo')
          .eq('restaurante_id', params.restauranteId)
          .or(`telefone.eq.${cleanPhone},telefone.eq.${params.telefone}`);
        if (dupList && dupList.length > 0) {
          allIds2 = Array.from(new Set([rpcCli2.id, ...dupList.map((d: any) => d.id)]));
          const maxSaldo = Math.max(...dupList.map((d: any) => Number(d.pontos_saldo || 0)));
          if (maxSaldo > pontosSaldo) {
            pontosSaldo = maxSaldo;
          }
        }
      } catch {}

      try {
        const { data: histRows } = await supabase
          .from('pontos_historico')
          .select('pontos')
          .eq('restaurante_id', params.restauranteId)
          .in('cliente_id', allIds2);
        if (histRows && histRows.length > 0) {
          const sumHist = histRows.reduce((acc: number, r: any) => acc + Number(r.pontos || 0), 0);
          if (sumHist > pontosSaldo) {
            pontosSaldo = sumHist;
          }
        }
      } catch {}

      const parsedAddress = parseCustomerAddress(rpcCli2.endereco_entrega || rpcCli2.enderecoEntrega);
      return {
        id: rpcCli2.id,
        empresaId: rpcCli2.empresa_id || params.empresaId,
        restauranteId: rpcCli2.restaurante_id || params.restauranteId,
        nome: rpcCli2.nome || cleanName || 'Cliente',
        telefone: rpcCli2.telefone || cleanPhone,
        email: rpcCli2.email || undefined,
        documento: rpcCli2.documento || undefined,
        pontos: pontosSaldo,
        pontos_saldo: pontosSaldo,
        pontos_fidelidade: pontosSaldo,
        hasPassword: Boolean(rpcCli2.has_password),
        has_password: Boolean(rpcCli2.has_password),
        totalPedidos: Number(rpcCli2.total_pedidos || 0),
        total_pedidos: Number(rpcCli2.total_pedidos || 0),
        totalGasto: Number(rpcCli2.total_gasto || 0),
        total_gasto: Number(rpcCli2.total_gasto || 0),
        endereco_entrega: parsedAddress,
        enderecoEntrega: parsedAddress,
        createdAt: rpcCli2.created_at || new Date().toISOString(),
      };
    }
  } catch (rpcErr2) {
    console.warn('Aviso na RPC obter_ou_criar_cliente_publico:', rpcErr2);
  }

  // 3. Fallback de busca direta na tabela clientes pelo restaurante e telefone
  try {
    const { data: dbCli } = await supabase
      .from('clientes')
      .select('*')
      .eq('restaurante_id', params.restauranteId)
      .or(`telefone.eq.${cleanPhone},telefone.eq.${params.telefone}`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (dbCli && dbCli.id) {
      let pontosSaldo = Number(dbCli.pontos_saldo || 0);
      let allIds3 = [dbCli.id];

      try {
        const { data: dupList } = await supabase
          .from('clientes')
          .select('id, pontos_saldo')
          .eq('restaurante_id', params.restauranteId)
          .or(`telefone.eq.${cleanPhone},telefone.eq.${params.telefone}`);
        if (dupList && dupList.length > 0) {
          allIds3 = Array.from(new Set([dbCli.id, ...dupList.map((d: any) => d.id)]));
          const maxSaldo = Math.max(...dupList.map((d: any) => Number(d.pontos_saldo || 0)));
          if (maxSaldo > pontosSaldo) {
            pontosSaldo = maxSaldo;
          }
        }
      } catch {}

      try {
        const { data: histRows } = await supabase
          .from('pontos_historico')
          .select('pontos')
          .eq('restaurante_id', params.restauranteId)
          .in('cliente_id', allIds3);
        if (histRows && histRows.length > 0) {
          const sumHist = histRows.reduce((acc: number, r: any) => acc + Number(r.pontos || 0), 0);
          if (sumHist > pontosSaldo) {
            pontosSaldo = sumHist;
          }
        }
      } catch {}

      const parsedAddress = parseCustomerAddress(dbCli.endereco_entrega || dbCli.enderecoEntrega);
      return {
        id: dbCli.id,
        empresaId: dbCli.empresa_id || params.empresaId,
        restauranteId: dbCli.restaurante_id || params.restauranteId,
        nome: dbCli.nome || cleanName || 'Cliente',
        telefone: dbCli.telefone || cleanPhone,
        email: dbCli.email || undefined,
        documento: dbCli.documento || undefined,
        pontos: pontosSaldo,
        pontos_saldo: pontosSaldo,
        pontos_fidelidade: pontosSaldo,
        hasPassword: Boolean(dbCli.has_password),
        has_password: Boolean(dbCli.has_password),
        totalPedidos: Number(dbCli.total_pedidos || 0),
        total_pedidos: Number(dbCli.total_pedidos || 0),
        totalGasto: Number(dbCli.total_gasto || 0),
        total_gasto: Number(dbCli.total_gasto || 0),
        endereco_entrega: parsedAddress,
        enderecoEntrega: parsedAddress,
        createdAt: dbCli.created_at || new Date().toISOString(),
      };
    }
  } catch (cliLookupErr) {
    console.warn('Aviso no fallback direto de clientes:', cliLookupErr);
  }

    // 4. Fallback final local
    return {
      id: `local-${params.restauranteId}-${cleanPhone}`,
      empresaId: params.empresaId,
      restauranteId: params.restauranteId,
      nome: cleanName || 'Cliente',
      telefone: cleanPhone,
      pontos: 0,
      hasPassword: false,
      totalPedidos: 0,
      totalGasto: 0,
      endereco_entrega: null,
      enderecoEntrega: null,
      createdAt: new Date().toISOString(),
    };
  })();

  inFlightCustomerLookups.set(lookupKey, lookupPromise);
  try {
    return await lookupPromise;
  } finally {
    inFlightCustomerLookups.delete(lookupKey);
  }
}

/**
 * Busca histórico de pedidos realizados por um cliente exclusivamente no restaurante informado
 */
export async function fetchCustomerOrders(params: {
  restauranteId: string;
  telefone?: string;
  clienteId?: string | null;
}): Promise<Order[]> {
  if (!params.restauranteId) return [];

  // Obter client contextual do cliente do restaurante (se autenticado com senha) ou fallback para supabase singleton
  const client = getCustomerSupabaseClient(params.restauranteId) || supabase;
  if (!client) return [];

  const cleanPhone = params.telefone ? params.telefone.replace(/\D/g, '') : '';
  if (!cleanPhone && !params.clienteId) return [];

  try {
    // 1. Tentar via RPC SECURITY DEFINER consultar_pedidos_cliente_publico
    const { data: rpcOrders, error: rpcErr } = await client.rpc('consultar_pedidos_cliente_publico', {
      p_restaurante_id: params.restauranteId,
      p_telefone: cleanPhone || null,
      p_cliente_id: params.clienteId || null,
    });

    if (!rpcErr && Array.isArray(rpcOrders)) {
      let mapped = rpcOrders.map((p: any) => mapDbOrderToAppOrder(p));

      // Se algum pedido retornou sem numeração válida (ex: RPC desatualizada ou codigo_pedido nulo),
      // tenta enriquecer consultando diretamente na tabela pedidos e, se necessário, via API autenticada do backend
      let missingCodeIds = mapped
        .filter((o) => !o.orderNumber || o.orderNumber === '#----')
        .map((o) => o.id)
        .filter(Boolean);

      if (missingCodeIds.length > 0) {
        const codeById = new Map<string, string>();

        try {
          const { data: codeRows } = await client
            .from('pedidos')
            .select('*')
            .eq('restaurante_id', params.restauranteId)
            .in('id', missingCodeIds);

          if (Array.isArray(codeRows) && codeRows.length > 0) {
            for (const row of codeRows) {
              const resolved = formatOrderNumberFromRaw(row);
              if (resolved !== '#----') {
                codeById.set(row.id, resolved);
              }
            }
          }
        } catch {
          // Ignora caso RLS bloqueie leitura direta
        }

        // Se ainda restaram pedidos sem numeração oficial, consulta o backend com o JWT do cliente autenticado
        const stillMissingIds = missingCodeIds.filter((id) => !codeById.has(id));
        if (stillMissingIds.length > 0) {
          try {
            const { data: sessionData } = await client.auth.getSession();
            const accessToken = sessionData?.session?.access_token;
            if (accessToken) {
              const resp = await fetch('/api/public/customer-order-numbers', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  restauranteId: params.restauranteId,
                  orderIds: stillMissingIds,
                }),
              });
              if (resp.ok) {
                const json = await resp.json().catch(() => ({}));
                if (json?.success && json.codes && typeof json.codes === 'object') {
                  for (const [id, code] of Object.entries(json.codes)) {
                    if (typeof code === 'string' && code.trim() && code !== '#----') {
                      codeById.set(id, code);
                    }
                  }
                }
              }
            }
          } catch {
            // Falha silenciosa mantendo os pedidos carregados
          }
        }

        if (codeById.size > 0) {
          mapped = mapped.map((o) =>
            codeById.has(o.id) ? { ...o, orderNumber: codeById.get(o.id)! } : o
          );
        }
      }

      return mapped;
    }
    if (rpcErr) {
      console.warn('Aviso ao consultar pedidos via RPC:', rpcErr);
    }
  } catch (rpcErr) {
    console.warn('Aviso ao consultar pedidos via RPC:', rpcErr);
  }

  try {
    let query = client
      .from('pedidos')
      .select(`
        *,
        clientes (
          id,
          nome,
          telefone
        ),
        pedido_itens (
          id,
          nome_produto,
          quantidade,
          preco_unitario,
          valor_total,
          observacao,
          pedido_item_adicionais (
            id,
            nome_adicional,
            preco
          )
        )
      `)
      .eq('restaurante_id', params.restauranteId)
      .order('created_at', { ascending: false });

    if (params.clienteId) {
      query = query.eq('cliente_id', params.clienteId);
    }

    const { data, error } = await query;

    if (error) {
      console.warn('Aviso ao consultar pedidos do cliente no restaurante (fallback):', error);
      return [];
    }

    if (!data) return [];

    return data
      .filter((p: any) => {
        if (params.clienteId && p.cliente_id === params.clienteId) return true;
        if (cleanPhone) {
          const cliPhone = (p.clientes?.telefone || p.cliente_telefone || '').replace(/\D/g, '');
          return cliPhone === cleanPhone;
        }
        return true;
      })
      .map(mapDbOrderToAppOrder);
  } catch (err) {
    console.error('Erro ao buscar pedidos do cliente no restaurante:', err);
    return [];
  }
}

// Mapa de instâncias Supabase isoladas para clientes do cardápio público
const customerClientsMap = new Map<string, any>();

/**
 * Retorna uma instância do Supabase Client isolada exclusivamente para o cliente do cardápio deste restaurante.
 * Usa um storageKey exclusivo para evitar qualquer interferência com o painel administrativo ou outros restaurantes.
 * NUNCA retorna o singleton administrativo como fallback quando faltar restauranteId.
 */
export function getCustomerSupabaseClient(restauranteId: string): any | null {
  if (!restauranteId || typeof restauranteId !== 'string' || !restauranteId.trim()) {
    console.error('getCustomerSupabaseClient chamado sem um restauranteId válido.');
    return null;
  }

  const cleanId = restauranteId.trim();
  if (!customerClientsMap.has(cleanId)) {
    if (!supabaseUrl || !supabaseAnonKey) {
      return null;
    }
    const client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: `sb-customer-${cleanId}`,
      },
      global: {
        fetch: resilientFetch,
      },
    });
    customerClientsMap.set(cleanId, client);
  }

  return customerClientsMap.get(cleanId) || null;
}

/**
 * Converte o registro da tabela public.clientes para a interface PublicCustomerProfile
 */
function mapDbCustomerToProfile(c: any): PublicCustomerProfile {
  const parsedAddress = parseCustomerAddress(c.endereco_entrega || c.enderecoEntrega);
  return {
    id: c.id,
    empresaId: c.empresa_id,
    restauranteId: c.restaurante_id,
    nome: c.nome || 'Cliente',
    telefone: c.telefone || '',
    email: c.email || undefined,
    documento: c.documento || undefined,
    pontos: Number(c.pontos_saldo || 0),
    pontos_saldo: Number(c.pontos_saldo || 0),
    pontos_fidelidade: Number(c.pontos_saldo || 0),
    hasPassword: Boolean(c.has_password),
    has_password: Boolean(c.has_password),
    totalPedidos: Number(c.total_pedidos || 0),
    total_pedidos: Number(c.total_pedidos || 0),
    totalGasto: Number(c.total_gasto || 0),
    total_gasto: Number(c.total_gasto || 0),
    endereco_entrega: parsedAddress,
    enderecoEntrega: parsedAddress,
    createdAt: c.created_at || new Date().toISOString(),
    created_at: c.created_at || new Date().toISOString(),
  };
}

/**
 * Registra uma senha segura para o cliente usando identificador isolado por restaurante
 */
export async function createCustomerAuthPassword(params: {
  clienteId: string;
  restauranteId: string;
  telefone: string;
  nome: string;
  password: string;
}): Promise<{ success: boolean; error?: string; customer?: PublicCustomerProfile }> {
  const customerClient = getCustomerSupabaseClient(params.restauranteId);
  if (!customerClient) {
    return { success: false, error: 'Restaurante não identificado ou Supabase não configurado.' };
  }

  const cleanPhone = params.telefone.replace(/\D/g, '');
  if (!cleanPhone || params.password.length < 6) {
    return { success: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }

  // Gera email padronizado único por restaurante e telefone: cliente_{restauranteId}_{cleanPhone}@delivery.app
  const clientAuthEmail = `cliente_${params.restauranteId.replace(/-/g, '')}_${cleanPhone}@delivery.app`;

  try {
    const { data: authData, error: signUpError } = await customerClient.auth.signUp({
      email: clientAuthEmail,
      password: params.password,
      options: {
        data: {
          nome: params.nome,
          telefone: cleanPhone,
          cliente_id: params.clienteId,
          restaurante_id: params.restauranteId,
          role: 'cliente',
        },
      },
    });

    let authUserId = authData.user?.id || null;

    if (signUpError) {
      if (signUpError.message.includes('already registered') || signUpError.message.includes('User already')) {
        const { data: signInData, error: signInErr } = await customerClient.auth.signInWithPassword({
          email: clientAuthEmail,
          password: params.password,
        });

        if (signInErr) {
          return {
            success: false,
            error: 'Esta conta já possui uma senha cadastrada. Por favor, faça login com a senha existente.',
          };
        }
        authUserId = signInData.user?.id || null;
      } else {
        return { success: false, error: signUpError.message };
      }
    }

    if (!authUserId) {
      const { data: userData } = await customerClient.auth.getUser();
      authUserId = userData?.user?.id || null;
    }

    // 0. Sincronizar telefone do cliente diretamente na coluna nativa 'phone' de auth.users no Supabase
    if (authUserId && cleanPhone) {
      try {
        await customerClient.rpc('vincular_telefone_auth_usuario', {
          p_user_id: authUserId,
          p_telefone: cleanPhone,
        });
      } catch (phoneRpcErr) {
        try {
          if (supabase) {
            await supabase.rpc('vincular_telefone_auth_usuario', {
              p_user_id: authUserId,
              p_telefone: cleanPhone,
            });
          }
        } catch {}
      }
    }

    // 1. Atualizar ou vincular auth_user_id e has_password no registro do cliente
    let loadedCustomer: PublicCustomerProfile | null = null;

    // Se temos o ID real do cliente
    const isRealUuid =
      typeof params.clienteId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.clienteId);

    if (isRealUuid) {
      try {
        const { data: updatedCli } = await customerClient
          .from('clientes')
          .update({
            has_password: true,
            auth_user_id: authUserId,
            updated_at: new Date().toISOString(),
          })
          .eq('id', params.clienteId)
          .eq('restaurante_id', params.restauranteId)
          .select('*')
          .maybeSingle();

        if (updatedCli) {
          loadedCustomer = mapDbCustomerToProfile(updatedCli);
        }
      } catch (updateErr) {
        console.warn('Aviso ao atualizar status de senha do cliente:', updateErr);
      }
    }

    // Se não encontrou por ID, localiza por telefone e restaurante_id
    if (!loadedCustomer && cleanPhone) {
      try {
        const { data: updatedCliByPhone } = await customerClient
          .from('clientes')
          .update({
            has_password: true,
            auth_user_id: authUserId,
            updated_at: new Date().toISOString(),
          })
          .eq('restaurante_id', params.restauranteId)
          .eq('telefone', cleanPhone)
          .select('*')
          .maybeSingle();

        if (updatedCliByPhone) {
          loadedCustomer = mapDbCustomerToProfile(updatedCliByPhone);
        }
      } catch (err) {
        console.warn('Aviso ao atualizar cliente por telefone:', err);
      }
    }

    // Fallback de busca se não foi possível atualizar via update
    if (!loadedCustomer && authUserId) {
      try {
        const { data: cli } = await customerClient
          .from('clientes')
          .select('*')
          .eq('restaurante_id', params.restauranteId)
          .eq('auth_user_id', authUserId)
          .maybeSingle();

        if (cli) {
          loadedCustomer = mapDbCustomerToProfile(cli);
        }
      } catch (fetchErr) {
        console.warn('Aviso ao buscar cliente após criar senha:', fetchErr);
      }
    }

    return {
      success: true,
      customer: loadedCustomer || undefined,
    };
  } catch (err: any) {
    console.error('Erro ao criar senha para o cliente no restaurante:', err);
    return { success: false, error: err?.message || 'Erro ao registrar senha.' };
  }
}

/**
 * Realiza o login do cliente com a sua senha cadastrada no restaurante,
 * utilizando a instância isolada de Supabase e recuperando o registro real em public.clientes.
 */
export async function loginCustomerWithPassword(params: {
  restauranteId: string;
  telefone: string;
  password: string;
}): Promise<{ success: boolean; error?: string; customer?: PublicCustomerProfile }> {
  const customerClient = getCustomerSupabaseClient(params.restauranteId);
  if (!customerClient) {
    return { success: false, error: 'Restaurante não identificado ou Supabase não configurado.' };
  }

  const cleanPhone = params.telefone.replace(/\D/g, '');
  const clientAuthEmail = `cliente_${params.restauranteId.replace(/-/g, '')}_${cleanPhone}@delivery.app`;

  try {
    const { data: authData, error } = await customerClient.auth.signInWithPassword({
      email: clientAuthEmail,
      password: params.password,
    });

    if (error) {
      return {
        success: false,
        error: 'Telefone ou senha incorretos para este restaurante. Verifique e tente novamente.',
      };
    }

    const authUserId = authData?.user?.id;
    if (!authUserId) {
      return { success: true };
    }

    // 1. Localizar registro correspondente em public.clientes através de auth_user_id
    let customerProfile: PublicCustomerProfile | null = null;

    try {
      const { data: cliByAuth, error: cliErr } = await customerClient
        .from('clientes')
        .select('*')
        .eq('restaurante_id', params.restauranteId)
        .eq('auth_user_id', authUserId)
        .maybeSingle();

      if (!cliErr && cliByAuth) {
        customerProfile = mapDbCustomerToProfile(cliByAuth);
      }
    } catch (fetchErr) {
      console.warn('Aviso ao buscar cliente por auth_user_id:', fetchErr);
    }

    // 2. Se ainda não estava vinculado por auth_user_id, busca por telefone e restaurante e vincula
    if (!customerProfile && cleanPhone) {
      try {
        const { data: updatedCli } = await customerClient
          .from('clientes')
          .update({
            auth_user_id: authUserId,
            has_password: true,
            updated_at: new Date().toISOString(),
          })
          .eq('restaurante_id', params.restauranteId)
          .eq('telefone', cleanPhone)
          .select('*')
          .maybeSingle();

        if (updatedCli) {
          customerProfile = mapDbCustomerToProfile(updatedCli);
        }
      } catch (linkErr) {
        console.warn('Aviso ao vincular auth_user_id ao cliente no login:', linkErr);
      }
    }

    return {
      success: true,
      customer: customerProfile || undefined,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao realizar login.' };
  }
}

/**
 * Recupera a sessão ativa do cliente no cardápio deste restaurante e carrega os dados de public.clientes
 */
export async function getCustomerCurrentSession(restauranteId: string): Promise<PublicCustomerProfile | null> {
  const customerClient = getCustomerSupabaseClient(restauranteId);
  if (!customerClient) return null;

  try {
    const { data: authData, error: authErr } = await customerClient.auth.getUser();
    if (authErr || !authData?.user?.id) {
      return null;
    }

    const authUserId = authData.user.id;

    // Buscar dados do cliente no banco
    const { data: dbCustomer, error: dbErr } = await customerClient
      .from('clientes')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (!dbErr && dbCustomer) {
      return mapDbCustomerToProfile(dbCustomer);
    }

    // Se não encontrou por auth_user_id diretamente, checa pelos metadados do Auth
    const metaPhone = authData.user.user_metadata?.telefone;
    if (metaPhone) {
      const cleanPhone = String(metaPhone).replace(/\D/g, '');
      const { data: dbCustomerByPhone } = await customerClient
        .from('clientes')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .eq('telefone', cleanPhone)
        .maybeSingle();

      if (dbCustomerByPhone) {
        // Aproveita para vincular o auth_user_id se ainda não estiver
        if (!dbCustomerByPhone.auth_user_id) {
          customerClient
            .from('clientes')
            .update({ auth_user_id: authUserId, has_password: true })
            .eq('id', dbCustomerByPhone.id)
            .then(() => {})
            .catch(() => {});
        }
        return mapDbCustomerToProfile(dbCustomerByPhone);
      }
    }

    return null;
  } catch (err) {
    console.warn('Aviso ao checar sessão do cliente do restaurante:', err);
    return null;
  }
}

/**
 * Solicita recuperação de senha para o cliente via WhatsApp disparando a Edge Function do Supabase "Recupera--o-senha"
 *
 * Payload obrigatório:
 * - "phone": Telefone no formato internacional E.164 (ex: "+5534999999999")
 * - "restaurant_id": UUID do restaurante
 */
export async function requestCustomerPasswordReset(params: {
  telefone: string;
  restauranteId: string;
}): Promise<{ success: boolean; message?: string; error?: string; data?: any }> {
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      success: false,
      error: 'Supabase não configurado no sistema.',
    };
  }

  if (!params.restauranteId) {
    return {
      success: false,
      error: 'Identificador do restaurante não informado.',
    };
  }

  // Higieniza os dígitos do telefone
  const digits = params.telefone.replace(/\D/g, '');
  if (!digits || digits.length < 10) {
    return {
      success: false,
      error: 'Informe um número de WhatsApp válido com DDD (mínimo 10 dígitos).',
    };
  }

  // Formata o número no padrão internacional com código do país (ex: "+5534999999999")
  let formattedPhone: string;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    formattedPhone = `+${digits}`;
  } else {
    formattedPhone = `+55${digits}`;
  }

  const payload = {
    action: 'send_otp',
    phone: formattedPhone,
    restaurant_id: params.restauranteId,
  };

  const functionName = 'Recupera--o-senha';

  // 1. Tenta a chamada nativa através do SDK do Supabase
  if (supabase && supabase.functions) {
    try {
      const { data, error } = await supabase.functions.invoke(functionName, {
        body: payload,
      });

      if (error) {
        throw error;
      }

      if (data && typeof data === 'object') {
        if (data.error) {
          return {
            success: false,
            error: data.error || 'Não foi possível enviar o código para o WhatsApp.',
            data,
          };
        }
        if (data.success === false) {
          return {
            success: false,
            error: data.message || data.error || 'Falha ao processar solicitação de recuperação.',
            data,
          };
        }
      }

      return {
        success: true,
        message: 'Código enviado com sucesso para o seu WhatsApp!',
        data,
      };
    } catch (invokeErr: any) {
      console.warn(`[${functionName}] Erro no invoke do Supabase, tentando requisição POST direta:`, invokeErr);
    }
  }

  // 2. Requisição POST direta para a Edge Function via resilientFetch
  try {
    const edgeFunctionUrl = `${supabaseUrl}/functions/v1/${functionName}`;
    const response = await resilientFetch(edgeFunctionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseAnonKey,
        'Authorization': `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify(payload),
    });

    let responseData: any = null;
    try {
      responseData = await response.json();
    } catch {
      // Ignora caso a resposta não seja JSON
    }

    if (!response.ok) {
      const errorMsg =
        responseData?.error ||
        responseData?.message ||
        `Erro ${response.status}: Não foi possível enviar o código de recuperação.`;
      return {
        success: false,
        error: errorMsg,
        data: responseData,
      };
    }

    if (responseData && (responseData.error || responseData.success === false)) {
      return {
        success: false,
        error: responseData.error || responseData.message || 'Erro ao processar recuperação.',
        data: responseData,
      };
    }

    return {
      success: true,
      message: 'Código enviado com sucesso para o seu WhatsApp!',
      data: responseData,
    };
  } catch (err: any) {
    console.error(`[${functionName}] Erro na chamada POST à Edge Function:`, err);
    return {
      success: false,
      error: err?.message || 'Falha na comunicação com o servidor. Tente novamente em instantes.',
    };
  }
}

/**
 * Valida o código recebido pelo WhatsApp e redefine a nova senha do cliente
 */
export async function verifyCustomerResetCodeAndSetPassword(params: {
  telefone: string;
  restauranteId: string;
  code: string;
  newPassword: string;
}): Promise<{
  success: boolean;
  message?: string;
  error?: string;
  customer?: PublicCustomerProfile;
}> {
  if (!params.restauranteId) {
    return { success: false, error: 'Identificador do restaurante não informado.' };
  }

  const cleanCode = params.code.trim().replace(/\s/g, '');
  if (!cleanCode) {
    return { success: false, error: 'Por favor, digite o código de verificação recebido.' };
  }

  if (params.newPassword.length < 6) {
    return { success: false, error: 'A nova senha deve ter no mínimo 6 caracteres.' };
  }

  const digits = params.telefone.replace(/\D/g, '');
  let formattedPhone: string;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    formattedPhone = `+${digits}`;
  } else {
    formattedPhone = `+55${digits}`;
  }

  const cleanPhone = digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
    ? digits.substring(2)
    : digits;

  const clientAuthEmail = `cliente_${params.restauranteId.replace(/-/g, '')}_${cleanPhone}@delivery.app`;
  const customerClient = getCustomerSupabaseClient(params.restauranteId);

  // 1. Tenta enviar para a Edge Function Recupera--o-senha com os dados de redefinição
  const functionPayload = {
    action: 'reset_password',
    phone: formattedPhone,
    restaurant_id: params.restauranteId,
    code: cleanCode,
    newPassword: params.newPassword,
    new_password: params.newPassword,
    password: params.newPassword,
    token: cleanCode,
  };

  let edgeFunctionSucceeded = false;
  let edgeFunctionError: string | null = null;

  try {
    if (supabase && supabase.functions) {
      const { data, error } = await supabase.functions.invoke('Recupera--o-senha', {
        body: functionPayload,
      });

      if (!error && data) {
        if (data.success !== false && !data.error) {
          edgeFunctionSucceeded = true;
        } else if (data.error) {
          edgeFunctionError = data.error;
        }
      }
    }
  } catch (err: any) {
    console.warn('[Recupera--o-senha reset invoke error]:', err);
  }

  if (!edgeFunctionSucceeded && supabaseUrl && supabaseAnonKey) {
    try {
      const response = await resilientFetch(`${supabaseUrl}/functions/v1/Recupera--o-senha`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': supabaseAnonKey,
          'Authorization': `Bearer ${supabaseAnonKey}`,
        },
        body: JSON.stringify(functionPayload),
      });

      if (response.ok) {
        const resJson = await response.json().catch(() => null);
        if (resJson && resJson.error) {
          edgeFunctionError = resJson.error;
        } else {
          edgeFunctionSucceeded = true;
        }
      } else {
        const resJson = await response.json().catch(() => null);
        if (resJson?.error || resJson?.message) {
          edgeFunctionError = resJson.error || resJson.message;
        }
      }
    } catch (fetchErr: any) {
      console.warn('[Recupera--o-senha reset fetch error]:', fetchErr);
    }
  }

  // 2. Se a Edge Function concluiu com sucesso
  if (edgeFunctionSucceeded) {
    let customer: PublicCustomerProfile | undefined;
    try {
      const loginResult = await loginCustomerWithPassword({
        restauranteId: params.restauranteId,
        telefone: cleanPhone,
        password: params.newPassword,
      });
      customer = loginResult.customer;
    } catch {}

    if (!customer) {
      try {
        const found = await findCustomerByPhoneOnly({
          restauranteId: params.restauranteId,
          telefone: cleanPhone,
        });
        if (found) customer = found;
      } catch {}
    }

    return {
      success: true,
      message: 'Senha redefinida com sucesso!',
      customer,
    };
  }

  // 3. Fallback: Caso a Edge function tenha gerado OTP nativo do Supabase Auth
  if (customerClient) {
    try {
      const { data: verifyData, error: verifyErr } = await customerClient.auth.verifyOtp({
        email: clientAuthEmail,
        token: cleanCode,
        type: 'recovery',
      });

      if (!verifyErr && verifyData?.session) {
        const { error: updateErr } = await customerClient.auth.updateUser({
          password: params.newPassword,
        });

        if (!updateErr) {
          const loginResult = await loginCustomerWithPassword({
            restauranteId: params.restauranteId,
            telefone: cleanPhone,
            password: params.newPassword,
          });

          return {
            success: true,
            message: 'Senha redefinida com sucesso!',
            customer: loginResult.customer,
          };
        }
      }
    } catch (otpErr) {
      console.warn('[OTP recovery fallback error]:', otpErr);
    }

    try {
      const { data: verifyData2, error: verifyErr2 } = await customerClient.auth.verifyOtp({
        email: clientAuthEmail,
        token: cleanCode,
        type: 'email',
      });

      if (!verifyErr2 && verifyData2?.session) {
        const { error: updateErr2 } = await customerClient.auth.updateUser({
          password: params.newPassword,
        });

        if (!updateErr2) {
          const loginResult = await loginCustomerWithPassword({
            restauranteId: params.restauranteId,
            telefone: cleanPhone,
            password: params.newPassword,
          });

          return {
            success: true,
            message: 'Senha redefinida com sucesso!',
            customer: loginResult.customer,
          };
        }
      }
    } catch {}
  }

  if (edgeFunctionError) {
    return {
      success: false,
      error: edgeFunctionError,
    };
  }

  return {
    success: false,
    error: 'Código inválido ou expirado. Verifique os números digitados e tente novamente.',
  };
}

/**
 * Encerra a sessão do cliente exclusivamente para a instância do restaurante informado
 */
export async function logoutCustomer(restauranteId: string): Promise<void> {
  const customerClient = getCustomerSupabaseClient(restauranteId);
  if (!customerClient) return;

  try {
    await customerClient.auth.signOut();
  } catch (err) {
    console.warn('Aviso ao deslogar cliente do restaurante:', err);
  }
}

// ============================================================================
// CUPONS E RECOMPENSAS DE FIDELIDADE (ISOLADOS POR RESTAURANTE)
// ============================================================================

/**
 * Busca cupons públicos e, quando houver telefone válido, também os cupons
 * atribuídos individualmente à conta do cliente.
 */
export async function fetchPublicCoupons(restauranteId: string, clienteTelefone?: string): Promise<Cupom[]> {
  if (!supabase || !restauranteId) return [];

  const mapCoupon = (c: any): Cupom => ({
    id: c.id,
    empresa_id: c.empresa_id,
    restaurante_id: c.restaurante_id,
    codigo: c.codigo,
    descricao: c.descricao,
    tipo_desconto: c.tipo_desconto || 'porcentagem',
    valor_desconto: Number(c.valor_desconto || 0),
    valor_minimo_pedido: Number(c.valor_minimo_pedido || 0),
    limite_uso_total: c.limite_uso_total,
    limite_uso_por_cliente: Number(c.limite_uso_por_cliente || 1),
    valido_ate: c.valido_ate,
    visivel_no_cardapio: Boolean(c.visivel_no_cardapio),
    status: c.status || 'ativo',
    created_at: c.created_at,
    updated_at: c.updated_at,
  });

  try {
    const { data, error } = await supabase
      .from('cupons')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .eq('status', 'ativo')
      .eq('visivel_no_cardapio', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Aviso ao buscar cupons do restaurante (tabela cupons pode não estar criada ainda):', error.message);
      return [];
    }

    const publicCoupons = (data || []).map(mapCoupon);
    const cleanPhone = String(clienteTelefone || '').replace(/\D/g, '');

    if (cleanPhone.length < 10) return publicCoupons;

    // A lista exclusiva é consultada pelo servidor, pois cupom_clientes não tem SELECT público.
    try {
      const params = new URLSearchParams({
        restauranteId,
        telefone: cleanPhone,
      });
      const response = await fetch(`/api/public/cupons-do-cliente?${params.toString()}`);
      if (response.ok) {
        const result = await response.json();
        if (result?.success && Array.isArray(result.cupons)) {
          const restrictedIds = new Set<string>(
            Array.isArray(result.cuponsRestritosIds) ? result.cuponsRestritosIds : []
          );
          const visiblePublicCoupons = publicCoupons.filter((cupom) => !restrictedIds.has(cupom.id));
          const merged = new Map<string, Cupom>(visiblePublicCoupons.map((cupom) => [cupom.id, cupom]));
          result.cupons.forEach((cupom: any) => {
            if (cupom?.id) merged.set(cupom.id, mapCoupon(cupom));
          });
          return Array.from(merged.values());
        }
      }
    } catch (err: any) {
      console.warn('Aviso ao buscar cupons exclusivos do cliente:', err?.message || err);
    }

    return publicCoupons;
  } catch (err: any) {
    console.warn('Aviso ao buscar cupons públicos:', err?.message || err);
    return [];
  }
}

/**
 * Valida um código de cupom para o pedido atual no restaurante
 */
export async function validateCoupon(params: {
  restauranteId: string;
  clienteId?: string;
  clienteTelefone?: string;
  codigo: string;
  subtotal: number;
}): Promise<{ valid: boolean; cupom?: Cupom; discountAmount: number; message: string }> {
  const customerPhone = String(params.clienteTelefone || '').replace(/\D/g, '');

  // Usa o backend para validar também os cupons exclusivos, sem expor cupom_clientes ao navegador.
  if (supabase && params.restauranteId && customerPhone.length >= 10) {
    try {
      const response = await fetch('/api/public/validar-cupom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restauranteId: params.restauranteId,
          telefone: customerPhone,
          codigo: params.codigo,
          subtotal: params.subtotal,
        }),
      });

      if (response.ok) {
        const result = await response.json();
        if (typeof result?.valid === 'boolean') {
          const coupon = result.cupom
            ? {
                ...result.cupom,
                valor_desconto: Number(result.cupom.valor_desconto || 0),
                valor_minimo_pedido: Number(result.cupom.valor_minimo_pedido || 0),
                limite_uso_por_cliente: Number(result.cupom.limite_uso_por_cliente || 1),
                visivel_no_cardapio: Boolean(result.cupom.visivel_no_cardapio),
              } as Cupom
            : undefined;

          return {
            valid: result.valid,
            cupom: coupon,
            discountAmount: Number(result.discountAmount || 0),
            message: String(result.message || (result.valid ? 'Cupom aplicado com sucesso.' : 'Cupom inválido.')),
          };
        }
      }
    } catch (err: any) {
      console.warn('Aviso ao validar cupom pelo backend; tentando validação pública:', err?.message || err);
    }
  }

  if (!supabase) {
    const cleanCode = params.codigo.trim().toUpperCase();
    if (cleanCode === 'BEMVINDO10') {
      const discount = Math.round(params.subtotal * 0.1 * 100) / 100;
      return {
        valid: true,
        cupom: {
          id: 'demo-bemvindo10',
          empresa_id: 'demo',
          restaurante_id: params.restauranteId,
          codigo: 'BEMVINDO10',
          descricao: '10% de desconto no pedido',
          tipo_desconto: 'porcentagem',
          valor_desconto: 10,
          valor_minimo_pedido: 20,
          limite_uso_por_cliente: 1,
          status: 'ativo',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        discountAmount: discount,
        message: 'Cupom de 10% aplicado com sucesso!',
      };
    }
    return { valid: false, discountAmount: 0, message: 'Cupom inválido ou não encontrado.' };
  }

  const cleanCode = params.codigo.trim().toUpperCase();

  try {
    const { data: cupom, error } = await supabase
      .from('cupons')
      .select('*')
      .eq('restaurante_id', params.restauranteId)
      .eq('codigo', cleanCode)
      .maybeSingle();

    if (error || !cupom) {
      return { valid: false, discountAmount: 0, message: 'Cupom inválido ou não encontrado para este restaurante.' };
    }

    if (cupom.status !== 'ativo') {
      return { valid: false, discountAmount: 0, message: 'Este cupom não está mais ativo.' };
    }

    if (cupom.valido_ate && new Date(cupom.valido_ate) < new Date()) {
      return { valid: false, discountAmount: 0, message: 'Este cupom expirou.' };
    }

    const minSubtotal = Number(cupom.valor_minimo_pedido || 0);
    if (params.subtotal < minSubtotal) {
      return {
        valid: false,
        discountAmount: 0,
        message: `O pedido mínimo para este cupom é de R$ ${minSubtotal.toFixed(2).replace('.', ',')}.`,
      };
    }

    // Verificar se o cliente já atingiu o limite de usos deste cupom
    if (params.clienteId && cupom.limite_uso_por_cliente) {
      try {
        const { count } = await supabase
          .from('cupons_usos')
          .select('*', { count: 'exact', head: true })
          .eq('cupom_id', cupom.id)
          .eq('cliente_id', params.clienteId);

        if (count !== null && count >= cupom.limite_uso_por_cliente) {
          return { valid: false, discountAmount: 0, message: 'Você já utilizou este cupom o limite de vezes permitido.' };
        }
      } catch {
        // Silencioso se tabela cupons_usos não existir
      }
    }

    let discountAmount = 0;
    if (cupom.tipo_desconto === 'porcentagem') {
      discountAmount = Math.round(((params.subtotal * Number(cupom.valor_desconto)) / 100) * 100) / 100;
    } else {
      discountAmount = Math.min(params.subtotal, Number(cupom.valor_desconto));
    }

    const cupomObj: Cupom = {
      id: cupom.id,
      empresa_id: cupom.empresa_id,
      restaurante_id: cupom.restaurante_id,
      codigo: cupom.codigo,
      descricao: cupom.descricao,
      tipo_desconto: cupom.tipo_desconto,
      valor_desconto: Number(cupom.valor_desconto),
      valor_minimo_pedido: Number(cupom.valor_minimo_pedido || 0),
      limite_uso_total: cupom.limite_uso_total,
      limite_uso_por_cliente: cupom.limite_uso_por_cliente || 1,
      valido_ate: cupom.valido_ate,
      status: cupom.status,
      created_at: cupom.created_at,
      updated_at: cupom.updated_at,
    };

    return {
      valid: true,
      cupom: cupomObj,
      discountAmount,
      message: `Cupom ${cleanCode} aplicado: desconto de R$ ${discountAmount.toFixed(2).replace('.', ',')}!`,
    };
  } catch (err: any) {
    return { valid: false, discountAmount: 0, message: err?.message || 'Erro ao validar cupom.' };
  }
}

/**
 * Busca recompensas do programa de fidelidade do restaurante
 */
export async function fetchFidelidadeRecompensas(restauranteId: string): Promise<RecompensaFidelidade[]> {
  if (!supabase || !restauranteId) return [];

  try {
    const { data, error } = await supabase
      .from('recompensas_fidelidade')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .eq('status', 'ativo')
      .order('pontos_necessarios', { ascending: true });

    if (error) {
      console.warn('Aviso ao buscar recompensas de fidelidade (tabela pode não ter sido criada ainda):', error.message);
      return [];
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      restaurante_id: r.restaurante_id,
      titulo: r.titulo,
      descricao: r.descricao,
      pontos_necessarios: Number(r.pontos_necessarios || 0),
      tipo: r.tipo || 'desconto_reais',
      valor_desconto: Number(r.valor_desconto || 0),
      status: r.status || 'ativo',
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  } catch (err: any) {
    console.warn('Aviso ao buscar recompensas:', err?.message || err);
    return [];
  }
}

/**
 * Busca o extrato de pontos do cliente para o restaurante com ordenação e detalhes de pedidos.
 * Realiza consulta direta para evitar erros de join relacional quando colunas de pedidos não estão mapeadas.
 */
export async function fetchCustomerPontosHistorico(
  restauranteId: string,
  clienteId: string,
  clienteTelefone?: string
): Promise<PontosHistorico[]> {
  if (!supabase || !restauranteId || !clienteId) return [];

  try {
    let clientIds = [clienteId];
    const cleanPhone = clienteTelefone ? clienteTelefone.replace(/\D/g, '') : null;
    if (cleanPhone && cleanPhone.length >= 10) {
      try {
        const { data: dupList } = await supabase
          .from('clientes')
          .select('id')
          .eq('restaurante_id', restauranteId)
          .or(`telefone.eq.${cleanPhone},telefone.eq.${clienteTelefone}`);
        if (dupList && dupList.length > 0) {
          clientIds = Array.from(new Set([clienteId, ...dupList.map((c: any) => c.id)]));
        }
      } catch {}
    }

    const { data, error } = await supabase
      .from('pontos_historico')
      .select('id, restaurante_id, cliente_id, pedido_id, pontos, tipo, descricao, created_at')
      .eq('restaurante_id', restauranteId)
      .in('cliente_id', clientIds)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Aviso ao consultar pontos_historico:', error.message);
      return [];
    }

    const rows = data || [];

    return rows.map((row: any) => {
      let cod: string | undefined = undefined;
      if (row.descricao) {
        const match = String(row.descricao).match(/#([a-zA-Z0-9_-]+)/);
        if (match) cod = `#${match[1]}`;
      }

      return {
        id: row.id,
        restaurante_id: row.restaurante_id,
        cliente_id: row.cliente_id,
        pedido_id: row.pedido_id,
        pontos: Number(row.pontos || 0),
        tipo: row.tipo,
        descricao: row.descricao,
        created_at: row.created_at,
        codigo_pedido: cod || undefined,
      };
    });
  } catch (err: any) {
    console.warn('Aviso ao buscar extrato de pontos:', err?.message || err);
    return [];
  }
}

// ============================================================================
// SERVIÇOS ADMINISTRATIVOS: CUPONS, PROMOÇÕES, FIDELIDADE E RECOMPENSAS
// ============================================================================

/**
 * Busca todos os cupons do restaurante com contagem de usos e lista de clientes elegíveis
 */
export async function fetchAdminCupons(restauranteId: string): Promise<Cupom[]> {
  if (!supabase || !restauranteId) return [];

  try {
    const { data: cuponsData, error: cuponsErr } = await supabase
      .from('cupons')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .order('created_at', { ascending: false });

    if (cuponsErr) {
      console.warn('Aviso ao buscar cupons (tabela cupons pode não ter sido criada ainda no banco):', cuponsErr.message);
      return [];
    }

    if (!cuponsData || cuponsData.length === 0) return [];

    const cuponsIds = cuponsData.map((c: any) => c.id);

    // Buscar contagem de usos
    const usosCountMap: Record<string, number> = {};
    try {
      const { data: usosData } = await supabase
        .from('cupons_usos')
        .select('cupom_id')
        .in('cupom_id', cuponsIds);

      (usosData || []).forEach((u: any) => {
        usosCountMap[u.cupom_id] = (usosCountMap[u.cupom_id] || 0) + 1;
      });
    } catch {
      // Ignorar se tabela cupons_usos não existir
    }

    // Buscar clientes elegíveis específicos
    const elegiveisMap: Record<string, string[]> = {};
    try {
      const { data: elegiveisData } = await supabase
        .from('cupom_clientes')
        .select('cupom_id, cliente_id')
        .in('cupom_id', cuponsIds);

      (elegiveisData || []).forEach((e: any) => {
        if (!elegiveisMap[e.cupom_id]) elegiveisMap[e.cupom_id] = [];
        elegiveisMap[e.cupom_id].push(e.cliente_id);
      });
    } catch {
      // Ignorar se tabela cupom_clientes não existir
    }

    return cuponsData.map((c: any) => ({
      id: c.id,
      empresa_id: c.empresa_id,
      restaurante_id: c.restaurante_id,
      codigo: c.codigo,
      descricao: c.descricao,
      tipo_desconto: c.tipo_desconto,
      valor_desconto: Number(c.valor_desconto || 0),
      valor_minimo_pedido: Number(c.valor_minimo_pedido || 0),
      limite_uso_total: c.limite_uso_total,
      limite_uso_por_cliente: Number(c.limite_uso_por_cliente || 1),
      valido_ate: c.valido_ate,
      visivel_no_cardapio: Boolean(c.visivel_no_cardapio),
      status: c.status,
      created_at: c.created_at,
      updated_at: c.updated_at,
      usos_count: usosCountMap[c.id] || 0,
      clientes_elegiveis: elegiveisMap[c.id] || [],
    }));
  } catch (err: any) {
    console.warn('Aviso em fetchAdminCupons:', err?.message || err);
    return [];
  }
}

/**
 * Cria um novo cupom e associa clientes elegíveis se houver
 */
export async function createAdminCupom(params: {
  empresa_id: string;
  restaurante_id: string;
  codigo: string;
  descricao?: string;
  tipo_desconto: 'porcentagem' | 'fixo';
  valor_desconto: number;
  valor_minimo_pedido?: number;
  limite_uso_total?: number | null;
  limite_uso_por_cliente?: number;
  valido_ate?: string | null;
  visivel_no_cardapio?: boolean;
  status?: 'ativo' | 'inativo';
  clientes_elegiveis_ids?: string[];
}): Promise<Cupom> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const cleanCode = params.codigo.trim().toUpperCase();

  const insertPayload = {
    empresa_id: params.empresa_id,
    restaurante_id: params.restaurante_id,
    codigo: cleanCode,
    descricao: params.descricao?.trim() || null,
    tipo_desconto: params.tipo_desconto,
    valor_desconto: params.valor_desconto,
    valor_minimo_pedido: params.valor_minimo_pedido || 0,
    limite_uso_total: params.limite_uso_total || null,
    limite_uso_por_cliente: params.limite_uso_por_cliente || 1,
    valido_ate: params.valido_ate || null,
    visivel_no_cardapio: Boolean(params.visivel_no_cardapio),
    status: params.status || 'ativo',
  };

  const { data, error } = await supabase
    .from('cupons')
    .insert(insertPayload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar cupom:', error);
    throw error || new Error('Falha ao criar cupom. Verifique se a tabela de cupons foi criada no banco.');
  }

  // Inserir clientes elegíveis se especificados
  if (params.clientes_elegiveis_ids && params.clientes_elegiveis_ids.length > 0) {
    try {
      const elegiveisPayload = params.clientes_elegiveis_ids.map((clienteId) => ({
        empresa_id: params.empresa_id,
        restaurante_id: params.restaurante_id,
        cupom_id: data.id,
        cliente_id: clienteId,
      }));

      await supabase.from('cupom_clientes').insert(elegiveisPayload);
    } catch (e) {
      console.warn('Aviso ao vincular clientes elegíveis ao cupom:', e);
    }
  }

  return {
    ...data,
    usos_count: 0,
    clientes_elegiveis: params.clientes_elegiveis_ids || [],
  };
}

/**
 * Atualiza um cupom existente e sincroniza seus clientes elegíveis
 */
export async function updateAdminCupom(
  cupomId: string,
  params: {
    codigo?: string;
    descricao?: string;
    tipo_desconto?: 'porcentagem' | 'fixo';
    valor_desconto?: number;
    valor_minimo_pedido?: number;
    limite_uso_total?: number | null;
    limite_uso_por_cliente?: number;
    valido_ate?: string | null;
    visivel_no_cardapio?: boolean;
    status?: 'ativo' | 'inativo';
    empresa_id?: string;
    restaurante_id?: string;
    clientes_elegiveis_ids?: string[];
  }
): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const updatePayload: any = {
    updated_at: new Date().toISOString(),
  };

  if (params.codigo !== undefined) updatePayload.codigo = params.codigo.trim().toUpperCase();
  if (params.descricao !== undefined) updatePayload.descricao = params.descricao.trim() || null;
  if (params.tipo_desconto !== undefined) updatePayload.tipo_desconto = params.tipo_desconto;
  if (params.valor_desconto !== undefined) updatePayload.valor_desconto = params.valor_desconto;
  if (params.valor_minimo_pedido !== undefined) updatePayload.valor_minimo_pedido = params.valor_minimo_pedido;
  if (params.limite_uso_total !== undefined) updatePayload.limite_uso_total = params.limite_uso_total;
  if (params.limite_uso_por_cliente !== undefined) updatePayload.limite_uso_por_cliente = params.limite_uso_por_cliente;
  if (params.valido_ate !== undefined) updatePayload.valido_ate = params.valido_ate;
  if (params.visivel_no_cardapio !== undefined) updatePayload.visivel_no_cardapio = params.visivel_no_cardapio;
  if (params.status !== undefined) updatePayload.status = params.status;

  const { error } = await supabase
    .from('cupons')
    .update(updatePayload)
    .eq('id', cupomId);

  if (error) {
    console.error('Erro ao atualizar cupom:', error);
    throw error;
  }

  // Sincronizar clientes elegíveis se fornecidos
  if (params.clientes_elegiveis_ids !== undefined && params.empresa_id && params.restaurante_id) {
    try {
      // Remover antigos
      await supabase.from('cupom_clientes').delete().eq('cupom_id', cupomId);

      // Inserir novos
      if (params.clientes_elegiveis_ids.length > 0) {
        const elegiveisPayload = params.clientes_elegiveis_ids.map((clienteId) => ({
          empresa_id: params.empresa_id!,
          restaurante_id: params.restaurante_id!,
          cupom_id: cupomId,
          cliente_id: clienteId,
        }));

        await supabase.from('cupom_clientes').insert(elegiveisPayload);
      }
    } catch (e) {
      console.warn('Aviso ao sincronizar clientes elegíveis do cupom:', e);
    }
  }
}

/**
 * Exclui um cupom
 */
export async function deleteAdminCupom(cupomId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const { error } = await supabase
    .from('cupons')
    .delete()
    .eq('id', cupomId);

  if (error) {
    console.error('Erro ao excluir cupom:', error);
    throw error;
  }
}

/**
 * Alterna status do cupom
 */
export async function toggleAdminCupomStatus(cupomId: string, currentStatus: 'ativo' | 'inativo'): Promise<'ativo' | 'inativo'> {
  const newStatus = currentStatus === 'ativo' ? 'inativo' : 'ativo';
  await updateAdminCupom(cupomId, { status: newStatus });
  return newStatus;
}

/**
 * Busca promoções de acúmulo de valor do restaurante
 */
export async function fetchAdminPromocoes(restauranteId: string): Promise<PromocaoAcumulo[]> {
  if (!supabase || !restauranteId) return [];

  try {
    const { data, error } = await supabase
      .from('promocoes')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Aviso ao buscar promoções (tabela promocoes pode não ter sido criada ainda no banco):', error.message);
      return [];
    }

    return (data || []).map((p: any) => ({
      id: p.id,
      empresa_id: p.empresa_id,
      restaurante_id: p.restaurante_id,
      nome: p.nome,
      descricao: p.descricao,
      tipo: p.tipo || 'acumulo_valor',
      valor_meta: Number(p.valor_meta || 0),
      valor_beneficio: Number(p.valor_beneficio || 0),
      data_inicio: p.data_inicio,
      data_fim: p.data_fim,
      status: p.status || 'ativo',
      created_at: p.created_at,
      updated_at: p.updated_at,
    }));
  } catch (err: any) {
    console.warn('Aviso em fetchAdminPromocoes:', err?.message || err);
    return [];
  }
}

/**
 * Cria uma promoção de acúmulo
 */
export async function createAdminPromocao(params: {
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  descricao?: string;
  valor_meta: number;
  valor_beneficio: number;
  data_inicio?: string | null;
  data_fim?: string | null;
  status?: 'ativo' | 'pausado' | 'encerrado';
}): Promise<PromocaoAcumulo> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const insertPayload = {
    empresa_id: params.empresa_id,
    restaurante_id: params.restaurante_id,
    nome: params.nome.trim(),
    descricao: params.descricao?.trim() || null,
    tipo: 'acumulo_valor',
    valor_meta: params.valor_meta,
    valor_beneficio: params.valor_beneficio,
    data_inicio: params.data_inicio || null,
    data_fim: params.data_fim || null,
    status: params.status || 'ativo',
  };

  const { data, error } = await supabase
    .from('promocoes')
    .insert(insertPayload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar promoção:', error);
    throw error || new Error('Falha ao criar promoção. Verifique se a tabela de promoções foi criada no banco.');
  }

  return {
    ...data,
    valor_meta: Number(data.valor_meta),
    valor_beneficio: Number(data.valor_beneficio),
  };
}

/**
 * Atualiza uma promoção existente
 */
export async function updateAdminPromocao(
  promocaoId: string,
  params: {
    nome?: string;
    descricao?: string;
    valor_meta?: number;
    valor_beneficio?: number;
    data_inicio?: string | null;
    data_fim?: string | null;
    status?: 'ativo' | 'pausado' | 'encerrado';
  }
): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const updatePayload: any = {
    updated_at: new Date().toISOString(),
  };

  if (params.nome !== undefined) updatePayload.nome = params.nome.trim();
  if (params.descricao !== undefined) updatePayload.descricao = params.descricao.trim() || null;
  if (params.valor_meta !== undefined) updatePayload.valor_meta = params.valor_meta;
  if (params.valor_beneficio !== undefined) updatePayload.valor_beneficio = params.valor_beneficio;
  if (params.data_inicio !== undefined) updatePayload.data_inicio = params.data_inicio;
  if (params.data_fim !== undefined) updatePayload.data_fim = params.data_fim;
  if (params.status !== undefined) updatePayload.status = params.status;

  const { error } = await supabase
    .from('promocoes')
    .update(updatePayload)
    .eq('id', promocaoId);

  if (error) {
    console.error('Erro ao atualizar promoção:', error);
    throw error;
  }
}

/**
 * Exclui uma promoção
 */
export async function deleteAdminPromocao(promocaoId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const { error } = await supabase
    .from('promocoes')
    .delete()
    .eq('id', promocaoId);

  if (error) {
    console.error('Erro ao excluir promoção:', error);
    throw error;
  }
}

/**
 * Busca recompensas de fidelidade (Admin - todos os status)
 */
export async function fetchAdminRecompensas(restauranteId: string): Promise<RecompensaFidelidade[]> {
  if (!supabase || !restauranteId) return [];

  try {
    const { data, error } = await supabase
      .from('recompensas_fidelidade')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .order('pontos_necessarios', { ascending: true });

    if (error) {
      console.warn('Aviso ao buscar recompensas (tabela recompensas_fidelidade pode não ter sido criada ainda no banco):', error.message);
      return [];
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      restaurante_id: r.restaurante_id,
      titulo: r.titulo,
      descricao: r.descricao,
      pontos_necessarios: Number(r.pontos_necessarios || 0),
      tipo: r.tipo || 'desconto_reais',
      valor_desconto: Number(r.valor_desconto || 0),
      status: r.status || 'ativo',
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  } catch (err: any) {
    console.warn('Aviso em fetchAdminRecompensas:', err?.message || err);
    return [];
  }
}

/**
 * Cria uma recompensa de fidelidade
 */
export async function createAdminRecompensa(params: {
  restaurante_id: string;
  titulo: string;
  descricao?: string;
  pontos_necessarios: number;
  tipo: 'desconto_reais' | 'desconto_porcentagem' | 'produto_gratis' | 'frete_gratis';
  valor_desconto?: number;
  status?: 'ativo' | 'inativo';
}): Promise<RecompensaFidelidade> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const insertPayload = {
    restaurante_id: params.restaurante_id,
    titulo: params.titulo.trim(),
    descricao: params.descricao?.trim() || null,
    pontos_necessarios: params.pontos_necessarios,
    tipo: params.tipo,
    valor_desconto: params.valor_desconto || 0,
    status: params.status || 'ativo',
  };

  const { data, error } = await supabase
    .from('recompensas_fidelidade')
    .insert(insertPayload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar recompensa:', error);
    throw error || new Error('Falha ao criar recompensa. Verifique se a tabela foi criada no banco.');
  }

  return {
    ...data,
    pontos_necessarios: Number(data.pontos_necessarios),
    valor_desconto: Number(data.valor_desconto),
  };
}

/**
 * Atualiza uma recompensa de fidelidade
 */
export async function updateAdminRecompensa(
  recompensaId: string,
  params: {
    titulo?: string;
    descricao?: string;
    pontos_necessarios?: number;
    tipo?: 'desconto_reais' | 'desconto_porcentagem' | 'produto_gratis' | 'frete_gratis';
    valor_desconto?: number;
    status?: 'ativo' | 'inativo';
  }
): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const updatePayload: any = {
    updated_at: new Date().toISOString(),
  };

  if (params.titulo !== undefined) updatePayload.titulo = params.titulo.trim();
  if (params.descricao !== undefined) updatePayload.descricao = params.descricao.trim() || null;
  if (params.pontos_necessarios !== undefined) updatePayload.pontos_necessarios = params.pontos_necessarios;
  if (params.tipo !== undefined) updatePayload.tipo = params.tipo;
  if (params.valor_desconto !== undefined) updatePayload.valor_desconto = params.valor_desconto;
  if (params.status !== undefined) updatePayload.status = params.status;

  const { error } = await supabase
    .from('recompensas_fidelidade')
    .update(updatePayload)
    .eq('id', recompensaId);

  if (error) {
    console.error('Erro ao atualizar recompensa:', error);
    throw error;
  }
}

/**
 * Exclui uma recompensa de fidelidade
 */
export async function deleteAdminRecompensa(recompensaId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const { error } = await supabase
    .from('recompensas_fidelidade')
    .delete()
    .eq('id', recompensaId);

  if (error) {
    console.error('Erro ao excluir recompensa:', error);
    throw error;
  }
}

/**
 * Atualiza as configurações de fidelidade do restaurante
 */
export async function updateRestauranteFidelidadeConfig(
  restauranteId: string,
  params: {
    fidelidade_ativa: boolean;
    pontos_por_real: number;
    pontos_boas_vindas: number;
    regras_fidelidade?: string;
  }
): Promise<void> {
  if (!supabase) throw new Error('Supabase não inicializado');

  const { error } = await supabase
    .from('restaurantes')
    .update({
      fidelidade_ativa: params.fidelidade_ativa,
      pontos_por_real: params.pontos_por_real,
      pontos_boas_vindas: params.pontos_boas_vindas,
      regras_fidelidade: params.regras_fidelidade?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', restauranteId);

  if (error) {
    console.error('Erro ao atualizar configurações de fidelidade:', error);
    throw error;
  }
}

/**
 * Busca clientes do restaurante com saldo de pontos e histórico de compras
 */
export async function fetchAdminClientesFidelidade(restauranteId: string): Promise<ClienteResumoFidelidade[]> {
  if (!supabase || !restauranteId) return [];

  try {
    // 1. Buscar todos os clientes do restaurante
    const { data, error } = await supabase
      .from('clientes')
      .select('*')
      .eq('restaurante_id', restauranteId);

    if (error) {
      console.warn('Aviso ao buscar clientes do restaurante:', error.message);
      return [];
    }

    // 2. Buscar lançamentos do extrato de pontos (pontos_historico) para somar os pontos reais de cada cliente
    const { data: histData } = await supabase
      .from('pontos_historico')
      .select('cliente_id, pontos')
      .eq('restaurante_id', restauranteId);

    const histTotalByClient: Record<string, number> = {};
    if (histData && Array.isArray(histData)) {
      histData.forEach((h: any) => {
        if (h.cliente_id) {
          histTotalByClient[h.cliente_id] = (histTotalByClient[h.cliente_id] || 0) + Number(h.pontos || 0);
        }
      });
    }

    // 3. Buscar pedidos do restaurante para consolidar total_pedidos e total_gasto caso as colunas estejam desatualizadas
    const { data: pedidosData } = await supabase
      .from('pedidos')
      .select('cliente_id, cliente_telefone, total, subtotal, status')
      .eq('restaurante_id', restauranteId);

    const pedidosCountByCli: Record<string, number> = {};
    const gastoByCli: Record<string, number> = {};
    const pedidosCountByPhone: Record<string, number> = {};
    const gastoByPhone: Record<string, number> = {};

    if (pedidosData && Array.isArray(pedidosData)) {
      pedidosData.forEach((p: any) => {
        if (p.status !== 'cancelado') {
          const val = Number(p.total || p.subtotal || 0);
          if (p.cliente_id) {
            pedidosCountByCli[p.cliente_id] = (pedidosCountByCli[p.cliente_id] || 0) + 1;
            gastoByCli[p.cliente_id] = (gastoByCli[p.cliente_id] || 0) + val;
          }
          if (p.cliente_telefone) {
            const cleanP = String(p.cliente_telefone).replace(/\D/g, '');
            if (cleanP) {
              pedidosCountByPhone[cleanP] = (pedidosCountByPhone[cleanP] || 0) + 1;
              gastoByPhone[cleanP] = (gastoByPhone[cleanP] || 0) + val;
            }
          }
        }
      });
    }

    // 4. Mapear clientes consolidando os pontos de qualquer coluna legada e do extrato
    const list: ClienteResumoFidelidade[] = (data || []).map((c: any) => {
      const cleanPhone = c.telefone ? String(c.telefone).replace(/\D/g, '') : '';
      const colSaldo = Number(c.pontos_saldo ?? c.pontos ?? c.pontos_fidelidade ?? 0);
      const histSaldo = histTotalByClient[c.id] || 0;
      const finalSaldo = Math.max(colSaldo, histSaldo);

      const pedidosFromDb = Number(c.total_pedidos || 0);
      const pedidosFromPed = (c.id && pedidosCountByCli[c.id]) || (cleanPhone && pedidosCountByPhone[cleanPhone]) || 0;
      const finalPedidos = Math.max(pedidosFromDb, pedidosFromPed);

      const gastoFromDb = Number(c.total_gasto || 0);
      const gastoFromPed = (c.id && gastoByCli[c.id]) || (cleanPhone && gastoByPhone[cleanPhone]) || 0;
      const finalGasto = Math.max(gastoFromDb, gastoFromPed);

      // Auto-cura: se o saldo do extrato for maior que o registrado na coluna clientes, atualiza no banco
      if (histSaldo > colSaldo) {
        Promise.resolve(
          supabase
            .from('clientes')
            .update({ pontos_saldo: finalSaldo, updated_at: new Date().toISOString() })
            .eq('id', c.id)
        ).catch(() => {});
      }

      return {
        id: c.id,
        empresa_id: c.empresa_id,
        restaurante_id: c.restaurante_id,
        nome: c.nome || 'Cliente',
        telefone: c.telefone || '',
        cpf: c.documento || c.cpf || undefined,
        email: c.email || undefined,
        pontos_saldo: finalSaldo,
        total_pedidos: finalPedidos,
        total_gasto: finalGasto,
        created_at: c.created_at,
        updated_at: c.updated_at,
      };
    });

    // Ordena por maior saldo de pontos de forma segura na memória
    list.sort((a, b) => b.pontos_saldo - a.pontos_saldo);

    return list;
  } catch (err: any) {
    console.warn('Aviso em fetchAdminClientesFidelidade:', err?.message || err);
    return [];
  }
}

/**
 * Reconcilia e credita retroativamente pontos pendentes de todos os clientes do restaurante
 */
export async function reconcileAllClientsFidelity(restauranteId: string): Promise<{ reconciledClientsCount: number; totalPointsAdded: number }> {
  if (!supabase || !restauranteId) return { reconciledClientsCount: 0, totalPointsAdded: 0 };

  try {
    const { data: restFid } = await supabase
      .from('restaurantes')
      .select('fidelidade_ativa, pontos_por_real, pontos_boas_vindas')
      .eq('id', restauranteId)
      .maybeSingle();

    if (!restFid) return { reconciledClientsCount: 0, totalPointsAdded: 0 };

    const pPorReal = Number(restFid.pontos_por_real != null ? restFid.pontos_por_real : 1);

    const { data: clientes } = await supabase
      .from('clientes')
      .select('id, telefone, pontos_saldo, pontos, pontos_fidelidade')
      .eq('restaurante_id', restauranteId);

    if (!clientes || clientes.length === 0) return { reconciledClientsCount: 0, totalPointsAdded: 0 };

    const { data: pedidos } = await supabase
      .from('pedidos')
      .select('id, cliente_id, cliente_telefone, subtotal, total, status, codigo_pedido, created_at')
      .eq('restaurante_id', restauranteId)
      .neq('status', 'cancelado');

    const { data: histData } = await supabase
      .from('pontos_historico')
      .select('id, cliente_id, pedido_id, pontos, tipo')
      .eq('restaurante_id', restauranteId);

    const existingPedidoPoints = new Set<string>();
    const histSumByClient: Record<string, number> = {};

    if (histData && Array.isArray(histData)) {
      histData.forEach((h: any) => {
        if (h.pedido_id) existingPedidoPoints.add(h.pedido_id);
        if (h.cliente_id) {
          histSumByClient[h.cliente_id] = (histSumByClient[h.cliente_id] || 0) + Number(h.pontos || 0);
        }
      });
    }

    let totalPointsAdded = 0;
    let reconciledCount = 0;
    const itemsToInsert: any[] = [];

    const clientByPhone: Record<string, any> = {};
    clientes.forEach((c) => {
      if (c.telefone) {
        const clean = String(c.telefone).replace(/\D/g, '');
        if (clean) clientByPhone[clean] = c;
      }
    });

    if (pedidos && Array.isArray(pedidos)) {
      pedidos.forEach((p) => {
        if (!existingPedidoPoints.has(p.id)) {
          let cli = clientes.find((c) => c.id === p.cliente_id);
          if (!cli && p.cliente_telefone) {
            const clean = String(p.cliente_telefone).replace(/\D/g, '');
            cli = clientByPhone[clean];
          }

          if (cli) {
            const sub = Number(p.subtotal || p.total || 0);
            const pts = Math.floor(sub * pPorReal);
            if (pts > 0) {
              const cod = p.codigo_pedido ? ` #${p.codigo_pedido}` : '';
              itemsToInsert.push({
                restaurante_id: restauranteId,
                cliente_id: cli.id,
                pedido_id: p.id,
                pontos: pts,
                tipo: 'ganho_pedido',
                descricao: `Pontos recuperados do pedido${cod}`,
              });
              histSumByClient[cli.id] = (histSumByClient[cli.id] || 0) + pts;
              totalPointsAdded += pts;
              existingPedidoPoints.add(p.id);
            }
          }
        }
      });
    }

    if (itemsToInsert.length > 0) {
      await supabase.from('pontos_historico').insert(itemsToInsert);
    }

    for (const c of clientes) {
      const curCol = Number(c.pontos_saldo ?? c.pontos ?? c.pontos_fidelidade ?? 0);
      const curHist = histSumByClient[c.id] || 0;
      const targetSaldo = Math.max(curCol, curHist);

      if (targetSaldo !== Number(c.pontos_saldo || 0)) {
        await supabase
          .from('clientes')
          .update({ pontos_saldo: targetSaldo, updated_at: new Date().toISOString() })
          .eq('id', c.id);
        reconciledCount++;
      }
    }

    return { reconciledClientsCount: reconciledCount, totalPointsAdded };
  } catch (err) {
    console.warn('Erro ao reconciliar todos os pontos de clientes:', err);
    return { reconciledClientsCount: 0, totalPointsAdded: 0 };
  }
}

/**
 * Busca progresso de clientes nas promoções ativas
 */
export async function fetchAdminPromocoesProgresso(restauranteId: string): Promise<PromocaoProgressoCliente[]> {
  if (!supabase || !restauranteId) return [];

  try {
    const { data, error } = await supabase
      .from('promocao_progresso_clientes')
      .select('id, promocao_id, cliente_id, restaurante_id, valor_acumulado, beneficio_disponivel, total_beneficio_resgatado, created_at, updated_at, clientes(id, nome, telefone), promocoes(id, nome, valor_meta, valor_beneficio, status)')
      .eq('restaurante_id', restauranteId)
      .order('valor_acumulado', { ascending: false });

    if (error) {
      console.warn('Aviso ao buscar progresso de promoções (tabela pode não ter sido criada ainda):', error.message);
      return [];
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      promocao_id: row.promocao_id,
      cliente_id: row.cliente_id,
      restaurante_id: row.restaurante_id,
      valor_acumulado: Number(row.valor_acumulado || 0),
      beneficio_disponivel: Number(row.beneficio_disponivel || 0),
      total_beneficio_resgatado: Number(row.total_beneficio_resgatado || 0),
      created_at: row.created_at,
      updated_at: row.updated_at,
      cliente: row.clientes ? {
        id: row.clientes.id,
        nome: row.clientes.nome,
        telefone: row.clientes.telefone,
      } : undefined,
      promocao: row.promocoes ? {
        id: row.promocoes.id,
        empresa_id: '',
        restaurante_id: restauranteId,
        nome: row.promocoes.nome,
        tipo: 'acumulo_valor',
        valor_meta: Number(row.promocoes.valor_meta || 0),
        valor_beneficio: Number(row.promocoes.valor_beneficio || 0),
        status: row.promocoes.status || 'ativo',
        created_at: '',
        updated_at: '',
      } : undefined,
    }));
  } catch (err: any) {
    console.warn('Aviso em fetchAdminPromocoesProgresso:', err?.message || err);
    return [];
  }
}

/**
 * Resgata uma recompensa de fidelidade debitando os pontos do cliente no restaurante
 */
export async function redeemRewardWithPoints(params: {
  restauranteId: string;
  clienteId: string;
  recompensa: RecompensaFidelidade;
}): Promise<{ success: boolean; error?: string; newBalance?: number }> {
  if (!supabase) {
    return { success: false, error: 'Supabase não configurado.' };
  }

  try {
    // 1. Verificar saldo atual do cliente somando o histórico ou lendo o perfil
    let currentBalance = 0;
    try {
      const { data: ptsData } = await supabase
        .from('pontos_historico')
        .select('pontos')
        .eq('restaurante_id', params.restauranteId)
        .eq('cliente_id', params.clienteId);

      if (ptsData && ptsData.length > 0) {
        currentBalance = ptsData.reduce((sum: number, row: any) => sum + (Number(row.pontos) || 0), 0);
      } else {
        const { data: cliente } = await supabase
          .from('clientes')
          .select('*')
          .eq('id', params.clienteId)
          .eq('restaurante_id', params.restauranteId)
          .maybeSingle();

        if (cliente) {
          currentBalance = Number(cliente.pontos_saldo || cliente.pontos || 0);
        }
      }
    } catch {
      // fallback
    }

    if (currentBalance < params.recompensa.pontos_necessarios) {
      return {
        success: false,
        error: `Saldo insuficiente. Você tem ${currentBalance} pontos e precisa de ${params.recompensa.pontos_necessarios} pontos.`,
      };
    }

    const newBalance = currentBalance - params.recompensa.pontos_necessarios;

    // 2. Registrar no extrato de pontos o débito
    try {
      await supabase.from('pontos_historico').insert({
        restaurante_id: params.restauranteId,
        cliente_id: params.clienteId,
        pontos: -params.recompensa.pontos_necessarios,
        tipo: 'resgate_recompensa',
        descricao: `Resgate da recompensa: ${params.recompensa.titulo}`,
      });
    } catch (ptsErr) {
      console.warn('Aviso ao registrar débito de pontos:', ptsErr);
    }

    // 3. Atualizar saldo do cliente de forma segura se a coluna existir
    try {
      await supabase
        .from('clientes')
        .update({
          pontos_saldo: newBalance,
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.clienteId)
        .eq('restaurante_id', params.restauranteId);
    } catch {
      // Ignora erro se coluna não existir
    }

    return { success: true, newBalance };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao resgatar recompensa.' };
  }
}

/**
 * Atualiza dados cadastrais do cliente no restaurante específico
 */
export async function updateCustomerProfile(params: {
  clienteId: string;
  restauranteId: string;
  nome?: string;
  telefone?: string;
  email?: string;
  documento?: string;
}): Promise<{ success: boolean; error?: string; profile?: PublicCustomerProfile }> {
  if (!supabase) {
    return { success: false, error: 'Supabase não configurado.' };
  }

  try {
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (params.nome !== undefined) updatePayload.nome = params.nome.trim();
    if (params.telefone !== undefined) updatePayload.telefone = params.telefone.replace(/\D/g, '');
    if (params.email !== undefined) updatePayload.email = params.email.trim() || null;
    if (params.documento !== undefined) updatePayload.documento = params.documento.trim() || null;

    const { data, error } = await supabase
      .from('clientes')
      .update(updatePayload)
      .eq('id', params.clienteId)
      .eq('restaurante_id', params.restauranteId)
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Erro ao atualizar dados do perfil.' };
    }

    return {
      success: true,
      profile: {
        id: data.id,
        nome: data.nome,
        telefone: data.telefone,
        email: data.email,
        documento: data.documento,
        pontos_fidelidade: Number(data.pontos_saldo || 0),
        total_pedidos: Number(data.total_pedidos || 0),
        has_password: Boolean(data.has_password),
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao atualizar perfil do cliente.' };
  }
}

/**
 * Atualiza o endereço salvo de entrega do cliente no restaurante específico
 */
export async function updateCustomerAddress(params: {
  clienteId: string;
  restauranteId: string;
  endereco: CustomerAddress;
}): Promise<{ success: boolean; error?: string }> {
  if (!supabase) {
    return { success: false, error: 'Supabase não configurado.' };
  }

  try {
    const enderecoPayload = {
      cep: params.endereco.cep.trim(),
      logradouro: params.endereco.rua.trim(),
      rua: params.endereco.rua.trim(),
      numero: params.endereco.numero.trim(),
      bairro: params.endereco.bairro.trim(),
      cidade: params.endereco.cidade.trim(),
      estado: (params.endereco.estado || 'MG').trim().toUpperCase().substring(0, 2),
      complemento: params.endereco.complemento?.trim() || null,
      referencia: params.endereco.referencia?.trim() || null,
    };

    const { error } = await supabase
      .from('clientes')
      .update({
        endereco_entrega: enderecoPayload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.clienteId)
      .eq('restaurante_id', params.restauranteId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao atualizar endereço do cliente.' };
  }
}

/**
 * Busca completa e agregada dos clientes do restaurante com histórico de pedidos reais
 * Processa métricas, comportamento, status de retenção e evolução de compras
 */
export async function fetchAdminClientesCRM(restauranteId: string): Promise<ClienteCRMItem[]> {
  if (!supabase || !restauranteId) return [];

  try {
    // 1. Busca os clientes cadastrados do restaurante
    const { data: rawClientes, error: clientesErr } = await supabase
      .from('clientes')
      .select('*')
      .eq('restaurante_id', restauranteId);

    if (clientesErr) {
      console.warn('Aviso ao consultar clientes:', clientesErr.message);
    }

    // 2. Busca todos os pedidos do restaurante (com itens e complementos)
    const orders = await fetchOrdersFromDatabase(restauranteId);

    const clientesList = rawClientes || [];

    // 3. Processa e calcula métricas em memória com alta performance
    return processClientesCRM(clientesList, orders, restauranteId);
  } catch (err: any) {
    console.error('Erro ao buscar CRM de clientes:', err);
    throw new Error(err?.message || 'Falha ao carregar lista de clientes do restaurante.');
  }
}

/**
 * Atualiza o token FCM (Push Notifications) do restaurante logado no Supabase.
 * Tabela: public.restaurantes
 * Chave primária: id
 * Coluna: fcm_token
 */
export async function updateRestauranteFcmToken(
  restauranteId: string,
  fcmToken: string
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Supabase não configurado.' };
  }

  if (!restauranteId || !fcmToken) {
    return { success: false, error: 'Restaurante ID e FCM Token são obrigatórios.' };
  }

  try {
    const { error } = await supabase
      .from('restaurantes')
      .update({
        fcm_token: fcmToken,
        updated_at: new Date().toISOString(),
      })
      .eq('id', restauranteId);

    if (error) {
      console.error('[FCM] Erro ao salvar fcm_token no Supabase:', error.message);
      return { success: false, error: error.message };
    }

    console.log('[FCM] Token salvo com sucesso para o restaurante:', restauranteId);
    return { success: true };
  } catch (err: any) {
    console.error('[FCM] Exceção ao atualizar fcm_token:', err);
    return { success: false, error: err?.message || 'Erro inesperado ao salvar fcm_token.' };
  }
}

/**
 * Consulta todas as avaliações e resumo estatístico de um restaurante
 * Executa consulta direta ao Supabase com fallback seguro
 */
export async function fetchRestauranteAvaliacoes(restauranteId: string): Promise<{
  avaliacoes: Avaliacao[];
  stats: {
    media: number;
    total: number;
    totalPeriodo?: number;
    distribuicao: Record<number, number>;
    periodo: string;
    periodoLabel: string;
  };
  config: AvaliacoesConfig;
}> {
  if (!restauranteId) {
    return {
      avaliacoes: [],
      stats: {
        media: 5.0,
        total: 0,
        distribuicao: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        periodo: '30_dias',
        periodoLabel: 'Últimos 30 dias',
      },
      config: {
        avaliacoes_visiveis_cardapio: true,
        avaliacoes_permitir_clientes: true,
        avaliacoes_periodo_calculo: '30_dias',
      },
    };
  }

  // 1. Prioriza consulta direta ao Supabase (evita bloqueios de rota e SPA fallback)
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: revs, error: revsErr } = await supabase
        .from('avaliacoes')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('created_at', { ascending: false });

      if (revsErr) {
        console.warn('[Avaliações Supabase] Aviso ao buscar avaliações:', revsErr.message);
      }

      const { data: rest } = await supabase
        .from('restaurantes')
        .select('avaliacoes_visiveis_cardapio, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo, nota_media, total_avaliacoes')
        .eq('id', restauranteId)
        .maybeSingle();

      const avaliacoes: Avaliacao[] = revs || [];
      const config: AvaliacoesConfig = {
        avaliacoes_visiveis_cardapio: rest?.avaliacoes_visiveis_cardapio ?? true,
        avaliacoes_permitir_clientes: rest?.avaliacoes_permitir_clientes ?? true,
        avaliacoes_periodo_calculo: (rest?.avaliacoes_periodo_calculo || '30_dias') as any,
      };

      // Distribuição de 1 a 5 estrelas
      const distribuicao: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
      avaliacoes.forEach((a) => {
        const nota = Math.min(5, Math.max(1, Math.round(Number(a.avaliacao || 5))));
        distribuicao[nota] = (distribuicao[nota] || 0) + 1;
      });

      // Cálculo da nota média no período configurado
      let days = 30;
      if (config.avaliacoes_periodo_calculo === '60_dias') days = 60;
      else if (config.avaliacoes_periodo_calculo === '90_dias') days = 90;

      const cutoffDate = Date.now() - days * 24 * 60 * 60 * 1000;
      const periodAvaliacoes = avaliacoes.filter(
        (a) => new Date(a.created_at).getTime() >= cutoffDate
      );

      const targetList = periodAvaliacoes.length > 0 ? periodAvaliacoes : avaliacoes;
      let computedMedia = 5.0;
      if (targetList.length > 0) {
        const sum = targetList.reduce((acc, cur) => acc + Number(cur.avaliacao || 0), 0);
        computedMedia = Number((sum / targetList.length).toFixed(1));
      } else if (rest?.nota_media) {
        computedMedia = Number(Number(rest.nota_media).toFixed(1));
      }

      return {
        avaliacoes,
        stats: {
          media: computedMedia,
          total: avaliacoes.length,
          totalPeriodo: periodAvaliacoes.length,
          distribuicao,
          periodo: config.avaliacoes_periodo_calculo,
          periodoLabel:
            config.avaliacoes_periodo_calculo === '60_dias'
              ? 'Últimos 60 dias'
              : config.avaliacoes_periodo_calculo === '90_dias'
              ? 'Últimos 90 dias'
              : 'Últimos 30 dias',
        },
        config,
      };
    } catch (dbErr) {
      console.warn('[Avaliações Supabase Direct Error]:', dbErr);
    }
  }

  // 2. Fallback via rota da API apenas se retornar JSON válido
  try {
    const res = await fetch(`/api/avaliacoes?restauranteId=${encodeURIComponent(restauranteId)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.success) {
        return {
          avaliacoes: data.avaliacoes || [],
          stats: data.stats || {
            media: 5.0,
            total: 0,
            distribuicao: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
            periodo: '30_dias',
            periodoLabel: 'Últimos 30 dias',
          },
          config: data.config || {
            avaliacoes_visiveis_cardapio: true,
            avaliacoes_permitir_clientes: true,
            avaliacoes_periodo_calculo: '30_dias',
          },
        };
      }
    }
  } catch {}

  return {
    avaliacoes: [],
    stats: {
      media: 5.0,
      total: 0,
      distribuicao: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      periodo: '30_dias',
      periodoLabel: 'Últimos 30 dias',
    },
    config: {
      avaliacoes_visiveis_cardapio: true,
      avaliacoes_permitir_clientes: true,
      avaliacoes_periodo_calculo: '30_dias',
    },
  };
}

/**
 * Envia uma avaliação de pedido pelo cliente
 * Insere diretamente na tabela public.avaliacoes com recálculo automático da nota
 */
export async function submitClienteAvaliacao(payload: {
  restauranteId: string;
  pedidoId?: string;
  clienteId?: string;
  avaliacao: number;
  comentario?: string;
  clienteNome?: string;
  clienteTelefone?: string;
}): Promise<{ success: boolean; error?: string; nota_media?: number; total_avaliacoes?: number }> {
  if (!payload.restauranteId) {
    return { success: false, error: 'Restaurante não informado.' };
  }

  const nota = parseInt(String(payload.avaliacao), 10);
  if (isNaN(nota) || nota < 1 || nota > 5) {
    return { success: false, error: 'Nota deve ser entre 1 e 5 estrelas.' };
  }

  // 1. Tentar inserção direta no Supabase
  if (isSupabaseConfigured && supabase) {
    try {
      // Checa se o restaurante permite avaliações e busca empresa_id
      const { data: rest, error: restErr } = await supabase
        .from('restaurantes')
        .select('id, empresa_id, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo')
        .eq('id', payload.restauranteId)
        .maybeSingle();

      if (restErr || !rest) {
        return { success: false, error: 'Restaurante não encontrado.' };
      }

      if (rest.avaliacoes_permitir_clientes === false) {
        return { success: false, error: 'As avaliações estão desativadas para este restaurante no momento.' };
      }

      const empresaId = rest.empresa_id;

      // Se possui pedidoId, checar se já foi avaliado
      if (payload.pedidoId) {
        const { data: existingReview } = await supabase
          .from('avaliacoes')
          .select('id')
          .eq('pedido_id', payload.pedidoId)
          .maybeSingle();

        if (existingReview) {
          return { success: false, error: 'Este pedido já foi avaliado anteriormente. Obrigado!' };
        }
      }

      const insertPayload = {
        empresa_id: empresaId,
        restaurante_id: payload.restauranteId,
        cliente_id: payload.clienteId || null,
        pedido_id: payload.pedidoId || null,
        avaliacao: nota,
        comentario: payload.comentario ? payload.comentario.trim() : null,
        cliente_nome: payload.clienteNome ? payload.clienteNome.trim() : 'Cliente',
        cliente_telefone: payload.clienteTelefone ? payload.clienteTelefone.replace(/\D/g, '') : null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { data: inserted, error: insertErr } = await supabase
        .from('avaliacoes')
        .insert([insertPayload])
        .select()
        .single();

      if (insertErr) {
        console.error('[Supabase Avaliação Insert Error]:', insertErr);
      } else {
        // Recalcular nota média
        let novaMedia = nota;
        let novoTotal = 1;

        try {
          const { data: rpcRes } = await supabase.rpc('recalcular_nota_restaurante', {
            p_restaurante_id: payload.restauranteId,
          });
          if (rpcRes && rpcRes.length > 0) {
            novaMedia = Number(rpcRes[0].nova_nota_media);
            novoTotal = Number(rpcRes[0].novo_total_avaliacoes);
          }
        } catch {
          // Fallback de recálculo em JS
          try {
            const { data: allRevs } = await supabase
              .from('avaliacoes')
              .select('avaliacao')
              .eq('restaurante_id', payload.restauranteId);

            if (allRevs && allRevs.length > 0) {
              const sum = allRevs.reduce((acc, c) => acc + Number(c.avaliacao || 0), 0);
              novaMedia = Number((sum / allRevs.length).toFixed(1));
              novoTotal = allRevs.length;

              await supabase
                .from('restaurantes')
                .update({
                  nota_media: novaMedia,
                  total_avaliacoes: novoTotal,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', payload.restauranteId);
            }
          } catch {}
        }

        return {
          success: true,
          nota_media: novaMedia,
          total_avaliacoes: novoTotal,
        };
      }
    } catch (e: any) {
      console.warn('[Avaliação Supabase Direct Error]:', e);
    }
  }

  // 2. Fallback via API backend (com verificação rigorosa de content-type)
  try {
    const res = await fetch('/api/public/avaliacoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok && data.success) {
        return {
          success: true,
          nota_media: data.nota_media,
          total_avaliacoes: data.total_avaliacoes,
        };
      } else if (data?.error) {
        return { success: false, error: data.error };
      }
    }
  } catch (err: any) {
    console.error('Erro na chamada da API de avaliação:', err);
  }

  return { success: false, error: 'Não foi possível registrar sua avaliação. Tente novamente.' };
}

/**
 * Salva as configurações de avaliação do restaurante
 */
export async function updateRestauranteAvaliacoesConfig(
  restauranteId: string,
  config: AvaliacoesConfig
): Promise<{ success: boolean; error?: string; restaurante?: any }> {
  if (!restauranteId) {
    return { success: false, error: 'Restaurante ID não informado.' };
  }

  // 1. Tenta atualizar direto pelo cliente Supabase
  if (isSupabaseConfigured && supabase) {
    try {
      const updateData = {
        avaliacoes_visiveis_cardapio: Boolean(config.avaliacoes_visiveis_cardapio),
        avaliacoes_permitir_clientes: Boolean(config.avaliacoes_permitir_clientes),
        avaliacoes_periodo_calculo: config.avaliacoes_periodo_calculo || '30_dias',
        updated_at: new Date().toISOString(),
      };

      const { data: updated, error: updateErr } = await supabase
        .from('restaurantes')
        .update(updateData)
        .eq('id', restauranteId)
        .select('id, avaliacoes_visiveis_cardapio, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo, nota_media, total_avaliacoes')
        .maybeSingle();

      if (!updateErr && updated) {
        try {
          await supabase.rpc('recalcular_nota_restaurante', { p_restaurante_id: restauranteId });
        } catch {}

        return { success: true, restaurante: updated };
      }
    } catch (e) {
      console.warn('[Update Config Supabase Direct Error]:', e);
    }
  }

  // 2. Fallback via API backend (com verificação rigorosa de content-type)
  try {
    const res = await fetch('/api/admin/avaliacoes-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restauranteId,
        ...config,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok && data.success) {
        return { success: true, restaurante: data.restaurante };
      }
      return { success: false, error: data?.error || 'Erro ao salvar configurações.' };
    }
  } catch (err: any) {
    console.error('Erro na chamada da API admin config:', err);
  }

  return { success: false, error: 'Falha ao salvar configurações de avaliação.' };
}


