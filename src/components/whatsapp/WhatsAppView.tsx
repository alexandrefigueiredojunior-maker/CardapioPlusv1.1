import React, { useState, useEffect, useRef } from 'react';
import {
  MessageCircle,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Smartphone,
  ShieldCheck,
  ExternalLink,
  Bot,
  Wifi,
  WifiOff,
  Sparkles,
} from 'lucide-react';
import { RestaurantUser } from '../../types';
import {
  createWaflyInstance,
  checkWaflyStatus,
  formatQrCodeSource,
  WhatsAppConnectionState,
  WaflyConnectionResponse,
} from '../../services/wafly';

interface WhatsAppViewProps {
  user: RestaurantUser;
}

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({ user }) => {
  const [connectionState, setConnectionState] = useState<WhatsAppConnectionState>('disconnected');
  const [qrCodeData, setQrCodeData] = useState<string | null>(null);
  const [instanceStatus, setInstanceStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Limpa timer de polling ao desmontar o componente
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  /**
   * Dispara a solicitação de conexão chamando a Edge Function 'wafly-create-instance'
   */
  const handleConnectWhatsApp = async () => {
    if (connectionState === 'connecting') return;

    setConnectionState('connecting');
    setErrorMessage(null);
    setQrCodeData(null);

    try {
      const response: WaflyConnectionResponse = await createWaflyInstance();

      if (response.connected === true) {
        setConnectionState('connected');
        setInstanceStatus(response.status || 'CONNECTED');
      } else if (response.qrcode) {
        const formattedQr = formatQrCodeSource(response.qrcode);
        setQrCodeData(formattedQr);
        setInstanceStatus(response.status || 'PENDING_QR');
        setConnectionState('qrcode');

        // Inicia polling de verificação suave da conexão enquanto exibe o QR Code
        startStatusPolling();
      } else {
        // Se retornou sucesso mas sem QR Code e sem conectado direto
        if (response.success) {
          setConnectionState('qrcode');
          setInstanceStatus(response.status || 'READY');
        } else {
          throw new Error('Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.');
        }
      }
    } catch (err: any) {
      console.error('[WhatsAppView] Erro ao conectar WhatsApp:', err);
      setErrorMessage(
        err?.message || 'Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.'
      );
      setConnectionState('error');
    }
  };

  /**
   * Inicia verificação periódica de status enquanto o QR Code está em tela
   */
  const startStatusPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
    }

    pollTimerRef.current = setInterval(async () => {
      try {
        const statusRes = await checkWaflyStatus();
        if (statusRes && statusRes.connected === true) {
          setConnectionState('connected');
          setInstanceStatus(statusRes.status || 'CONNECTED');
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
          }
        }
      } catch {
        // Silencioso no polling automático
      }
    }, 6000);
  };

  /**
   * Verificação manual acionada pelo usuário ("Já escaneei")
   */
  const handleManualCheckStatus = async () => {
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const statusRes = await checkWaflyStatus();
      if (statusRes && statusRes.connected === true) {
        setConnectionState('connected');
        setInstanceStatus(statusRes.status || 'CONNECTED');
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
        }
      } else {
        // Caso ainda não tenha sido identificado, podemos reconsultar ou re-gerar
        const refreshed = await createWaflyInstance();
        if (refreshed.connected === true) {
          setConnectionState('connected');
          setInstanceStatus(refreshed.status || 'CONNECTED');
        } else if (refreshed.qrcode) {
          setQrCodeData(formatQrCodeSource(refreshed.qrcode));
        }
      }
    } catch (err: any) {
      console.warn('[WhatsAppView] Falha ao verificar status:', err);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-50/50 p-4 sm:p-6 lg:p-8 min-h-0">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Cabeçalho da Página */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 flex items-center gap-2.5">
              <span>WhatsApp</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                Atendimento Inteligente
              </span>
            </h1>
            <p className="mt-1 text-sm text-stone-500 max-w-2xl leading-relaxed">
              Gerencie a conexão do WhatsApp do estabelecimento {user.restaurantName} para envio automático de pedidos e comunicação com clientes.
            </p>
          </div>

          {/* Badge de Status no Cabeçalho */}
          <div className="self-start sm:self-center">
            {connectionState === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Conectado
              </span>
            ) : connectionState === 'connecting' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                <Loader2 className="w-3 h-3 animate-spin text-amber-600" />
                Conectando...
              </span>
            ) : connectionState === 'qrcode' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                <QrCode className="w-3 h-3 text-blue-600" />
                Aguardando Leitura
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-stone-100 text-stone-600 border border-stone-200">
                <WifiOff className="w-3 h-3 text-stone-400" />
                Desconectado
              </span>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CARD PRINCIPAL DE CONEXÃO DO WHATSAPP (5 ESTADOS) */}
        {/* ========================================================================= */}

        <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
          
          {/* ESTADO 1: DESCONECTADO */}
          {connectionState === 'disconnected' && (
            <div className="p-6 sm:p-10 text-center max-w-xl mx-auto space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center mx-auto shadow-xs">
                <MessageCircle className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-stone-900">
                  Conecte o WhatsApp do seu restaurante
                </h2>
                <p className="text-sm text-stone-500 leading-relaxed">
                  para ativar o atendimento automático, notificações de status de pedidos e confirmações em tempo real.
                </p>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  id="btn-conectar-whatsapp"
                  onClick={handleConnectWhatsApp}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-bold tracking-wide shadow-sm shadow-emerald-950/20 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Conectar WhatsApp</span>
                </button>
              </div>

              <div className="pt-4 border-t border-stone-100 flex items-center justify-center gap-2 text-xs text-stone-400">
                <ShieldCheck className="w-4 h-4 text-stone-400" />
                <span>Conexão criptografada de ponta a ponta</span>
              </div>
            </div>
          )}

          {/* ESTADO 2: CONECTANDO (LOADING) */}
          {connectionState === 'connecting' && (
            <div className="p-8 sm:p-12 text-center max-w-md mx-auto space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center mx-auto shadow-xs">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-stone-900">
                  Conectando WhatsApp...
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 leading-relaxed">
                  Iniciando a sessão segura com o servidor e gerando o QR Code de autenticação. Por favor, aguarde alguns instantes.
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs font-medium text-stone-400 pt-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span>Preparando conexão segura</span>
              </div>
            </div>
          )}

          {/* ESTADO 3: QR CODE DISPONÍVEL */}
          {connectionState === 'qrcode' && (
            <div className="p-6 sm:p-8 space-y-6">
              <div className="text-center max-w-lg mx-auto space-y-1.5">
                <h2 className="text-xl font-bold text-stone-900 flex items-center justify-center gap-2">
                  <QrCode className="w-5 h-5 text-emerald-600" />
                  <span>Escaneie o QR Code</span>
                </h2>
                <p className="text-xs sm:text-sm text-stone-500">
                  Abra o WhatsApp no celular do restaurante, acesse Dispositivos conectados e escaneie este código.
                </p>
              </div>

              {/* Área do QR Code com Alta Legibilidade */}
              <div className="flex flex-col md:flex-row items-center justify-center gap-8 py-2">
                {/* QR Code Container */}
                <div className="bg-white p-5 rounded-2xl border-2 border-stone-200 shadow-sm flex flex-col items-center justify-center relative group">
                  {qrCodeData ? (
                    <img
                      src={qrCodeData}
                      alt="QR Code de conexão do WhatsApp"
                      className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-lg"
                    />
                  ) : (
                    <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-lg bg-stone-100 flex flex-col items-center justify-center gap-3 text-stone-400">
                      <QrCode className="w-12 h-12 text-stone-300 animate-pulse" />
                      <span className="text-xs font-medium">Carregando código...</span>
                    </div>
                  )}

                  {/* Tag informativa abaixo do QR */}
                  <span className="mt-3 text-[11px] font-mono text-stone-400 uppercase tracking-wider">
                    {instanceStatus ? `Status: ${instanceStatus}` : 'Aguardando leitura'}
                  </span>
                </div>

                {/* Instruções Passo a Passo */}
                <div className="max-w-xs space-y-4">
                  <div className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                    Passo a passo no celular:
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                        1
                      </span>
                      <p className="text-xs text-stone-600 leading-relaxed">
                        Abra o aplicativo do <strong className="text-stone-800">WhatsApp</strong> no celular do restaurante.
                      </p>
                    </div>

                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                        2
                      </span>
                      <p className="text-xs text-stone-600 leading-relaxed">
                        Toque em <strong className="text-stone-800">Configurações</strong> ou no menu de 3 pontos e selecione <strong className="text-stone-800">Aparelhos conectados</strong>.
                      </p>
                    </div>

                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                        3
                      </span>
                      <p className="text-xs text-stone-600 leading-relaxed">
                        Toque em <strong className="text-stone-800">Conectar um aparelho</strong> e aponte a câmera para este QR Code.
                      </p>
                    </div>
                  </div>

                  {/* Ações Auxiliares: Verificar Status ou Atualizar QR */}
                  <div className="pt-3 border-t border-stone-100 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleManualCheckStatus}
                      disabled={isVerifying}
                      className="w-full px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isVerifying ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isVerifying ? 'Verificando conexão...' : 'Já escaneei o QR Code'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleConnectWhatsApp}
                      className="w-full px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-stone-500" />
                      <span>Atualizar QR Code</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ESTADO 4: WHATSAPP CONECTADO */}
          {connectionState === 'connected' && (
            <div className="p-6 sm:p-10 text-center max-w-xl mx-auto space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-9 h-9 text-emerald-600" />
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>🟢 WhatsApp conectado</span>
                </div>
                <h2 className="text-xl font-bold text-stone-900 pt-1">
                  WhatsApp Conectado com Sucesso
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Seu WhatsApp está conectado e pronto para receber mensagens, enviar confirmações de pedidos e interagir com clientes.
                </p>
              </div>

              {/* Informações da Conexão */}
              <div className="bg-stone-50 rounded-xl p-4 border border-stone-200 text-xs text-left grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-stone-400 block text-[11px]">Estabelecimento:</span>
                  <span className="font-semibold text-stone-800">{user.restaurantName}</span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[11px]">Status da Conexão:</span>
                  <span className="font-semibold text-emerald-700 flex items-center gap-1">
                    <Wifi className="w-3.5 h-3.5" /> Ativa e Operacional
                  </span>
                </div>
              </div>

              {/* Botões de Ação */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleConnectWhatsApp}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reconectar / Trocar Aparelho</span>
                </button>
              </div>
            </div>
          )}

          {/* ESTADO 5: ERRO */}
          {connectionState === 'error' && (
            <div className="p-6 sm:p-10 text-center max-w-lg mx-auto space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center mx-auto shadow-xs">
                <AlertCircle className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h2 className="text-lg font-bold text-stone-900">
                  Falha na Conexão
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {errorMessage || 'Não foi possível conectar o WhatsApp. Tente novamente em alguns instantes.'}
                </p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleConnectWhatsApp}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Tentar novamente</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConnectionState('disconnected')}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition cursor-pointer"
                >
                  <span>Voltar</span>
                </button>
              </div>
            </div>
          )}

        </div>

        {/* ========================================================================= */}
        {/* SEÇÃO SECUNDÁRIA: ACESSO RÁPIDO AO WHATSAPP WEB E DICAS DE OPERAÇÃO */}
        {/* ========================================================================= */}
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
              <li>O sistema enviará notificações automáticas para os pedidos.</li>
            </ul>
          </div>

        </div>

      </div>
    </div>
  );
};
