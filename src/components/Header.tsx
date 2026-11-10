import React from 'react';
import { Plus, Menu, DoorClosed, DoorOpen, Loader2 } from 'lucide-react';

interface HeaderProps {
  title?: string;
  searchTerm?: string;
  onSearchChange?: (val: string) => void;
  onOpenNewOrder: () => void;
  onToggleMobileMenu?: () => void;
  isRestaurantOpen?: boolean;
  restaurantName?: string;
  isAcceptingOrders?: boolean;
  onToggleStoreStatus?: () => void;
  isTogglingStore?: boolean;
  onOpenPrinterSettings?: () => void;
  autoPrintEnabled?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  title = 'Pedidos',
  onOpenNewOrder,
  onToggleMobileMenu,
  isRestaurantOpen = true,
  restaurantName,
  isAcceptingOrders = true,
  onToggleStoreStatus,
  isTogglingStore = false,
}) => {
  return (
    <header className="bg-white border-b border-stone-200/90 px-3.5 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 sticky top-0 z-20">
      {/* Left: Page Title and status indicator */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Abrir menu"
            className="md:hidden p-2 rounded-xl text-stone-600 hover:bg-stone-100 active:bg-stone-200 transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-stone-900 truncate">
              {title}
            </h1>
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold flex-shrink-0 transition-colors ${
                isRestaurantOpen
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isRestaurantOpen ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
                }`}
              />
              <span className="hidden xs:inline">
                {isRestaurantOpen ? 'Aberto' : 'Fechado'}
              </span>
            </div>
          </div>
          {restaurantName && (
            <p className="text-[11px] text-stone-500 truncate hidden sm:block">
              {restaurantName}
            </p>
          )}
        </div>
      </div>

      {/* Right: Fechar/Abrir Loja Button + New Order Button */}
      <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
        {/* Botão Fechar Loja / Abrir Loja */}
        {onToggleStoreStatus && (
          <button
            type="button"
            onClick={onToggleStoreStatus}
            disabled={isTogglingStore}
            title={
              isAcceptingOrders
                ? 'Fechar loja manualmente (não receber novos pedidos)'
                : 'Abrir loja (respeitar o horário programado)'
            }
            className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold tracking-tight transition-all flex-shrink-0 cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed active:scale-95 ${
              isAcceptingOrders
                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 hover:border-rose-300'
                : 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-emerald-600/20'
            }`}
          >
            {isTogglingStore ? (
              <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
            ) : isAcceptingOrders ? (
              <DoorClosed className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-600" />
            ) : (
              <DoorOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
            )}
            <span>{isAcceptingOrders ? 'Fechar Loja' : 'Abrir Loja'}</span>
          </button>
        )}

        {/* Novo Pedido Button */}
        <button
          type="button"
          onClick={onOpenNewOrder}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-xs sm:text-sm font-bold tracking-wide shadow-sm shadow-orange-600/20 transition-all flex-shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden xs:inline">Novo pedido</span>
          <span className="xs:hidden">Novo</span>
        </button>
      </div>
    </header>
  );
};
