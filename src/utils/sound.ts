/**
 * Utilitário de Notificação Sonora e Gerenciamento da Campainha de Pedidos
 * Cardápio Plus - Painel do Restaurante
 */

// Status que representam pedidos novos aguardando aceitação
export const PENDING_ACCEPTANCE_STATUSES = ['pendente', 'confirmado', 'novo'];

export function isPendingAcceptance(status: string | undefined | null): boolean {
  if (!status) return false;
  const normalized = status.toLowerCase().trim();
  return PENDING_ACCEPTANCE_STATUSES.includes(normalized);
}

class OrderSoundManager {
  private audioCtx: AudioContext | null = null;
  private isUnlocked: boolean = false;
  private intervalId: number | null = null;
  private pendingOrderIds: Set<string> = new Set();
  private intervalMs: number = 4000; // Repete o ding-dong a cada 4 segundos
  private manuallyCreatedOrderIds: Set<string> = new Set();

  constructor() {
    this.setupUnlockListeners();
  }

  /**
   * Configura listeners de eventos do usuário para desbloquear o AudioContext
   */
  private setupUnlockListeners() {
    if (typeof window === 'undefined') return;

    const unlockHandler = () => {
      this.unlockAudio();
    };

    window.addEventListener('click', unlockHandler, { capture: true, passive: true });
    window.addEventListener('keydown', unlockHandler, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockHandler, { capture: true, passive: true });
    window.addEventListener('pointerdown', unlockHandler, { capture: true, passive: true });
  }

  /**
   * Desbloqueia o AudioContext após interação do usuário (respeitando Autoplay policies)
   */
  public async unlockAudio(): Promise<boolean> {
    if (this.isUnlocked && this.audioCtx && this.audioCtx.state === 'running') {
      return true;
    }

    try {
      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return false;

      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }

      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      // Tocar um buffer silencioso rápido de 1 sample para confirmar desbloqueio no navegador
      const buffer = this.audioCtx.createBuffer(1, 1, 22050);
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.audioCtx.destination);
      source.start(0);

      this.isUnlocked = true;
      console.log('[notificacao-pedido] Áudio desbloqueado');
      return true;
    } catch (err) {
      // Falha silenciosa para não poluir o console do operador
      return false;
    }
  }

  /**
   * Sintetiza o som de campainha "Ding-Dong" usando Web Audio API
   * Timbre agradável, harmônico e suave com ataque rápido e decaimento natural
   */
  public playDingDong() {
    try {
      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }

      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }

      const ctx = this.audioCtx;
      const now = ctx.currentTime;

      // 1. "Ding" (Tom agudo: 587.33 Hz - Ré / D5)
      this.createChimeTone(ctx, 587.33, now, 0.9);

      // 2. "Dong" (Tom mais grave: 440 Hz - Lá / A4) iniciando 0.28s depois
      this.createChimeTone(ctx, 440.0, now + 0.28, 1.2);
    } catch (err) {
      // Ignora erro se áudio ainda não estiver permitido pelo navegador
    }
  }

  /**
   * Auxiliar para criar tom de sino com múltiplos osciladores e envelope exponencial
   */
  private createChimeTone(
    ctx: AudioContext,
    frequency: number,
    startTime: number,
    duration: number
  ) {
    try {
      // Master Gain para controlar volume do tom
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0, startTime);
      // Ataque rápido e suave
      masterGain.gain.linearRampToValueAtTime(0.28, startTime + 0.02);
      // Decaimento exponencial suave (som de sino metálico/campainha)
      masterGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      masterGain.connect(ctx.destination);

      // Oscilador Principal (Onda Senoidal pura)
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(frequency, startTime);
      osc1.connect(masterGain);

      // Oscilador Harmônico Superior (adiciona brilho sutil ao toque)
      const osc2 = ctx.createOscillator();
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.12, startTime);
      osc2Gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.6);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(frequency * 2.0, startTime);
      osc2.connect(osc2Gain);
      osc2Gain.connect(masterGain);

      osc1.start(startTime);
      osc1.stop(startTime + duration);

      osc2.start(startTime);
      osc2.stop(startTime + duration);
    } catch {}
  }

  /**
   * Registra um ID de pedido criado manualmente pelo próprio operador nesta aba
   * para evitar tocar a campainha quando o Realtime emitir o INSERT correspondente.
   */
  public registerManuallyCreatedOrder(orderId: string) {
    this.manuallyCreatedOrderIds.add(orderId);
    // Limpar após 30 segundos
    setTimeout(() => {
      this.manuallyCreatedOrderIds.delete(orderId);
    }, 30000);
  }

  public isManuallyCreated(orderId: string): boolean {
    return this.manuallyCreatedOrderIds.has(orderId);
  }

  /**
   * Adiciona um pedido à lista de pedidos aguardando aceitação e inicia a campainha
   */
  public addPendingOrder(orderId: string) {
    if (!orderId) return;

    const wasEmpty = this.pendingOrderIds.size === 0;
    this.pendingOrderIds.add(orderId);

    console.log(`[notificacao-pedido] Novo pedido recebido: ID ${orderId}`);

    if (wasEmpty) {
      this.startRinging();
    } else {
      console.log(
        `[notificacao-pedido] Ainda existem ${this.pendingOrderIds.size} pedidos aguardando aceitação`
      );
    }
  }

  /**
   * Remove um pedido da lista de pedidos aguardando aceitação (quando é aceito ou cancelado)
   */
  public removePendingOrder(orderId: string) {
    if (!orderId || !this.pendingOrderIds.has(orderId)) return;

    this.pendingOrderIds.delete(orderId);
    console.log(`[notificacao-pedido] Pedido aceito ou atualizado: ID ${orderId}`);

    if (this.pendingOrderIds.size === 0) {
      this.stopRinging();
    } else {
      console.log(
        `[notificacao-pedido] Ainda existem ${this.pendingOrderIds.size} pedidos aguardando aceitação`
      );
    }
  }

  /**
   * Sincroniza a lista de IDs pendentes com a lista atualizada de pedidos do banco
   */
  public syncOrders(currentOrders: { id: string; status: string }[]) {
    if (this.pendingOrderIds.size === 0) return;

    const activePendingIds = new Set(
      currentOrders
        .filter((o) => isPendingAcceptance(o.status))
        .map((o) => o.id)
    );

    // Remove do Set qualquer ID que não esteja mais pendente no banco
    for (const pendingId of this.pendingOrderIds) {
      if (!activePendingIds.has(pendingId)) {
        this.pendingOrderIds.delete(pendingId);
      }
    }

    if (this.pendingOrderIds.size === 0 && this.intervalId !== null) {
      this.stopRinging();
    }
  }

  /**
   * Inicia o ciclo de repetição contínua da campainha
   */
  public startRinging() {
    if (this.intervalId !== null) return; // Evita múltiplos timers duplicados

    console.log('[notificacao-pedido] Campainha iniciada');

    // Toca imediatamente o primeiro ding-dong
    this.playDingDong();

    // Agenda a repetição periódica
    this.intervalId = window.setInterval(() => {
      if (this.pendingOrderIds.size > 0) {
        this.playDingDong();
      } else {
        this.stopRinging();
      }
    }, this.intervalMs);
  }

  /**
   * Para a campainha e cancela todos os timers ativos
   */
  public stopRinging() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('[notificacao-pedido] Campainha parada');
    }
  }

  /**
   * Limpa totalmente o estado (usado no logoff / desmonte)
   */
  public clear() {
    this.stopRinging();
    this.pendingOrderIds.clear();
    this.manuallyCreatedOrderIds.clear();
  }

  /**
   * Retorna se a campainha está tocando no momento
   */
  public isRinging(): boolean {
    return this.intervalId !== null && this.pendingOrderIds.size > 0;
  }

  /**
   * Quantidade de pedidos aguardando aceitação gerenciados pela campainha
   */
  public getPendingCount(): number {
    return this.pendingOrderIds.size;
  }
}

// Exporta instância singleton para toda a aplicação
export const orderSoundManager = new OrderSoundManager();
