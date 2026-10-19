import React, { useState, useEffect, useCallback } from 'react';
import { Store, Clock, CreditCard, RefreshCw, AlertCircle, ExternalLink, Globe, Copy, Check, Printer } from 'lucide-react';
import { RestaurantUser, Restaurante, PlanoAssinatura } from '../../types';
import { fetchRestauranteDetails } from '../../lib/supabase';
import { useRestaurant } from '../../context/RestaurantContext';
import { InformacoesLojaTab } from './InformacoesLojaTab';
import { FuncionamentoTab } from './FuncionamentoTab';
import { PedidosPagamentoTab } from './PedidosPagamentoTab';
import { ImpressoraTab } from './ImpressoraTab';

interface ConfiguracoesViewProps {
  user: RestaurantUser;
  onRestaurantUpdated?: (updated: Restaurante) => void;
  onOpenPublicMenu?: () => void;
  currentPlan?: PlanoAssinatura;
  onNavigateToPlanos?: () => void;
  initialSubTab?: ConfigSubTab;
}

export type ConfigSubTab = 'loja' | 'funcionamento' | 'pagamento' | 'impressora';

export const ConfiguracoesView: React.FC<ConfiguracoesViewProps> = ({
  user,
  onOpenPublicMenu,
  currentPlan,
  onNavigateToPlanos,
  initialSubTab,
}) => {
  const { restaurante, updateRestaurante } = useRestaurant();
  const [activeSubTab, setActiveSubTab] = useState<ConfigSubTab>(initialSubTab || 'loja');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const loadData = useCallback(async () => {
    if (!user.restauranteId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchRestauranteDetails(user.restauranteId);
      if (data) {
        updateRestaurante(data);
      }
    } catch (err: any) {
      console.error('Erro ao carregar dados do restaurante:', err);
      setErrorMsg('Não foi possível carregar as configurações do restaurante.');
    } finally {
      setIsLoading(false);
    }
  }, [user.restauranteId, updateRestaurante]);

  useEffect(() => {
    if (user.restauranteId) {
      loadData();
    }
  }, [user.restauranteId, loadData]);

  const handleCopyPublicLink = () => {
    if (!restaurante?.slug) return;
    const url = `${window.location.origin}/cardapio/${restaurante.slug}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-stone-100 overflow-y-auto pb-24 md:pb-8">
      {/* Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-20 px-3.5 sm:px-6 py-3.5 sm:py-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-stone-900">
                Restaurante & Configurações
              </h1>
              <span className="text-xs px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200/60 font-bold truncate max-w-[200px]">
                {restaurante?.nome || user.restaurantName}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5 hidden xs:block">
              Personalize o perfil do restaurante, horários de atendimento e opções de pagamento
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {restaurante?.slug && (
              <button
                type="button"
                onClick={handleCopyPublicLink}
                title="Copiar link do cardápio digital"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200/80 rounded-xl transition cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-stone-500" />
                    <span>Copiar Link</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              title="Recarregar dados"
              className="p-2 text-stone-500 hover:text-stone-800 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-xl transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Mobile Quick Overview Card */}
        {restaurante && (
          <div className="mt-3 p-3 bg-stone-50 rounded-xl border border-stone-200/80 flex items-center justify-between gap-3 sm:hidden">
            <div className="flex items-center gap-2.5 min-w-0">
              {restaurante.logo_url ? (
                <img
                  src={restaurante.logo_url}
                  alt={restaurante.nome}
                  className="w-10 h-10 rounded-xl object-cover border border-stone-200 flex-shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-orange-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                  {restaurante.nome.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 truncate">{restaurante.nome}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      restaurante.aceita_pedidos ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
                    }`}
                  />
                  <span className="text-[11px] font-medium text-stone-600">
                    {restaurante.aceita_pedidos ? 'Recebendo pedidos' : 'Loja fechada'}
                  </span>
                </div>
              </div>
            </div>

            {restaurante.slug && (
              <a
                href={`/cardapio/${restaurante.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-orange-600 bg-white border border-orange-200 rounded-xl shadow-2xs transition flex-shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-orange-500" />
                <span>Ver cardápio</span>
              </a>
            )}
          </div>
        )}

        {/* Subtabs Switcher with Mobile Touch Optimizations */}
        <div className="flex items-center gap-1.5 sm:gap-2 mt-3 sm:mt-4 pt-2 border-t border-stone-100 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('loja')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeSubTab === 'loja'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Dados da Loja</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('funcionamento')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeSubTab === 'funcionamento'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Horários</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('pagamento')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeSubTab === 'pagamento'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Pedidos & Entrega</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('impressora')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeSubTab === 'impressora'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>IMPRESSORA</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="p-3 sm:p-6 max-w-5xl w-full mx-auto">
        {errorMsg && (
          <div className="mb-4 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="text-xs font-bold underline hover:text-red-900"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {activeSubTab === 'loja' ? (
          <InformacoesLojaTab
            restaurante={restaurante}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        ) : activeSubTab === 'funcionamento' ? (
          <FuncionamentoTab
            restaurante={restaurante}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        ) : activeSubTab === 'pagamento' ? (
          <PedidosPagamentoTab
            restaurante={restaurante}
            isLoading={isLoading}
            onRefresh={loadData}
            currentPlan={currentPlan}
            onNavigateToPlanos={onNavigateToPlanos}
          />
        ) : (
          <ImpressoraTab />
        )}
      </main>
    </div>
  );
};
