import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  ExternalLink,
  PlugZap,
  Power,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

type DeliveryPlusStatus = {
  connected: boolean;
  connectedAt: string | null;
  lastEventAt: string | null;
  requiresReauthorization?: boolean;
};

interface IntegracoesViewProps {
  restauranteId?: string | null;
  restauranteNome?: string | null;
}

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const IntegracoesView: React.FC<IntegracoesViewProps> = ({
  restauranteId,
  restauranteNome,
}) => {
  const [status, setStatus] = useState<DeliveryPlusStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [saiposTesting, setSaiposTesting] = useState(false);
  const [saiposResult, setSaiposResult] = useState<{ success: boolean; message: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!restauranteId) {
      setError('Não foi possível identificar o restaurante desta sessão.');
      setStatus(null);
      setLoading(false);
      return;
    }

    if (!supabase) {
      setError('A conexão com o banco de dados não está configurada.');
      setStatus(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Sua sessão expirou. Entre novamente no MenuJunior.');

      const response = await fetch('/api/integracoes/deliveryplus/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ restauranteId }),
        cache: 'no-store',
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.error || 'Não foi possível consultar a conexão com o DeliveryPlus.');
      }

      setStatus({
        connected: payload.connected === true,
        connectedAt: payload.connectedAt || null,
        lastEventAt: payload.lastEventAt || null,
        requiresReauthorization: payload.requiresReauthorization === true,
      });
    } catch (err: any) {
      console.error('[Integrações] Falha ao consultar DeliveryPlus:', err);
      setError(err?.message || 'Falha ao consultar o status da integração.');
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [restauranteId]);

  const disconnect = useCallback(async () => {
    if (!restauranteId || !supabase) {
      setError('Não foi possível identificar o restaurante desta sessão.');
      return;
    }

    const confirmed = window.confirm(
      'Desconectar o DeliveryPlus? Os novos pedidos deixarão de ser enviados para o painel de entregas.'
    );
    if (!confirmed) return;

    setDisconnecting(true);
    setError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Sua sessão expirou. Entre novamente no MenuJunior.');

      const response = await fetch('/api/integracoes/deliveryplus/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ restauranteId }),
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success !== true || payload?.disconnected !== true) {
        throw new Error(payload?.error || 'Não foi possível desconectar a integração.');
      }

      await loadStatus();
    } catch (err: any) {
      console.error('[Integrações] Falha ao desconectar DeliveryPlus:', err);
      setError(err?.message || 'Falha ao desconectar a integração.');
    } finally {
      setDisconnecting(false);
    }
  }, [restauranteId, loadStatus]);


  const testSaiposConnection = useCallback(async () => {
    if (!restauranteId || !supabase) {
      setSaiposResult({ success: false, message: 'Não foi possível identificar o restaurante desta sessão.' });
      return;
    }
    setSaiposTesting(true);
    setSaiposResult(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Sua sessão expirou. Entre novamente no MenuJunior.');
      const response = await fetch('/api/integracoes/saipos/sandbox/auth-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ restauranteId }),
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success !== true) throw new Error(payload?.error || 'Falha ao autenticar na Saipos Sandbox.');
      setSaiposResult({ success: true, message: payload.message || 'Autenticação com a Saipos Sandbox realizada com sucesso.' });
    } catch (err: any) {
      console.error('[Integrações] Falha no teste Saipos Sandbox:', err);
      setSaiposResult({ success: false, message: err?.message || 'Não foi possível testar a conexão.' });
    } finally {
      setSaiposTesting(false);
    }
  }, [restauranteId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const connected = status?.connected === true;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-stone-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-3">
              <div className="rounded-xl bg-orange-100 p-2.5 text-orange-700">
                <PlugZap className="h-6 w-6" />
              </div>
              <h1 className="text-2xl font-black tracking-tight text-stone-900">Integrações</h1>
            </div>
            <p className="text-sm text-stone-500">
              Gerencie as conexões do {restauranteNome || 'seu restaurante'} com plataformas externas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 shadow-sm transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar status
          </button>
        </header>

        <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
          <div className="flex flex-col gap-5 border-b border-stone-100 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="flex items-center gap-4">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_60grg660grg660gr_a1d5b055.jpg"
                alt="DeliveryPlus"
                className="h-14 w-14 shrink-0 rounded-2xl object-cover"
              />
              <div>
                <h2 className="text-lg font-black text-stone-900">DeliveryPlus</h2>
                <p className="mt-1 text-sm text-stone-500">Envio automático dos pedidos para o painel de entregas.</p>
              </div>
            </div>

            {loading ? (
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-500 sm:self-center">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Consultando conexão
              </span>
            ) : error ? (
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 sm:self-center">
                <CircleAlert className="h-3.5 w-3.5" /> Não foi possível verificar
              </span>
            ) : connected ? (
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 sm:self-center">
                <CheckCircle2 className="h-3.5 w-3.5" /> Conectado
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-600 sm:self-center">
                <CircleAlert className="h-3.5 w-3.5" /> Não conectado
              </span>
            )}
          </div>

          <div className="space-y-5 p-6 sm:p-8">
            {error ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-800">
                {error}
              </div>
            ) : loading ? (
              <div className="flex items-center gap-3 rounded-2xl bg-stone-50 p-5 text-sm text-stone-500">
                <RefreshCw className="h-4 w-4 animate-spin" />
                Consultando o status atual da conexão...
              </div>
            ) : connected ? (
              <>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <div>
                      <p className="font-bold text-emerald-900">Seu restaurante está conectado ao DeliveryPlus.</p>
                      <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                        Os pedidos de entrega podem ser encaminhados ao painel de entregas. As atualizações de preparo, pedido pronto e cancelamento também são enviadas.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-stone-200 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Conectado em</p>
                    <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-stone-700">
                      <Clock3 className="h-4 w-4 text-stone-400" />
                      {formatDate(status?.connectedAt) || 'Data não disponível'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Último evento enviado</p>
                    <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-stone-700">
                      <Clock3 className="h-4 w-4 text-stone-400" />
                      {formatDate(status?.lastEventAt) || 'Nenhum evento enviado ainda'}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-5">
                <p className="font-bold text-stone-800">
                  {status?.requiresReauthorization
                    ? 'É necessário autorizar novamente.'
                    : 'Seu restaurante ainda não está conectado.'}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-stone-500">
                  {status?.requiresReauthorization
                    ? 'A conexão antiga não possui o vínculo entre os IDs dos dois restaurantes. Abra o painel do DeliveryPlus, entre em Integrações e conecte novamente o MenuJunior para renovar esse vínculo.'
                    : 'Para conectar, abra o painel do DeliveryPlus, entre em Integrações e autorize este restaurante na opção MenuJunior.'}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-stone-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-stone-400">
                A autorização é feita pelo administrador do restaurante no DeliveryPlus. As credenciais permanecem protegidas no servidor.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                {connected && (
                  <button
                    type="button"
                    onClick={() => void disconnect()}
                    disabled={disconnecting || loading}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Power className={`h-4 w-4 ${disconnecting ? 'animate-pulse' : ''}`} />
                    {disconnecting ? 'Desconectando...' : 'Desconectar'}
                  </button>
                )}
                <a
                href="https://delivery-plus-iota.vercel.app/app-restaurante"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700"
              >
                Abrir DeliveryPlus <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </section>


        <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
          <div className="flex flex-col gap-5 border-b border-stone-100 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700"><PlugZap className="h-7 w-7" /></div>
              <div>
                <h2 className="text-lg font-black text-stone-900">Saipos (Sandbox)</h2>
                <p className="mt-1 text-sm text-stone-500">Teste a autenticação com o ambiente de homologação.</p>
              </div>
            </div>
            <button type="button" onClick={() => void testSaiposConnection()} disabled={saiposTesting || !restauranteId}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60">
              <RefreshCw className={`h-4 w-4 ${saiposTesting ? 'animate-spin' : ''}`} />
              {saiposTesting ? 'Testando conexão...' : 'Testar conexão Saipos'}
            </button>
          </div>
          <div className="p-6 sm:p-8">
            <p className="text-sm leading-relaxed text-stone-500">Este teste verifica as credenciais configuradas no servidor e não envia pedidos nem expõe o token.</p>
            {saiposResult && <div className={`mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm ${saiposResult.success ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
              {saiposResult.success ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" />}
              <span>{saiposResult.message}</span>
            </div>}
          </div>
        </section>

        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <h3 className="font-black text-stone-900">O que é sincronizado?</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              ['Pedido em preparo', 'O DeliveryPlus recebe quando a cozinha inicia o preparo.'],
              ['Pedido pronto', 'O painel é atualizado quando o pedido fica pronto para retirada.'],
              ['Pedido cancelado', 'O cancelamento é comunicado para evitar despacho indevido.'],
            ].map(([title, description]) => (
              <div key={title} className="rounded-2xl bg-stone-50 p-4">
                <p className="text-sm font-bold text-stone-800">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">{description}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default IntegracoesView;
