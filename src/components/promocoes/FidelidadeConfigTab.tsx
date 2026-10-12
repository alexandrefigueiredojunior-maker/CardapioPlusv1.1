import React, { useState, useEffect } from 'react';
import { Award, Sparkles, CheckCircle2, AlertCircle, Save, HelpCircle, Gift } from 'lucide-react';
import { Restaurante } from '../../types';

interface FidelidadeConfigTabProps {
  restaurant: Restaurante | null;
  onSaveConfig: (params: {
    fidelidade_ativa: boolean;
    pontos_por_real: number;
    pontos_boas_vindas: number;
    regras_fidelidade?: string;
  }) => Promise<void>;
}

export const FidelidadeConfigTab: React.FC<FidelidadeConfigTabProps> = ({
  restaurant,
  onSaveConfig,
}) => {
  const [fidelidadeAtiva, setFidelidadeAtiva] = useState(true);
  const [pontosPorReal, setPontosPorReal] = useState<string>('1.0');
  const [pontosBoasVindas, setPontosBoasVindas] = useState<string>('0');
  const [regrasFidelidade, setRegrasFidelidade] = useState<string>('');

  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (restaurant) {
      setFidelidadeAtiva(restaurant.fidelidade_ativa ?? true);
      setPontosPorReal(String(restaurant.pontos_por_real ?? '1.0'));
      setPontosBoasVindas(String(restaurant.pontos_boas_vindas ?? '0'));
      setRegrasFidelidade(
        restaurant.regras_fidelidade ||
          'A cada R$ 1,00 em compras finalizadas você acumula 1 ponto de fidelidade. Troque seus pontos por cupons e recompensas exclusivas!'
      );
    }
  }, [
    restaurant?.id,
    restaurant?.fidelidade_ativa,
    restaurant?.pontos_por_real,
    restaurant?.pontos_boas_vindas,
    restaurant?.regras_fidelidade,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const numPontosPorReal = Number(pontosPorReal.replace(',', '.'));
    if (isNaN(numPontosPorReal) || numPontosPorReal < 0) {
      setErrorMsg('Informe um valor válido de pontos por real gasto.');
      return;
    }

    const numBoasVindas = Number(pontosBoasVindas) || 0;
    if (numBoasVindas < 0) {
      setErrorMsg('Os pontos de boas-vindas não podem ser negativos.');
      return;
    }

    setLoading(true);
    try {
      await onSaveConfig({
        fidelidade_ativa: fidelidadeAtiva,
        pontos_por_real: numPontosPorReal,
        pontos_boas_vindas: numBoasVindas,
        regras_fidelidade: regrasFidelidade.trim() || undefined,
      });
      setSuccessMsg('Configurações do Programa de Fidelidade salvas com sucesso!');
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar configurações.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      {/* Alert Feedbacks */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-sm flex items-center gap-2.5 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-center gap-2.5 animate-in fade-in">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Switch Card */}
      <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-orange-500 flex items-center justify-center flex-shrink-0">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Programa de Pontos & Fidelidade</h3>
            <p className="text-xs text-stone-400 mt-0.5">
              Habilita o acúmulo de pontos a cada pedido realizado e o resgate de recompensas no cardápio
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFidelidadeAtiva(!fidelidadeAtiva)}
          className={`relative inline-flex h-7 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            fidelidadeAtiva ? 'bg-orange-600' : 'bg-stone-700'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
              fidelidadeAtiva ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Points Calculation Settings */}
      <div className={`p-6 rounded-2xl bg-stone-900 border border-stone-800 space-y-6 transition ${
        !fidelidadeAtiva ? 'opacity-50 pointer-events-none' : ''
      }`}>
        <h4 className="text-sm font-bold text-white uppercase tracking-wider text-stone-300 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-orange-500" />
          Regras de Pontuação
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Pontos por Real */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center justify-between">
              <span>Pontos por Real Gasto (R$)</span>
              <span className="text-orange-400 font-bold">1 ponto = R$ {(1 / (Number(pontosPorReal) || 1)).toFixed(2)}</span>
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={pontosPorReal}
              onChange={(e) => setPontosPorReal(e.target.value)}
              placeholder="1.0"
              className="w-full px-4 py-3 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-bold text-lg placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
            />
            <p className="text-xs text-stone-400">
              Exemplo: <strong>1.0</strong> significa que um pedido de R$ 50 gera <strong>50 pontos</strong>.
            </p>
          </div>

          {/* Bônus de Boas-vindas */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center justify-between">
              <span>Bônus de Cadastro (Boas-vindas)</span>
              <Gift className="w-4 h-4 text-emerald-400" />
            </label>
            <input
              type="number"
              min="0"
              value={pontosBoasVindas}
              onChange={(e) => setPontosBoasVindas(e.target.value)}
              placeholder="0"
              className="w-full px-4 py-3 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-bold text-lg placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
            />
            <p className="text-xs text-stone-400">
              Pontos creditados automaticamente no primeiro pedido ou cadastro do cliente no restaurante.
            </p>
          </div>
        </div>

        {/* Regras e Termos exibidos no Cardápio */}
        <div className="space-y-2 pt-2 border-t border-stone-800">
          <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-stone-400" />
            Regulamento / Descrição do Programa
          </label>
          <textarea
            rows={4}
            value={regrasFidelidade}
            onChange={(e) => setRegrasFidelidade(e.target.value)}
            placeholder="Descreva as regras para seus clientes..."
            className="w-full p-3.5 bg-stone-800/80 border border-stone-700 rounded-xl text-stone-200 text-sm placeholder-stone-500 focus:outline-none focus:border-orange-500 transition resize-none leading-relaxed"
          />
          <p className="text-xs text-stone-500">
            Este texto será exibido no modal do clube de fidelidade do cardápio online do cliente.
          </p>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 px-6 py-3 bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm rounded-xl shadow-lg transition disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {loading ? 'Salvando...' : 'Salvar Configurações de Fidelidade'}
        </button>
      </div>
    </form>
  );
};
