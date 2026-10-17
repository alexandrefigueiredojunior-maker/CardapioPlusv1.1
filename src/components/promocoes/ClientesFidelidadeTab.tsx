import React, { useState } from 'react';
import { Users, Search, Award, ShoppingBag, DollarSign, History, ArrowUpDown, RefreshCw, Info, CheckCircle2, AlertCircle } from 'lucide-react';
import { ClienteResumoFidelidade } from '../../types';
import { ExtratoClienteModal } from './ExtratoClienteModal';
import { reconcileAllClientsFidelity } from '../../lib/supabase';

interface ClientesFidelidadeTabProps {
  clientes: ClienteResumoFidelidade[];
  loading: boolean;
  restauranteId: string;
  onRefresh?: () => void;
}

export const ClientesFidelidadeTab: React.FC<ClientesFidelidadeTabProps> = ({
  clientes,
  loading,
  restauranteId,
  onRefresh,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'pontos' | 'pedidos' | 'gasto'>('pontos');
  const [selectedCliente, setSelectedCliente] = useState<ClienteResumoFidelidade | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconcileFeedback, setReconcileFeedback] = useState<string | null>(null);
  const [showInfoBanner, setShowInfoBanner] = useState(false);

  const handleSyncAllPoints = async () => {
    if (!restauranteId || isReconciling) return;
    setIsReconciling(true);
    setReconcileFeedback(null);
    try {
      const result = await reconcileAllClientsFidelity(restauranteId);
      if (result.totalPointsAdded > 0 || result.reconciledClientsCount > 0) {
        setReconcileFeedback(
          `Sincronização concluída: +${result.totalPointsAdded} pontos recuperados para ${result.reconciledClientsCount} clientes!`
        );
      } else {
        setReconcileFeedback('Todos os saldos de clientes já estão atualizados e sincronizados.');
      }
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setReconcileFeedback('Erro ao sincronizar pontos: ' + (err?.message || 'Tente novamente.'));
    } finally {
      setIsReconciling(false);
    }
  };

  const filteredClientes = clientes
    .filter(
      (c) =>
        c.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.telefone.includes(searchTerm)
    )
    .sort((a, b) => {
      if (sortBy === 'pontos') return b.pontos_saldo - a.pontos_saldo;
      if (sortBy === 'pedidos') return b.total_pedidos - a.total_pedidos;
      return b.total_gasto - a.total_gasto;
    });

  const totalClientes = clientes.length;
  const totalPontosAtivos = clientes.reduce((sum, c) => sum + (c.pontos_saldo || 0), 0);
  const totalGastoAcumulado = clientes.reduce((sum, c) => sum + (c.total_gasto || 0), 0);

  return (
    <div className="space-y-6">
      {/* Informative Requirements Guide */}
      <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 text-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-stone-200 font-bold">
            <Info className="w-4 h-4 text-orange-400" />
            <span>Requisitos para os Pontos Aparecerem para o Cliente</span>
          </div>
          <button
            type="button"
            onClick={() => setShowInfoBanner(!showInfoBanner)}
            className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
          >
            {showInfoBanner ? 'Ocultar Detalhes' : 'Ver Requisitos'}
          </button>
        </div>

        {showInfoBanner && (
          <div className="pt-2 border-t border-stone-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-stone-400">
            <div className="bg-stone-950/60 p-3 rounded-xl border border-stone-800 space-y-1">
              <span className="font-bold text-white text-xs block">1. Programa Ativo</span>
              <p className="text-[11px] leading-relaxed">
                Na aba <strong>Configurações</strong>, a opção <strong>"Ativar Programa de Pontos"</strong> precisa estar ligada.
              </p>
            </div>
            <div className="bg-stone-950/60 p-3 rounded-xl border border-stone-800 space-y-1">
              <span className="font-bold text-white text-xs block">2. WhatsApp no Pedido</span>
              <p className="text-[11px] leading-relaxed">
                O pedido deve conter o WhatsApp com DDD informado para vincular o saldo ao cliente.
              </p>
            </div>
            <div className="bg-stone-950/60 p-3 rounded-xl border border-stone-800 space-y-1">
              <span className="font-bold text-white text-xs block">3. Pedidos Válidos</span>
              <p className="text-[11px] leading-relaxed">
                Pontos são creditados a partir do subtotal (multiplicado por pontos por real). Pedidos cancelados são estornados.
              </p>
            </div>
            <div className="bg-stone-950/60 p-3 rounded-xl border border-stone-800 space-y-1">
              <span className="font-bold text-white text-xs block">4. Sincronização Automática</span>
              <p className="text-[11px] leading-relaxed">
                O sistema consolida tanto a coluna cadastral quanto o histórico real. Use o botão <strong>Sincronizar</strong> abaixo se houver pedidos anteriores não pontuados.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Clientes Cadastrados</p>
            <p className="text-2xl font-black text-white mt-1">{totalClientes}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Pontos em Circulação</p>
            <p className="text-2xl font-black text-amber-400 mt-1">{totalPontosAtivos} pts</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs text-stone-400 font-medium">Faturamento dos Clientes</p>
            <p className="text-2xl font-black text-emerald-400 mt-1">
              R$ {totalGastoAcumulado.toFixed(2).replace('.', ',')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Feedback de Sincronização */}
      {reconcileFeedback && (
        <div className="p-3.5 rounded-xl bg-stone-900 border border-orange-500/40 text-stone-200 text-xs flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{reconcileFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setReconcileFeedback(null)}
            className="text-stone-400 hover:text-white text-xs"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Filter, Search Bar and Sync Button */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome ou WhatsApp do cliente..."
            className="w-full pl-9 pr-4 py-2.5 bg-stone-900 border border-stone-800 rounded-xl text-xs text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isReconciling}
            onClick={handleSyncAllPoints}
            className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 active:bg-stone-600 disabled:opacity-50 text-stone-200 hover:text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-stone-700/80 shadow-xs"
            title="Recalcula e credita retroativamente pontos de pedidos anteriores de todos os clientes"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-400 ${isReconciling ? 'animate-spin' : ''}`} />
            <span>{isReconciling ? 'Sincronizando...' : 'Sincronizar Pontos'}</span>
          </button>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-4 h-4 text-stone-400" />
            <select
              value={sortBy}
              onChange={(e: any) => setSortBy(e.target.value)}
              className="px-3 py-2 bg-stone-900 border border-stone-800 rounded-xl text-xs text-stone-200 focus:outline-none focus:border-orange-500"
            >
              <option value="pontos">Maior Saldo de Pontos</option>
              <option value="pedidos">Mais Pedidos Feitos</option>
              <option value="gasto">Maior Valor Total Gasto</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table List */}
      {loading ? (
        <div className="p-12 text-center text-stone-400">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs">Carregando clientes e saldos...</p>
        </div>
      ) : filteredClientes.length === 0 ? (
        <div className="p-12 text-center bg-stone-900/50 border border-dashed border-stone-800 rounded-2xl">
          <Users className="w-10 h-10 text-stone-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-stone-300">Nenhum cliente encontrado</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Assim que novos pedidos forem realizados no cardápio, os clientes aparecerão aqui com seus saldos de pontos.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-stone-900 border border-stone-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-stone-400 border-b border-stone-800 bg-stone-950/40">
                <tr>
                  <th className="py-3 px-4 font-semibold">Cliente</th>
                  <th className="py-3 px-4 font-semibold">WhatsApp</th>
                  <th className="py-3 px-4 font-semibold text-center">Total de Pedidos</th>
                  <th className="py-3 px-4 font-semibold text-right">Total em Compras</th>
                  <th className="py-3 px-4 font-semibold text-right">Saldo de Pontos</th>
                  <th className="py-3 px-4 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/60">
                {filteredClientes.map((cliente) => (
                  <tr key={cliente.id} className="hover:bg-stone-800/40 transition">
                    <td className="py-3 px-4 font-medium text-white">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-stone-800 border border-stone-700 text-stone-300 flex items-center justify-center font-bold text-[10px]">
                          {cliente.nome.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span>{cliente.nome}</span>
                          {cliente.email && (
                            <span className="block text-[10px] text-stone-500">{cliente.email}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-stone-300">{cliente.telefone}</td>
                    <td className="py-3 px-4 text-center font-semibold text-white">
                      <span className="px-2.5 py-1 rounded-lg bg-stone-800/80 text-stone-300 border border-stone-700/50">
                        {cliente.total_pedidos} {cliente.total_pedidos === 1 ? 'pedido' : 'pedidos'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-400">
                      R$ {cliente.total_gasto.toFixed(2).replace('.', ',')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`px-3 py-1 rounded-lg font-black text-xs transition inline-block ${
                          cliente.pontos_saldo > 0
                            ? 'bg-orange-500/10 text-orange-400 border border-orange-500/30'
                            : 'bg-stone-800/80 text-stone-500 border border-stone-700/60'
                        }`}
                        title={cliente.pontos_saldo > 0 ? `Saldo atual: ${cliente.pontos_saldo} pontos` : 'Sem pontos acumulados ou pendente de sincronização'}
                      >
                        {cliente.pontos_saldo} pts
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => setSelectedCliente(cliente)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition text-xs font-semibold cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-orange-400" />
                        Ver Extrato
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Extrato Modal */}
      {selectedCliente && (
        <ExtratoClienteModal
          isOpen={Boolean(selectedCliente)}
          onClose={() => setSelectedCliente(null)}
          cliente={selectedCliente}
          restauranteId={restauranteId}
        />
      )}
    </div>
  );
};
