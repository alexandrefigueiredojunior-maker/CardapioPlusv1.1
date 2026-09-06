import React, { useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Layers,
  ChevronDown,
  ChevronUp,
  Sliders,
  DollarSign,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { GrupoAdicional, Adicional } from '../../types';
import {
  createGrupoAdicional,
  updateGrupoAdicional,
  deleteGrupoAdicional,
  createAdicional,
  updateAdicional,
  deleteAdicional,
} from '../../lib/supabase';
import { ConfirmModal } from '../common/ConfirmModal';

interface AdicionaisTabProps {
  empresaId: string;
  restauranteId: string;
  grupos: GrupoAdicional[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const AdicionaisTab: React.FC<AdicionaisTabProps> = ({
  empresaId,
  restauranteId,
  grupos,
  isLoading,
  onRefresh,
}) => {
  // Group modal states
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GrupoAdicional | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupRequired, setGroupRequired] = useState(false);
  const [groupMin, setGroupMin] = useState(0);
  const [groupMax, setGroupMax] = useState(1);
  const [groupStatus, setGroupStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Option modal states
  const [isOptionModalOpen, setIsOptionModalOpen] = useState(false);
  const [targetGroupId, setTargetGroupId] = useState<string | null>(null);
  const [editingOption, setEditingOption] = useState<Adicional | null>(null);
  const [optionName, setOptionName] = useState('');
  const [optionPriceStr, setOptionPriceStr] = useState('');
  const [optionStatus, setOptionStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [isSavingOption, setIsSavingOption] = useState(false);
  const [optionError, setOptionError] = useState<string | null>(null);

  // Deletion modals
  const [deleteGroupTarget, setDeleteGroupTarget] = useState<GrupoAdicional | null>(null);
  const [deleteOptionTarget, setDeleteOptionTarget] = useState<Adicional | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Group Accordion Toggle
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const toggleExpand = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: prev[groupId] === undefined ? false : !prev[groupId],
    }));
  };

  // Group Handlers
  const openCreateGroupModal = () => {
    setEditingGroup(null);
    setGroupName('');
    setGroupDesc('');
    setGroupRequired(false);
    setGroupMin(0);
    setGroupMax(1);
    setGroupStatus('ativo');
    setGroupError(null);
    setIsGroupModalOpen(true);
  };

  const openEditGroupModal = (g: GrupoAdicional) => {
    setEditingGroup(g);
    setGroupName(g.nome);
    setGroupDesc(g.descricao || '');
    setGroupRequired(g.obrigatorio);
    setGroupMin(g.minimo);
    setGroupMax(g.maximo);
    setGroupStatus(g.status);
    setGroupError(null);
    setIsGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) {
      setGroupError('O nome do grupo de adicionais é obrigatório.');
      return;
    }

    if (groupMin < 0 || groupMax < 1 || groupMin > groupMax) {
      setGroupError('O limite mínimo não pode ser maior que o máximo.');
      return;
    }

    setIsSavingGroup(true);
    try {
      if (editingGroup) {
        await updateGrupoAdicional(editingGroup.id, {
          nome: groupName.trim(),
          descricao: groupDesc.trim() || undefined,
          obrigatorio: groupRequired,
          minimo: groupMin,
          maximo: groupMax,
          status: groupStatus,
        });
      } else {
        await createGrupoAdicional({
          empresaId,
          restauranteId,
          nome: groupName.trim(),
          descricao: groupDesc.trim() || undefined,
          obrigatorio: groupRequired,
          minimo: groupMin,
          maximo: groupMax,
          status: groupStatus,
        });
      }
      setIsGroupModalOpen(false);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao salvar grupo:', err);
      setGroupError(err.message || 'Falha ao salvar grupo.');
    } finally {
      setIsSavingGroup(false);
    }
  };

  const handleToggleGroupStatus = async (g: GrupoAdicional) => {
    const nextStatus = g.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await updateGrupoAdicional(g.id, { status: nextStatus });
      onRefresh();
    } catch (err) {
      console.error('Erro ao alternar status do grupo:', err);
    }
  };

  const confirmDeleteGroup = async () => {
    if (!deleteGroupTarget) return;
    setIsDeleting(true);
    try {
      await deleteGrupoAdicional(deleteGroupTarget.id);
      setDeleteGroupTarget(null);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao excluir grupo:', err);
      alert('Não foi possível excluir o grupo de adicionais.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Option Handlers
  const openCreateOptionModal = (groupId: string) => {
    setTargetGroupId(groupId);
    setEditingOption(null);
    setOptionName('');
    setOptionPriceStr('0,00');
    setOptionStatus('ativo');
    setOptionError(null);
    setIsOptionModalOpen(true);
  };

  const openEditOptionModal = (groupId: string, opt: Adicional) => {
    setTargetGroupId(groupId);
    setEditingOption(opt);
    setOptionName(opt.nome);
    setOptionPriceStr(opt.preco.toFixed(2).replace('.', ','));
    setOptionStatus(opt.status);
    setOptionError(null);
    setIsOptionModalOpen(true);
  };

  const handleSaveOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!optionName.trim()) {
      setOptionError('O nome da opção é obrigatório.');
      return;
    }

    const price = parseFloat(optionPriceStr.replace(',', '.')) || 0;
    if (price < 0) {
      setOptionError('O valor não pode ser negativo.');
      return;
    }

    if (!targetGroupId) return;

    setIsSavingOption(true);
    try {
      if (editingOption) {
        await updateAdicional(editingOption.id, {
          nome: optionName.trim(),
          preco: price,
          status: optionStatus,
        });
      } else {
        await createAdicional({
          empresaId,
          restauranteId,
          grupoId: targetGroupId,
          nome: optionName.trim(),
          preco: price,
          status: optionStatus,
        });
      }
      setIsOptionModalOpen(false);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao salvar opção:', err);
      setOptionError(err.message || 'Falha ao salvar opção.');
    } finally {
      setIsSavingOption(false);
    }
  };

  const handleToggleOptionStatus = async (opt: Adicional) => {
    const nextStatus = opt.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await updateAdicional(opt.id, { status: nextStatus });
      onRefresh();
    } catch (err) {
      console.error('Erro ao alternar status do adicional:', err);
    }
  };

  const confirmDeleteOption = async () => {
    if (!deleteOptionTarget) return;
    setIsDeleting(true);
    try {
      await deleteAdicional(deleteOptionTarget.id);
      setDeleteOptionTarget(null);
      onRefresh();
    } catch (err: any) {
      console.error('Erro ao excluir adicional:', err);
      alert('Não foi possível excluir o adicional.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-stone-900">Grupos de Adicionais & Complementos</h3>
          <p className="text-xs text-stone-500">
            Configure opções de personalização como molhos extras, ponto da carne, bordas recheadas e tamanhos
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateGroupModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs shadow-orange-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Grupo de Adicionais</span>
        </button>
      </div>

      {/* Groups List */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
          <span className="text-xs font-medium text-stone-500">Carregando grupos de adicionais...</span>
        </div>
      ) : grupos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-600 mb-3">
            <Sliders className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-stone-800">Nenhum grupo de complementos criado</h4>
          <p className="text-xs text-stone-500 max-w-sm mt-1">
            Crie grupos para que seus clientes possam escolher adicionais como "Bacon Extra", "Molho Barbecue", "Borda Catupiry".
          </p>
          <button
            type="button"
            onClick={openCreateGroupModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Primeiro Grupo</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {grupos.map((grupo) => {
            const isAtivo = grupo.status === 'ativo';
            const isExpanded = expandedGroups[grupo.id] !== false; // default expanded
            const options = grupo.adicionais || [];

            return (
              <div
                key={grupo.id}
                className={`bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden transition-all ${
                  !isAtivo && 'opacity-75 bg-stone-50/60'
                }`}
              >
                {/* Group Header */}
                <div className="p-4 bg-stone-50/50 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div
                    onClick={() => toggleExpand(grupo.id)}
                    className="flex items-center gap-3 cursor-pointer select-none flex-1 min-w-0"
                  >
                    <button
                      type="button"
                      className="p-1 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-200/50"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-stone-900 truncate">
                          {grupo.nome}
                        </span>
                        {grupo.obrigatorio ? (
                          <span className="text-[10px] bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full">
                            Obrigatório
                          </span>
                        ) : (
                          <span className="text-[10px] bg-stone-100 text-stone-600 font-medium px-2 py-0.5 rounded-full">
                            Opcional
                          </span>
                        )}
                        <span className="text-[10px] bg-orange-50 text-orange-700 border border-orange-200/60 font-semibold px-2 py-0.5 rounded-full">
                          Mín: {grupo.minimo} / Máx: {grupo.maximo}
                        </span>
                      </div>
                      {grupo.descricao && (
                        <p className="text-xs text-stone-500 line-clamp-1 mt-0.5">
                          {grupo.descricao}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Group Actions */}
                  <div className="flex items-center gap-1.5 self-end sm:self-center">
                    {/* Add Option Button */}
                    <button
                      type="button"
                      onClick={() => openCreateOptionModal(grupo.id)}
                      className="px-2.5 py-1.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Item</span>
                    </button>

                    {/* Toggle Status */}
                    <button
                      type="button"
                      onClick={() => handleToggleGroupStatus(grupo)}
                      title={isAtivo ? 'Pausar grupo' : 'Ativar grupo'}
                      className={`p-1.5 px-2 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors ${
                        isAtivo
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-stone-200 bg-stone-100 text-stone-600'
                      }`}
                    >
                      {isAtivo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>

                    {/* Edit Group */}
                    <button
                      type="button"
                      onClick={() => openEditGroupModal(grupo)}
                      className="p-1.5 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 transition-colors"
                      title="Editar configurações do grupo"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {/* Delete Group */}
                    <button
                      type="button"
                      onClick={() => setDeleteGroupTarget(grupo)}
                      className="p-1.5 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                      title="Excluir grupo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Group Items / Options List */}
                {isExpanded && (
                  <div className="p-4 bg-white">
                    {options.length === 0 ? (
                      <div className="py-4 text-center border border-dashed border-stone-200 rounded-xl">
                        <p className="text-xs text-stone-400">
                          Nenhum item cadastrado neste grupo ainda.
                        </p>
                        <button
                          type="button"
                          onClick={() => openCreateOptionModal(grupo.id)}
                          className="mt-2 text-xs font-bold text-orange-600 hover:text-orange-700 underline"
                        >
                          + Adicionar primeira opção
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {options.map((opt) => {
                          const isOptAtivo = opt.status === 'ativo';
                          return (
                            <div
                              key={opt.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                isOptAtivo
                                  ? 'border-stone-200/90 bg-stone-50/40 hover:border-stone-300'
                                  : 'border-stone-200 bg-stone-100/50 opacity-60'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-stone-900 truncate">
                                  {opt.nome}
                                </div>
                                <div className="text-xs font-semibold text-orange-600 mt-0.5">
                                  {opt.preco === 0
                                    ? 'Grátis (R$ 0,00)'
                                    : `+ R$ ${opt.preco.toFixed(2).replace('.', ',')}`}
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleOptionStatus(opt)}
                                  title={isOptAtivo ? 'Pausar item' : 'Ativar item'}
                                  className="p-1 rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-200/60"
                                >
                                  {isOptAtivo ? (
                                    <Eye className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5 text-stone-400" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditOptionModal(grupo.id, opt)}
                                  className="p-1 rounded-md text-stone-500 hover:text-stone-800 hover:bg-stone-200/60"
                                  title="Editar item"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteOptionTarget(opt)}
                                  className="p-1 rounded-md text-red-500 hover:text-red-700 hover:bg-red-100/60"
                                  title="Excluir item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create/Edit Group */}
      {isGroupModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  {editingGroup ? 'Editar Grupo de Complementos' : 'Novo Grupo de Complementos'}
                </h3>
                <p className="text-xs text-stone-500">
                  Defina as regras de seleção e obrigatoriedade
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGroupModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="p-6 overflow-y-auto space-y-4 flex-1">
              {groupError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{groupError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Nome do Grupo *
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Ex: Escolha o Ponto da Carne, Adicionais Extras, Molhos..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Descrição / Instrução (Opcional)
                </label>
                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Ex: Selecione até 3 opções"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Regras: Obrigatório e Limites */}
              <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-stone-800">Seleção Obrigatória?</span>
                    <p className="text-[11px] text-stone-500">O cliente é obrigado a escolher para prosseguir</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupRequired}
                      onChange={(e) => setGroupRequired(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-6 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-stone-200/60">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                      Quantidade Mínima
                    </label>
                    <input
                      type="number"
                      value={groupMin}
                      onChange={(e) => setGroupMin(Math.max(0, parseInt(e.target.value) || 0))}
                      min={0}
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                      Quantidade Máxima
                    </label>
                    <input
                      type="number"
                      value={groupMax}
                      onChange={(e) => setGroupMax(Math.max(1, parseInt(e.target.value) || 1))}
                      min={1}
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Status do Grupo
                </label>
                <select
                  value={groupStatus}
                  onChange={(e) => setGroupStatus(e.target.value as 'ativo' | 'inativo')}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                >
                  <option value="ativo">Ativo (Exibido aos clientes)</option>
                  <option value="inativo">Inativo (Pausado temporariamente)</option>
                </select>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsGroupModalOpen(false)}
                  disabled={isSavingGroup}
                  className="px-4 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingGroup}
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors shadow-xs shadow-orange-600/20 inline-flex items-center gap-1.5"
                >
                  {isSavingGroup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{editingGroup ? 'Salvar Alterações' : 'Criar Grupo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Option */}
      {isOptionModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  {editingOption ? 'Editar Item Adicional' : 'Novo Item Adicional'}
                </h3>
                <p className="text-xs text-stone-500">
                  Cadastre o nome e o acréscimo de valor
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOptionModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOption} className="p-6 space-y-4">
              {optionError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{optionError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Nome do Item *
                </label>
                <input
                  type="text"
                  value={optionName}
                  onChange={(e) => setOptionName(e.target.value)}
                  placeholder="Ex: Bacon Extra, Queijo Suíço, Molho Especial..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Valor Adicional (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-stone-400 font-semibold">R$</span>
                  <input
                    type="text"
                    value={optionPriceStr}
                    onChange={(e) => setOptionPriceStr(e.target.value)}
                    placeholder="0,00 (Deixe 0 para gratuito)"
                    className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
                <p className="text-[11px] text-stone-400 mt-1">Informe 0,00 caso a opção não tenha custo extra.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                  Status do Item
                </label>
                <select
                  value={optionStatus}
                  onChange={(e) => setOptionStatus(e.target.value as 'ativo' | 'inativo')}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsOptionModalOpen(false)}
                  disabled={isSavingOption}
                  className="px-4 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingOption}
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors shadow-xs shadow-orange-600/20 inline-flex items-center gap-1.5"
                >
                  {isSavingOption ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{editingOption ? 'Salvar Alterações' : 'Adicionar Item'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Group Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteGroupTarget)}
        onClose={() => setDeleteGroupTarget(null)}
        onConfirm={confirmDeleteGroup}
        title="Excluir Grupo de Adicionais?"
        description={`Tem certeza que deseja excluir o grupo "${deleteGroupTarget?.nome}" e todas as suas opções?`}
        confirmLabel="Sim, Excluir Grupo"
        isLoading={isDeleting}
      />

      {/* Delete Option Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteOptionTarget)}
        onClose={() => setDeleteOptionTarget(null)}
        onConfirm={confirmDeleteOption}
        title="Excluir Opção Adicional?"
        description={`Tem certeza que deseja excluir a opção "${deleteOptionTarget?.nome}"?`}
        confirmLabel="Sim, Excluir Opção"
        isLoading={isDeleting}
      />
    </div>
  );
};
