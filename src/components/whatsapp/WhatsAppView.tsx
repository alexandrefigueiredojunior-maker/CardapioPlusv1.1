import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  MessageCircle,
  QrCode,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  KeyRound,
  Loader2,
  RefreshCw,
  Smartphone,
  ShieldCheck,
  ExternalLink,
  Bot,
  Wifi,
  WifiOff,
  Sparkles,
  X,
  Radio,
  Timer,
  LogOut,
} from 'lucide-react';
import { RestaurantUser } from '../../types';
import { useRestaurant } from '../../context/RestaurantContext';
import {
  connectDapiWhatsApp,
  disconnectDapiWhatsApp,
  refreshDapiQrCode,
  updateDapiCloudConnection,
  checkDapiStatus,
  fetchDapiSessionStatus,
  subscribeToDapiStatus,
  DapiConnectionState,
} from '../../services/dapi';

interface WhatsAppViewProps {
  user: RestaurantUser;
}

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({ user }) => {
  const { restaurante, updateRestaurante, refreshSession } = useRestaurant();

  // Resolve ID do restaurante e dapi_session_id
  const restauranteId = restaurante?.id || user.restauranteId;
  const initialSessionId =
    restaurante?.dapi_session_id ||
    user.dapi_session_id ||
    restauranteId;

  // Estado da Conexão e do Modal de QR Code (incluindo estado 'expired')
  const [connectionState, setConnectionState] = useState<DapiConnectionState>(() => {
    const currentStatus = (restaurante?.dapi_status || user.dapi_status || '').toLowerCase();
    if (currentStatus === 'connected') return 'connected';
    if (currentStatus === 'expired' || currentStatus === 'token_expired') return 'expired';
    return 'disconnected';
  });

  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isConfirmDisconnectOpen, setIsConfirmDisconnectOpen] = useState(false);
  const [qrCodeData, setQrCodeData] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRefreshingQr, setIsRefreshingQr] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isCheckingStatusLive, setIsCheckingStatusLive] = useState(false);
  const [lastCheckedTime, setLastCheckedTime] = useState<string | null>(null);

  // Referência estável para restaurante e timers
  const restauranteRef = useRef(restaurante);
  restauranteRef.current = restaurante;

  // Expiração do QR Code e timers
  const QR_EXPIRY_SECONDS = 30;
  const [timeUntilExpiry, setTimeUntilExpiry] = useState<number>(QR_EXPIRY_SECONDS);
  const expiryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isRefreshingQrRef = useRef(false);

  // Referência para timer de polling e controle de concorrência
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef(true);
  const isCheckingRef = useRef(false);

  // Limpa timers na desmontagem
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (expiryTimerRef.current) {
        clearInterval(expiryTimerRef.current);
        expiryTimerRef.current = null;
      }
    };
  }, []);

  /**
   * Consulta centralizada e sincronização do status com a D-API
   */
  const performStatusCheck = useCallback(
    async (isManual = false) => {
      if (!restauranteId) return;
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;

      if (isManual) setIsCheckingStatusLive(true);
      setErrorMessage(null);

      try {
        const res = await checkDapiStatus(restauranteId, initialSessionId);
        if (!isMountedRef.current) return;
        setLastCheckedTime(new Date().toLocaleTimeString('pt-BR'));

        if (res.status === 'error') {
          // NÃO mascara falhas de comunicação ou autenticação como 'disconnected'
          setConnectionState('error');
          setErrorMessage(res.message || 'Falha de comunicação com a D-API. Verifique sua chave ou conexão.');
        } else if (res.isExpired || res.status === 'expired') {
          setConnectionState('expired');
        } else if (res.connected || res.status === 'connected') {
          setConnectionState('connected');
          setIsQrModalOpen(false);
          setErrorMessage(null);
          const currentRest = restauranteRef.current;
          if (currentRest && currentRest.dapi_status !== 'connected') {
            updateRestaurante({ ...currentRest, dapi_status: 'connected' });
          }
        } else if (res.status === 'connecting') {
          setConnectionState('connecting');
        } else if (res.status === 'qrcode') {
          setConnectionState('qrcode');
        } else {
          setConnectionState('disconnected');
          const currentRest = restauranteRef.current;
          if (currentRest && currentRest.dapi_status === 'connected') {
            updateRestaurante({ ...currentRest, dapi_status: 'disconnected' });
          }
        }
      } catch (err: any) {
        console.warn('[WhatsAppView] Erro ao sincronizar status:', err);
      } finally {
        isCheckingRef.current = false;
        if (isManual && isMountedRef.current) {
          setIsCheckingStatusLive(false);
        }
      }
    },
    [restauranteId, initialSessionId, updateRestaurante]
  );

  /**
   * Monitoramento contínuo via Supabase Realtime da coluna dapi_status da tabela restaurantes
   */
  useEffect(() => {
    if (!restauranteId) return;

    const unsubscribe = subscribeToDapiStatus(restauranteId, (newStatus, updatedRow) => {
      console.log('[WhatsAppView Realtime] dapi_status atualizado para:', newStatus);
      const normalized = (newStatus || '').toLowerCase();
      const currentRest = restauranteRef.current;

      if (normalized === 'connected') {
        setConnectionState('connected');
        setIsQrModalOpen(false);
        setErrorMessage(null);
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }

        if (currentRest) {
          updateRestaurante({
            ...currentRest,
            dapi_status: 'connected',
            ...(updatedRow || {}),
          });
        }
      } else if (normalized === 'expired' || normalized === 'token_expired') {
        setConnectionState('expired');
        if (currentRest) {
          updateRestaurante({
            ...currentRest,
            dapi_status: 'expired',
            ...(updatedRow || {}),
          });
        }
      } else if (
        normalized === 'disconnected' ||
        normalized === 'logged_out' ||
        normalized === 'inativo' ||
        normalized === 'desconectado'
      ) {
        setConnectionState('disconnected');
        setQrCodeData(null);
        setIsQrModalOpen(false);
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        if (currentRest) {
          updateRestaurante({
            ...currentRest,
            dapi_status: 'disconnected',
            ...(updatedRow || {}),
          });
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [restauranteId, updateRestaurante]);

  /**
   * Consulta inicial de status e heartbeat automático a cada 10 segundos
   * Mantém a interface sempre atualizada em tempo real sem precisar atualizar a página
   */
  useEffect(() => {
    if (!restauranteId) return;

    performStatusCheck(false);

    const heartbeatTimer = setInterval(() => {
      if (!isQrModalOpen && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        performStatusCheck(false);
      }
    }, 10000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !isQrModalOpen) {
        performStatusCheck(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [restauranteId, isQrModalOpen, performStatusCheck]);

  /**
   * Consulta manual/imediata do status no endpoint da API
   */
  const handleCheckStatusLive = async () => {
    await performStatusCheck(true);
  };

  /**
   * Inicia o polling de verificação a cada 2.5 segundos enquanto o QR Code estiver visível
   */
  const startStatusPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
    }

    pollTimerRef.current = setInterval(async () => {
      if (!isMountedRef.current) return;

      try {
        const statusRes = await checkDapiStatus(restauranteId, initialSessionId);
        setLastCheckedTime(new Date().toLocaleTimeString('pt-BR'));

        if (statusRes.status === 'error') {
          console.warn('[WhatsAppView Polling] Erro da D-API no polling:', statusRes.message);
          setErrorMessage(statusRes.message || 'Erro na comunicação com a D-API.');
        } else if (statusRes.isExpired || statusRes.status === 'expired') {
          console.log('[WhatsAppView Polling] Token expirado detectado na D-API!');
          setConnectionState('expired');
          setErrorMessage('O token da sessão D-API expirou. Clique em Atualizar QR Code para renovar.');
        } else if (statusRes.connected) {
          console.log('[WhatsAppView Polling] Conexão confirmada via dapi_status=connected!');
          setConnectionState('connected');
          setIsQrModalOpen(false); // Fecha o modal do QR Code
          setErrorMessage(null);

          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }

          if (restaurante) {
            updateRestaurante({
              ...restaurante,
              dapi_status: 'connected',
            });
          }
          refreshSession({ background: true }).catch(() => {});
        }
      } catch (pollErr) {
        console.warn('[WhatsAppView Polling Error]:', pollErr);
      }
    }, 2500);
  }, [restauranteId, initialSessionId, restaurante, updateRestaurante, refreshSession]);

  /**
   * Dispara a requisição de conexão para a D-API com dapi_session_id e abre o modal com o QR Code
   */
  const handleOpenConnectModal = async () => {
    const sessionId =
      restaurante?.dapi_session_id ||
      user.dapi_session_id ||
      restauranteId;

    if (!sessionId) {
      setErrorMessage('ID de sessão D-API não configurado para este restaurante.');
      return;
    }

    setIsQrModalOpen(true);
    setConnectionState('connecting');
    setErrorMessage(null);
    setQrCodeData(null);
    setIsRefreshingQr(true);

    try {
      // 1. Verifica se já está conectado ou se o token está expirado antes de gerar novo QR Code
      const statusCheck = await checkDapiStatus(restauranteId, sessionId);
      if (statusCheck.connected) {
        setConnectionState('connected');
        setIsQrModalOpen(false);
        setIsRefreshingQr(false);
        return;
      }
      if (statusCheck.isExpired || statusCheck.status === 'expired') {
        setConnectionState('expired');
      }

      // 2. Chama a rota de conexão da D-API
      const response = await connectDapiWhatsApp(sessionId);

      if (response.expired || response.status === 'expired') {
        setConnectionState('expired');
        setErrorMessage('O token da sessão D-API expirou. Clique em Atualizar QR Code para renovar a sessão.');
      } else if (response.connected === true) {
        setConnectionState('connected');
        setIsQrModalOpen(false);
        if (restaurante) {
          updateRestaurante({ ...restaurante, dapi_status: 'connected' });
        }
      } else if (response.qrcode) {
        setQrCodeData(response.qrcode);
        setConnectionState('qrcode');
        setTimeUntilExpiry(QR_EXPIRY_SECONDS);
        // Inicia polling e realtime enquanto exibe o QR Code
        startStatusPolling();
      } else {
        const errorMsg =
          response.error === 'NOT_FOUND'
            ? 'Sessão ainda não inicializada na D-API. Clique em Atualizar QR Code para tentar novamente.'
            : response.error || 'Não foi possível carregar o QR Code da D-API. Tente novamente.';
        throw new Error(errorMsg);
      }
    } catch (err: any) {
      console.error('[WhatsAppView] Erro ao conectar à D-API:', err);
      const rawMsg = err?.message || '';
      const displayMsg =
        rawMsg === 'NOT_FOUND'
          ? 'Sessão da D-API não encontrada ou aguardando inicialização. Clique em Atualizar QR Code.'
          : rawMsg || 'Falha ao solicitar conexão com a D-API. Verifique sua conexão ou tente novamente.';
      setErrorMessage(displayMsg);
      if (connectionState !== 'expired') {
        setConnectionState('error');
      }
    } finally {
      setIsRefreshingQr(false);
    }
  };

  /**
   * Atualização do QR Code via PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
   * Acionada tanto ao expirar o tempo do QR Code quanto ao clicar no botão "Atualizar QR Code"
   */
  const triggerRefreshQr = useCallback(
    async (targetSessionId: string, reason: 'expired' | 'manual' = 'manual') => {
      if (isRefreshingQrRef.current) return;
      isRefreshingQrRef.current = true;
      setIsRefreshingQr(true);
      setErrorMessage(null);

      console.log(`[WhatsAppView] Atualizando QR Code (${reason}) via PATCH cloud-api para: ${targetSessionId}`);

      try {
        // Dispara o PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id} e obtém o novo QR Code
        const response = await refreshDapiQrCode(targetSessionId);

        if (response.connected === true) {
          setConnectionState('connected');
          setIsQrModalOpen(false);
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          if (expiryTimerRef.current) {
            clearInterval(expiryTimerRef.current);
            expiryTimerRef.current = null;
          }
          if (restaurante) {
            updateRestaurante({ ...restaurante, dapi_status: 'connected' });
          }
        } else if (response.expired || response.status === 'expired') {
          setConnectionState('expired');
          setErrorMessage(response.error || 'O token da sessão D-API expirou. Clique em Atualizar QR Code para renovar.');
        } else if (response.qrcode) {
          setQrCodeData(response.qrcode);
          setConnectionState('qrcode');
          setTimeUntilExpiry(QR_EXPIRY_SECONDS);
          startStatusPolling();
        } else {
          const refreshErr =
            response.error === 'NOT_FOUND'
              ? 'Sessão ainda não inicializada na D-API. Aguarde alguns instantes e tente novamente.'
              : response.error || 'Não foi possível atualizar o QR Code.';
          throw new Error(refreshErr);
        }
      } catch (err: any) {
        console.error('[WhatsAppView] Erro ao atualizar QR Code via PATCH cloud-api:', err);
        const msg =
          err?.message === 'NOT_FOUND'
            ? 'Sessão não encontrada na D-API. Aguarde alguns instantes e tente novamente.'
            : err?.message || 'Erro ao atualizar QR Code.';
        setErrorMessage(msg);
      } finally {
        isRefreshingQrRef.current = false;
        setIsRefreshingQr(false);
      }
    },
    [restaurante, updateRestaurante, startStatusPolling]
  );

  /**
   * Atualização manual do QR Code ao clicar no botão "Atualizar QR Code"
   */
  const handleRefreshQrCode = async () => {
    const sessionId =
      restaurante?.dapi_session_id ||
      user.dapi_session_id ||
      restauranteId;

    if (!sessionId) {
      setErrorMessage('ID de sessão D-API não configurado.');
      return;
    }

    await triggerRefreshQr(sessionId, 'manual');
  };

  /**
   * Monitora a expiração do QR Code: quando o contador expira, dispara o PATCH cloud-api automaticamente
   */
  useEffect(() => {
    if (!isQrModalOpen || connectionState !== 'qrcode' || !qrCodeData) {
      if (expiryTimerRef.current) {
        clearInterval(expiryTimerRef.current);
        expiryTimerRef.current = null;
      }
      return;
    }

    const sessionId =
      restaurante?.dapi_session_id ||
      user.dapi_session_id ||
      restauranteId;

    if (!sessionId) return;

    expiryTimerRef.current = setInterval(() => {
      setTimeUntilExpiry((prev) => {
        if (prev <= 1) {
          // QR Code expirou! Executa atualização da conexão via PATCH cloud-api
          triggerRefreshQr(sessionId, 'expired');
          return QR_EXPIRY_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (expiryTimerRef.current) {
        clearInterval(expiryTimerRef.current);
        expiryTimerRef.current = null;
      }
    };
  }, [isQrModalOpen, connectionState, qrCodeData, restaurante, user, restauranteId, triggerRefreshQr]);

  /**
   * Verificação manual acionada pelo lojista ("Já escaneei")
   */
  const handleManualCheckStatus = async () => {
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const res = await checkDapiStatus(restauranteId);
      if (res.connected) {
        setConnectionState('connected');
        setIsQrModalOpen(false); // Fecha o modal
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        if (expiryTimerRef.current) {
          clearInterval(expiryTimerRef.current);
          expiryTimerRef.current = null;
        }
        if (restaurante) {
          updateRestaurante({ ...restaurante, dapi_status: 'connected' });
        }
        refreshSession({ background: true }).catch(() => {});
      } else {
        // Tenta mais uma consulta rápida na D-API
        await handleRefreshQrCode();
      }
    } catch (err: any) {
      console.warn('[WhatsAppView] Erro ao checar status manualmente:', err);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCloseModal = () => {
    setIsQrModalOpen(false);
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (expiryTimerRef.current) {
      clearInterval(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  };

  /**
   * Abre o modal de confirmação para desconectar o WhatsApp
   */
  const handleDisconnectWhatsApp = () => {
    if (isDisconnecting) return;
    setIsConfirmDisconnectOpen(true);
  };

  /**
   * Dispara a requisição oficial (POST /sessions/:sessionId/disconnect) para a D-API.
   * Não exclui a sessão e preserva o dapi_session_id no banco.
   * Só atualiza o Supabase e a UI quando a D-API confirmar a operação com status 2xx.
   */
  const handleConfirmDisconnect = async () => {
    if (isDisconnecting) return;

    setIsDisconnecting(true);
    setErrorMessage(null);

    try {
      console.log(`[WhatsAppView] Disparando POST para desconectar sessão ${initialSessionId} na D-API...`);
      const result = await disconnectDapiWhatsApp(initialSessionId, restauranteId);

      if (!result.success) {
        throw new Error(result.error || 'Falha ao desconectar na D-API. A sessão permanece inalterada.');
      }

      // Só atualiza a interface para desconectado após confirmação da D-API
      setConnectionState('disconnected');
      setQrCodeData(null);
      setIsQrModalOpen(false);
      setIsConfirmDisconnectOpen(false);

      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (expiryTimerRef.current) {
        clearInterval(expiryTimerRef.current);
        expiryTimerRef.current = null;
      }

      const currentRest = restauranteRef.current;
      if (currentRest) {
        updateRestaurante({
          ...currentRest,
          dapi_status: 'disconnected',
        });
      }

      console.log('[WhatsAppView] Sessão desconectada com sucesso:', result);
    } catch (err: any) {
      console.error('[WhatsAppView] Erro ao desconectar sessão da D-API:', err);
      setErrorMessage(err?.message || 'Falha ao desconectar da D-API. Tente novamente.');
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-50/50 p-4 sm:p-6 lg:p-8 min-h-0">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* ===================================================================== */}
        {/* CABEÇALHO DA PÁGINA */}
        {/* ===================================================================== */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 flex items-center gap-2.5">
              <span>WhatsApp</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                Integração D-API
              </span>
            </h1>
            <p className="mt-1 text-sm text-stone-500 max-w-2xl leading-relaxed">
              Conecte o WhatsApp do estabelecimento {user.restaurantName} via D-API para envio automático de pedidos e comunicação em tempo real.
            </p>
          </div>

          {/* Badge de Status da Conexão */}
          <div className="self-start sm:self-center">
            {connectionState === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>WhatsApp Conectado</span>
              </span>
            ) : connectionState === 'expired' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs animate-pulse">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                <span>Expired (Token Expirado)</span>
              </span>
            ) : connectionState === 'connecting' || isVerifying || isCheckingStatusLive ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-sky-50 text-sky-800 border border-sky-300 shadow-2xs">
                <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin" />
                <span>{connectionState === 'connecting' ? 'Reconectando...' : 'Verificando Conexão...'}</span>
              </span>
            ) : isQrModalOpen ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
                <Radio className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
                <span>Aguardando Leitura</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-stone-100 text-stone-600 border border-stone-200">
                <WifiOff className="w-3.5 h-3.5 text-stone-400" />
                <span>Desconectado</span>
              </span>
            )}
          </div>
        </div>

        {/* ===================================================================== */}
        {/* INDICADOR VISUAL: STATUS DA SESSÃO (D-API) */}
        {/* Exibe ícones dos status: Conectado, Desconectado, Expired, Reconectando */}
        {/* ===================================================================== */}
        <div className="bg-white rounded-2xl border border-stone-200/80 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wider">
                  Status da Sessão D-API
                </h2>
                {connectionState === 'connected' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Conectado
                  </span>
                )}
                {connectionState === 'expired' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    Expired (Token Expirado)
                  </span>
                )}
                {connectionState === 'connecting' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                    <Loader2 className="w-3 h-3 text-sky-600 animate-spin" />
                    Reconectando...
                  </span>
                )}
                {(connectionState === 'disconnected' || connectionState === 'error') && !isCheckingStatusLive && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                    <WifiOff className="w-3 h-3 text-stone-400" />
                    Desconectado
                  </span>
                )}
                {isCheckingStatusLive && connectionState !== 'connecting' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                    <Loader2 className="w-3 h-3 text-blue-600 animate-spin" />
                    Verificando conexão...
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Monitoramento do token e conexão com o cluster da D-API (atualizado a cada 10s)
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              {lastCheckedTime && (
                <span className="text-[11px] text-stone-400 font-mono hidden sm:inline">
                  Verificado às {lastCheckedTime}
                </span>
              )}
              <button
                type="button"
                onClick={handleCheckStatusLive}
                disabled={isCheckingStatusLive}
                className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 active:bg-stone-300 text-stone-700 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Consultar status no endpoint da API"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-stone-500 ${isCheckingStatusLive ? 'animate-spin text-emerald-600' : ''}`} />
                <span>{isCheckingStatusLive ? 'Verificando...' : 'Verificar Status'}</span>
              </button>
            </div>
          </div>

          {/* Grid com 4 Cards Visuais dos Status: Conectado, Desconectado, Expired, Reconectando */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            
            {/* 1. CARD CONECTADO */}
            <div
              className={`relative rounded-xl p-3.5 border transition-all ${
                connectionState === 'connected'
                  ? 'bg-emerald-50/90 border-emerald-300 ring-2 ring-emerald-400/30 shadow-xs'
                  : 'bg-stone-50/60 border-stone-200/70 opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                      connectionState === 'connected'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold block text-stone-900">
                      Conectado
                    </span>
                    <span className="text-[11px] text-stone-500 block leading-tight">
                      Sessão ativa e online
                    </span>
                  </div>
                </div>
                {connectionState === 'connected' && (
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-200" />
                )}
              </div>
            </div>

            {/* 2. CARD DESCONECTADO */}
            <div
              className={`relative rounded-xl p-3.5 border transition-all ${
                connectionState === 'disconnected' || connectionState === 'error'
                  ? 'bg-stone-100/90 border-stone-300 ring-2 ring-stone-400/20 shadow-xs'
                  : 'bg-stone-50/60 border-stone-200/70 opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                      connectionState === 'disconnected' || connectionState === 'error'
                        ? 'bg-stone-600 text-white shadow-xs'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    <WifiOff className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold block text-stone-900">
                      Desconectado
                    </span>
                    <span className="text-[11px] text-stone-500 block leading-tight">
                      Aparelho desemparelhado
                    </span>
                  </div>
                </div>
                {(connectionState === 'disconnected' || connectionState === 'error') && (
                  <span className="w-2.5 h-2.5 rounded-full bg-stone-400 ring-4 ring-stone-200" />
                )}
              </div>
            </div>

            {/* 3. CARD EXPIRED */}
            <div
              className={`relative rounded-xl p-3.5 border transition-all ${
                connectionState === 'expired'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400/40 shadow-xs'
                  : 'bg-stone-50/60 border-stone-200/70 opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                      connectionState === 'expired'
                        ? 'bg-amber-500 text-white shadow-xs animate-bounce'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold block text-amber-950">
                      Token Expirado
                    </span>
                    <span className="text-[11px] text-amber-800/80 block leading-tight">
                      Token expirado na API
                    </span>
                  </div>
                </div>
                {connectionState === 'expired' && (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-200 animate-ping" />
                )}
              </div>
            </div>

            {/* 4. CARD RECONECTANDO / VERIFICANDO */}
            <div
              className={`relative rounded-xl p-3.5 border transition-all ${
                connectionState === 'connecting' || isVerifying || isCheckingStatusLive
                  ? 'bg-sky-50 border-sky-400 ring-2 ring-sky-400/40 shadow-xs'
                  : 'bg-stone-50/60 border-stone-200/70 opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                      connectionState === 'connecting' || isVerifying || isCheckingStatusLive
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    <Loader2 className={`w-5 h-5 ${connectionState === 'connecting' || isVerifying || isCheckingStatusLive ? 'animate-spin' : ''}`} />
                  </div>
                  <div>
                    <span className="text-xs font-bold block text-stone-900">
                      {connectionState === 'connecting' ? 'Reconectando' : 'Verificando'}
                    </span>
                    <span className="text-[11px] text-stone-500 block leading-tight">
                      {isCheckingStatusLive ? 'Checando D-API...' : 'Sincronizando estado'}
                    </span>
                  </div>
                </div>
                {(connectionState === 'connecting' || isVerifying || isCheckingStatusLive) && (
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 ring-4 ring-sky-200 animate-pulse" />
                )}
              </div>
            </div>

          </div>

          {/* AVISO EM DESTAQUE QUANDO O STATUS FOR EXPIRED */}
          {connectionState === 'expired' && (
            <div className="rounded-xl p-4 bg-amber-50 border-2 border-amber-300 text-amber-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-200/80 text-amber-800 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-2xs">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950 flex items-center gap-2">
                    <span>Atenção: Token da Sessão Expirado</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-200 text-[10px] font-mono font-bold">EXPIRED</span>
                  </h4>
                  <p className="text-xs text-amber-800 leading-relaxed max-w-xl">
                    O endpoint da D-API indicou que o token desta sessão expirou. O envio automático de pedidos pelo WhatsApp está pausado até a reconexão.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenConnectModal}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reconectar / Renovar Token</span>
              </button>
            </div>
          )}
        </div>

        {/* ===================================================================== */}
        {/* PAINEL PRINCIPAL (CONECTADO VS EXPIRED VS DESCONECTADO) */}
        {/* ===================================================================== */}
        <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
          
          {/* 1. ESTADO CONECTADO COM SUCESSO */}
          {connectionState === 'connected' && (
            <div className="p-6 sm:p-10 text-center max-w-xl mx-auto space-y-6">
              <div className="w-20 h-20 rounded-3xl bg-emerald-50 text-emerald-600 border-2 border-emerald-200 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-11 h-11 text-emerald-600" />
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>Sessão D-API Ativa</span>
                </div>
                <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
                  WhatsApp Conectado com Sucesso
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed max-w-md mx-auto">
                  Seu WhatsApp está emparelhado e pronto para enviar mensagens automáticas, confirmações de pedidos e notificações aos seus clientes.
                </p>
              </div>

              {/* Informações da Conexão com a D-API */}
              <div className="bg-stone-50 rounded-xl p-4 border border-stone-200 text-xs text-left grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <span className="text-stone-400 block text-[11px] font-medium uppercase tracking-wider">
                    Estabelecimento
                  </span>
                  <span className="font-semibold text-stone-800 text-sm">
                    {user.restaurantName}
                  </span>
                </div>

                <div>
                  <span className="text-stone-400 block text-[11px] font-medium uppercase tracking-wider">
                    Status D-API
                  </span>
                  <span className="font-semibold text-emerald-700 flex items-center gap-1.5 text-sm">
                    <Wifi className="w-4 h-4 text-emerald-600" />
                    <span>Conectado (Online)</span>
                  </span>
                </div>

                <div className="sm:col-span-2 pt-1 border-t border-stone-200/60 flex items-center justify-between text-[11px]">
                  <span className="text-stone-400 font-mono">
                    Session ID: <strong className="text-stone-600">{initialSessionId}</strong>
                  </span>
                  <span className="text-emerald-700 font-medium flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Webhook Ativo
                  </span>
                </div>
              </div>

              {/* Botões de Ação */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  id="btn-desconectar-whatsapp"
                  onClick={handleDisconnectWhatsApp}
                  disabled={isDisconnecting}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200/90 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                  title="Desconectar WhatsApp na D-API via POST (encerra conexão preservando a sessão)"
                >
                  {isDisconnecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  <span>{isDisconnecting ? 'Desconectando...' : 'Desconectar WhatsApp'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenConnectModal}
                  disabled={isDisconnecting}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 active:bg-stone-300 text-stone-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  title="Trocar aparelho escaneando um novo QR Code"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reconectar / Trocar Aparelho</span>
                </button>
              </div>
            </div>
          )}

          {/* 2. ESTADO EXPIRED (TOKEN EXPIRADO) */}
          {connectionState === 'expired' && (
            <div className="p-6 sm:p-10 text-center max-w-xl mx-auto space-y-6">
              <div className="w-20 h-20 rounded-3xl bg-amber-50 text-amber-600 border-2 border-amber-300 flex items-center justify-center mx-auto shadow-sm">
                <AlertTriangle className="w-11 h-11 text-amber-600 animate-pulse" />
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                  <span>Status da Sessão: Expired</span>
                </div>
                <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
                  Token da Sessão Expirado
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed max-w-md mx-auto">
                  O token de autenticação desta sessão WhatsApp na D-API expirou. Para restabelecer o envio automático de pedidos e mensagens, é necessário atualizar a conexão.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-left flex items-start gap-2.5 text-xs text-amber-800">
                  <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMessage}</span>
                </div>
              )}

              {/* Botões de Ação para o Estado Expired */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  id="btn-renovar-token-whatsapp"
                  onClick={handleOpenConnectModal}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white text-sm font-bold tracking-wide shadow-sm shadow-amber-950/20 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Renovar Token e Conectar</span>
                </button>

                <button
                  type="button"
                  onClick={handleCheckStatusLive}
                  disabled={isCheckingStatusLive}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatusLive ? 'animate-spin' : ''}`} />
                  <span>Verificar Status Novamente</span>
                </button>
              </div>

              <div className="pt-4 border-t border-stone-100 flex items-center justify-center gap-2 text-xs text-stone-400">
                <ShieldCheck className="w-4 h-4 text-stone-400" />
                <span>Atualização instantânea via PATCH connections/cloud-api</span>
              </div>
            </div>
          )}

          {/* 3. ESTADO DESCONECTADO OU OUTRO ERRO */}
          {connectionState !== 'connected' && connectionState !== 'expired' && (
            <div className="p-6 sm:p-10 text-center max-w-xl mx-auto space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center mx-auto shadow-xs">
                <MessageCircle className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-stone-900">
                  Conecte o WhatsApp do seu restaurante
                </h2>
                <p className="text-sm text-stone-500 leading-relaxed">
                  Escaneie o QR Code fornecido pela D-API para ativar o atendimento automático, envio de pedidos e confirmações em tempo real.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-left flex items-start gap-2.5 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMessage}</span>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  id="btn-conectar-whatsapp"
                  onClick={handleOpenConnectModal}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-bold tracking-wide shadow-sm shadow-emerald-950/20 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Conectar WhatsApp</span>
                </button>
              </div>

              <div className="pt-4 border-t border-stone-100 flex items-center justify-center gap-2 text-xs text-stone-400">
                <ShieldCheck className="w-4 h-4 text-stone-400" />
                <span>Integração D-API com Webhook de status automatizado</span>
              </div>
            </div>
          )}

        </div>

        {/* ===================================================================== */}
        {/* MODAL DO QR CODE (D-API) */}
        {/* Abre quando o lojista clica para conectar e fecha ao virar connected */}
        {/* ===================================================================== */}
        {isQrModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-xl rounded-2xl border border-stone-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
              
              {/* Topo do Modal */}
              <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between bg-stone-50/60">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center flex-shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-stone-900 leading-tight">
                      Conectar WhatsApp via D-API
                    </h3>
                    <p className="text-xs text-stone-500">
                      Sessão: <span className="font-mono">{initialSessionId}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="w-8 h-8 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center transition cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Corpo do Modal com o QR Code */}
              <div className="p-6 overflow-y-auto space-y-6">
                
                {/* Indicador de Status em Tempo Real dentro do Modal */}
                {connectionState === 'expired' ? (
                  <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-amber-50/90 border border-amber-300 text-xs text-amber-900 animate-pulse">
                    <span className="flex items-center gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>Token da sessão expirado. Atualizando o QR Code para renovar...</span>
                    </span>
                    {lastCheckedTime && (
                      <span className="text-[11px] text-amber-700 font-mono">
                        {lastCheckedTime}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-800">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                      <span>Aguardando leitura do QR Code no celular...</span>
                    </span>
                    {lastCheckedTime && (
                      <span className="text-[11px] text-emerald-600/80 font-mono">
                        {lastCheckedTime}
                      </span>
                    )}
                  </div>
                )}

                {errorMessage && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                {/* Container do QR Code */}
                <div className="flex flex-col items-center justify-center py-2">
                  <div className="bg-white p-5 rounded-2xl border-2 border-stone-200 shadow-sm flex flex-col items-center justify-center min-h-[260px] min-w-[260px] relative">
                    {isRefreshingQr ? (
                      <div className="flex flex-col items-center justify-center gap-3 text-stone-500 p-8">
                        <Loader2 className="w-10 h-10 animate-spin text-emerald-600" />
                        <span className="text-xs font-semibold">Carregando QR Code da D-API...</span>
                      </div>
                    ) : qrCodeData ? (
                      <img
                        src={qrCodeData}
                        alt="QR Code WhatsApp D-API"
                        className="w-60 h-60 sm:w-64 sm:h-64 object-contain rounded-lg"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-3 text-stone-400 p-8">
                        <QrCode className="w-12 h-12 text-stone-300 animate-pulse" />
                        <span className="text-xs font-medium">QR Code indisponível</span>
                      </div>
                    )}

                    <div className="mt-3.5 flex items-center justify-between w-full max-w-[260px] px-1 text-[11px]">
                      <span className="font-mono text-stone-400 uppercase tracking-wider text-[10px]">
                        Status: {connectionState}
                      </span>

                      {connectionState === 'qrcode' && qrCodeData && (
                        <div className="flex items-center gap-1.5 font-medium">
                          <Timer className={`w-3.5 h-3.5 ${timeUntilExpiry <= 5 ? 'text-amber-500 animate-spin' : 'text-stone-400'}`} />
                          {isRefreshingQr ? (
                            <span className="text-emerald-700 font-semibold text-[11px] animate-pulse">Atualizando...</span>
                          ) : (
                            <span className={timeUntilExpiry <= 5 ? 'text-amber-600 font-bold text-[11px]' : 'text-stone-500 text-[11px]'}>
                              Expira em <strong>{timeUntilExpiry}s</strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Passo a Passo para o Lojista */}
                <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/80 space-y-2.5">
                  <div className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                    Como conectar com seu celular:
                  </div>

                  <div className="space-y-2 text-xs text-stone-600">
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center flex-shrink-0 mt-0.5">
                        1
                      </span>
                      <p>
                        Abra o <strong className="text-stone-900">WhatsApp</strong> no celular do restaurante.
                      </p>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center flex-shrink-0 mt-0.5">
                        2
                      </span>
                      <p>
                        Toque no menu de <strong className="text-stone-900">3 pontos</strong> (ou Configurações) e selecione <strong className="text-stone-900">Aparelhos conectados</strong>.
                      </p>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center flex-shrink-0 mt-0.5">
                        3
                      </span>
                      <p>
                        Toque em <strong className="text-stone-900">Conectar um aparelho</strong> e aponte a câmera para este QR Code.
                      </p>
                    </div>
                  </div>
                </div>

              </div>

              {/* Rodapé com Ações do Modal */}
              <div className="px-6 py-4 bg-stone-50/80 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleRefreshQrCode}
                  disabled={isRefreshingQr}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-stone-500 ${isRefreshingQr ? 'animate-spin' : ''}`} />
                  <span>Atualizar QR Code</span>
                </button>

                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleManualCheckStatus}
                    disabled={isVerifying}
                    className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-xs"
                  >
                    {isVerifying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isVerifying ? 'Verificando...' : 'Já escaneei'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-4 py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 text-xs font-semibold transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* MODAL DE CONFIRMAÇÃO DE DESCONEXÃO (SEM window.confirm) */}
        {/* ===================================================================== */}
        {isConfirmDisconnectOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-stone-200 max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">Desconectar WhatsApp?</h3>
                  <p className="text-xs text-stone-500">Encerra a conexão ativa sem excluir a sessão</p>
                </div>
              </div>

              <p className="text-xs text-stone-600 leading-relaxed">
                O aparelho será desconectado da D-API. A sessão continuará configurada no sistema para que você possa reconectar facilmente a qualquer momento escaneando um novo QR Code.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsConfirmDisconnectOpen(false)}
                  disabled={isDisconnecting}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 transition cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-confirmar-desconexao"
                  onClick={handleConfirmDisconnect}
                  disabled={isDisconnecting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {isDisconnecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>{isDisconnecting ? 'Desconectando...' : 'Confirmar Desconexão'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* CARDS AUXILIARES (WHATSAPP WEB & DICAS) */}
        {/* ===================================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card WhatsApp Web */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center flex-shrink-0">
                <Smartphone className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">WhatsApp Web</h3>
                <p className="text-xs text-stone-500">Atendimento manual no navegador</p>
              </div>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Você pode abrir o WhatsApp Web para conversar manualmente com os clientes sempre que necessário.
            </p>
            <a
              href="https://web.whatsapp.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs font-bold text-emerald-600 hover:text-emerald-700 transition"
            >
              <span>Abrir WhatsApp Web</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Card Dicas & Boas Práticas */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center flex-shrink-0">
                <Bot className="w-5 h-5 text-orange-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">Atendimento e Automação</h3>
                <p className="text-xs text-stone-500">Dicas para manter a conexão ativa</p>
              </div>
            </div>
            <ul className="text-xs text-stone-600 space-y-1.5 list-disc list-inside">
              <li>Mantenha o celular do restaurante conectado à internet.</li>
              <li>Não encerre a sessão em "Aparelhos conectados" no celular.</li>
              <li>A Edge Function D-API-STATUS sincroniza o status automaticamente via webhook.</li>
            </ul>
          </div>
        </div>

      </div>
    </div>
  );
};
