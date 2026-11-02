import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Bot,
  Sparkles,
  MessageSquare,
  Search,
  CheckCircle2,
  AlertCircle,
  Edit3,
  RefreshCw,
  ShoppingBag,
  HelpCircle,
  Zap,
} from 'lucide-react';
import { ConfiguracaoIntencao, CategoriaIntencao, Restaurante, RestaurantUser } from '../../types';
import {
  fetchIntencoes,
  toggleIntencao,
  salvarMensagemPersonalizada,
  restaurarMensagemPadrao,
} from '../../services/juninho';
import { supabase } from '../../lib/supabase';
import { EditarMensagemModal } from './EditarMensagemModal';

interface JuninhoViewProps {
  restaurante: Restaurante | null;
  user?: RestaurantUser;
}

export const JuninhoView: React.FC<JuninhoViewProps> = ({ restaurante, user }) => {
  const restauranteId = restaurante?.id || user?.restauranteId || user?.restaurantId || 'feb02497-b6be-4a68-9013-e417da19bdfb';
  const restaurantName = restaurante?.nome || user?.restaurantName || 'Life Food';

  const [intencoes, setIntencoes] = useState<ConfiguracaoIntencao[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<CategoriaIntencao | 'todas'>('todas');
  const [filterStatus, setFilterStatus] = useState<'todas' | 'ativas' | 'personalizadas'>('todas');

  // Modal de edição
  const [editingIntencao, setEditingIntencao] = useState<ConfiguracaoIntencao | null>(null);

  // Toast / feedback visual
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  }, []);

  // Carrega as intenções diretamente do Supabase
  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const data = await fetchIntencoes(restauranteId);
      setIntencoes(data);
    } catch (err: any) {
      console.error('[JuninhoView] Erro ao carregar intenções do Supabase:', err);
      showToast('Falha ao carregar intenções do Supabase: ' + (err?.message || 'Erro de conexão'), 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [restauranteId, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Alterna o status ativo/inativo executando UPDATE no Supabase
  const handleToggle = async (intencao: ConfiguracaoIntencao) => {
    const novoStatus = !intencao.ativo;

    try {
      const updated = await toggleIntencao(intencao.intencao, novoStatus, restauranteId, intencao.id);
      setIntencoes((prev) =>
        prev.map((item) =>
          item.intencao === intencao.intencao || (updated.id && item.id === updated.id) ? updated : item
        )
      );
      showToast(
        novoStatus
          ? `Intenção "${intencao.nome}" ativada no Supabase!`
          : `Intenção "${intencao.nome}" desativada no Supabase.`,
        'success'
      );
    } catch (err: any) {
      console.error('[handleToggle] Erro ao alterar status no Supabase:', err);
      showToast('Erro ao atualizar status no Supabase: ' + (err?.message || 'Tente novamente'), 'error');
    }
  };

  // Salva mensagem personalizada pelo modal (executa UPDATE real no Supabase com restaurante_id e intencao)
  const handleSaveMessage = async (
    targetIntencao: ConfiguracaoIntencao,
    novaMensagem: string
  ): Promise<ConfiguracaoIntencao> => {
    const codigoIntencao = targetIntencao.intencao;
    const realId = targetIntencao.id || undefined;

    // Diagnóstico solicitado: dados imediatamente antes do UPDATE
    try {
      const authUserResult = await supabase?.auth.getUser();
      const currentAuthUid = authUserResult?.data?.user?.id || null;
      console.log('[Personalizar o Juninho] Salvar mensagem - Dados antes do UPDATE:', {
        'restauranteId utilizado': restauranteId,
        'intencao (código)': codigoIntencao,
        'intencaoId real': realId || '(chave restaurante_id + intencao)',
        'usuário autenticado (auth.uid())': currentAuthUid,
      });
    } catch (logErr) {
      console.warn('[Personalizar o Juninho] Falha ao coletar auth.uid() para diagnóstico:', logErr);
    }

    const updated = await salvarMensagemPersonalizada(
      codigoIntencao,
      novaMensagem,
      restauranteId,
      realId
    );

    // Confirma atualização no estado com o registro retornado pelo banco
    setIntencoes((prev) =>
      prev.map((item) =>
        item.intencao === updated.intencao || (updated.id && item.id === updated.id) ? updated : item
      )
    );

    // Atualiza a referência da intenção sendo editada
    setEditingIntencao(updated);

    showToast('Mensagem personalizada salva com sucesso no Supabase!', 'success');
    return updated;
  };

  // Restaura mensagem padrão pelo modal (executa UPDATE com mensagem_personalizada: null no Supabase)
  const handleRestoreDefault = async (
    targetIntencao: ConfiguracaoIntencao
  ): Promise<ConfiguracaoIntencao> => {
    const codigoIntencao = targetIntencao.intencao;
    const realId = targetIntencao.id || undefined;

    const updated = await restaurarMensagemPadrao(
      codigoIntencao,
      restauranteId,
      realId
    );

    // Atualiza o estado da lista principal com os dados do banco
    setIntencoes((prev) =>
      prev.map((item) =>
        item.intencao === updated.intencao || (updated.id && item.id === updated.id) ? updated : item
      )
    );

    // Atualiza a intenção ativa no modal
    setEditingIntencao(updated);

    showToast('Mensagem padrão restaurada no Supabase!', 'success');
    return updated;
  };

  // Estatísticas do Juninho
  const stats = useMemo(() => {
    const total = intencoes.length;
    const ativas = intencoes.filter((i) => i.ativo).length;
    const personalizadas = intencoes.filter((i) => Boolean(i.mensagem_personalizada && i.mensagem_personalizada.trim())).length;
    return { total, ativas, personalizadas };
  }, [intencoes]);

  // Filtro de intenções
  const intencoesFiltradas = useMemo(() => {
    return intencoes.filter((item) => {
      // Filtro de categoria
      if (selectedCategory !== 'todas' && item.categoria !== selectedCategory) {
        return false;
      }

      // Filtro de status
      if (filterStatus === 'ativas' && !item.ativo) return false;
      if (filterStatus === 'personalizadas' && !item.mensagem_personalizada) return false;

      // Filtro de busca textual
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchNome = item.nome.toLowerCase().includes(query);
        const matchDesc = item.descricao?.toLowerCase().includes(query);
        const matchMsg = (item.mensagem_personalizada || item.mensagem_padrao).toLowerCase().includes(query);
        const matchExemplos = item.exemplos?.some((ex) => ex.toLowerCase().includes(query));
        return matchNome || matchDesc || matchMsg || matchExemplos;
      }

      return true;
    });
  }, [intencoes, selectedCategory, filterStatus, searchTerm]);

  // Ícone por categoria
  const getCategoryIcon = (categoria: CategoriaIntencao) => {
    switch (categoria) {
      case 'conversa':
        return <MessageSquare className="w-4 h-4 text-orange-500" />;
      case 'informacoes':
        return <HelpCircle className="w-4 h-4 text-blue-500" />;
      case 'pedidos':
        return <ShoppingBag className="w-4 h-4 text-emerald-500" />;
      default:
        return <Bot className="w-4 h-4 text-stone-500" />;
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto bg-stone-100 text-stone-800">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-stone-900 text-white shadow-xl text-xs font-semibold animate-slide-in">
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Main Container */}
      <div className="max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200/80 shadow-2xs">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center shadow-sm flex-shrink-0">
              <Bot className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl font-black text-stone-900 tracking-tight">
                  Personalizar o Juninho
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Assistente Ativo
                </span>
              </div>
              <p className="text-sm text-stone-600 mt-1 leading-relaxed">
                Configure como seu assistente virtual conversa com seus clientes pelo WhatsApp.
              </p>
            </div>
          </div>

          {/* Quick Metrics & Refresh */}
          <div className="flex items-center gap-3 self-start md:self-auto">
            <div className="flex items-center gap-2 bg-stone-50 border border-stone-200 px-3.5 py-2 rounded-xl text-xs">
              <div>
                <span className="text-stone-400 block text-[10px] uppercase font-bold">Status</span>
                <span className="font-extrabold text-stone-900">
                  {stats.ativas} de {stats.total} ativas
                </span>
              </div>
              <div className="h-6 w-px bg-stone-200 mx-1" />
              <div>
                <span className="text-stone-400 block text-[10px] uppercase font-bold">Personalizadas</span>
                <span className="font-extrabold text-orange-600">
                  {stats.personalizadas}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={isRefreshing || isLoading}
              title="Recarregar do Supabase"
              className="p-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 hover:text-stone-900 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-orange-600' : ''}`} />
            </button>
          </div>
        </div>

        {/* Toolbar: Category Filters, Search, and Status */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-2xs space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              <button
                type="button"
                onClick={() => setSelectedCategory('todas')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  selectedCategory === 'todas'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                Todas as Intenções ({stats.total})
              </button>

              <button
                type="button"
                onClick={() => setSelectedCategory('conversa')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  selectedCategory === 'conversa'
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Conversa (4)</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCategory('informacoes')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  selectedCategory === 'informacoes'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Informações (4)</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCategory('pedidos')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  selectedCategory === 'pedidos'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Pedidos (4)</span>
              </button>
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider hidden sm:inline">
                Exibir:
              </span>
              <div className="inline-flex rounded-xl bg-stone-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterStatus('todas')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterStatus === 'todas' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                  }`}
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus('ativas')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterStatus === 'ativas' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                  }`}
                >
                  Ativas
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus('personalizadas')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterStatus === 'personalizadas' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                  }`}
                >
                  Personalizadas
                </button>
              </div>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar intenção, palavras-chave ou texto de resposta..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-stone-200 text-sm text-stone-900 placeholder-stone-400 bg-stone-50/50 focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400 hover:text-stone-700"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Content View: Intention Cards */}
        {isLoading ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-stone-200/80 shadow-2xs space-y-3">
            <div className="w-10 h-10 border-3 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-bold text-stone-700">Carregando intenções diretamente do Supabase...</p>
            <p className="text-xs text-stone-400">Consultando tabela public.configuracoes_intencoes</p>
          </div>
        ) : intencoesFiltradas.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-stone-200/80 shadow-2xs space-y-2">
            <Bot className="w-10 h-10 text-stone-400 mx-auto" />
            <p className="text-sm font-bold text-stone-800">Nenhuma intenção encontrada</p>
            <p className="text-xs text-stone-500">
              Tente ajustar os filtros de busca ou categoria acima.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('todas');
                setFilterStatus('todas');
              }}
              className="mt-3 px-4 py-2 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 text-stone-800 transition cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {intencoesFiltradas.map((intencao) => {
              const hasCustomMessage = Boolean(
                intencao.mensagem_personalizada &&
                  intencao.mensagem_personalizada.trim() &&
                  intencao.mensagem_personalizada.trim() !== intencao.mensagem_padrao.trim()
              );
              const activeText = intencao.mensagem_personalizada || intencao.mensagem_padrao;

              return (
                <div
                  key={intencao.id || intencao.intencao}
                  className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between overflow-hidden shadow-2xs ${
                    intencao.ativo
                      ? 'border-stone-200/90 hover:border-orange-300 hover:shadow-md'
                      : 'border-stone-200 bg-stone-50/70 opacity-65'
                  }`}
                >
                  {/* Card Header */}
                  <div className="p-5 pb-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 flex items-center gap-1">
                            {getCategoryIcon(intencao.categoria)}
                            <span>{intencao.categoria}</span>
                          </span>

                          {hasCustomMessage && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200/60">
                              Personalizada
                            </span>
                          )}
                        </div>

                        <h3 className="text-base font-bold text-stone-900 truncate">
                          {intencao.nome}
                        </h3>
                      </div>

                      {/* Interactive Toggle Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={intencao.ativo}
                        onClick={() => handleToggle(intencao)}
                        title={intencao.ativo ? 'Desativar esta intenção' : 'Ativar esta intenção'}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                          intencao.ativo ? 'bg-emerald-500' : 'bg-stone-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            intencao.ativo ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Description */}
                    <p className="text-xs text-stone-600 leading-relaxed line-clamp-2">
                      {intencao.descricao}
                    </p>

                    {/* Automatic Action Badge for the 4 special intentions */}
                    {intencao.acao_automatica && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
                        <Zap className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold">Ação Automática: </span>
                          <span>{intencao.acao_automatica}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Active Message Snippet Box */}
                  <div className="px-5 pb-4">
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70 text-xs text-stone-700 relative group">
                      <div className="flex items-center justify-between mb-1.5 text-[10px] text-stone-400 font-semibold uppercase tracking-wider">
                        <span>Resposta Ativa</span>
                        {hasCustomMessage ? (
                          <span className="text-amber-600 font-bold">Personalizada</span>
                        ) : (
                          <span className="text-stone-500">Padrão</span>
                        )}
                      </div>
                      <p className="line-clamp-3 italic text-stone-800 leading-relaxed whitespace-pre-wrap">
                        &ldquo;{activeText}&rdquo;
                      </p>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="px-5 py-3.5 bg-stone-50/80 border-t border-stone-200/80 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-stone-500">
                      {intencao.ativo ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Respondendo
                        </span>
                      ) : (
                        <span className="text-stone-400 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-stone-400" />
                          Desativada
                        </span>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => setEditingIntencao(intencao)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-orange-600 text-stone-700 hover:text-white border border-stone-300 hover:border-orange-600 shadow-2xs transition-all cursor-pointer active:scale-95"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Personalizar Mensagem</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Personalização */}
      <EditarMensagemModal
        intencao={editingIntencao}
        isOpen={Boolean(editingIntencao)}
        onClose={() => setEditingIntencao(null)}
        onSave={handleSaveMessage}
        onRestoreDefault={handleRestoreDefault}
        restaurantName={restaurantName}
      />
    </div>
  );
};
