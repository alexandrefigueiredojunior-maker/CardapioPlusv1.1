import React, { useState, useEffect } from 'react';
import { X, Award, AlertCircle, DollarSign, Percent, Gift, Truck } from 'lucide-react';
import { RecompensaFidelidade } from '../../types';

interface RecompensaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (recompensaData: any) => Promise<void>;
  recompensaToEdit?: RecompensaFidelidade | null;
}

export const RecompensaModal: React.FC<RecompensaModalProps> = ({
  isOpen,
  onClose,
  onSave,
  recompensaToEdit,
}) => {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [pontosNecessarios, setPontosNecessarios] = useState<string>('100');
  const [tipo, setTipo] = useState<'desconto_reais' | 'desconto_porcentagem' | 'produto_gratis' | 'frete_gratis'>('desconto_reais');
  const [valorDesconto, setValorDesconto] = useState<string>('10');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (recompensaToEdit) {
        setTitulo(recompensaToEdit.titulo || '');
        setDescricao(recompensaToEdit.descricao || '');
        setPontosNecessarios(String(recompensaToEdit.pontos_necessarios || '100'));
        setTipo(recompensaToEdit.tipo || 'desconto_reais');
        setValorDesconto(String(recompensaToEdit.valor_desconto || '0'));
        setStatus(recompensaToEdit.status || 'ativo');
      } else {
        setTitulo('');
        setDescricao('');
        setPontosNecessarios('100');
        setTipo('desconto_reais');
        setValorDesconto('10');
        setStatus('ativo');
      }
      setError(null);
    }
  }, [isOpen, recompensaToEdit]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitulo = titulo.trim();
    if (!cleanTitulo) {
      setError('Informe o título da recompensa.');
      return;
    }

    const numPontos = Number(pontosNecessarios);
    if (isNaN(numPontos) || numPontos <= 0) {
      setError('Informe uma quantidade de pontos válida maior que zero.');
      return;
    }

    let numDesconto = Number(valorDesconto.replace(',', '.')) || 0;
    if (tipo === 'desconto_reais' && numDesconto <= 0) {
      setError('Informe o valor em reais do desconto.');
      return;
    }

    if (tipo === 'desconto_porcentagem' && (numDesconto <= 0 || numDesconto > 100)) {
      setError('A porcentagem de desconto deve estar entre 1% e 100%.');
      return;
    }

    setLoading(true);
    try {
      await onSave({
        titulo: cleanTitulo,
        descricao: descricao.trim() || null,
        pontos_necessarios: numPontos,
        tipo,
        valor_desconto: numDesconto,
        status,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar recompensa.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-stone-900 border border-stone-800 w-full max-w-xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-stone-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {recompensaToEdit ? 'Editar Recompensa' : 'Nova Recompensa de Fidelidade'}
              </h2>
              <p className="text-xs text-stone-400">
                Prêmios e cupons que os clientes podem resgatar usando pontos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Título e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Título da Recompensa *
              </label>
              <input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: R$ 15 de Desconto no Pedido"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-medium placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Status
              </label>
              <select
                value={status}
                onChange={(e: any) => setStatus(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white focus:outline-none focus:border-orange-500 transition text-sm"
              >
                <option value="ativo">Ativa</option>
                <option value="inativo">Inativa</option>
              </select>
            </div>
          </div>

          {/* Tipo de Recompensa */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
              Tipo do Benefício
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTipo('desconto_reais');
                  if (!valorDesconto || valorDesconto === '0') setValorDesconto('10');
                }}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition ${
                  tipo === 'desconto_reais'
                    ? 'bg-orange-600 border-orange-500 text-white font-semibold'
                    : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                }`}
              >
                <DollarSign className="w-5 h-5 mb-1 text-emerald-400" />
                <span className="text-xs">Desconto (R$)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTipo('desconto_porcentagem');
                  if (!valorDesconto || valorDesconto === '0') setValorDesconto('10');
                }}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition ${
                  tipo === 'desconto_porcentagem'
                    ? 'bg-orange-600 border-orange-500 text-white font-semibold'
                    : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                }`}
              >
                <Percent className="w-5 h-5 mb-1 text-sky-400" />
                <span className="text-xs">Desconto (%)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTipo('frete_gratis');
                  setValorDesconto('0');
                }}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition ${
                  tipo === 'frete_gratis'
                    ? 'bg-orange-600 border-orange-500 text-white font-semibold'
                    : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                }`}
              >
                <Truck className="w-5 h-5 mb-1 text-amber-400" />
                <span className="text-xs">Entrega Grátis</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTipo('produto_gratis');
                  setValorDesconto('0');
                }}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition ${
                  tipo === 'produto_gratis'
                    ? 'bg-orange-600 border-orange-500 text-white font-semibold'
                    : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                }`}
              >
                <Gift className="w-5 h-5 mb-1 text-purple-400" />
                <span className="text-xs">Item Grátis</span>
              </button>
            </div>
          </div>

          {/* Pontos Necessários e Valor do Desconto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-950/40 border border-stone-800/80">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Pontos Necessários *
              </label>
              <input
                type="number"
                min="1"
                required
                value={pontosNecessarios}
                onChange={(e) => setPontosNecessarios(e.target.value)}
                placeholder="100"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-bold text-base placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
              <p className="text-[11px] text-stone-400">Pontos que serão debitados do saldo do cliente</p>
            </div>

            {(tipo === 'desconto_reais' || tipo === 'desconto_porcentagem') && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                  Valor do Desconto {tipo === 'desconto_reais' ? '(R$)' : '(%)'} *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={valorDesconto}
                  onChange={(e) => setValorDesconto(e.target.value)}
                  placeholder={tipo === 'desconto_reais' ? '15.00' : '10'}
                  className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-emerald-400 font-bold text-base placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
                />
              </div>
            )}
          </div>

          {/* Descrição */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
              Descrição / Detalhes (Opcional)
            </label>
            <textarea
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: Válido para qualquer pedido acima de R$ 30"
              className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm resize-none"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-stone-800 bg-stone-950/40">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-stone-400 hover:text-white rounded-xl hover:bg-stone-800 transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-5 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Salvando...' : recompensaToEdit ? 'Atualizar Recompensa' : 'Criar Recompensa'}
          </button>
        </div>
      </div>
    </div>
  );
};
