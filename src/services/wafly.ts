import { supabase } from '../lib/supabase';

export interface WaflyConnectionResponse {
  success: boolean;
  qrcode?: string | null;
  connected?: boolean;
  status?: string;
  message?: string;
  error?: string;
}

export type WhatsAppConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qrcode'
  | 'connected'
  | 'error';

/**
 * Formata o QR Code para exibição segura em tag <img>.
 * Suporta data:image/png;base64, URLs HTTP(S) e strings Base64 puras.
 */
export function formatQrCodeSource(qrcode?: string | null): string | null {
  if (!qrcode || typeof qrcode !== 'string') return null;
  const trimmed = qrcode.trim();
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  // Se for base64 puro
  if (/^[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length > 50) {
    return `data:image/png;base64,${trimmed}`;
  }
  return trimmed;
}

/**
 * Chama a Supabase Edge Function 'wafly-create-instance'
 * 
 * Regras de Segurança:
 * - A Edge Function descobre o restaurante através do token JWT do usuário autenticado no Supabase.
 * - O frontend NUNCA envia tokens de API, Client-Tokens da Wafly ou restaurante_id manualmente.
 */
export async function createWaflyInstance(): Promise<WaflyConnectionResponse> {
  if (!supabase) {
    throw new Error('Não foi possível conectar o WhatsApp. Supabase não configurado.');
  }

  try {
    const { data, error } = await supabase.functions.invoke<WaflyConnectionResponse>(
      'wafly-create-instance',
      {
        method: 'POST',
      }
    );

    if (error) {
      console.error('[Wafly Service] Erro retornado pela Edge Function wafly-create-instance:', error);
      throw new Error('Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.');
    }

    if (!data) {
      throw new Error('Não foi possível conectar o WhatsApp. Resposta vazia da Edge Function.');
    }

    if (data.success === false) {
      console.warn('[Wafly Service] Edge Function retornou status de falha:', data);
      throw new Error(data.message || 'Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.');
    }

    return data;
  } catch (err: any) {
    console.error('[Wafly Service] Falha ao invocar wafly-create-instance:', err);
    throw new Error(
      err?.message && !err.message.includes('token') && !err.message.includes('Wafly')
        ? err.message
        : 'Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.'
    );
  }
}

/**
 * Estrutura preparada para verificação de status de conexão.
 * Mantém a estrutura pronta para consultar o estado atual sem chamar APIs externas diretamente.
 */
export async function checkWaflyStatus(): Promise<WaflyConnectionResponse | null> {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.functions.invoke<WaflyConnectionResponse>(
      'wafly-create-instance',
      {
        method: 'POST',
        body: { action: 'status' },
      }
    );

    if (error || !data) {
      return null;
    }

    return data;
  } catch (err) {
    console.warn('[Wafly Service] Verificação de status não disponível no momento:', err);
    return null;
  }
}
