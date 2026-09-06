import React, { useState } from 'react';
import { ClienteMonthlyData } from '../../types';
import { formatCurrencyBRL } from '../../utils/clienteCrm';
import { BarChart3, TrendingUp, ShoppingBag } from 'lucide-react';

interface ClienteChartProps {
  data: ClienteMonthlyData[];
}

export const ClienteChart: React.FC<ClienteChartProps> = ({ data }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="p-6 bg-stone-900/60 border border-stone-800/80 rounded-2xl text-center text-xs text-stone-400">
        Nenhum dado mensal registrado no período.
      </div>
    );
  }

  const maxGasto = Math.max(...data.map((d) => d.totalGasto), 10);
  const totalGastoPeriodo = data.reduce((acc, d) => acc + d.totalGasto, 0);
  const totalPedidosPeriodo = data.reduce((acc, d) => acc + d.pedidosCount, 0);

  return (
    <div className="bg-stone-900/80 border border-stone-800 rounded-2xl p-4 sm:p-5">
      {/* Header do Gráfico */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-stone-800/80">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-orange-500/10 text-orange-400">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-white">Evolução de Compras (Últimos 6 meses)</h4>
            <p className="text-[11px] text-stone-400">Histórico de faturamento e quantidade de pedidos por mês</p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 text-stone-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
            <span className="text-[11px]">Gasto: <strong className="text-white">{formatCurrencyBRL(totalGastoPeriodo)}</strong></span>
          </div>
          <div className="flex items-center gap-1.5 text-stone-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/80" />
            <span className="text-[11px]">Pedidos: <strong className="text-white">{totalPedidosPeriodo}</strong></span>
          </div>
        </div>
      </div>

      {/* Área das Barras do Gráfico */}
      <div className="pt-2">
        <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-36 sm:h-40 px-1">
          {data.map((item, index) => {
            const heightPercent = maxGasto > 0 ? Math.max((item.totalGasto / maxGasto) * 100, item.pedidosCount > 0 ? 8 : 2) : 2;
            const isHovered = hoveredIndex === index;

            return (
              <div
                key={item.mesAno}
                className="flex flex-col items-center h-full justify-end group relative cursor-pointer"
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {/* Tooltip flutuante no hover */}
                {isHovered && (
                  <div className="absolute -top-14 z-20 px-2.5 py-1.5 bg-stone-950 border border-stone-700 text-white rounded-xl shadow-xl text-center pointer-events-none whitespace-nowrap animate-in fade-in zoom-in-95 duration-150">
                    <p className="text-[10px] font-bold text-orange-400">{item.mesLabel}</p>
                    <p className="text-xs font-extrabold">{formatCurrencyBRL(item.totalGasto)}</p>
                    <p className="text-[10px] text-stone-400">{item.pedidosCount} {item.pedidosCount === 1 ? 'pedido' : 'pedidos'}</p>
                  </div>
                )}

                {/* Valor acima da barra em telas médias/grandes */}
                <div className="text-[10px] font-medium text-stone-400 mb-1 hidden sm:block truncate text-center w-full">
                  {item.totalGasto > 0 ? `R$ ${Math.round(item.totalGasto)}` : ''}
                </div>

                {/* Coluna Visual da Barra */}
                <div className="w-full max-w-[36px] bg-stone-800/80 rounded-t-lg overflow-hidden flex flex-col justify-end transition-all duration-300 group-hover:bg-stone-800">
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      item.totalGasto > 0
                        ? isHovered
                          ? 'bg-gradient-to-t from-orange-600 to-orange-400 shadow-sm shadow-orange-500/30'
                          : 'bg-gradient-to-t from-orange-600/90 to-orange-500/90'
                        : 'bg-stone-800/40'
                    }`}
                  />
                </div>

                {/* Label do Mês no eixo X */}
                <span className={`text-[10px] sm:text-[11px] font-semibold mt-2 transition-colors ${
                  isHovered ? 'text-orange-400 font-bold' : 'text-stone-400'
                }`}>
                  {item.mesLabel.split('/')[0]}
                </span>
                <span className="text-[9px] text-stone-500 hidden sm:block">
                  '{item.mesLabel.split('/')[1]}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
