import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Lock,
  Mail,
  AlertCircle,
  Database,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  isSupabaseConfigured,
  loginWithEmailPassword,
  requestPasswordResetCode,
  resetPasswordWithCode,
} from '../lib/supabase';
import { useRestaurant } from '../context/RestaurantContext';

interface LoginScreenProps {
  onLoginSuccess?: () => void;
  onBackToHome?: () => void;
}

type ViewMode = 'login' | 'forgot_request' | 'forgot_verify' | 'forgot_success';

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess, onBackToHome }) => {
  const { refreshSession, error: contextError } = useRestaurant();

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Recovery flow state
  const [viewMode, setViewMode] = useState<ViewMode>('login');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Feedback & Loading state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  // Countdown timer for email resend rate limits
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Transition to forgot password flow
  const handleOpenForgotPassword = () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setResetEmail(email.trim());
    setResetCode('');
    setNewPassword('');
    setConfirmPassword('');
    setViewMode('forgot_request');
  };

  // Back to login form
  const handleBackToLogin = () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setViewMode('login');
  };

  // Standard operator login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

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

  // Step 1: Send recovery code to email
  const handleSendResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanEmail = resetEmail.trim();
    if (!cleanEmail) {
      setErrorMessage('Informe seu e-mail cadastrado para receber o código.');
      return;
    }

    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setErrorMessage('Informe um e-mail com formato válido.');
      return;
    }

    if (cooldownSeconds > 0) {
      setErrorMessage(`Aguarde ${cooldownSeconds}s para solicitar um novo código.`);
      return;
    }

    setIsLoading(true);
    try {
      const res = await requestPasswordResetCode(cleanEmail);
      if (!res.success) {
        if (res.retryAfterSeconds) {
          setCooldownSeconds(res.retryAfterSeconds);
        }
        setErrorMessage(res.error || 'Não foi possível enviar o código de recuperação.');
        return;
      }

      setCooldownSeconds(60);
      setInfoMessage(`Código de verificação enviado para ${cleanEmail}. Verifique sua caixa de entrada e spam.`);
      setViewMode('forgot_verify');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao solicitar código de recuperação.');
    } finally {
      setIsLoading(false);
    }
  };

  // Resend code while on verify step
  const handleResendCode = async () => {
    if (isResending || cooldownSeconds > 0) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setIsResending(true);

    try {
      const res = await requestPasswordResetCode(resetEmail.trim());
      if (res.success) {
        setCooldownSeconds(60);
        setInfoMessage('Um novo código de recuperação foi enviado para o seu e-mail.');
      } else {
        if (res.retryAfterSeconds) {
          setCooldownSeconds(res.retryAfterSeconds);
        }
        setErrorMessage(res.error || 'Erro ao reenviar código. Tente novamente em instantes.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Falha ao reenviar código.');
    } finally {
      setIsResending(false);
    }
  };

  // Step 2: Verify code and set new password
  const handleVerifyAndResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanCode = resetCode.trim().replace(/\s/g, '');
    if (!cleanCode) {
      setErrorMessage('Digite o código de 6 dígitos que você recebeu por e-mail.');
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage('A nova senha deve conter pelo menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('A confirmação de senha não coincide com a nova senha digitada.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await resetPasswordWithCode(resetEmail.trim(), cleanCode, newPassword);
      if (!res.success) {
        setErrorMessage(res.error || 'Código inválido ou expirado. Verifique os dígitos e tente novamente.');
        return;
      }

      // Sucesso na redefinição
      setEmail(resetEmail.trim());
      setPassword('');
      setViewMode('forgot_success');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao redefinir a senha.');
    } finally {
      setIsLoading(false);
    }
  };

  // Direct login from success state
  const handleAccessDashboardAfterReset = async () => {
    setIsLoading(true);
    try {
      await refreshSession();
      if (onLoginSuccess) {
        onLoginSuccess();
      } else {
        setViewMode('login');
      }
    } catch (err) {
      // Se a sessão não puder ser atualizada diretamente, vai para o login com e-mail preenchido
      setViewMode('login');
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

      {/* Right side: Login & Password Reset Forms */}
      <div className="w-full md:w-7/12 lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200/90 shadow-sm p-8 sm:p-10">
          {/* Top navigation back button */}
          {viewMode === 'login' && onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-orange-600 mb-6 transition-colors group cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>Voltar para a página inicial</span>
            </button>
          )}

          {(viewMode === 'forgot_request' || viewMode === 'forgot_verify') && (
            <button
              type="button"
              onClick={handleBackToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-orange-600 mb-6 transition-colors group cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>Voltar para o login</span>
            </button>
          )}

          {/* Feedback messages */}
          {(errorMessage || contextError) && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
              <span className="flex-1">{errorMessage || contextError}</span>
            </div>
          )}

          {infoMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs sm:text-sm flex items-start gap-2.5">
              <Mail className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
              <span className="flex-1">{infoMessage}</span>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 1: Standard Operator Login */}
          {/* =============================================================== */}
          {viewMode === 'login' && (
            <>
              <div className="mb-7">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
                  Acessar restaurante
                </h2>
                <p className="mt-1.5 text-sm text-stone-500">
                  Digite suas credenciais de operador para abrir o painel.
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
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
                      onClick={handleOpenForgotPassword}
                      className="text-xs text-orange-600 hover:text-orange-700 font-medium hover:underline transition-colors cursor-pointer"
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
            </>
          )}

          {/* =============================================================== */}
          {/* VIEW 2: Step 1 - Request OTP code to email */}
          {/* =============================================================== */}
          {viewMode === 'forgot_request' && (
            <div>
              <div className="mb-7">
                <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
                  Redefinir senha
                </h2>
                <p className="mt-1.5 text-sm text-stone-500 leading-relaxed">
                  Informe o e-mail do seu usuário. Enviaremos um código de verificação para você cadastrar uma nova senha.
                </p>
              </div>

              <form onSubmit={handleSendResetCode} className="space-y-4">
                <div>
                  <label htmlFor="reset-email" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">
                    E-mail cadastrado
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="reset-email"
                      type="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="seu-email@restaurante.com.br"
                      required
                      autoFocus
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isLoading || cooldownSeconds > 0}
                    className="w-full py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-sm font-semibold tracking-wide flex items-center justify-center gap-2 shadow-sm shadow-orange-600/20 transition-colors cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
                  >
                    {isLoading ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : cooldownSeconds > 0 ? (
                      <span>Aguarde {cooldownSeconds}s para reenviar</span>
                    ) : (
                      <>
                        <span>Enviar código por e-mail</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>

                <div className="pt-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setViewMode('forgot_verify');
                    }}
                    className="text-xs font-medium text-orange-600 hover:text-orange-700 hover:underline transition-colors cursor-pointer inline-flex items-center gap-1.5 py-1"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Já recebeu o código? Clique para digitá-lo</span>
                  </button>
                </div>
              </form>

              <div className="mt-5 pt-3 border-t border-stone-100 text-center">
                <button
                  type="button"
                  onClick={handleBackToLogin}
                  className="text-xs font-semibold text-stone-600 hover:text-orange-600 transition-colors cursor-pointer"
                >
                  Lembrou sua senha? Faça login
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 3: Step 2 - Verify OTP code & Enter new password */}
          {/* =============================================================== */}
          {viewMode === 'forgot_verify' && (
            <div>
              <div className="mb-6">
                <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
                  <Lock className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
                  Criar nova senha
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-stone-500 leading-relaxed">
                  Insira o código de 6 dígitos enviado para{' '}
                  <span className="font-semibold text-stone-800">{resetEmail}</span> e defina sua nova senha.
                </p>
              </div>

              <form onSubmit={handleVerifyAndResetPassword} className="space-y-4">
                {/* Código de verificação */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="reset-code" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider">
                      Código de verificação (OTP)
                    </label>
                    <button
                      type="button"
                      onClick={() => setViewMode('forgot_request')}
                      className="text-xs text-orange-600 hover:text-orange-700 font-medium hover:underline cursor-pointer"
                    >
                      Alterar e-mail
                    </button>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      id="reset-code"
                      type="text"
                      inputMode="numeric"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.trim())}
                      placeholder="Ex: 123456"
                      maxLength={8}
                      required
                      autoFocus
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-base font-mono tracking-widest placeholder:tracking-normal placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                    />
                  </div>
                </div>

                {/* Nova senha */}
                <div>
                  <label htmlFor="new-password" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">
                    Nova senha
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      required
                      minLength={6}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirmar nova senha */}
                <div>
                  <label htmlFor="confirm-password" className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">
                    Confirmar nova senha
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      required
                      minLength={6}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-stone-900 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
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
                        <span>Redefinir senha</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Opção para reenviar código */}
              <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                <span>Não recebeu o código?</span>
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={isResending || cooldownSeconds > 0}
                  className="font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3 h-3 ${isResending ? 'animate-spin' : ''}`} />
                  <span>
                    {isResending
                      ? 'Reenviando...'
                      : cooldownSeconds > 0
                      ? `Aguarde ${cooldownSeconds}s`
                      : 'Reenviar código'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 4: Step 3 - Success message */}
          {/* =============================================================== */}
          {viewMode === 'forgot_success' && (
            <div className="text-center py-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900 mb-2">
                Senha redefinida!
              </h2>

              <p className="text-sm text-stone-500 leading-relaxed max-w-sm mx-auto mb-6">
                Sua senha foi atualizada com sucesso no Supabase. Você já pode acessar o painel com as novas credenciais.
              </p>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleAccessDashboardAfterReset}
                  disabled={isLoading}
                  className="w-full py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-sm font-semibold tracking-wide flex items-center justify-center gap-2 shadow-sm shadow-orange-600/20 transition-colors cursor-pointer"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Acessar Painel Agora</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleBackToLogin}
                  className="w-full py-2.5 px-4 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Ir para a tela de Login
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
