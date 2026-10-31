import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';

export interface DapiConnectionResponse {
  success: boolean;
  qrcode?: string | null;
  qrCodeImage?: string | null;
  qrCode?: string | null;
  qrCodeUpdatedAt?: string | null;
  base64?: string | null;
  status?: DapiConnectionState | string | null;
  connected?: boolean;
  expired?: boolean;
  message?: string | null;
  error?: string | null;
  sessionId?: string | null;
  statusCode?: number;
}

export type DapiConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qrcode'
  | 'connected'
  | 'expired'
  | 'error';

export interface DapiStatusResult {
  connected: boolean;
  status: DapiConnectionState;
  isExpired: boolean;
  sessionId?: string | null;
  message?: string | null;
  rawStatus?: string | null;
  details?: any;
}

/**
 * Normaliza o QR Code da D-API para renderização segura em tag <img>.
 * Suporta:
 * 1. Data URLs (data:image/png;base64,...)
 * 2. URLs diretas HTTP / HTTPS
 * 3. Base64 puro de imagem (prefixa data:image/png;base64,)
 * 4. Strings de pareamento do WhatsApp (gera QR Code via biblioteca qrcode)
 */
export async function formatQrCodeSource(rawQr?: string | null): Promise<string | null> {
  if (!rawQr || typeof rawQr !== 'string') return null;
  const trimmed = rawQr.trim();
  if (!trimmed) return null;

  // 1. Data URL pronta
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  // 2. URL externa de imagem
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // 3. Imagem em Base64 pura
  const isLikelyBase64Image =
    trimmed.length > 80 &&
    /^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) &&
    !trimmed.includes('@') &&
    !trimmed.includes(',');

  if (isLikelyBase64Image) {
    const cleanBase64 = trimmed.replace(/[\r\n]/g, '');
    return `data:image/png;base64,${cleanBase64}`;
  }

  // 4. String de conexão / pareamento (ex: padrão WhatsApp 2@abc... ou similar)
  // Converte a string de pareamento em imagem QR Code de alta resolução
  try {
    const generatedDataUrl = await QRCode.toDataURL(trimmed, {
      width: 320,
      margin: 2,
      color: {
        dark: '#111827',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    });
    return generatedDataUrl;
  } catch (err) {
    console.warn('[D-API formatQrCodeSource] Falha ao converter string em QR code visual:', err);
    return trimmed;
  }
}

/**
 * Chama a rota de conexão da D-API utilizando exclusivamente o backend seguro (/api/dapi/sessions/:sessionId/qr).
 * A DAPI_API_KEY permanece isolada no servidor, sem exposição no frontend.
 */
export async function connectDapiWhatsApp(sessionId: string): Promise<DapiConnectionResponse> {
  const cleanSessionId = sessionId?.trim();
  if (!cleanSessionId) {
    return {
      success: false,
      error: 'ID da sessão D-API não informado.',
    };
  }

  try {
    const resp = await fetch(`/api/dapi/sessions/${encodeURIComponent(cleanSessionId)}/qr`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json, image/png, text/plain, */*',
      },
    });

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('image/')) {
      const blob = await resp.blob();
      if (!blob || blob.size === 0) {
        return {
          success: false,
          error: 'Imagem binária do QR Code recebida vazia da D-API.',
          sessionId: cleanSessionId,
        };
      }
      const objectUrl = URL.createObjectURL(blob);
      return {
        success: true,
        qrcode: objectUrl,
        qrCodeImage: objectUrl,
        base64: objectUrl,
        status: 'qrcode',
        sessionId: cleanSessionId,
      };
    }

    const json = await resp.json().catch(() => null);

    if (json) {
      if (json.expired === true || json.status === 'expired') {
        return {
          success: false,
          connected: false,
          expired: true,
          status: 'expired',
          error: json.error || 'O token da sessão D-API expirou. Clique em Atualizar QR Code para renovar.',
          sessionId: cleanSessionId,
        };
      }

      if (json.connected === true || json.status === 'connected') {
        return {
          success: true,
          connected: true,
          expired: false,
          status: 'connected',
          sessionId: cleanSessionId,
        };
      }

      // Extrai campos documentados pela D-API (qrCodeImage, qrCode, qrcode, qrCodeUpdatedAt)
      const rawQr = json.qrcode || json.qrCodeImage || json.qrCode || json.base64 || json.qr || json.data;
      if (rawQr && typeof rawQr === 'string' && rawQr.trim() !== '') {
        const formatted = await formatQrCodeSource(rawQr);
        if (formatted) {
          return {
            success: true,
            qrcode: formatted,
            qrCodeImage: json.qrCodeImage || formatted,
            qrCode: json.qrCode || null,
            qrCodeUpdatedAt: json.qrCodeUpdatedAt || null,
            base64: formatted,
            status: json.status || 'qrcode',
            sessionId: cleanSessionId,
          };
        }
      }

      if (!resp.ok) {
        return {
          success: false,
          error: json.error || json.message || `Erro ${resp.status} da D-API ao obter QR Code.`,
          statusCode: resp.status,
          sessionId: cleanSessionId,
        };
      }
    }
  } catch (err: any) {
    console.warn('[D-API Service] Falha ao solicitar QR Code pelo servidor:', err);
    return {
      success: false,
      error: err?.message || 'Falha de comunicação ao obter QR Code da D-API.',
      sessionId: cleanSessionId,
    };
  }

  return {
    success: false,
    error: 'QR Code não disponível na D-API no momento. Tente novamente em instantes.',
    sessionId: cleanSessionId,
  };
}

/**
 * Dispara a chamada PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
 * através do backend seguro, para atualizar a conexão na D-API
 */
export async function updateDapiCloudConnection(id: string): Promise<any> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  try {
    const proxyResp = await fetch(`/api/dapi/connections/cloud-api/${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    return await proxyResp.json().catch(() => null);
  } catch (proxyErr) {
    console.warn('[D-API Service] PATCH cloud-api proxy falhou:', proxyErr);
    return null;
  }
}

/**
 * Atualiza o QR Code: aciona a chamada em PATCH /api/dapi/connections/cloud-api/{id}
 * e em seguida obtém o QR Code atualizado da D-API
 */
export async function refreshDapiQrCode(id: string): Promise<DapiConnectionResponse> {
  const cleanId = id?.trim();
  if (!cleanId) {
    return {
      success: false,
      error: 'ID da sessão/conexão D-API não informado.',
    };
  }

  // 1. Executa a chamada em PATCH pelo backend para atualizar a conexão na D-API
  try {
    await updateDapiCloudConnection(cleanId);
  } catch (patchErr) {
    console.warn('[D-API Service] Aviso ao executar PATCH de atualização:', patchErr);
  }

  // 2. Em seguida, busca e retorna o QR Code atualizado da sessão
  return await connectDapiWhatsApp(cleanId);
}

/**
 * Dispara requisição DELETE para a D-API através do backend (/api/dapi/sessions/:sessionId)
 * para encerrar a sessão do WhatsApp.
 * Só confirma a desconexão se a D-API responder com sucesso.
 */
export async function disconnectDapiWhatsApp(
  sessionId: string,
  restauranteId?: string
): Promise<{ success: boolean; message?: string; error?: string; statusCode?: number }> {
  const cleanSessionId = sessionId?.trim();
  if (!cleanSessionId) {
    return { success: false, error: 'ID da sessão não informado.' };
  }

  try {
    const proxyResp = await fetch(`/api/dapi/sessions/${encodeURIComponent(cleanSessionId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restauranteId }),
    });

    const json = await proxyResp.json().catch(() => null);

    if (proxyResp.ok && json?.success) {
      return {
        success: true,
        message: json.message || 'WhatsApp desconectado com sucesso na D-API.',
      };
    }

    const errorMsg = json?.error || json?.message || `Falha ao desconectar na D-API (HTTP ${proxyResp.status}).`;
    return {
      success: false,
      error: errorMsg,
      statusCode: proxyResp.status,
    };
  } catch (proxyErr: any) {
    console.error('[D-API Service] Erro ao desconectar sessão:', proxyErr);
    return {
      success: false,
      error: proxyErr?.message || 'Falha de comunicação ao desconectar sessão da D-API.',
    };
  }
}

/**
 * Consulta o status da sessão diretamente no endpoint da D-API através do backend (/api/dapi/sessions/:sessionId/status)
 * Detecta se a sessão está Conectada, Desconectada, Expired (token expirado) ou com Erro
 */
export async function fetchDapiSessionStatus(sessionId: string): Promise<DapiStatusResult> {
  const cleanSessionId = sessionId?.trim();
  if (!cleanSessionId) {
    return {
      connected: false,
      status: 'disconnected',
      isExpired: false,
      message: 'ID da sessão não informado.',
    };
  }

  try {
    const resp = await fetch(`/api/dapi/sessions/${encodeURIComponent(cleanSessionId)}/status`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    });

    const json = await resp.json().catch(() => null);

    // Se o backend/D-API retornou erro HTTP, não mascara silenciosamente como 'disconnected'
    if (!resp.ok || json?.success === false) {
      const errorMsg = json?.error || json?.message || `Erro ${resp.status} retornado pela D-API.`;
      return {
        connected: false,
        status: (json?.status as DapiConnectionState) || 'error',
        isExpired: json?.expired === true,
        sessionId: cleanSessionId,
        message: errorMsg,
        rawStatus: json?.status || 'error',
        details: json,
      };
    }

    const rawStatus = (json?.status || '').toLowerCase();
    const isExpired = json?.expired === true || rawStatus === 'expired' || rawStatus === 'token_expired';
    const isConnected = !isExpired && (json?.connected === true || rawStatus === 'connected');
    const resolvedStatus: DapiConnectionState = isConnected
      ? 'connected'
      : isExpired
      ? 'expired'
      : rawStatus === 'connecting'
      ? 'connecting'
      : rawStatus === 'qrcode'
      ? 'qrcode'
      : 'disconnected';

    return {
      connected: isConnected,
      status: resolvedStatus,
      isExpired,
      sessionId: cleanSessionId,
      rawStatus: json?.status,
      details: json?.details || json,
    };
  } catch (err: any) {
    console.warn('[D-API fetchDapiSessionStatus] Erro ao consultar sessão:', err);
    return {
      connected: false,
      status: 'error',
      isExpired: false,
      message: err?.message || 'Falha de comunicação com o servidor ao consultar status.',
      sessionId: cleanSessionId,
    };
  }
}

/**
 * Consulta o status atual de conexão da D-API na tabela restaurantes do Supabase
 * e valida o endpoint da D-API para detectar quando o token expirou
 */
export async function checkDapiStatus(
  restauranteId: string,
  customSessionId?: string | null
): Promise<DapiStatusResult> {
  if (!restauranteId) {
    return { connected: false, status: 'disconnected', isExpired: false };
  }

  let dbStatus: string | null = null;
  let resolvedSessionId: string | null = customSessionId || null;

  // 1. Consulta rápida via Supabase Client
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('restaurantes')
        .select('dapi_status, dapi_session_id')
        .eq('id', restauranteId)
        .maybeSingle();

      if (!error && data) {
        dbStatus = data.dapi_status;
        if (!resolvedSessionId && data.dapi_session_id) {
          resolvedSessionId = data.dapi_session_id;
        }
      }
    } catch (err) {
      console.warn('[D-API checkDapiStatus] Supabase error:', err);
    }
  }

  // 2. Fallback via endpoint de status do restaurante
  if (!dbStatus) {
    try {
      const resp = await fetch(`/api/dapi/restaurante-status/${encodeURIComponent(restauranteId)}`);
      if (resp.ok) {
        const json = await resp.json();
        if (json.success) {
          dbStatus = json.dapi_status || json.status;
          if (!resolvedSessionId && json.dapi_session_id) {
            resolvedSessionId = json.dapi_session_id;
          }
        }
      }
    } catch {}
  }

  const normalizedDbStatus = (dbStatus || '').toLowerCase();
  const isDbExpired = normalizedDbStatus === 'expired' || normalizedDbStatus === 'token_expired';
  const isDbConnected = normalizedDbStatus === 'connected';

  // Se o banco já acusar expired ou connected, temos resposta confiável
  if (isDbExpired) {
    return {
      connected: false,
      status: 'expired',
      isExpired: true,
      sessionId: resolvedSessionId,
      rawStatus: dbStatus,
    };
  }

  if (isDbConnected) {
    return {
      connected: true,
      status: 'connected',
      isExpired: false,
      sessionId: resolvedSessionId,
      rawStatus: dbStatus,
    };
  }

  // 3. Se não estiver conectado no banco, consulta o endpoint da D-API diretamente para checar status e expiração
  if (resolvedSessionId) {
    try {
      const sessionResult = await fetchDapiSessionStatus(resolvedSessionId);
      // Preserva erros reais de autenticação ou comunicação (não converte silenciosamente para disconnected)
      if (sessionResult.status === 'error') {
        return sessionResult;
      }
      if (sessionResult.isExpired || sessionResult.connected || sessionResult.status === 'qrcode' || sessionResult.status === 'connecting') {
        return sessionResult;
      }
      if (sessionResult.status === 'disconnected') {
        return sessionResult;
      }
      return sessionResult;
    } catch {}
  }

  return {
    connected: false,
    status: (normalizedDbStatus as DapiConnectionState) || 'disconnected',
    isExpired: false,
    sessionId: resolvedSessionId,
    rawStatus: dbStatus,
  };
}

/**
 * Monitora em tempo real a coluna dapi_status da tabela restaurantes via Supabase Realtime
 * Retorna uma função de cancelamento (unsubscribe)
 */
export function subscribeToDapiStatus(
  restauranteId: string,
  onStatusChange: (status: string, payload?: any) => void
): () => void {
  if (!supabase || !restauranteId) {
    return () => {};
  }

  try {
    const channelName = `dapi-status-monitor-${restauranteId}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'restaurantes',
          filter: `id=eq.${restauranteId}`,
        },
        (payload: any) => {
          const newStatus = payload.new?.dapi_status;
          if (newStatus) {
            onStatusChange(newStatus, payload.new);
          }
        }
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          // Canal conectado ao Realtime do Supabase
        }
      });

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch (err) {
        console.warn('[D-API Realtime] Erro ao remover canal:', err);
      }
    };
  } catch (err) {
    console.warn('[D-API Realtime] Falha ao configurar subscription:', err);
    return () => {};
  }
}
