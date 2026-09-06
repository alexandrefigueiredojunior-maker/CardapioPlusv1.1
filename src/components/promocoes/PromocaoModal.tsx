import React, { useState, useEffect } from 'react';
import { X, Sparkles, AlertCircle, Calendar, DollarSign, Target } from 'lucide-react';
import { PromocaoAcumulo } from '../../types';

interface PromocaoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (promocaoData: any) => Promise<void>;
  promocaoToEdit?: PromocaoAcumulo | null;
}

export const PromocaoModal: React.FC<PromocaoModalProps> = ({
  isOpen,
  onClose,
  onSave,
  promocaoToEdit,
}) => {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [valorMeta, setValorMeta] = useState<string>('100');
  const [valorBeneficio, setValorBeneficio] = useState<string>('10');
  const [dataInicio, setDataInicio] = useState<string>('');
  const [dataFim, setDataFim] = useState<string>('');
  const [status, setStatus] = useState<'ativo' | 'pausado' | 'encerrado'>('ativo');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (promocaoToEdit) {
        setNome(promocaoToEdit.nome || '');
        setDescricao(promocaoToEdit.descricao || '');
        setValorMeta(String(promocaoToEdit.valor_meta || '100'));
        setValorBeneficio(String(promocaoToEdit.valor_beneficio || '10'));
        setDataInicio(promocaoToEdit.data_inicio ? promocaoToEdit.data_inicio.slice(0, 10) : '');
        setDataFim(promocaoToEdit.data_fim ? promocaoToEdit.data_fim.slice(0, 10) : '');
        setStatus(promocaoToEdit.status || 'ativo');
      } else {
        setNome('');
        setDescricao('');
        setValorMeta('100');
        setValorBeneficio('10');
        setDataInicio('');
        setDataFim('');
        setStatus('ativo');
      }
      setError(null);
    }
  }, [isOpen, promocaoToEdit]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanNome = nome.trim();
    if (!cleanNome) {
      setError('Informe o título da promoção.');
      return;
    }

    const numMeta = Number(valorMeta.replace(',', '.'));
    if (isNaN(numMeta) || numMeta <= 0) {
      setError('O valor da meta de acúmulo deve ser maior que zero.');
      return;
    }

    const numBeneficio = Number(valorBeneficio.replace(',', '.'));
    if (isNaN(numBeneficio) || numBeneficio <= 0) {
      setError('O valor do benefício de desconto deve ser maior que zero.');
      return;
    }

    if (numBeneficio >= numMeta) {
      setError('O valor do benefício deve ser menor que a meta de compras.');
      return;
    }

    setLoading(true);
    try {
      await onSave({
        nome: cleanNome,
        descricao: descricao.trim() || null,
        valor_meta: numMeta,
        valor_beneficio: numBeneficio,
        data_inicio: dataInicio ? new Date(`${dataInicio}T00:00:00`).toISOString() : null,
        data_fim: dataFim ? new Date(`${dataFim}T23:59:59`).toISOString() : null,
        status,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar promoção.');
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
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {promocaoToEdit ? 'Editar Promoção de Acúmulo' : 'Nova Promoção de Acúmulo'}
              </h2>
              <p className="text-xs text-stone-400">
                Incentive compras recorrentes com acúmulo de valor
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

          {/* Nome e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Título da Promoção *
              </label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Acumule R$ 150 e ganhe R$ 15 OFF"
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
                <option value="pausado">Pausada</option>
                <option value="encerrado">Encerrada</option>
              </select>
            </div>
          </div>

          {/* Descrição */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
              Descrição / Como Funciona (Opcional)
            </label>
            <textarea
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: Todas as suas compras finalizadas são somadas. Ao atingir a meta, um cupom de desconto é liberado para seu próximo pedido!"
              className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm resize-none"
            />
          </div>

          {/* Meta de Acúmulo e Benefício */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-950/40 border border-stone-800/80">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-amber-500" />
                Meta de Compras (R$) *
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={valorMeta}
                onChange={(e) => setValorMeta(e.target.value)}
                placeholder="100.00"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-bold text-base placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
              <p className="text-[11px] text-stone-400">Total que o cliente precisa gastar</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                Desconto Concedido (R$) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={valorBeneficio}
                onChange={(e) => setValorBeneficio(e.target.value)}
                placeholder="10.00"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-emerald-400 font-bold text-base placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
              <p className="text-[11px] text-stone-400">Desconto aplicado após atingir a meta</p>
            </div>
          </div>

          {/* Período de Vigência */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-stone-400" />
                Data de Início (Opcional)
              </label>
              <input
                type="date"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-stone-400" />
                Data de Término (Opcional)
              </label>
              <input
                type="date"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>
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
            {loading ? 'Salvando...' : promocaoToEdit ? 'Atualizar Promoção' : 'Criar Promoção'}
          </button>
        </div>
      </div>
    </div>
  );
};
