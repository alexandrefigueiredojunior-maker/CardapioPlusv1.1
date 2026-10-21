import { Order, ClienteCRMItem, ClienteStatusCRM, ClienteMonthlyData } from '../types';

/**
 * Configurações e limiares centralizados para o CRM de Clientes.
 * Podem ser facilmente ajustados conforme a estratégia do restaurante.
 */
export const CLIENTE_CRM_CONFIG = {
  // Limiar de dias sem pedir para considerar cliente ativo
  DIAS_ATIVO_MAX: 30,

  // Limiares de dias sem pedir para classificação "Em risco"
  DIAS_EM_RISCO_MIN: 31,
  DIAS_EM_RISCO_MAX: 90,

  // Limiar de dias sem pedir para classificação "Inativo"
  DIAS_INATIVO_MIN: 90,

  // Critérios para cliente "VIP"
  VIP_MIN_PEDIDOS: 8,
  VIP_MIN_VALOR_GASTO: 500,
  VIP_MAX_DIAS_SEM_PEDIR: 60,

  // Critérios para cliente "Frequente"
  FREQUENTE_MIN_PEDIDOS: 3,
  FREQUENTE_MAX_DIAS_ULTIMO_PEDIDO: 30,

  // Critérios para cliente "Novo"
  NOVO_MAX_PEDIDOS: 2,
  NOVO_MAX_DIAS_PRIMEIRO_PEDIDO: 30,
};

/**
 * Informações visuais e semânticas de cada status de cliente
 */
export interface ClienteStatusInfo {
  label: string;
  badgeClass: string;
  dotClass: string;
  descricao: string;
}

export const CLIENTE_STATUS_CONFIG: Record<ClienteStatusCRM, ClienteStatusInfo> = {
  vip: {
    label: 'VIP',
    badgeClass: 'bg-purple-950/40 text-purple-300 border-purple-800/80',
    dotClass: 'bg-purple-400',
    descricao: 'Cliente de alto valor e/ou grande volume de compras',
  },
  frequente: {
    label: 'Frequente',
    badgeClass: 'bg-emerald-950/40 text-emerald-300 border-emerald-800/80',
    dotClass: 'bg-emerald-400',
    descricao: 'Comprador assíduo e ativo nos últimos 30 dias',
  },
  novo: {
    label: 'Novo',
    badgeClass: 'bg-blue-950/40 text-blue-300 border-blue-800/80',
    dotClass: 'bg-blue-400',
    descricao: 'Cliente recente iniciando seu relacionamento',
  },
  em_risco: {
    label: 'Em Risco',
    badgeClass: 'bg-amber-950/40 text-amber-300 border-amber-800/80',
    dotClass: 'bg-amber-400',
    descricao: 'Cliente com compras anteriores, mas sumido há mais de 30 dias',
  },
  inativo: {
    label: 'Inativo',
    badgeClass: 'bg-stone-800/60 text-stone-400 border-stone-700/60',
    dotClass: 'bg-stone-500',
    descricao: 'Cliente sem compras há mais de 90 dias',
  },
};

/**
 * Verifica se um pedido é considerado válido para cálculos de faturamento e compras
 * Mantém a regra do sistema: pedidos cancelados NÃO contam como compras/faturamento.
 */
export function isOrderValid(order: Order | any): boolean {
  if (!order) return false;
  const status = (order.status || order.status_operacional || '').toLowerCase();
  return status !== 'cancelado';
}

/**
 * Formata valor em Real (BRL)
 */
export function formatCurrencyBRL(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Formata data no formato brasileiro dd/mm/aaaa
 */
export function formatDateBR(dateStringOrTimestamp?: string | number | null): string {
  if (!dateStringOrTimestamp) return '—';
  try {
    const d = new Date(dateStringOrTimestamp);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

/**
 * Formata data e hora no formato brasileiro dd/mm/aaaa às HH:mm
 */
export function formatDateTimeBR(dateStringOrTimestamp?: string | number | null): string {
  if (!dateStringOrTimestamp) return '—';
  try {
    const d = new Date(dateStringOrTimestamp);
    if (isNaN(d.getTime())) return '—';
    return `${d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })} às ${d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return '—';
  }
}

/**
 * Formata tempo decorrido sem pedir em texto amigável
 */
export function formatDiasSemPedir(dias: number): string {
  if (dias === 0) return 'Pediu hoje';
  if (dias === 1) return 'Há 1 dia';
  if (dias < 30) return `Há ${dias} dias`;
  const meses = Math.floor(dias / 30);
  if (meses === 1) return 'Há 1 mês';
  if (meses < 12) return `Há ${meses} meses`;
  const anos = Math.floor(dias / 365);
  return anos === 1 ? 'Há 1 ano' : `Há ${anos} anos`;
}

/**
 * Calcula os dados de evolução mensal (últimos 6 meses)
 */
export function buildMonthlyEvolution(validOrders: Order[]): ClienteMonthlyData[] {
  const months: ClienteMonthlyData[] = [];
  const now = new Date();

  // Gera os últimos 6 meses cronologicamente (do mais antigo ao atual)
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const mesAno = `${year}-${String(month + 1).padStart(2, '0')}`;
    
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const shortYear = String(year).slice(-2);
    const mesLabel = `${monthNames[month]}/${shortYear}`;

    months.push({
      mesLabel,
      mesAno,
      pedidosCount: 0,
      totalGasto: 0,
    });
  }

  // Agrupa os pedidos nos meses
  validOrders.forEach((order) => {
    const ts = order.createdTimestamp || (order.createdAt ? new Date(order.createdAt).getTime() : 0);
    if (!ts) return;
    const d = new Date(ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    
    const found = months.find((m) => m.mesAno === key);
    if (found) {
      found.pedidosCount += 1;
      found.totalGasto += Number(order.totalValue || 0);
    }
  });

  return months;
}

/**
 * Classifica o status do cliente com base no comportamento e métricas reais
 */
export function classifyClientStatus(metrics: {
  totalPedidos: number;
  totalGasto: number;
  diasSemPedir: number;
  tempoComoClienteDias: number;
}): ClienteStatusCRM {
  const { totalPedidos, totalGasto, diasSemPedir, tempoComoClienteDias } = metrics;
  const cfg = CLIENTE_CRM_CONFIG;

  if (totalPedidos === 0) {
    return 'novo';
  }

  // 1. VIP: Alto gasto ou muitos pedidos, e não abandonou o restaurante
  if (
    (totalPedidos >= cfg.VIP_MIN_PEDIDOS || totalGasto >= cfg.VIP_MIN_VALOR_GASTO) &&
    diasSemPedir <= cfg.VIP_MAX_DIAS_SEM_PEDIR
  ) {
    return 'vip';
  }

  // 2. Inativo: Mais de 90 dias sem pedir
  if (diasSemPedir >= cfg.DIAS_INATIVO_MIN) {
    return 'inativo';
  }

  // 3. Em Risco: Comprava antes (>= 2 pedidos) e está há mais de 30 dias sem pedir
  if (totalPedidos >= 2 && diasSemPedir >= cfg.DIAS_EM_RISCO_MIN) {
    return 'em_risco';
  }

  // 4. Novo: Poucos pedidos e primeiro pedido ou cadastro recente
  if (totalPedidos <= cfg.NOVO_MAX_PEDIDOS && (tempoComoClienteDias <= cfg.NOVO_MAX_DIAS_PRIMEIRO_PEDIDO || diasSemPedir <= 30)) {
    return 'novo';
  }

  // 5. Frequente: >= 3 pedidos e pediu nos últimos 30 dias
  if (totalPedidos >= cfg.FREQUENTE_MIN_PEDIDOS && diasSemPedir <= cfg.FREQUENTE_MAX_DIAS_ULTIMO_PEDIDO) {
    return 'frequente';
  }

  // Fallback baseado na recência
  if (diasSemPedir <= 30) {
    return 'frequente';
  }

  return 'em_risco';
}

/**
 * Gera frase automática explicativa para o resumo do cliente
 */
export function generateClientSummaryPhrase(item: {
  status: ClienteStatusCRM;
  totalPedidos: number;
  totalGasto: number;
  ticketMedio: number;
  diasSemPedir: number;
  pedidosPorMes: number;
  nome: string;
}): string {
  const { status, totalPedidos, totalGasto, diasSemPedir, pedidosPorMes } = item;

  if (totalPedidos === 0) {
    return 'Cliente cadastrado no sistema, ainda sem pedidos registrados.';
  }

  switch (status) {
    case 'vip':
      return `Cliente VIP de alta relevância — acumulou ${formatCurrencyBRL(totalGasto)} em ${totalPedidos} pedidos (média de ${pedidosPorMes.toFixed(1)} pedidos/mês).`;
    case 'frequente':
      return `Cliente frequente e assíduo — realiza aproximadamente ${pedidosPorMes.toFixed(1)} pedidos por mês com ticket médio de ${formatCurrencyBRL(item.ticketMedio)}.`;
    case 'novo':
      if (totalPedidos === 1) {
        return `Cliente novo — realizou seu 1º pedido ${formatDiasSemPedir(diasSemPedir).toLowerCase()}.`;
      }
      return `Cliente recente — realizou ${totalPedidos} pedidos nos últimos 30 dias.`;
    case 'em_risco':
      return `Cliente em risco de evasão — realizou ${totalPedidos} compras no passado, mas está há ${diasSemPedir} dias sem pedir.`;
    case 'inativo':
      return `Cliente inativo — está há ${diasSemPedir} dias sem realizar nenhum pedido no restaurante.`;
    default:
      return `Cliente com ${totalPedidos} pedidos e ${formatCurrencyBRL(totalGasto)} acumulados.`;
  }
}

/**
 * Processa a lista de clientes brutos e seus pedidos para gerar itens estruturados do CRM
 */
export function processClientesCRM(
  rawClientes: any[],
  rawOrders: Order[],
  restauranteId: string
): ClienteCRMItem[] {
  const now = Date.now();

  // Mapeia pedidos válidos por cliente_id e por telefone para cobertura completa
  const ordersByClienteId = new Map<string, Order[]>();
  const ordersByPhone = new Map<string, Order[]>();

  // Processa pedidos do restaurante
  rawOrders.forEach((order) => {
    // Normaliza telefone
    const rawPhone = (order.customerPhone || '').replace(/\D/g, '');
    if (rawPhone) {
      const list = ordersByPhone.get(rawPhone) || [];
      list.push(order);
      ordersByPhone.set(rawPhone, list);
    }
  });

  // Clientes conhecidos
  const processedClients: ClienteCRMItem[] = [];
  const processedClientIds = new Set<string>();
  const processedPhones = new Set<string>();

  // Agrupar e consolidar clientes duplicados por telefone limpo antes de processar
  const consolidatedClientsMap = new Map<string, any>();
  const clientIdsByPhoneMap = new Map<string, string[]>();

  rawClientes.forEach((cli) => {
    const cleanPhone = (cli.telefone || '').replace(/\D/g, '');
    const groupKey = cleanPhone && cleanPhone.length >= 10 ? `phone_${cleanPhone}` : `id_${cli.id}`;

    if (!consolidatedClientsMap.has(groupKey)) {
      consolidatedClientsMap.set(groupKey, { ...cli });
      clientIdsByPhoneMap.set(groupKey, [cli.id]);
    } else {
      const existing = consolidatedClientsMap.get(groupKey);
      const idsList = clientIdsByPhoneMap.get(groupKey) || [existing.id];
      idsList.push(cli.id);
      clientIdsByPhoneMap.set(groupKey, idsList);

      // Escolhe o melhor nome (não 'Cliente' ou o mais longo)
      if (
        cli.nome &&
        cli.nome.trim() !== 'Cliente' &&
        (existing.nome === 'Cliente' || (cli.nome.trim().length > (existing.nome || '').trim().length))
      ) {
        existing.nome = cli.nome.trim();
      }

      // Preserva email e documento se o existente não tiver
      if (!existing.email && cli.email) existing.email = cli.email;
      if (!existing.documento && (cli.documento || cli.cpf)) existing.documento = cli.documento || cli.cpf;
      if (!existing.endereco_entrega && cli.endereco_entrega) existing.endereco_entrega = cli.endereco_entrega;
      if (cli.has_password) existing.has_password = true;
      existing.pontos_saldo = Math.max(Number(existing.pontos_saldo || 0), Number(cli.pontos_saldo || 0));
    }
  });

  const uniqueClientsToProcess = Array.from(consolidatedClientsMap.values());

  uniqueClientsToProcess.forEach((cli) => {
    const cliId = cli.id;
    const cleanPhone = (cli.telefone || '').replace(/\D/g, '');
    const groupKey = cleanPhone && cleanPhone.length >= 10 ? `phone_${cleanPhone}` : `id_${cli.id}`;
    const allLinkedIds = clientIdsByPhoneMap.get(groupKey) || [cliId];

    // Obter todos os pedidos deste cliente (por todos os IDs vinculados ou por telefone)
    const clientOrdersById: Order[] = [];
    allLinkedIds.forEach((id) => {
      const ords = ordersByClienteId.get(id) || [];
      clientOrdersById.push(...ords);
    });
    const clientOrdersByPhone = cleanPhone ? ordersByPhone.get(cleanPhone) || [] : [];
    
    // Unifica pedidos únicos por ID
    const uniqueOrdersMap = new Map<string, Order>();
    [...clientOrdersById, ...clientOrdersByPhone].forEach((ord) => {
      uniqueOrdersMap.set(ord.id, ord);
    });

    const clientOrders = Array.from(uniqueOrdersMap.values());
    
    // Ordena pedidos do mais recente ao mais antigo
    clientOrders.sort((a, b) => (b.createdTimestamp || 0) - (a.createdTimestamp || 0));

    // Filtra apenas pedidos válidos para as métricas
    const validOrders = clientOrders.filter(isOrderValid);

    const totalPedidos = validOrders.length;
    const totalGasto = validOrders.reduce((sum, o) => sum + Number(o.totalValue || 0), 0);
    const ticketMedio = totalPedidos > 0 ? totalGasto / totalPedidos : 0;

    // Timestamps
    const orderTimestamps = validOrders
      .map((o) => o.createdTimestamp || (o.createdAt ? new Date(o.createdAt).getTime() : null))
      .filter((ts): ts is number => ts !== null && !isNaN(ts));

    const primeiroPedidoTimestamp = orderTimestamps.length > 0 ? Math.min(...orderTimestamps) : null;
    const ultimoPedidoTimestamp = orderTimestamps.length > 0 ? Math.max(...orderTimestamps) : null;

    const clienteCreatedAtTs = cli.created_at ? new Date(cli.created_at).getTime() : now;
    const refStartTs = primeiroPedidoTimestamp || clienteCreatedAtTs;
    const tempoComoClienteDias = Math.max(0, Math.floor((now - refStartTs) / (1000 * 60 * 60 * 24)));

    let diasSemPedir = 0;
    if (ultimoPedidoTimestamp) {
      diasSemPedir = Math.max(0, Math.floor((now - ultimoPedidoTimestamp) / (1000 * 60 * 60 * 24)));
    } else {
      diasSemPedir = tempoComoClienteDias;
    }

    // Pedidos por mês
    const monthsAsCustomer = Math.max(1, tempoComoClienteDias / 30.4375);
    const pedidosPorMes = totalPedidos > 0 ? Number((totalPedidos / monthsAsCustomer).toFixed(1)) : 0;

    // Intervalo médio entre pedidos
    let intervaloMedioDias = 0;
    if (totalPedidos > 1 && primeiroPedidoTimestamp && ultimoPedidoTimestamp) {
      intervaloMedioDias = Math.round(
        (ultimoPedidoTimestamp - primeiroPedidoTimestamp) / (1000 * 60 * 60 * 24 * (totalPedidos - 1))
      );
    }

    const status = classifyClientStatus({
      totalPedidos,
      totalGasto,
      diasSemPedir,
      tempoComoClienteDias,
    });

    const statusInfo = CLIENTE_STATUS_CONFIG[status];
    const evolucaoMensal = buildMonthlyEvolution(validOrders);

    const crmItem: ClienteCRMItem = {
      id: cli.id,
      empresa_id: cli.empresa_id,
      restaurante_id: cli.restaurante_id || restauranteId,
      nome: cli.nome || 'Cliente',
      telefone: cli.telefone || '',
      email: cli.email || undefined,
      documento: cli.documento || cli.cpf || undefined,
      has_password: Boolean(cli.has_password),
      pontos_saldo: Number(cli.pontos_saldo || 0),
      endereco_entrega: cli.endereco_entrega || null,
      created_at: cli.created_at || new Date().toISOString(),
      updated_at: cli.updated_at,
      totalPedidos,
      totalGasto,
      ticketMedio,
      primeiroPedidoData: primeiroPedidoTimestamp ? new Date(primeiroPedidoTimestamp).toISOString() : null,
      ultimoPedidoData: ultimoPedidoTimestamp ? new Date(ultimoPedidoTimestamp).toISOString() : null,
      primeiroPedidoTimestamp,
      ultimoPedidoTimestamp,
      diasSemPedir,
      pedidosPorMes,
      intervaloMedioDias,
      tempoComoClienteDias,
      status,
      statusDescricao: statusInfo.descricao,
      evolucaoMensal,
      pedidos: clientOrders,
    };

    processedClients.push(crmItem);
    processedClientIds.add(cli.id);
    if (cleanPhone) processedPhones.add(cleanPhone);
  });

  return processedClients;
}
