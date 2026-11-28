import React, { useState, useEffect } from 'react';
import { X, Check, Loader2, DollarSign, Tag, AlertCircle, Sparkles, PlusCircle, CheckSquare, Square } from 'lucide-react';
import { Categoria, Produto, GrupoAdicional, Adicional } from '../../types';
import { createProduto, updateProduto, fetchGruposAdicionais } from '../../lib/supabase';
import { ImageUpload } from '../common/ImageUpload';

interface ProdutoModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  restauranteId: string;
  categories: Categoria[];
  editingProduct?: Produto | null;
  existingProducts?: Produto[];
  onSaved: () => void;
}

export const ProdutoModal: React.FC<ProdutoModalProps> = ({
  isOpen,
  onClose,
  empresaId,
  restauranteId,
  categories,
  editingProduct,
  existingProducts = [],
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceStr, setPriceStr] = useState('');
  const [promoPriceStr, setPromoPriceStr] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [order, setOrder] = useState(0);
  const [selectedAdicionaisIds, setSelectedAdicionaisIds] = useState<string[]>([]);
  const [gruposAdicionais, setGruposAdicionais] = useState<GrupoAdicional[]>([]);
  const [isLoadingAdicionais, setIsLoadingAdicionais] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Carregar grupos e adicionais pertencentes ao restaurante
  useEffect(() => {
    if (isOpen && restauranteId) {
      setIsLoadingAdicionais(true);
      fetchGruposAdicionais(restauranteId)
        .then((grupos) => {
          setGruposAdicionais(grupos);
        })
        .catch((err) => {
          console.error('Erro ao carregar adicionais do restaurante:', err);
        })
        .finally(() => {
          setIsLoadingAdicionais(false);
        });
    }
  }, [isOpen, restauranteId]);

  useEffect(() => {
    if (!isOpen) return;

    if (editingProduct) {
      setName(editingProduct.nome || '');
      setDescription(editingProduct.descricao || '');
      setCategoryId(editingProduct.categoria_id || (categories.length > 0 ? categories[0].id : ''));
      setPriceStr(
        editingProduct.preco !== null && editingProduct.preco !== undefined
          ? Number(editingProduct.preco).toFixed(2)
          : ''
      );
      setPromoPriceStr(
        editingProduct.preco_promocional !== null &&
          editingProduct.preco_promocional !== undefined &&
          Number(editingProduct.preco_promocional) > 0
          ? Number(editingProduct.preco_promocional).toFixed(2)
          : ''
      );
      setImageUrl(editingProduct.imagem_url || '');
      setStatus(editingProduct.status || 'ativo');
      setOrder(editingProduct.ordem ?? 0);
      setSelectedAdicionaisIds(
        Array.isArray(editingProduct.adicionais_ids) ? editingProduct.adicionais_ids : []
      );
    } else {
      const targetCatId = categories.length > 0 ? categories[0].id : '';
      setName('');
      setDescription('');
      setCategoryId(targetCatId);
      setPriceStr('');
      setPromoPriceStr('');
      setImageUrl('');
      setStatus('ativo');
      // Próxima ordem dentro da categoria selecionada
      const prodsInCat = existingProducts.filter((p) => p.categoria_id === targetCatId);
      const maxOrd = prodsInCat.length > 0 ? Math.max(...prodsInCat.map((p) => p.ordem || 0)) : 0;
      setOrder(prodsInCat.length > 0 ? maxOrd + 1 : 1);
      setSelectedAdicionaisIds([]);
    }
    setErrorMsg(null);
  }, [editingProduct, isOpen]);

  if (!isOpen) return null;

  const numPrice = parseFloat(priceStr.replace(',', '.'));
  const numPromo = promoPriceStr ? parseFloat(promoPriceStr.replace(',', '.')) : null;

  const discountPercentage =
    numPrice && numPromo && numPromo < numPrice
      ? Math.round(((numPrice - numPromo) / numPrice) * 100)
      : null;

  const handleToggleAdicional = (adicionalId: string) => {
    setSelectedAdicionaisIds((prev) =>
      prev.includes(adicionalId)
        ? prev.filter((id) => id !== adicionalId)
        : [...prev, adicionalId]
    );
  };

  const allAvailableAdicionais = gruposAdicionais.flatMap((g) => g.adicionais || []);
  const allAvailableIds = allAvailableAdicionais.map((a) => a.id);

  const handleSelectAllAdicionais = () => {
    setSelectedAdicionaisIds(allAvailableIds);
  };

  const handleDeselectAllAdicionais = () => {
    setSelectedAdicionaisIds([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('O nome do produto é obrigatório.');
      return;
    }

    if (!categoryId) {
      setErrorMsg('Selecione uma categoria para o produto.');
      return;
    }

    if (isNaN(numPrice) || numPrice <= 0) {
      setErrorMsg('Informe um preço válido maior que zero.');
      return;
    }

    if (numPromo !== null && !isNaN(numPromo)) {
      if (numPromo >= numPrice) {
        setErrorMsg('O preço promocional deve ser menor que o preço normal.');
        return;
      }
      if (numPromo <= 0) {
        setErrorMsg('O preço promocional deve ser maior que zero.');
        return;
      }
    }

    setIsSaving(true);
    try {
      if (editingProduct) {
        await updateProduto(editingProduct.id, {
          categoria_id: categoryId,
          nome: name.trim(),
          descricao: description.trim() || undefined,
          preco: numPrice,
          preco_promocional: numPromo,
          imagem_url: imageUrl || undefined,
          status,
          ordem: order,
          adicionais_ids: selectedAdicionaisIds,
        });
      } else {
        await createProduto({
          empresaId,
          restauranteId,
          categoriaId: categoryId,
          nome: name.trim(),
          descricao: description.trim() || undefined,
          preco: numPrice,
          preco_promocional: numPromo,
          imagem_url: imageUrl || undefined,
          status,
          ordem: order,
          adicionais_ids: selectedAdicionaisIds,
        });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      console.error('Erro ao salvar produto:', err);
      setErrorMsg(err.message || 'Erro ao salvar produto no banco.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
          <div>
            <h3 className="text-base font-bold text-stone-900">
              {editingProduct ? 'Editar Produto' : 'Novo Produto'}
            </h3>
            <p className="text-xs text-stone-500">
              {editingProduct
                ? `Editando detalhes de ${editingProduct.nome}`
                : 'Cadastre um item com preços, foto, categoria e adicionais'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Nome e Categoria */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Nome do Produto *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Burger Bacon Smash, Coca-Cola 350ml..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Categoria *
              </label>
              <select
                value={categoryId}
                onChange={(e) => {
                  const newCatId = e.target.value;
                  setCategoryId(newCatId);
                  if (!editingProduct) {
                    const prodsInCat = existingProducts.filter((p) => p.categoria_id === newCatId);
                    const maxOrd = prodsInCat.length > 0 ? Math.max(...prodsInCat.map((p) => p.ordem || 0)) : 0;
                    setOrder(prodsInCat.length > 0 ? maxOrd + 1 : 1);
                  }
                }}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                required
              >
                {categories.length === 0 ? (
                  <option value="">Nenhuma categoria</option>
                ) : (
                  categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Descrição detalhada (Ingredientes, tamanho, etc.)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Dois burgers de 90g prensados na chapa, queijo cheddar cremoso derretido, tiras de bacon crocante no pão brioche amanteigado..."
              rows={3}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 resize-none"
            />
          </div>

          {/* Preços */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-stone-50/80 rounded-2xl border border-stone-200/80">
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Preço Regular (R$) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-stone-400 font-semibold">R$</span>
                <input
                  type="text"
                  value={priceStr}
                  onChange={(e) => setPriceStr(e.target.value)}
                  placeholder="0,00"
                  className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider">
                  Preço Promocional (R$)
                </label>
                {discountPercentage !== null && (
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                    <Sparkles className="w-3 h-3" />
                    -{discountPercentage}% OFF
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-stone-400 font-semibold">R$</span>
                <input
                  type="text"
                  value={promoPriceStr}
                  onChange={(e) => setPromoPriceStr(e.target.value)}
                  placeholder="Opcional"
                  className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 font-bold text-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* SEÇÃO: ADICIONAIS */}
          <div className="p-4 bg-stone-50/90 rounded-2xl border border-stone-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                    Adicionais
                  </h4>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 font-bold">
                    {selectedAdicionaisIds.length} selecionado(s)
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Marque os adicionais que o cliente poderá escolher para este produto
                </p>
              </div>

              {allAvailableAdicionais.length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectAllAdicionais}
                    className="text-orange-600 hover:text-orange-700 font-semibold hover:underline cursor-pointer"
                  >
                    Marcar todos
                  </button>
                  <span className="text-stone-300">|</span>
                  <button
                    type="button"
                    onClick={handleDeselectAllAdicionais}
                    className="text-stone-500 hover:text-stone-700 font-semibold hover:underline cursor-pointer"
                  >
                    Desmarcar todos
                  </button>
                </div>
              )}
            </div>

            {isLoadingAdicionais ? (
              <div className="py-6 flex items-center justify-center gap-2 text-stone-500 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                <span>Carregando adicionais do restaurante...</span>
              </div>
            ) : allAvailableAdicionais.length === 0 ? (
              <div className="py-4 px-3 rounded-xl bg-white border border-dashed border-stone-200 text-center">
                <p className="text-xs text-stone-500">
                  Nenhum adicional cadastrado para este restaurante.
                </p>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Você pode cadastrar adicionais na aba "Adicionais" do cardápio.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                {gruposAdicionais.map((grupo) => {
                  const adics = (grupo.adicionais || []).filter(
                    (a) => a.restaurante_id === restauranteId
                  );
                  if (adics.length === 0) return null;

                  return (
                    <div key={grupo.id} className="bg-white rounded-xl border border-stone-200/80 p-3 space-y-2">
                      <div className="flex items-center justify-between border-b border-stone-100 pb-1.5">
                        <span className="text-xs font-bold text-stone-800">{grupo.nome}</span>
                        <span className="text-[10px] text-stone-400">
                          {grupo.obrigatorio ? 'Obrigatório' : 'Opcional'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                        {adics.map((adic) => {
                          const isChecked = selectedAdicionaisIds.includes(adic.id);
                          return (
                            <label
                              key={adic.id}
                              className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer select-none transition-all ${
                                isChecked
                                  ? 'bg-orange-50/70 border-orange-300 text-stone-900 font-medium'
                                  : 'bg-stone-50/60 border-stone-200 text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0 pr-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleAdicional(adic.id)}
                                  className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500 border-stone-300 cursor-pointer accent-orange-600"
                                />
                                <span className="truncate" title={adic.nome}>
                                  {adic.nome}
                                </span>
                              </div>
                              <span className="text-[11px] font-bold text-stone-600 whitespace-nowrap">
                                {adic.preco && adic.preco > 0
                                  ? `R$ ${adic.preco.toFixed(2)}`
                                  : 'Grátis'}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Imagem do Produto */}
          <ImageUpload
            value={imageUrl}
            onChange={setImageUrl}
            folder="produtos"
            restauranteId={restauranteId}
            label="Foto do Produto"
          />

          {/* Status e Ordem */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Status do Produto
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'ativo' | 'inativo')}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              >
                <option value="ativo">Ativo (Disponível no cardápio)</option>
                <option value="inativo">Inativo (Pausado)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Ordem na Categoria
              </label>
              <input
                type="number"
                value={order}
                onChange={(e) => setOrder(Number(e.target.value))}
                min={0}
                placeholder="1"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
              <p className="text-[10px] text-stone-400 mt-1">
                Posição do item dentro desta categoria (1, 2, 3...)
              </p>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors shadow-xs shadow-orange-600/20 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingProduct ? 'Salvar Alterações' : 'Cadastrar Produto'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

