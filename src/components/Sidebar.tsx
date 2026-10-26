import React from 'react';
import {
  UtensilsCrossed,
  Settings,
  LogOut,
  Clock,
  MessageCircle,
  ExternalLink,
  Globe,
  Gift,
  Users,
  Crown,
  Lock,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Star,
} from 'lucide-react';
import { ActiveTab, RestaurantUser, PlanoAssinatura } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  user: RestaurantUser;
  onLogout: () => void;
  ordersCount: number;
  onOpenPublicMenu?: () => void;
  restaurantLogoUrl?: string;
  currentPlan?: PlanoAssinatura;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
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
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const [imageError, setImageError] = React.useState(false);
  const currentLogo = (!imageError && (restaurantLogoUrl || user.restaurantLogoUrl)) ? (restaurantLogoUrl || user.restaurantLogoUrl) : null;

  // Reseta o erro se a URL mudar
  React.useEffect(() => {
    setImageError(false);
  }, [restaurantLogoUrl, user.restaurantLogoUrl]);

  return (
    <aside
      className={`bg-stone-900 text-stone-300 flex flex-col justify-between h-screen sticky top-0 border-r border-stone-800 select-none z-30 transition-all duration-300 ease-in-out ${
        isCollapsed ? 'w-20' : 'w-64'
      }`}
    >
      {/* Top Section: Brand Logo & Collapse Toggle */}
      <div className={`p-4 border-b border-stone-800/80 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'} min-h-[69px]`}>
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expandir menu"
              className="w-9 h-9 rounded-xl bg-orange-600 hover:bg-orange-500 active:scale-95 flex items-center justify-center text-white font-black text-sm shadow-sm transition-all cursor-pointer group"
            >
              <span className="group-hover:hidden">MJ</span>
              <ChevronRight className="w-5 h-5 hidden group-hover:block" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white font-bold text-base shadow-sm flex-shrink-0">
                MJ
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-white flex items-center">
                  Menu<span className="text-orange-500 font-extrabold ml-0.5">Junior</span>
                </div>
                <p className="text-[10px] text-stone-400 font-medium tracking-wide truncate">
                  PAINEL DE PEDIDOS
                </p>
              </div>
            </div>

            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Recolher menu para o lado esquerdo"
                className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer flex-shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </>
        )}
      </div>

      {/* Middle Section: Navigation Menu */}
      <div className={`py-4 flex-1 space-y-1.5 ${isCollapsed ? 'px-2' : 'px-3'}`}>
        {!isCollapsed && (
          <div className="px-3 pb-2 text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Menu Principal
          </div>
        )}

        {/* 1. Pedidos */}
        <button
          type="button"
          onClick={() => onTabChange('pedidos')}
          title={isCollapsed ? `Pedidos (${ordersCount} ativos)` : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors relative group cursor-pointer ${
            activeTab === 'pedidos'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Clock className={`w-5 h-5 flex-shrink-0 ${activeTab === 'pedidos' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Pedidos</span>}
          </div>

          {!isCollapsed ? (
            ordersCount > 0 && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                  activeTab === 'pedidos'
                    ? 'bg-white/20 text-white'
                    : 'bg-stone-800 text-stone-300'
                }`}
              >
                {ordersCount}
              </span>
            )
          ) : (
            ordersCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-stone-900">
                {ordersCount > 9 ? '9+' : ordersCount}
              </span>
            )
          )}
        </button>

        {/* 2. Cardápio */}
        <button
          type="button"
          onClick={() => onTabChange('cardapio')}
          title={isCollapsed ? 'Cardápio' : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'cardapio'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <UtensilsCrossed className={`w-5 h-5 flex-shrink-0 ${activeTab === 'cardapio' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Cardápio</span>}
          </div>
        </button>

        {/* 3. Clientes (CRM) */}
        <button
          type="button"
          onClick={() => onTabChange('clientes')}
          title={isCollapsed ? (currentPlan === 'basico' ? 'Clientes (Bloqueado no Plano Básico)' : 'Clientes') : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer relative ${
            activeTab === 'clientes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Users className={`w-5 h-5 flex-shrink-0 ${activeTab === 'clientes' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Clientes</span>}
          </div>
          {currentPlan === 'basico' && (
            <span
              title="Bloqueado no Plano Básico"
              className={isCollapsed ? 'absolute -top-1 -right-1 p-0.5 rounded-full bg-stone-800 text-amber-400 border border-stone-700' : 'p-1 rounded bg-stone-800 text-stone-400'}
            >
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 4. Cupons & Fidelidade */}
        <button
          type="button"
          onClick={() => onTabChange('promocoes')}
          title={isCollapsed ? (currentPlan === 'basico' ? 'Cupons & Fidelidade (Bloqueado no Plano Básico)' : 'Cupons & Fidelidade') : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer relative ${
            activeTab === 'promocoes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Gift className={`w-5 h-5 flex-shrink-0 ${activeTab === 'promocoes' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Cupons & Fidelidade</span>}
          </div>
          {currentPlan === 'basico' && (
            <span
              title="Bloqueado no Plano Básico"
              className={isCollapsed ? 'absolute -top-1 -right-1 p-0.5 rounded-full bg-stone-800 text-amber-400 border border-stone-700' : 'p-1 rounded bg-stone-800 text-stone-400'}
            >
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 5. Avaliações */}
        <button
          type="button"
          onClick={() => onTabChange('avaliacoes')}
          title={isCollapsed ? 'Avaliações' : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'avaliacoes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Star className={`w-5 h-5 flex-shrink-0 ${activeTab === 'avaliacoes' ? 'text-white fill-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Avaliações</span>}
          </div>
        </button>

        {/* 6. Configurações */}
        <button
          type="button"
          onClick={() => onTabChange('configuracoes')}
          title={isCollapsed ? 'Configurações' : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'configuracoes'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Settings className={`w-5 h-5 flex-shrink-0 ${activeTab === 'configuracoes' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Configurações</span>}
          </div>
        </button>

        {/* 6. Impressora */}
        <button
          type="button"
          onClick={() => onTabChange('impressora')}
          title={isCollapsed ? 'Impressora' : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'impressora'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Printer className={`w-5 h-5 flex-shrink-0 ${activeTab === 'impressora' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>Impressora</span>}
          </div>
        </button>

        {/* 6. WhatsApp */}
        <button
          type="button"
          onClick={() => onTabChange('whatsapp')}
          title={isCollapsed ? (currentPlan === 'basico' ? 'WhatsApp (Bloqueado no Plano Básico)' : 'WhatsApp') : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer relative ${
            activeTab === 'whatsapp'
              ? 'bg-orange-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <MessageCircle className={`w-5 h-5 flex-shrink-0 ${activeTab === 'whatsapp' ? 'text-white' : 'text-stone-400'}`} />
            {!isCollapsed && <span>WhatsApp</span>}
          </div>
          {currentPlan === 'basico' && (
            <span
              title="Bloqueado no Plano Básico"
              className={isCollapsed ? 'absolute -top-1 -right-1 p-0.5 rounded-full bg-stone-800 text-amber-400 border border-stone-700' : 'p-1 rounded bg-stone-800 text-stone-400'}
            >
              <Lock className="w-3 h-3 text-amber-500/80" />
            </span>
          )}
        </button>

        {/* 7. Planos (em baixo da aba WhatsApp) */}
        <button
          type="button"
          onClick={() => onTabChange('planos')}
          title={isCollapsed ? `Planos (${currentPlan === 'plus' ? 'Plus' : 'Básico'})` : undefined}
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
          } rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'planos'
              ? 'bg-gradient-to-r from-orange-600 to-amber-600 text-white font-semibold shadow-sm shadow-orange-950/40'
              : 'text-stone-300 hover:bg-stone-800/70 hover:text-white'
          }`}
        >
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <Crown className={`w-5 h-5 flex-shrink-0 ${activeTab === 'planos' ? 'text-amber-300' : 'text-amber-400'}`} />
            {!isCollapsed && (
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
            )}
          </div>
        </button>

        {/* Botão de Ver Cardápio Online (Página Pública do Cliente) */}
        {onOpenPublicMenu && (
          <div className={`pt-3 mt-3 border-t border-stone-800/70 ${isCollapsed ? 'flex justify-center' : ''}`}>
            <button
              type="button"
              onClick={onOpenPublicMenu}
              title={isCollapsed ? 'Cardápio do Cliente (Página Pública)' : undefined}
              className={`w-full flex items-center ${
                isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
              } rounded-xl text-xs font-semibold bg-stone-800/80 hover:bg-stone-800 text-orange-400 hover:text-orange-300 border border-stone-700/60 transition cursor-pointer`}
            >
              <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-2.5'}`}>
                <Globe className="w-4 h-4 text-orange-500 flex-shrink-0" />
                {!isCollapsed && <span>Cardápio do Cliente</span>}
              </div>
              {!isCollapsed && <ExternalLink className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {!isCollapsed && (
          <div className="pt-2">
            <PWAInstallButton variant="sidebar" />
          </div>
        )}
      </div>

      {/* Bottom Section: Restaurant & User Info + Logout */}
      <div className={`border-t border-stone-800 bg-stone-950/40 ${isCollapsed ? 'p-2 flex flex-col items-center gap-2' : 'p-4'}`}>
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div title={`${user.restaurantName} - ${user.name}`}>
              {currentLogo ? (
                <img
                  src={currentLogo}
                  alt={user.restaurantName || 'Logo'}
                  onError={() => setImageError(true)}
                  className="w-9 h-9 rounded-full object-cover bg-stone-800 border border-stone-700 shadow-xs"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-stone-800 border border-stone-700 text-stone-200 font-semibold text-xs flex items-center justify-center">
                  {user.name ? user.name.split(' ').map((n) => n[0]).slice(0, 2).join('') : user.restaurantName?.slice(0, 2).toUpperCase() || 'R'}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onLogout}
              title="Sair do sistema"
              className="p-2 rounded-lg text-stone-400 hover:text-red-400 hover:bg-stone-800/80 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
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
        )}
      </div>
    </aside>
  );
};
