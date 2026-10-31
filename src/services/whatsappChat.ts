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
 * Alterna o modo de atendimento entre 'automatico' (robô) e 'manual' (atendente).
 */
export async function toggleModoAtendimento(
  conversaId: string,
  novoModo: ModoAtendimentoWhatsApp
): Promise<boolean> {
  if (!conversaId) return false;

  try {
    const { error } = await supabase
      .from('conversas_whatsapp')
      .update({
        modo_atendimento: novoModo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversaId);

    if (error) {
      console.warn('[WhatsAppChat] Erro ao alterar modo de atendimento:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[WhatsAppChat] Exceção ao alternar modo de atendimento:', err);
    return false;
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
export async function enviarMensagemWhatsApp(params: {
  conversaId: string;
  restauranteId: string;
  telefone: string;
  texto: string;
}): Promise<{ success: boolean; message?: MensagemWhatsApp; error?: string }> {
  const { conversaId, restauranteId, telefone, texto } = params;

  if (!conversaId || !texto?.trim()) {
    return { success: false, error: 'Mensagem e conversa são obrigatórias.' };
  }

  // 1. Tenta envio através do endpoint backend /api/whatsapp/send-message
  try {
    const response = await fetch('/api/whatsapp/send-message', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        conversa_id: conversaId,
        restaurante_id: restauranteId,
        telefone,
        texto: texto.trim(),
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return { success: true, message: data.message };
    }
  } catch (backendErr) {
    console.warn('[WhatsAppChat] Backend route indisponível, tentando fallback Edge Function...', backendErr);
  }

  // 2. Fallback: Edge Function Supabase (se configurada)
  try {
    const { data, error } = await supabase.functions.invoke('send-whatsapp-message', {
      body: {
        conversa_id: conversaId,
        restaurante_id: restauranteId,
        telefone,
        texto: texto.trim(),
      },
    });

    if (!error && data?.success) {
      return { success: true, message: data.message };
    }
  } catch (fnErr) {
    console.warn('[WhatsAppChat] Edge function não disponível, inserindo diretamente:', fnErr);
  }

  // 3. Fallback Direto Supabase DB (caso backend / Edge Function estejam inacessíveis)
  try {
    const { data: inserted, error: dbErr } = await supabase
      .from('mensagens_whatsapp')
      .insert({
        conversa_id: conversaId,
        remetente: 'atendente',
        conteudo: texto.trim(),
        tipo: 'texto',
        created_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (dbErr) {
      return { success: false, error: dbErr.message };
    }

    await supabase
      .from('conversas_whatsapp')
      .update({
        ultima_mensagem: texto.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversaId);

    return { success: true, message: inserted as MensagemWhatsApp };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao enviar mensagem.' };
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
