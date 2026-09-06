import React, { useState } from 'react';
import { Plus, Sparkles, Target, DollarSign, Calendar, Edit2, Trash2, Power, Users, Trophy } from 'lucide-react';
import { PromocaoAcumulo, PromocaoProgressoCliente } from '../../types';

interface PromocoesTabProps {
  promocoes: PromocaoAcumulo[];
  progressoClientes: PromocaoProgressoCliente[];
  loading: boolean;
  onNewPromocao: () => void;
  onEditPromocao: (promocao: PromocaoAcumulo) => void;
  onDeletePromocao: (promocaoId: string) => Promise<void>;
  onToggleStatus: (promocaoId: string, currentStatus: 'ativo' | 'pausado' | 'encerrado') => Promise<void>;
}

export const PromocoesTab: React.FC<PromocoesTabProps> = ({
  promocoes,
  progressoClientes,
  loading,
  onNewPromocao,
  onEditPromocao,
  onDeletePromocao,
  onToggleStatus,
}) => {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedPromocaoId, setSelectedPromocaoId] = useState<string | null>(null);

  const totalAtivas = promocoes.filter((p) => p.status === 'ativo').length;
  const totalClientesParticipando = progressoClientes.length;
  const totalBeneficiosDisponiveis = progressoClientes.reduce((sum, p) => sum + (p.beneficio_disponivel || 0), 0);

  const handleDelete = async (promocaoId: string, nome: string) => {
    if (window.confirm(`Tem certeza que deseja excluir a promoção "${nome}"?`)) {
      setDeletingId(promocaoId);
      try {
        await onDeletePromocao(promocaoId);
      } finally {
        setDeletingId(null);
      }
    }
  };

  const getFilteredProgresso = () => {
    if (!selectedPromocaoId) return progressoClientes;
    return progressoClientes.filter((p) => p.promocao_id === selectedPromocaoId);
  };

  return (
    <div className="space-y-6">
      {/* Header Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Campanhas Ativas</p>
            <p className="text-2xl font-black text-white mt-1">{totalAtivas}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Clientes Acumulando</p>
            <p className="text-2xl font-black text-sky-400 mt-1">{totalClientesParticipando}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Descontos a Resgatar</p>
            <p className="text-2xl font-black text-emerald-400 mt-1">
              R$ {totalBeneficiosDisponiveis.toFixed(2).replace('.', ',')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <Trophy className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-white">Promoções de Acúmulo</h3>
          <p className="text-xs text-stone-400">
            Regras de &quot;Acumule R$ X e Ganhe R$ Y&quot; rastreadas automaticamente nos pedidos dos clientes
          </p>
        </div>

        <button
          type="button"
          onClick={onNewPromocao}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nova Promoção
        </button>
      </div>

      {/* Promocoes Grid */}
      {loading ? (
        <div className="p-12 text-center text-stone-400">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs">Carregando promoções...</p>
        </div>
      ) : promocoes.length === 0 ? (
        <div className="p-12 text-center bg-stone-900/50 border border-dashed border-stone-800 rounded-2xl">
          <Sparkles className="w-10 h-10 text-stone-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-stone-300">Nenhuma promoção de acúmulo ativa</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Crie sua primeira campanha para recompensar clientes fiéis que compram com frequência.
          </p>
          <button
            type="button"
            onClick={onNewPromocao}
            className="mt-4 px-4 py-2 bg-stone-800 hover:bg-stone-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer inline-flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            Criar Promoção de Acúmulo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {promocoes.map((promocao) => {
            const progressoDestaPromocao = progressoClientes.filter((p) => p.promocao_id === promocao.id);
            const atingiramMeta = progressoDestaPromocao.filter((p) => p.valor_acumulado >= promocao.valor_meta).length;

            return (
              <div
                key={promocao.id}
                className={`p-5 rounded-2xl border transition relative flex flex-col justify-between ${
                  promocao.status === 'ativo'
                    ? 'bg-stone-900 border-stone-800 hover:border-stone-700'
                    : 'bg-stone-900/40 border-stone-800/40 opacity-75'
                }`}
              >
                <div>
                  {/* Top Status */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                        promocao.status === 'ativo'
                          ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60'
                          : promocao.status === 'pausado'
                          ? 'bg-amber-950/60 text-amber-400 border border-amber-800/60'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {promocao.status === 'ativo' ? 'EM ANDAMENTO' : promocao.status === 'pausado' ? 'PAUSADA' : 'ENCERRADA'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onToggleStatus(
                          promocao.id,
                          promocao.status === 'ativo' ? 'pausado' : 'ativo'
                        )
                      }
                      title={promocao.status === 'ativo' ? 'Pausar promoção' : 'Ativar promoção'}
                      className={`p-1 rounded-md transition ${
                        promocao.status === 'ativo'
                          ? 'text-emerald-400 hover:bg-emerald-500/10'
                          : 'text-stone-500 hover:bg-stone-800'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Title & Description */}
                  <h4 className="text-base font-bold text-white mb-1">{promocao.nome}</h4>
                  {promocao.descricao && (
                    <p className="text-xs text-stone-400 line-clamp-2 mb-4">{promocao.descricao}</p>
                  )}

                  {/* Highlight Values */}
                  <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-stone-950/60 border border-stone-800/80 mb-4">
                    <div>
                      <span className="text-[10px] text-stone-400 uppercase font-semibold flex items-center gap-1">
                        <Target className="w-3 h-3 text-amber-500" />
                        Meta de Compras
                      </span>
                      <p className="text-sm font-extrabold text-white mt-0.5">
                        R$ {promocao.valor_meta.toFixed(2).replace('.', ',')}
                      </p>
                    </div>

                    <div>
                      <span className="text-[10px] text-stone-400 uppercase font-semibold flex items-center gap-1">
                        <DollarSign className="w-3 h-3 text-emerald-500" />
                        Desconto
                      </span>
                      <p className="text-sm font-extrabold text-emerald-400 mt-0.5">
                        R$ {promocao.valor_beneficio.toFixed(2).replace('.', ',')} OFF
                      </p>
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="space-y-1.5 text-xs text-stone-400">
                    <div className="flex items-center justify-between">
                      <span>Participantes ativos:</span>
                      <span className="font-semibold text-stone-200">{progressoDestaPromocao.length} clientes</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Metas atingidas:</span>
                      <span className="font-semibold text-emerald-400">{atingiramMeta} clientes</span>
                    </div>

                    {(promocao.data_inicio || promocao.data_fim) && (
                      <div className="flex items-center justify-between pt-1 text-[11px]">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-stone-500" />
                          Vigência:
                        </span>
                        <span className="text-stone-300">
                          {promocao.data_inicio ? new Date(promocao.data_inicio).toLocaleDateString('pt-BR') : 'Início imediato'}
                          {' até '}
                          {promocao.data_fim ? new Date(promocao.data_fim).toLocaleDateString('pt-BR') : 'Tempo indeterminado'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-between gap-2 border-t border-stone-800 pt-3 mt-4">
                  <button
                    type="button"
                    onClick={() => setSelectedPromocaoId(selectedPromocaoId === promocao.id ? null : promocao.id)}
                    className="text-xs text-orange-400 hover:text-orange-300 font-semibold"
                  >
                    {selectedPromocaoId === promocao.id ? 'Fechar Progresso' : 'Ver Progresso'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditPromocao(promocao)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition"
                      title="Editar promoção"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(promocao.id, promocao.nome)}
                      disabled={deletingId === promocao.id}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-stone-800 transition disabled:opacity-50"
                      title="Excluir promoção"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tabela de Progresso de Clientes */}
      {progressoClientes.length > 0 && (
        <div className="p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-500" />
                Progresso dos Clientes nas Promoções
              </h4>
              <p className="text-xs text-stone-400">
                Acompanhe em tempo real quanto cada cliente já acumulou em compras
              </p>
            </div>

            {selectedPromocaoId && (
              <button
                type="button"
                onClick={() => setSelectedPromocaoId(null)}
                className="text-xs px-2.5 py-1 rounded-lg bg-stone-800 text-stone-300 hover:text-white"
              >
                Limpar Filtro
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-stone-400 border-b border-stone-800 bg-stone-950/40">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Cliente</th>
                  <th className="py-2.5 px-3 font-semibold">Telefone</th>
                  <th className="py-2.5 px-3 font-semibold">Campanha</th>
                  <th className="py-2.5 px-3 font-semibold">Valor Acumulado</th>
                  <th className="py-2.5 px-3 font-semibold">Progresso</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Desconto Disponível</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/60">
                {getFilteredProgresso().map((prog) => {
                  const meta = prog.promocao?.valor_meta || 100;
                  const percent = Math.min(100, Math.round((prog.valor_acumulado / meta) * 100));

                  return (
                    <tr key={prog.id} className="hover:bg-stone-800/40 transition">
                      <td className="py-2.5 px-3 font-medium text-white">
                        {prog.cliente?.nome || 'Cliente'}
                      </td>
                      <td className="py-2.5 px-3 text-stone-400">{prog.cliente?.telefone || '—'}</td>
                      <td className="py-2.5 px-3 text-stone-300 font-medium">
                        {prog.promocao?.nome || 'Campanha de Acúmulo'}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-white">
                        R$ {prog.valor_acumulado.toFixed(2).replace('.', ',')} / R${' '}
                        {meta.toFixed(2).replace('.', ',')}
                      </td>
                      <td className="py-2.5 px-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                percent >= 100 ? 'bg-emerald-500' : 'bg-orange-500'
                              }`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-bold text-stone-300">{percent}%</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {prog.beneficio_disponivel > 0 ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/60">
                            R$ {prog.beneficio_disponivel.toFixed(2).replace('.', ',')} DISPONÍVEL
                          </span>
                        ) : (
                          <span className="text-stone-500 text-[11px]">Em progresso</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
