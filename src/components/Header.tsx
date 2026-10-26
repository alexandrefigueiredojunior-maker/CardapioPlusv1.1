import React from 'react';
import { Search, Plus, Menu, DoorClosed, DoorOpen, Loader2, Printer } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  title?: string;
  searchTerm: string;
  onSearchChange: (val: string) => void;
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
  searchTerm,
  onSearchChange,
  onOpenNewOrder,
  onToggleMobileMenu,
  isRestaurantOpen = true,
  restaurantName,
  isAcceptingOrders = true,
  onToggleStoreStatus,
  isTogglingStore = false,
  onOpenPrinterSettings,
  autoPrintEnabled = false,
}) => {
  const [showMobileSearch, setShowMobileSearch] = React.useState(false);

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

      {/* Right: Search + Fechar/Abrir Loja Button + New Order Button */}
      <div className="flex items-center gap-2 sm:gap-3 flex-1 justify-end max-w-xl">
        {/* Mobile Search Toggle Button */}
        <button
          type="button"
          onClick={() => setShowMobileSearch(!showMobileSearch)}
          className="md:hidden p-2 rounded-xl text-stone-600 hover:bg-stone-100 active:bg-stone-200 transition-colors"
          aria-label="Buscar"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Desktop Search input */}
        <div className="relative w-full max-w-xs hidden md:block">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar por cliente ou nº..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-stone-400 hover:text-stone-600 font-semibold"
            >
              ✕
            </button>
          )}
        </div>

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

        {/* Botão de Configurações da Impressora */}
        {onOpenPrinterSettings && (
          <button
            type="button"
            onClick={onOpenPrinterSettings}
            title={
              autoPrintEnabled
                ? 'Impressora: Auto-impressão ATIVADA (clique para configurar)'
                : 'Configurações de Impressora (IMPRESSORA)'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold tracking-tight transition-all flex-shrink-0 cursor-pointer shadow-xs active:scale-95 border ${
              autoPrintEnabled
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
            }`}
          >
            <Printer className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${autoPrintEnabled ? 'text-emerald-600' : 'text-stone-500'}`} />
            <span className="hidden lg:inline">
              {autoPrintEnabled ? 'Impressora Auto' : 'Impressora'}
            </span>
          </button>
        )}

        {/* Botão Instalar App no Windows (PWA) */}
        <PWAInstallButton variant="header" />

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

      {/* Mobile Expandable Search Bar */}
      {showMobileSearch && (
        <div className="md:hidden absolute top-full left-0 right-0 p-3 bg-white border-b border-stone-200 shadow-md z-30 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar por cliente ou nº..."
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-2.5 text-xs text-stone-400 font-bold"
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setShowMobileSearch(false);
              onSearchChange('');
            }}
            className="text-xs font-semibold text-stone-500 px-2 py-1.5 rounded-lg hover:bg-stone-100"
          >
            Fechar
          </button>
        </div>
      )}
    </header>
  );
};
