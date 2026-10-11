import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Package,
  GripVertical,
  CheckCircle2,
  Folder,
} from 'lucide-react';
import { Categoria, Produto } from '../../types';
import { updateProduto, deleteProduto, reorderProdutos } from '../../lib/supabase';
import { ProdutoModal } from './ProdutoModal';
import { ConfirmModal } from '../common/ConfirmModal';

interface ProdutosTabProps {
  empresaId: string;
  restauranteId: string;
  categorias: Categoria[];
  produtos: Produto[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const ProdutosTab: React.FC<ProdutosTabProps> = ({
  empresaId,
  restauranteId,
  categorias,
  produtos,
  isLoading,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ativo' | 'inativo'>('all');

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Produto | null>(null);

  // Deletion modal state
  const [deleteTarget, setDeleteTarget] = useState<Produto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Drag and Drop state
  const [draggingProductId, setDraggingProductId] = useState<string | null>(null);
  const [dragOverProductId, setDragOverProductId] = useState<string | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Mapa de categoria por ID para acesso rápido
  const categoryMap = useMemo(() => {
    const map = new Map<string, Categoria>();
    categorias.forEach((c) => map.set(c.id, c));
    return map;
  }, [categorias]);

  // Ordenação das categorias igual ao cardápio público (por ordem e criação)
  const sortedCategories = useMemo(() => {
    return [...categorias].sort((a, b) => {
      const ordA = a.ordem ?? 0;
      const ordB = b.ordem ?? 0;
      if (ordA !== ordB) return ordA - ordB;
      return (a.nome || '').localeCompare(b.nome || '');
    });
  }, [categorias]);

  // Agrupamento dos produtos por categoria, ordenados pela ordem de cada categoria e produto
  // Respeita exatamente a mesma apresentação que o cardápio público do cliente
  const categoryGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    // Filtra primeiro os produtos de acordo com os filtros de busca e status
    const matchesFilter = (p: Produto) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (query) {
        const matchesName = p.nome.toLowerCase().includes(query);
        const matchesDesc = p.descricao?.toLowerCase().includes(query);
        if (!matchesName && !matchesDesc) return false;
      }
      return true;
    };

    // Se uma categoria específica estiver selecionada
    const targetCats = selectedCategory === 'all'
      ? sortedCategories
      : sortedCategories.filter((c) => c.id === selectedCategory);

    const groups: { categoria: Categoria; produtos: Produto[] }[] = [];

    targetCats.forEach((cat) => {
      const catProds = produtos
        .filter((p) => p.categoria_id === cat.id && matchesFilter(p))
        .sort((a, b) => {
          const ordA = a.ordem ?? 0;
          const ordB = b.ordem ?? 0;
          if (ordA !== ordB) return ordA - ordB;
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        });

      // Se não há filtro de busca/status, exibe a categoria mesmo vazia (para poder adicionar itens nela)
      // Se há busca ou filtro, exibe apenas se tiver produtos encontrados
      if (catProds.length > 0 || (!query && statusFilter === 'all' && selectedCategory !== 'all')) {
        groups.push({ categoria: cat, produtos: catProds });
      } else if (!query && statusFilter === 'all' && selectedCategory === 'all') {
        groups.push({ categoria: cat, produtos: catProds });
      }
    });

    // Produtos sem categoria ou cuja categoria foi deletada
    const knownCatIds = new Set(categorias.map((c) => c.id));
    const orphanProds = produtos
      .filter((p) => (!p.categoria_id || !knownCatIds.has(p.categoria_id)) && matchesFilter(p))
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

    if (orphanProds.length > 0) {
      groups.push({
        categoria: {
          id: '__sem_categoria__',
          nome: 'Sem Categoria',
          empresa_id: empresaId,
          restaurante_id: restauranteId,
          ordem: 9999,
          status: 'ativo',
          created_at: '',
          updated_at: '',
        },
        produtos: orphanProds,
      });
    }

    return groups;
  }, [categorias, sortedCategories, produtos, selectedCategory, statusFilter, searchQuery, empresaId, restauranteId]);

  const totalFilteredCount = useMemo(() => {
    return categoryGroups.reduce((acc, g) => acc + g.produtos.length, 0);
  }, [categoryGroups]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setIsModalOpen(true);
  };

  const openEditModal = (prod: Produto) => {
    setEditingProduct(prod);
    setIsModalOpen(true);
  };

  const handleToggleStatus = async (prod: Produto) => {
    const nextStatus = prod.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await updateProduto(prod.id, { status: nextStatus });
      onRefresh();
    } catch (err) {
      console.error('Erro ao alternar status do produto:', err);
    }
  };

  // Reordenação por setas dentro da mesma categoria
  const handleMoveOrderWithinCategory = async (
    catProds: Produto[],
    index: number,
    direction: 'up' | 'down'
  ) => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= catProds.length) return;

    const newOrderList = [...catProds];
    const [moved] = newOrderList.splice(index, 1);
    newOrderList.splice(targetIndex, 0, moved);

    // Atribui números sequenciais limpos (1, 2, 3...) dentro da categoria
    const itemsToUpdate = newOrderList.map((item, i) => ({
      id: item.id,
      ordem: i + 1,
    }));

    try {
      setIsSavingOrder(true);
      await reorderProdutos(itemsToUpdate);
      onRefresh();
    } catch (err) {
      console.error('Erro ao reordenar produtos:', err);
    } finally {
      setIsSavingOrder(false);
    }
  };

  // Drag and Drop de produtos dentro da mesma categoria
  const handleDragStart = (e: React.DragEvent, prodId: string) => {
    setDraggingProductId(prodId);
    e.dataTransfer.setData('text/plain', prodId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, targetProdId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverProductId !== targetProdId) {
      setDragOverProductId(targetProdId);
    }
  };

  const handleDragEnd = () => {
    setDraggingProductId(null);
    setDragOverProductId(null);
  };

  const handleDropOnProduct = async (
    e: React.DragEvent,
    targetProd: Produto,
    catProds: Produto[]
  ) => {
    e.preventDefault();
    setDragOverProductId(null);

    const sourceId = draggingProductId || e.dataTransfer.getData('text/plain');
    setDraggingProductId(null);

    if (!sourceId || sourceId === targetProd.id) return;

    const sourceIndex = catProds.findIndex((p) => p.id === sourceId);
    const targetIndex = catProds.findIndex((p) => p.id === targetProd.id);

    if (sourceIndex === -1 || targetIndex === -1) {
      // O item arrastado veio de outra categoria ou não foi encontrado
      return;
    }

    const reordered = [...catProds];
    const [moved] = reordered.splice(sourceIndex, 1);
    reordered.splice(targetIndex, 0, moved);

    // Atualiza com numeração limpa 1, 2, 3...
    const itemsToUpdate = reordered.map((item, i) => ({
      id: item.id,
      ordem: i + 1,
    }));

    try {
      setIsSavingOrder(true);
      await reorderProdutos(itemsToUpdate);
      onRefresh();
    } catch (err) {
      console.error('Erro ao salvar nova ordem arrastada:', err);
    } finally {
      setIsSavingOrder(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteProduto(deleteTarget.id);
      setDeleteTarget(null);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao excluir produto:', err);
      alert('Não foi possível excluir o produto.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-stone-900">Produtos do Cardápio</h3>
            <p className="text-xs text-stone-500">
              Itens organizados na mesma ordem e categorias do cardápio do cliente. Arraste para reordenar.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isSavingOrder && (
              <span className="inline-flex items-center gap-1.5 text-xs text-orange-600 font-semibold px-2.5 py-1 bg-orange-50 rounded-lg border border-orange-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Salvando ordem...
              </span>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white text-xs font-bold rounded-xl transition-all shadow-xs shadow-orange-600/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Produto</span>
            </button>
          </div>
        </div>

        {/* Filter Bar: Search, Category and Status */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-stone-100">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome ou ingrediente..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          {/* Category Dropdown */}
          <div className="relative">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
            >
              <option value="all">Todas as Categorias ({produtos.length} produtos)</option>
              {sortedCategories.map((c) => {
                const count = produtos.filter((p) => p.categoria_id === c.id).length;
                return (
                  <option key={c.id} value={c.id}>
                    {c.nome} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Todos ({produtos.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ativo')}
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'ativo'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Ativos ({produtos.filter((p) => p.status === 'ativo').length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inativo')}
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'inativo'
                  ? 'bg-white text-stone-700 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Pausados ({produtos.filter((p) => p.status === 'inativo').length})
            </button>
          </div>
        </div>
      </div>

      {/* Products List Grouped by Category */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
          <span className="text-xs font-medium text-stone-500">Carregando produtos do cardápio...</span>
        </div>
      ) : totalFilteredCount === 0 && !categoryGroups.some((g) => g.produtos.length > 0) ? (
        <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-600 mb-3">
            <Package className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-stone-800">Nenhum produto encontrado</h4>
          <p className="text-xs text-stone-500 max-w-sm mt-1">
            {searchQuery || selectedCategory !== 'all' || statusFilter !== 'all'
              ? 'Nenhum item corresponde aos filtros selecionados. Tente limpar os filtros.'
              : 'Você ainda não possui produtos cadastrados. Crie seu primeiro prato agora mesmo.'}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Produto</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {categoryGroups.map(({ categoria, produtos: catProds }) => {
            if (catProds.length === 0 && (searchQuery || statusFilter !== 'all')) {
              return null;
            }

            return (
              <div
                key={categoria.id}
                className="bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-5 shadow-xs space-y-3.5"
              >
                {/* Header da Categoria com mesma ordem do cardápio do cliente */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center font-bold">
                      <Folder className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm sm:text-base font-bold text-stone-900">
                          {categoria.nome}
                        </h4>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                          {catProds.length} {catProds.length === 1 ? 'item' : 'itens'}
                        </span>
                        {categoria.ordem !== undefined && categoria.id !== '__sem_categoria__' && (
                          <span className="text-[10px] text-stone-400 font-medium">
                            (Categoria #{categoria.ordem})
                          </span>
                        )}
                      </div>
                      {categoria.descricao && (
                        <p className="text-xs text-stone-500 mt-0.5">{categoria.descricao}</p>
                      )}
                    </div>
                  </div>

                  <span className="text-[11px] text-stone-400 font-medium self-start sm:self-auto flex items-center gap-1">
                    <GripVertical className="w-3.5 h-3.5 text-stone-400" />
                    Arraste os cards para definir a ordem nesta categoria
                  </span>
                </div>

                {/* Lista de Produtos da Categoria */}
                {catProds.length === 0 ? (
                  <div className="py-6 px-4 rounded-xl bg-stone-50/60 border border-dashed border-stone-200 text-center">
                    <p className="text-xs text-stone-500">Nenhum produto cadastrado nesta categoria.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {catProds.map((prod, index) => {
                      const isAtivo = prod.status === 'ativo';
                      const hasPromo = prod.preco_promocional && prod.preco_promocional < prod.preco;
                      const discount = hasPromo
                        ? Math.round(((prod.preco - prod.preco_promocional!) / prod.preco) * 100)
                        : null;
                      const isBeingDragged = draggingProductId === prod.id;
                      const isDragOver = dragOverProductId === prod.id;

                      return (
                        <div
                          key={prod.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, prod.id)}
                          onDragOver={(e) => handleDragOver(e, prod.id)}
                          onDragEnd={handleDragEnd}
                          onDrop={(e) => handleDropOnProduct(e, prod, catProds)}
                          className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 transition-all cursor-grab active:cursor-grabbing ${
                            isDragOver
                              ? 'border-orange-500 ring-2 ring-orange-500/30 scale-[1.01] bg-orange-50/30'
                              : isBeingDragged
                              ? 'opacity-40 border-dashed border-orange-400'
                              : isAtivo
                              ? 'border-stone-200/90 hover:border-orange-200 hover:shadow-sm'
                              : 'border-stone-200/60 opacity-70 bg-stone-50/60'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            {/* Grip & Reorder Arrows */}
                            <div className="flex items-center gap-1 flex-shrink-0 self-center">
                              <div
                                title="Segure e arraste para reordenar"
                                className="p-1 text-stone-300 hover:text-stone-600 transition-colors"
                              >
                                <GripVertical className="w-4 h-4" />
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveOrderWithinCategory(catProds, index, 'up');
                                  }}
                                  disabled={index === 0 || isSavingOrder}
                                  title="Mover para cima"
                                  className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-20 hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveOrderWithinCategory(catProds, index, 'down');
                                  }}
                                  disabled={index === catProds.length - 1 || isSavingOrder}
                                  title="Mover para baixo"
                                  className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-20 hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Product Image */}
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden flex-shrink-0 flex items-center justify-center relative">
                              {prod.imagem_url ? (
                                <img
                                  src={prod.imagem_url}
                                  alt={prod.nome}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <ImageIcon className="w-6 h-6 text-stone-400" />
                              )}

                              {hasPromo && (
                                <div className="absolute top-1 right-1 bg-orange-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs">
                                  -{discount}%
                                </div>
                              )}
                            </div>

                            {/* Product Details */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-900 text-white">
                                  #{index + 1}
                                </span>
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                                    isAtivo
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-stone-200 text-stone-600'
                                  }`}
                                >
                                  {isAtivo ? 'Ativo' : 'Pausado'}
                                </span>
                              </div>

                              <h4 className="text-sm font-bold text-stone-900 mt-1 truncate">
                                {prod.nome}
                              </h4>

                              {prod.descricao ? (
                                <p className="text-xs text-stone-500 line-clamp-2 mt-0.5 leading-relaxed">
                                  {prod.descricao}
                                </p>
                              ) : (
                                <p className="text-xs text-stone-400 italic mt-0.5">Sem descrição</p>
                              )}

                              {/* Preços */}
                              <div className="flex items-center gap-2 mt-2">
                                {hasPromo ? (
                                  <>
                                    <span className="text-sm font-black text-orange-600">
                                      R$ {prod.preco_promocional!.toFixed(2).replace('.', ',')}
                                    </span>
                                    <span className="text-xs text-stone-400 line-through">
                                      R$ {prod.preco.toFixed(2).replace('.', ',')}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-sm font-bold text-stone-900">
                                    R$ {prod.preco.toFixed(2).replace('.', ',')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Bottom Actions */}
                          <div className="flex items-center justify-between pt-3 border-t border-stone-100">
                            <span className="text-[11px] text-stone-400 font-medium">
                              Posição na categoria: <strong>#{index + 1}</strong>
                            </span>

                            <div className="flex items-center gap-1.5">
                              {/* Toggle Status Button */}
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(prod)}
                                title={isAtivo ? 'Pausar produto' : 'Ativar produto'}
                                className={`p-1.5 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                  isAtivo
                                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100'
                                    : 'border-stone-200 bg-stone-100 text-stone-600 hover:bg-stone-200'
                                }`}
                              >
                                {isAtivo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                <span className="text-xs">{isAtivo ? 'Ativo' : 'Pausado'}</span>
                              </button>

                              {/* Edit Button */}
                              <button
                                type="button"
                                onClick={() => openEditModal(prod)}
                                className="p-1.5 px-2.5 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                title="Editar produto"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>

                              {/* Delete Button */}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(prod)}
                                className="p-1.5 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors cursor-pointer"
                                title="Excluir produto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal for Create/Edit */}
      <ProdutoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        empresaId={empresaId}
        restauranteId={restauranteId}
        categories={sortedCategories}
        editingProduct={editingProduct}
        existingProducts={produtos}
        onSaved={onRefresh}
      />

      {/* Confirmation Modal for Delete */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Excluir Produto?"
        description={`Tem certeza que deseja excluir "${deleteTarget?.nome}"? Essa ação não pode ser desfeita.`}
        confirmLabel="Sim, Excluir Produto"
        isLoading={isDeleting}
      />
    </div>
  );
};

