import qzModule from 'qz-tray';
import { PrinterConfig } from '../types';
import { supabase } from '../lib/supabase';

export type QzConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface QzStateSnapshot {
  status: QzConnectionStatus;
  error: string | null;
  printers: string[];
  lastUpdated: number;
}

interface QzApiShape {
  websocket: {
    isActive: () => boolean;
    connect: (options?: Record<string, unknown>) => Promise<unknown>;
    disconnect: () => Promise<unknown>;
    setErrorCallbacks: (calls: ((evt: unknown) => void) | Array<(evt: unknown) => void>) => void;
    setClosedCallbacks: (calls: ((evt: unknown) => void) | Array<(evt: unknown) => void>) => void;
  };
  printers: {
    find: (query?: string) => Promise<string[] | string>;
    getDefault: () => Promise<string>;
  };
  configs: {
    create: (printer: string | Record<string, unknown>, options?: Record<string, unknown>) => unknown;
  };
  print: (config: unknown, data: Array<Record<string, unknown> | string>) => Promise<unknown>;
  security: {
    setCertificatePromise: (
      promiseHandler: (resolve: (cert: string) => void, reject: (err: unknown) => void) => void,
      options?: { rejectOnFailure?: boolean }
    ) => void;
    setSignaturePromise: (
      promiseFactory: (
        toSign: string
      ) => (resolve: (signature: string) => void, reject: (err: unknown) => void) => void
    ) => void;
    setSignatureAlgorithm: (algorithm: 'SHA1' | 'SHA256' | 'SHA512') => void;
  };
  api?: {
    setTitle?: (title: string) => void;
    getVersion?: () => Promise<string>;
  };
}

function getQzApi(): QzApiShape {
  const resolved =
    (qzModule as unknown as { default?: QzApiShape })?.default ||
    (qzModule as unknown as QzApiShape) ||
    (typeof window !== 'undefined' ? (window as unknown as { qz?: QzApiShape }).qz : undefined);

  if (!resolved || !resolved.websocket || !resolved.printers || !resolved.configs || !resolved.print) {
    throw new Error('Biblioteca do agente MenuJunior Print (qz-tray) não foi carregada corretamente.');
  }

  return resolved;
}

let currentStatus: QzConnectionStatus = 'disconnected';
let lastError: string | null = null;
let lastSignError: string | null = null;
let cachedPrinters: string[] = [];
let cachedPublicCertificate: string | null = null;
let connectingPromise: Promise<boolean> | null = null;
let callbacksRegistered = false;
let securityConfigured = false;
let manualDisconnect = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

const stateListeners = new Set<(snapshot: QzStateSnapshot) => void>();

function getSnapshot(): QzStateSnapshot {
  return {
    status: currentStatus,
    error: lastError,
    printers: cachedPrinters,
    lastUpdated: Date.now(),
  };
}

function notifyListeners(): void {
  const snapshot = getSnapshot();
  stateListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignora erro de listener individual
    }
  });
}

export function subscribeQzState(listener: (snapshot: QzStateSnapshot) => void): () => void {
  stateListeners.add(listener);
  listener(getSnapshot());
  return () => {
    stateListeners.delete(listener);
  };
}

export function getQzState(): QzStateSnapshot {
  try {
    const qz = getQzApi();
    if (qz.websocket.isActive() && currentStatus !== 'connected') {
      currentStatus = 'connected';
      lastError = null;
    } else if (!qz.websocket.isActive() && currentStatus === 'connected') {
      currentStatus = 'disconnected';
    }
  } catch {
    // Mantém estado atual se o módulo não estiver disponível
  }
  return getSnapshot();
}

export function isQzConnected(): boolean {
  try {
    const qz = getQzApi();
    return Boolean(qz.websocket.isActive());
  } catch {
    return false;
  }
}

export function formatQzError(err: unknown): string {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : (err as { message?: string })?.message || '';

  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('unable to establish connection') ||
    lower.includes('connection refused') ||
    lower.includes('websocket') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('connection closed')
  ) {
    return 'Não foi possível conectar ao MenuJunior Print. Verifique se o agente local está aberto e em execução neste computador.';
  }

  if (
    lower.includes('denied') ||
    lower.includes('blocked') ||
    lower.includes('canceled') ||
    lower.includes('cancelled') ||
    lower.includes('rejected') ||
    lower.includes('trust')
  ) {
    return 'Conexão ou impressão recusada no MenuJunior Print. Autorize a solicitação na janela do agente e tente novamente.';
  }

  if (lower.includes('cannot find printer') || lower.includes('printer not found') || lower.includes('invalid printer')) {
    return 'A impressora selecionada não foi encontrada no Windows. Atualize a lista e selecione uma impressora válida.';
  }

  if (lower.includes('not been established')) {
    return 'Conexão com o MenuJunior Print não está ativa. Clique em "Conectar impressora" para restabelecer.';
  }

  if (lower.includes('failed to sign') || lower.includes('assinatura')) {
    if (lastSignError) {
      return lastSignError;
    }
    return 'Não foi possível assinar a solicitação no servidor. Verifique sua sessão de login e a configuração do MenuJunior Print.';
  }

  if (lower.includes('timeout')) {
    return 'Tempo esgotado ao se comunicar com o MenuJunior Print.';
  }

  return rawMessage || 'Ocorreu um erro inesperado ao comunicar com o MenuJunior Print.';
}

async function fetchPublicCertificateFromServer(): Promise<string> {
  if (cachedPublicCertificate) {
    return cachedPublicCertificate;
  }

  const response = await fetch('/api/qz/certificate', {
    method: 'GET',
    headers: {
      Accept: 'text/plain',
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    let errorMsg = 'Não foi possível obter o certificado público do MenuJunior Print.';
    try {
      const errJson = await response.json();
      if (errJson?.error) errorMsg = String(errJson.error);
    } catch {
      // Mantém mensagem padrão
    }
    throw new Error(errorMsg);
  }

  const certText = (await response.text()).trim();
  if (!certText || /PRIVATE KEY/i.test(certText) || !certText.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('Certificado público retornado pelo servidor é inválido.');
  }

  cachedPublicCertificate = certText;
  return certText;
}

async function getAuthenticatedAccessToken(): Promise<string> {
  if (!supabase) {
    throw new Error('Autenticação não configurada. Faça login para assinar impressões do MenuJunior Print.');
  }

  const { data, error } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token?.trim();

  if (error || !accessToken) {
    throw new Error('Sessão não autenticada. Faça login no sistema para assinar impressões do MenuJunior Print.');
  }

  return accessToken;
}

async function signPayloadWithServer(toSign: string): Promise<string> {
  lastSignError = null;

  try {
    const accessToken = await getAuthenticatedAccessToken();

    const response = await fetch('/api/qz/sign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ toSign }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
      let errorMsg =
        response.status === 401
          ? 'Sessão inválida ou expirada. Faça login novamente para assinar impressões.'
          : response.status === 429
          ? 'Limite de solicitações de assinatura excedido. Aguarde alguns instantes e tente novamente.'
          : 'Falha ao assinar requisição do MenuJunior Print no servidor.';

      if (contentType.includes('application/json')) {
        try {
          const errData = await response.json();
          if (errData?.error) errorMsg = String(errData.error);
        } catch {
          // Mantém mensagem padrão
        }
      }
      throw new Error(errorMsg);
    }

    if (contentType.includes('application/json')) {
      const data = await response.json();
      if (!data?.signature || typeof data.signature !== 'string') {
        throw new Error('Assinatura digital ausente na resposta do servidor.');
      }
      return data.signature;
    }

    const textSig = (await response.text()).trim();
    if (!textSig) {
      throw new Error('Assinatura digital vazia retornada pelo servidor.');
    }
    return textSig;
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Não foi possível assinar a requisição do MenuJunior Print.';
    lastSignError = msg;
    lastError = msg;
    notifyListeners();
    throw new Error(msg);
  }
}

function configureQzSecurity(qz: QzApiShape): void {
  if (securityConfigured) return;
  securityConfigured = true;

  if (!qz.security) return;

  qz.security.setSignatureAlgorithm('SHA512');

  qz.security.setCertificatePromise((resolve, reject) => {
    fetchPublicCertificateFromServer().then(resolve, reject);
  });

  qz.security.setSignaturePromise((toSign: string) => {
    return (resolve, reject) => {
      signPayloadWithServer(toSign).then(resolve, reject);
    };
  });
}

function registerWebSocketCallbacks(qz: QzApiShape): void {
  if (callbacksRegistered) return;
  callbacksRegistered = true;

  try {
    qz.api?.setTitle?.('MenuJunior Print');
  } catch {
    // Opcional
  }

  qz.websocket.setClosedCallbacks((evt: unknown) => {
    const wasManual = manualDisconnect;
    manualDisconnect = false;

    if (wasManual) {
      currentStatus = 'disconnected';
      lastError = null;
      notifyListeners();
      return;
    }

    currentStatus = 'disconnected';
    const closeReason = (evt as { reason?: string })?.reason;
    lastError = closeReason
      ? `Conexão encerrada com o MenuJunior Print (${closeReason}).`
      : 'Conexão com o MenuJunior Print foi encerrada.';
    notifyListeners();

    // Tenta uma reconexão automática suave caso a queda não tenha sido manual
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!isQzConnected() && !connectingPromise) {
        connectQzPrinter({ silent: true }).catch(() => {
          // Erro já tratado e registrado no snapshot
        });
      }
    }, 2000);
  });

  qz.websocket.setErrorCallbacks(() => {
    if (!isQzConnected()) {
      currentStatus = 'error';
      if (!lastError) {
        lastError = 'Falha na conexão WebSocket com o MenuJunior Print.';
      }
      notifyListeners();
    }
  });
}

async function tryConnectWithOptions(qz: QzApiShape, options: Record<string, unknown>): Promise<void> {
  await qz.websocket.connect(options);
}

/**
 * Conecta ao agente MenuJunior Print via WebSocket mantendo a conexão ativa para reuso.
 */
export async function connectQzPrinter(options?: {
  forceReconnect?: boolean;
  silent?: boolean;
}): Promise<boolean> {
  const qz = getQzApi();
  configureQzSecurity(qz);
  registerWebSocketCallbacks(qz);

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (qz.websocket.isActive() && !options?.forceReconnect) {
    currentStatus = 'connected';
    lastError = null;
    notifyListeners();
    return true;
  }

  if (connectingPromise && !options?.forceReconnect) {
    return connectingPromise;
  }

  const runConnect = async (): Promise<boolean> => {
    currentStatus = 'connecting';
    lastError = null;
    lastSignError = null;
    notifyListeners();

    try {
      if (options?.forceReconnect && qz.websocket.isActive()) {
        manualDisconnect = true;
        try {
          await qz.websocket.disconnect();
        } catch {
          // Ignora erro ao desconectar antes de reconectar
        } finally {
          manualDisconnect = false;
        }
      }

      const baseOptions: Record<string, unknown> = {
        host: ['localhost', 'localhost.qz.io'],
        keepAlive: 60,
        retries: options?.silent ? 0 : 1,
        delay: 1,
      };

      try {
        await tryConnectWithOptions(qz, baseOptions);
      } catch (primaryErr) {
        const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
        const errMsg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
        const userDenied = errMsg.includes('denied') || errMsg.includes('blocked') || errMsg.includes('cancel');
        const signFailed = errMsg.includes('failed to sign') || Boolean(lastSignError);

        // Caso esteja em HTTPS mas o agente local esteja ouvindo apenas em WS local sem TLS, tenta fallback local
        if (isHttps && !userDenied && !signFailed) {
          await tryConnectWithOptions(qz, {
            ...baseOptions,
            usingSecure: false,
            retries: 0,
          });
        } else {
          throw primaryErr;
        }
      }

      currentStatus = 'connected';
      lastError = null;
      notifyListeners();
      return true;
    } catch (err) {
      const friendly = formatQzError(err);
      currentStatus = 'error';
      lastError = friendly;
      notifyListeners();
      throw new Error(friendly);
    } finally {
      connectingPromise = null;
    }
  };

  connectingPromise = runConnect();
  return connectingPromise;
}

/**
 * Garante conexão ativa sem reconectar se o WebSocket já estiver aberto.
 */
export async function ensureQzConnection(): Promise<boolean> {
  if (isQzConnected()) {
    if (currentStatus !== 'connected') {
      currentStatus = 'connected';
      lastError = null;
      notifyListeners();
    }
    return true;
  }
  return connectQzPrinter();
}

/**
 * Encerra manualmente a conexão ativa com o MenuJunior Print.
 */
export async function disconnectQzPrinter(): Promise<void> {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    const qz = getQzApi();
    if (qz.websocket.isActive()) {
      manualDisconnect = true;
      await qz.websocket.disconnect();
    }
  } finally {
    manualDisconnect = false;
    currentStatus = 'disconnected';
    lastError = null;
    notifyListeners();
  }
}

/**
 * Busca todas as impressoras instaladas no Windows através de qz.printers.find().
 */
export async function findWindowsPrinters(): Promise<string[]> {
  try {
    lastSignError = null;
    await ensureQzConnection();
    const qz = getQzApi();
    const result = await qz.printers.find();
    const list = Array.isArray(result) ? result : result ? [String(result)] : [];
    const normalized = Array.from(
      new Set(
        list
          .map((item) => String(item || '').trim())
          .filter(Boolean)
      )
    );

    cachedPrinters = normalized;
    lastError = null;
    notifyListeners();
    return normalized;
  } catch (err) {
    const friendly = formatQzError(err);
    lastError = friendly;
    notifyListeners();
    throw new Error(friendly);
  }
}

/**
 * Imprime HTML completo via MenuJunior Print utilizando qz.configs.create() e qz.print().
 * Mantém a conexão ativa e utiliza exatamente o HTML gerado por generateFullTicketHtml().
 */
export async function printHtmlWithQz(params: {
  printerName: string;
  html: string;
  config: PrinterConfig;
  jobName?: string;
}): Promise<void> {
  const targetPrinter = params.printerName?.trim();
  if (!targetPrinter) {
    throw new Error('Nenhuma impressora foi selecionada para o MenuJunior Print.');
  }

  try {
    // Exige sessão Supabase autenticada antes de tentar qualquer impressão silenciosa no MenuJunior Print
    lastSignError = null;
    await getAuthenticatedAccessToken();

    await ensureQzConnection();
    const qz = getQzApi();

    const qzConfigOptions: Record<string, unknown> = {
      // generateFullTicketHtml() já gera 1 ou 2 vias no HTML quando config.copies === 2
      copies: 1,
      units: 'mm',
      margins: 0,
      scaleContent: true,
      colorType: 'grayscale',
      jobName: params.jobName || 'MenuJunior - Comanda',
    };

    if (params.config.paperWidth === '80mm') {
      qzConfigOptions.size = { width: 80 };
    } else if (params.config.paperWidth === '58mm') {
      qzConfigOptions.size = { width: 58 };
    }

    const qzConfig = qz.configs.create(targetPrinter, qzConfigOptions);

    await qz.print(qzConfig, [
      {
        type: 'pixel',
        format: 'html',
        flavor: 'plain',
        data: params.html,
      },
    ]);

    lastError = null;
    notifyListeners();
  } catch (err) {
    const friendly = formatQzError(err);
    lastError = friendly;
    notifyListeners();
    throw new Error(friendly);
  }
}
