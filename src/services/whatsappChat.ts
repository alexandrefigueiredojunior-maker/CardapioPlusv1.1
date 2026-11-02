import { supabase } from '../lib/supabase';
import { ConversaWhatsApp, MensagemWhatsApp, ModoAtendimentoWhatsApp } from '../types';

/**
 * Busca a lista de conversas do restaurante autenticado ordenadas pela mais recente.
 */
export async function fetchConversasWhatsApp(restauranteId: string): Promise<ConversaWhatsApp[]> {
  if (!restauranteId) return [];

  try {
    const { data, error } = await supabase
      .from('conversas_whatsapp')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .order('updated_at', { ascending: false });

    if (error) {
      console.warn('[WhatsAppChat] Erro ao buscar conversas:', error.message);
      return [];
    }

    return (data || []) as ConversaWhatsApp[];
  } catch (err) {
    console.error('[WhatsAppChat] Exceção ao buscar conversas:', err);
    return [];
  }
}

/**
 * Busca o histórico de mensagens de uma conversa específica.
 */
export async function fetchMensagensWhatsApp(conversaId: string): Promise<MensagemWhatsApp[]> {
  if (!conversaId) return [];

  try {
    const { data, error } = await supabase
      .from('mensagens_whatsapp')
      .select('*')
      .eq('conversa_id', conversaId)
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[WhatsAppChat] Erro ao buscar mensagens:', error.message);
      return [];
    }

    return (data || []) as MensagemWhatsApp[];
  } catch (err) {
    console.error('[WhatsAppChat] Exceção ao buscar mensagens:', err);
    return [];
  }
}

/**
 * Marca mensagens de uma conversa como lidas (zera mensagens_nao_lidas).
 */
export async function marcarConversaComoLida(conversaId: string): Promise<boolean> {
  if (!conversaId) return false;

  try {
    const { error } = await supabase
      .from('conversas_whatsapp')
      .update({ mensagens_nao_lidas: 0 })
      .eq('id', conversaId);

    if (error) {
      console.warn('[WhatsAppChat] Erro ao zerar mensagens não lidas:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[WhatsAppChat] Exceção ao marcar lida:', err);
    return false;
  }
}

/**
 * Alterna o modo de atendimento entre 'automatico' (Juninho) e 'manual' (atendente humano).
 * Atualiza exclusivamente a conversa selecionada pelo seu ID.
 */

export async function toggleModoAtendimento(
  conversaId: string,
  novoModo: ModoAtendimentoWhatsApp
): Promise<{ success: boolean; error?: string }> {
  if (!conversaId) {
    return { success: false, error: 'ID da conversa não informado.' };
  }

  try {
    const { data, error } = await supabase
      .from('conversas_whatsapp')
      .update({
        modo_atendimento: novoModo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversaId)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error(
        '[WhatsAppChat] Erro ao alterar modo:',
        error.message
      );

      return { success: false, error: error.message };
    }

    if (!data) {
      return {
        success: false,
        error: 'Nenhuma conversa foi atualizada. Verifique as permissões RLS do Supabase.',
      };
    }

    return { success: true };

  } catch (err: any) {
    console.error('[WhatsAppChat] Exceção ao alternar modo:', err);

    return {
      success: false,
      error: err?.message || 'Erro inesperado ao alternar modo de atendimento.',
    };
  }
}


/**
 * Atualiza o status da conversa (ex: 'em_atendimento', 'finalizada', 'aguardando_atendente').
 */
export async function atualizarStatusConversa(
  conversaId: string,
  novoStatus: string
): Promise<boolean> {
  if (!conversaId) return false;

  try {
    const { error } = await supabase
      .from('conversas_whatsapp')
      .update({
        status: novoStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversaId);

    return !error;
  } catch {
    return false;
  }
}

/**
 * Envia uma mensagem via Edge Function / Endpoint Backend seguro.
 * Não expõe a API Key da D-API no cliente.
 */
/**
 * Envia uma mensagem via Edge Function DAPI-SEND-MESSAGE publicada no Supabase.
 * Parâmetros: conversa_id (ID da conversa selecionada) e text (conteúdo digitado).
 * Não expõe a API Key da D-API no cliente frontend.
 */
export async function enviarMensagemWhatsApp(params: {
  conversaId: string;
  texto: string;
  restauranteId?: string;
  telefone?: string;
}): Promise<{ success: boolean; message?: MensagemWhatsApp; error?: string }> {
  const { conversaId, texto, restauranteId, telefone } = params;

  if (!conversaId || !texto?.trim()) {
    return { success: false, error: 'Mensagem e conversa são obrigatórias.' };
  }

  const trimmedText = texto.trim();

  // 1. Invoca prioritariamente a Edge Function DAPI-SEND-MESSAGE no Supabase
  try {
    const { data, error } = await supabase.functions.invoke('DAPI-SEND-MESSAGE', {
      body: {
        conversa_id: conversaId,
        text: trimmedText,
      },
    });

    if (!error && data) {
      if (data.error || data.success === false) {
        return { success: false, error: data.error || data.message || 'Erro no envio da mensagem.' };
      }

      // 2. Extrai o registro oficial da mensagem retornado pelo Supabase
      let messageRecord: MensagemWhatsApp | undefined = undefined;
      if (data?.message && typeof data.message === 'object' && data.message.id) {
        messageRecord = data.message as MensagemWhatsApp;
      } else if (data?.data && typeof data.data === 'object' && data.data.id) {
        messageRecord = data.data as MensagemWhatsApp;
      } else if (data?.id && (data.conteudo || data.conversa_id)) {
        messageRecord = data as MensagemWhatsApp;
      }

      // Se a Edge Function não retornou o registro completo da mensagem no payload,
      // busca a mensagem real mais recente gravada no Supabase para esta conversa
      if (!messageRecord) {
        try {
          const { data: latest } = await supabase
            .from('mensagens_whatsapp')
            .select('*')
            .eq('conversa_id', conversaId)
            .eq('remetente', 'atendente')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (latest) {
            messageRecord = latest as MensagemWhatsApp;
          }
        } catch (dbErr) {
          console.warn('[WhatsAppChat] Não foi possível consultar registro pós-envio:', dbErr);
        }
      }

      return { success: true, message: messageRecord };
    }

    if (error) {
      console.warn('[WhatsAppChat] Edge Function DAPI-SEND-MESSAGE retornou erro:', error.message);
    }
  } catch (err: any) {
    console.warn('[WhatsAppChat] Falha ao invocar DAPI-SEND-MESSAGE:', err?.message);
  }

  // 2. Fallback Seguro: rota /api/whatsapp/send-message do servidor backend
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const resp = await fetch('/api/whatsapp/send-message', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        conversa_id: conversaId,
        texto: trimmedText,
        text: trimmedText,
        restaurante_id: restauranteId,
        telefone,
      }),
    });

    if (resp.ok) {
      const respJson = await resp.json();
      if (respJson.success) {
        return { success: true, message: respJson.message };
      }
      return { success: false, error: respJson.error || 'Erro no processamento do envio.' };
    }

    const errJson = await resp.json().catch(() => null);
    return { success: false, error: errJson?.error || `Falha no envio (HTTP ${resp.status}).` };
  } catch (fallbackErr: any) {
    return {
      success: false,
      error: fallbackErr?.message || 'Erro inesperado ao conectar com o serviço de envio.',
    };
  }
}

/**
 * Gerenciador de alerta sonoro Web Audio API para 'aguardando_atendente'
 * Garante que cada evento de chamada toque no máximo 1 vez (evita repetições).
 */
class WhatsAppSoundAlertManager {
  private audioCtx: AudioContext | null = null;
  private notifiedConversations = new Map<string, number>(); // conversaId -> timestamp do último alerta

  // Limite de 5 minutos antes de permitir tocar novamente para a mesma conversa
  private REPEAT_COOLDOWN_MS = 5 * 60 * 1000;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return null;
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtxClass();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /**
   * Toca o sino de alerta se for uma chamada nova (não repetida recentemente).
   */
  public triggerAlertIfNew(conversaId: string): boolean {
    const now = Date.now();
    const lastAlertTime = this.notifiedConversations.get(conversaId);

    if (lastAlertTime && now - lastAlertTime < this.REPEAT_COOLDOWN_MS) {
      // Já foi alertado recentemente, não repete
      return false;
    }

    // Registra o alerta
    this.notifiedConversations.set(conversaId, now);

    // Toca o sino sintetizado
    this.playChime();
    return true;
  }

  public playChime() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;

      // Tom 1: Sol (784Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(784, now);
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.35);

      // Tom 2: Dó alto (1046.5Hz) logo em seguida
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1046.5, now + 0.15);
      gain2.gain.setValueAtTime(0.3, now + 0.15);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.15);
      osc2.stop(now + 0.65);
    } catch (e) {
      console.warn('[WhatsAppChat] Alerta sonoro não pôde ser reproduzido:', e);
    }
  }

  /**
   * Limpa o registro quando o atendente assume a conversa.
   */
  public clearNotification(conversaId: string) {
    this.notifiedConversations.delete(conversaId);
  }
}

export const whatsAppSoundManager = new WhatsAppSoundAlertManager();
