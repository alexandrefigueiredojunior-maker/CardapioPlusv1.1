import React from 'react';
import {
  Clock,
  Bike,
  Store,
  Utensils,
  CheckCircle,
  ArrowRight,
  AlertCircle,
  MapPin,
  Trash2,
  Navigation,
  Printer,
} from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { formatAddressObjectToString } from '../lib/supabase';
import { OrderTimer } from './common/OrderTimer';
import { usePrinter } from '../context/PrinterContext';

interface OrderCardProps {
  order: Order;
  onAdvanceStatus?: (orderId: string, nextStatus: OrderStatus) => void;
  onRequestCancel?: (order: Order) => void;
  onSelectOrder?: (order: Order) => void;
}

export const OrderCard: React.FC<OrderCardProps> = ({
  order,
  onAdvanceStatus,
  onRequestCancel,
  onSelectOrder,
}) => {
  const { print } = usePrinter();
  const [isPrintingThis, setIsPrintingThis] = React.useState(false);

  const handlePrint = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsPrintingThis(true);
    try {
      await print(order);
    } finally {
      setTimeout(() => setIsPrintingThis(false), 600);
    }
  };

  // Format delivery badge
  const renderDeliveryBadge = () => {
    switch (order.deliveryType) {
      case 'delivery':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200/50 text-[11px] font-semibold">
            <Bike className="w-3 h-3 text-orange-600" />
            <span>Delivery</span>
          </span>
        );
      case 'retirada':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-[11px] font-semibold">
            <Store className="w-3 h-3 text-stone-500" />
            <span>Balcão</span>
          </span>
        );
      case 'mesa':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-semibold border border-amber-200/50">
            <Utensils className="w-3 h-3 text-amber-600" />
            <span>{order.tableNumber || 'Mesa'}</span>
          </span>
        );
    }
  };

  // Determinar botão de ação e próximo status baseado nas regras operacionais
  const getActionConfig = () => {
    // 1. Coluna Novos: pendente e confirmado
    if (order.status === 'pendente' || order.status === 'confirmado' || (order.status as any) === 'novo') {
      return {
        label: 'Aceitar e preparar',
        nextStatus: 'em_preparo' as OrderStatus,
        icon: <ArrowRight className="w-3.5 h-3.5" />,
        buttonClass: 'bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white shadow-xs shadow-orange-950/20',
      };
    }

    // 2. Coluna Em preparo: em_preparo
    if (order.status === 'em_preparo' || (order.status as any) === 'preparo') {
      return {
        label: 'Marcar como pronto',
        nextStatus: 'pronto' as OrderStatus,
        icon: <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />,
        buttonClass: 'bg-stone-900 hover:bg-stone-800 text-white',
      };
    }

    // 3. Coluna Prontos: pronto e aguardando_motoboy
    if (order.status === 'pronto' || order.status === 'aguardando_motoboy') {
      if (order.deliveryType === 'delivery') {
        return {
          label: 'Saiu para entrega',
          nextStatus: 'em_entrega' as OrderStatus,
          icon: <Navigation className="w-3.5 h-3.5 text-orange-300" />,
          buttonClass: 'bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white shadow-xs',
        };
      } else {
        // Balcão ou mesa -> Concluir direto para entregue
        return {
          label: 'Concluir pedido',
          nextStatus: 'entregue' as OrderStatus,
          icon: <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />,
          buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs',
        };
      }
    }

    // 4. Coluna Em entrega: em_entrega
    if (order.status === 'em_entrega' || (order.status as any) === 'em_rota') {
      return {
        label: 'Confirmar entrega',
        nextStatus: 'entregue' as OrderStatus,
        icon: <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />,
        buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs',
      };
    }

    return null;
  };

  const action = getActionConfig();
  const isNewOrderColumn =
    order.status === 'pendente' || order.status === 'confirmado' || (order.status as any) === 'novo';
  const isInDeliveryColumn =
    order.status === 'em_entrega' || (order.status as any) === 'em_rota';

  // Item summary calculation
  const totalItemCount = order.items.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <div
      onClick={() => onSelectOrder?.(order)}
      className="bg-white rounded-xl border border-stone-200/90 hover:border-orange-300 hover:shadow-md transition-all duration-150 p-4 cursor-pointer flex flex-col justify-between group"
    >
      {/* Top row: Order Number + Time + Delivery badge */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-extrabold text-stone-900 tracking-tight">
              {order.orderNumber}
            </span>
            {renderDeliveryBadge()}
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <OrderTimer order={order} variant="badge" />
            <div
              className="flex items-center gap-0.5 text-[10px] text-stone-400 font-medium"
              title={`Horário de chegada: ${order.createdAt}`}
            >
              <Clock className="w-2.5 h-2.5 text-stone-400" />
              <span>{order.createdAt}</span>
            </div>
          </div>
        </div>

        {/* Customer Name */}
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold text-stone-800 truncate group-hover:text-orange-700 transition-colors">
            {order.customerName}
          </h3>
          <span className="text-xs font-semibold text-stone-900 bg-stone-50 px-2 py-0.5 rounded border border-stone-100">
            R$ {order.totalValue.toFixed(2).replace('.', ',')}
          </span>
        </div>

        {/* Informações específicas da coluna "Em entrega" */}
        {isInDeliveryColumn && (
          <div className="mb-2 p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/70 space-y-1.5 text-xs text-stone-700">
            {order.deliveryAddress && (
              <div className="flex items-start gap-1.5 text-[11px] text-stone-800">
                <MapPin className="w-3.5 h-3.5 text-orange-600 mt-0.5 flex-shrink-0" />
                <span className="line-clamp-2 font-medium">{formatAddressObjectToString(order.deliveryAddress)}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1 border-t border-orange-200/50 text-[11px] text-orange-900 font-semibold">
              <span className="flex items-center gap-1">
                <Navigation className="w-3 h-3 text-orange-600" />
                <span>Horário de saída:</span>
              </span>
              <span>{order.dispatchTime || order.updatedAt || 'Em rota'}</span>
            </div>
          </div>
        )}

        {/* Items list summarized */}
        {!isInDeliveryColumn && (
          <div className="space-y-1.5 py-2.5 my-1 border-t border-b border-stone-100">
            {order.items.slice(0, 3).map((item) => (
              <div key={item.id} className="text-xs text-stone-600 flex items-start justify-between gap-2">
                <span className="truncate">
                  <span className="font-semibold text-stone-800">{item.quantity}x</span> {item.name}
                </span>
                <span className="text-[11px] text-stone-400 flex-shrink-0">
                  R$ {(item.price * item.quantity).toFixed(2).replace('.', ',')}
                </span>
              </div>
            ))}

            {order.items.length > 3 && (
              <p className="text-[11px] text-stone-400 italic">
                + {order.items.length - 3} {order.items.length - 3 === 1 ? 'outro item' : 'outros itens'}
              </p>
            )}
          </div>
        )}

        {/* Notes alert badge if exists */}
        {order.generalNotes && (
          <div className="mt-2 mb-1 p-1.5 rounded-md bg-stone-50 text-[11px] text-stone-600 flex items-start gap-1.5 border border-stone-100">
            <AlertCircle className="w-3.5 h-3.5 text-orange-500 mt-0.5 flex-shrink-0" />
            <span className="line-clamp-1 italic">{order.generalNotes}</span>
          </div>
        )}
      </div>

      {/* Bottom row: Summary and Action Buttons */}
      <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
        <span className="text-[11px] text-stone-400">
          {totalItemCount} {totalItemCount === 1 ? 'item' : 'itens'} •{' '}
          {order.paymentMethod === 'pix'
            ? 'Pix'
            : order.paymentMethod.includes('cartao')
            ? 'Cartão'
            : 'Dinheiro'}
        </span>

        <div className="flex items-center gap-1.5">
          {/* Botão de Imprimir / Reimprimir Pedido */}
          <button
            type="button"
            onClick={handlePrint}
            title="Imprimir comanda do pedido (reimprimir)"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <Printer className={`w-3.5 h-3.5 ${isPrintingThis ? 'animate-pulse text-orange-600' : ''}`} />
          </button>

          {/* Botão de Cancelar nas colunas iniciais */}
          {isNewOrderColumn && onRequestCancel && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestCancel(order);
              }}
              title="Cancelar este pedido"
              className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {action && onAdvanceStatus && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdvanceStatus(order.id, action.nextStatus);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all cursor-pointer ${action.buttonClass}`}
            >
              <span>{action.label}</span>
              {action.icon}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
