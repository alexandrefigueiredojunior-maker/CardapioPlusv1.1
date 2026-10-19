import React, { useState, useMemo } from 'react';
import {
  XCircle,
  Bike,
  Store,
  Utensils,
  Search,
  Calendar,
  AlertOctagon,
  Eye,
  Clock,
  Printer,
} from 'lucide-react';
import { Order } from '../../types';
import { OrderTimer } from '../common/OrderTimer';
import { usePrinter } from '../../context/PrinterContext';

interface CanceladosViewProps {
  orders: Order[];
  onSelectOrder: (order: Order) => void;
}

type PeriodFilter = 'hoje' | 'ontem' | '7dias' | 'todos';

export const CanceladosView: React.FC<CanceladosViewProps> = ({
  orders,
  onSelectOrder,
}) => {
  const { print } = usePrinter();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('todos');
  const [typeFilter, setTypeFilter] = useState<'all' | 'delivery' | 'retirada' | 'mesa'>('all');
  const [search, setSearch] = useState('');

  // 1. Filtrar apenas cancelados
  const canceledOrders = useMemo(() => {
    return orders.filter((o) => o.status === 'cancelado');
  }, [orders]);

  // 2. Aplicar filtros de período, tipo e busca
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

    return canceledOrders.filter((order) => {
      const orderTs = order.cancelledTimestamp || order.updatedTimestamp || order.createdTimestamp || Date.now();

      if (periodFilter === 'hoje' && orderTs < startOfToday) return false;
      if (
        periodFilter === 'ontem' &&
        (orderTs < startOfYesterday || orderTs >= startOfToday)
      )
        return false;
      if (periodFilter === '7dias' && orderTs < sevenDaysAgo) return false;

      // Filtro de tipo
      if (typeFilter !== 'all' && order.deliveryType !== typeFilter) {
        return false;
      }

      // Filtro de busca
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchNumber = order.orderNumber.toLowerCase().includes(query);
        const matchCustomer = order.customerName.toLowerCase().includes(query);
        const matchReason = order.cancellationReason?.toLowerCase().includes(query);
        if (!matchNumber && !matchCustomer && !matchReason) {
          return false;
        }
      }

      return true;
    });
  }, [canceledOrders, periodFilter, typeFilter, search]);

  const renderDeliveryBadge = (type: string, table?: string) => {
    switch (type) {
      case 'delivery':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-semibold border border-stone-200">
            <Bike className="w-3.5 h-3.5 text-stone-500" />
            <span>Delivery</span>
          </span>
        );
      case 'retirada':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-semibold border border-stone-200">
            <Store className="w-3.5 h-3.5 text-stone-500" />
            <span>Balcão</span>
          </span>
        );
      case 'mesa':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-semibold border border-stone-200">
            <Utensils className="w-3.5 h-3.5 text-stone-500" />
            <span>{table || 'Mesa'}</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-stone-50/50 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Overview Banner */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center flex-shrink-0">
            <AlertOctagon className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Histórico de Cancelamentos
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Registro auditável dos pedidos cancelados e os respectivos motivos informados
            </p>
          </div>
        </div>

        <div className="bg-red-50/80 px-4 py-2 rounded-xl border border-red-200/60 flex items-center gap-2">
          <span className="text-xs font-semibold text-red-700">Total cancelados:</span>
          <span className="text-sm font-extrabold text-red-900">{filteredOrders.length}</span>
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
            { id: 'todos', label: 'Todos' },
            { id: 'hoje', label: 'Hoje' },
            { id: 'ontem', label: 'Ontem' },
            { id: '7dias', label: 'Últimos 7 dias' },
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

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, motivo ou nº..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mb-3">
              <XCircle className="w-7 h-7 stroke-[1.5]" />
            </div>
            <h3 className="text-sm font-bold text-stone-800">
              Nenhum pedido cancelado encontrado
            </h3>
            <p className="text-xs text-stone-500 mt-1 max-w-sm">
              Quando algum pedido for cancelado, ele será exibido aqui com o respectivo motivo registrado.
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
                  <th className="py-3.5 px-4">Motivo do Cancelamento</th>
                  <th className="py-3.5 px-4">Horário</th>
                  <th className="py-3.5 px-4 text-right">Valor</th>
                  <th className="py-3.5 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => onSelectOrder(order)}
                    className="hover:bg-stone-50/80 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 sm:px-6 font-extrabold text-stone-900">
                      <div className="flex items-center gap-2">
                        <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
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

                    <td className="py-3.5 px-4 max-w-xs">
                      <span className="inline-block px-2.5 py-1 rounded-lg bg-red-50 text-red-800 text-xs font-medium border border-red-200/60 leading-tight">
                        {order.cancellationReason || 'Cancelamento solicitado'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-stone-500 text-[11px]">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-stone-400" />
                        <span>{order.cancelledTime || order.updatedAt || order.createdAt}</span>
                      </div>
                      <div className="mt-1 pt-1 border-t border-stone-100">
                        <OrderTimer order={order} variant="compact" />
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right font-bold text-stone-600 line-through">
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
