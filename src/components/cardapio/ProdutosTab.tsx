import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Tag,
  Loader2,
  Package,
  Sparkles,
  CheckCircle2,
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

  const filteredProdutos = useMemo(() => {
    return produtos.filter((p) => {
      // Category filter
      if (selectedCategory !== 'all' && p.categoria_id !== selectedCategory) {
        return false;
      }
      // Status filter
      if (statusFilter !== 'all' && p.status !== statusFilter) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = p.nome.toLowerCase().includes(q);
        const matchesDesc = p.descricao?.toLowerCase().includes(q);
        return matchesName || matchesDesc;
      }
      return true;
    });
  }, [produtos, selectedCategory, statusFilter, searchQuery]);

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

  const handleMoveOrder = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= filteredProdutos.length) return;

    const currentItem = filteredProdutos[index];
    const targetItem = filteredProdutos[targetIndex];

    const currentOrder = currentItem.ordem || index;
    const targetOrder = targetItem.ordem || targetIndex;

    const itemsToUpdate = [
      { id: currentItem.id, ordem: targetOrder },
      { id: targetItem.id, ordem: currentOrder === targetOrder ? (direction === 'up' ? targetOrder - 1 : targetOrder + 1) : currentOrder },
    ];

    try {
      await reorderProdutos(itemsToUpdate);
      onRefresh();
    } catch (err) {
      console.error('Erro ao reordenar produtos:', err);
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
              Gerencie pratos, lanches, bebidas, preços normais e promocionais
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs shadow-orange-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Produto</span>
          </button>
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
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            >
              <option value="all">Todas as Categorias ({produtos.length})</option>
              {categorias.map((c) => {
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
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all ${
                statusFilter === 'all'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ativo')}
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all ${
                statusFilter === 'ativo'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Ativos
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inativo')}
              className={`flex-1 py-1 text-xs font-semibold rounded-lg transition-all ${
                statusFilter === 'inativo'
                  ? 'bg-white text-stone-700 shadow-xs'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Pausados
            </button>
          </div>
        </div>
      </div>

      {/* Products Grid / List */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
          <span className="text-xs font-medium text-stone-500">Carregando produtos...</span>
        </div>
      ) : filteredProdutos.length === 0 ? (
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
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Produto</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredProdutos.map((prod, index) => {
            const isAtivo = prod.status === 'ativo';
            const hasPromo = prod.preco_promocional && prod.preco_promocional < prod.preco;
            const discount = hasPromo
              ? Math.round(((prod.preco - prod.preco_promocional!) / prod.preco) * 100)
              : null;

            return (
              <div
                key={prod.id}
                className={`bg-white rounded-2xl border border-stone-200/80 p-4 shadow-xs flex flex-col justify-between gap-3 transition-all ${
                  isAtivo ? 'hover:border-stone-300 hover:shadow-sm' : 'opacity-70 bg-stone-50/60'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  {/* Reorder Buttons */}
                  <div className="flex flex-col gap-0.5 mt-1">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, 'up')}
                      disabled={index === 0}
                      title="Mover para cima"
                      className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-20 hover:bg-stone-100 rounded transition-colors"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, 'down')}
                      disabled={index === filteredProdutos.length - 1}
                      title="Mover para baixo"
                      className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-20 hover:bg-stone-100 rounded transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Product Image */}
                  <div className="w-20 h-20 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden flex-shrink-0 flex items-center justify-center relative">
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
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-stone-100 text-stone-600">
                        {prod.categoria?.nome || 'Sem categoria'}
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
                    Ordem #{prod.ordem || 0}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {/* Toggle Status Button */}
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(prod)}
                      title={isAtivo ? 'Pausar produto' : 'Ativar produto'}
                      className={`p-1.5 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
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
                      className="p-1.5 px-2.5 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      title="Editar produto"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    {/* Delete Button */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prod)}
                      className="p-1.5 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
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

      {/* Modal for Create/Edit */}
      <ProdutoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        empresaId={empresaId}
        restauranteId={restauranteId}
        categories={categorias}
        editingProduct={editingProduct}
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
