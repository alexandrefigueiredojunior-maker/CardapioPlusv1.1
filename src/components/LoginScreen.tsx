import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, Lock, Mail, AlertCircle, Sparkles, Database } from 'lucide-react';
import { isSupabaseConfigured, loginWithEmailPassword } from '../lib/supabase';
import { useRestaurant } from '../context/RestaurantContext';

interface LoginScreenProps {
  onLoginSuccess?: () => void;
  onBackToHome?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess, onBackToHome }) => {
  const { refreshSession, error: contextError } = useRestaurant();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showForgotNotice, setShowForgotNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage('Por favor, informe seu e-mail de acesso.');
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setErrorMessage('Por favor, insira um e-mail válido.');
      return;
    }

    if (!password) {
      setErrorMessage('Por favor, digite sua senha.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('A senha deve conter no mínimo 6 caracteres.');
      return;
    }

    setIsLoading(true);

    try {
      if (!isSupabaseConfigured) {
        setErrorMessage('Supabase não configurado. Verifique as credenciais no arquivo .env.');
        return;
      }

      // 1. Realiza login via Supabase Auth
      await loginWithEmailPassword(email.trim(), password);

      // 2. Carrega a sessão completa e os dados corporativos do restaurante
      await refreshSession();

      if (onLoginSuccess) {
        onLoginSuccess();
      }
    } catch (err: any) {
      console.error('Falha no login:', err);
      let userFriendlyError = 'Credenciais inválidas. Verifique seu e-mail e senha.';
      if (
        err?.message?.includes('Invalid login credentials') ||
        err?.message?.includes('invalid_credentials') ||
        err?.error_description?.includes('Invalid login credentials')
      ) {
        userFriendlyError = 'E-mail ou senha incorretos.';
      } else if (err?.message?.includes('Email not confirmed')) {
        userFriendlyError = 'E-mail ainda não confirmado no Supabase.';
      } else if (err?.message?.includes('Failed to fetch') || err?.name === 'AuthRetryableFetchError') {
        userFriendlyError = 'Instabilidade temporária de conexão com o Supabase. Tente novamente.';
      } else if (err?.message) {
        userFriendlyError = err.message;
      }
      setErrorMessage(userFriendlyError);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-stone-100/70">
      {/* Left side: Discreet Presentation */}
      <div className="w-full md:w-5/12 lg:w-1/2 bg-stone-900 text-stone-100 p-8 md:p-14 lg:p-18 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle geometric background accent */}
        <div className="absolute -top-32 -right-32 w-96 h-96 bg-orange-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-96 h-96 bg-orange-600/5 rounded-full blur-3xl pointer-events-none" />

        {/* Brand Header */}
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2">
            <span className="text-2xl font-bold tracking-tight text-white font-sans">
              Menu<span className="text-orange-500 font-extrabold ml-0.5">Junior</span>
            </span>
          </div>
          <p className="mt-2 text-xs uppercase tracking-widest text-stone-400 font-medium">
            Painel de Atendimento & Pedidos
          </p>
        </div>

        {/* Center Presentation Info */}
        <div className="relative z-10 my-10 md:my-auto max-w-md">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-snug">
            Agilidade e precisão no fluxo de pedidos da sua cozinha.
          </h1>
          <p className="mt-4 text-stone-400 text-sm sm:text-base leading-relaxed">
            Uma interface limpa e direta, desenvolvida para manter sua equipe focada no preparo e entrega, sem distrações.
          </p>

          <div className="mt-8 space-y-3.5">
            <div className="flex items-center gap-3 text-sm text-stone-300">
              <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0 text-xs font-bold">
                ✓
              </span>
              <span>Visualização em colunas sem poluição visual</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-stone-300">
              <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0 text-xs font-bold">
                ✓
              </span>
              <span>Acompanhamento em tempo real de novos pedidos</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-stone-300">
              <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0 text-xs font-bold">
                ✓
              </span>
              <span>Operação rápida para delivery, balcão e mesas</span>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="relative z-10 pt-4 border-t border-stone-800/80 text-xs text-stone-500 flex items-center justify-between">
          <span>MenuJunior v1.0</span>
          <span className="flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-stone-400" />
            Supabase Backend
          </span>
        </div>
      </div>

      {/* Right side: Login Form */}
      <div className="w-full md:w-7/12 lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200/90 shadow-sm p-8 sm:p-10">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-orange-600 mb-6 transition-colors group cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>Voltar para a página inicial</span>
            </button>
          )}

          <div className="mb-7">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
              Acessar restaurante
            </h2>
            <p className="mt-1.5 text-sm text-stone-500">
              Digite suas credenciais de operador para abrir o painel.
            </p>
          </div>

          {(errorMessage || contextError) && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
              <span>{errorMessage || contextError}</span>
            </div>
          )}

          {showForgotNotice && (
            <div className="mb-5 p-3.5 rounded-xl bg-orange-50 border border-orange-200 text-orange-800 text-xs sm:text-sm flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 mt-0.5 flex-shrink-0 text-orange-600" />
                <span>Para redefinir sua senha, solicite ao administrador da empresa ou redefina no console Supabase Auth.</span>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotNotice(false)}
                className="text-stone-400 hover:text-stone-700 text-xs font-semibold"
              >
                ✕
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">
                E-mail de acesso
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operador@restaurante.com.br"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider">
                  Senha
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotNotice(true)}
                  className="text-xs text-orange-600 hover:text-orange-700 font-medium hover:underline transition-colors"
                >
                  Esqueci minha senha
                </button>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500/30 accent-orange-600"
                />
                <span className="text-xs text-stone-600 font-medium">Lembrar de mim</span>
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-sm font-semibold tracking-wide flex items-center justify-center gap-2 shadow-sm shadow-orange-600/20 transition-colors cursor-pointer disabled:opacity-75"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Entrar no Painel</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {!isSupabaseConfigured && (
            <div className="mt-6 pt-4 border-t border-stone-100">
              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs leading-relaxed">
                <div className="font-semibold flex items-center gap-1.5 mb-1 text-amber-950">
                  <Database className="w-3.5 h-3.5 text-amber-700" />
                  Conexão Supabase pronta
                </div>
                <span>
                  Para conectar à sua instância real do Supabase, adicione <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no painel de Segredos/Ambiente.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
