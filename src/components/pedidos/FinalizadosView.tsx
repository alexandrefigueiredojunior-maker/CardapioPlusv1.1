import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Bike,
  Store,
  Utensils,
  Search,
  Calendar,
  DollarSign,
  Clock,
  TrendingUp,
  PackageCheck,
  Eye,
  Filter,
  CreditCard,
  Banknote,
  QrCode,
  Printer,
} from 'lucide-react';
import { Order } from '../../types';
import { OrderTimer } from '../common/OrderTimer';
import { usePrinter } from '../../context/PrinterContext';

interface FinalizadosViewProps {
  orders: Order[];
  onSelectOrder: (order: Order) => void;
}

type PeriodFilter = 'hoje' | 'ontem' | '7dias' | 'mes' | 'todos';

export const FinalizadosView: React.FC<FinalizadosViewProps> = ({
  orders,
  onSelectOrder,
}) => {
  const { print } = usePrinter();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('hoje');
  const [typeFilter, setTypeFilter] = useState<'all' | 'delivery' | 'retirada' | 'mesa'>('all');
  const [search, setSearch] = useState('');

  // 1. Filtrar apenas entregues / concluídos
  const completedOrders = useMemo(() => {
    return orders.filter(
      (o) => o.status === 'entregue' || (o.status as any) === 'finalizado'
    );
  }, [orders]);

  // 2. Aplicar filtros de período, tipo e busca
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return completedOrders.filter((order) => {
      // Filtro de período baseado em timestamp de criação ou conclusão
      const orderTs = order.finishedTimestamp || order.createdTimestamp || Date.now();

      if (periodFilter === 'hoje' && orderTs < startOfToday) return false;
      if (
        periodFilter === 'ontem' &&
        (orderTs < startOfYesterday || orderTs >= startOfToday)
      )
        return false;
      if (periodFilter === '7dias' && orderTs < sevenDaysAgo) return false;
      if (periodFilter === 'mes' && orderTs < startOfMonth) return false;

      // Filtro de tipo
      if (typeFilter !== 'all' && order.deliveryType !== typeFilter) {
        return false;
      }

      // Filtro de busca
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchNumber = order.orderNumber.toLowerCase().includes(query);
        const matchCustomer = order.customerName.toLowerCase().includes(query);
        const matchAddress = order.deliveryAddress?.toLowerCase().includes(query);
        const matchItems = order.items.some((i) => i.name.toLowerCase().includes(query));
        if (!matchNumber && !matchCustomer && !matchAddress && !matchItems) {
          return false;
        }
      }

      return true;
    });
  }, [completedOrders, periodFilter, typeFilter, search]);

  // Métricas do período selecionado
  const metrics = useMemo(() => {
    const count = filteredOrders.length;
    const totalRevenue = filteredOrders.reduce((acc, o) => acc + o.totalValue, 0);
    const averageTicket = count > 0 ? totalRevenue / count : 0;
    return { count, totalRevenue, averageTicket };
  }, [filteredOrders]);

  const renderDeliveryBadge = (type: string, table?: string) => {
    switch (type) {
      case 'delivery':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 text-xs font-semibold border border-orange-200/60">
            <Bike className="w-3.5 h-3.5" />
            <span>Delivery</span>
          </span>
        );
      case 'retirada':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-semibold border border-stone-200">
            <Store className="w-3.5 h-3.5" />
            <span>Balcão</span>
          </span>
        );
      case 'mesa':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-200/60">
            <Utensils className="w-3.5 h-3.5" />
            <span>{table || 'Mesa'}</span>
          </span>
        );
      default:
        return null;
    }
  };

  const renderPaymentBadge = (method: string) => {
    switch (method) {
      case 'pix':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
            <QrCode className="w-3.5 h-3.5 text-emerald-600" />
            Pix
          </span>
        );
      case 'cartao_credito':
      case 'cartao_debito':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-700">
            <CreditCard className="w-3.5 h-3.5 text-stone-500" />
            {method === 'cartao_credito' ? 'Crédito' : 'Débito'}
          </span>
        );
      case 'dinheiro':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
            <Banknote className="w-3.5 h-3.5 text-amber-600" />
            Dinheiro
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-600">
            Outro
          </span>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-stone-50/50 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center flex-shrink-0">
            <PackageCheck className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Pedidos Finalizados</p>
            <p className="text-xl sm:text-2xl font-extrabold text-stone-900 mt-0.5">
              {metrics.count}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 border border-orange-100 flex items-center justify-center flex-shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Total Faturado</p>
            <p className="text-xl sm:text-2xl font-extrabold text-stone-900 mt-0.5">
              R$ {metrics.totalRevenue.toFixed(2).replace('.', ',')}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-stone-100 text-stone-700 border border-stone-200 flex items-center justify-center flex-shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Ticket Médio</p>
            <p className="text-xl sm:text-2xl font-extrabold text-stone-900 mt-0.5">
              R$ {metrics.averageTicket.toFixed(2).replace('.', ',')}
            </p>
          </div>
        </div>
      </div>

      {/* Control Bar: Filters & Search */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-4 shadow-xs space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
        {/* Period Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider mr-1.5 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            Período:
          </span>
          {[
            { id: 'hoje', label: 'Hoje' },
            { id: 'ontem', label: 'Ontem' },
            { id: '7dias', label: 'Últimos 7 dias' },
            { id: 'mes', label: 'Este mês' },
            { id: 'todos', label: 'Todos' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriodFilter(tab.id as PeriodFilter)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                periodFilter === tab.id
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Type Filter & Search Input */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                typeFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('delivery')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                typeFilter === 'delivery' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
              }`}
            >
              Delivery
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('retirada')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                typeFilter === 'retirada' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
              }`}
            >
              Balcão
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('mesa')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                typeFilter === 'mesa' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
              }`}
            >
              Mesa
            </button>
          </div>

          <div className="relative w-full sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>
        </div>
      </div>

      {/* Orders Table / List */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mb-3">
              <PackageCheck className="w-7 h-7 stroke-[1.5]" />
            </div>
            <h3 className="text-sm font-bold text-stone-800">
              Nenhum pedido finalizado encontrado
            </h3>
            <p className="text-xs text-stone-500 mt-1 max-w-sm">
              Os pedidos entregues e concluídos no período selecionado aparecerão nesta lista.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50/80 border-b border-stone-200/80 text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4 sm:px-6">Pedido</th>
                  <th className="py-3.5 px-4">Cliente</th>
                  <th className="py-3.5 px-4">Tipo</th>
                  <th className="py-3.5 px-4">Itens</th>
                  <th className="py-3.5 px-4">Pagamento</th>
                  <th className="py-3.5 px-4">Horários</th>
                  <th className="py-3.5 px-4 text-right">Valor Total</th>
                  <th className="py-3.5 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {filteredOrders.map((order) => {
                  const itemCount = order.items.reduce((acc, i) => acc + i.quantity, 0);

                  return (
                    <tr
                      key={order.id}
                      onClick={() => onSelectOrder(order)}
                      className="hover:bg-stone-50/80 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-4 sm:px-6 font-extrabold text-stone-900">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span>{order.orderNumber}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-bold text-stone-800">{order.customerName}</p>
                        {order.customerPhone && (
                          <p className="text-[11px] text-stone-400 mt-0.5">{order.customerPhone}</p>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {renderDeliveryBadge(order.deliveryType, order.tableNumber)}
                      </td>

                      <td className="py-3.5 px-4 text-stone-600">
                        <p className="font-semibold text-stone-800">
                          {itemCount} {itemCount === 1 ? 'item' : 'itens'}
                        </p>
                        <p className="text-[11px] text-stone-400 truncate max-w-[180px]">
                          {order.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        {renderPaymentBadge(order.paymentMethod)}
                      </td>

                      <td className="py-3.5 px-4 text-stone-500 text-[11px]">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-stone-400" />
                          <span>Criado: {order.createdAt}</span>
                        </div>
                        {order.finishedTime && (
                          <div className="flex items-center gap-1 text-emerald-700 font-medium mt-0.5">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Entregue: {order.finishedTime}</span>
                          </div>
                        )}
                        <div className="mt-1 pt-1 border-t border-stone-100">
                          <OrderTimer order={order} variant="compact" />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-extrabold text-stone-900">
                        R$ {order.totalValue.toFixed(2).replace('.', ',')}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-flex items-center gap-1 justify-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              print(order);
                            }}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 hover:bg-stone-100 transition-colors"
                            title="Reimprimir comanda do pedido"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectOrder(order);
                            }}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 hover:bg-stone-100 transition-colors"
                            title="Ver detalhes do pedido"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
