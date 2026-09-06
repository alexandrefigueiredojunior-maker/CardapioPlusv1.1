import React, { useState } from 'react';
import { Plus, Award, DollarSign, Percent, Gift, Truck, Edit2, Trash2, Power } from 'lucide-react';
import { RecompensaFidelidade } from '../../types';

interface RecompensasTabProps {
  recompensas: RecompensaFidelidade[];
  loading: boolean;
  onNewRecompensa: () => void;
  onEditRecompensa: (recompensa: RecompensaFidelidade) => void;
  onDeleteRecompensa: (recompensaId: string) => Promise<void>;
  onToggleStatus: (recompensaId: string, currentStatus: 'ativo' | 'inativo') => Promise<void>;
}

export const RecompensasTab: React.FC<RecompensasTabProps> = ({
  recompensas,
  loading,
  onNewRecompensa,
  onEditRecompensa,
  onDeleteRecompensa,
  onToggleStatus,
}) => {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const totalAtivas = recompensas.filter((r) => r.status === 'ativo').length;

  const handleDelete = async (recompensaId: string, titulo: string) => {
    if (window.confirm(`Tem certeza que deseja excluir a recompensa "${titulo}"?`)) {
      setDeletingId(recompensaId);
      try {
        await onDeleteRecompensa(recompensaId);
      } finally {
        setDeletingId(null);
      }
    }
  };

  const getTipoIcon = (tipo: string) => {
    switch (tipo) {
      case 'desconto_porcentagem':
        return <Percent className="w-5 h-5 text-sky-400" />;
      case 'frete_gratis':
        return <Truck className="w-5 h-5 text-amber-400" />;
      case 'produto_gratis':
        return <Gift className="w-5 h-5 text-purple-400" />;
      default:
        return <DollarSign className="w-5 h-5 text-emerald-400" />;
    }
  };

  const getTipoLabel = (tipo: string) => {
    switch (tipo) {
      case 'desconto_porcentagem':
        return 'Desconto em %';
      case 'frete_gratis':
        return 'Entrega Grátis';
      case 'produto_gratis':
        return 'Item Grátis';
      default:
        return 'Desconto em R$';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Cards & Action */}
      <div className="flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-orange-500" />
            Catálogo de Recompensas
          </h3>
          <p className="text-xs text-stone-400 mt-0.5">
            Defina prêmios e cupons que seus clientes podem resgatar usando pontos acumulados
          </p>
        </div>

        <button
          type="button"
          onClick={onNewRecompensa}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nova Recompensa
        </button>
      </div>

      {/* Recompensas Grid */}
      {loading ? (
        <div className="p-12 text-center text-stone-400">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs">Carregando recompensas...</p>
        </div>
      ) : recompensas.length === 0 ? (
        <div className="p-12 text-center bg-stone-900/50 border border-dashed border-stone-800 rounded-2xl">
          <Award className="w-10 h-10 text-stone-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-stone-300">Nenhuma recompensa cadastrada</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Crie opções de resgate por pontos como R$ 10 OFF, 15% OFF ou Entrega Grátis.
          </p>
          <button
            type="button"
            onClick={onNewRecompensa}
            className="mt-4 px-4 py-2 bg-stone-800 hover:bg-stone-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer inline-flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            Criar Primeira Recompensa
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {recompensas.map((rec) => (
            <div
              key={rec.id}
              className={`p-5 rounded-2xl border transition relative flex flex-col justify-between ${
                rec.status === 'ativo'
                  ? 'bg-stone-900 border-stone-800 hover:border-stone-700'
                  : 'bg-stone-900/40 border-stone-800/40 opacity-75'
              }`}
            >
              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700/60 flex items-center justify-center flex-shrink-0">
                      {getTipoIcon(rec.tipo)}
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                        {getTipoLabel(rec.tipo)}
                      </span>
                      <span className="text-xs font-black text-orange-400">
                        {rec.pontos_necessarios} PONTOS
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        rec.status === 'ativo'
                          ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {rec.status === 'ativo' ? 'ATIVA' : 'INATIVA'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onToggleStatus(rec.id, rec.status === 'ativo' ? 'inativo' : 'ativo')
                      }
                      title={rec.status === 'ativo' ? 'Desativar recompensa' : 'Ativar recompensa'}
                      className={`p-1 rounded-md transition ${
                        rec.status === 'ativo'
                          ? 'text-emerald-400 hover:bg-emerald-500/10'
                          : 'text-stone-500 hover:bg-stone-800'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Title & Description */}
                <h4 className="text-base font-bold text-white mb-1">{rec.titulo}</h4>
                {rec.descricao && (
                  <p className="text-xs text-stone-400 line-clamp-2 mb-4">{rec.descricao}</p>
                )}

                {/* Value Pill */}
                {rec.valor_desconto > 0 && (
                  <div className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800/80 mb-4 flex items-center justify-between text-xs">
                    <span className="text-stone-400 font-medium">Benefício:</span>
                    <span className="font-extrabold text-emerald-400">
                      {rec.tipo === 'desconto_porcentagem'
                        ? `${rec.valor_desconto}% de desconto`
                        : `R$ ${rec.valor_desconto.toFixed(2).replace('.', ',')} de desconto`}
                    </span>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 border-t border-stone-800 pt-3 mt-4">
                <button
                  type="button"
                  onClick={() => onEditRecompensa(rec)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition"
                  title="Editar recompensa"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(rec.id, rec.titulo)}
                  disabled={deletingId === rec.id}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-stone-800 transition disabled:opacity-50"
                  title="Excluir recompensa"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
