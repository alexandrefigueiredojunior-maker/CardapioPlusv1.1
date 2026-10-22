import React, { useState, useEffect, useMemo } from 'react';
import {
  Star,
  Settings,
  Filter,
  Search,
  Calendar,
  MessageSquare,
  TrendingUp,
  Award,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
  UserCheck,
  UserX,
  Clock,
  Sparkles,
  ChevronRight,
  ExternalLink,
  ThumbsUp,
  Receipt,
  User,
  Phone,
} from 'lucide-react';
import { Restaurante, RestaurantUser, Avaliacao, AvaliacoesConfig } from '../../types';
import {
  fetchRestauranteAvaliacoes,
  updateRestauranteAvaliacoesConfig,
} from '../../lib/supabase';

interface AvaliacoesViewProps {
  restaurante?: Restaurante | null;
  user: RestaurantUser;
  onUpdateRestaurante?: (updated: Partial<Restaurante>) => void;
}

export const AvaliacoesView: React.FC<AvaliacoesViewProps> = ({
  restaurante,
  user,
  onUpdateRestaurante,
}) => {
  const restauranteId = restaurante?.id || user.restauranteId;

  // Abas internas: 'lista' (Todas as Avaliações) ou 'configuracoes' (Configurações de Avaliação)
  const [activeSubTab, setActiveSubTab] = useState<'lista' | 'configuracoes'>('lista');

  // Estados de dados
  const [avaliacoes, setAvaliacoes] = useState<Avaliacao[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Estatísticas vindas do backend
  const [stats, setStats] = useState<{
    media: number;
    total: number;
    totalPeriodo?: number;
    distribuicao: Record<number, number>;
    periodo: string;
    periodoLabel: string;
  }>({
    media: Number(restaurante?.nota_media ?? 5.0),
    total: Number(restaurante?.total_avaliacoes ?? 0),
    distribuicao: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    periodo: restaurante?.avaliacoes_periodo_calculo || '30_dias',
    periodoLabel: 'Últimos 30 dias',
  });

  // Configurações locais
  const [config, setConfig] = useState<AvaliacoesConfig>({
    avaliacoes_visiveis_cardapio: restaurante?.avaliacoes_visiveis_cardapio ?? true,
    avaliacoes_permitir_clientes: restaurante?.avaliacoes_permitir_clientes ?? true,
    avaliacoes_periodo_calculo: (restaurante?.avaliacoes_periodo_calculo || '30_dias') as any,
  });

  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string | null>(null);
  const [configErrorMsg, setConfigErrorMsg] = useState<string | null>(null);

  // Filtros da Lista
  const [searchTerm, setSearchTerm] = useState('');
  const [ratingFilter, setRatingFilter] = useState<'all' | '5' | '4' | '3' | '2' | '1'>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | '7_dias' | '30_dias' | '60_dias' | '90_dias'>('all');
  const [onlyWithComment, setOnlyWithComment] = useState(false);

  // Carrega as avaliações e configurações do restaurante
  const loadData = async () => {
    if (!restauranteId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchRestauranteAvaliacoes(restauranteId);
      setAvaliacoes(res.avaliacoes || []);
      setStats(res.stats);
      setConfig(res.config);
    } catch (err: any) {
      console.error('Erro ao carregar avaliações:', err);
      setErrorMsg(err?.message || 'Falha ao carregar avaliações do restaurante.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [restauranteId]);

  // Salvar configurações
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restauranteId) return;
    setIsSavingConfig(true);
    setConfigSuccessMsg(null);
    setConfigErrorMsg(null);

    try {
      const res = await updateRestauranteAvaliacoesConfig(restauranteId, config);
      if (res.success) {
        setConfigSuccessMsg('Configurações de avaliação salvas com sucesso!');
        if (onUpdateRestaurante && res.restaurante) {
          onUpdateRestaurante(res.restaurante);
        }
        // Recarregar dados com a nova janela de período
        loadData();
        setTimeout(() => setConfigSuccessMsg(null), 4000);
      } else {
        setConfigErrorMsg(res.error || 'Erro ao atualizar configurações.');
      }
    } catch (err: any) {
      setConfigErrorMsg(err?.message || 'Erro inesperado ao salvar.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  // Filtragem das avaliações
  const filteredAvaliacoes = useMemo(() => {
    return avaliacoes.filter((item) => {
      // 1. Filtro por estrelas
      if (ratingFilter !== 'all' && String(item.avaliacao) !== ratingFilter) {
        return false;
      }

      // 2. Filtro com comentário
      if (onlyWithComment && (!item.comentario || !item.comentario.trim())) {
        return false;
      }

      // 3. Filtro por período
      if (periodFilter !== 'all') {
        const itemDate = new Date(item.created_at).getTime();
        const now = Date.now();
        let days = 30;
        if (periodFilter === '7_dias') days = 7;
        else if (periodFilter === '30_dias') days = 30;
        else if (periodFilter === '60_dias') days = 60;
        else if (periodFilter === '90_dias') days = 90;

        const limitDate = now - days * 24 * 60 * 60 * 1000;
        if (itemDate < limitDate) return false;
      }

      // 4. Filtro por busca (cliente / telefone / comentário)
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const nomeMatch = (item.cliente_nome || '').toLowerCase().includes(term);
        const foneMatch = (item.cliente_telefone || '').replace(/\D/g, '').includes(term.replace(/\D/g, ''));
        const commentMatch = (item.comentario || '').toLowerCase().includes(term);
        if (!nomeMatch && !foneMatch && !commentMatch) return false;
      }

      return true;
    });
  }, [avaliacoes, ratingFilter, periodFilter, onlyWithComment, searchTerm]);

  // Taxa de aprovação (4 e 5 estrelas)
  const approvalRate = useMemo(() => {
    if (avaliacoes.length === 0) return 100;
    const pos = avaliacoes.filter((a) => a.avaliacao >= 4).length;
    return Math.round((pos / avaliacoes.length) * 100);
  }, [avaliacoes]);

  // Formatação amigável de data
  const formatDateTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-50 min-h-screen">
      {/* Top Header */}
      <div className="bg-white border-b border-stone-200 sticky top-0 z-20 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                  <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight flex items-center gap-2">
                    Avaliações dos Clientes
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold border border-amber-200">
                      ⭐ {Number(stats.media || 5.0).toFixed(1)} / 5.0
                    </span>
                  </h1>
                  <p className="text-xs text-stone-500">
                    Acompanhe os feedbacks reais dos seus clientes e ajuste as configurações de exibição.
                  </p>
                </div>
              </div>
            </div>

            {/* Sub Tabs de navegação */}
            <div className="flex items-center gap-1.5 p-1 bg-stone-100 rounded-xl border border-stone-200/80 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setActiveSubTab('lista')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'lista'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                <span>Todas as Avaliações</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-200 text-stone-700 font-extrabold ml-1">
                  {avaliacoes.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('configuracoes')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'configuracoes'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-stone-600" />
                <span>Configurações de Avaliação</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* ============================================================== */}
        {/* SUB-ABA 1: TODAS AS AVALIAÇÕES                                */}
        {/* ============================================================== */}
        {activeSubTab === 'lista' && (
          <div className="space-y-6">
            {/* Cards de Métricas Principais */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 1. Nota Média */}
              <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-xs flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600 shrink-0">
                  <Star className="w-7 h-7 fill-amber-500 text-amber-500" />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Nota Média
                  </span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-3xl font-black text-stone-900">
                      {Number(stats.media || 5.0).toFixed(1)}
                    </span>
                    <span className="text-xs text-stone-500 font-semibold">/ 5.0</span>
                  </div>
                  <p className="text-[10px] text-stone-500 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-stone-400" />
                    <span>{stats.periodoLabel || 'Últimos 30 dias'}</span>
                  </p>
                </div>
              </div>

              {/* 2. Total de Avaliações */}
              <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-xs flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200/80 flex items-center justify-center text-orange-600 shrink-0">
                  <MessageSquare className="w-7 h-7" />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Total de Opiniões
                  </span>
                  <span className="text-3xl font-black text-stone-900 block mt-0.5">
                    {stats.total || avaliacoes.length}
                  </span>
                  <p className="text-[10px] text-stone-500 mt-1">
                    {avaliacoes.filter((a) => Boolean(a.comentario)).length} comentários escritos
                  </p>
                </div>
              </div>

              {/* 3. Taxa de Aprovação */}
              <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-xs flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0">
                  <ThumbsUp className="w-7 h-7" />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Satisfação (4★ e 5★)
                  </span>
                  <span className="text-3xl font-black text-stone-900 block mt-0.5">
                    {approvalRate}%
                  </span>
                  <p className="text-[10px] text-emerald-600 font-semibold mt-1">
                    Excelente aprovação
                  </p>
                </div>
              </div>

              {/* 4. Distribuição por Estrelas */}
              <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-1.5 flex flex-col justify-center">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block mb-1">
                  Distribuição de Notas
                </span>
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = stats.distribuicao?.[stars] || 0;
                  const totalCount = avaliacoes.length || 1;
                  const pct = Math.round((count / totalCount) * 100);
                  return (
                    <div key={stars} className="flex items-center gap-2 text-xs">
                      <span className="w-5 text-right font-bold text-stone-700 flex items-center gap-0.5">
                        {stars} <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400 inline" />
                      </span>
                      <div className="flex-1 h-2 bg-stone-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            stars >= 4 ? 'bg-amber-400' : stars === 3 ? 'bg-amber-300' : 'bg-red-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-6 text-[11px] text-stone-400 font-mono text-right">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Barra de Filtros & Busca */}
            <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-3">
              <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                {/* Busca */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar por nome do cliente, telefone ou comentário..."
                    className="w-full pl-9 pr-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="text-stone-400 hover:text-stone-600 text-xs absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>

                {/* Filtros em linha */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Filtro de Estrelas */}
                  <select
                    value={ratingFilter}
                    onChange={(e) => setRatingFilter(e.target.value as any)}
                    className="p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-orange-500/20 cursor-pointer"
                  >
                    <option value="all">Todas as Estrelas</option>
                    <option value="5">⭐⭐⭐⭐⭐ (5 estrelas)</option>
                    <option value="4">⭐⭐⭐⭐ (4 estrelas)</option>
                    <option value="3">⭐⭐⭐ (3 estrelas)</option>
                    <option value="2">⭐⭐ (2 estrelas)</option>
                    <option value="1">⭐ (1 estrela)</option>
                  </select>

                  {/* Filtro de Período */}
                  <select
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value as any)}
                    className="p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-orange-500/20 cursor-pointer"
                  >
                    <option value="all">Todo o período</option>
                    <option value="7_dias">Últimos 7 dias</option>
                    <option value="30_dias">Últimos 30 dias</option>
                    <option value="60_dias">Últimos 60 dias</option>
                    <option value="90_dias">Últimos 90 dias</option>
                  </select>

                  {/* Toggle Apenas Com Comentário */}
                  <button
                    type="button"
                    onClick={() => setOnlyWithComment(!onlyWithComment)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                      onlyWithComment
                        ? 'bg-orange-50 border-orange-300 text-orange-700'
                        : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Com comentário</span>
                  </button>

                  {/* Botão de Atualizar */}
                  <button
                    type="button"
                    onClick={loadData}
                    disabled={isLoading}
                    title="Atualizar lista de avaliações"
                    className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-orange-600' : ''}`} />
                  </button>
                </div>
              </div>
            </div>

            {/* Lista de Avaliações */}
            {isLoading ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-stone-200 shadow-xs">
                <div className="w-10 h-10 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm font-semibold text-stone-700">Carregando avaliações...</p>
                <p className="text-xs text-stone-400 mt-1">Buscando feedbacks e notas dos clientes</p>
              </div>
            ) : errorMsg ? (
              <div className="bg-red-50 rounded-2xl p-6 border border-red-200 text-red-700 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-6 h-6 text-red-600 shrink-0" />
                  <div>
                    <p className="font-bold text-sm">Não foi possível carregar as avaliações</p>
                    <p className="text-xs text-red-600 mt-0.5">{errorMsg}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition shrink-0"
                >
                  Tentar novamente
                </button>
              </div>
            ) : filteredAvaliacoes.length === 0 ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-stone-200 shadow-xs space-y-3">
                <div className="w-14 h-14 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto shadow-inner">
                  <Star className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-stone-800">
                  {avaliacoes.length === 0
                    ? 'Nenhuma avaliação recebida ainda'
                    : 'Nenhuma avaliação encontrada com estes filtros'}
                </h3>
                <p className="text-xs text-stone-500 max-w-md mx-auto">
                  {avaliacoes.length === 0
                    ? 'Quando seus clientes concluírem pedidos no cardápio, eles poderão avaliar o atendimento, sabor e pontualidade aqui.'
                    : 'Tente alterar os termos da busca ou limpar os filtros de estrelas e período.'}
                </p>
                {(searchTerm || ratingFilter !== 'all' || periodFilter !== 'all' || onlyWithComment) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setRatingFilter('all');
                      setPeriodFilter('all');
                      setOnlyWithComment(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    <span>Limpar todos os filtros</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredAvaliacoes.map((review) => {
                  const nota = Math.min(5, Math.max(1, Math.round(Number(review.avaliacao || 5))));
                  return (
                    <div
                      key={review.id}
                      className="bg-white rounded-2xl p-5 border border-stone-200 shadow-xs hover:border-amber-200 transition space-y-3"
                    >
                      {/* Top Row: Cliente, Estrelas e Data */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0">
                            {(review.cliente_nome || 'C').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-stone-900">
                                {review.cliente_nome || 'Cliente'}
                              </h4>
                              {review.pedido_id && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                                  <Receipt className="w-3 h-3 text-stone-400" />
                                  Pedido avaliado
                                </span>
                              )}
                            </div>
                            {review.cliente_telefone && (
                              <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5">
                                <Phone className="w-3 h-3" />
                                <span>{review.cliente_telefone}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Estrelas e Data */}
                        <div className="flex items-center justify-between sm:justify-end gap-3 self-start sm:self-auto">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((starIdx) => (
                              <Star
                                key={starIdx}
                                className={`w-4 h-4 ${
                                  starIdx <= nota
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-stone-200 fill-stone-100'
                                }`}
                              />
                            ))}
                            <span className="text-xs font-bold text-stone-800 ml-1.5 font-mono">
                              {nota}.0
                            </span>
                          </div>

                          <span className="text-[11px] text-stone-400 whitespace-nowrap">
                            {formatDateTime(review.created_at)}
                          </span>
                        </div>
                      </div>

                      {/* Comentário do Cliente */}
                      {review.comentario && review.comentario.trim() ? (
                        <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 text-xs text-stone-700 leading-relaxed font-normal italic relative">
                          <span className="text-stone-400 select-none mr-1 font-serif text-base leading-none">“</span>
                          {review.comentario}
                          <span className="text-stone-400 select-none ml-1 font-serif text-base leading-none">”</span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-stone-400 italic">
                          O cliente enviou a avaliação de {nota} {nota === 1 ? 'estrela' : 'estrelas'} sem comentário por escrito.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* SUB-ABA 2: CONFIGURAÇÕES DE AVALIAÇÃO                         */}
        {/* ============================================================== */}
        {activeSubTab === 'configuracoes' && (
          <form onSubmit={handleSaveConfig} className="max-w-3xl space-y-6">
            {/* Mensagens de feedback */}
            {configSuccessMsg && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5 font-medium animate-in fade-in duration-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>{configSuccessMsg}</span>
              </div>
            )}

            {configErrorMsg && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2.5 font-medium animate-in fade-in duration-200">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                <span>{configErrorMsg}</span>
              </div>
            )}

            {/* Card 1: Visibilidade no Cardápio */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-2">
                    {config.avaliacoes_visiveis_cardapio ? (
                      <Eye className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <EyeOff className="w-5 h-5 text-stone-400" />
                    )}
                    Visibilidade das Avaliações no Cardápio
                  </h3>
                  <p className="text-xs text-stone-500 leading-relaxed max-w-xl">
                    Permite que seus clientes visualizem a nota média (ex: ⭐ 4.9) e o total de avaliações no topo do cardápio público.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                  <input
                    type="checkbox"
                    checked={config.avaliacoes_visiveis_cardapio}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, avaliacoes_visiveis_cardapio: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                </label>
              </div>

              {/* Dica / Preview */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs flex items-center gap-3">
                <span className="text-stone-500 font-medium">Como o cliente vê no cardápio:</span>
                {config.avaliacoes_visiveis_cardapio ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-bold text-[11px]">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>{Number(stats.media || 5.0).toFixed(1)} ({stats.total || avaliacoes.length})</span>
                  </span>
                ) : (
                  <span className="text-stone-400 italic text-[11px]">Oculto no cardápio</span>
                )}
              </div>
            </div>

            {/* Card 2: Permitir Clientes Avaliarem */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-2">
                    {config.avaliacoes_permitir_clientes ? (
                      <UserCheck className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <UserX className="w-5 h-5 text-stone-400" />
                    )}
                    Permitir Avaliações de Clientes
                  </h3>
                  <p className="text-xs text-stone-500 leading-relaxed max-w-xl">
                    Quando ativado, os clientes poderão avaliar o pedido assim que ele for marcado como <strong>concluído</strong> ou <strong>entregue</strong>.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                  <input
                    type="checkbox"
                    checked={config.avaliacoes_permitir_clientes}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, avaliacoes_permitir_clientes: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  O botão "Avaliar Pedido" só fica disponível para o cliente na aba <strong>Meus Pedidos</strong> após a entrega real do pedido, garantindo feedbacks autênticos.
                </span>
              </div>
            </div>

            {/* Card 3: Período de Contabilização */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-orange-600" />
                  Período de Contabilização da Nota Média
                </h3>
                <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                  Defina a janela de tempo usada para calcular a nota média exibida para o público. Notas mais recentes refletem com maior precisão o seu padrão atual de qualidade.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                {/* Opção 30 dias */}
                <label
                  className={`p-4 rounded-xl border-2 flex flex-col justify-between cursor-pointer transition ${
                    config.avaliacoes_periodo_calculo === '30_dias'
                      ? 'border-orange-600 bg-orange-50/50'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-xs text-stone-900">Últimos 30 dias</span>
                    <input
                      type="radio"
                      name="periodo_calculo"
                      value="30_dias"
                      checked={config.avaliacoes_periodo_calculo === '30_dias'}
                      onChange={() =>
                        setConfig((prev) => ({ ...prev, avaliacoes_periodo_calculo: '30_dias' }))
                      }
                      className="text-orange-600 focus:ring-orange-500"
                    />
                  </div>
                  <span className="text-[10px] text-orange-700 font-bold px-1.5 py-0.5 rounded bg-orange-100 self-start mb-1">
                    Recomendado
                  </span>
                  <p className="text-[11px] text-stone-500 leading-snug">
                    Considera apenas o desempenho do último mês de operação.
                  </p>
                </label>

                {/* Opção 60 dias */}
                <label
                  className={`p-4 rounded-xl border-2 flex flex-col justify-between cursor-pointer transition ${
                    config.avaliacoes_periodo_calculo === '60_dias'
                      ? 'border-orange-600 bg-orange-50/50'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-xs text-stone-900">Últimos 60 dias</span>
                    <input
                      type="radio"
                      name="periodo_calculo"
                      value="60_dias"
                      checked={config.avaliacoes_periodo_calculo === '60_dias'}
                      onChange={() =>
                        setConfig((prev) => ({ ...prev, avaliacoes_periodo_calculo: '60_dias' }))
                      }
                      className="text-orange-600 focus:ring-orange-500"
                    />
                  </div>
                  <p className="text-[11px] text-stone-500 leading-snug">
                    Ideal para operações que buscam uma média com amostra bimestral.
                  </p>
                </label>

                {/* Opção 90 dias */}
                <label
                  className={`p-4 rounded-xl border-2 flex flex-col justify-between cursor-pointer transition ${
                    config.avaliacoes_periodo_calculo === '90_dias'
                      ? 'border-orange-600 bg-orange-50/50'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-xs text-stone-900">Últimos 90 dias</span>
                    <input
                      type="radio"
                      name="periodo_calculo"
                      value="90_dias"
                      checked={config.avaliacoes_periodo_calculo === '90_dias'}
                      onChange={() =>
                        setConfig((prev) => ({ ...prev, avaliacoes_periodo_calculo: '90_dias' }))
                      }
                      className="text-orange-600 focus:ring-orange-500"
                    />
                  </div>
                  <p className="text-[11px] text-stone-500 leading-snug">
                    Período mais amplo de 3 meses para cálculo cumulativo.
                  </p>
                </label>
              </div>
            </div>

            {/* Botão de Salvar */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={isSavingConfig}
                className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs sm:text-sm shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                {isSavingConfig ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Salvar Configurações</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
