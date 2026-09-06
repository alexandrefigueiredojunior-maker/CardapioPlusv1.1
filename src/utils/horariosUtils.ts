import { HorarioFuncionamento } from '../types';

export const DIAS_SEMANA_NOMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export interface PeriodoHorario {
  id?: string;
  abertura: string; // 'HH:mm'
  fechamento: string; // 'HH:mm'
}

export interface DiaAgrupado {
  dia_semana: number;
  nome_dia: string;
  fechado: boolean;
  periodos: PeriodoHorario[];
}

export interface StoreOpenStatusResult {
  isOpen: boolean;
  currentPeriod?: PeriodoHorario;
  nextPeriod?: {
    dia_semana: number;
    nome_dia: string;
    isToday: boolean;
    isTomorrow: boolean;
    abertura: string;
    fechamento: string;
  };
  text: string;
}

/**
 * Converte string 'HH:mm' para total de minutos desde 00:00 (0 a 1439).
 */
export function timeToMinutes(timeStr?: string): number {
  if (!timeStr) return 0;
  const parts = timeStr.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

/**
 * Formata 'HH:mm:ss' ou 'HH:mm' para 'HH:mm'.
 */
export function sanitizeTimeString(timeStr?: string): string {
  if (!timeStr) return '00:00';
  const parts = timeStr.split(':');
  const h = (parts[0] || '00').padStart(2, '0');
  const m = (parts[1] || '00').padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Agrupa a lista plana de HorarioFuncionamento retornada do banco em uma lista de 7 dias (0 a 6).
 */
export function agruparHorariosPorDia(horariosList: HorarioFuncionamento[] = []): DiaAgrupado[] {
  const diasMap = new Map<number, DiaAgrupado>();

  for (let i = 0; i < 7; i++) {
    diasMap.set(i, {
      dia_semana: i,
      nome_dia: DIAS_SEMANA_NOMES[i],
      fechado: true,
      periodos: [],
    });
  }

  // Ordena por horário de abertura
  const sorted = [...horariosList].sort((a, b) => {
    if (a.dia_semana !== b.dia_semana) return a.dia_semana - b.dia_semana;
    return timeToMinutes(a.abertura) - timeToMinutes(b.abertura);
  });

  for (const h of sorted) {
    const dia = diasMap.get(h.dia_semana);
    if (!dia) continue;

    if (h.fechado) {
      // Se tiver registro marcado como fechado explicitamente e sem períodos úteis
      dia.fechado = true;
    } else {
      dia.fechado = false;
      dia.periodos.push({
        id: h.id,
        abertura: sanitizeTimeString(h.abertura),
        fechamento: sanitizeTimeString(h.fechamento),
      });
    }
  }

  // Se o dia não tem períodos e não foi inicializado com horários válidos, garante fechado = true
  for (let i = 0; i < 7; i++) {
    const dia = diasMap.get(i)!;
    if (dia.periodos.length === 0) {
      dia.fechado = true;
    }
  }

  return Array.from(diasMap.values());
}

/**
 * Desagrupa o estado de DiaAgrupado[] de volta para a lista plana que é salva na tabela public.horarios_funcionamento.
 */
export function desagruparHorariosParaSalvar(
  diasAgrupados: DiaAgrupado[],
  empresaId?: string,
  restauranteId?: string
): HorarioFuncionamento[] {
  const result: HorarioFuncionamento[] = [];

  for (const dia of diasAgrupados) {
    if (dia.fechado || dia.periodos.length === 0) {
      result.push({
        empresa_id: empresaId || '',
        restaurante_id: restauranteId || '',
        dia_semana: dia.dia_semana,
        abertura: '00:00',
        fechamento: '00:00',
        fechado: true,
      });
    } else {
      for (const p of dia.periodos) {
        result.push({
          id: p.id,
          empresa_id: empresaId || '',
          restaurante_id: restauranteId || '',
          dia_semana: dia.dia_semana,
          abertura: sanitizeTimeString(p.abertura),
          fechamento: sanitizeTimeString(p.fechamento),
          fechado: false,
        });
      }
    }
  }

  return result;
}

/**
 * Valida se há sobreposição entre períodos no mesmo dia ou se abertura >= fechamento.
 * Retorna mensagem de erro em português caso seja inválido, ou null se estiver tudo correto.
 */
export function validarSobreposicaoHorarios(diasAgrupados: DiaAgrupado[]): string | null {
  for (const dia of diasAgrupados) {
    if (dia.fechado || dia.periodos.length <= 1) {
      if (!dia.fechado && dia.periodos.length === 1) {
        const p = dia.periodos[0];
        const openMin = timeToMinutes(p.abertura);
        const closeMin = timeToMinutes(p.fechamento);
        if (openMin >= closeMin) {
          return `O horário de início (${p.abertura}) na ${dia.nome_dia} deve ser menor que o horário de término (${p.fechamento}).`;
        }
      }
      continue;
    }

    // Ordenar períodos por início
    const sorted = [...dia.periodos].sort(
      (a, b) => timeToMinutes(a.abertura) - timeToMinutes(b.abertura)
    );

    for (let i = 0; i < sorted.length; i++) {
      const current = sorted[i];
      const curOpen = timeToMinutes(current.abertura);
      const curClose = timeToMinutes(current.fechamento);

      if (curOpen >= curClose) {
        return `O horário de início (${current.abertura}) na ${dia.nome_dia} deve ser menor que o horário de término (${current.fechamento}).`;
      }

      if (i < sorted.length - 1) {
        const next = sorted[i + 1];
        const nextOpen = timeToMinutes(next.abertura);

        // Se o próximo começar antes de o atual terminar (sobreposição)
        if (nextOpen < curClose) {
          return `Os horários da ${dia.nome_dia} estão sobrepostos: (${current.abertura} às ${current.fechamento}) e (${next.abertura} às ${next.fechamento}).`;
        }
      }
    }
  }

  return null;
}

/**
 * Calcula se a loja está aberta agora, qual o período ativo e qual o próximo período se estiver fechada.
 */
export function calcularStatusLoja(
  horariosList: HorarioFuncionamento[] = [],
  aceitaPedidos: boolean = true,
  dataReferencia: Date = new Date()
): StoreOpenStatusResult {
  // Se o restaurante não aceita pedidos como chave mestre
  if (!aceitaPedidos) {
    return {
      isOpen: false,
      text: 'Fechado para pedidos',
    };
  }

  if (!horariosList || horariosList.length === 0) {
    return {
      isOpen: true,
      text: 'Aberto agora',
    };
  }

  const currentDay = dataReferencia.getDay(); // 0 a 6
  const currentMinutes = dataReferencia.getHours() * 60 + dataReferencia.getMinutes();

  const diasAgrupados = agruparHorariosPorDia(horariosList);
  const hoje = diasAgrupados.find((d) => d.dia_semana === currentDay);

  // 1. Verifica se está aberto em algum período de hoje
  if (hoje && !hoje.fechado && hoje.periodos.length > 0) {
    for (const p of hoje.periodos) {
      const openMin = timeToMinutes(p.abertura);
      const closeMin = timeToMinutes(p.fechamento);

      // Intervalo inclusivo [abertura, fechamento]
      if (currentMinutes >= openMin && currentMinutes <= closeMin) {
        return {
          isOpen: true,
          currentPeriod: p,
          text: `Aberto • Até às ${p.fechamento}`,
        };
      }
    }
  }

  // 2. Se não está aberto agora, procura o próximo período:
  // Primeiro: ainda hoje?
  if (hoje && !hoje.fechado && hoje.periodos.length > 0) {
    for (const p of hoje.periodos) {
      const openMin = timeToMinutes(p.abertura);
      if (openMin > currentMinutes) {
        return {
          isOpen: false,
          nextPeriod: {
            dia_semana: currentDay,
            nome_dia: hoje.nome_dia,
            isToday: true,
            isTomorrow: false,
            abertura: p.abertura,
            fechamento: p.fechamento,
          },
          text: `Fechado • Abrimos hoje às ${p.abertura}`,
        };
      }
    }
  }

  // Segundo: nos próximos 6 dias
  for (let offset = 1; offset <= 7; offset++) {
    const nextDayIndex = (currentDay + offset) % 7;
    const proxDia = diasAgrupados.find((d) => d.dia_semana === nextDayIndex);

    if (proxDia && !proxDia.fechado && proxDia.periodos.length > 0) {
      const primeiroTurno = proxDia.periodos[0];
      const isTomorrow = offset === 1;

      const prefixoDia = isTomorrow
        ? 'amanhã'
        : proxDia.nome_dia.toLowerCase().replace('-feira', '');

      return {
        isOpen: false,
        nextPeriod: {
          dia_semana: nextDayIndex,
          nome_dia: proxDia.nome_dia,
          isToday: false,
          isTomorrow,
          abertura: primeiroTurno.abertura,
          fechamento: primeiroTurno.fechamento,
        },
        text: `Fechado • Abrimos ${prefixoDia} às ${primeiroTurno.abertura}`,
      };
    }
  }

  return {
    isOpen: false,
    text: 'Fechado no momento',
  };
}

/**
 * Formata os múltiplos períodos de um dia para exibição amigável.
 * Ex: "11:00 às 14:00 e 18:00 às 23:59"
 */
export function formatarPeriodosTexto(periodos: PeriodoHorario[]): string {
  if (!periodos || periodos.length === 0) return 'Fechado';

  return periodos
    .map((p) => `${p.abertura} às ${p.fechamento}`)
    .join(' e ');
}
