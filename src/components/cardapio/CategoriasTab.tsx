import React, { useState } from 'react';
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, FolderPlus, Check, X, Eye, EyeOff, Layers, Image as ImageIcon, Loader2 } from 'lucide-react';
import { Categoria } from '../../types';
import { createCategoria, updateCategoria, deleteCategoria, reorderCategorias } from '../../lib/supabase';
import { ImageUpload } from '../common/ImageUpload';
import { ConfirmModal } from '../common/ConfirmModal';

interface CategoriasTabProps {
  empresaId: string;
  restauranteId: string;
  categorias: Categoria[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const CategoriasTab: React.FC<CategoriasTabProps> = ({
  empresaId,
  restauranteId,
  categorias,
  isLoading,
  onRefresh,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Categoria | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [order, setOrder] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Deletion modal state
  const [deleteTarget, setDeleteTarget] = useState<Categoria | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openCreateModal = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setImageUrl('');
    setStatus('ativo');
    setOrder(categorias.length > 0 ? Math.max(...categorias.map((c) => c.ordem || 0)) + 1 : 1);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (cat: Categoria) => {
    setEditingCategory(cat);
    setName(cat.nome);
    setDescription(cat.descricao || '');
    setImageUrl(cat.imagem_url || '');
    setStatus(cat.status);
    setOrder(cat.ordem || 0);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('O nome da categoria é obrigatório.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (editingCategory) {
        await updateCategoria(editingCategory.id, {
          nome: name.trim(),
          descricao: description.trim() || undefined,
          imagem_url: imageUrl || undefined,
          status,
          ordem: order,
        });
      } else {
        await createCategoria({
          empresaId,
          restauranteId,
          nome: name.trim(),
          descricao: description.trim() || undefined,
          imagem_url: imageUrl || undefined,
          status,
          ordem: order,
        });
      }
      setIsModalOpen(false);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao salvar categoria:', err);
      setErrorMsg(err.message || 'Erro ao salvar categoria no banco.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (cat: Categoria) => {
    const nextStatus = cat.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await updateCategoria(cat.id, { status: nextStatus });
      onRefresh();
    } catch (err) {
      console.error('Erro ao alternar status:', err);
    }
  };

  const handleMoveOrder = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= categorias.length) return;

    const currentItem = categorias[index];
    const targetItem = categorias[targetIndex];

    const currentOrder = currentItem.ordem || index;
    const targetOrder = targetItem.ordem || targetIndex;

    const itemsToUpdate = [
      { id: currentItem.id, ordem: targetOrder },
      { id: targetItem.id, ordem: currentOrder === targetOrder ? (direction === 'up' ? targetOrder - 1 : targetOrder + 1) : currentOrder },
    ];

    try {
      await reorderCategorias(itemsToUpdate);
      onRefresh();
    } catch (err) {
      console.error('Erro ao reordenar categorias:', err);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteCategoria(deleteTarget.id);
      setDeleteTarget(null);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao excluir categoria:', err);
      alert('Não foi possível excluir a categoria. Verifique se existem produtos associados.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-stone-900">Categorias do Cardápio</h3>
          <p className="text-xs text-stone-500">
            Organize os grupos do seu cardápio como Burgers, Bebidas, Sobremesas
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs shadow-orange-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Nova Categoria</span>
        </button>
      </div>

      {/* Categories List */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
          <span className="text-xs font-medium text-stone-500">Carregando categorias...</span>
        </div>
      ) : categorias.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-600 mb-3">
            <Layers className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-stone-800">Nenhuma categoria cadastrada</h4>
          <p className="text-xs text-stone-500 max-w-sm mt-1">
            Crie sua primeira categoria para começar a cadastrar os itens do seu cardápio.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Criar Primeira Categoria</span>
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
          <div className="divide-y divide-stone-100">
            {categorias.map((cat, index) => {
              const isAtivo = cat.status === 'ativo';
              return (
                <div
                  key={cat.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isAtivo ? 'hover:bg-stone-50/70' : 'bg-stone-50/40 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {/* Reorder Buttons */}
                    <div className="flex flex-col gap-0.5">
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
                        disabled={index === categorias.length - 1}
                        title="Mover para baixo"
                        className="p-1 text-stone-400 hover:text-stone-700 disabled:opacity-20 hover:bg-stone-100 rounded transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Image / Icon */}
                    <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden flex-shrink-0 flex items-center justify-center">
                      {cat.imagem_url ? (
                        <img
                          src={cat.imagem_url}
                          alt={cat.nome}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-stone-400" />
                      )}
                    </div>

                    {/* Info */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-stone-900 truncate">
                          {cat.nome}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                            isAtivo
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : 'bg-stone-100 text-stone-500 border border-stone-200'
                          }`}
                        >
                          {isAtivo ? 'Ativa' : 'Inativa'}
                        </span>
                      </div>
                      {cat.descricao ? (
                        <p className="text-xs text-stone-500 line-clamp-1 mt-0.5">
                          {cat.descricao}
                        </p>
                      ) : (
                        <p className="text-xs text-stone-400 italic mt-0.5">Sem descrição</p>
                      )}
                      <div className="text-[11px] text-stone-400 font-medium mt-1">
                        {cat.produtos_count || 0} {(cat.produtos_count === 1) ? 'produto cadastrado' : 'produtos cadastrados'} • Ordem #{cat.ordem}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 self-end sm:self-center">
                    {/* Toggle Status Button */}
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(cat)}
                      title={isAtivo ? 'Desativar categoria' : 'Ativar categoria'}
                      className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        isAtivo
                          ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100'
                          : 'border-stone-200 bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {isAtivo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span className="hidden md:inline">{isAtivo ? 'Ativa' : 'Inativa'}</span>
                    </button>

                    {/* Edit Button */}
                    <button
                      type="button"
                      onClick={() => openEditModal(cat)}
                      className="p-2 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 transition-colors"
                      title="Editar categoria"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {/* Delete Button */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cat)}
                      className="p-2 rounded-xl border border-red-200 bg-red-50/60 text-red-600 hover:bg-red-100 transition-colors"
                      title="Excluir categoria"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Category Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
                </h3>
                <p className="text-xs text-stone-500">
                  {editingCategory ? `Alterando dados de ${editingCategory.nome}` : 'Adicione uma nova seção ao cardápio'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 flex-1">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <X className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Nome da Categoria *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Hambúrgueres Artesanais, Bebidas, Pizzas..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Descrição (Opcional)
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Nossos burgers são preparados com blend fresco de 180g..."
                  rows={2}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 resize-none"
                />
              </div>

              {/* Image Upload Component */}
              <ImageUpload
                value={imageUrl}
                onChange={setImageUrl}
                folder="categorias"
                restauranteId={restauranteId}
                label="Imagem de Capa da Categoria (Opcional)"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                    Ordem de Exibição
                  </label>
                  <input
                    type="number"
                    value={order}
                    onChange={(e) => setOrder(Number(e.target.value))}
                    min={0}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'ativo' | 'inativo')}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  >
                    <option value="ativo">Ativa (Visível)</option>
                    <option value="inativo">Inativa (Oculta)</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSaving}
                  className="px-4 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors shadow-xs shadow-orange-600/20 inline-flex items-center gap-1.5"
                >
                  {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{editingCategory ? 'Salvar Alterações' : 'Criar Categoria'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Delete */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Excluir Categoria?"
        description={`Tem certeza que deseja excluir a categoria "${deleteTarget?.nome}"? Todos os produtos vinculados poderão ficar sem categoria.`}
        confirmLabel="Sim, Excluir Categoria"
        isLoading={isDeleting}
      />
    </div>
  );
};
