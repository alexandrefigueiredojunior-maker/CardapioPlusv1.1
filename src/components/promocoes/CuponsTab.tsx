import React, { useState } from 'react';
import { Plus, Tag, Search, Edit2, Trash2, Power, Eye, EyeOff, Calendar, Users, CheckCircle2, XCircle } from 'lucide-react';
import { Cupom, ClienteResumoFidelidade } from '../../types';

interface CuponsTabProps {
  cupons: Cupom[];
  clientes: ClienteResumoFidelidade[];
  loading: boolean;
  onNewCupom: () => void;
  onEditCupom: (cupom: Cupom) => void;
  onDeleteCupom: (cupomId: string) => Promise<void>;
  onToggleStatus: (cupomId: string, currentStatus: 'ativo' | 'inativo') => Promise<void>;
}

export const CuponsTab: React.FC<CuponsTabProps> = ({
  cupons,
  clientes,
  loading,
  onNewCupom,
  onEditCupom,
  onDeleteCupom,
  onToggleStatus,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'ativo' | 'inativo'>('todos');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredCupons = cupons.filter((c) => {
    const matchesSearch =
      c.codigo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.descricao && c.descricao.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStatus = statusFilter === 'todos' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalAtivos = cupons.filter((c) => c.status === 'ativo').length;
  const totalUsos = cupons.reduce((sum, c) => sum + (c.usos_count || 0), 0);
  const totalPublicos = cupons.filter((c) => c.visivel_no_cardapio && c.status === 'ativo').length;

  const handleDelete = async (cupomId: string, codigo: string) => {
    if (window.confirm(`Tem certeza que deseja excluir o cupom "${codigo}"?`)) {
      setDeletingId(cupomId);
      try {
        await onDeleteCupom(cupomId);
      } finally {
        setDeletingId(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Cards & Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Cupons Ativos</p>
            <p className="text-2xl font-black text-white mt-1">{totalAtivos}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
            <Tag className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Total de Usos</p>
            <p className="text-2xl font-black text-emerald-400 mt-1">{totalUsos}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Visíveis no Cardápio</p>
            <p className="text-2xl font-black text-sky-400 mt-1">{totalPublicos}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
            <Eye className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código ou descrição..."
              className="w-full pl-9 pr-4 py-2.5 bg-stone-900 border border-stone-800 rounded-xl text-xs text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 bg-stone-900 border border-stone-800 rounded-xl text-xs text-stone-300 focus:outline-none focus:border-orange-500 transition"
          >
            <option value="todos">Todos os Status</option>
            <option value="ativo">Apenas Ativos</option>
            <option value="inativo">Apenas Inativos</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onNewCupom}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo Cupom
        </button>
      </div>

      {/* Cupons List */}
      {loading ? (
        <div className="p-12 text-center text-stone-400">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs">Carregando cupons...</p>
        </div>
      ) : filteredCupons.length === 0 ? (
        <div className="p-12 text-center bg-stone-900/50 border border-dashed border-stone-800 rounded-2xl">
          <Tag className="w-10 h-10 text-stone-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-stone-300">Nenhum cupom cadastrado</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Crie cupons com descontos fixos ou percentuais para atrair e fidelizar seus clientes.
          </p>
          <button
            type="button"
            onClick={onNewCupom}
            className="mt-4 px-4 py-2 bg-stone-800 hover:bg-stone-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer inline-flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            Criar Primeiro Cupom
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCupons.map((cupom) => {
            const isExpirado = cupom.valido_ate ? new Date(cupom.valido_ate) < new Date() : false;
            const isElegivelRestrito = cupom.clientes_elegiveis && cupom.clientes_elegiveis.length > 0;

            return (
              <div
                key={cupom.id}
                className={`p-5 rounded-2xl border transition relative flex flex-col justify-between ${
                  cupom.status === 'ativo' && !isExpirado
                    ? 'bg-stone-900 border-stone-800 hover:border-stone-700'
                    : 'bg-stone-900/40 border-stone-800/40 opacity-75'
                }`}
              >
                <div>
                  {/* Top Bar */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="px-3 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg text-orange-400 font-mono font-bold text-sm tracking-wider">
                        {cupom.codigo}
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleStatus(cupom.id, cupom.status)}
                        title={cupom.status === 'ativo' ? 'Desativar cupom' : 'Ativar cupom'}
                        className={`p-1 rounded-md transition ${
                          cupom.status === 'ativo'
                            ? 'text-emerald-400 hover:bg-emerald-500/10'
                            : 'text-stone-500 hover:bg-stone-800'
                        }`}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {isExpirado ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-950/60 text-red-400 border border-red-800/60">
                          EXPIRADO
                        </span>
                      ) : cupom.status === 'ativo' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950/60 text-emerald-400 border border-emerald-800/60">
                          ATIVO
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-800 text-stone-400">
                          INATIVO
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Valor do Desconto */}
                  <div className="mb-3">
                    <div className="text-xl font-extrabold text-white">
                      {cupom.tipo_desconto === 'porcentagem'
                        ? `${cupom.valor_desconto}% OFF`
                        : `R$ ${cupom.valor_desconto.toFixed(2).replace('.', ',')} OFF`}
                    </div>
                    {cupom.descricao && (
                      <p className="text-xs text-stone-400 mt-0.5">{cupom.descricao}</p>
                    )}
                  </div>

                  {/* Badges & Rules */}
                  <div className="space-y-1.5 text-[11px] text-stone-400 border-t border-stone-800/80 pt-3 mb-4">
                    {cupom.valor_minimo_pedido > 0 && (
                      <div className="flex items-center justify-between">
                        <span>Pedido mínimo:</span>
                        <span className="font-semibold text-stone-300">
                          R$ {cupom.valor_minimo_pedido.toFixed(2).replace('.', ',')}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span>Usos realizados:</span>
                      <span className="font-semibold text-stone-300">
                        {cupom.usos_count || 0}
                        {cupom.limite_uso_total ? ` / ${cupom.limite_uso_total}` : ' (Sem limite total)'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span>Por cliente:</span>
                      <span className="font-semibold text-stone-300">
                        {cupom.limite_uso_por_cliente} {cupom.limite_uso_por_cliente === 1 ? 'uso' : 'usos'}
                      </span>
                    </div>

                    {cupom.valido_ate && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-stone-500" />
                          Válido até:
                        </span>
                        <span className="font-semibold text-stone-300">
                          {new Date(cupom.valido_ate).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <span className="flex items-center gap-1">
                        {cupom.visivel_no_cardapio ? (
                          <Eye className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <EyeOff className="w-3 h-3 text-stone-500" />
                        )}
                        Exibição:
                      </span>
                      <span className={`font-semibold ${cupom.visivel_no_cardapio ? 'text-emerald-400' : 'text-stone-400'}`}>
                        {cupom.visivel_no_cardapio ? 'Visível no cardápio' : 'Oculto (Secreto)'}
                      </span>
                    </div>

                    {isElegivelRestrito && (
                      <div className="flex items-center justify-between pt-1 text-orange-400">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          Público:
                        </span>
                        <span className="font-semibold">
                          Exclusivo ({cupom.clientes_elegiveis?.length} clientes)
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-end gap-2 border-t border-stone-800 pt-3">
                  <button
                    type="button"
                    onClick={() => onEditCupom(cupom)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition"
                    title="Editar cupom"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(cupom.id, cupom.codigo)}
                    disabled={deletingId === cupom.id}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-stone-800 transition disabled:opacity-50"
                    title="Excluir cupom"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
