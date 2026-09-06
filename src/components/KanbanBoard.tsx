import React, { useState } from 'react';
import { Clock, Flame, CheckCircle, Navigation, PackageOpen, Bike } from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { OrderCard } from './OrderCard';

interface KanbanBoardProps {
  orders: Order[];
  onAdvanceStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onRequestCancel?: (order: Order) => void;
  onSelectOrder: (order: Order) => void;
  filterDeliveryType?: string;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  orders,
  onAdvanceStatus,
  onRequestCancel,
  onSelectOrder,
  filterDeliveryType = 'all',
}) => {
  // Mobile active tab for small screens
  const [mobileColumn, setMobileColumn] = useState<string>('novos');

  // Filter orders if delivery filter is applied
  const filteredOrders =
    filterDeliveryType === 'all'
      ? orders
      : orders.filter((o) => o.deliveryType === filterDeliveryType);

  // 1. Coluna Novos: pendente e confirmado
  const newOrders = filteredOrders.filter(
    (o) => o.status === 'pendente' || o.status === 'confirmado' || (o.status as any) === 'novo'
  );

  // 2. Coluna Em preparo: em_preparo
  const preparingOrders = filteredOrders.filter(
    (o) => o.status === 'em_preparo' || (o.status as any) === 'preparo'
  );

  // 3. Coluna Prontos: pronto e aguardando_motoboy
  const readyOrders = filteredOrders.filter(
    (o) => o.status === 'pronto' || o.status === 'aguardando_motoboy'
  );

  // 4. Coluna Em entrega: APENAS delivery com status em_entrega (nunca balcão ou mesa)
  const inDeliveryOrders = filteredOrders.filter(
    (o) =>
      o.deliveryType === 'delivery' &&
      (o.status === 'em_entrega' || (o.status as any) === 'em_rota')
  );

  // Definição das 4 colunas operacionais
  const columns: {
    id: string;
    title: string;
    description: string;
    icon: React.ReactNode;
    orders: Order[];
    countColor: string;
    emptyText: string;
    emptySubtext: string;
  }[] = [
    {
      id: 'novos',
      title: 'Novos pedidos',
      description: 'Pendentes de aceite e confirmação',
      icon: <Clock className="w-4 h-4 text-orange-500" />,
      orders: newOrders,
      countColor: 'bg-orange-100 text-orange-800 border-orange-200',
      emptyText: 'Nenhum pedido pendente',
      emptySubtext: 'Novos pedidos realizados aparecerão aqui para aceite.',
    },
    {
      id: 'preparo',
      title: 'Em preparo',
      description: 'Sendo preparados na cozinha',
      icon: <Flame className="w-4 h-4 text-amber-500" />,
      orders: preparingOrders,
      countColor: 'bg-amber-100 text-amber-800 border-amber-200',
      emptyText: 'Cozinha livre',
      emptySubtext: 'Nenhum item em produção no momento.',
    },
    {
      id: 'prontos',
      title: 'Prontos',
      description: 'Aguardando retirada ou despacho',
      icon: <CheckCircle className="w-4 h-4 text-emerald-600" />,
      orders: readyOrders,
      countColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      emptyText: 'Nenhum pedido pronto',
      emptySubtext: 'Pedidos finalizados na cozinha aparecerão aqui.',
    },
    {
      id: 'entrega',
      title: 'Em entrega',
      description: 'Apenas delivery em trânsito com motoboy',
      icon: <Bike className="w-4 h-4 text-orange-600" />,
      orders: inDeliveryOrders,
      countColor: 'bg-orange-100 text-orange-800 border-orange-200',
      emptyText: 'Nenhuma entrega na rota',
      emptySubtext: 'Pedidos delivery despachados aparecerão aqui.',
    },
  ];

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Mobile Column Navigation Tabs (Visible only on small screens) */}
      <div className="lg:hidden flex items-center gap-1 p-2 bg-white border-b border-stone-200 overflow-x-auto">
        {columns.map((col) => (
          <button
            key={col.id}
            type="button"
            onClick={() => setMobileColumn(col.id)}
            className={`flex-1 min-w-[90px] py-2 px-2 text-center text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileColumn === col.id
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <span>{col.title.split(' ')[0]}</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                mobileColumn === col.id ? 'bg-orange-500 text-white' : 'bg-stone-200 text-stone-700'
              }`}
            >
              {col.orders.length}
            </span>
          </button>
        ))}
      </div>

      {/* Main 4-Column Kanban Grid */}
      <div className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto lg:overflow-x-auto">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 lg:gap-5 min-h-[calc(100vh-210px)]">
          {columns.map((col) => {
            const isVisibleOnMobile = mobileColumn === col.id;

            return (
              <div
                key={col.id}
                className={`flex flex-col bg-stone-100/80 rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 ${
                  isVisibleOnMobile ? 'flex' : 'hidden lg:flex'
                }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-stone-200">
                  <div className="flex items-center gap-2">
                    {col.icon}
                    <h2 className="text-sm font-bold text-stone-900 tracking-tight">
                      {col.title}
                    </h2>
                  </div>

                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${col.countColor}`}
                  >
                    {col.orders.length}
                  </span>
                </div>

                {/* Orders List / Cards */}
                <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
                  {col.orders.length === 0 ? (
                    <div className="h-48 rounded-xl border border-dashed border-stone-300/80 bg-white/50 flex flex-col items-center justify-center p-6 text-center text-stone-400">
                      <PackageOpen className="w-8 h-8 text-stone-300 mb-2 stroke-[1.5]" />
                      <p className="text-xs font-semibold text-stone-600">
                        {col.emptyText}
                      </p>
                      <p className="text-[11px] text-stone-400 mt-1 max-w-[200px]">
                        {col.emptySubtext}
                      </p>
                    </div>
                  ) : (
                    col.orders.map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        onAdvanceStatus={onAdvanceStatus}
                        onRequestCancel={onRequestCancel}
                        onSelectOrder={onSelectOrder}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
