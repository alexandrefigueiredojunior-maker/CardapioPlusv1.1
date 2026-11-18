import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Power,
  KeyRound,
  Hash,
  FlaskConical,
  Trash2,
  Loader2,
  Info,
  ShoppingCart,
  CreditCard,
  PackageCheck,
  MousePointerClick,
  Globe,
} from 'lucide-react';
import {
  Restaurante,
  RestaurantUser,
  RestaurantePixelConfig,
  PixelEventoLog,
  MetaTrackedEventName,
} from '../../types';
import { supabase } from '../../lib/supabase';

interface PixelsConversoesViewProps {
  restaurante: Restaurante | null;
  user: RestaurantUser;
}

interface TrackedEventMetaDefinition {
  eventName: MetaTrackedEventName;
  title: string;
  triggerDescription: string;
  deduplicationKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TRACKED_EVENTS_DEFINITIONS: TrackedEventMetaDefinition[] = [
  {
    eventName: 'PageView',
    title: 'Visualização do Cardápio',
    triggerDescription: 'Disparado quando o cliente acessa a página pública do cardápio digital.',
    deduplicationKey: 'event_id único por visita',
    icon: Globe,
  },
  {
    eventName: 'ViewContent',
    title: 'Visualização de Produto',
    triggerDescription: 'Disparado quando o cliente abre os detalhes e adicionais de um produto.',
    deduplicationKey: 'event_id + ID do produto e preço',
    icon: MousePointerClick,
  },
  {
    eventName: 'AddToCart',
    title: 'Adição ao Carrinho',
    triggerDescription: 'Disparado após validação de adicionais ao incluir um item no carrinho.',
    deduplicationKey: 'event_id + quantidade e valor',
    icon: ShoppingCart,
  },
  {
    eventName: 'InitiateCheckout',
    title: 'Início de Checkout',
    triggerDescription: 'Disparado quando o cliente avança do carrinho para entrega, cupons ou pagamento.',
    deduplicationKey: 'event_id único por sessão de checkout',
    icon: CreditCard,
  },
  {
    eventName: 'Purchase',
    title: 'Pedido Confirmado',
    triggerDescription: 'Disparado somente após gravação confirmada do pedido no banco de dados.',
    deduplicationKey: 'purchase-{pedido_id} + índice único',
    icon: PackageCheck,
  },
];

type LogFilter = 'all' | 'enviado' | 'erro' | 'teste';

export const PixelsConversoesView: React.FC<PixelsConversoesViewProps> = ({
  restaurante,
  user,
}) => {
  const restauranteId = restaurante?.id || user.restauranteId;

  const [config, setConfig] = useState<RestaurantePixelConfig | null>(null);
  const [logs, setLogs] = useState<PixelEventoLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Formulário Meta Ads
  const [pixelIdInput, setPixelIdInput] = useState('');
  const [capiTokenInput, setCapiTokenInput] = useState('');
  const [testEventCodeInput, setTestEventCodeInput] = useState('');
  const [ativoInput, setAtivoInput] = useState(true);
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [clearSavedToken, setClearSavedToken] = useState(false);

  // Estados de ação
  const [isSaving, setIsSaving] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (!supabase) {
      throw new Error('Cliente de autenticação não inicializado.');
    }
    const { data, error } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (error || !token) {
      throw new Error('Sessão expirada. Faça login novamente para gerenciar integrações.');
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }, []);

  const loadConfigAndLogs = useCallback(
    async (silent = false) => {
      if (!restauranteId) {
        setIsLoading(false);
        return;
      }

      if (!silent) setIsLoading(true);
      try {
        const headers = await getAuthHeaders();

        const [cfgRes, logsRes] = await Promise.all([
          fetch(`/api/admin/pixels/config?restauranteId=${encodeURIComponent(restauranteId)}`, {
            method: 'GET',
            headers,
          }),
          fetch(`/api/admin/pixels/logs?restauranteId=${encodeURIComponent(restauranteId)}&limit=60`, {
            method: 'GET',
            headers,
          }),
        ]);

        const cfgJson = await cfgRes.json().catch(() => ({}));
        if (!cfgRes.ok || !cfgJson?.success) {
          throw new Error(cfgJson?.error || 'Não foi possível carregar as configurações de Pixel.');
        }

        const loadedCfg: RestaurantePixelConfig = cfgJson.config;
        setConfig(loadedCfg);
        setPixelIdInput(loadedCfg.pixel_id || '');
        setTestEventCodeInput(loadedCfg.test_event_code || '');
        setAtivoInput(loadedCfg.connected_at ? Boolean(loadedCfg.ativo) : true);
        setCapiTokenInput('');
        setClearSavedToken(false);

        const logsJson = await logsRes.json().catch(() => ({}));
        if (logsRes.ok && logsJson?.success && Array.isArray(logsJson.logs)) {
          setLogs(logsJson.logs);
        }
      } catch (err: any) {
        setFeedback({
          type: 'error',
          message: err?.message || 'Erro ao carregar dados do módulo Pixels e Conversões.',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [restauranteId, getAuthHeaders]
  );

  useEffect(() => {
    loadConfigAndLogs(false);
  }, [loadConfigAndLogs]);

  const handleRefreshLogs = async () => {
    if (!restauranteId) return;
    setIsLoadingLogs(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/pixels/logs?restauranteId=${encodeURIComponent(restauranteId)}&limit=60`,
        { method: 'GET', headers }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Erro ao atualizar logs de diagnóstico.');
      }
      setLogs(Array.isArray(json.logs) ? json.logs : []);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Erro ao atualizar logs.',
      });
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restauranteId) return;

    setFeedback(null);
    const cleanPixelId = pixelIdInput.trim();
    if (!/^\d{8,24}$/.test(cleanPixelId)) {
      setFeedback({
        type: 'error',
        message: 'ID do Meta Pixel inválido. Informe apenas os dígitos numéricos (8 a 24 dígitos).',
      });
      return;
    }

    const cleanToken = capiTokenInput.trim();
    if (cleanToken && cleanToken.length < 20) {
      setFeedback({
        type: 'error',
        message: 'O Token da API de Conversões parece curto ou incompleto. Verifique no Gerenciador de Eventos.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/pixels/config', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          restauranteId,
          pixelId: cleanPixelId,
          capiAccessToken: cleanToken || undefined,
          clearCapiToken: clearSavedToken,
          ativo: ativoInput,
          testEventCode: testEventCodeInput.trim() || null,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Não foi possível salvar a integração Meta Ads.');
      }

      const savedConfig: RestaurantePixelConfig = json.config;
      const wasFirstConnect = !config?.connected_at;
      setConfig(savedConfig);
      setPixelIdInput(savedConfig.pixel_id || '');
      setTestEventCodeInput(savedConfig.test_event_code || '');
      setAtivoInput(Boolean(savedConfig.ativo));
      setCapiTokenInput('');
      setClearSavedToken(false);
      setShowTokenInput(false);

      setFeedback({
        type: 'success',
        message: wasFirstConnect
          ? 'Meta Ads conectado com sucesso! O rastreamento já pode receber eventos do cardápio.'
          : 'Alterações da integração Meta Ads salvas com segurança.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Erro ao salvar integração Meta Ads.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleTracking = async () => {
    if (!restauranteId) return;
    setFeedback(null);

    const nextActive = !ativoInput;

    // Se ainda não conectou pela primeira vez, apenas atualiza o estado local do formulário
    if (!config?.connected_at) {
      setAtivoInput(nextActive);
      return;
    }

    setIsToggling(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/pixels/toggle', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          restauranteId,
          ativo: nextActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Erro ao alterar status do rastreamento.');
      }

      setConfig(json.config);
      setAtivoInput(Boolean(json.config?.ativo));
      setFeedback({
        type: 'success',
        message: json.config?.ativo
          ? 'Rastreamento Meta Pixel e CAPI ativado para este restaurante.'
          : 'Rastreamento pausado. Novos eventos não serão enviados enquanto estiver desativado.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível alternar o status do rastreamento.',
      });
    } finally {
      setIsToggling(false);
    }
  };

  const handleTestIntegration = async () => {
    if (!restauranteId) return;
    setFeedback(null);

    if (!config?.connected_at || !config?.pixel_id) {
      setFeedback({
        type: 'error',
        message: 'Conecte seu Pixel ID e salve o Token da API de Conversões antes de testar.',
      });
      return;
    }

    if (!config?.has_capi_token) {
      setFeedback({
        type: 'error',
        message: 'Salve o Token de acesso da API de Conversões para executar o teste server-side.',
      });
      return;
    }

    setIsTesting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/pixels/test', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          restauranteId,
          testEventCode: testEventCodeInput.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      await handleRefreshLogs();

      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'A Meta recusou o evento de teste. Confira Pixel ID e Token.');
      }

      setFeedback({
        type: 'success',
        message: json.message || 'Evento de teste enviado e aceito pela Meta Conversions API!',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Erro ao executar teste da integração.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const isConnected = Boolean(config?.connected_at && config?.pixel_id);
  const isTrackingActive = Boolean(isConnected && config?.ativo);

  // Contagem de eventos reais enviados por tipo com base nos logs carregados
  const eventCounts = useMemo(() => {
    const counts: Record<MetaTrackedEventName, { sent: number; error: number }> = {
      PageView: { sent: 0, error: 0 },
      ViewContent: { sent: 0, error: 0 },
      AddToCart: { sent: 0, error: 0 },
      InitiateCheckout: { sent: 0, error: 0 },
      Purchase: { sent: 0, error: 0 },
    };

    for (const log of logs) {
      if (log.origem === 'teste') continue;
      const bucket = counts[log.event_name];
      if (!bucket) continue;
      if (log.status === 'enviado') bucket.sent += 1;
      if (log.status === 'erro') bucket.error += 1;
    }
    return counts;
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return logs;
    if (logFilter === 'teste') return logs.filter((l) => l.origem === 'teste');
    return logs.filter((l) => l.status === logFilter);
  }, [logs, logFilter]);

  const formatDateTime = (iso?: string | null) => {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 overflow-y-auto bg-stone-50 p-6 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-stone-500">
          <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
          <span>Carregando configurações de Pixels e Conversões...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-stone-50">
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Cabeçalho de Contexto & Status Geral */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900 tracking-tight">
              Pixels e Conversões · Meta Ads
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Rastreie conversões do cardápio digital via Meta Pixel no navegador e API de Conversões (CAPI) no servidor com deduplicação automática.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {isTrackingActive ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Conectado e Ativo
              </span>
            ) : isConnected ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Power className="w-3.5 h-3.5" />
                Conectado · Pausado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 border border-stone-200 text-stone-600 text-xs font-semibold">
                <XCircle className="w-3.5 h-3.5" />
                Não configurado
              </span>
            )}
          </div>
        </div>

        {/* Alertas de Infraestrutura Server-Side se faltarem env vars */}
        {config && config.capi_ready === false && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Configuração pendente no servidor para a API de Conversões (CAPI)
              </p>
              <p className="text-amber-800 leading-relaxed">
                O Meta Pixel no navegador funcionará normalmente após salvar o Pixel ID, porém o envio server-side (CAPI) e a criptografia do token exigem as variáveis{' '}
                <code className="px-1 py-0.5 bg-amber-100 rounded font-mono">SUPABASE_SERVICE_ROLE_KEY</code> e{' '}
                <code className="px-1 py-0.5 bg-amber-100 rounded font-mono">PIXELS_ENCRYPTION_KEY</code> no ambiente do servidor.
              </p>
            </div>
          </div>
        )}

        {/* Feedback de Ações */}
        {feedback && (
          <div
            className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 text-xs ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : feedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-stone-100 border-stone-200 text-stone-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : feedback.type === 'error' ? (
                <XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-stone-600 flex-shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed font-medium">{feedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-stone-400 hover:text-stone-700 font-bold px-1 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {/* BLOCO 1: CONEXÃO COM META ADS */}
        <section className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center flex-shrink-0">
                <Activity className="w-4.5 h-4.5 text-orange-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">Conexão com Meta Ads</h3>
                <p className="text-xs text-stone-500">
                  Configure exclusivamente o Pixel e o Token deste restaurante ({restaurante?.nome || user.restaurantName})
                </p>
              </div>
            </div>

            {/* Toggle Ativar / Desativar Rastreamento */}
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-stone-600">
                Rastreamento {ativoInput ? 'Ativado' : 'Desativado'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={ativoInput}
                disabled={isToggling}
                onClick={handleToggleTracking}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  ativoInput ? 'bg-emerald-600' : 'bg-stone-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    ativoInput ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveConfig} className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Campo: ID do Meta Pixel */}
              <div className="space-y-1.5">
                <label
                  htmlFor="meta-pixel-id"
                  className="flex items-center gap-1.5 text-xs font-semibold text-stone-800"
                >
                  <Hash className="w-3.5 h-3.5 text-stone-400" />
                  ID do Meta Pixel (Dataset ID)
                </label>
                <input
                  id="meta-pixel-id"
                  type="text"
                  inputMode="numeric"
                  value={pixelIdInput}
                  onChange={(e) => setPixelIdInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="Ex: 123456789012345"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm text-stone-900 font-mono placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required
                />
                <p className="text-[11px] text-stone-500">
                  Encontrado em Meta Gerenciador de Eventos &rarr; Fontes de Dados &rarr; Configurações.
                </p>
              </div>

              {/* Campo: Código de Evento de Teste (opcional) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="meta-test-code"
                  className="flex items-center gap-1.5 text-xs font-semibold text-stone-800"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-stone-400" />
                  Código de Eventos de Teste (Opcional)
                </label>
                <input
                  id="meta-test-code"
                  type="text"
                  value={testEventCodeInput}
                  onChange={(e) => setTestEventCodeInput(e.target.value)}
                  placeholder="Ex: TEST12345 (deixe vazio em produção)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm text-stone-900 font-mono placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
                <p className="text-[11px] text-stone-500">
                  Use somente durante validação na aba &ldquo;Eventos de teste&rdquo; da Meta. Remova após validar.
                </p>
              </div>
            </div>

            {/* Campo: Token de acesso da API de Conversões */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="meta-capi-token"
                  className="flex items-center gap-1.5 text-xs font-semibold text-stone-800"
                >
                  <KeyRound className="w-3.5 h-3.5 text-stone-400" />
                  Token de acesso da API de Conversões (CAPI)
                </label>

                {config?.has_capi_token && !clearSavedToken && (
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium font-mono">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Salvo e criptografado: {config.capi_token_masked || '••••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setClearSavedToken(true)}
                      className="inline-flex items-center gap-1 text-stone-500 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remover token
                    </button>
                  </div>
                )}

                {clearSavedToken && (
                  <button
                    type="button"
                    onClick={() => setClearSavedToken(false)}
                    className="text-[11px] font-medium text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    Cancelar remoção do token atual
                  </button>
                )}
              </div>

              <div className="relative">
                <input
                  id="meta-capi-token"
                  type={showTokenInput ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={clearSavedToken}
                  value={capiTokenInput}
                  onChange={(e) => setCapiTokenInput(e.target.value)}
                  placeholder={
                    clearSavedToken
                      ? 'Token atual será removido ao salvar'
                      : config?.has_capi_token
                      ? 'Token armazenado com segurança — digite um novo apenas se desejar substituir'
                      : 'Cole aqui o token gerado em Gerenciador de Eventos → API de Conversões'
                  }
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-stone-300 bg-white text-sm text-stone-900 font-mono placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 disabled:bg-stone-100 disabled:text-stone-400"
                />
                <button
                  type="button"
                  onClick={() => setShowTokenInput((prev) => !prev)}
                  title={showTokenInput ? 'Ocultar token' : 'Exibir token digitado'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
                >
                  {showTokenInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-stone-500">
                O token é armazenado criptografado no banco (AES-256-GCM) e nunca é exposto no navegador dos clientes do cardápio.
              </p>
            </div>

            {/* Rodapé de Ações */}
            <div className="pt-3 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-stone-500 tabular-nums">
                {config?.updated_at ? (
                  <span>Última atualização: {formatDateTime(config.updated_at)}</span>
                ) : (
                  <span>Nenhuma conexão salva ainda neste restaurante.</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!isConnected ? (
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Conectando...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Conectar
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Salvar alterações
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        </section>

        {/* BLOCO 2: EVENTOS RASTREADOS */}
        <section className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-stone-900">Eventos rastreados</h3>
              <p className="text-xs text-stone-500">
                Disparo sincronizado (Meta Pixel + Conversions API) com o mesmo{' '}
                <code className="px-1 py-0.5 rounded bg-stone-100 font-mono text-[11px]">event_id</code>{' '}
                para evitar contagem duplicada.
              </p>
            </div>
            <span className="text-[11px] font-medium text-stone-500">
              Moeda padrão: BRL
            </span>
          </div>

          <div className="divide-y divide-stone-100">
            {TRACKED_EVENTS_DEFINITIONS.map((ev) => {
              const Icon = ev.icon;
              const stats = eventCounts[ev.eventName];
              return (
                <div
                  key={ev.eventName}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center flex-shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-stone-900 font-mono">
                          {ev.eventName}
                        </span>
                        <span className="text-xs text-stone-400">&middot;</span>
                        <span className="text-xs font-medium text-stone-700">{ev.title}</span>
                      </div>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {ev.triggerDescription}{' '}
                        <span className="text-stone-400">({ev.deduplicationKey})</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 flex-shrink-0 pl-11 sm:pl-0">
                    <div className="text-right tabular-nums">
                      <div className="text-xs font-semibold text-stone-800">
                        {stats.sent} enviado{stats.sent === 1 ? '' : 's'}
                      </div>
                      {stats.error > 0 && (
                        <div className="text-[10px] text-red-600 font-medium">
                          {stats.error} erro{stats.error === 1 ? '' : 's'}
                        </div>
                      )}
                    </div>

                    {isTrackingActive ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Ativo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-100 border border-stone-200 text-stone-500 text-[11px] font-semibold">
                        Inativo
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* BLOCO 3: DIAGNÓSTICO E TESTE DE INTEGRAÇÃO */}
        <section className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">Diagnóstico de eventos (CAPI)</h3>
              <p className="text-xs text-stone-500">
                Envie um evento de teste para a Graph API da Meta e acompanhe os últimos disparos server-side.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshLogs}
                disabled={isLoadingLogs}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                Atualizar
              </button>

              <button
                type="button"
                onClick={handleTestIntegration}
                disabled={isTesting || !isConnected || !config?.has_capi_token}
                title={
                  !isConnected || !config?.has_capi_token
                    ? 'Salve o Pixel ID e o Token da API de Conversões antes de testar'
                    : 'Enviar evento PageView de teste para a Meta Conversions API'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-200 disabled:text-stone-500 disabled:cursor-not-allowed text-white text-xs font-semibold transition cursor-pointer"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Testando...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Testar integração
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Filtros de Logs */}
          <div className="px-5 py-2.5 bg-stone-50/70 border-b border-stone-200 flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'enviado', label: 'Enviados' },
                { id: 'erro', label: 'Com erro' },
                { id: 'teste', label: 'Testes' },
              ] as { id: LogFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLogFilter(f.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  logFilter === f.id
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs font-semibold text-stone-700">
                Nenhum registro encontrado neste filtro
              </p>
              <p className="text-[11px] text-stone-500 max-w-md mx-auto">
                Salve seu Pixel ID e Token da API de Conversões e clique em &ldquo;Testar integração&rdquo; ou navegue pelo cardápio público para gerar os primeiros logs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase tracking-wider bg-stone-50/50">
                    <th className="py-2.5 px-4">Evento</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Origem</th>
                    <th className="py-2.5 px-4">Valor</th>
                    <th className="py-2.5 px-4">Event ID / Trace</th>
                    <th className="py-2.5 px-4">Data / Hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-stone-50/60 align-top">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-stone-900">
                          {log.event_name}
                        </div>
                        {log.error_message && (
                          <div className="text-[11px] text-red-600 mt-1 max-w-xs break-words">
                            {log.error_message}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.status === 'enviado' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            Enviado {log.http_status ? `(${log.http_status})` : ''}
                          </span>
                        ) : log.status === 'erro' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[11px] font-semibold">
                            <XCircle className="w-3 h-3" />
                            Erro {log.http_status ? `(${log.http_status})` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200 text-[11px] font-semibold">
                            Ignorado
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-stone-600 font-medium">
                        {log.origem === 'teste' ? 'Teste manual' : 'CAPI'}
                        {log.test_event_code && (
                          <span className="ml-1.5 text-[10px] font-mono text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                            {log.test_event_code}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap tabular-nums text-stone-700">
                        {typeof log.valor === 'number'
                          ? `R$ ${Number(log.valor).toFixed(2)}`
                          : '—'}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono text-[11px] text-stone-600 max-w-[200px] truncate" title={log.event_id}>
                          {log.event_id}
                        </div>
                        {log.fbtrace_id && (
                          <div className="font-mono text-[10px] text-stone-400 truncate max-w-[200px]" title={`fbtrace_id: ${log.fbtrace_id}`}>
                            trace: {log.fbtrace_id}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap tabular-nums text-stone-500">
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
