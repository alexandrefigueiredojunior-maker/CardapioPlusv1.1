import React from 'react';
import { UtensilsCrossed, Settings, ArrowLeft, Clock } from 'lucide-react';
import { ActiveTab } from '../types';

interface ComingSoonViewProps {
  tab: ActiveTab;
  onBackToOrders: () => void;
}

export const ComingSoonView: React.FC<ComingSoonViewProps> = ({ tab, onBackToOrders }) => {
  const isMenu = tab === 'cardapio';

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-stone-50 min-h-[calc(100vh-80px)]">
      <div className="max-w-md bg-white p-8 sm:p-10 rounded-2xl border border-stone-200/90 shadow-xs">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-600 mb-4">
          {isMenu ? (
            <UtensilsCrossed className="w-7 h-7" />
          ) : (
            <Settings className="w-7 h-7" />
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-100 text-stone-600 text-xs font-semibold uppercase tracking-wider mb-3">
          <Clock className="w-3.5 h-3.5 text-stone-500" />
          <span>Módulo em breve</span>
        </div>

        <h2 className="text-xl font-bold text-stone-900 tracking-tight">
          {isMenu ? 'Gestão de Cardápio & Produtos' : 'Configurações do Restaurante'}
        </h2>

        <p className="mt-2 text-sm text-stone-500 leading-relaxed">
          {isMenu
            ? 'A edição de categorias, produtos, fotos e adicionais será liberada nas próximas etapas após a validação do fluxo operacional de pedidos.'
            : 'Os ajustes de horários de funcionamento, taxas de entrega e impressoras térmicas serão configurados na próxima fase.'}
        </p>

        <div className="mt-6 pt-5 border-t border-stone-100">
          <button
            type="button"
            onClick={onBackToOrders}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para o Painel de Pedidos</span>
          </button>
        </div>
      </div>
    </div>
  );
};
