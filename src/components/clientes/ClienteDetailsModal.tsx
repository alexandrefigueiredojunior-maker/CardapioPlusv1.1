import React, { useState } from 'react';
import {
  X,
  Phone,
  Mail,
  Calendar,
  ShoppingBag,
  DollarSign,
  TrendingUp,
  Clock,
  MapPin,
  FileText,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Bike,
  Store,
  Utensils,
  ChevronRight,
  Copy,
  Check,
  Award,
} from 'lucide-react';
import { ClienteCRMItem, Order, OrderStatus } from '../../types';
import {
  CLIENTE_STATUS_CONFIG,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatDiasSemPedir,
  generateClientSummaryPhrase,
} from '../../utils/clienteCrm';
import { ClienteChart } from './ClienteChart';

interface ClienteDetailsModalProps {
  cliente: ClienteCRMItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectOrder?: (order: Order) => void;
}

export const ClienteDetailsModal: React.FC<ClienteDetailsModalProps> = ({
  cliente,
  isOpen,
  onClose,
  onSelectOrder,
}) => {
  const [copiedPhone, setCopiedPhone] = useState(false);

  if (!isOpen || !cliente) return null;

  const statusInfo = CLIENTE_STATUS_CONFIG[cliente.status];
  const summaryPhrase = generateClientSummaryPhrase(cliente);

  const handleCopyPhone = () => {
    if (!cliente.telefone) return;
    navigator.clipboard.writeText(cliente.telefone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  const formatAddress = (addr: any) => {
    if (!addr) return null;
    if (typeof addr === 'string') return addr;
    const parts = [
      addr.rua || addr.logradouro,
      addr.numero ? `nº ${addr.numero}` : null,
      addr.bairro,
      addr.cidade,
      addr.estado,
      addr.cep ? `CEP: ${addr.cep}` : null,
    ].filter(Boolean);
    return parts.join(', ');
  };

  const getDeliveryTypeIcon = (type?: string) => {
    switch (type) {
      case 'delivery':
        return <Bike className="w-3.5 h-3.5 text-orange-400" />;
      case 'retirada':
        return <Store className="w-3.5 h-3.5 text-blue-400" />;
      case 'mesa':
        return <Utensils className="w-3.5 h-3.5 text-amber-400" />;
      default:
        return <ShoppingBag className="w-3.5 h-3.5 text-stone-400" />;
    }
  };

  const getOrderStatusBadge = (status: OrderStatus | string) => {
    switch (status) {
      case 'entregue':
      case 'finalizado':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-800/80 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Entregue
          </span>
        );
      case 'cancelado':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-950/60 text-red-400 border border-red-800/80 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
            Cancelado
          </span>
        );
      case 'pendente':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-950/60 text-orange-400 border border-orange-800/80 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
            Pendente
          </span>
        );
      case 'em_preparo':
      case 'preparo':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-400 border border-amber-800/80 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Em Preparo
          </span>
        );
      case 'em_entrega':
      case 'em_rota':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-950/60 text-blue-400 border border-blue-800/80 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            Em Entrega
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-800 text-stone-300 border border-stone-700 text-[10px] font-bold capitalize">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Modal Top Header */}
        <div className="p-4 sm:p-5 border-b border-stone-800/90 flex items-start justify-between bg-stone-950/50">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Avatar com Iniciais */}
            <div className="w-12 h-12 rounded-2xl bg-orange-600/20 border border-orange-500/30 flex items-center justify-center text-orange-400 font-extrabold text-base flex-shrink-0 shadow-inner">
              {cliente.nome.charAt(0).toUpperCase()}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-white truncate">
                  {cliente.nome}
                </h3>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusInfo.badgeClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                  {statusInfo.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-stone-400">
                {cliente.telefone && (
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="inline-flex items-center gap-1 text-stone-300 hover:text-white transition cursor-pointer"
                    title="Clique para copiar telefone"
                  >
                    <Phone className="w-3 h-3 text-stone-500" />
                    <span>{cliente.telefone}</span>
                    {copiedPhone ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-2.5 h-2.5 text-stone-500 hover:text-stone-300" />
                    )}
                  </button>
                )}

                {cliente.email && (
                  <span className="inline-flex items-center gap-1 text-stone-400">
                    <Mail className="w-3 h-3 text-stone-500" />
                    <span className="truncate max-w-[160px] sm:max-w-[220px]">{cliente.email}</span>
                  </span>
                )}

                <span className="inline-flex items-center gap-1 text-stone-400">
                  <Calendar className="w-3 h-3 text-stone-500" />
                  <span>Cliente desde {formatDateBR(cliente.created_at)}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-white rounded-xl hover:bg-stone-800 transition cursor-pointer flex-shrink-0"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1 bg-stone-900/60">
          {/* Frase de Resumo Comportamental */}
          <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800/90 flex items-start gap-3">
            <div className="p-1.5 rounded-xl bg-orange-500/10 text-orange-400 flex-shrink-0 mt-0.5">
              <Award className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-semibold text-stone-200 leading-relaxed">
                {summaryPhrase}
              </p>
              <p className="text-[11px] text-stone-400 mt-0.5">
                Classificação baseada no histórico de pedidos, valor acumulado e tempo de recência.
              </p>
            </div>
          </div>

          {/* Cards de Métricas Principais */}
          <div>
            <h4 className="text-xs font-bold text-stone-400 uppercase tracking-wider mb-3">
              Métricas de Comportamento
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {/* Total Pedidos */}
              <div className="p-3.5 bg-stone-950/60 border border-stone-800/80 rounded-2xl">
                <div className="flex items-center gap-1.5 text-stone-400 text-xs font-medium mb-1">
                  <ShoppingBag className="w-3.5 h-3.5 text-orange-400" />
                  <span>Total de Pedidos</span>
                </div>
                <div className="text-base sm:text-lg font-bold text-white">
                  {cliente.totalPedidos} {cliente.totalPedidos === 1 ? 'pedido' : 'pedidos'}
                </div>
                <div className="text-[10px] text-stone-500 mt-0.5">
                  Válidos no histórico
                </div>
              </div>

              {/* Total Gasto */}
              <div className="p-3.5 bg-stone-950/60 border border-stone-800/80 rounded-2xl">
                <div className="flex items-center gap-1.5 text-stone-400 text-xs font-medium mb-1">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Total Gasto</span>
                </div>
                <div className="text-base sm:text-lg font-bold text-emerald-400 truncate">
                  {formatCurrencyBRL(cliente.totalGasto)}
                </div>
                <div className="text-[10px] text-stone-500 mt-0.5">
                  Faturamento acumulado
                </div>
              </div>

              {/* Ticket Médio */}
              <div className="p-3.5 bg-stone-950/60 border border-stone-800/80 rounded-2xl">
                <div className="flex items-center gap-1.5 text-stone-400 text-xs font-medium mb-1">
                  <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
                  <span>Ticket Médio</span>
                </div>
                <div className="text-base sm:text-lg font-bold text-white truncate">
                  {formatCurrencyBRL(cliente.ticketMedio)}
                </div>
                <div className="text-[10px] text-stone-500 mt-0.5">
                  Média por pedido
                </div>
              </div>

              {/* Frequência (pedidos/mês) */}
              <div className="p-3.5 bg-stone-950/60 border border-stone-800/80 rounded-2xl">
                <div className="flex items-center gap-1.5 text-stone-400 text-xs font-medium mb-1">
                  <Clock className="w-3.5 h-3.5 text-purple-400" />
                  <span>Frequência</span>
                </div>
                <div className="text-base sm:text-lg font-bold text-white truncate">
                  {cliente.pedidosPorMes.toFixed(1)} <span className="text-xs font-normal text-stone-400">ped/mês</span>
                </div>
                <div className="text-[10px] text-stone-500 mt-0.5">
                  {cliente.intervaloMedioDias > 0 ? `A cada ~${cliente.intervaloMedioDias} dias` : 'Média mensal'}
                </div>
              </div>
            </div>
          </div>

          {/* Detalhes Temporais */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="p-3 bg-stone-950/40 border border-stone-800/60 rounded-xl">
              <span className="text-[11px] text-stone-400 font-medium block">Primeiro Pedido</span>
              <span className="text-xs font-bold text-stone-200 mt-0.5 block">
                {formatDateBR(cliente.primeiroPedidoData)}
              </span>
            </div>

            <div className="p-3 bg-stone-950/40 border border-stone-800/60 rounded-xl">
              <span className="text-[11px] text-stone-400 font-medium block">Último Pedido</span>
              <span className="text-xs font-bold text-stone-200 mt-0.5 block">
                {formatDateBR(cliente.ultimoPedidoData)}
              </span>
            </div>

            <div className="p-3 bg-stone-950/40 border border-stone-800/60 rounded-xl">
              <span className="text-[11px] text-stone-400 font-medium block">Tempo sem Pedir</span>
              <span className={`text-xs font-bold mt-0.5 block ${
                cliente.diasSemPedir <= 30 ? 'text-emerald-400' : cliente.diasSemPedir <= 90 ? 'text-amber-400' : 'text-stone-400'
              }`}>
                {formatDiasSemPedir(cliente.diasSemPedir)} ({cliente.diasSemPedir} {cliente.diasSemPedir === 1 ? 'dia' : 'dias'})
              </span>
            </div>
          </div>

          {/* Endereço de Entrega Cadastrado (se houver) */}
          {cliente.endereco_entrega && formatAddress(cliente.endereco_entrega) && (
            <div className="p-3.5 rounded-2xl bg-stone-950/40 border border-stone-800/70 flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-orange-400 flex-shrink-0 mt-0.5" />
              <div className="min-w-0 text-xs">
                <span className="font-semibold text-stone-300 block mb-0.5">Endereço Principal Salvo:</span>
                <span className="text-stone-400 leading-relaxed block">
                  {formatAddress(cliente.endereco_entrega)}
                </span>
              </div>
            </div>
          )}

          {/* Gráfico de Evolução Mensal */}
          <ClienteChart data={cliente.evolucaoMensal} />

          {/* Histórico de Pedidos */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-stone-400 uppercase tracking-wider">
                  Histórico de Pedidos ({cliente.pedidos.length})
                </h4>
              </div>
              <span className="text-[11px] text-stone-400">
                Clique no pedido para ver detalhes
              </span>
            </div>

            {cliente.pedidos.length === 0 ? (
              <div className="p-6 bg-stone-950/50 border border-stone-800/70 rounded-2xl text-center text-xs text-stone-400">
                Nenhum pedido registrado para este cliente até o momento.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {cliente.pedidos.map((order) => {
                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => onSelectOrder && onSelectOrder(order)}
                      className="w-full p-3 bg-stone-950/70 hover:bg-stone-950 border border-stone-800/80 hover:border-orange-500/50 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                    >
                      {/* Left: Code, Date & Delivery Type */}
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center flex-shrink-0">
                          {getDeliveryTypeIcon(order.deliveryType)}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white group-hover:text-orange-400 transition-colors">
                              {order.orderNumber || '#----'}
                            </span>
                            {getOrderStatusBadge(order.status)}
                          </div>
                          <p className="text-[11px] text-stone-400 mt-0.5 flex items-center gap-1.5 truncate">
                            <span>{formatDateTimeBR(order.createdTimestamp || order.createdAt)}</span>
                            <span>•</span>
                            <span className="capitalize">{order.deliveryType}</span>
                            <span>•</span>
                            <span className="uppercase">{order.paymentMethod}</span>
                          </p>
                        </div>
                      </div>

                      {/* Right: Total Value & Chevron */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs sm:text-sm font-bold text-stone-200">
                          {formatCurrencyBRL(order.totalValue)}
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-500 group-hover:text-orange-400 transition-colors" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-stone-800 bg-stone-950/60 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
