import React from 'react';
import {
  ShoppingBag,
  MessageCircle,
  X,
  ArrowRight,
  Check,
  Bike,
  Store,
  Utensils,
} from 'lucide-react';
import { DeliveryType } from '../../types';

export interface OrderOverlayNotification {
  id: string;
  kind: 'order';
  orderId: string;
  orderNumber: string;
  customerName: string;
  deliveryType: DeliveryType;
  tableNumber?: string;
  totalValue: number;
  createdAtLabel: string;
  canAccept: boolean;
}

export interface WhatsAppOverlayNotification {
  id: string;
  kind: 'whatsapp';
  conversaId: string;
  messageId: string;
  senderName: string;
  senderPhone: string;
  messagePreview: string;
  createdAtLabel: string;
}

export type OverlayNotificationItem =
  | OrderOverlayNotification
  | WhatsAppOverlayNotification;

interface RealtimeOverlayNotificationsProps {
  notifications: OverlayNotificationItem[];
  onDismiss: (id: string) => void;
  onViewOrder: (notification: OrderOverlayNotification) => void;
  onAcceptOrder: (notification: OrderOverlayNotification) => void;
  onOpenWhatsAppConversa: (notification: WhatsAppOverlayNotification) => void;
}

export const RealtimeOverlayNotifications: React.FC<RealtimeOverlayNotificationsProps> = ({
  notifications,
  onDismiss,
  onViewOrder,
  onAcceptOrder,
  onOpenWhatsAppConversa,
}) => {
  if (!notifications || notifications.length === 0) return null;

  const renderDeliveryLabel = (type: DeliveryType, tableNumber?: string) => {
    if (type === 'delivery') {
      return (
        <span className="inline-flex items-center gap-1 text-orange-700 font-medium">
          <Bike className="w-3 h-3" />
          Delivery
        </span>
      );
    }
    if (type === 'mesa') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
          <Utensils className="w-3 h-3" />
          {tableNumber ? `Mesa ${tableNumber}` : 'Mesa'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-stone-600 font-medium">
        <Store className="w-3 h-3" />
        Balcão
      </span>
    );
  };

  return (
    <div
      aria-live="polite"
      aria-label="Notificações em tempo real"
      className="fixed top-3 left-3 right-3 sm:left-auto sm:top-4 sm:right-4 sm:w-[400px] z-[80] flex flex-col gap-2.5 pointer-events-none"
    >
      {notifications.map((item) => {
        if (item.kind === 'order') {
          return (
            <div
              key={item.id}
              role="alert"
              className="pointer-events-auto bg-white/95 backdrop-blur-md border border-stone-200 rounded-2xl shadow-2xl p-3.5 transition-all duration-200 animate-in fade-in slide-in-from-top-2"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center flex-shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-orange-700 uppercase tracking-wide">
                        Novo Pedido
                      </span>
                      <span className="text-stone-300">&middot;</span>
                      <span className="text-xs font-bold font-mono text-stone-900 tabular-nums">
                        {item.orderNumber}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDismiss(item.id)}
                      aria-label="Fechar notificação"
                      className="p-1 -m-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-sm font-semibold text-stone-900 truncate mt-0.5">
                    {item.customerName}
                  </p>

                  <div className="flex items-center justify-between gap-2 mt-1 text-xs text-stone-500">
                    <div className="flex items-center gap-2">
                      {renderDeliveryLabel(item.deliveryType, item.tableNumber)}
                      <span className="text-stone-300">&middot;</span>
                      <span className="tabular-nums">{item.createdAtLabel}</span>
                    </div>
                    <span className="font-bold text-stone-900 tabular-nums">
                      R$ {item.totalValue.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 mt-3">
                    {item.canAccept && (
                      <button
                        type="button"
                        onClick={() => onAcceptOrder(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Aceitar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onViewOrder(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <span>Ver pedido</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        }

        return (
          <div
            key={item.id}
            role="alert"
            className="pointer-events-auto bg-white/95 backdrop-blur-md border border-stone-200 rounded-2xl shadow-2xl p-3.5 transition-all duration-200 animate-in fade-in slide-in-from-top-2"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-emerald-700 uppercase tracking-wide">
                      WhatsApp
                    </span>
                    <span className="text-stone-300">&middot;</span>
                    <span className="text-[11px] text-stone-500 tabular-nums">
                      {item.createdAtLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDismiss(item.id)}
                    aria-label="Fechar notificação"
                    className="p-1 -m-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-sm font-semibold text-stone-900 truncate mt-0.5">
                  {item.senderName}
                  {item.senderPhone && item.senderPhone !== item.senderName && (
                    <span className="ml-1.5 text-xs font-normal text-stone-400 tabular-nums">
                      {item.senderPhone}
                    </span>
                  )}
                </p>

                <p className="text-xs text-stone-600 line-clamp-2 mt-1 leading-relaxed">
                  {item.messagePreview}
                </p>

                <div className="flex items-center justify-end gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => onDismiss(item.id)}
                    className="px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Dispensar
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenWhatsAppConversa(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>Abrir conversa</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
