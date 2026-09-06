import React, { useEffect, useState } from 'react';
import { X, Award, ArrowDownLeft, ArrowUpRight, Clock, ShoppingBag, Gift, RotateCcw } from 'lucide-react';
import { ClienteResumoFidelidade, PontosHistorico } from '../../types';
import { fetchCustomerPontosHistorico } from '../../lib/supabase';

interface ExtratoClienteModalProps {
  isOpen: boolean;
  onClose: () => void;
  cliente: ClienteResumoFidelidade | null;
  restauranteId: string;
}

export const ExtratoClienteModal: React.FC<ExtratoClienteModalProps> = ({
  isOpen,
  onClose,
  cliente,
  restauranteId,
}) => {
  const [extrato, setExtrato] = useState<PontosHistorico[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen && cliente && restauranteId) {
      setLoading(true);
      fetchCustomerPontosHistorico(restauranteId, cliente.id)
        .then((data) => setExtrato(data))
        .catch((err) => console.error('Erro ao buscar extrato:', err))
        .finally(() => setLoading(false));
    }
  }, [isOpen, cliente, restauranteId]);

  if (!isOpen || !cliente) return null;

  const getTipoInfo = (tipo: string) => {
    switch (tipo) {
      case 'ganho_pedido':
      case 'credito_pedido':
        return {
          label: 'Pontos por Pedido',
          icon: <ArrowUpRight className="w-4 h-4 text-emerald-400" />,
          badgeClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60',
        };
      case 'bonus_boas_vindas':
      case 'bonus_manual':
        return {
          label: 'Bônus de Cadastro',
          icon: <Gift className="w-4 h-4 text-purple-400" />,
          badgeClass: 'bg-purple-950/60 text-purple-400 border border-purple-800/60',
        };
      case 'resgate_recompensa':
        return {
          label: 'Resgate de Recompensa',
          icon: <ArrowDownLeft className="w-4 h-4 text-orange-400" />,
          badgeClass: 'bg-orange-950/60 text-orange-400 border border-orange-800/60',
        };
      case 'estorno_cancelamento':
        return {
          label: 'Estorno de Cancelamento',
          icon: <RotateCcw className="w-4 h-4 text-red-400" />,
          badgeClass: 'bg-red-950/60 text-red-400 border border-red-800/60',
        };
      default:
        return {
          label: 'Ajuste de Pontos',
          icon: <Clock className="w-4 h-4 text-stone-400" />,
          badgeClass: 'bg-stone-800 text-stone-300',
        };
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-stone-900 border border-stone-800 w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-stone-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Extrato de Pontos de Fidelidade</h2>
              <p className="text-xs text-stone-400">
                Histórico completo de acúmulo e resgates de {cliente.nome}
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

        {/* Cliente Summary Bar */}
        <div className="grid grid-cols-3 gap-2 px-6 py-4 bg-stone-950/60 border-b border-stone-800/80 text-center">
          <div className="p-2 rounded-xl bg-stone-900/80 border border-stone-800">
            <p className="text-[11px] text-stone-400">Saldo Atual</p>
            <p className="text-lg font-black text-orange-400 mt-0.5">{cliente.pontos_saldo} pts</p>
          </div>
          <div className="p-2 rounded-xl bg-stone-900/80 border border-stone-800">
            <p className="text-[11px] text-stone-400">Total de Pedidos</p>
            <p className="text-lg font-black text-white mt-0.5">{cliente.total_pedidos}</p>
          </div>
          <div className="p-2 rounded-xl bg-stone-900/80 border border-stone-800">
            <p className="text-[11px] text-stone-400">Total Gasto</p>
            <p className="text-lg font-black text-emerald-400 mt-0.5">
              R$ {cliente.total_gasto.toFixed(2).replace('.', ',')}
            </p>
          </div>
        </div>

        {/* Body Extrato Timeline */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="p-12 text-center text-stone-400">
              <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs">Buscando histórico de pontos...</p>
            </div>
          ) : extrato.length === 0 ? (
            <div className="p-10 text-center bg-stone-900/50 border border-dashed border-stone-800 rounded-2xl">
              <Clock className="w-8 h-8 text-stone-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-stone-300">Nenhuma movimentação registrada</p>
              <p className="text-xs text-stone-500 mt-1">
                Os pontos acumulados a cada pedido confirmado aparecerão detalhados aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {extrato.map((item) => {
                const info = getTipoInfo(item.tipo);
                const isPositive = item.pontos > 0;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-stone-900 border border-stone-800/80 flex items-center justify-between gap-3 hover:border-stone-700 transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-stone-800 border border-stone-700/60 flex items-center justify-center flex-shrink-0">
                        {info.icon}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${info.badgeClass}`}>
                            {info.label}
                          </span>
                          {item.codigo_pedido && (
                            <span className="text-[11px] font-mono font-semibold text-stone-400 flex items-center gap-1">
                              <ShoppingBag className="w-3 h-3" />
                              {item.codigo_pedido}
                            </span>
                          )}
                        </div>
                        {item.descricao && (
                          <p className="text-xs text-stone-300 mt-1">{item.descricao}</p>
                        )}
                        <span className="text-[10px] text-stone-500 block mt-0.5">
                          {new Date(item.created_at).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <span
                        className={`text-sm font-black ${
                          isPositive ? 'text-emerald-400' : 'text-orange-400'
                        }`}
                      >
                        {isPositive ? `+${item.pontos}` : item.pontos} pts
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-stone-800 bg-stone-950/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
          >
            Fechar Extrato
          </button>
        </div>
      </div>
    </div>
  );
};
