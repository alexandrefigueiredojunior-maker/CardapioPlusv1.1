import React, { useState, useEffect, useCallback } from 'react';
import { Tag, Sparkles, Award, Gift, Users, RefreshCw } from 'lucide-react';
import { useRestaurant } from '../../context/RestaurantContext';
import { Restaurante, Cupom, PromocaoAcumulo, PromocaoProgressoCliente, RecompensaFidelidade, ClienteResumoFidelidade } from '../../types';
import {
  fetchAdminCupons,
  createAdminCupom,
  updateAdminCupom,
  deleteAdminCupom,
  toggleAdminCupomStatus,
  fetchAdminPromocoes,
  createAdminPromocao,
  updateAdminPromocao,
  deleteAdminPromocao,
  fetchAdminPromocoesProgresso,
  fetchAdminRecompensas,
  createAdminRecompensa,
  updateAdminRecompensa,
  deleteAdminRecompensa,
  updateRestauranteFidelidadeConfig,
  fetchAdminClientesFidelidade,
} from '../../lib/supabase';
import { CuponsTab } from './CuponsTab';
import { CupomModal } from './CupomModal';
import { PromocoesTab } from './PromocoesTab';
import { PromocaoModal } from './PromocaoModal';
import { FidelidadeConfigTab } from './FidelidadeConfigTab';
import { RecompensasTab } from './RecompensasTab';
import { RecompensaModal } from './RecompensaModal';
import { ClientesFidelidadeTab } from './ClientesFidelidadeTab';

interface PromocoesFidelidadeViewProps {
  restaurant: Restaurante | null;
  onRefreshRestaurant?: (options?: { background?: boolean }) => void;
}

type PromoSubTab = 'cupons' | 'promocoes' | 'fidelidade' | 'recompensas' | 'clientes';

export const PromocoesFidelidadeView: React.FC<PromocoesFidelidadeViewProps> = ({
  restaurant,
  onRefreshRestaurant,
}) => {
  const { updateRestaurante } = useRestaurant();
  const [activeSubTab, setActiveSubTab] = useState<PromoSubTab>('cupons');

  // Dados
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [promocoes, setPromocoes] = useState<PromocaoAcumulo[]>([]);
  const [progressoClientes, setProgressoClientes] = useState<PromocaoProgressoCliente[]>([]);
  const [recompensas, setRecompensas] = useState<RecompensaFidelidade[]>([]);
  const [clientes, setClientes] = useState<ClienteResumoFidelidade[]>([]);

  // Modais
  const [isCupomModalOpen, setIsCupomModalOpen] = useState(false);
  const [cupomToEdit, setCupomToEdit] = useState<Cupom | null>(null);

  const [isPromocaoModalOpen, setIsPromocaoModalOpen] = useState(false);
  const [promocaoToEdit, setPromocaoToEdit] = useState<PromocaoAcumulo | null>(null);

  const [isRecompensaModalOpen, setIsRecompensaModalOpen] = useState(false);
  const [recompensaToEdit, setRecompensaToEdit] = useState<RecompensaFidelidade | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const restauranteId = restaurant?.id || '';
  const empresaId = restaurant?.empresa_id || '';

  // Carregamento de dados
  const loadAllData = useCallback(async (isRefresh = false) => {
    if (!restauranteId) return;

    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const [cuponsRes, promocoesRes, progressoRes, recompensasRes, clientesRes] =
        await Promise.all([
          fetchAdminCupons(restauranteId),
          fetchAdminPromocoes(restauranteId),
          fetchAdminPromocoesProgresso(restauranteId),
          fetchAdminRecompensas(restauranteId),
          fetchAdminClientesFidelidade(restauranteId),
        ]);

      setCupons(cuponsRes);
      setPromocoes(promocoesRes);
      setProgressoClientes(progressoRes);
      setRecompensas(recompensasRes);
      setClientes(clientesRes);
    } catch (err) {
      console.warn('Aviso ao carregar dados do módulo:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [restauranteId]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Handlers para Cupons
  const handleSaveCupom = async (cupomData: any) => {
    if (cupomToEdit) {
      await updateAdminCupom(cupomToEdit.id, {
        ...cupomData,
        empresa_id: empresaId,
        restaurante_id: restauranteId,
      });
    } else {
      await createAdminCupom({
        ...cupomData,
        empresa_id: empresaId,
        restaurante_id: restauranteId,
      });
    }
    await loadAllData(true);
  };

  const handleDeleteCupom = async (cupomId: string) => {
    await deleteAdminCupom(cupomId);
    setCupons((prev) => prev.filter((c) => c.id !== cupomId));
  };

  const handleToggleCupomStatus = async (cupomId: string, currentStatus: 'ativo' | 'inativo') => {
    const newStatus = await toggleAdminCupomStatus(cupomId, currentStatus);
    setCupons((prev) =>
      prev.map((c) => (c.id === cupomId ? { ...c, status: newStatus } : c))
    );
  };

  // Handlers para Promoções
  const handleSavePromocao = async (promocaoData: any) => {
    if (promocaoToEdit) {
      await updateAdminPromocao(promocaoToEdit.id, promocaoData);
    } else {
      await createAdminPromocao({
        ...promocaoData,
        empresa_id: empresaId,
        restaurante_id: restauranteId,
      });
    }
    await loadAllData(true);
  };

  const handleDeletePromocao = async (promocaoId: string) => {
    await deleteAdminPromocao(promocaoId);
    setPromocoes((prev) => prev.filter((p) => p.id !== promocaoId));
  };

  const handleTogglePromocaoStatus = async (
    promocaoId: string,
    newStatus: 'ativo' | 'pausado' | 'encerrado'
  ) => {
    await updateAdminPromocao(promocaoId, { status: newStatus });
    setPromocoes((prev) =>
      prev.map((p) => (p.id === promocaoId ? { ...p, status: newStatus } : p))
    );
  };

  // Handlers para Recompensas
  const handleSaveRecompensa = async (recompensaData: any) => {
    if (recompensaToEdit) {
      await updateAdminRecompensa(recompensaToEdit.id, recompensaData);
    } else {
      await createAdminRecompensa({
        ...recompensaData,
        restaurante_id: restauranteId,
      });
    }
    await loadAllData(true);
  };

  const handleDeleteRecompensa = async (recompensaId: string) => {
    await deleteAdminRecompensa(recompensaId);
    setRecompensas((prev) => prev.filter((r) => r.id !== recompensaId));
  };

  const handleToggleRecompensaStatus = async (
    recompensaId: string,
    currentStatus: 'ativo' | 'inativo'
  ) => {
    const newStatus = currentStatus === 'ativo' ? 'inativo' : 'ativo';
    await updateAdminRecompensa(recompensaId, { status: newStatus });
    setRecompensas((prev) =>
      prev.map((r) => (r.id === recompensaId ? { ...r, status: newStatus } : r))
    );
  };

  // Handler para Configuração de Fidelidade
  const handleSaveFidelidadeConfig = async (params: {
    fidelidade_ativa: boolean;
    pontos_por_real: number;
    pontos_boas_vindas: number;
    regras_fidelidade?: string;
  }) => {
    await updateRestauranteFidelidadeConfig(restauranteId, params);
    if (restaurant) {
      updateRestaurante({
        ...restaurant,
        fidelidade_ativa: params.fidelidade_ativa,
        pontos_por_real: params.pontos_por_real,
        pontos_boas_vindas: params.pontos_boas_vindas,
        regras_fidelidade: params.regras_fidelidade,
      });
    }
    if (onRefreshRestaurant) {
      onRefreshRestaurant({ background: true } as any);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-stone-950/95">
      <div className="p-6 max-w-7xl mx-auto space-y-6 animate-in fade-in">
        {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-800">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white flex items-center gap-2.5">
            <Gift className="w-6 h-6 text-orange-500" />
            Promoções, Cupons & Fidelidade
          </h1>
          <p className="text-xs text-stone-400 mt-1">
            Administre campanhas de fidelização, cupons exclusivos, regras de pontos e prêmios do restaurante
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadAllData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-300 hover:text-white hover:bg-stone-800 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Atualizando...' : 'Atualizar Dados'}</span>
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-1.5 p-1 bg-stone-900 border border-stone-800 rounded-2xl overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('cupons')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeSubTab === 'cupons'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Tag className="w-4 h-4" />
          <span>Cupons de Desconto</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/20 font-mono">
            {cupons.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('promocoes')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeSubTab === 'promocoes'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Promoções de Acúmulo</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/20 font-mono">
            {promocoes.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('fidelidade')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeSubTab === 'fidelidade'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Programa de Pontos</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('recompensas')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeSubTab === 'recompensas'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>Catálogo de Recompensas</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/20 font-mono">
            {recompensas.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('clientes')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeSubTab === 'clientes'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Clientes & Extrato</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/20 font-mono">
            {clientes.length}
          </span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="pt-2">
        {activeSubTab === 'cupons' && (
          <CuponsTab
            cupons={cupons}
            clientes={clientes}
            loading={loading}
            onNewCupom={() => {
              setCupomToEdit(null);
              setIsCupomModalOpen(true);
            }}
            onEditCupom={(cupom) => {
              setCupomToEdit(cupom);
              setIsCupomModalOpen(true);
            }}
            onDeleteCupom={handleDeleteCupom}
            onToggleStatus={handleToggleCupomStatus}
          />
        )}

        {activeSubTab === 'promocoes' && (
          <PromocoesTab
            promocoes={promocoes}
            progressoClientes={progressoClientes}
            loading={loading}
            onNewPromocao={() => {
              setPromocaoToEdit(null);
              setIsPromocaoModalOpen(true);
            }}
            onEditPromocao={(promocao) => {
              setPromocaoToEdit(promocao);
              setIsPromocaoModalOpen(true);
            }}
            onDeletePromocao={handleDeletePromocao}
            onToggleStatus={handleTogglePromocaoStatus}
          />
        )}

        {activeSubTab === 'fidelidade' && (
          <FidelidadeConfigTab
            restaurant={restaurant}
            onSaveConfig={handleSaveFidelidadeConfig}
          />
        )}

        {activeSubTab === 'recompensas' && (
          <RecompensasTab
            recompensas={recompensas}
            loading={loading}
            onNewRecompensa={() => {
              setRecompensaToEdit(null);
              setIsRecompensaModalOpen(true);
            }}
            onEditRecompensa={(rec) => {
              setRecompensaToEdit(rec);
              setIsRecompensaModalOpen(true);
            }}
            onDeleteRecompensa={handleDeleteRecompensa}
            onToggleStatus={handleToggleRecompensaStatus}
          />
        )}

        {activeSubTab === 'clientes' && (
          <ClientesFidelidadeTab
            clientes={clientes}
            loading={loading}
            restauranteId={restauranteId}
          />
        )}
      </div>
      </div>

      {/* Modals */}
      <CupomModal
        isOpen={isCupomModalOpen}
        onClose={() => {
          setIsCupomModalOpen(false);
          setCupomToEdit(null);
        }}
        onSave={handleSaveCupom}
        cupomToEdit={cupomToEdit}
        clientes={clientes}
      />

      <PromocaoModal
        isOpen={isPromocaoModalOpen}
        onClose={() => {
          setIsPromocaoModalOpen(false);
          setPromocaoToEdit(null);
        }}
        onSave={handleSavePromocao}
        promocaoToEdit={promocaoToEdit}
      />

      <RecompensaModal
        isOpen={isRecompensaModalOpen}
        onClose={() => {
          setIsRecompensaModalOpen(false);
          setRecompensaToEdit(null);
        }}
        onSave={handleSaveRecompensa}
        recompensaToEdit={recompensaToEdit}
      />
    </div>
  );
};
