import React from 'react';
import { UtensilsCrossed, Settings, LogOut, Clock, MessageCircle, ExternalLink, Globe, Gift, Users, Crown, Lock } from 'lucide-react';
import { ActiveTab, RestaurantUser, PlanoAssinatura } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  user: RestaurantUser;
  onLogout: () => void;
  ordersCount: number;
  onOpenPublicMenu?: () => void;
  restaurantLogoUrl?: string;
  currentPlan?: PlanoAssinatura;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  user,
  onLogout,
  ordersCount,
  onOpenPublicMenu,
  restaurantLogoUrl,
  currentPlan = 'plus',
}) => {
  const [imageError, setImageError] = React.useState(false);
  const currentLogo = (!imageError && (restaurantLogoUrl || user.restaurantLogoUrl)) ? (restaurantLogoUrl || user.restaurantLogoUrl) : null;

  // Reseta o erro se a URL mudar
  React.useEffect(() => {
    setImageError(false);
  }, [restaurantLogoUrl, user.restaurantLogoUrl]);
  return (
    <aside className="w-64 bg-stone-900 text-stone-300 flex flex-col justify-between h-screen sticky top-0 border-r border-stone-800 select-none z-30">
      {/* Top Section: Brand Logo */}
      <div className="p-5 border-b border-stone-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white font-bold text-base shadow-sm">
            C+
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white flex items-center">
              Cardápio<span className="text-orange-500 font-extrabold ml-0.5">+</span>
            </div>
            <p className="text-[10px] text-stone-400 font-medium tracking-wide">
              PAINEL DE PEDIDOS
            </p>
          </div>
        </div>
      </div>

      {/* Middle Section: Navigation Menu */}
      <div className="px-3 py-6 flex-1 space-y-1.5">
        <div className="px-3 pb-2 text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
          Menu Principal
        </div>

        {/* 1. Pedidos */}
        <button
          type="button"
          onClick={() => onTabChange('pedidos')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'pedidos'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Clock className={`w-4 h-4 ${activeTab === 'pedidos' ? 'text-white' : 'text-stone-400'}`} />
            <span>Pedidos</span>
          </div>
          {ordersCount > 0 && (
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                activeTab === 'pedidos'
                  ? 'bg-white/20 text-white'
                  : 'bg-stone-800 text-stone-300'
              }`}
            >
              {ordersCount}
            </span>
          )}
        </button>

        {/* 2. Cardápio */}
        <button
          type="button"
          onClick={() => onTabChange('cardapio')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'cardapio'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <UtensilsCrossed className={`w-4 h-4 ${activeTab === 'cardapio' ? 'text-white' : 'text-stone-400'}`} />
            <span>Cardápio</span>
          </div>
        </button>

        {/* 3. Clientes (CRM) */}
        <button
          type="button"
          onClick={() => onTabChange('clientes')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'clientes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Users className={`w-4 h-4 ${activeTab === 'clientes' ? 'text-white' : 'text-stone-400'}`} />
            <span>Clientes</span>
          </div>
          {currentPlan === 'basico' && (
            <span title="Bloqueado no Plano Básico" className="p-1 rounded bg-stone-800 text-stone-400">
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 4. Promoções & Fidelidade */}
        <button
          type="button"
          onClick={() => onTabChange('promocoes')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'promocoes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Gift className={`w-4 h-4 ${activeTab === 'promocoes' ? 'text-white' : 'text-stone-400'}`} />
            <span>Promoções & Fidelidade</span>
          </div>
          {currentPlan === 'basico' && (
            <span title="Bloqueado no Plano Básico" className="p-1 rounded bg-stone-800 text-stone-400">
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 5. Configurações */}
        <button
          type="button"
          onClick={() => onTabChange('configuracoes')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'configuracoes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Settings className={`w-4 h-4 ${activeTab === 'configuracoes' ? 'text-white' : 'text-stone-400'}`} />
            <span>Configurações</span>
          </div>
        </button>

        {/* 6. WhatsApp */}
        <button
          type="button"
          onClick={() => onTabChange('whatsapp')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'whatsapp'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <MessageCircle className={`w-4 h-4 ${activeTab === 'whatsapp' ? 'text-white' : 'text-stone-400'}`} />
            <span>WhatsApp</span>
          </div>
          {currentPlan === 'basico' && (
            <span title="Bloqueado no Plano Básico" className="p-1 rounded bg-stone-800 text-stone-400">
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 7. Planos (em baixo da aba WhatsApp) */}
        <button
          type="button"
          onClick={() => onTabChange('planos')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'planos'
              ? 'bg-gradient-to-r from-orange-600 to-amber-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Crown className={`w-4 h-4 ${activeTab === 'planos' ? 'text-amber-300' : 'text-amber-400'}`} />
            <span className="flex items-center gap-1.5">
              <span>Planos</span>
              {currentPlan === 'plus' ? (
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  Plus
                </span>
              ) : (
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded-md bg-stone-800 text-stone-400 border border-stone-700">
                  Básico
                </span>
              )}
            </span>
          </div>
        </button>

        {/* Botão de Ver Cardápio Online (Página Pública do Cliente) */}
        {onOpenPublicMenu && (
          <div className="pt-4 mt-4 border-t border-stone-800/70">
            <button
              type="button"
              onClick={onOpenPublicMenu}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-stone-800/80 hover:bg-stone-800 text-orange-400 hover:text-orange-300 border border-stone-700/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-orange-500" />
                <span>Cardápio do Cliente</span>
              </div>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Section: Restaurant & User Info + Logout */}
      <div className="p-4 border-t border-stone-800 bg-stone-950/40">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {currentLogo ? (
              <img
                src={currentLogo}
                alt={user.restaurantName || 'Logo do Restaurante'}
                onError={() => setImageError(true)}
                className="w-9 h-9 rounded-full object-cover bg-stone-800 border border-stone-700 flex-shrink-0 shadow-xs"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-stone-800 border border-stone-700 text-stone-200 font-semibold text-xs flex items-center justify-center flex-shrink-0">
                {user.name ? user.name.split(' ').map((n) => n[0]).slice(0, 2).join('') : user.restaurantName?.slice(0, 2).toUpperCase() || 'R'}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-stone-200 truncate">
                {user.restaurantName}
              </div>
              <div className="text-[11px] text-stone-400 truncate">
                {user.name}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Sair do sistema"
            className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-stone-800/80 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
