import React from 'react';
import {
  X,
  Clock,
  Bike,
  Store,
  Utensils,
  MapPin,
  Phone,
  AlertCircle,
  ArrowRight,
  CheckCircle,
  Trash2,
  Navigation,
  CheckCircle2,
  XCircle,
  Printer,
} from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { formatAddressObjectToString } from '../lib/supabase';
import { OrderTimer } from './common/OrderTimer';
import { usePrinter } from '../context/PrinterContext';

interface OrderDetailsModalProps {
  order: Order | null;
  onClose: () => void;
  onAdvanceStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onRequestCancel?: (order: Order) => void;
}

export const OrderDetailsModal: React.FC<OrderDetailsModalProps> = ({
  order,
  onClose,
  onAdvanceStatus,
  onRequestCancel,
}) => {
  const { print } = usePrinter();
  const [isPrintingThis, setIsPrintingThis] = React.useState(false);

  if (!order) return null;

  const handlePrint = async () => {
    setIsPrintingThis(true);
    try {
      await print(order);
    } finally {
      setTimeout(() => setIsPrintingThis(false), 600);
    }
  };

  const getStatusBadge = () => {
    switch (order.status) {
      case 'pendente':
        return (
          <span className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-bold border border-orange-200">
            Pendente
          </span>
        );
      case 'confirmado':
        return (
          <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold border border-blue-200">
            Confirmado
          </span>
        );
      case 'em_preparo':
      case (('preparo' as any)):
        return (
          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold border border-amber-200">
            Em Preparo
          </span>
        );
      case 'pronto':
        return (
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200">
            Pronto
          </span>
        );
      case 'aguardando_motoboy':
        return (
          <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold border border-purple-200">
            Aguardando Motoboy
          </span>
        );
      case 'em_entrega':
      case (('em_rota' as any)):
        return (
          <span className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-bold border border-orange-200">
            Em Entrega
          </span>
        );
      case 'entregue':
      case (('finalizado' as any)):
        return (
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200">
            Entregue
          </span>
        );
      case 'cancelado':
        return (
          <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-800 text-xs font-bold border border-red-200">
            Cancelado
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 text-xs font-bold">
            {order.status}
          </span>
        );
    }
  };

  const isPendingOrConfirmed =
    order.status === 'pendente' || order.status === 'confirmado' || (order.status as any) === 'novo';
  const isPreparing = order.status === 'em_preparo' || (order.status as any) === 'preparo';
  const isReady = order.status === 'pronto' || order.status === 'aguardando_motoboy';
  const isInDelivery = order.status === 'em_entrega' || (order.status as any) === 'em_rota';
  const isDelivered = order.status === 'entregue' || (order.status as any) === 'finalizado';
  const isCancelled = order.status === 'cancelado';

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-lg font-bold text-stone-900 tracking-tight">
              Pedido {order.orderNumber}
            </h3>
            {getStatusBadge()}
            <OrderTimer order={order} variant="badge" />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              title="Imprimir comanda do pedido"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200/80 transition-colors cursor-pointer"
            >
              <Printer className={`w-3.5 h-3.5 text-stone-600 ${isPrintingThis ? 'animate-pulse text-orange-600' : ''}`} />
              <span className="hidden xs:inline">{isPrintingThis ? 'Imprimindo...' : 'Imprimir'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Alerta de Cancelamento */}
          {isCancelled && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-red-800">
                <XCircle className="w-4 h-4 text-red-600" />
                <span>Pedido Cancelado</span>
              </div>
              <p className="pl-5.5 text-stone-700">
                <strong className="text-red-950 font-semibold">Motivo:</strong>{' '}
                {order.cancellationReason || 'Cancelamento solicitado pelo cliente ou estabelecimento'}
              </p>
              {order.cancelledTime && (
                <p className="pl-5.5 text-stone-500 text-[11px]">
                  Cancelado às {order.cancelledTime}
                </p>
              )}
            </div>
          )}

          {/* Customer & Delivery Summary */}
          <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/70 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-stone-500 font-semibold uppercase tracking-wider">
                Cliente
              </span>
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-stone-400" /> Criado às {order.createdAt}
                </span>
                <span className="text-stone-300">•</span>
                <OrderTimer order={order} variant="badge" />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-stone-900">{order.customerName}</span>
              {order.customerPhone && (
                <span className="text-xs text-stone-600 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-stone-400" />
                  {order.customerPhone}
                </span>
              )}
            </div>

            {/* Delivery address or Table */}
            {order.deliveryType === 'delivery' && (
              <div className="pt-2 border-t border-stone-200/80 space-y-1.5 text-xs text-stone-600">
                {order.deliveryAddress && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-orange-600 mt-0.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span>{formatAddressObjectToString(order.deliveryAddress)}</span>
                      {order.distanciaKm !== undefined && order.distanciaKm !== null && (
                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800">
                          {order.distanciaKm} km ({Math.round(order.distanciaKm * 1000).toLocaleString('pt-BR')} m)
                        </span>
                      )}
                    </div>
                  </div>
                )}
                {order.dispatchTime && (
                  <div className="flex items-center gap-2 text-orange-800 font-medium pl-6 text-[11px]">
                    <Navigation className="w-3.5 h-3.5 text-orange-600" />
                    <span>Saiu para entrega às {order.dispatchTime}</span>
                  </div>
                )}
              </div>
            )}

            {order.deliveryType === 'mesa' && (
              <div className="pt-2 border-t border-stone-200/80 flex items-center gap-2 text-xs text-stone-600">
                <Utensils className="w-4 h-4 text-amber-600" />
                <span className="font-semibold text-stone-800">
                  {order.tableNumber || 'Mesa não identificada'}
                </span>
              </div>
            )}

            {order.deliveryType === 'retirada' && (
              <div className="pt-2 border-t border-stone-200/80 flex items-center gap-2 text-xs text-stone-600">
                <Store className="w-4 h-4 text-stone-500" />
                <span>Retirada no balcão do restaurante</span>
              </div>
            )}
          </div>

          {/* Items breakdown */}
          <div>
            <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wider mb-3">
              Itens do Pedido
            </h4>

            <div className="space-y-3">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between py-2 border-b border-stone-100 last:border-0"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-stone-900">
                      <span className="text-orange-600 font-bold mr-1.5">{item.quantity}x</span>
                      {item.name}
                    </div>
                    {item.notes && (
                      <p className="text-xs text-stone-500 italic pl-5">
                        Obs: {item.notes}
                      </p>
                    )}
                  </div>
                  <span className="text-sm font-bold text-stone-800">
                    R$ {(item.price * item.quantity).toFixed(2).replace('.', ',')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* General Notes */}
          {order.generalNotes && (
            <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200 text-xs text-orange-950 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Observações do pedido:</span>
                <span>{order.generalNotes}</span>
              </div>
            </div>
          )}

          {/* Payment info & Total */}
          <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/70 space-y-2">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Forma de Pagamento</span>
              <span className="font-semibold text-stone-800 uppercase">
                {order.paymentMethod === 'pix'
                  ? 'Pix'
                  : `${order.paymentMethod.includes('cartao') ? 'Cartão' : 'Dinheiro'} (${order.paymentStatus === 'pago' ? 'Confirmado' : 'Na Entrega'})`}
              </span>
            </div>
            <div className="flex items-center justify-between text-base font-bold text-stone-900 pt-2 border-t border-stone-200">
              <span>Total</span>
              <span className="text-lg text-orange-600 font-extrabold">
                R$ {order.totalValue.toFixed(2).replace('.', ',')}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="p-4 border-t border-stone-200/80 bg-stone-50/80 flex items-center justify-between gap-3">
          {/* Cancel button (allowed in active non-delivered non-cancelled stages) */}
          {!isDelivered && !isCancelled && onRequestCancel ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestCancel(order);
              }}
              className="px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Cancelar Pedido</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              title="Reimprimir comanda"
              className="px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className={`w-3.5 h-3.5 text-stone-600 ${isPrintingThis ? 'animate-pulse text-orange-600' : ''}`} />
              <span>{isPrintingThis ? 'Imprimindo...' : 'Reimprimir'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors"
            >
              Fechar
            </button>

            {/* 1. Novos -> Aceitar e preparar */}
            {isPendingOrConfirmed && (
              <button
                type="button"
                onClick={() => {
                  onAdvanceStatus(order.id, 'em_preparo');
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-sm shadow-orange-600/20 cursor-pointer"
              >
                <span>Aceitar e preparar</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {/* 2. Em preparo -> Marcar como pronto */}
            {isPreparing && (
              <button
                type="button"
                onClick={() => {
                  onAdvanceStatus(order.id, 'pronto');
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Marcar como pronto</span>
              </button>
            )}

            {/* 3. Prontos -> Saiu para entrega (delivery) OU Concluir pedido (balcão/mesa) */}
            {isReady && order.deliveryType === 'delivery' && (
              <button
                type="button"
                onClick={() => {
                  onAdvanceStatus(order.id, 'em_entrega');
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-sm shadow-orange-600/20 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Saiu para entrega</span>
              </button>
            )}

            {isReady && order.deliveryType !== 'delivery' && (
              <button
                type="button"
                onClick={() => {
                  onAdvanceStatus(order.id, 'entregue');
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Concluir pedido</span>
              </button>
            )}

            {/* 4. Em entrega -> Confirmar entrega */}
            {isInDelivery && (
              <button
                type="button"
                onClick={() => {
                  onAdvanceStatus(order.id, 'entregue');
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-sm shadow-emerald-950/20 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirmar entrega</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
