export type OrderStatus =
  | 'pendente'
  | 'confirmado'
  | 'em_preparo'
  | 'pronto'
  | 'aguardando_motoboy'
  | 'em_entrega'
  | 'entregue'
  | 'cancelado';

export type DeliveryType = 'delivery' | 'retirada' | 'mesa';
export type OrderSubTab = 'andamento' | 'finalizados' | 'cancelados';

export type UserRole = 'super_admin' | 'empresa_admin' | 'restaurante_admin' | 'restaurante_usuario';

export interface Empresa {
  id: string;
  nome: string;
  cnpj_cpf?: string;
  telefone?: string;
  email?: string;
  status: 'ativo' | 'inativo' | 'bloqueado';
  created_at: string;
  updated_at: string;
}

export interface Restaurante {
  id: string;
  empresa_id: string;
  nome: string;
  slug: string;
  telefone?: string;
  endereco?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  cep?: string;
  logo_url?: string;
  banner_url?: string;
  descricao?: string;
  status: 'ativo' | 'inativo' | 'bloqueado';
  aceita_pedidos: boolean;
  tempo_estimado_min_minutos?: number;
  tempo_estimado_max_minutos?: number;
  taxa_entrega_padrao?: number;
  pedido_minimo?: number;
  usar_taxa_distancia?: boolean;
  latitude?: number;
  longitude?: number;
  aceita_delivery?: boolean;
  aceita_retirada?: boolean;
  aceita_mesa?: boolean;
  aceita_pix?: boolean;
  aceita_cartao_credito?: boolean;
  aceita_cartao_debito?: boolean;
  aceita_dinheiro?: boolean;
  chave_pix?: string;
  tipo_chave_pix?: string;
  mensagem_fechado?: string;
  fidelidade_ativa?: boolean;
  pontos_por_real?: number;
  pontos_boas_vindas?: number;
  regras_fidelidade?: string;
  fcm_token?: string | null;
  planos?: string | 'PLUS' | 'BASICO' | 'plus' | 'basico' | null;
  avaliacoes_visiveis_cardapio?: boolean;
  avaliacoes_permitir_clientes?: boolean;
  avaliacoes_periodo_calculo?: '30_dias' | '60_dias' | '90_dias';
  nota_media?: number;
  total_avaliacoes?: number;
  dapi_session_id?: string | null;
  dapi_status?: 'connected' | 'disconnected' | 'connecting' | 'qrcode' | string | null;
  created_at: string;
  updated_at: string;
}

export interface FaixaEntrega {
  id: string;
  restaurante_id: string;
  distancia_maxima_km: number;
  taxa_entrega: number;
  tempo_minimo: number;
  tempo_maximo: number;
  created_at?: string;
  updated_at?: string;
}

export interface Categoria {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  descricao?: string;
  imagem_url?: string;
  ordem: number;
  status: 'ativo' | 'inativo';
  created_at: string;
  updated_at: string;
  produtos_count?: number;
}

export interface Produto {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  categoria_id: string;
  nome: string;
  descricao?: string;
  preco: number;
  preco_promocional?: number | null;
  imagem_url?: string;
  status: 'ativo' | 'inativo';
  disponivel?: boolean;
  ativo?: boolean;
  ordem: number;
  adicionais_ids?: string[];
  created_at: string;
  updated_at: string;
  categoria?: {
    id: string;
    nome: string;
  };
}

export interface GrupoAdicional {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  descricao?: string;
  obrigatorio: boolean;
  minimo: number;
  maximo: number;
  status: 'ativo' | 'inativo';
  created_at: string;
  updated_at: string;
  adicionais?: Adicional[];
}

export interface Adicional {
  id: string;
  restaurante_id: string;
  grupo_id: string;
  nome: string;
  descricao?: string;
  preco: number;
  ordem: number;
  ativo?: boolean;
  disponivel?: boolean;
  status: 'ativo' | 'inativo';
  created_at: string;
  updated_at?: string;
}

export interface HorarioFuncionamento {
  id?: string;
  empresa_id: string;
  restaurante_id: string;
  dia_semana: number; // 0 = Domingo, 1 = Segunda ... 6 = Sábado
  abertura: string; // '18:00'
  fechamento: string; // '23:30'
  fechado: boolean;
}

export interface UsuarioEmpresa {
  id: string;
  user_id: string;
  empresa_id: string;
  restaurante_id?: string;
  nome: string;
  email: string;
  perfil: UserRole;
  status: 'ativo' | 'inativo' | 'bloqueado';
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  notes?: string;
  adicionais?: {
    id?: string;
    name: string;
    price: number;
  }[];
  complements?: {
    name: string;
    price: number;
  }[];
}

export interface Order {
  id: string;
  empresaId: string;
  restauranteId: string;
  orderNumber: string; // e.g. "#1042"
  customerName: string;
  customerPhone?: string;
  clienteId?: string;
  deliveryType: DeliveryType;
  tableNumber?: string;
  deliveryAddress?: string;
  distanciaKm?: number;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  totalValue: number;
  paymentMethod: 'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro' | 'outro';
  paymentStatus: 'pago' | 'pendente' | 'pendente_entrega';
  createdAt: string; // e.g. "19:45"
  createdTimestamp: number; // timestamp in ms
  updatedAt?: string;
  updatedTimestamp?: number;
  status: OrderStatus;
  generalNotes?: string;
  cancellationReason?: string;
  dispatchTime?: string;
  dispatchTimestamp?: number;
  finishedTime?: string;
  finishedTimestamp?: number;
  cancelledTime?: string;
  cancelledTimestamp?: number;
}

export interface RestaurantUser {
  id: string;
  userId: string;
  empresaId: string;
  restauranteId: string;
  name: string;
  email: string;
  role: UserRole;
  restaurantName: string;
  restaurantLogoUrl?: string;
  dapi_session_id?: string | null;
  dapi_status?: string | null;
}

export type PlanoAssinatura = 'basico' | 'plus';

/**
 * Normaliza o valor retornado da coluna 'Planos' ou 'planos' da tabela restaurantes.
 * Trata valores como 'PLUS', 'plus', 'BASICO', 'basico', 'BÁSICO', etc.
 */
export function normalizePlano(raw?: string | null): PlanoAssinatura {
  if (!raw) return 'plus'; // Padrão seguro caso não configurado
  const cleaned = raw.toString().trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (cleaned === 'BASICO') {
    return 'basico';
  }
  return 'plus';
}

export type ActiveTab = 'pedidos' | 'cardapio' | 'clientes' | 'promocoes' | 'configuracoes' | 'whatsapp' | 'juninho' | 'planos' | 'impressora' | 'avaliacoes' | 'pixels' | 'integracoes';

export type PixelPlataforma = 'meta';

export type MetaTrackedEventName =
  | 'PageView'
  | 'ViewContent'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'Purchase';

export interface PixelPublicConfig {
  ativo: boolean;
  pixel_id: string | null;
  plataforma: PixelPlataforma;
}

export interface RestaurantePixelConfig {
  id?: string;
  restaurante_id: string;
  empresa_id?: string;
  plataforma: PixelPlataforma;
  pixel_id: string;
  has_capi_token: boolean;
  capi_token_masked: string | null;
  ativo: boolean;
  test_event_code?: string | null;
  connected_at?: string | null;
  updated_at?: string | null;
  encryption_configured?: boolean;
  capi_ready?: boolean;
}

export interface PixelEventoLog {
  id: string;
  restaurante_id: string;
  plataforma: PixelPlataforma;
  event_name: MetaTrackedEventName;
  event_id: string;
  pedido_id?: string | null;
  origem: 'capi' | 'teste';
  status: 'enviado' | 'erro' | 'ignorado';
  http_status?: number | null;
  error_message?: string | null;
  events_received?: number | null;
  fbtrace_id?: string | null;
  test_event_code?: string | null;
  event_source_url?: string | null;
  valor?: number | null;
  moeda?: string | null;
  created_at: string;
}

export type CategoriaIntencao = 'conversa' | 'informacoes' | 'pedidos' | 'notificacoes';

export interface ConfiguracaoIntencao {
  id: string;
  restaurante_id: string;
  intencao: string;
  nome: string;
  categoria: CategoriaIntencao;
  descricao?: string;
  mensagem_padrao: string;
  mensagem_personalizada: string | null;
  exemplos: string[];
  ativo: boolean;
  acao_automatica?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface NotificacaoPedidoConfig {
  id?: string;
  restaurante_id?: string;
  codigo: string;
  tipo_notificacao: string;
  nome: string;
  descricao: string;
  ativo: boolean;
  suportaModalidades?: boolean;
  exclusivoDelivery?: boolean;
  isAvaliacao?: boolean;
  mensagem_delivery?: string | null;
  mensagem_retirada?: string | null;
  mensagem_avaliacao?: string | null;
  mensagem_agradecimento_avaliacao?: string | null;
  mensagem_padrao_delivery?: string;
  mensagem_padrao_retirada?: string;
  mensagem_padrao_solicitacao?: string;
  mensagem_padrao_agradecimento?: string;
  variaveis?: string[];
}

export type PaperWidthType = '80mm' | '58mm' | 'a4';
export type FontSizeOption = 'small' | 'medium' | 'large' | 'extralarge';
export type FontFamilyOption = 'monospace' | 'sans-serif';
export type MarginOption = 'none' | 'narrow' | 'normal' | 'wide';

export interface PrinterConfig {
  autoPrintNewOrders: boolean;
  paperWidth: PaperWidthType;
  fontSize: FontSizeOption;
  fontFamily: FontFamilyOption;
  marginSize: MarginOption;
  copies: number;
  showRestaurantHeader: boolean;
  showCustomerPhone: boolean;
  showDeliveryAddress: boolean;
  showItemNotes: boolean;
  showOrderNotes: boolean;
  showPaymentDetails: boolean;
  showPixQrCode: boolean;
  customFooterText: string;
  beepOnAutoPrint: boolean;
  cutPaperFeed: boolean;
  printerName?: string;
}

export type ClienteStatusCRM = 'novo' | 'frequente' | 'vip' | 'em_risco' | 'inativo';

export interface ClienteMonthlyData {
  mesLabel: string; // Ex: "Mar/26"
  mesAno: string;   // Ex: "2026-03"
  pedidosCount: number;
  totalGasto: number;
}

export interface ClienteCRMItem {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  telefone: string;
  email?: string;
  documento?: string;
  has_password?: boolean;
  pontos_saldo?: number;
  endereco_entrega?: CustomerAddress | null;
  created_at: string;
  updated_at?: string;

  // Métricas calculadas com base nos pedidos reais válidos
  totalPedidos: number;
  totalGasto: number;
  ticketMedio: number;
  primeiroPedidoData?: string | null;
  ultimoPedidoData?: string | null;
  primeiroPedidoTimestamp?: number | null;
  ultimoPedidoTimestamp?: number | null;
  diasSemPedir: number;
  pedidosPorMes: number;
  intervaloMedioDias: number;
  tempoComoClienteDias: number;
  status: ClienteStatusCRM;
  statusDescricao: string;
  evolucaoMensal: ClienteMonthlyData[];

  // Lista dos pedidos reais do cliente
  pedidos: Order[];
}


export interface CustomerAddress {
  cep: string;
  rua: string;
  numero: string;
  bairro: string;
  cidade: string;
  estado: string;
  complemento?: string;
  referencia?: string;
  latitude?: number;
  longitude?: number;
}

export interface Cliente {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  telefone: string;
  email?: string;
  documento?: string;
  has_password?: boolean;
  pontos_saldo?: number;
  total_pedidos?: number;
  total_gasto?: number;
  endereco_entrega?: CustomerAddress | null;
  created_at: string;
  updated_at: string;
}

export interface Cupom {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  codigo: string;
  descricao?: string;
  tipo_desconto: 'porcentagem' | 'fixo';
  valor_desconto: number;
  valor_minimo_pedido: number;
  limite_uso_total?: number;
  limite_uso_por_cliente: number;
  valido_ate?: string;
  visivel_no_cardapio?: boolean;
  status: 'ativo' | 'inativo';
  created_at: string;
  updated_at: string;
  usos_count?: number;
  clientes_elegiveis?: string[]; // IDs dos clientes com acesso exclusivo
}

export interface CupomCliente {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  cupom_id: string;
  cliente_id: string;
  created_at: string;
  cliente?: {
    id: string;
    nome: string;
    telefone: string;
  };
}

export interface PromocaoAcumulo {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  descricao?: string;
  tipo: 'acumulo_valor';
  valor_meta: number;
  valor_beneficio: number;
  data_inicio?: string | null;
  data_fim?: string | null;
  status: 'ativo' | 'pausado' | 'encerrado';
  created_at: string;
  updated_at: string;
  clientes_atingiram_meta_count?: number;
}

export interface PromocaoProgressoCliente {
  id: string;
  promocao_id: string;
  cliente_id: string;
  restaurante_id: string;
  valor_acumulado: number;
  beneficio_disponivel: number;
  total_beneficio_resgatado: number;
  created_at: string;
  updated_at: string;
  promocao?: PromocaoAcumulo;
  cliente?: {
    id: string;
    nome: string;
    telefone: string;
  };
}

export interface RecompensaFidelidade {
  id: string;
  restaurante_id: string;
  titulo: string;
  descricao?: string;
  pontos_necessarios: number;
  tipo: 'desconto_reais' | 'desconto_porcentagem' | 'produto_gratis' | 'frete_gratis';
  valor_desconto: number;
  status: 'ativo' | 'inativo';
  created_at: string;
  updated_at: string;
}

export interface PontosHistorico {
  id: string;
  restaurante_id: string;
  cliente_id: string;
  pedido_id?: string;
  pontos: number;
  tipo: 'ganho_pedido' | 'resgate_recompensa' | 'bonus_boas_vindas' | 'ajuste_manual' | 'credito_pedido' | 'bonus_manual' | 'estorno_cancelamento';
  descricao?: string;
  created_at: string;
  codigo_pedido?: string;
}

export interface ClienteResumoFidelidade {
  id: string;
  empresa_id: string;
  restaurante_id: string;
  nome: string;
  telefone: string;
  cpf?: string;
  email?: string;
  pontos_saldo: number;
  total_pedidos: number;
  total_gasto: number;
  created_at: string;
  updated_at: string;
}

export interface PublicCustomerProfile {
  id: string;
  empresaId?: string;
  restauranteId?: string;
  nome: string;
  telefone: string;
  email?: string;
  documento?: string;
  pontos?: number;
  pontos_fidelidade?: number;
  pontos_saldo?: number;
  hasPassword?: boolean;
  has_password?: boolean;
  totalPedidos?: number;
  total_pedidos?: number;
  totalGasto?: number;
  total_gasto?: number;
  endereco_entrega?: CustomerAddress | null;
  enderecoEntrega?: CustomerAddress | null;
  createdAt?: string;
  created_at?: string;
}

export interface Avaliacao {
  id: string;
  empresa_id?: string;
  restaurante_id: string;
  cliente_id?: string | null;
  pedido_id?: string | null;
  avaliacao: number; // 1 to 5
  comentario?: string | null;
  cliente_nome?: string | null;
  cliente_telefone?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface AvaliacoesConfig {
  avaliacoes_visiveis_cardapio: boolean;
  avaliacoes_permitir_clientes: boolean;
  avaliacoes_periodo_calculo: '30_dias' | '60_dias' | '90_dias';
}

export type ModoAtendimentoWhatsApp = 'automatico' | 'manual';
export type StatusConversaWhatsApp = 'aguardando_atendente' | 'em_atendimento' | 'finalizada' | string;
export type RemetenteMensagemWhatsApp = 'cliente' | 'robo' | 'atendente' | string;

export interface ConversaWhatsApp {
  id: string;
  restaurante_id: string;
  nome_cliente: string;
  telefone_cliente: string;
  ultima_mensagem?: string | null;
  ultima_mensagem_em?: string | null;
  mensagens_nao_lidas: number;
  modo_atendimento: ModoAtendimentoWhatsApp;
  status: StatusConversaWhatsApp;
  foto_perfil?: string | null;
  foto_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MensagemWhatsApp {
  id: string;
  conversa_id: string;
  remetente: RemetenteMensagemWhatsApp;
  conteudo: string;
  tipo?: string;
  midia_url?: string | null;
  created_at: string;
  dapi_message_id?: string | null;
}

