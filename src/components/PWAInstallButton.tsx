import React, { useState } from 'react';
import { Download, Monitor, CheckCircle, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'header' | 'sidebar' | 'card' | 'banner';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [isPrompting, setIsPrompting] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  const handleInstallClick = async () => {
    setIsPrompting(true);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        setJustInstalled(true);
      }
    } finally {
      setIsPrompting(false);
    }
  };

  if (isInstalled || justInstalled) {
    if (variant === 'card') {
      return (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
          <span>App Instalado no Windows (Standalone)</span>
        </div>
      );
    }
    return null;
  }

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={handleInstallClick}
        title="Instalar Gestor de Pedidos no Windows"
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-orange-600/20 to-orange-500/10 hover:from-orange-600/30 hover:to-orange-500/20 text-orange-400 border border-orange-500/30 transition-all cursor-pointer group ${className}`}
      >
        <div className="flex items-center gap-2.5">
          <Monitor className="w-4 h-4 text-orange-400 flex-shrink-0 group-hover:scale-110 transition-transform" />
          <span>Instalar no Windows</span>
        </div>
        <Download className="w-3.5 h-3.5 text-orange-400" />
      </button>
    );
  }

  if (variant === 'card') {
    return (
      <button
        type="button"
        onClick={handleInstallClick}
        disabled={isPrompting}
        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 border border-stone-800 shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${className}`}
      >
        <Monitor className="w-4 h-4 text-orange-400" />
        <span>{isPrompting ? 'Abrindo instalador...' : 'Instalar Gestor de Pedidos no Windows'}</span>
      </button>
    );
  }

  // Header variant
  return (
    <button
      type="button"
      onClick={handleInstallClick}
      disabled={isPrompting}
      title="Instalar Gestor de Pedidos como aplicativo na área de trabalho do Windows"
      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold tracking-tight bg-orange-500/10 hover:bg-orange-500/20 text-orange-700 border border-orange-300 transition-all cursor-pointer flex-shrink-0 shadow-xs active:scale-95 disabled:opacity-50 ${className}`}
    >
      <Download className="w-3.5 h-3.5 text-orange-600 animate-bounce" />
      <span className="hidden xl:inline">Instalar App Windows</span>
      <span className="xl:hidden hidden sm:inline">Instalar App</span>
    </button>
  );
};
