import React, { useState, useEffect } from 'react';
import { Clock, Save, Check, AlertCircle, Loader2, Power, Plus, Trash2, Copy } from 'lucide-react';
import { Restaurante } from '../../types';
import {
  fetchHorariosFuncionamento,
  saveHorariosFuncionamento,
  updateRestauranteDetails,
} from '../../lib/supabase';
import { useRestaurant } from '../../context/RestaurantContext';
import {
  DiaAgrupado,
  agruparHorariosPorDia,
  desagruparHorariosParaSalvar,
  validarSobreposicaoHorarios,
  sanitizeTimeString,
  timeToMinutes,
} from '../../utils/horariosUtils';

interface FuncionamentoTabProps {
  restaurante: Restaurante | null;
  isLoading: boolean;
  onRefresh: () => void;
}

export const FuncionamentoTab: React.FC<FuncionamentoTabProps> = ({
  restaurante,
  isLoading,
  onRefresh,
}) => {
  const { updateRestaurante } = useRestaurant();
  const [dias, setDias] = useState<DiaAgrupado[]>([]);
  const [aceitaPedidos, setAceitaPedidos] = useState(true);
  const [mensagemFechado, setMensagemFechado] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingHorarios, setIsFetchingHorarios] = useState(true);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (restaurante) {
      setAceitaPedidos(restaurante.aceita_pedidos);
      setMensagemFechado(
        restaurante.mensagem_fechado ||
          'Nosso restaurante está fechado no momento. Confira nosso horário de funcionamento.'
      );
      loadHorarios(restaurante.id);
    }
  }, [restaurante]);

  const loadHorarios = async (restauranteId: string) => {
    setIsFetchingHorarios(true);
    try {
      const data = await fetchHorariosFuncionamento(restauranteId);
      const agrupados = agruparHorariosPorDia(data);
      setDias(agrupados);
    } catch (err) {
      console.error('Erro ao carregar horários:', err);
    } finally {
      setIsFetchingHorarios(false);
    }
  };

  const handleToggleDayClosed = (diaIndex: number) => {
    setDias((prev) =>
      prev.map((d) => {
        if (d.dia_semana !== diaIndex) return d;
        const willBeClosed = !d.fechado;

        if (!willBeClosed && d.periodos.length === 0) {
          // Reabrindo um dia que não tinha turnos -> adiciona período padrão 18:00 às 23:30
          return {
            ...d,
            fechado: false,
            periodos: [{ abertura: '18:00', fechamento: '23:30' }],
          };
        }

        return { ...d, fechado: willBeClosed };
      })
    );
  };

  const handleTimeChange = (
    diaIndex: number,
    periodoIndex: number,
    field: 'abertura' | 'fechamento',
    value: string
  ) => {
    setDias((prev) =>
      prev.map((d) => {
        if (d.dia_semana !== diaIndex) return d;
        const novosPeriodos = [...d.periodos];
        if (novosPeriodos[periodoIndex]) {
          novosPeriodos[periodoIndex] = {
            ...novosPeriodos[periodoIndex],
            [field]: value,
          };
        }
        return { ...d, periodos: novosPeriodos };
      })
    );
  };

  const handleAddPeriodo = (diaIndex: number) => {
    setDias((prev) =>
      prev.map((d) => {
        if (d.dia_semana !== diaIndex) return d;

        // Sugere horário inteligente baseado no último período
        let novaAbertura = '00:00';
        let novoFechamento = '01:00';

        if (d.periodos.length > 0) {
          const ultimoPeriodo = d.periodos[d.periodos.length - 1];
          const ultFimMin = timeToMinutes(ultimoPeriodo.fechamento);

          if (ultFimMin <= 14 * 60) {
            // Se o primeiro turno acabou até 14:00 (almoço), sugere jantar 18:00 às 23:59
            novaAbertura = '18:00';
            novoFechamento = '23:59';
          } else if (ultFimMin < 23 * 60) {
            const h = Math.min(23, Math.floor(ultFimMin / 60) + 1);
            novaAbertura = `${String(h).padStart(2, '0')}:00`;
            novoFechamento = '23:59';
          } else {
            novaAbertura = '00:00';
            novoFechamento = '04:00';
          }
        } else {
          novaAbertura = '18:00';
          novoFechamento = '23:30';
        }

        return {
          ...d,
          fechado: false,
          periodos: [
            ...d.periodos,
            { abertura: novaAbertura, fechamento: novoFechamento },
          ],
        };
      })
    );
  };

  const handleRemovePeriodo = (diaIndex: number, periodoIndex: number) => {
    setDias((prev) =>
      prev.map((d) => {
        if (d.dia_semana !== diaIndex) return d;
        const novosPeriodos = d.periodos.filter((_, idx) => idx !== periodoIndex);
        return {
          ...d,
          fechado: novosPeriodos.length === 0 ? true : d.fechado,
          periodos: novosPeriodos,
        };
      })
    );
  };

  const handleApplyToAll = (sourceIndex: number) => {
    const source = dias.find((d) => d.dia_semana === sourceIndex);
    if (!source) return;

    setDias((prev) =>
      prev.map((d) => ({
        ...d,
        fechado: source.fechado,
        periodos: source.periodos.map((p) => ({
          abertura: p.abertura,
          fechamento: p.fechamento,
        })),
      }))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurante) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    // Validação estrita de horários: sobreposição e abertura >= fechamento
    const validationError = validarSobreposicaoHorarios(dias);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setIsSaving(true);

    const payloadRestaurante = {
      aceita_pedidos: aceitaPedidos,
      mensagem_fechado: mensagemFechado.trim(),
    };

    const payloadHorarios = desagruparHorariosParaSalvar(
      dias,
      restaurante.empresa_id,
      restaurante.id
    );

    try {
      console.log('[CONFIG] Salvando restaurante (Funcionamento):', restaurante.id, payloadRestaurante);
      const [updatedRest] = await Promise.all([
        updateRestauranteDetails(restaurante.id, payloadRestaurante),
        saveHorariosFuncionamento(restaurante.empresa_id, restaurante.id, payloadHorarios),
      ]);

      if (updatedRest) {
        updateRestaurante(updatedRest);
      }

      setSuccessMsg('Horários de funcionamento atualizados com sucesso!');
      onRefresh();
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Erro ao salvar horários:', err);
      setErrorMsg(err.message || 'Erro ao salvar horários de funcionamento.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || isFetchingHorarios) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
        <span className="text-xs font-medium text-stone-500">Carregando horários de funcionamento...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Notifications */}
      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span className="font-semibold">{errorMsg}</span>
        </div>
      )}

      {/* Interruptor Master de Abertura Imediata */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                aceitaPedidos ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
              }`}
            >
              <Power className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-stone-900">Status do Restaurante</h3>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                    aceitaPedidos
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-red-100 text-red-800 border border-red-200'
                  }`}
                >
                  {aceitaPedidos ? 'Aberto para pedidos' : 'Fechado temporariamente'}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                {aceitaPedidos
                  ? 'O cardápio está aberto e os clientes podem enviar novos pedidos normalmente.'
                  : 'O cardápio está pausado. Os clientes verão a mensagem de restaurante fechado.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAceitaPedidos(!aceitaPedidos)}
            className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0 ${
              aceitaPedidos
                ? 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{aceitaPedidos ? 'Pausar Recebimento de Pedidos' : 'Abrir Restaurante Agora'}</span>
          </button>
        </div>

        {/* Mensagem de restaurante fechado */}
        <div className="mt-4 pt-4 border-t border-stone-100">
          <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
            Mensagem exibida aos clientes quando a loja estiver fechada
          </label>
          <input
            type="text"
            value={mensagemFechado}
            onChange={(e) => setMensagemFechado(e.target.value)}
            placeholder="Ex: Estamos fechados no momento. Nosso horário de atendimento é de terça a domingo a partir das 18h."
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
          />
        </div>
      </div>

      {/* Grade Semanal de 7 Dias com Suporte a Múltiplos Períodos */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-600" />
            <h3 className="text-sm font-bold text-stone-900">Horários Semanais de Atendimento</h3>
          </div>
          <p className="text-[11px] sm:text-xs text-stone-400">
            Cadastre quantos períodos forem necessários no mesmo dia (ex: almoço e jantar)
          </p>
        </div>

        <div className="divide-y divide-stone-100">
          {dias.map((dia) => {
            const isFechado = dia.fechado || dia.periodos.length === 0;

            return (
              <div
                key={dia.dia_semana}
                className={`py-4 flex flex-col md:flex-row md:items-start justify-between gap-4 transition-colors ${
                  isFechado ? 'opacity-70 bg-stone-50/50 rounded-xl px-2' : ''
                }`}
              >
                {/* Dia e Toggle */}
                <div className="flex items-center gap-3 min-w-[180px] pt-1">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!isFechado}
                      onChange={() => handleToggleDayClosed(dia.dia_semana)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                  <div>
                    <span
                      className={`text-xs sm:text-sm font-bold block ${
                        isFechado ? 'text-stone-400 line-through' : 'text-stone-900'
                      }`}
                    >
                      {dia.nome_dia}
                    </span>
                    <span className="text-[11px] text-stone-400 font-medium">
                      {isFechado
                        ? 'Fechado'
                        : `${dia.periodos.length} ${
                            dia.periodos.length === 1 ? 'período' : 'períodos'
                          }`}
                    </span>
                  </div>
                </div>

                {/* Lista de Períodos de Funcionamento do Dia */}
                <div className="flex-1">
                  {isFechado ? (
                    <div className="text-xs text-stone-400 font-medium italic py-1.5">
                      Fechado o dia todo
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {dia.periodos.map((periodo, pIdx) => (
                        <div
                          key={pIdx}
                          className="flex items-center gap-2 flex-wrap sm:flex-nowrap bg-stone-50/80 p-2 rounded-xl border border-stone-200/60 max-w-lg"
                        >
                          <div className="flex items-center gap-1.5 flex-1 min-w-[120px]">
                            <span className="text-xs text-stone-400 font-medium">De:</span>
                            <input
                              type="time"
                              value={periodo.abertura}
                              onChange={(e) =>
                                handleTimeChange(
                                  dia.dia_semana,
                                  pIdx,
                                  'abertura',
                                  e.target.value
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                            />
                          </div>

                          <span className="text-xs text-stone-400 font-medium">até</span>

                          <div className="flex items-center gap-1.5 flex-1 min-w-[120px]">
                            <input
                              type="time"
                              value={periodo.fechamento}
                              onChange={(e) =>
                                handleTimeChange(
                                  dia.dia_semana,
                                  pIdx,
                                  'fechamento',
                                  e.target.value
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                            />
                          </div>

                          {/* Botão Remover Período */}
                          <button
                            type="button"
                            onClick={() => handleRemovePeriodo(dia.dia_semana, pIdx)}
                            title="Remover este período"
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      {/* Botão Adicionar Período ao Dia */}
                      <div className="pt-1 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleAddPeriodo(dia.dia_semana)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar período</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Copiar para todos os dias */}
                {!isFechado && (
                  <button
                    type="button"
                    onClick={() => handleApplyToAll(dia.dia_semana)}
                    title="Copiar todos os períodos deste dia para todos os outros dias da semana"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700 hover:underline pt-2 md:pt-1 self-start md:self-auto"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Repetir p/ todos os dias</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Save Button */}
      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="w-full sm:w-auto px-6 py-3 sm:py-2.5 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-sm shadow-orange-600/30 inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{isSaving ? 'Salvando Horários...' : 'Salvar Horários de Funcionamento'}</span>
        </button>
      </div>
    </form>
  );
};

