import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  TrendingUp,
  DollarSign,
  ShoppingBag,
  UserCheck,
  UserPlus,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Phone,
  Calendar,
  Clock,
  ArrowUpDown,
  Filter,
  Sparkles,
  Award,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { Restaurante, ClienteCRMItem, ClienteStatusCRM, Order } from '../../types';
import { fetchAdminClientesCRM } from '../../lib/supabase';
import {
  CLIENTE_STATUS_CONFIG,
  formatCurrencyBRL,
  formatDateBR,
  formatDiasSemPedir,
} from '../../utils/clienteCrm';
import { ClienteDetailsModal } from './ClienteDetailsModal';

interface ClientesViewProps {
  restaurante: Restaurante | null;
  onSelectOrder?: (order: Order) => void;
}

type PeriodFilterOption = 'todos' | '30dias' | '90dias' | 'ano';
type SortOption = 'recentes' | 'mais_pedidos' | 'maior_gasto' | 'maior_ticket' | 'mais_tempo_sem_pedir' | 'nome_asc';

export const ClientesView: React.FC<ClientesViewProps> = ({ restaurante, onSelectOrder }) => {
  const [clientes, setClientes] = useState<ClienteCRMItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filtros e Busca
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ClienteStatusCRM | 'todos'>('todos');
  const [sortOption, setSortOption] = useState<SortOption>('recentes');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterOption>('todos');

  // Paginação
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal de Detalhes
  const [selectedCliente, setSelectedCliente] = useState<ClienteCRMItem | null>(null);

  // Carregar dados de clientes do restaurante
  const loadClientes = useCallback(
    async (isRefresh = false) => {
      if (!restaurante?.id) {
        setClientes([]);
        setLoading(false);
        return;
      }

      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        const data = await fetchAdminClientesCRM(restaurante.id);
        setClientes(data || []);
      } catch (err: any) {
        console.error('Erro ao carregar clientes:', err);
        setError(err?.message || 'Não foi possível carregar a lista de clientes.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [restaurante?.id]
  );

  useEffect(() => {
    loadClientes();
  }, [loadClientes]);

  // Contadores globais por status
  const statusCounts = useMemo(() => {
    const counts = {
      todos: clientes.length,
      novo: 0,
      frequente: 0,
      vip: 0,
      em_risco: 0,
      inativo: 0,
    };
    clientes.forEach((c) => {
      if (counts[c.status] !== undefined) {
        counts[c.status] += 1;
      }
    });
    return counts;
  }, [clientes]);

  // Métricas dos Cards de Indicadores
  const indicadores = useMemo(() => {
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000;
    const startOfYear = new Date(new Date().getFullYear(), 0, 1).getTime();

    // Filtra lista conforme o período selecionado para os indicadores
    let baseList = clientes;
    if (periodFilter === '30dias') {
      baseList = clientes.filter((c) => (c.ultimoPedidoTimestamp || 0) >= thirtyDaysAgo);
    } else if (periodFilter === '90dias') {
      baseList = clientes.filter((c) => (c.ultimoPedidoTimestamp || 0) >= ninetyDaysAgo);
    } else if (periodFilter === 'ano') {
      baseList = clientes.filter((c) => (c.ultimoPedidoTimestamp || 0) >= startOfYear);
    }

    // 1. Total de clientes com pelo menos 1 pedido
    const totalComPedidos = clientes.filter((c) => c.totalPedidos > 0).length;

    // 2. Clientes ativos (pediram nos últimos 30 dias)
    const clientesAtivos = clientes.filter(
      (c) => c.ultimoPedidoTimestamp && c.ultimoPedidoTimestamp >= thirtyDaysAgo
    ).length;

    // 3. Novos clientes (primeiro pedido dentro do período ou nos últimos 30 dias)
    const novosClientes = clientes.filter((c) => {
      if (!c.primeiroPedidoTimestamp) return false;
      if (periodFilter === '30dias') return c.primeiroPedidoTimestamp >= thirtyDaysAgo;
      if (periodFilter === '90dias') return c.primeiroPedidoTimestamp >= ninetyDaysAgo;
      if (periodFilter === 'ano') return c.primeiroPedidoTimestamp >= startOfYear;
      return c.primeiroPedidoTimestamp >= thirtyDaysAgo;
    }).length;

    // 4. Clientes em risco (já compraram, mas estão há 31-90 dias sem pedir)
    const clientesEmRisco = clientes.filter((c) => c.status === 'em_risco').length;

    // 5. Faturamento total acumulado
    const faturamentoTotal = baseList.reduce((sum, c) => sum + c.totalGasto, 0);

    // 6. Total de pedidos para calcular ticket médio
    const totalPedidosValidos = baseList.reduce((sum, c) => sum + c.totalPedidos, 0);
    const ticketMedioGeral = totalPedidosValidos > 0 ? faturamentoTotal / totalPedidosValidos : 0;

    return {
      totalClientes: totalComPedidos > 0 ? totalComPedidos : clientes.length,
      clientesAtivos,
      novosClientes,
      clientesEmRisco,
      faturamentoTotal,
      ticketMedioGeral,
    };
  }, [clientes, periodFilter]);

  // Lista de clientes em risco destacados ("Clientes que podem estar sumindo")
  const clientesEmRiscoDestaque = useMemo(() => {
    return clientes
      .filter((c) => c.status === 'em_risco' || (c.totalPedidos >= 2 && c.diasSemPedir >= 31 && c.diasSemPedir <= 90))
      .sort((a, b) => b.totalGasto - a.totalGasto)
      .slice(0, 4);
  }, [clientes]);

  // Filtragem e Ordenação da Tabela
  const filteredAndSortedClientes = useMemo(() => {
    let result = [...clientes];

    // 1. Busca por nome, telefone ou email
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const qCleanPhone = q.replace(/\D/g, '');
      result = result.filter((c) => {
        const nameMatch = c.nome.toLowerCase().includes(q);
        const emailMatch = c.email ? c.email.toLowerCase().includes(q) : false;
        const phoneMatch = c.telefone.toLowerCase().includes(q);
        const cleanPhoneMatch = qCleanPhone ? c.telefone.replace(/\D/g, '').includes(qCleanPhone) : false;
        return nameMatch || emailMatch || phoneMatch || cleanPhoneMatch;
      });
    }

    // 2. Filtro de Status
    if (statusFilter !== 'todos') {
      result = result.filter((c) => c.status === statusFilter);
    }

    // 3. Ordenação
    result.sort((a, b) => {
      switch (sortOption) {
        case 'recentes':
          return (b.ultimoPedidoTimestamp || 0) - (a.ultimoPedidoTimestamp || 0);
        case 'mais_pedidos':
          return b.totalPedidos - a.totalPedidos;
        case 'maior_gasto':
          return b.totalGasto - a.totalGasto;
        case 'maior_ticket':
          return b.ticketMedio - a.ticketMedio;
        case 'mais_tempo_sem_pedir':
          return b.diasSemPedir - a.diasSemPedir;
        case 'nome_asc':
          return a.nome.localeCompare(b.nome, 'pt-BR');
        default:
          return 0;
      }
    });

    return result;
  }, [clientes, searchTerm, statusFilter, sortOption]);

  // Paginação
  const totalItems = filteredAndSortedClientes.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const paginatedClientes = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAndSortedClientes.slice(start, start + pageSize);
  }, [filteredAndSortedClientes, currentPage, pageSize]);

  // Reseta para página 1 quando filtros mudam
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, sortOption, pageSize]);

  return (
    <div className="flex-1 overflow-y-auto bg-stone-950 text-stone-100 min-h-0">
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* ========================================================================= */}
        {/* 1. CABEÇALHO DA PÁGINA */}
        {/* ========================================================================= */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-800/80">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-orange-600/10 text-orange-500 border border-orange-500/20">
                <Users className="w-5 h-5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                Clientes
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-stone-400 mt-1">
              Conheça seus clientes, acompanhe o comportamento de compra e identifique oportunidades de fidelização.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            {/* Filtro de período para os indicadores */}
            <div className="flex items-center gap-1.5 bg-stone-900 border border-stone-800 rounded-xl px-2.5 py-1.5 text-xs text-stone-300">
              <Calendar className="w-3.5 h-3.5 text-stone-400" />
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as PeriodFilterOption)}
                className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                title="Filtrar período dos indicadores"
              >
                <option value="todos" className="bg-stone-900 text-white">Todo o Histórico</option>
                <option value="30dias" className="bg-stone-900 text-white">Últimos 30 Dias</option>
                <option value="90dias" className="bg-stone-900 text-white">Últimos 90 Dias</option>
                <option value="ano" className="bg-stone-900 text-white">Este Ano</option>
              </select>
            </div>

            {/* Botão Atualizar */}
            <button
              type="button"
              onClick={() => loadClientes(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-bold text-stone-300 hover:text-white transition disabled:opacity-50 cursor-pointer shadow-sm"
              title="Recarregar dados de clientes"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-orange-400' : 'text-stone-400'}`} />
              <span>{refreshing ? 'Atualizando...' : 'Atualizar'}</span>
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 2. CARDS DE INDICADORES */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
          {/* Card 1: Total de Clientes */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Clientes</span>
              <div className="p-1.5 rounded-lg bg-orange-500/10 text-orange-400">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-white">
                {loading ? '—' : indicadores.totalClientes}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">Com pedidos na loja</p>
            </div>
          </div>

          {/* Card 2: Clientes Ativos */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Ativos (30d)</span>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
                <UserCheck className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-emerald-400">
                {loading ? '—' : indicadores.clientesAtivos}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">Compraram recente</p>
            </div>
          </div>

          {/* Card 3: Novos Clientes */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Novos Clientes</span>
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400">
                <UserPlus className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-blue-400">
                {loading ? '—' : indicadores.novosClientes}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">1º pedido recente</p>
            </div>
          </div>

          {/* Card 4: Clientes em Risco */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Em Risco</span>
              <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-amber-400">
                {loading ? '—' : indicadores.clientesEmRisco}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">Sem pedir há 30+ dias</p>
            </div>
          </div>

          {/* Card 5: Faturamento dos Clientes */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Faturamento</span>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-white truncate">
                {loading ? '—' : formatCurrencyBRL(indicadores.faturamentoTotal)}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">Compras válidas</p>
            </div>
          </div>

          {/* Card 6: Ticket Médio */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider">Ticket Médio</span>
              <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-white truncate">
                {loading ? '—' : formatCurrencyBRL(indicadores.ticketMedioGeral)}
              </div>
              <p className="text-[10px] text-stone-400 mt-0.5">Por pedido válido</p>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 3. SEÇÃO DESTACADA: CLIENTES EM RISCO (CLIENTES QUE PODEM ESTAR SUMINDO) */}
        {/* ========================================================================= */}
        {!loading && clientesEmRiscoDestaque.length > 0 && (
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-amber-950/30 via-stone-900/90 to-stone-900/90 border border-amber-800/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                    <span>Clientes que podem estar sumindo</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                      Oportunidade de Recuperação
                    </span>
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    Clientes com histórico de compras que estão há bastante tempo sem realizar pedidos
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {clientesEmRiscoDestaque.map((cliente) => {
                return (
                  <div
                    key={cliente.id}
                    className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800/90 hover:border-amber-500/40 transition flex flex-col justify-between gap-3 group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors truncate">
                          {cliente.nome}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-400 border border-amber-800/80 font-bold flex-shrink-0">
                          {formatDiasSemPedir(cliente.diasSemPedir)}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-400 mt-1.5 flex items-center justify-between">
                        <span>{cliente.totalPedidos} pedidos</span>
                        <span className="font-bold text-stone-200">{formatCurrencyBRL(cliente.totalGasto)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedCliente(cliente)}
                      className="w-full py-1.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-amber-400 hover:text-amber-300 border border-stone-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver histórico</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 4. BARRA DE BUSCA, FILTROS POR STATUS E ORDENAÇÃO */}
        {/* ========================================================================= */}
        <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 space-y-3.5">
          {/* Linha 1: Input de Busca e Dropdown de Ordenação */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Input de Busca */}
            <div className="relative flex-1 max-w-md">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar cliente por nome, telefone ou e-mail..."
                className="w-full pl-10 pr-9 py-2 rounded-xl bg-stone-950/80 border border-stone-800 text-xs sm:text-sm text-white placeholder:text-stone-500 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-stone-400 hover:text-white font-semibold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Dropdown de Ordenação */}
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="flex items-center gap-1.5 bg-stone-950/80 border border-stone-800 rounded-xl px-3 py-2 text-xs text-stone-300">
                <ArrowUpDown className="w-3.5 h-3.5 text-stone-400" />
                <span className="text-stone-400 hidden sm:inline">Ordenar:</span>
                <select
                  value={sortOption}
                  onChange={(e) => setSortOption(e.target.value as SortOption)}
                  className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                >
                  <option value="recentes" className="bg-stone-900 text-white">Mais recentes</option>
                  <option value="mais_pedidos" className="bg-stone-900 text-white">Mais pedidos</option>
                  <option value="maior_gasto" className="bg-stone-900 text-white">Maior gasto</option>
                  <option value="maior_ticket" className="bg-stone-900 text-white">Maior ticket médio</option>
                  <option value="mais_tempo_sem_pedir" className="bg-stone-900 text-white">Mais tempo sem pedir</option>
                  <option value="nome_asc" className="bg-stone-900 text-white">Nome A-Z</option>
                </select>
              </div>
            </div>
          </div>

          {/* Linha 2: Chips de Filtro por Status */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'todos'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span>Todos</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'todos' ? 'bg-orange-700 text-white' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.todos}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('novo')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'novo'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              <span>Novos</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'novo' ? 'bg-blue-700 text-white' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.novo}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('frequente')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'frequente'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Frequentes</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'frequente' ? 'bg-emerald-700 text-white' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.frequente}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('vip')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'vip'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
              <span>VIP</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'vip' ? 'bg-purple-700 text-white' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.vip}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('em_risco')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'em_risco'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span>Em Risco</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'em_risco' ? 'bg-amber-700 text-white' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.em_risco}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('inativo')}
              className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                statusFilter === 'inativo'
                  ? 'bg-stone-700 text-white shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-white border border-stone-800/80 hover:bg-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-stone-500" />
              <span>Inativos</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === 'inativo' ? 'bg-stone-800 text-stone-300' : 'bg-stone-800 text-stone-400'
              }`}>
                {statusCounts.inativo}
              </span>
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 5. TABELA / CARDS DE CLIENTES */}
        {/* ========================================================================= */}
        {loading ? (
          /* Skeleton Loading */
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-4">
            <div className="h-6 bg-stone-800/60 rounded-xl w-1/4 animate-pulse" />
            <div className="space-y-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-14 bg-stone-950/60 rounded-xl animate-pulse" />
              ))}
            </div>
          </div>
        ) : error ? (
          /* Erro com Botão de Tentar Novamente */
          <div className="p-8 rounded-2xl bg-red-950/20 border border-red-800/40 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
            <h3 className="text-base font-bold text-white">Falha ao carregar clientes</h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">{error}</p>
            <button
              type="button"
              onClick={() => loadClientes(true)}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer"
            >
              Tentar Novamente
            </button>
          </div>
        ) : clientes.length === 0 ? (
          /* Estado Vazio Geral */
          <div className="p-12 rounded-3xl bg-stone-900/60 border border-stone-800/80 text-center space-y-3">
            <Users className="w-10 h-10 text-stone-600 mx-auto" />
            <h3 className="text-base font-bold text-white">Nenhum cliente cadastrado</h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Ainda não há clientes com pedidos neste restaurante. Assim que novos pedidos forem realizados, os clientes aparecerão aqui automaticamente.
            </p>
          </div>
        ) : paginatedClientes.length === 0 ? (
          /* Nenhum resultado para a busca */
          <div className="p-10 rounded-3xl bg-stone-900/60 border border-stone-800/80 text-center space-y-3">
            <Search className="w-8 h-8 text-stone-600 mx-auto" />
            <h3 className="text-sm font-bold text-white">Nenhum cliente encontrado</h3>
            <p className="text-xs text-stone-400">
              Nenhum cliente corresponde aos critérios de busca ou filtros selecionados.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('todos');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Versão Desktop: Tabela Completa */}
            <div className="hidden lg:block bg-stone-900/90 border border-stone-800/90 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-950/80 border-b border-stone-800/90 text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Cliente</th>
                    <th className="py-3.5 px-4">Telefone</th>
                    <th className="py-3.5 px-3 text-center">Pedidos</th>
                    <th className="py-3.5 px-4 text-right">Total Gasto</th>
                    <th className="py-3.5 px-4 text-right">Ticket Médio</th>
                    <th className="py-3.5 px-3 text-center">Primeiro Pedido</th>
                    <th className="py-3.5 px-3 text-center">Último Pedido</th>
                    <th className="py-3.5 px-3 text-center">Sem Pedir</th>
                    <th className="py-3.5 px-3 text-center">Frequência</th>
                    <th className="py-3.5 px-3 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {paginatedClientes.map((cliente) => {
                    const statusInfo = CLIENTE_STATUS_CONFIG[cliente.status];

                    return (
                      <tr
                        key={cliente.id}
                        onClick={() => setSelectedCliente(cliente)}
                        className="hover:bg-stone-800/40 transition cursor-pointer group"
                      >
                        {/* 1. Cliente */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-orange-600/20 text-orange-400 border border-orange-500/20 font-bold flex items-center justify-center text-xs flex-shrink-0">
                              {cliente.nome.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-white group-hover:text-orange-400 transition-colors truncate max-w-[160px]">
                                {cliente.nome}
                              </div>
                              {cliente.email && (
                                <div className="text-[10px] text-stone-500 truncate max-w-[160px]">
                                  {cliente.email}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* 2. Telefone */}
                        <td className="py-3 px-4 text-stone-300 whitespace-nowrap font-mono text-[11px]">
                          {cliente.telefone || '—'}
                        </td>

                        {/* 3. Pedidos */}
                        <td className="py-3 px-3 text-center font-bold text-white">
                          {cliente.totalPedidos}
                        </td>

                        {/* 4. Total Gasto */}
                        <td className="py-3 px-4 text-right font-bold text-emerald-400 whitespace-nowrap">
                          {formatCurrencyBRL(cliente.totalGasto)}
                        </td>

                        {/* 5. Ticket Médio */}
                        <td className="py-3 px-4 text-right font-semibold text-stone-200 whitespace-nowrap">
                          {formatCurrencyBRL(cliente.ticketMedio)}
                        </td>

                        {/* 6. Primeiro Pedido */}
                        <td className="py-3 px-3 text-center text-stone-400 whitespace-nowrap text-[11px]">
                          {formatDateBR(cliente.primeiroPedidoData)}
                        </td>

                        {/* 7. Último Pedido */}
                        <td className="py-3 px-3 text-center text-stone-300 font-medium whitespace-nowrap text-[11px]">
                          {formatDateBR(cliente.ultimoPedidoData)}
                        </td>

                        {/* 8. Tempo sem Pedir */}
                        <td className="py-3 px-3 text-center whitespace-nowrap text-[11px]">
                          <span
                            className={
                              cliente.diasSemPedir <= 30
                                ? 'text-emerald-400 font-semibold'
                                : cliente.diasSemPedir <= 90
                                ? 'text-amber-400 font-semibold'
                                : 'text-stone-500'
                            }
                          >
                            {formatDiasSemPedir(cliente.diasSemPedir)}
                          </span>
                        </td>

                        {/* 9. Frequência */}
                        <td className="py-3 px-3 text-center text-stone-300 whitespace-nowrap text-[11px]">
                          {cliente.pedidosPorMes.toFixed(1)} <span className="text-[10px] text-stone-500">ped/mês</span>
                        </td>

                        {/* 10. Status */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusInfo.badgeClass}`}
                          >
                            <span className={`w-1 h-1 rounded-full ${statusInfo.dotClass}`} />
                            {statusInfo.label}
                          </span>
                        </td>

                        {/* 11. Ações */}
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCliente(cliente);
                            }}
                            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition cursor-pointer"
                            title="Ver detalhes do cliente"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Versão Mobile/Tablet: Lista de Cards Elegantes */}
            <div className="lg:hidden space-y-3">
              {paginatedClientes.map((cliente) => {
                const statusInfo = CLIENTE_STATUS_CONFIG[cliente.status];

                return (
                  <div
                    key={cliente.id}
                    onClick={() => setSelectedCliente(cliente)}
                    className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 space-y-3 hover:border-orange-500/40 transition cursor-pointer active:scale-[0.99]"
                  >
                    {/* Header do Card */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-orange-600/20 text-orange-400 border border-orange-500/20 font-extrabold flex items-center justify-center text-sm flex-shrink-0">
                          {cliente.nome.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">{cliente.nome}</h4>
                          <p className="text-xs text-stone-400 font-mono mt-0.5">{cliente.telefone || 'Sem telefone'}</p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold flex-shrink-0 ${statusInfo.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                        {statusInfo.label}
                      </span>
                    </div>

                    {/* Métricas Principais em Grid */}
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-stone-950/70 border border-stone-800/60 text-center">
                      <div>
                        <span className="text-[10px] text-stone-500 block">Pedidos</span>
                        <span className="text-xs font-bold text-white mt-0.5 block">{cliente.totalPedidos}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-500 block">Total Gasto</span>
                        <span className="text-xs font-bold text-emerald-400 mt-0.5 block truncate">
                          {formatCurrencyBRL(cliente.totalGasto)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-500 block">Ticket Médio</span>
                        <span className="text-xs font-bold text-stone-200 mt-0.5 block truncate">
                          {formatCurrencyBRL(cliente.ticketMedio)}
                        </span>
                      </div>
                    </div>

                    {/* Linha Informativa de Recência */}
                    <div className="flex items-center justify-between text-[11px] text-stone-400 pt-1 border-t border-stone-800/50">
                      <span>Último: {formatDateBR(cliente.ultimoPedidoData)}</span>
                      <span
                        className={`font-semibold ${
                          cliente.diasSemPedir <= 30
                            ? 'text-emerald-400'
                            : cliente.diasSemPedir <= 90
                            ? 'text-amber-400'
                            : 'text-stone-400'
                        }`}
                      >
                        {formatDiasSemPedir(cliente.diasSemPedir)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ========================================================================= */}
            {/* 6. CONTROLES DE PAGINAÇÃO */}
            {/* ========================================================================= */}
            <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-400">
              <div className="flex items-center gap-2">
                <span>
                  Mostrando <strong className="text-white">{(currentPage - 1) * pageSize + 1}</strong> a{' '}
                  <strong className="text-white">{Math.min(currentPage * pageSize, totalItems)}</strong> de{' '}
                  <strong className="text-white">{totalItems}</strong> clientes
                </span>
              </div>

              <div className="flex items-center gap-3">
                {/* Itens por Página */}
                <div className="flex items-center gap-1.5">
                  <span>Itens por pág:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="bg-stone-950 border border-stone-800 text-white rounded-lg px-2 py-1 text-xs focus:outline-none cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                {/* Botões Anterior / Próximo */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-300 hover:text-white disabled:opacity-40 disabled:hover:text-stone-300 transition cursor-pointer"
                    title="Página Anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <span className="px-2 font-bold text-white">
                    {currentPage} / {totalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-300 hover:text-white disabled:opacity-40 disabled:hover:text-stone-300 transition cursor-pointer"
                    title="Próxima Página"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 7. MODAL DE DETALHES DO CLIENTE */}
      {/* ========================================================================= */}
      <ClienteDetailsModal
        cliente={selectedCliente}
        isOpen={!!selectedCliente}
        onClose={() => setSelectedCliente(null)}
        onSelectOrder={onSelectOrder}
      />
    </div>
  );
};
