import React, { useState, useEffect } from 'react';
import { Timer, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { Order } from '../../types';

export function getOrderStartTimestamp(order: Order): number {
  if (typeof order.createdTimestamp === 'number' && !isNaN(order.createdTimestamp) && order.createdTimestamp > 0) {
    return order.createdTimestamp;
  }
  if (order.createdAt) {
    const parsed = Date.parse(order.createdAt);
    if (!isNaN(parsed)) return parsed;

    // Se for formato HH:mm ou HH:mm:ss
    const match = order.createdAt.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (match) {
      const d = new Date();
      d.setHours(parseInt(match[1], 10), parseInt(match[2], 10), match[3] ? parseInt(match[3], 10) : 0, 0);
      if (d.getTime() > Date.now() + 5 * 60 * 1000) {
        d.setDate(d.getDate() - 1);
      }
      return d.getTime();
    }
  }
  return Date.now();
}

export function getOrderEndTimestamp(order: Order): number | null {
  const isFinished = order.status === 'entregue' || (order.status as any) === 'finalizado';
  if (isFinished) {
    if (typeof order.finishedTimestamp === 'number' && !isNaN(order.finishedTimestamp) && order.finishedTimestamp > 0) {
      return order.finishedTimestamp;
    }
    if (typeof order.updatedTimestamp === 'number' && !isNaN(order.updatedTimestamp) && order.updatedTimestamp > 0) {
      return order.updatedTimestamp;
    }
    if (order.finishedTime) {
      const match = order.finishedTime.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
      if (match) {
        const d = new Date();
        d.setHours(parseInt(match[1], 10), parseInt(match[2], 10), match[3] ? parseInt(match[3], 10) : 0, 0);
        return d.getTime();
      }
    }
    return Date.now();
  }

  const isCancelled = order.status === 'cancelado';
  if (isCancelled) {
    if (typeof order.cancelledTimestamp === 'number' && !isNaN(order.cancelledTimestamp) && order.cancelledTimestamp > 0) {
      return order.cancelledTimestamp;
    }
    if (typeof order.updatedTimestamp === 'number' && !isNaN(order.updatedTimestamp) && order.updatedTimestamp > 0) {
      return order.updatedTimestamp;
    }
    return Date.now();
  }

  return null;
}

export function formatElapsedTime(ms: number, format: 'timer' | 'human' = 'timer'): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');

  if (format === 'human') {
    if (hours > 0) {
      return `${hours}h ${pad(mins)}m`;
    }
    return `${mins}m ${pad(secs)}s`;
  }

  if (hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export interface UseOrderTimerResult {
  elapsedMs: number;
  formattedTime: string;
  formattedHuman: string;
  isLive: boolean;
  isFinished: boolean;
  isCancelled: boolean;
  urgencyLevel: 'normal' | 'warning' | 'critical' | 'completed' | 'cancelled';
}

export function useOrderTimer(order: Order): UseOrderTimerResult {
  const startTs = getOrderStartTimestamp(order);
  const endTs = getOrderEndTimestamp(order);
  const isFinished = order.status === 'entregue' || (order.status as any) === 'finalizado';
  const isCancelled = order.status === 'cancelado';
  const isLive = endTs === null;

  const calculateElapsed = () => {
    const currentEnd = endTs ?? Date.now();
    return Math.max(0, currentEnd - startTs);
  };

  const [elapsedMs, setElapsedMs] = useState<number>(calculateElapsed);

  useEffect(() => {
    setElapsedMs(calculateElapsed());

    if (!isLive) return;

    const interval = setInterval(() => {
      setElapsedMs(calculateElapsed());
    }, 1000);

    return () => clearInterval(interval);
  }, [order.id, order.status, order.finishedTimestamp, order.cancelledTimestamp, order.createdTimestamp, isLive]);

  const minutesElapsed = elapsedMs / (1000 * 60);

  let urgencyLevel: UseOrderTimerResult['urgencyLevel'] = 'normal';
  if (isFinished) {
    urgencyLevel = 'completed';
  } else if (isCancelled) {
    urgencyLevel = 'cancelled';
  } else if (minutesElapsed >= 35) {
    urgencyLevel = 'critical';
  } else if (minutesElapsed >= 20) {
    urgencyLevel = 'warning';
  }

  return {
    elapsedMs,
    formattedTime: formatElapsedTime(elapsedMs, 'timer'),
    formattedHuman: formatElapsedTime(elapsedMs, 'human'),
    isLive,
    isFinished,
    isCancelled,
    urgencyLevel,
  };
}

interface OrderTimerProps {
  order: Order;
  variant?: 'badge' | 'detailed' | 'compact' | 'minimal';
  showLabel?: boolean;
  className?: string;
}

export const OrderTimer: React.FC<OrderTimerProps> = ({
  order,
  variant = 'badge',
  className = '',
}) => {
  const { formattedTime, formattedHuman, isFinished, isCancelled, urgencyLevel } =
    useOrderTimer(order);

  // 1. Variante BADGE: Compacta, discreta e proporcional aos campos do pedido
  if (variant === 'badge') {
    let colorStyles = '';
    let IconComponent = Timer;

    switch (urgencyLevel) {
      case 'completed':
        colorStyles = 'bg-stone-50 text-stone-500 border-stone-200/60';
        IconComponent = CheckCircle2;
        break;
      case 'cancelled':
        colorStyles = 'bg-stone-50 text-stone-400 border-stone-200/60';
        IconComponent = XCircle;
        break;
      case 'critical':
        colorStyles = 'bg-rose-50 text-rose-700 border-rose-200/80 font-bold';
        IconComponent = AlertTriangle;
        break;
      case 'warning':
        colorStyles = 'bg-amber-50 text-amber-800 border-amber-200/80';
        IconComponent = Timer;
        break;
      case 'normal':
      default:
        colorStyles = 'bg-emerald-50 text-emerald-700 border-emerald-200/70';
        IconComponent = Timer;
        break;
    }

    return (
      <span
        title={
          isFinished
            ? `Finalizado em ${formattedHuman}`
            : isCancelled
            ? `Cancelado após ${formattedHuman}`
            : `Tempo decorrido: ${formattedHuman}`
        }
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium border leading-none transition-colors ${colorStyles} ${className}`}
      >
        <IconComponent className="w-2.5 h-2.5 flex-shrink-0" />
        <span>{formattedTime}</span>
      </span>
    );
  }

  // 2. Variante COMPACT: Para tabelas de histórico
  if (variant === 'compact') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[10px] text-stone-500 font-mono font-medium leading-none ${className}`}
        title={`Duração: ${formattedHuman}`}
      >
        <Timer className="w-2.5 h-2.5 text-stone-400 flex-shrink-0" />
        <span>{formattedHuman}</span>
      </span>
    );
  }

  // 3. Variante MINIMAL: Ideal para texto inline com horário de criação
  if (variant === 'minimal') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-mono text-xs text-stone-600 ${className}`}
        title={`Tempo do pedido: ${formattedHuman}`}
      >
        <Timer className="w-3 h-3 text-stone-400 flex-shrink-0" />
        <span>{formattedTime}</span>
      </span>
    );
  }

  // 4. Variante DETAILED: Versão compacta e proporcional para caixas informativas
  return (
    <div
      className={`px-3 py-2 rounded-lg border bg-stone-50/70 border-stone-200/70 flex items-center justify-between gap-2 text-xs text-stone-700 ${className}`}
    >
      <div className="flex items-center gap-1.5 text-stone-600">
        <Timer className="w-3.5 h-3.5 text-stone-500" />
        <span className="font-medium">
          {isFinished ? 'Tempo total:' : isCancelled ? 'Tempo decorrido:' : 'Em andamento:'}
        </span>
      </div>
      <div className="flex items-center gap-1 font-mono font-bold text-stone-900">
        <span>{formattedTime}</span>
        <span className="text-[11px] font-sans font-normal text-stone-500">({formattedHuman})</span>
      </div>
    </div>
  );
};
