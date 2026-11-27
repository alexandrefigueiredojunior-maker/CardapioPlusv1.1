import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  QrCode,
  DollarSign,
  Truck,
  Clock,
  Save,
  Check,
  AlertCircle,
  Loader2,
  Banknote,
  Plus,
  Trash2,
  MapPin,
  Info,
  Compass,
  RefreshCw,
  Store,
  ShoppingBag,
  UtensilsCrossed,
  Lock,
  Crown,
  Wallet,
  CheckCircle2,
} from 'lucide-react';
import { Restaurante, FaixaEntrega, PlanoAssinatura, normalizePlano } from '../../types';
import { supabase, updateRestauranteDetails, fetchFaixasEntrega, saveFaixasEntrega } from '../../lib/supabase';
import { useRestaurant } from '../../context/RestaurantContext';
import { geocodeAddressDetailed } from '../../utils/distance';

interface PedidosPagamentoTabProps {
  restaurante: Restaurante | null;
  isLoading: boolean;
  onRefresh: () => void;
  currentPlan?: PlanoAssinatura;
  onNavigateToPlanos?: () => void;
}

interface LocalFaixa {
  id?: string;
  distancia_maxima_km: number | string;
  taxa_entrega: number | string;
  tempo_minimo: number | string;
  tempo_maximo: number | string;
}

const DEFAULT_FAIXAS: LocalFaixa[] = [
  { distancia_maxima_km: 1, taxa_entrega: '0,00', tempo_minimo: 20, tempo_maximo: 30 },
  { distancia_maxima_km: 2, taxa_entrega: '3,00', tempo_minimo: 25, tempo_maximo: 35 },
  { distancia_maxima_km: 3, taxa_entrega: '5,00', tempo_minimo: 30, tempo_maximo: 40 },
  { distancia_maxima_km: 4, taxa_entrega: '7,00', tempo_minimo: 35, tempo_maximo: 45 },
  { distancia_maxima_km: 5, taxa_entrega: '9,00', tempo_minimo: 40, tempo_maximo: 50 },
  { distancia_maxima_km: 7, taxa_entrega: '12,00', tempo_minimo: 45, tempo_maximo: 60 },
];

export const PedidosPagamentoTab: React.FC<PedidosPagamentoTabProps> = ({
  restaurante,
  isLoading,
  onRefresh,
  currentPlan,
  onNavigateToPlanos,
}) => {
  const { updateRestaurante } = useRestaurant();

  // Determinar se a conta está no Plano Básico
  const isPlanoBasico =
    currentPlan === 'basico' ||
    (restaurante ? normalizePlano(restaurante.planos || (restaurante as any).Planos) === 'basico' : false);

  // Modalidades de Atendimento
  const [aceitaDelivery, setAceitaDelivery] = useState(true);
  const [aceitaRetirada, setAceitaRetirada] = useState(true);
  const [aceitaMesa, setAceitaMesa] = useState(true);

  // Delivery Mode
  const [usarTaxaDistancia, setUsarTaxaDistancia] = useState(false);
  const [faixas, setFaixas] = useState<LocalFaixa[]>([]);
  const [loadingFaixas, setLoadingFaixas] = useState(false);

  // Delivery & Order Parameters (Modo Fixo)
  const [tempoMin, setTempoMin] = useState(30);
  const [tempoMax, setTempoMax] = useState(50);
  const [taxaEntregaStr, setTaxaEntregaStr] = useState('8,00');
  const [pedidoMinimoStr, setPedidoMinimoStr] = useState('20,00');

  // Payment Methods
  const [aceitaPix, setAceitaPix] = useState(true);
  const [aceitaCartaoCredito, setAceitaCartaoCredito] = useState(true);
  const [aceitaCartaoDebito, setAceitaCartaoDebito] = useState(true);
  const [aceitaDinheiro, setAceitaDinheiro] = useState(true);

  // Pix Key info
  const [chavePix, setChavePix] = useState('');
  const [tipoChavePix, setTipoChavePix] = useState('cnpj');

  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Conexão da conta Mercado Pago (tokens nunca são expostos ao navegador).
  const [mpStatusLoading, setMpStatusLoading] = useState(false);
  const [mpConnectLoading, setMpConnectLoading] = useState(false);
  const [mpConnected, setMpConnected] = useState(false);
  const [mpAccount, setMpAccount] = useState<string | null>(null);
  const [mpMessage, setMpMessage] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  // Carregar dados iniciais do restaurante e faixas de entrega
  useEffect(() => {
    if (restaurante) {
      const aDeliv = restaurante.aceita_delivery !== false;
      const aRetir = restaurante.aceita_retirada !== false;
      const aMesa = restaurante.aceita_mesa !== false;

      const minMinutos = restaurante.tempo_estimado_min_minutos || 30;
      const maxMinutos = restaurante.tempo_estimado_max_minutos || 50;
      const taxaStr =
        restaurante.taxa_entrega_padrao !== undefined
          ? restaurante.taxa_entrega_padrao.toFixed(2).replace('.', ',')
          : '8,00';
      const pedMinStr =
        restaurante.pedido_minimo !== undefined
          ? restaurante.pedido_minimo.toFixed(2).replace('.', ',')
          : '20,00';

      const aPix = restaurante.aceita_pix !== false;
      const aCred = restaurante.aceita_cartao_credito !== false;
      const aDeb = restaurante.aceita_cartao_debito !== false;
      const aDin = restaurante.aceita_dinheiro !== false;

      const cPix = restaurante.chave_pix || '';
      const tPix = restaurante.tipo_chave_pix || 'cnpj';

      // No Plano Básico, Retirar no Local e Atendimento em Mesa ficam desativados
      if (isPlanoBasico) {
        setAceitaDelivery(true);
        setAceitaRetirada(false);
        setAceitaMesa(false);
      } else {
        setAceitaDelivery(aDeliv);
        setAceitaRetirada(aRetir);
        setAceitaMesa(aMesa);
      }

      setUsarTaxaDistancia(Boolean(restaurante.usar_taxa_distancia));
      setTempoMin(minMinutos);
      setTempoMax(maxMinutos);
      setTaxaEntregaStr(taxaStr);
      setPedidoMinimoStr(pedMinStr);

      setAceitaPix(aPix);
      setAceitaCartaoCredito(aCred);
      setAceitaCartaoDebito(aDeb);
      setAceitaDinheiro(aDin);

      setChavePix(cPix);
      setTipoChavePix(tPix);

      // Buscar faixas no banco
      setLoadingFaixas(true);
      fetchFaixasEntrega(restaurante.id)
        .then((fetched) => {
          if (fetched && fetched.length > 0) {
            setFaixas(
              fetched.map((f) => ({
                id: f.id,
                distancia_maxima_km: f.distancia_maxima_km,
                taxa_entrega: Number(f.taxa_entrega).toFixed(2).replace('.', ','),
                tempo_minimo: f.tempo_minimo,
                tempo_maximo: f.tempo_maximo,
              }))
            );
          } else {
            setFaixas(DEFAULT_FAIXAS);
          }
        })
        .catch((err) => {
          console.warn('Erro ao carregar faixas:', err);
          setFaixas(DEFAULT_FAIXAS);
        })
        .finally(() => {
          setLoadingFaixas(false);
        });
    }
  }, [restaurante, isPlanoBasico]);

  // Atualiza o status da conta conectada sem consultar ou expor tokens no cliente.
  useEffect(() => {
    let active = true;

    const loadMercadoPagoStatus = async () => {
      if (!restaurante?.id || !supabase) {
        setMpConnected(false);
        setMpAccount(null);
        setMpStatusLoading(false);
        return;
      }

      setMpStatusLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke('mercadopago-status', {
          body: { restaurante_id: restaurante.id },
        });
        if (!active) return;
        if (error) throw error;

        setMpConnected(Boolean(data?.connected));
        setMpAccount(data?.account ? String(data.account) : null);
        setMpError(null);
      } catch (error: any) {
        if (active) {
          console.error('[Mercado Pago] Erro ao consultar conexão:', error);
          setMpError('Não foi possível consultar a conexão com o Mercado Pago. Tente novamente.');
        }
      } finally {
        if (active) setMpStatusLoading(false);
      }
    };

    loadMercadoPagoStatus();
    return () => {
      active = false;
    };
  }, [restaurante?.id]);

  // Exibe o resultado quando o Mercado Pago retorna do OAuth para o MenuJunior.
  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get('mp_status');
    if (!status) return;

    if (status === 'connected') {
      setMpMessage('Conta Mercado Pago conectada com sucesso.');
      setMpError(null);
    } else if (status === 'cancelled') {
      setMpMessage('A autorização do Mercado Pago foi cancelada.');
    } else {
      setMpError('Não foi possível concluir a conexão. Tente conectar novamente.');
    }

    url.searchParams.delete('mp_status');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }, []);

  const handleConnectMercadoPago = async () => {
    if (!restaurante?.id || !supabase) {
      setMpError('Não foi possível iniciar a conexão. Verifique o acesso ao sistema.');
      return;
    }

    setMpConnectLoading(true);
    setMpError(null);
    setMpMessage(null);

    try {
      const { data, error } = await supabase.functions.invoke('mercadopago-connect', {
        body: { restaurante_id: restaurante.id },
      });
      if (error) throw error;

      const authorizationUrl = data?.authorization_url;
      if (typeof authorizationUrl !== 'string' || !authorizationUrl.startsWith('https://auth.mercadopago.com/')) {
        throw new Error(data?.error || 'URL de autorização inválida.');
      }

      window.location.assign(authorizationUrl);
    } catch (error: any) {
      console.error('[Mercado Pago] Erro ao iniciar OAuth:', error);
      setMpError(error?.message || 'Não foi possível iniciar a conexão com o Mercado Pago.');
      setMpConnectLoading(false);
    }
  };

  // Alternar modalidades com validação de pelo menos uma ativa e restrição por plano
  const handleToggleModality = (modalidade: 'delivery' | 'retirada' | 'mesa') => {
    // Bloqueio rigoroso para contas no Plano Básico
    if (isPlanoBasico) {
      if (modalidade === 'retirada' || modalidade === 'mesa') {
        const featureName = modalidade === 'retirada' ? 'Retirar no local' : 'Atendimento em Mesa';
        setErrorMsg(
          `A função "${featureName}" está bloqueada no Plano Básico. Ela é exclusiva para estabelecimentos no Plano PLUS.`
        );
        return;
      }
      if (modalidade === 'delivery' && aceitaDelivery) {
        setErrorMsg('No Plano Básico, a modalidade Delivery é a única permitida e deve permanecer ativada.');
        return;
      }
    }

    if (modalidade === 'delivery') {
      if (aceitaDelivery && !aceitaRetirada && !aceitaMesa) {
        setErrorMsg('Pelo menos uma modalidade de atendimento deve permanecer ativada.');
        return;
      }
      setErrorMsg(null);
      setAceitaDelivery(!aceitaDelivery);
    } else if (modalidade === 'retirada') {
      if (aceitaRetirada && !aceitaDelivery && !aceitaMesa) {
        setErrorMsg('Pelo menos uma modalidade de atendimento deve permanecer ativada.');
        return;
      }
      setErrorMsg(null);
      setAceitaRetirada(!aceitaRetirada);
    } else if (modalidade === 'mesa') {
      if (aceitaMesa && !aceitaDelivery && !aceitaRetirada) {
        setErrorMsg('Pelo menos uma modalidade de atendimento deve permanecer ativada.');
        return;
      }
      setErrorMsg(null);
      setAceitaMesa(!aceitaMesa);
    }
  };

  // Adicionar nova faixa
  const handleAddFaixa = () => {
    const lastFaixa = faixas.length > 0 ? faixas[faixas.length - 1] : null;
    const nextDist = lastFaixa ? Number(lastFaixa.distancia_maxima_km) + 2 : 1;
    const lastTaxaNum = lastFaixa ? parseFloat(String(lastFaixa.taxa_entrega).replace(',', '.')) || 0 : 0;
    const nextTaxa = (lastTaxaNum + 3).toFixed(2).replace('.', ',');
    const lastTempoMin = lastFaixa ? Number(lastFaixa.tempo_minimo) : 20;
    const lastTempoMax = lastFaixa ? Number(lastFaixa.tempo_maximo) : 30;

    setFaixas((prev) => [
      ...prev,
      {
        distancia_maxima_km: nextDist,
        taxa_entrega: nextTaxa,
        tempo_minimo: lastTempoMin + 5,
        tempo_maximo: lastTempoMax + 10,
      },
    ]);
  };

  // Remover faixa
  const handleRemoveFaixa = (index: number) => {
    if (faixas.length <= 1) {
      setErrorMsg('Você precisa manter ao menos 1 faixa de entrega configurada.');
      return;
    }
    setFaixas((prev) => prev.filter((_, i) => i !== index));
  };

  // Atualizar campo de faixa
  const handleUpdateFaixa = (index: number, field: keyof LocalFaixa, value: any) => {
    setFaixas((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  // Distância máxima atual (última faixa)
  const sortedDistancias = [...faixas]
    .map((f) => parseFloat(String(f.distancia_maxima_km)) || 0)
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  const maxDistanciaKm = sortedDistancias.length > 0 ? sortedDistancias[sortedDistancias.length - 1] : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurante) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    // Validação de modalidades
    if (!aceitaDelivery && !aceitaRetirada && !aceitaMesa) {
      setErrorMsg('Ao menos uma modalidade de atendimento (Delivery, Retirada ou Mesa) deve permanecer ativa.');
      return;
    }

    const taxaEntregaNum = parseFloat(taxaEntregaStr.replace(',', '.')) || 0;
    const pedidoMinimoNum = parseFloat(pedidoMinimoStr.replace(',', '.')) || 0;

    if (pedidoMinimoNum < 0) {
      setErrorMsg('O valor de pedido mínimo não pode ser negativo.');
      return;
    }

    if (!usarTaxaDistancia) {
      if (tempoMin < 0 || tempoMax < 1 || tempoMin > tempoMax) {
        setErrorMsg('O tempo estimado mínimo de entrega não pode ser superior ao tempo máximo.');
        return;
      }
      if (taxaEntregaNum < 0) {
        setErrorMsg('A taxa de entrega padrão não pode ser negativa.');
        return;
      }
    } else {
      // Validações do modo por distância
      if (faixas.length === 0) {
        setErrorMsg('Adicione ao menos uma faixa de distância para habilitar a entrega por raio.');
        return;
      }

      const distanciasSet = new Set<number>();
      for (let i = 0; i < faixas.length; i++) {
        const f = faixas[i];
        const dist = parseFloat(String(f.distancia_maxima_km));
        const taxa = parseFloat(String(f.taxa_entrega).replace(',', '.'));
        const tMin = parseInt(String(f.tempo_minimo), 10);
        const tMax = parseInt(String(f.tempo_maximo), 10);

        if (isNaN(dist) || dist <= 0) {
          setErrorMsg(`A faixa #${i + 1} possui uma distância inválida. A distância deve ser maior que 0 km.`);
          return;
        }
        if (distanciasSet.has(dist)) {
          setErrorMsg(`Distância duplicada (${dist} km). Cada faixa deve ter um limite de distância diferente.`);
          return;
        }
        distanciasSet.add(dist);

        if (isNaN(taxa) || taxa < 0) {
          setErrorMsg(`A faixa de ${dist} km possui taxa inválida. O valor não pode ser negativo.`);
          return;
        }
        if (isNaN(tMin) || isNaN(tMax) || tMin <= 0 || tMax < tMin) {
          setErrorMsg(`A faixa de ${dist} km possui tempos inválidos. O tempo máximo deve ser maior ou igual ao mínimo.`);
          return;
        }
      }
    }

    if (aceitaPix && !chavePix.trim()) {
      setErrorMsg('Por favor, informe a Chave Pix do estabelecimento para pagamentos instantâneos.');
      return;
    }

    setIsSaving(true);
    try {
      // 1. Preparar e salvar faixas em faixas_entrega com tempo_minimo e tempo_maximo
      let faixasPayload: Array<{
        distancia_maxima_km: number;
        taxa_entrega: number;
        tempo_minimo: number;
        tempo_maximo: number;
      }> = [];

      if (faixas.length > 0) {
        faixasPayload = faixas
          .map((f) => ({
            distancia_maxima_km: parseFloat(String(f.distancia_maxima_km)),
            taxa_entrega: parseFloat(String(f.taxa_entrega).replace(',', '.')) || 0,
            tempo_minimo: parseInt(String(f.tempo_minimo), 10) || 20,
            tempo_maximo: parseInt(String(f.tempo_maximo), 10) || 40,
          }))
          .sort((a, b) => a.distancia_maxima_km - b.distancia_maxima_km);

        await saveFaixasEntrega(restaurante.id, faixasPayload);
      }

      // 2. Atualizar dados do restaurante e modalidades de atendimento
      // No Plano Básico, protege para que retirada e atendimento em mesa não sejam ativados
      const payload: Partial<Restaurante> = {
        aceita_delivery: isPlanoBasico ? true : aceitaDelivery,
        aceita_retirada: isPlanoBasico ? false : aceitaRetirada,
        aceita_mesa: isPlanoBasico ? false : aceitaMesa,
        usar_taxa_distancia: usarTaxaDistancia,
        taxa_entrega_padrao: taxaEntregaNum,
        pedido_minimo: pedidoMinimoNum,
        aceita_pix: aceitaPix,
        aceita_cartao_credito: aceitaCartaoCredito,
        aceita_cartao_debito: aceitaCartaoDebito,
        aceita_dinheiro: aceitaDinheiro,
        chave_pix: chavePix.trim() || undefined,
        tipo_chave_pix: tipoChavePix,
      };

      const updated = await updateRestauranteDetails(restaurante.id, payload);

      if (updated) {
        updateRestaurante(updated);
      }

      setSuccessMsg('Configurações de pedidos, modalidades e pagamentos salvas com sucesso!');
      onRefresh();
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Erro ao atualizar pedidos e pagamento:', err);
      setErrorMsg(err.message || 'Erro ao salvar configurações.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
        <span className="text-xs font-medium text-stone-500">Carregando parâmetros...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Notifications */}
      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* SEÇÃO: MODALIDADES DE ATENDIMENTO */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">
                Modalidades de atendimento
              </h3>
              <p className="text-xs text-stone-500">
                Selecione as opções de recebimento e consumo disponíveis para seus clientes.
              </p>
            </div>
          </div>
        </div>

        {/* Alerta informativo quando a conta estiver no Plano Básico */}
        {isPlanoBasico && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-200/80 text-amber-800 flex items-center justify-center flex-shrink-0 mt-0.5 sm:mt-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-xs text-amber-950">Plano Básico Ativo</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-200/60 text-amber-900 uppercase">
                    Delivery Exclusivo
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-amber-800/90 mt-0.5 leading-relaxed">
                  As modalidades <strong>Retirar no local</strong> e <strong>Atendimento em Mesa</strong> são exclusivas do <strong>Plano PLUS</strong> e não podem ser ativadas no plano básico.
                </p>
              </div>
            </div>

            {onNavigateToPlanos ? (
              <button
                type="button"
                onClick={onNavigateToPlanos}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 rounded-xl shadow-xs transition-all cursor-pointer flex-shrink-0 self-start sm:self-auto"
              >
                <Crown className="w-3.5 h-3.5 text-amber-200" />
                <span>Mudar para Plano PLUS</span>
              </button>
            ) : (
              <a
                href="https://wa.me/5534998162286?text=Ol%C3%A1,%20gostaria%20de%20estar%20mudando%20o%20plano%20do%20meu%20Cardapio%20Plus"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 rounded-xl shadow-xs transition-all cursor-pointer flex-shrink-0 self-start sm:self-auto"
              >
                <Crown className="w-3.5 h-3.5 text-amber-200" />
                <span>Mudar para Plano PLUS</span>
              </a>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* 1. Delivery */}
          <div
            onClick={() => handleToggleModality('delivery')}
            className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between select-none ${
              aceitaDelivery
                ? 'border-orange-300 bg-orange-50/40 shadow-xs ring-1 ring-orange-500/20'
                : 'border-stone-200 bg-stone-50 opacity-60'
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      aceitaDelivery ? 'bg-orange-600 text-white' : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-bold text-stone-900">Delivery</span>
                </div>
                <input
                  type="checkbox"
                  checked={aceitaDelivery}
                  disabled={isPlanoBasico}
                  onChange={() => {}}
                  className={`w-4 h-4 text-orange-600 rounded ${isPlanoBasico ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                />
              </div>
              <p className="text-xs text-stone-600 mt-2.5 leading-relaxed">
                Entrega no endereço do cliente via entregadores ou motoboys.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-200/60 flex items-center justify-between text-[11px]">
              <span className="text-stone-400 font-medium">Status</span>
              <span
                className={`font-bold px-2 py-0.5 rounded-full ${
                  aceitaDelivery ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                }`}
              >
                {aceitaDelivery ? 'Ativo' : 'Desativado'}
              </span>
            </div>
          </div>

          {/* 2. Retirada no local */}
          <div
            onClick={() => handleToggleModality('retirada')}
            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between select-none relative ${
              isPlanoBasico
                ? 'border-dashed border-stone-300 bg-stone-100/60 opacity-80 cursor-not-allowed hover:border-amber-400'
                : aceitaRetirada
                ? 'border-orange-300 bg-orange-50/40 shadow-xs ring-1 ring-orange-500/20 cursor-pointer'
                : 'border-stone-200 bg-stone-50 opacity-60 cursor-pointer'
            }`}
          >
            {isPlanoBasico && (
              <div className="absolute top-3 right-3 flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100/90 border border-amber-300/80 text-amber-900 text-[10px] font-extrabold shadow-2xs">
                <Crown className="w-2.5 h-2.5 text-amber-700" />
                <span>Plano PLUS</span>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      isPlanoBasico
                        ? 'bg-stone-200 text-stone-500'
                        : aceitaRetirada
                        ? 'bg-orange-600 text-white'
                        : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-bold text-stone-900">Retirada no local</span>
                </div>
                {!isPlanoBasico && (
                  <input
                    type="checkbox"
                    checked={aceitaRetirada}
                    onChange={() => {}}
                    className="w-4 h-4 text-orange-600 rounded cursor-pointer"
                  />
                )}
              </div>
              <p className="text-xs text-stone-600 mt-2.5 leading-relaxed">
                {isPlanoBasico
                  ? 'Bloqueado no Plano Básico. Permite que o cliente retire os pedidos diretamente no balcão da loja.'
                  : 'Cliente faz o pedido pelo cardápio e retira pessoalmente no balcão da loja.'}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-200/60 flex items-center justify-between text-[11px]">
              <span className="text-stone-400 font-medium">Status</span>
              <span
                className={`font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                  isPlanoBasico
                    ? 'bg-amber-100/80 text-amber-900 border border-amber-200/60'
                    : aceitaRetirada
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-stone-200 text-stone-600'
                }`}
              >
                {isPlanoBasico ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-700" />
                    <span>Bloqueado</span>
                  </>
                ) : aceitaRetirada ? (
                  'Ativo'
                ) : (
                  'Desativado'
                )}
              </span>
            </div>
          </div>

          {/* 3. Atendimento em mesa */}
          <div
            onClick={() => handleToggleModality('mesa')}
            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between select-none relative ${
              isPlanoBasico
                ? 'border-dashed border-stone-300 bg-stone-100/60 opacity-80 cursor-not-allowed hover:border-amber-400'
                : aceitaMesa
                ? 'border-orange-300 bg-orange-50/40 shadow-xs ring-1 ring-orange-500/20 cursor-pointer'
                : 'border-stone-200 bg-stone-50 opacity-60 cursor-pointer'
            }`}
          >
            {isPlanoBasico && (
              <div className="absolute top-3 right-3 flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100/90 border border-amber-300/80 text-amber-900 text-[10px] font-extrabold shadow-2xs">
                <Crown className="w-2.5 h-2.5 text-amber-700" />
                <span>Plano PLUS</span>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      isPlanoBasico
                        ? 'bg-stone-200 text-stone-500'
                        : aceitaMesa
                        ? 'bg-orange-600 text-white'
                        : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    <UtensilsCrossed className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-bold text-stone-900">Atendimento em mesa</span>
                </div>
                {!isPlanoBasico && (
                  <input
                    type="checkbox"
                    checked={aceitaMesa}
                    onChange={() => {}}
                    className="w-4 h-4 text-orange-600 rounded cursor-pointer"
                  />
                )}
              </div>
              <p className="text-xs text-stone-600 mt-2.5 leading-relaxed">
                {isPlanoBasico
                  ? 'Bloqueado no Plano Básico. Permite pedidos feitos diretamente para consumo no local nas mesas do salão.'
                  : 'Pedidos realizados diretamente para consumo no local nas mesas do salão.'}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-200/60 flex items-center justify-between text-[11px]">
              <span className="text-stone-400 font-medium">Status</span>
              <span
                className={`font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                  isPlanoBasico
                    ? 'bg-amber-100/80 text-amber-900 border border-amber-200/60'
                    : aceitaMesa
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-stone-200 text-stone-600'
                }`}
              >
                {isPlanoBasico ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-700" />
                    <span>Bloqueado</span>
                  </>
                ) : aceitaMesa ? (
                  'Ativo'
                ) : (
                  'Desativado'
                )}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SEÇÃO PRINCIPAL: ÁREA DE ENTREGA */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">
                🚚 Área de Entrega
              </h3>
              <p className="text-xs text-stone-500">
                Configure taxas e tempos de entrega de acordo com a distância do cliente.
              </p>
            </div>
          </div>

          {/* Toggle de Ativação do Modo de Distância */}
          <label className="inline-flex items-center gap-3 cursor-pointer select-none bg-stone-50 hover:bg-stone-100/80 p-2 sm:px-3 rounded-xl border border-stone-200 transition-colors">
            <input
              type="checkbox"
              checked={usarTaxaDistancia}
              onChange={(e) => setUsarTaxaDistancia(e.target.checked)}
              className="w-4 h-4 text-orange-600 rounded border-stone-300 focus:ring-orange-500 cursor-pointer"
            />
            <span className="text-xs font-bold text-stone-800">
              Calcular taxa e tempo pela distância
            </span>
          </label>
        </div>

        {/* CONTEÚDO QUANDO O MODO POR DISTÂNCIA ESTÁ ATIVADO */}
        {usarTaxaDistancia ? (
          <div className="space-y-4">
            {/* Banner de Ponto de Origem da Loja */}
            <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              restaurante?.latitude && restaurante?.longitude
                ? 'bg-emerald-50/80 border-emerald-200/80'
                : 'bg-amber-50/80 border-amber-200/80'
            }`}>
              <div className="flex items-start gap-2.5">
                <Compass className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                  restaurante?.latitude && restaurante?.longitude ? 'text-emerald-600' : 'text-amber-600'
                }`} />
                <div>
                  <div className={`text-xs font-bold ${
                    restaurante?.latitude && restaurante?.longitude ? 'text-emerald-900' : 'text-amber-900'
                  }`}>
                    {restaurante?.latitude && restaurante?.longitude
                      ? `Ponto Inicial de Origem da Loja: Lat ${Number(restaurante.latitude).toFixed(5)}, Lng ${Number(restaurante.longitude).toFixed(5)}`
                      : 'Atenção: Coordenadas de origem da loja pendentes'}
                  </div>
                  <p className={`text-[11px] mt-0.5 ${
                    restaurante?.latitude && restaurante?.longitude ? 'text-emerald-700' : 'text-amber-700'
                  }`}>
                    {restaurante?.latitude && restaurante?.longitude
                      ? 'Todas as distâncias serão calculadas rigorosamente a partir da localização do seu restaurante até o endereço do cliente.'
                      : 'O cálculo de distância requer o endereço cadastrado da loja com coordenadas. Clique em "Obter Coordenadas da Loja" ou salve o endereço na aba Informações da Loja.'}
                  </p>
                </div>
              </div>

              {(!restaurante?.latitude || !restaurante?.longitude) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!restaurante) return;
                    const restRua = restaurante.endereco || '';
                    if (!restRua && !restaurante.cep && !restaurante.cidade) {
                      setErrorMsg('Cadastre o endereço do restaurante na aba "Informações da Loja" para obter as coordenadas.');
                      return;
                    }
                    setIsSaving(true);
                    try {
                      const result = await geocodeAddressDetailed({
                        rua: restRua,
                        endereco: restRua,
                        numero: restaurante.numero,
                        bairro: restaurante.bairro,
                        cidade: restaurante.cidade,
                        estado: restaurante.estado,
                        cep: restaurante.cep,
                      });
                      if (result && result.isPrecise && result.lat !== 0 && result.lng !== 0) {
                        const updated = await updateRestauranteDetails(restaurante.id, {
                          latitude: result.lat,
                          longitude: result.lng,
                        });
                        if (updated) {
                          updateRestaurante(updated);
                        }
                        setSuccessMsg(`Coordenadas de origem salvas com sucesso: ${result.lat.toFixed(5)}, ${result.lng.toFixed(5)}`);
                        onRefresh();
                        setTimeout(() => setSuccessMsg(null), 4000);
                      } else {
                        setErrorMsg(result?.errorMessage || 'Não foi possível localizar as coordenadas exatas da rua cadastrada. Acesse "Informações da Loja" para revisar o endereço.');
                      }
                    } catch (err: any) {
                      setErrorMsg(err.message || 'Erro ao buscar coordenadas do restaurante.');
                    } finally {
                      setIsSaving(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer flex-shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Obter Coordenadas da Loja</span>
                </button>
              )}
            </div>

            {/* Banner de Área Máxima e Instrução */}
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-stone-900">
                    Distância máxima de entrega: {maxDistanciaKm > 0 ? `${maxDistanciaKm} km` : '0 km'}
                  </div>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    O sistema identifica a faixa correspondente em metros e aplica a taxa e tempo calculados. Endereços acima de {maxDistanciaKm} km serão bloqueados para entrega.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddFaixa}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer flex-shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar faixa</span>
              </button>
            </div>

            {/* Tabela de Faixas */}
            <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Até (km)</th>
                    <th className="py-3 px-4">Taxa de entrega</th>
                    <th className="py-3 px-4">Tempo mínimo</th>
                    <th className="py-3 px-4">Tempo máximo</th>
                    <th className="py-3 px-4 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {loadingFaixas ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-stone-400">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-orange-600" />
                        <span>Carregando faixas de entrega...</span>
                      </td>
                    </tr>
                  ) : faixas.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-stone-400">
                        Nenhuma faixa configurada. Clique em "+ Adicionar faixa" para começar.
                      </td>
                    </tr>
                  ) : (
                    faixas.map((faixa, index) => {
                      const taxaNum = parseFloat(String(faixa.taxa_entrega).replace(',', '.')) || 0;
                      return (
                        <tr key={index} className="hover:bg-stone-50/60 transition-colors">
                          {/* Distância Máxima */}
                          <td className="py-3 px-4 font-semibold text-stone-900">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0.1"
                                value={faixa.distancia_maxima_km}
                                onChange={(e) =>
                                  handleUpdateFaixa(index, 'distancia_maxima_km', e.target.value)
                                }
                                className="w-20 px-2.5 py-1.5 text-xs font-bold rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                              />
                              <span className="text-stone-500 font-normal">km</span>
                            </div>
                            {/* Intervalo em metros correspondente à faixa */}
                            <span className="block text-[10px] text-stone-400 font-normal mt-0.5 whitespace-nowrap">
                              {(() => {
                                const currentKm = parseFloat(String(faixa.distancia_maxima_km)) || 0;
                                const currentM = Math.round(currentKm * 1000);
                                const prevKm = index > 0 ? (parseFloat(String(faixas[index - 1].distancia_maxima_km)) || 0) : 0;
                                const startM = index > 0 ? Math.round(prevKm * 1000) + 1 : 0;
                                if (currentKm <= 0) return '';
                                return `${startM.toLocaleString('pt-BR')} a ${currentM.toLocaleString('pt-BR')} m`;
                              })()}
                            </span>
                          </td>

                          {/* Taxa de Entrega */}
                          <td className="py-3 px-4 font-semibold text-stone-900">
                            <div className="flex items-center gap-1.5">
                              <span className="text-stone-400 font-normal">R$</span>
                              <input
                                type="text"
                                value={faixa.taxa_entrega}
                                onChange={(e) =>
                                  handleUpdateFaixa(index, 'taxa_entrega', e.target.value)
                                }
                                placeholder="0,00"
                                className="w-24 px-2.5 py-1.5 text-xs font-bold rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                              />
                              {taxaNum === 0 && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                  Grátis
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Tempo Mínimo */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={faixa.tempo_minimo}
                                onChange={(e) =>
                                  handleUpdateFaixa(index, 'tempo_minimo', e.target.value)
                                }
                                className="w-18 px-2.5 py-1.5 text-xs font-bold rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                              />
                              <span className="text-stone-500 font-normal">min</span>
                            </div>
                          </td>

                          {/* Tempo Máximo */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={faixa.tempo_maximo}
                                onChange={(e) =>
                                  handleUpdateFaixa(index, 'tempo_maximo', e.target.value)
                                }
                                className="w-18 px-2.5 py-1.5 text-xs font-bold rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                              />
                              <span className="text-stone-500 font-normal">min</span>
                            </div>
                          </td>

                          {/* Ações */}
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveFaixa(index)}
                              title="Remover faixa"
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-stone-500 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-stone-400" />
                As faixas são ordenadas automaticamente pela distância ao salvar.
              </span>
              <button
                type="button"
                onClick={handleAddFaixa}
                className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar mais uma faixa</span>
              </button>
            </div>
          </div>
        ) : (
          /* CONTEÚDO QUANDO O MODO POR DISTÂNCIA ESTÁ DESATIVADO (MODO FIXO) */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* Tempo Estimado Fixo */}
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-orange-600" />
                <span className="text-xs font-bold text-stone-800">Tempo Estimado de Entrega</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 uppercase mb-1">
                    Mínimo (Minutos)
                  </label>
                  <input
                    type="number"
                    value={tempoMin}
                    onChange={(e) => setTempoMin(Math.max(5, parseInt(e.target.value) || 5))}
                    min={5}
                    step={5}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 uppercase mb-1">
                    Máximo (Minutos)
                  </label>
                  <input
                    type="number"
                    value={tempoMax}
                    onChange={(e) => setTempoMax(Math.max(10, parseInt(e.target.value) || 10))}
                    min={10}
                    step={5}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-stone-400">
                Exibido no cabeçalho do cardápio para os clientes (ex: {tempoMin}-{tempoMax} min).
              </p>
            </div>

            {/* Taxa de Entrega Fixa */}
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-orange-600" />
                <span className="text-xs font-bold text-stone-800">Taxa de Entrega Padrão</span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-600 uppercase mb-1">
                  Valor Fixo de Entrega
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs text-stone-400 font-semibold">R$</span>
                  <input
                    type="text"
                    value={taxaEntregaStr}
                    onChange={(e) => setTaxaEntregaStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full pl-8 pr-2.5 py-2 text-xs font-bold rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-stone-400">
                Valor cobrado para entregas em qualquer endereço (sem cálculo por distância).
              </p>
            </div>
          </div>
        )}

        {/* VALOR DE PEDIDO MÍNIMO (INDEPENDENTE DO MODO DE ENTREGA) */}
        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2 mt-2">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-orange-600" />
            <span className="text-xs font-bold text-stone-800">Valor de Pedido Mínimo</span>
          </div>

          <div className="max-w-xs">
            <div className="relative">
              <span className="absolute left-2.5 top-2 text-xs text-stone-400 font-semibold">R$</span>
              <input
                type="text"
                value={pedidoMinimoStr}
                onChange={(e) => setPedidoMinimoStr(e.target.value)}
                placeholder="0,00"
                className="w-full pl-8 pr-2.5 py-2 text-xs font-bold rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>
          <p className="text-[11px] text-stone-500">
            Valor mínimo que o carrinho do cliente precisa atingir para finalizar a compra (deixe 0,00 para sem mínimo).
          </p>
        </div>
      </div>

      {/* Formas de Pagamento */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-stone-100">
          <CreditCard className="w-4 h-4 text-orange-600" />
          <h3 className="text-sm font-bold text-stone-900">Formas de Pagamento Habilitadas</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {/* Pix */}
          <div
            onClick={() => setAceitaPix(!aceitaPix)}
            className={`p-4 rounded-2xl border cursor-pointer transition-all ${
              aceitaPix
                ? 'border-emerald-200 bg-emerald-50/50 shadow-xs'
                : 'border-stone-200 bg-stone-50 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold text-stone-900">Pix</span>
              </div>
              <input
                type="checkbox"
                checked={aceitaPix}
                onChange={() => {}}
                className="w-4 h-4 text-emerald-600 rounded"
              />
            </div>
            <p className="text-[11px] text-stone-500 mt-2">Pagamento rápido via QR Code ou Copia e Cola</p>
          </div>

          {/* Cartão de Crédito */}
          <div
            onClick={() => setAceitaCartaoCredito(!aceitaCartaoCredito)}
            className={`p-4 rounded-2xl border cursor-pointer transition-all ${
              aceitaCartaoCredito
                ? 'border-blue-200 bg-blue-50/50 shadow-xs'
                : 'border-stone-200 bg-stone-50 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-bold text-stone-900">Crédito</span>
              </div>
              <input
                type="checkbox"
                checked={aceitaCartaoCredito}
                onChange={() => {}}
                className="w-4 h-4 text-blue-600 rounded"
              />
            </div>
            <p className="text-[11px] text-stone-500 mt-2">Maquininha na entrega ou retirada</p>
          </div>

          {/* Cartão de Débito */}
          <div
            onClick={() => setAceitaCartaoDebito(!aceitaCartaoDebito)}
            className={`p-4 rounded-2xl border cursor-pointer transition-all ${
              aceitaCartaoDebito
                ? 'border-indigo-200 bg-indigo-50/50 shadow-xs'
                : 'border-stone-200 bg-stone-50 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-stone-900">Débito</span>
              </div>
              <input
                type="checkbox"
                checked={aceitaCartaoDebito}
                onChange={() => {}}
                className="w-4 h-4 text-indigo-600 rounded"
              />
            </div>
            <p className="text-[11px] text-stone-500 mt-2">Maquininha de débito bancário</p>
          </div>

          {/* Dinheiro */}
          <div
            onClick={() => setAceitaDinheiro(!aceitaDinheiro)}
            className={`p-4 rounded-2xl border cursor-pointer transition-all ${
              aceitaDinheiro
                ? 'border-amber-200 bg-amber-50/50 shadow-xs'
                : 'border-stone-200 bg-stone-50 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Banknote className="w-4 h-4 text-amber-600" />
                <span className="text-xs font-bold text-stone-900">Dinheiro</span>
              </div>
              <input
                type="checkbox"
                checked={aceitaDinheiro}
                onChange={() => {}}
                className="w-4 h-4 text-amber-600 rounded"
              />
            </div>
            <p className="text-[11px] text-stone-500 mt-2">Opção de solicitar troco no checkout</p>
          </div>
        </div>

        {/* Configuração da Chave Pix */}
        {aceitaPix && (
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-stone-800">Configuração da Chave Pix</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 uppercase mb-1">
                  Tipo de Chave
                </label>
                <select
                  value={tipoChavePix}
                  onChange={(e) => setTipoChavePix(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                >
                  <option value="cnpj">CNPJ / CPF</option>
                  <option value="telefone">Telefone</option>
                  <option value="email">E-mail</option>
                  <option value="aleatoria">Chave Aleatória (EVP)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-stone-600 uppercase mb-1">
                  Chave Pix do Estabelecimento *
                </label>
                <input
                  type="text"
                  value={chavePix}
                  onChange={(e) => setChavePix(e.target.value)}
                  placeholder="Informe a sua chave Pix exata"
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required={aceitaPix}
                />
              </div>
            </div>
            <p className="text-[11px] text-stone-400">
              Esta chave será exibida ao cliente ao escolher o Pix como método de pagamento no cardápio online.
            </p>
          </div>
        )}
      </div>

      {/* Conexão de pagamentos online via OAuth do Mercado Pago */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-stone-900">Pagamentos online</h3>
              <p className="text-xs text-stone-500">Conecte sua conta do Mercado Pago para configurar o recebimento online.</p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1.5 self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-bold ${
            mpStatusLoading
              ? 'bg-stone-100 text-stone-600'
              : mpConnected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
          }`}>
            {mpStatusLoading ? (
              <><Loader2 className="w-3 h-3 animate-spin" /> Verificando</>
            ) : mpConnected ? (
              <><CheckCircle2 className="w-3.5 h-3.5" /> Conta conectada</>
            ) : (
              'Não conectado'
            )}
          </span>
        </div>

        {mpConnected ? (
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs font-bold text-emerald-900">Sua conta Mercado Pago está vinculada.</p>
                <p className="text-[11px] text-emerald-800 mt-1">
                  {mpAccount ? `Conta vinculada: ${mpAccount}. ` : ''}A conexão está pronta para a próxima etapa de ativação do checkout online.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-stone-600 leading-relaxed">
            Autorize o acesso diretamente pelo Mercado Pago. O dinheiro das vendas será recebido na conta do próprio estabelecimento.
          </p>
        )}

        {mpMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-xs text-emerald-800 font-medium">
            {mpMessage}
          </div>
        )}
        {mpError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-xs text-red-700">
            {mpError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            onClick={handleConnectMercadoPago}
            disabled={mpConnectLoading || mpStatusLoading || !restaurante}
            className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {mpConnectLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
            <span>{mpConnected ? 'Reconectar Mercado Pago' : 'Conectar minha conta Mercado Pago'}</span>
          </button>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            O MenuJunior cobra 0% de comissão por pedido. O Mercado Pago pode aplicar suas próprias tarifas de processamento.
          </p>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="w-full sm:w-auto px-6 py-3 sm:py-2.5 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-sm shadow-orange-600/30 inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{isSaving ? 'Salvando Parâmetros...' : 'Salvar Pedidos e Pagamentos'}</span>
        </button>
      </div>
    </form>
  );
};
