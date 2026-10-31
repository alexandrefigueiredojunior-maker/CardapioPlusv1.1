import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';

export interface DapiConnectionResponse {
  success: boolean;
  qrcode?: string | null;
  base64?: string | null;
  status?: DapiConnectionState | string | null;
  connected?: boolean;
  expired?: boolean;
  message?: string | null;
  error?: string | null;
  sessionId?: string | null;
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
 * Constrói a URL do endpoint de QR Code da D-API utilizando import.meta.env.VITE_DAPI_BASE_URL
 * substituindo {sessionId} pelo ID da sessão do restaurante logado.
 */
export function buildDapiQrUrl(sessionId: string): string {
  const cleanSessionId = sessionId?.trim() || '';
  let configuredBase = (
    import.meta.env.VITE_DAPI_BASE_URL ||
    'https://api.d-api.cloud/api/v1/sessions/{sessionId}/qr'
  ).trim();

  // Remove qualquer prefixo de verbo HTTP colado acidentalmente (ex: "GET /api/v1/sessions/{sessionId}/qr")
  configuredBase = configuredBase.replace(/^(GET|POST|PUT|DELETE|PATCH)\s+/i, '').trim();

  // Se for relativo (ex: /api/v1/...), prefixa https://api.d-api.cloud para que a URL seja válida
  if (!configuredBase.startsWith('http://') && !configuredBase.startsWith('https://')) {
    configuredBase = `https://api.d-api.cloud${configuredBase.startsWith('/') ? '' : '/'}${configuredBase}`;
  }

  // Substitui {sessionId} pelo ID da sessão do restaurante logado
  if (configuredBase.includes('{sessionId}')) {
    return configuredBase.replace('{sessionId}', encodeURIComponent(cleanSessionId));
  }

  // Caso seja fornecida a base sem {sessionId}
  const normalized = configuredBase.replace(/\/+$/, '');
  if (normalized.endsWith('/qr')) {
    return normalized;
  }
  if (normalized.endsWith('/sessions')) {
    return `${normalized}/${encodeURIComponent(cleanSessionId)}/qr`;
  }
  return `${normalized}/sessions/${encodeURIComponent(cleanSessionId)}/qr`;
}

/**
 * Chama a rota de conexão da D-API utilizando o dapi_session_id do restaurante
 */
export async function connectDapiWhatsApp(sessionId: string): Promise<DapiConnectionResponse> {
  const cleanSessionId = sessionId?.trim();
  if (!cleanSessionId) {
    return {
      success: false,
      error: 'ID da sessão D-API não informado.',
    };
  }

  // Monta a requisição do QR Code utilizando import.meta.env.VITE_DAPI_BASE_URL
  // substituindo {sessionId} pelo ID da sessão do restaurante logado
  const qrUrl = buildDapiQrUrl(cleanSessionId);

  const dapiApiKey = (import.meta.env.VITE_DAPI_API_KEY || '').trim();
  const headers: Record<string, string> = {
    'Accept': 'application/json, image/png, text/plain, */*',
  };
  if (dapiApiKey) {
    headers['Authorization'] = dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`;
  }

  // 1. Executa a requisição montada via VITE_DAPI_BASE_URL substituindo {sessionId}
  // Se a chave do cliente estiver configurada, tenta chamada direta
  if (dapiApiKey) {
    try {
      const directResp = await fetch(qrUrl, {
        method: 'GET',
        headers,
      });

      if (directResp.ok) {
        const contentType = directResp.headers.get('content-type') || '';
        if (contentType.includes('image/')) {
          const blob = await directResp.blob();
          const objectUrl = URL.createObjectURL(blob);
          return {
            success: true,
            qrcode: objectUrl,
            base64: objectUrl,
            status: 'qrcode',
            sessionId: cleanSessionId,
          };
        }

        const directJson = await directResp.json().catch(() => null);
        if (directJson) {
          const isDirectExpired =
            directJson.expired === true ||
            directJson.status === 'expired' ||
            directJson.error === 'EXPIRED' ||
            directJson.error === 'TOKEN_EXPIRED' ||
            (typeof directJson.message === 'string' && directJson.message.toLowerCase().includes('token expired'));

          if (isDirectExpired) {
            return {
              success: false,
              connected: false,
              expired: true,
              status: 'expired',
              error: 'O token da sessão D-API expirou. Atualize o QR Code para restabelecer o acesso.',
              sessionId: cleanSessionId,
            };
          }

          if (directJson.connected === true || directJson.status === 'connected') {
            return {
              success: true,
              connected: true,
              expired: false,
              status: 'connected',
              sessionId: cleanSessionId,
            };
          }

          const rawQr = directJson.qrCodeImage || directJson.qrcode || directJson.base64 || directJson.qr || directJson.data;
          if (rawQr) {
            const formatted = await formatQrCodeSource(rawQr);
            return {
              success: true,
              qrcode: formatted,
              base64: formatted,
              status: directJson.status || 'qrcode',
              sessionId: cleanSessionId,
            };
          }
        }
      } else {
        console.warn(`[D-API Service] Chamada direta retornou HTTP ${directResp.status}. Utilizando rota proxy do servidor.`);
      }
    } catch (directErr: any) {
      console.warn(`[D-API Service] Chamada direta para ${qrUrl} falhou, recorrendo ao proxy do servidor:`, directErr?.message);
    }
  }

  // 2. Fallback de alta disponibilidade pelo proxy backend (/api/dapi/sessions/:sessionId/qr)
  // Possui a DAPI_API_KEY do servidor, contorna CORS e reativa pods desconectados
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
      const objectUrl = URL.createObjectURL(blob);
      return {
        success: true,
        qrcode: objectUrl,
        base64: objectUrl,
        status: 'qrcode',
        sessionId: cleanSessionId,
      };
    }

    const json = await resp.json().catch(() => null);
    if (json) {
      const isProxyExpired =
        json.expired === true ||
        json.status === 'expired' ||
        json.error === 'EXPIRED' ||
        json.error === 'TOKEN_EXPIRED' ||
        (typeof json.message === 'string' && json.message.toLowerCase().includes('token expired'));

      if (isProxyExpired) {
        return {
          success: false,
          connected: false,
          expired: true,
          status: 'expired',
          error: 'O token da sessão D-API expirou. Clique em Atualizar QR Code para renovar a conexão.',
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

      const rawQr = json.qrCodeImage || json.qrcode || json.base64 || json.qr || json.data;
      if (rawQr) {
        const formatted = await formatQrCodeSource(rawQr);
        return {
          success: true,
          qrcode: formatted,
          base64: formatted,
          status: json.status || 'qrcode',
          sessionId: cleanSessionId,
        };
      }

      if (!resp.ok) {
        const friendlyMsg =
          json.error === 'NOT_FOUND'
            ? 'Sessão ainda não inicializada na D-API. Clique em Gerar Novo QR Code.'
            : json.error || json.message || `Erro ${resp.status} ao conectar à D-API.`;
        return {
          success: false,
          error: friendlyMsg,
          sessionId: cleanSessionId,
        };
      }
    }
  } catch (proxyErr) {
    console.warn('[D-API Service] Erro no fallback do proxy:', proxyErr);
  }

  return {
    success: false,
    error: 'Não foi possível carregar o QR Code da D-API. Verifique se o dapi_session_id está correto ou tente novamente.',
    sessionId: cleanSessionId,
  };
}

/**
 * Dispara a chamada PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
 * para atualizar a conexão na D-API
 */
export async function updateDapiCloudConnection(id: string): Promise<any> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const patchUrl = `https://api.d-api.cloud/api/v1/connections/cloud-api/${encodeURIComponent(cleanId)}`;
  const dapiApiKey = (import.meta.env.VITE_DAPI_API_KEY || '').trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, image/png, text/plain, */*',
  };
  if (dapiApiKey) {
    headers['Authorization'] = dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`;
  }

  // 1. Tenta a chamada direta em PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
  if (dapiApiKey) {
    try {
      const directResp = await fetch(patchUrl, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({}),
      });
      const data = await directResp.json().catch(() => null);
      if (directResp.ok) {
        return data;
      }
      console.warn('[D-API Service] PATCH cloud-api direto retornou:', directResp.status, data);
    } catch (directErr) {
      console.warn('[D-API Service] PATCH cloud-api direto falhou, usando proxy:', directErr);
    }
  }

  // 2. Fallback via proxy backend com a DAPI_API_KEY do servidor
  try {
    const proxyResp = await fetch(`/api/dapi/connections/cloud-api/${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    return await proxyResp.json().catch(() => null);
  } catch (proxyErr) {
    console.warn('[D-API Service] PATCH cloud-api proxy falhou:', proxyErr);
  }
  return null;
}

/**
 * Atualiza o QR Code: aciona a chamada em PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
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

  // 1. Executa a chamada em PATCH solicitada para atualizar a conexão na D-API
  try {
    await updateDapiCloudConnection(cleanId);
  } catch (patchErr) {
    console.warn('[D-API Service] Aviso ao executar PATCH de atualização:', patchErr);
  }

  // 2. Em seguida, busca e retorna o QR Code atualizado da sessão
  return await connectDapiWhatsApp(cleanId);
}

/**
 * Dispara requisição (método DELETE) para a D-API usando o dapi_session_id do restaurante
 * para encerrar a sessão do WhatsApp.
 * Suporta chamada direta e rota proxy do servidor.
 */
export async function disconnectDapiWhatsApp(
  sessionId: string,
  restauranteId?: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const cleanSessionId = sessionId?.trim();
  if (!cleanSessionId) {
    return { success: false, error: 'ID da sessão não informado.' };
  }

  const dapiApiKey = (import.meta.env.VITE_DAPI_API_KEY || '').trim();
  const headers: Record<string, string> = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json',
  };
  if (dapiApiKey) {
    headers['Authorization'] = dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`;
  }

  let disconnected = false;

  // 1. Tenta requisição DELETE direta para https://api.d-api.cloud/api/v1/sessions/{sessionId}
  if (dapiApiKey) {
    try {
      const directResp = await fetch(
        `https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}`,
        { method: 'DELETE', headers }
      );
      if (directResp.ok) {
        disconnected = true;
      }
    } catch (directErr) {
      console.warn('[D-API Service] DELETE direto falhou, usando proxy:', directErr);
    }
  }

  // 2. Fallback via proxy backend com método DELETE (/api/dapi/sessions/:sessionId)
  try {
    const proxyResp = await fetch(`/api/dapi/sessions/${encodeURIComponent(cleanSessionId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restauranteId }),
    });

    const json = await proxyResp.json().catch(() => null);
    if (proxyResp.ok || json?.success) {
      disconnected = true;
    }
  } catch (proxyErr) {
    console.warn('[D-API Service] Erro no proxy DELETE:', proxyErr);
  }

  // 3. Proativamente atualiza a tabela restaurantes no Supabase para 'disconnected'
  if (supabase && (restauranteId || cleanSessionId)) {
    try {
      if (restauranteId) {
        await supabase
          .from('restaurantes')
          .update({ dapi_status: 'disconnected' })
          .eq('id', restauranteId);
      } else {
        await supabase
          .from('restaurantes')
          .update({ dapi_status: 'disconnected' })
          .eq('dapi_session_id', cleanSessionId);
      }
    } catch (err) {
      console.warn('[D-API Service] Erro ao atualizar status no Supabase:', err);
    }
  }

  return {
    success: true,
    message: disconnected
      ? 'WhatsApp desconectado com sucesso.'
      : 'Comando de desconexão enviado para a D-API.',
  };
}


/**
 * Consulta o status da sessão diretamente no endpoint da D-API
 * Detecta se a sessão está Conectada, Desconectada ou Expired (token expirado)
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

    if (resp.ok) {
      const json = await resp.json();
      const rawStatus = (json.status || '').toLowerCase();
      const isExpired =
        json.expired === true ||
        rawStatus === 'expired' ||
        rawStatus === 'token_expired' ||
        json.error === 'EXPIRED' ||
        json.error === 'TOKEN_EXPIRED';

      const isConnected = !isExpired && (json.connected === true || rawStatus === 'connected');
      const resolvedStatus: DapiConnectionState = isConnected
        ? 'connected'
        : isExpired
        ? 'expired'
        : 'disconnected';

      return {
        connected: isConnected,
        status: resolvedStatus,
        isExpired,
        sessionId: cleanSessionId,
        rawStatus: json.status,
        details: json.details || json,
      };
    }
  } catch (err: any) {
    console.warn('[D-API fetchDapiSessionStatus] Erro ao consultar sessão:', err);
  }

  return {
    connected: false,
    status: 'disconnected',
    isExpired: false,
    sessionId: cleanSessionId,
  };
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

  // 3. Se não estiver conectado no banco, consulta o endpoint da D-API diretamente para checar se o token expirou
  if (resolvedSessionId) {
    try {
      const sessionResult = await fetchDapiSessionStatus(resolvedSessionId);
      if (sessionResult.isExpired) {
        return sessionResult;
      }
      if (sessionResult.connected) {
        return sessionResult;
      }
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
