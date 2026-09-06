import React, { useState, useEffect, useCallback } from 'react';
import { Layers, Package, Sliders, RefreshCw, AlertCircle } from 'lucide-react';
import { RestaurantUser, Categoria, Produto, GrupoAdicional } from '../../types';
import { fetchCategorias, fetchProdutos, fetchGruposAdicionais } from '../../lib/supabase';
import { CategoriasTab } from './CategoriasTab';
import { ProdutosTab } from './ProdutosTab';
import { AdicionaisTab } from './AdicionaisTab';

interface CardapioViewProps {
  user: RestaurantUser;
}

type CardapioSubTab = 'categorias' | 'produtos' | 'adicionais';

export const CardapioView: React.FC<CardapioViewProps> = ({ user }) => {
  const [activeSubTab, setActiveSubTab] = useState<CardapioSubTab>('produtos');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [grupos, setGrupos] = useState<GrupoAdicional[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user.restauranteId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [catList, prodList, groupList] = await Promise.all([
        fetchCategorias(user.restauranteId),
        fetchProdutos(user.restauranteId),
        fetchGruposAdicionais(user.restauranteId),
      ]);
      setCategorias(catList);
      setProdutos(prodList);
      setGrupos(groupList);
    } catch (err: any) {
      console.error('Erro ao carregar dados do cardápio:', err);
      setErrorMsg('Não foi possível carregar as informações do cardápio.');
    } finally {
      setIsLoading(false);
    }
  }, [user.restauranteId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-stone-100 overflow-y-auto">
      {/* Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-20 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-stone-900">Cardápio</h1>
              <span className="text-xs px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200/60 font-bold">
                {user.restaurantName}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Gerenciamento completo de categorias, pratos, preços e complementos
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              title="Atualizar dados"
              className="p-2 text-stone-500 hover:text-stone-800 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-xl transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Subtabs Switcher */}
        <div className="flex items-center gap-2 mt-4 pt-2 border-t border-stone-100 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('produtos')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              activeSubTab === 'produtos'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Produtos</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                activeSubTab === 'produtos' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'
              }`}
            >
              {produtos.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('categorias')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              activeSubTab === 'categorias'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Categorias</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                activeSubTab === 'categorias' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'
              }`}
            >
              {categorias.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('adicionais')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              activeSubTab === 'adicionais'
                ? 'bg-orange-600 text-white shadow-xs shadow-orange-600/20'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Adicionais</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                activeSubTab === 'adicionais' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'
              }`}
            >
              {grupos.length}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content Body */}
      <main className="p-6 max-w-7xl w-full mx-auto">
        {errorMsg && (
          <div className="mb-4 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="text-xs font-bold text-red-800 underline"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {activeSubTab === 'produtos' && (
          <ProdutosTab
            empresaId={user.empresaId}
            restauranteId={user.restauranteId}
            categorias={categorias}
            produtos={produtos}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        )}

        {activeSubTab === 'categorias' && (
          <CategoriasTab
            empresaId={user.empresaId}
            restauranteId={user.restauranteId}
            categorias={categorias}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        )}

        {activeSubTab === 'adicionais' && (
          <AdicionaisTab
            empresaId={user.empresaId}
            restauranteId={user.restauranteId}
            grupos={grupos}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        )}
      </main>
    </div>
  );
};
