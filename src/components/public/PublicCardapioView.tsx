import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Store,
  Clock,
  MapPin,
  Phone,
  Search,
  Plus,
  Minus,
  ShoppingBag,
  X,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Check,
  CreditCard,
  QrCode,
  DollarSign,
  AlertCircle,
  Sparkles,
  Share2,
  ExternalLink,
  MessageCircle,
  BadgeAlert,
  Loader2,
  CheckCircle2,
  Info,
  Calendar,
  Edit2,
  Navigation,
  Home,
  Gift,
  Receipt,
  User,
  Tag,
  Lock,
  KeyRound,
  ShieldCheck,
  Award,
  Ticket,
  LogOut,
  RefreshCw,
  Percent,
  UtensilsCrossed,
  Copy,
  Star,
  Eye,
  EyeOff,
  Wallet,
} from 'lucide-react';
import {
  Restaurante,
  Categoria,
  Produto,
  GrupoAdicional,
  Adicional,
  HorarioFuncionamento,
  DeliveryType,
  CustomerAddress,
  Order,
  Cupom,
  RecompensaFidelidade,
  PontosHistorico,
  Avaliacao,
  PixelPublicConfig,
  normalizePlano,
} from '../../types';
import {
  PixelConsentStatus,
  getPixelConsentStatus,
  savePixelConsentStatus,
  initRestaurantMetaPixel,
  generateMetaEventId,
  dispatchMetaPixelAndCapiEvent,
  hasPurchaseBeenTracked,
  markPurchaseAsTracked,
} from '../../utils/metaPixel';
import {
  calcularStatusLoja,
  agruparHorariosPorDia,
  formatarPeriodosTexto,
} from '../../utils/horariosUtils';
import {
  fetchPublicMenuBySlug,
  createPublicOrder,
  PublicMenuData,
  PublicOrderItemPayload,
  findCustomerByPhoneOnly,
  findOrCreateCustomerByPhone,
  fetchCustomerOrders,
  createCustomerAuthPassword,
  loginCustomerWithPassword,
  getCustomerCurrentSession,
  logoutCustomer,
  PublicCustomerProfile,
  fetchPublicCoupons,
  validateCoupon,
  fetchFidelidadeRecompensas,
  fetchCustomerPontosHistorico,
  redeemRewardWithPoints,
  updateCustomerProfile,
  updateCustomerAddress,
  parseCustomerAddress,
  formatAddressObjectToString,
  syncAndReconcileCustomerFidelidade,
  submitClienteAvaliacao,
  fetchRestauranteAvaliacoes,
  isMercadoPagoConnectedPublic,
  createMercadoPagoPix,
  fetchMercadoPagoPixStatus,
  requestCustomerPasswordReset,
  verifyCustomerResetCodeAndSetPassword,
} from '../../lib/supabase';
import {
  formatPhoneNumber,
  validateBrazilianPhone,
  validateFullName,
  cleanPhoneNumber,
} from '../../lib/phoneValidation';
import {
  calculateDeliveryForOrder,
  calculateDistanceMeters,
  formatEstimateTime,
  fetchAddressFromCep,
  geocodeAddressDetailed,
  sanitizeComplemento,
} from '../../utils/distance';

interface CartItem {
  cartItemId: string; // unique ID in cart
  produto: Produto;
  quantity: number;
  selectedAdicionais: {
    adicional: Adicional;
    grupo: GrupoAdicional;
  }[];
  observacao: string;
  unitPrice: number; // base price + selected additionals
  totalPrice: number; // unitPrice * quantity
}

interface PublicCardapioViewProps {
  slug?: string;
  initialRestauranteId?: string;
  onBackToAdmin?: () => void;
}

const DIAS_SEMANA_NOMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const PublicCardapioView: React.FC<PublicCardapioViewProps> = ({
  slug,
  initialRestauranteId,
  onBackToAdmin,
}) => {
  // Dados do restaurante e cardápio
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [menuData, setMenuData] = useState<PublicMenuData | null>(null);

  // Filtro / Busca
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);

  // Barra de Navegação Inferior
  const [activeNavTab, setActiveNavTab] = useState<'inicio' | 'promocoes' | 'pedidos' | 'perfil'>('inicio');

  // Modal de Detalhes do Produto
  const [selectedProduct, setSelectedProduct] = useState<Produto | null>(null);
  const [productQuantity, setProductQuantity] = useState(1);
  const [productObservacao, setProductObservacao] = useState('');
  const [selectedAdicionais, setSelectedAdicionais] = useState<
    { adicional: Adicional; grupo: GrupoAdicional }[]
  >([]);
  const [productModalError, setProductModalError] = useState<string | null>(null);

  // Carrinho & Drawer (Persistente e Isolado por Restaurante)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Modal de Informações e Horários da Loja
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);

  // Estado do Endereço de Entrega (Persistido no perfil do cliente e isolado por restaurante)
  const [customerAddress, setCustomerAddress] = useState<CustomerAddress | null>(() => {
    try {
      const storageKey = `public_delivery_customer_address_${initialRestauranteId || 'default'}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.rua && parsed.numero && parsed.bairro && parsed.cidade) {
          return {
            cep: parsed.cep || '',
            rua: parsed.rua,
            numero: parsed.numero,
            bairro: parsed.bairro,
            cidade: parsed.cidade,
            estado: parsed.estado || 'MG',
            complemento: sanitizeComplemento(parsed.complemento),
            referencia: parsed.referencia || '',
            latitude: typeof parsed.latitude === 'number' ? parsed.latitude : undefined,
            longitude: typeof parsed.longitude === 'number' ? parsed.longitude : undefined,
          };
        }
      }
    } catch (e) {
      console.warn('Erro ao restaurar endereço salvo:', e);
    }
    return null;
  });

  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [addressEntryStep, setAddressEntryStep] = useState<'cep' | 'form'>('cep');
  const [isMapConfirmOpen, setIsMapConfirmOpen] = useState(false);
  const [mapStartPoint, setMapStartPoint] = useState<{lat:number; lng:number} | null>(null);
  const [mapStartZoom, setMapStartZoom] = useState<number>(17);
  const [mapSelectedPoint, setMapSelectedPoint] = useState<{lat:number; lng:number} | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const leafletMarkerRef = useRef<any>(null);
  const [isConfirmAddressModalOpen, setIsConfirmAddressModalOpen] = useState(false);
  const [tempAddress, setTempAddress] = useState<CustomerAddress>({
    cep: '',
    rua: '',
    numero: '',
    bairro: '',
    cidade: '',
    estado: '',
    complemento: '',
    referencia: '',
  });
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [streetSuggestions, setStreetSuggestions] = useState<any[]>([]);
  const [isSearchingStreet, setIsSearchingStreet] = useState(false);
  const [streetSearchError, setStreetSearchError] = useState<string | null>(null);
  const [selectedStreetCoords, setSelectedStreetCoords] = useState<{lat:number; lng:number} | null>(null);
  const skipAutoStreetSearchRef = useRef(false);
  const [addressFormError, setAddressFormError] = useState<string | null>(null);

  // Perfil do Cliente no Cardápio Público (Isolado por Restaurante)
  const [customerProfile, setCustomerProfile] = useState<PublicCustomerProfile | null>(null);

  // Cupons de Desconto
  const [availableCoupons, setAvailableCoupons] = useState<Cupom[]>([]);
  const [isLoadingCoupons, setIsLoadingCoupons] = useState(false);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<{
    cupom: Cupom;
    discountAmount: number;
  } | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponValidationMsg, setCouponValidationMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);

  // Programa de Fidelidade & Recompensas
  const [fidelidadeRecompensas, setFidelidadeRecompensas] = useState<RecompensaFidelidade[]>([]);
  const [isLoadingRecompensas, setIsLoadingRecompensas] = useState(false);
  const [pontosHistorico, setPontosHistorico] = useState<PontosHistorico[]>([]);
  const [isLoadingPontosHistorico, setIsLoadingPontosHistorico] = useState(false);
  const [isRedeemingReward, setIsRedeemingReward] = useState(false);
  const [appliedReward, setAppliedReward] = useState<{
    recompensa: RecompensaFidelidade;
    discountAmount: number;
  } | null>(null);
  const [isRewardsModalOpen, setIsRewardsModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [redeemRewardMessage, setRedeemRewardMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Edição de Dados Cadastrais do Cliente no Restaurante
  const [isEditProfileModalOpen, setIsEditProfileModalOpen] = useState(false);
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfileEmail, setEditProfileEmail] = useState('');
  const [editProfileCpf, setEditProfileCpf] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [editProfileError, setEditProfileError] = useState<string | null>(null);
  const [editProfileSuccess, setEditProfileSuccess] = useState<string | null>(null);

  // Avaliação de Pedidos Concluídos pelo Cliente
  const [reviewOrderModal, setReviewOrderModal] = useState<Order | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewRatingHover, setReviewRatingHover] = useState<number | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState(false);

  // Armazena IDs dos pedidos já avaliados (persistido no localStorage)
  const [reviewedOrderIds, setReviewedOrderIds] = useState<Set<string>>(() => {
    try {
      const storageKey = `cardapio_reviewed_orders_${initialRestauranteId || 'default'}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch {}
    return new Set();
  });

  // Modal público com avaliações do restaurante
  const [isPublicReviewsModalOpen, setIsPublicReviewsModalOpen] = useState(false);
  const [publicReviewsList, setPublicReviewsList] = useState<Avaliacao[]>([]);
  const [isLoadingPublicReviews, setIsLoadingPublicReviews] = useState(false);
  const [restauranteNotaMedia, setRestauranteNotaMedia] = useState<number | null>(null);
  const [restauranteTotalAvaliacoes, setRestauranteTotalAvaliacoes] = useState<number | null>(null);

  // Meta Pixel & Conversions API (Configuração pública por restaurante + consentimento LGPD)
  const [pixelConfig, setPixelConfig] = useState<PixelPublicConfig | null>(null);
  const [pixelConsent, setPixelConsent] = useState<PixelConsentStatus>('pending');
  const pageViewTrackedForRestRef = useRef<string | null>(null);
  const checkoutSessionEventIdRef = useRef<string | null>(null);
  const trackedPurchaseOrderIdsRef = useRef<Set<string>>(new Set());

  // Etapas do Carrinho de Compras em Múltiplos Passos
  // 1: 'items' (Itens) -> 2: 'delivery' (Modalidade & Endereço) -> 3: 'coupons' (Cupons & Recompensas) -> 4: 'payment' (Revisão & Pagamento)
  type CartStep = 'items' | 'delivery' | 'coupons' | 'payment';
  const [cartStep, setCartStep] = useState<CartStep>('items');
  const [redeemedRewards, setRedeemedRewards] = useState<RecompensaFidelidade[]>([]);

  // Checkout Step & State (Compatibilidade e Transição)
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'phone' | 'name' | 'summary'>('cart');
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('delivery');
  const [tableNumber, setTableNumber] = useState('');

  const [customerName, setCustomerName] = useState(() => {
    try {
      return localStorage.getItem('public_customer_name') || '';
    } catch {
      return '';
    }
  });

  const [customerPhone, setCustomerPhone] = useState(() => {
    try {
      return localStorage.getItem('public_customer_phone') || '';
    } catch {
      return '';
    }
  });

  // E-mail usado no checkout online (preferencialmente recuperado do perfil do cliente).
  const [customerEmail, setCustomerEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailModalError, setEmailModalError] = useState<string | null>(null);
  const [pixCheckout, setPixCheckout] = useState<{
    session_id: string;
    qr_code: string;
    qr_code_base64: string;
    amount: number;
    expires_at?: string;
  } | null>(null);
  const [activePixSessionId, setActivePixSessionId] = useState<string | null>(null);
  const [isPixModalOpen, setIsPixModalOpen] = useState(false);
  const pixModalOpenedForSessionRef = useRef<string | null>(null);

  // Verificação em tempo real de telefone e bloqueio do campo de nome
  const [isCheckingCustomerPhone, setIsCheckingCustomerPhone] = useState(false);
  const [isCustomerNameLocked, setIsCustomerNameLocked] = useState(false);
  const [customerPhoneStatus, setCustomerPhoneStatus] = useState<'idle' | 'checking' | 'found' | 'new'>('idle');

  const [phoneStepInput, setPhoneStepInput] = useState('');
  const [phoneStepError, setPhoneStepError] = useState<string | null>(null);
  const [nameStepInput, setNameStepInput] = useState('');
  const [nameStepError, setNameStepError] = useState<string | null>(null);
  const [isValidatingCustomer, setIsValidatingCustomer] = useState(false);

  const [addressStreet, setAddressStreet] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [addressBairro, setAddressBairro] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [addressComplement, setAddressComplement] = useState('');
  const [addressCep, setAddressCep] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro' | 'mercado_pago_online'
  >('pix');
  const [changeFor, setChangeFor] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isMercadoPagoConnected, setIsMercadoPagoConnected] = useState(false);
  const [mpReturnNotice, setMpReturnNotice] = useState<{
    kind: 'loading' | 'success' | 'pending' | 'error';
    title: string;
    message: string;
  } | null>(null);

  // Meus Pedidos State
  const [customerOrdersList, setCustomerOrdersList] = useState<Order[]>([]);
  const [isLoadingCustomerOrders, setIsLoadingCustomerOrders] = useState(false);
  const [searchOrdersPhone, setSearchOrdersPhone] = useState('');

  // Senha e Proteção de Perfil / Pontos / Cupons State (Isolado por Restaurante)
  const [isCreatePasswordModalOpen, setIsCreatePasswordModalOpen] = useState(false);
  const [isLoginPasswordModalOpen, setIsLoginPasswordModalOpen] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordConfirmInput, setPasswordConfirmInput] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [isCustomerAuthenticated, setIsCustomerAuthenticated] = useState(false);
  const authenticatedPhoneRef = useRef<string | null>(null);

  // Esqueci minha senha State (WhatsApp Edge Function)
  const [isForgotPasswordModalOpen, setIsForgotPasswordModalOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [isSendingRecovery, setIsSendingRecovery] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotCooldownSeconds, setForgotCooldownSeconds] = useState(0);

  // Contagem regressiva para reenvio de código de recuperação no WhatsApp
  useEffect(() => {
    if (forgotCooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setForgotCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotCooldownSeconds]);

  // Taxa de entrega dinâmica por distância & Raio
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);
  const [distanceBlockReason, setDistanceBlockReason] = useState<string | null>(null);
  const [distanceDeliveryFee, setDistanceDeliveryFee] = useState<number | null>(null);
  const [distanceDeliveryTime, setDistanceDeliveryTime] = useState<{ min: number; max: number } | null>(null);

  // Refs para controle de sincronização e prevenção de loops/duplicações
  const isSyncingCustomerRef = useRef(false);
  const lastSyncedKeyRef = useRef<string | null>(null);
  const couponFetchRequestRef = useRef(0);

  // Sincronizar customerAddress com campos de endereço do checkout
  useEffect(() => {
    if (customerAddress) {
      setAddressStreet(customerAddress.rua);
      setAddressNumber(customerAddress.numero);
      setAddressBairro(customerAddress.bairro);
      setAddressCity(customerAddress.cidade);
      setAddressComplement(sanitizeComplemento(customerAddress.complemento));
      setAddressCep(customerAddress.cep || '');
    }
  }, [customerAddress]);

  // Pedido Concluído
  const [completedOrder, setCompletedOrder] = useState<{
    id: string;
    orderNumber: string;
    total: number;
    subtotal: number;
    discount?: number;
    deliveryFee: number;
    paymentMethod: string;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryType: DeliveryType;
    items: {
      name: string;
      quantity: number;
      price: number;
      notes?: string;
      adicionais?: string[];
    }[];
  } | null>(null);

  const [errorType, setErrorType] = useState<'not_found' | 'inactive' | 'error' | null>(null);

  // 1. Carregar dados do cardápio público
  const loadMenu = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setErrorType(null);
    try {
      const result = await fetchPublicMenuBySlug(slug, initialRestauranteId);
      if (!result.success || !result.data || !result.data.restaurante) {
        console.error('[PUBLIC CARDAPIO] erro:', result.errorMessage);
        setErrorType(result.errorType || 'not_found');
        setErrorMsg(
          result.errorMessage ||
            (result.errorType === 'inactive'
              ? 'Este restaurante está temporariamente indisponível'
              : 'Restaurante não encontrado')
        );
        setMenuData(null);
      } else {
        console.log('[PUBLIC CARDAPIO] restaurante:', result.data.restaurante.nome, result.data.restaurante.slug);
        console.log('[PUBLIC CARDAPIO] categorias:', result.data.categorias.length);
        console.log('[PUBLIC CARDAPIO] produtos:', result.data.produtos.length);
        console.log('[PUBLIC CARDAPIO] grupos adicionais:', result.data.gruposAdicionais.length);

        setMenuData(result.data);
        // Mantém 'all' para que todas as categorias e produtos apareçam agrupados por padrão
      }
    } catch (err: any) {
      console.error('[PUBLIC CARDAPIO] erro:', err);
      setErrorType('error');
      setErrorMsg(err?.message || 'Erro ao carregar o cardápio. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [slug, initialRestauranteId]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const restaurante = menuData?.restaurante;
  const categorias = menuData?.categorias || [];
  const produtos = menuData?.produtos || [];
  const gruposAdicionais = menuData?.gruposAdicionais || [];
  const horarios = menuData?.horarios || [];
  const faixasEntrega = menuData?.faixasEntrega || [];

  // Recupera o e-mail do perfil ou o último e-mail informado para este telefone neste restaurante.
  useEffect(() => {
    if (!restaurante?.id) return;
    const cleanPhone = cleanPhoneNumber(customerPhone || '');
    const profilePhone = cleanPhoneNumber(customerProfile?.telefone || '');
    const profileMatchesPhone = Boolean(cleanPhone && profilePhone && cleanPhone === profilePhone);
    let storedEmail = '';
    if (cleanPhone) {
      try {
        storedEmail = localStorage.getItem(`public_customer_email_${restaurante.id}_${cleanPhone}`) || '';
      } catch {}
    }
    const email = profileMatchesPhone ? (customerProfile?.email || storedEmail) : storedEmail;
    setCustomerEmail(String(email || '').trim().toLowerCase());
  }, [restaurante?.id, customerPhone, customerProfile?.id, customerProfile?.email, customerProfile?.telefone]);

  // Limpa o carrinho somente depois que o pedido foi confirmado ou o pagamento aprovado.
  const clearCartAfterSuccessfulOrder = useCallback(() => {
    if (restaurante?.id) {
      try {
        localStorage.removeItem(`public_cart_${restaurante.id}`);
        localStorage.removeItem(`public_applied_reward_${restaurante.id}`);
      } catch (error) {
        console.warn('Não foi possível limpar os dados persistidos do carrinho:', error);
      }
    }

    setCart([]);
    setAppliedCoupon(null);
    setAppliedReward(null);
    setCouponInput('');
    setCouponValidationMsg(null);
    setCartStep('items');
    setIsConfirmAddressModalOpen(false);
    setIsCheckoutModalOpen(false);
    setIsCartOpen(false);
  }, [restaurante?.id]);

  // Exibe a opção online somente quando o restaurante concluiu a conexão OAuth.
  useEffect(() => {
    let cancelled = false;
    if (!restaurante?.id) {
      setIsMercadoPagoConnected(false);
      return;
    }

    isMercadoPagoConnectedPublic(restaurante.id)
      .then((connected) => {
        if (!cancelled) setIsMercadoPagoConnected(connected);
      })
      .catch(() => {
        if (!cancelled) setIsMercadoPagoConnected(false);
      });

    return () => {
      cancelled = true;
    };
  }, [restaurante?.id]);

  // Recupera a sessão Pix do endereço quando o cliente retorna ou atualiza a página.
  useEffect(() => {
    if (!restaurante?.id) return;
    const url = new URL(window.location.href);
    const sessionId = url.searchParams.get('mp_session_id');
    if (sessionId) setActivePixSessionId(sessionId);
  }, [restaurante?.id]);

  // Consulta o Mercado Pago pelo backend; o pedido só é criado após aprovação verificada.
  useEffect(() => {
    if (!restaurante?.id || !activePixSessionId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearPaymentUrl = () => {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('mp_session_id');
      cleanUrl.searchParams.delete('mp_result');
      window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
    };

    const checkPixPayment = async () => {
      try {
        const result = await fetchMercadoPagoPixStatus(restaurante.id, activePixSessionId);
        if (cancelled) return;

        if (result.status === 'pending' && result.qr_code && result.qr_code_base64) {
          if (pixModalOpenedForSessionRef.current !== activePixSessionId) {
            pixModalOpenedForSessionRef.current = activePixSessionId;
            setPixCheckout({
              session_id: activePixSessionId,
              qr_code: result.qr_code,
              qr_code_base64: result.qr_code_base64,
              amount: Number(result.amount || 0),
              expires_at: result.expires_at,
            });
            setIsPixModalOpen(true);
          }
        }

        if (result.status === 'approved') {
          setIsPixModalOpen(false);
          setPixCheckout(null);
          setMpReturnNotice({
            kind: 'success',
            title: 'Pagamento aprovado!',
            message: result.order_code
              ? `Pedido #${String(result.order_code).replace(/^#+/, '')} confirmado. O restaurante já recebeu seu pedido.`
              : 'Pagamento aprovado. O restaurante já recebeu seu pedido.',
          });
          clearCartAfterSuccessfulOrder();
          setCheckoutError(null);
          clearPaymentUrl();
          setActivePixSessionId(null);
          return;
        }

        if (['expired', 'failed', 'cancelled', 'rejected'].includes(result.status)) {
          setIsPixModalOpen(false);
          setPixCheckout(null);
          setMpReturnNotice({
            kind: 'error',
            title: 'Pix não concluído',
            message: 'A cobrança não foi aprovada ou expirou. Volte ao resumo para gerar um novo Pix.',
          });
          clearPaymentUrl();
          setActivePixSessionId(null);
          return;
        }
      } catch (error) {
        console.error('[Mercado Pago] Erro ao consultar status do Pix:', error);
      }

      if (!cancelled) timer = setTimeout(checkPixPayment, 5000);
    };

    void checkPixPayment();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [restaurante?.id, activePixSessionId, clearCartAfterSuccessfulOrder]);

  const buildPixelUserData = useCallback(() => {
    return {
      name: customerName?.trim() || customerProfile?.nome || undefined,
      phone: customerPhone?.trim() || customerProfile?.telefone || undefined,
      email: customerProfile?.email || undefined,
      city: customerAddress?.cidade || undefined,
      state: customerAddress?.estado || undefined,
      zip: customerAddress?.cep || undefined,
    };
  }, [customerName, customerPhone, customerProfile, customerAddress]);

  // Carregar configuração pública do Meta Pixel exclusiva deste restaurante
  useEffect(() => {
    if (!restaurante?.id || restaurante.status !== 'ativo') {
      setPixelConfig(null);
      return;
    }

    setPixelConsent(getPixelConsentStatus(restaurante.id));
    let cancelled = false;

    fetch(`/api/public/pixel-config?restauranteId=${encodeURIComponent(restaurante.id)}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.success && json.config?.ativo && json.config?.pixel_id) {
          setPixelConfig({
            ativo: true,
            pixel_id: String(json.config.pixel_id),
            plataforma: 'meta',
          });
        } else {
          setPixelConfig(null);
        }
      })
      .catch(() => {
        if (!cancelled) setPixelConfig(null);
      });

    return () => {
      cancelled = true;
    };
  }, [restaurante?.id, restaurante?.status]);

  // Disparar PageView uma única vez por acesso ao cardápio quando consentido
  useEffect(() => {
    if (
      !restaurante?.id ||
      restaurante.status !== 'ativo' ||
      !pixelConfig?.ativo ||
      !pixelConfig.pixel_id ||
      pixelConsent !== 'accepted'
    ) {
      return;
    }

    initRestaurantMetaPixel(pixelConfig.pixel_id);

    if (pageViewTrackedForRestRef.current === restaurante.id) {
      return;
    }
    pageViewTrackedForRestRef.current = restaurante.id;

    void dispatchMetaPixelAndCapiEvent({
      restauranteId: restaurante.id,
      pixelId: pixelConfig.pixel_id,
      eventName: 'PageView',
      eventId: generateMetaEventId('pageview'),
      userData: buildPixelUserData(),
    });
  }, [restaurante?.id, restaurante?.status, pixelConfig, pixelConsent, buildPixelUserData]);

  // Reinicia identificador da sessão de checkout quando o carrinho esvaziar
  useEffect(() => {
    if (cart.length === 0) {
      checkoutSessionEventIdRef.current = null;
    }
  }, [cart.length]);

  // Modalidades de atendimento ativas e disponíveis configuradas pelo restaurante
  const availableDeliveryTypes = useMemo<DeliveryType[]>(() => {
    if (!restaurante) return ['delivery', 'retirada'];
    const isBasico = normalizePlano(restaurante.planos || (restaurante as any)?.Planos) === 'basico';
    const types: DeliveryType[] = [];
    if (restaurante.aceita_delivery !== false) types.push('delivery');
    // No Plano Básico, retirada e mesa não são permitidas
    if (!isBasico && restaurante.aceita_retirada !== false) types.push('retirada');
    if (!isBasico && restaurante.aceita_mesa === true) types.push('mesa');
    return types.length > 0 ? types : ['delivery'];
  }, [restaurante]);

  // Sincronizar deliveryType com as modalidades disponíveis
  useEffect(() => {
    if (availableDeliveryTypes.length > 0 && !availableDeliveryTypes.includes(deliveryType)) {
      setDeliveryType(availableDeliveryTypes[0]);
    }
  }, [availableDeliveryTypes, deliveryType]);

  // Checar status de funcionamento da loja (suporte completo a múltiplos períodos)
  const storeStatusResult = useMemo(() => {
    const isMasterActive = Boolean(
      restaurante && restaurante.status === 'ativo' && restaurante.aceita_pedidos !== false
    );
    return calcularStatusLoja(horarios, isMasterActive);
  }, [restaurante, horarios]);

  const isStoreOpen = storeStatusResult.isOpen;

  // Status detalhado do restaurante (Texto de Aberto/Fechado)
  const storeStatusInfo = useMemo(() => {
    return {
      isOpen: storeStatusResult.isOpen,
      text: storeStatusResult.text,
    };
  }, [storeStatusResult]);

  // Lista de horários semanais agrupados por dia para o modal
  const horariosAgrupados = useMemo(() => {
    if (!horarios || horarios.length === 0) return [];
    return agruparHorariosPorDia(horarios);
  }, [horarios]);

  // Produtos promocionais (para a aba de Promoções)
  const promoProducts = useMemo(() => {
    return produtos.filter(
      (p) => p.status !== 'inativo' && p.preco_promocional && p.preco_promocional > 0
    );
  }, [produtos]);

  // Produtos filtrados por categoria e busca
  const filteredProducts = useMemo(() => {
    return produtos.filter((p) => {
      if (p.status === 'inativo') return false;
      const matchesCategory =
        activeCategoryId === 'all' || p.categoria_id === activeCategoryId;
      const matchesSearch =
        !searchQuery.trim() ||
        p.nome.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.descricao && p.descricao.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCategory && matchesSearch;
    });
  }, [produtos, activeCategoryId, searchQuery]);

  // Agrupamento por categoria para exibição
  const categorizedProducts = useMemo(() => {
    if (activeCategoryId !== 'all' || searchQuery.trim()) {
      return null;
    }
    const map = new Map<string, { categoria: Categoria; produtos: Produto[] }>();
    categorias.forEach((cat) => {
      const prods = produtos.filter(
        (p) => p.categoria_id === cat.id && p.status === 'ativo'
      );
      if (prods.length > 0) {
        map.set(cat.id, { categoria: cat, produtos: prods });
      }
    });
    return Array.from(map.values());
  }, [categorias, produtos, activeCategoryId, searchQuery]);

  // Abrir modal de produto
  const handleOpenProduct = (prod: Produto) => {
    setSelectedProduct(prod);
    setProductQuantity(1);
    setProductObservacao('');
    setSelectedAdicionais([]);
    setProductModalError(null);

    if (
      restaurante?.id &&
      restaurante.status === 'ativo' &&
      pixelConfig?.ativo &&
      pixelConfig.pixel_id &&
      pixelConsent === 'accepted'
    ) {
      const effectivePrice =
        prod.preco_promocional && prod.preco_promocional > 0
          ? Number(prod.preco_promocional)
          : Number(prod.preco || 0);
      const eventId = generateMetaEventId('view');

      void dispatchMetaPixelAndCapiEvent({
        restauranteId: restaurante.id,
        pixelId: pixelConfig.pixel_id,
        eventName: 'ViewContent',
        eventId,
        pixelParams: {
          content_ids: [prod.id],
          content_name: prod.nome,
          content_type: 'product',
          value: effectivePrice,
          currency: 'BRL',
        },
        customData: {
          currency: 'BRL',
          value: effectivePrice,
          content_ids: [prod.id],
          content_name: prod.nome,
          content_type: 'product',
          contents: [
            {
              id: prod.id,
              quantity: 1,
              item_price: effectivePrice,
              title: prod.nome,
            },
          ],
        },
        userData: buildPixelUserData(),
      });
    }
  };

  // Toggle ou seleção de adicional
  const handleToggleAdicional = (
    grupo: GrupoAdicional,
    adicional: Adicional,
    isSelected: boolean
  ) => {
    setProductModalError(null);
    const grupoSelected = selectedAdicionais.filter((item) => item.grupo.id === grupo.id);

    if (isSelected) {
      // Desmarcar
      setSelectedAdicionais((prev) =>
        prev.filter((item) => item.adicional.id !== adicional.id)
      );
    } else {
      // Marcar
      if (grupo.maximo === 1) {
        // Radio: substitui qualquer seleção anterior deste grupo
        setSelectedAdicionais((prev) => [
          ...prev.filter((item) => item.grupo.id !== grupo.id),
          { adicional, grupo },
        ]);
      } else {
        // Checkbox múltiplo: valida se já atingiu o máximo
        if (grupoSelected.length >= grupo.maximo) {
          setProductModalError(`Você pode escolher no máximo ${grupo.maximo} opção(ões) em "${grupo.nome}".`);
          return;
        }
        setSelectedAdicionais((prev) => [...prev, { adicional, grupo }]);
      }
    }
  };

  // Calcular preço do produto no modal
  const modalProductBasePrice = useMemo(() => {
    if (!selectedProduct) return 0;
    return selectedProduct.preco_promocional && selectedProduct.preco_promocional > 0
      ? selectedProduct.preco_promocional
      : selectedProduct.preco;
  }, [selectedProduct]);

  const modalAdicionaisTotal = useMemo(() => {
    return selectedAdicionais.reduce((sum, item) => sum + (item.adicional.preco || 0), 0);
  }, [selectedAdicionais]);

  const modalItemTotalPrice = useMemo(() => {
    return (modalProductBasePrice + modalAdicionaisTotal) * productQuantity;
  }, [modalProductBasePrice, modalAdicionaisTotal, productQuantity]);

  // Grupos e Adicionais específicos vinculados ao produto selecionado
  const productApplicableGrupos = useMemo(() => {
    if (!selectedProduct) return [];
    const productAdicIds = new Set(
      Array.isArray(selectedProduct.adicionais_ids) ? selectedProduct.adicionais_ids : []
    );

    if (productAdicIds.size === 0) return [];

    return gruposAdicionais
      .filter((g) => g.status === 'ativo')
      .map((g) => {
        const matchingAdicionais = (g.adicionais || []).filter(
          (a) =>
            a.ativo !== false &&
            a.status !== 'inativo' &&
            productAdicIds.has(a.id)
        );
        return {
          ...g,
          adicionais: matchingAdicionais,
        };
      })
      .filter((g) => g.adicionais && g.adicionais.length > 0);
  }, [selectedProduct, gruposAdicionais]);

  // Validar e adicionar ao carrinho
  const handleAddToCart = () => {
    if (!selectedProduct) return;
    setProductModalError(null);

    // Validar grupos obrigatórios e mínimos apenas entre os grupos aplicáveis a este produto
    for (const grupo of productApplicableGrupos) {
      if (grupo.status === 'inativo') continue;
      const count = selectedAdicionais.filter((item) => item.grupo.id === grupo.id).length;
      if (grupo.obrigatorio && count < (grupo.minimo || 1)) {
        setProductModalError(
          `O grupo "${grupo.nome}" é obrigatório. Selecione pelo menos ${grupo.minimo || 1} opção(ões).`
        );
        return;
      }
      if (count > grupo.maximo) {
        setProductModalError(
          `O grupo "${grupo.nome}" permite no máximo ${grupo.maximo} opção(ões).`
        );
        return;
      }
    }

    const unitPrice = modalProductBasePrice + modalAdicionaisTotal;
    const cartItemId = `${selectedProduct.id}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const totalPrice = unitPrice * productQuantity;
    const newItem: CartItem = {
      cartItemId,
      produto: selectedProduct,
      quantity: productQuantity,
      selectedAdicionais: [...selectedAdicionais],
      observacao: productObservacao.trim(),
      unitPrice,
      totalPrice,
    };

    if (
      restaurante?.id &&
      restaurante.status === 'ativo' &&
      pixelConfig?.ativo &&
      pixelConfig.pixel_id &&
      pixelConsent === 'accepted'
    ) {
      const eventId = generateMetaEventId('addtocart');
      void dispatchMetaPixelAndCapiEvent({
        restauranteId: restaurante.id,
        pixelId: pixelConfig.pixel_id,
        eventName: 'AddToCart',
        eventId,
        pixelParams: {
          content_ids: [selectedProduct.id],
          content_name: selectedProduct.nome,
          content_type: 'product',
          value: totalPrice,
          currency: 'BRL',
          num_items: productQuantity,
          contents: [
            {
              id: selectedProduct.id,
              quantity: productQuantity,
              item_price: unitPrice,
            },
          ],
        },
        customData: {
          currency: 'BRL',
          value: totalPrice,
          content_ids: [selectedProduct.id],
          content_name: selectedProduct.nome,
          content_type: 'product',
          num_items: productQuantity,
          contents: [
            {
              id: selectedProduct.id,
              quantity: productQuantity,
              item_price: unitPrice,
              title: selectedProduct.nome,
            },
          ],
        },
        userData: buildPixelUserData(),
      });
    }

    setCart((prev) => [...prev, newItem]);
    setSelectedProduct(null);
    setCartStep('items');
    setIsCartOpen(true);
  };

  // Ações do Carrinho
  const handleUpdateCartQuantity = (cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartItemId === cartItemId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            return {
              ...item,
              quantity: newQty,
              totalPrice: item.unitPrice * newQty,
            };
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  // Carregar carrinho persistido e isolado por restaurante
  useEffect(() => {
    if (!restaurante?.id) return;
    try {
      const storageKey = `public_cart_${restaurante.id}`;
      const savedCart = localStorage.getItem(storageKey);
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) {
          setCart(parsed);
        }
      } else {
        setCart([]);
      }

      // Carregar perfil e auth isolados para este restaurante
      const profileKey = `public_customer_profile_${restaurante.id}`;
      const savedProfile = localStorage.getItem(profileKey);
      let restoredProfilePhone = '';
      if (savedProfile) {
        try {
          const parsed = JSON.parse(savedProfile);
          setCustomerProfile(parsed);
          if (parsed.nome) {
            setCustomerName(parsed.nome);
          }
          if (parsed.telefone) {
            restoredProfilePhone = cleanPhoneNumber(parsed.telefone);
            setCustomerPhone(formatPhoneNumber(parsed.telefone));
          }
          const savedAddr = parseCustomerAddress(parsed.endereco_entrega || parsed.enderecoEntrega);
          if (savedAddr && isAddressValid(savedAddr)) {
            setCustomerAddress(savedAddr);
          }
        } catch {}
      }

      // Carregar carteira de recompensas resgatadas disponíveis para este restaurante
      const redeemedStorageKey = `public_redeemed_rewards_${restaurante.id}`;
      const savedRedeemed = localStorage.getItem(redeemedStorageKey);
      let initialRedeemed: RecompensaFidelidade[] = [];
      if (savedRedeemed) {
        try {
          const parsed = JSON.parse(savedRedeemed);
          if (Array.isArray(parsed)) {
            initialRedeemed = parsed;
          }
        } catch {}
      }

      // Carregar recompensa resgatada ativa para este restaurante
      const rewardStorageKey = `public_applied_reward_${restaurante.id}`;
      const savedReward = localStorage.getItem(rewardStorageKey);
      if (savedReward) {
        try {
          const parsedRew = JSON.parse(savedReward);
          if (parsedRew && parsedRew.recompensa) {
            setAppliedReward(parsedRew);
            if (!initialRedeemed.some((r) => r.id === parsedRew.recompensa.id)) {
              initialRedeemed.push(parsedRew.recompensa);
            }
          }
        } catch {}
      }
      setRedeemedRewards(initialRedeemed);

      // Verificar sessão real ativa do cliente no cliente Supabase isolado deste restaurante
      getCustomerCurrentSession(restaurante.id)
        .then((sessionProfile) => {
          if (sessionProfile) {
            const sessionCleanPhone = cleanPhoneNumber(sessionProfile.telefone || restoredProfilePhone || '');
            authenticatedPhoneRef.current = sessionCleanPhone || null;
            setIsCustomerAuthenticated(true);
            setCustomerProfile(sessionProfile);
            if (sessionProfile.nome) setCustomerName(sessionProfile.nome);
            if (sessionProfile.telefone) setCustomerPhone(formatPhoneNumber(sessionProfile.telefone));
            const sessionAddr = parseCustomerAddress(sessionProfile.endereco_entrega || sessionProfile.enderecoEntrega);
            if (sessionAddr && isAddressValid(sessionAddr)) {
              setCustomerAddress(sessionAddr);
              try {
                localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(sessionAddr));
              } catch {}
            }
            try {
              localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(sessionProfile));
              localStorage.setItem(`public_customer_authenticated_${restaurante.id}`, 'true');
            } catch {}
          } else {
            const authKey = `public_customer_authenticated_${restaurante.id}`;
            const hasLocalAuth = localStorage.getItem(authKey) === 'true';
            authenticatedPhoneRef.current = hasLocalAuth ? (restoredProfilePhone || null) : null;
            setIsCustomerAuthenticated(hasLocalAuth);
          }
        })
        .catch(() => {
          const authKey = `public_customer_authenticated_${restaurante.id}`;
          const hasLocalAuth = localStorage.getItem(authKey) === 'true';
          authenticatedPhoneRef.current = hasLocalAuth ? (restoredProfilePhone || null) : null;
          setIsCustomerAuthenticated(hasLocalAuth);
        });
    } catch (e) {
      console.warn('Erro ao restaurar dados do restaurante:', e);
    }
  }, [restaurante?.id]);

  // Carregar cupons e recompensas ativas do restaurante
  useEffect(() => {
    if (!restaurante?.id) return;
    let isMounted = true;
    const requestId = ++couponFetchRequestRef.current;
    setIsLoadingCoupons(true);
    setIsLoadingRecompensas(true);

    fetchPublicCoupons(restaurante.id)
      .then((coupons) => {
        if (isMounted && requestId === couponFetchRequestRef.current) setAvailableCoupons(coupons);
      })
      .catch((err) => console.warn('Erro ao carregar cupons:', err))
      .finally(() => {
        if (isMounted && requestId === couponFetchRequestRef.current) setIsLoadingCoupons(false);
      });

    fetchFidelidadeRecompensas(restaurante.id)
      .then((recompensas) => {
        if (isMounted) setFidelidadeRecompensas(recompensas);
      })
      .catch((err) => console.warn('Erro ao carregar recompensas:', err))
      .finally(() => {
        if (isMounted) setIsLoadingRecompensas(false);
      });

    return () => {
      isMounted = false;
    };
  }, [restaurante?.id]);

  // Persistir carrinho no localStorage sempre que houver alteração
  useEffect(() => {
    if (!restaurante?.id) return;
    try {
      const storageKey = `public_cart_${restaurante.id}`;
      if (cart.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(cart));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch (e) {
      console.warn('Erro ao salvar carrinho no localStorage:', e);
    }
  }, [cart, restaurante?.id]);

  // Sincronizar dados do cliente quando telefone existir (Isolado no Restaurante)
  const syncCustomerData = useCallback(async (phone: string, name?: string, force = false) => {
    if (!restaurante?.id || !phone) return;
    const validation = validateBrazilianPhone(phone);
    if (!validation.isValid) return;

    const syncKey = `${restaurante.id}_${validation.cleanPhone}`;
    if (!force && lastSyncedKeyRef.current === syncKey) {
      return;
    }
    isSyncingCustomerRef.current = true;
    lastSyncedKeyRef.current = syncKey;
    try {
      const profile = await findOrCreateCustomerByPhone({
        empresaId: restaurante.empresa_id,
        restauranteId: restaurante.id,
        telefone: validation.cleanPhone,
        nome: name || customerName || 'Cliente',
      });
      // Reconciliar pontos retroativos de pedidos anteriores se a fidelidade estiver ativa
      if (restaurante?.fidelidade_ativa && profile?.id && !profile.id.startsWith('local-')) {
        try {
          const recon = await syncAndReconcileCustomerFidelidade(restaurante.id, profile.id);
          if (recon.addedPoints > 0) {
            profile.pontos = recon.currentBalance;
            profile.pontos_saldo = recon.currentBalance;
            profile.pontos_fidelidade = recon.currentBalance;
          } else if (recon.currentBalance > 0 && recon.currentBalance !== profile.pontos_fidelidade) {
            profile.pontos = recon.currentBalance;
            profile.pontos_saldo = recon.currentBalance;
            profile.pontos_fidelidade = recon.currentBalance;
          }
        } catch (rErr) {
          console.warn('Aviso ao conciliar pontos de fidelidade:', rErr);
        }
      }

      lastSyncedKeyRef.current = syncKey;
      setCustomerProfile(profile);
      const profileAddr = parseCustomerAddress(profile.endereco_entrega || profile.enderecoEntrega);
      if (profileAddr && isAddressValid(profileAddr)) {
        setCustomerAddress(profileAddr);
        try {
          localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(profileAddr));
        } catch {}
      }
      try {
        localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(profile));
      } catch (e) {
        console.warn('Erro ao gravar perfil no storage:', e);
      }
    } catch (err) {
      console.warn('Aviso ao sincronizar cliente:', err);
    } finally {
      isSyncingCustomerRef.current = false;
    }
  }, [restaurante?.id, restaurante?.empresa_id, customerName]);

  // Carregar extrato de pontos de fidelidade do cliente no restaurante (apenas se autenticado com senha)
  const loadCustomerPontosHistory = useCallback(async () => {
    if (!restaurante?.id || !customerProfile?.id || !isCustomerAuthenticated) return;
    setIsLoadingPontosHistorico(true);
    try {
      const history = await fetchCustomerPontosHistorico(
        restaurante.id,
        customerProfile.id,
        customerPhone || customerProfile.telefone
      );
      setPontosHistorico(history);
      const histTotal = history.reduce((sum, h) => sum + Number(h.pontos || 0), 0);
      if (histTotal > 0 && histTotal > (customerProfile.pontos_fidelidade || 0)) {
        setCustomerProfile((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            pontos: histTotal,
            pontos_saldo: histTotal,
            pontos_fidelidade: histTotal,
          };
          try {
            localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }
    } catch (err) {
      console.warn('Erro ao buscar histórico de pontos:', err);
    } finally {
      setIsLoadingPontosHistorico(false);
    }
  }, [restaurante?.id, customerProfile?.id, customerPhone, customerProfile?.telefone, isCustomerAuthenticated]);

  // Carregar pedidos do cliente ao acessar a aba 'pedidos' (somente se autenticado com senha)
  const loadCustomerOrdersList = useCallback(async (phoneToSearch?: string, explicitClienteId?: string | null, forceAuthenticated = false) => {
    if (!restaurante?.id) return;
    if (!isCustomerAuthenticated && !forceAuthenticated) {
      setCustomerOrdersList([]);
      return;
    }
    const targetPhone = phoneToSearch || customerPhone || searchOrdersPhone;
    const clean = cleanPhoneNumber(targetPhone);
    const targetClienteId = explicitClienteId !== undefined ? explicitClienteId : (customerProfile?.id || null);

    if (!clean && !targetClienteId) return;

    setIsLoadingCustomerOrders(true);
    try {
      const orders = await fetchCustomerOrders({
        telefone: clean || undefined,
        clienteId: targetClienteId || undefined,
        restauranteId: restaurante.id,
      });
      setCustomerOrdersList(orders);
    } catch (err) {
      console.warn('Erro ao carregar pedidos do cliente:', err);
    } finally {
      setIsLoadingCustomerOrders(false);
    }
  }, [customerPhone, searchOrdersPhone, customerProfile?.id, restaurante?.id, isCustomerAuthenticated]);

  // Limpar histórico se desautenticado e carregar pedidos automaticamente quando autenticado na aba 'pedidos'
  useEffect(() => {
    if (!isCustomerAuthenticated) {
      setCustomerOrdersList([]);
      return;
    }
    if (activeNavTab === 'pedidos') {
      loadCustomerOrdersList();
    }
  }, [activeNavTab, isCustomerAuthenticated, loadCustomerOrdersList]);

  // Disparar ações específicas da aba de perfil quando a navegação mudar
  useEffect(() => {
    if (activeNavTab === 'perfil') {
      if (customerPhone) {
        syncCustomerData(customerPhone, customerName, true);
      }
      if (customerProfile?.id && isCustomerAuthenticated) {
        loadCustomerPontosHistory();
      }
    }
  }, [activeNavTab]);

  // Consulta em tempo real (estritamente LEITURA - Zero Inserções) ao digitar o telefone
  useEffect(() => {
    if (!restaurante?.id) return;

    const validation = validateBrazilianPhone(customerPhone);
    if (!validation.isValid) {
      if (isCustomerNameLocked) {
        setIsCustomerNameLocked(false);
      }
      setIsCheckingCustomerPhone(false);
      setCustomerPhoneStatus('idle');
      return;
    }

    let isCancelled = false;
    const clean = validation.cleanPhone;

    // Se o usuário estava autenticado com outro número e alterou o telefone, revogar a sessão atual por segurança
    if (isCustomerAuthenticated && authenticatedPhoneRef.current && clean !== authenticatedPhoneRef.current) {
      authenticatedPhoneRef.current = null;
      setIsCustomerAuthenticated(false);
      setCustomerOrdersList([]);
      setPontosHistorico([]);
      try {
        localStorage.removeItem(`public_customer_authenticated_${restaurante.id}`);
      } catch {}
      logoutCustomer(restaurante.id).catch(() => {});
    }

    async function checkCustomerAccount() {
      setIsCheckingCustomerPhone(true);
      setCustomerPhoneStatus('checking');

      try {
        const existingCustomer = await findCustomerByPhoneOnly({
          restauranteId: restaurante!.id,
          telefone: clean,
        });

        if (isCancelled) return;

        if (existingCustomer) {
          const hasRealName =
            existingCustomer.nome &&
            existingCustomer.nome.trim() !== '' &&
            existingCustomer.nome.trim().toLowerCase() !== 'cliente';

          if (hasRealName) {
            // Cliente já existente com nome gravado: preenche o nome e bloqueia o campo para digitação
            setCustomerName(existingCustomer.nome);
            try {
              localStorage.setItem('public_customer_name', existingCustomer.nome);
            } catch {}
            setIsCustomerNameLocked(true);
          } else {
            // Conta localizada mas sem nome personalizado ainda: mantém editável para informar nome completo
            setIsCustomerNameLocked(false);
          }

          setCustomerPhoneStatus('found');
          setCustomerProfile(existingCustomer);

          // Carregar endereço previamente cadastrado se houver e o cliente ainda não selecionou outro
          const profileAddr = parseCustomerAddress(existingCustomer.endereco_entrega || existingCustomer.enderecoEntrega);
          if (profileAddr && isAddressValid(profileAddr)) {
            setCustomerAddress(profileAddr);
            try {
              localStorage.setItem(`public_delivery_customer_address_${restaurante!.id}`, JSON.stringify(profileAddr));
            } catch {}
          }
        } else {
          // Novo cliente: mantém/deixa o campo de nome editável para o cliente digitar
          setIsCustomerNameLocked(false);
          setCustomerPhoneStatus('new');
          setCustomerProfile(null);
        }
      } catch (err) {
        console.warn('Aviso ao consultar cadastro por telefone:', err);
        if (!isCancelled) {
          setIsCustomerNameLocked(false);
          setCustomerPhoneStatus('idle');
        }
      } finally {
        if (!isCancelled) {
          setIsCheckingCustomerPhone(false);
        }
      }
    }

    checkCustomerAccount();

    return () => {
      isCancelled = true;
    };
  }, [restaurante?.id, customerPhone]);

  // Calcular distância e taxa dinâmica quando houver endereço e tipo delivery
  useEffect(() => {
    let isCancelled = false;

    async function computeDistanceAndFee() {
      if (!restaurante || deliveryType !== 'delivery' || !customerAddress || !isAddressValid(customerAddress)) {
        setDistanceKm(null);
        setDistanceBlockReason(null);
        setDistanceDeliveryFee(null);
        setDistanceDeliveryTime(null);
        return;
      }

      if (!restaurante.usar_taxa_distancia) {
        setDistanceKm(null);
        setDistanceBlockReason(null);
        setDistanceDeliveryFee(Number(restaurante.taxa_entrega_padrao || 0));
        setDistanceDeliveryTime({
          min: restaurante.tempo_estimado_min_minutos || 30,
          max: restaurante.tempo_estimado_max_minutos || 50,
        });
        return;
      }

      const faixas = menuData?.faixasEntrega || [];
      setIsCalculatingDistance(true);
      setDistanceBlockReason(null);

      try {
        const result = await calculateDeliveryForOrder(
          restaurante,
          customerAddress,
          faixas
        );

        if (isCancelled) return;

        setDistanceKm(result.distanceKm);

        if (result.errorMessage) {
          setDistanceBlockReason(result.errorMessage);
          setDistanceDeliveryFee(null);
        } else {
          setDistanceBlockReason(null);
          setDistanceDeliveryFee(result.taxaEntrega);
          setDistanceDeliveryTime({
            min: result.tempoMinimo,
            max: result.tempoMaximo,
          });
        }
      } catch (err) {
        console.warn('Erro ao calcular taxa por distância:', err);
        if (!isCancelled) {
          setDistanceDeliveryFee(Number(restaurante.taxa_entrega_padrao || 0));
        }
      } finally {
        if (!isCancelled) {
          setIsCalculatingDistance(false);
        }
      }
    }

    computeDistanceAndFee();

    return () => {
      isCancelled = true;
    };
  }, [restaurante, deliveryType, customerAddress, menuData?.faixasEntrega]);

  // Cálculos do Carrinho com Cupom de Desconto e Recompensa de Fidelidade
  const cartSubtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.totalPrice, 0);
  }, [cart]);

  const cartDeliveryFee = useMemo(() => {
    if (deliveryType !== 'delivery') return 0;
    if (restaurante?.usar_taxa_distancia) {
      return distanceDeliveryFee !== null ? distanceDeliveryFee : Number(restaurante.taxa_entrega_padrao || 0);
    }
    return restaurante?.taxa_entrega_padrao ? Number(restaurante.taxa_entrega_padrao) : 0;
  }, [deliveryType, restaurante, distanceDeliveryFee]);

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0;
    return appliedCoupon.discountAmount || 0;
  }, [appliedCoupon]);

  const rewardDiscount = useMemo(() => {
    if (!appliedReward) return 0;
    const { recompensa } = appliedReward;
    if (recompensa.tipo === 'desconto_reais' || recompensa.tipo === 'produto_gratis') {
      return Math.min(cartSubtotal, Number(recompensa.valor_desconto || 0));
    }
    if (recompensa.tipo === 'desconto_porcentagem') {
      const pct = Number(recompensa.valor_desconto || 0);
      return Math.round((cartSubtotal * (pct / 100)) * 100) / 100;
    }
    if (recompensa.tipo === 'frete_gratis') {
      return cartDeliveryFee;
    }
    return Math.min(cartSubtotal, Number(recompensa.valor_desconto || 0));
  }, [appliedReward, cartSubtotal, cartDeliveryFee]);

  const totalDiscount = useMemo(() => {
    return couponDiscount + rewardDiscount;
  }, [couponDiscount, rewardDiscount]);

  const cartTotal = useMemo(() => {
    const isFreeDelivery = appliedReward?.recompensa.tipo === 'frete_gratis';
    const effectiveDeliveryFee = isFreeDelivery ? 0 : cartDeliveryFee;
    const totalComDesconto = Math.max(0, cartSubtotal - totalDiscount);
    return totalComDesconto + effectiveDeliveryFee;
  }, [cartSubtotal, totalDiscount, cartDeliveryFee, appliedReward]);

  const pedidoMinimo = restaurante?.pedido_minimo ? Number(restaurante.pedido_minimo) : 0;
  const isMinOrderSatisfied = cartSubtotal >= pedidoMinimo;

  // Disparar InitiateCheckout apenas uma vez por sessão de checkout quando o cliente avança para entrega/pagamento
  useEffect(() => {
    const isEnteringCheckout =
      (isCartOpen && (cartStep === 'delivery' || cartStep === 'coupons' || cartStep === 'payment')) ||
      isCheckoutModalOpen;

    if (!isEnteringCheckout || cart.length === 0) return;
    if (
      !restaurante?.id ||
      restaurante.status !== 'ativo' ||
      !pixelConfig?.ativo ||
      !pixelConfig.pixel_id ||
      pixelConsent !== 'accepted'
    ) {
      return;
    }

    if (checkoutSessionEventIdRef.current) {
      return;
    }

    const eventId = generateMetaEventId('checkout');
    checkoutSessionEventIdRef.current = eventId;

    const contentIds = cart.map((item) => item.produto.id);
    const numItems = cart.reduce((acc, item) => acc + item.quantity, 0);
    const contents = cart.map((item) => ({
      id: item.produto.id,
      quantity: item.quantity,
      item_price: item.unitPrice,
      title: item.produto.nome,
    }));

    void dispatchMetaPixelAndCapiEvent({
      restauranteId: restaurante.id,
      pixelId: pixelConfig.pixel_id,
      eventName: 'InitiateCheckout',
      eventId,
      pixelParams: {
        currency: 'BRL',
        value: cartTotal,
        content_ids: contentIds,
        content_type: 'product',
        num_items: numItems,
        contents: contents.map(({ id, quantity, item_price }) => ({ id, quantity, item_price })),
      },
      customData: {
        currency: 'BRL',
        value: cartTotal,
        content_ids: contentIds,
        content_type: 'product',
        num_items: numItems,
        contents,
      },
      userData: buildPixelUserData(),
    });
  }, [
    isCartOpen,
    cartStep,
    isCheckoutModalOpen,
    cart,
    cartTotal,
    restaurante?.id,
    restaurante?.status,
    pixelConfig,
    pixelConsent,
    buildPixelUserData,
  ]);

  // Ações de Cupom de Desconto
  const handleApplyCoupon = async (codeToApply?: string) => {
    const code = (codeToApply || couponInput).trim();
    if (!code) {
      setCouponValidationMsg({ type: 'error', text: 'Informe o código do cupom.' });
      return;
    }
    if (!restaurante?.id) return;

    setIsValidatingCoupon(true);
    setCouponValidationMsg(null);
    try {
      const result = await validateCoupon({
        restauranteId: restaurante.id,
        clienteId: customerProfile?.id,
        clienteTelefone: customerPhone,
        codigo: code,
        subtotal: cartSubtotal,
      });

      if (!result.valid || !result.cupom) {
        setCouponValidationMsg({ type: 'error', text: result.message });
        setAppliedCoupon(null);
        return;
      }

      setAppliedCoupon({
        cupom: result.cupom,
        discountAmount: result.discountAmount,
      });
      setCouponValidationMsg({ type: 'success', text: result.message });
      setCouponInput(result.cupom.codigo);
    } catch (err: any) {
      setCouponValidationMsg({ type: 'error', text: err?.message || 'Erro ao validar cupom.' });
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponValidationMsg(null);
  };

  const handleCopyCoupon = async (codigo: string) => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiedCouponCode(codigo);
      setTimeout(() => setCopiedCouponCode((prev) => (prev === codigo ? null : prev)), 2500);
    } catch {
      // Fallback
    }
  };

  const handleUsePublicCoupon = async (cupom: Cupom) => {
    setCouponInput(cupom.codigo);
    handleCopyCoupon(cupom.codigo);

    // Se o cliente já tiver itens no carrinho, abre o carrinho e tenta aplicar o cupom diretamente
    if (cart.length > 0) {
      setIsCartOpen(true);
      await handleApplyCoupon(cupom.codigo);
    } else {
      // Se o carrinho ainda estiver vazio, abre o carrinho ou notifica para adicionar itens
      setIsCartOpen(true);
      setCouponValidationMsg({
        type: 'success',
        text: `Cupom ${cupom.codigo} copiado! Adicione itens ao carrinho para aplicar o desconto.`,
      });
    }
  };

  // Carregar dados de cupons e fidelidade
  const loadCustomerFidelidade = useCallback(async () => {
    if (!restaurante?.id) return;
    setIsLoadingRecompensas(true);
    try {
      const recs = await fetchFidelidadeRecompensas(restaurante.id);
      setFidelidadeRecompensas(recs);
    } catch (e) {
      console.warn('Erro ao carregar recompensas:', e);
    } finally {
      setIsLoadingRecompensas(false);
    }
  }, [restaurante?.id]);

  const loadRestaurantCoupons = useCallback(async () => {
    if (!restaurante?.id) return;
    const requestId = ++couponFetchRequestRef.current;
    setIsLoadingCoupons(true);
    try {
      const c = await fetchPublicCoupons(restaurante.id, customerPhone);
      if (requestId === couponFetchRequestRef.current) setAvailableCoupons(c);
    } catch (e) {
      console.warn('Erro ao carregar cupons:', e);
    } finally {
      if (requestId === couponFetchRequestRef.current) setIsLoadingCoupons(false);
    }
  }, [restaurante?.id, customerPhone]);

  // Garante que identificação, endereço e cupons sejam carregados antes de avançar.
  const handleContinueToCoupons = async () => {
    setCheckoutError(null);

    const phoneValidation = validateBrazilianPhone(customerPhone);
    if (!phoneValidation.isValid) {
      setCheckoutError('Informe um WhatsApp válido com DDD para continuar.');
      return;
    }

    const nameValidation = validateFullName(customerName);
    if (!nameValidation.isValid) {
      setCheckoutError('Informe seu nome completo para continuar.');
      return;
    }

    if (isCheckingCustomerPhone || customerPhoneStatus === 'checking') {
      setCheckoutError('Estamos consultando seu cadastro. Aguarde a conclusão da consulta.');
      return;
    }

    if (deliveryType === 'delivery') {
      if (!customerAddress || !isAddressValid(customerAddress)) {
        handleOpenAddressModal();
        return;
      }
      if (distanceBlockReason) {
        setCheckoutError(distanceBlockReason);
        return;
      }
    }

    if (deliveryType === 'mesa' && !tableNumber.trim()) {
      setCheckoutError('Por favor, informe o número da mesa.');
      return;
    }

    await loadRestaurantCoupons();
    setCartStep('coupons');
  };

  // Resgate de Recompensa de Fidelidade com Pontos (Obrigatório Autenticação com Senha)
  const handleRedeemReward = async (recompensaOrId: RecompensaFidelidade | string) => {
    if (!restaurante?.id) {
      setRedeemRewardMessage({ type: 'error', text: 'Restaurante não identificado.' });
      return;
    }

    // REGRA DE SEGURANÇA (Opção 2): Exige autenticação com senha para resgatar
    if (!isCustomerAuthenticated || !customerProfile?.id) {
      const hasPwd = Boolean(customerProfile?.has_password || customerProfile?.hasPassword);
      setRedeemRewardMessage({
        type: 'error',
        text: hasPwd
          ? 'Você precisa entrar com sua senha para desbloquear e resgatar recompensas.'
          : 'Cadastre uma senha de acesso para proteger sua conta e resgatar recompensas.',
      });
      if (hasPwd) {
        setIsLoginPasswordModalOpen(true);
      } else {
        setIsCreatePasswordModalOpen(true);
      }
      return;
    }

    const recompensa = typeof recompensaOrId === 'string'
      ? fidelidadeRecompensas.find((r) => r.id === recompensaOrId)
      : recompensaOrId;

    if (!recompensa) {
      setRedeemRewardMessage({ type: 'error', text: 'Recompensa não encontrada.' });
      return;
    }

    const currentPoints = customerProfile.pontos_fidelidade ?? customerProfile.pontos ?? 0;
    if (currentPoints < recompensa.pontos_necessarios) {
      setRedeemRewardMessage({
        type: 'error',
        text: `Você precisa de ${recompensa.pontos_necessarios} pontos. Seu saldo atual é de ${currentPoints} pontos.`,
      });
      return;
    }

    setIsRedeemingReward(true);
    setRedeemRewardMessage(null);
    try {
      const result = await redeemRewardWithPoints({
        restauranteId: restaurante.id,
        clienteId: customerProfile.id,
        recompensa,
      });

      if (!result.success) {
        setRedeemRewardMessage({ type: 'error', text: result.error || 'Não foi possível resgatar a recompensa.' });
        return;
      }

      const updatedProfile: PublicCustomerProfile = {
        ...customerProfile,
        pontos: result.newBalance ?? (currentPoints - recompensa.pontos_necessarios),
        pontos_fidelidade: result.newBalance ?? (currentPoints - recompensa.pontos_necessarios),
      };
      setCustomerProfile(updatedProfile);
      try {
        localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(updatedProfile));
      } catch {}

      // Aplicar recompensa de fidelidade ao pedido atual
      let disc = Number(recompensa.valor_desconto || 0);
      if (recompensa.tipo === 'desconto_porcentagem') {
        disc = cartSubtotal > 0 ? Math.round((cartSubtotal * (disc / 100)) * 100) / 100 : disc;
      } else if (recompensa.tipo === 'frete_gratis') {
        disc = cartDeliveryFee;
      }

      const rewardData = {
        recompensa,
        discountAmount: disc,
      };
      setAppliedReward(rewardData);
      try {
        localStorage.setItem(`public_applied_reward_${restaurante.id}`, JSON.stringify(rewardData));
      } catch {}

      // Adicionar à lista de recompensas resgatadas disponíveis para este restaurante
      setRedeemedRewards((prev) => {
        const next = [...prev.filter((r) => r.id !== recompensa.id), recompensa];
        try {
          if (restaurante?.id) {
            localStorage.setItem(`public_redeemed_rewards_${restaurante.id}`, JSON.stringify(next));
          }
        } catch {}
        return next;
      });

      loadCustomerPontosHistory();
      setRedeemRewardMessage({
        type: 'success',
        text: `Parabéns! Recompensa "${recompensa.titulo}" resgatada! Ela já está disponível no seu carrinho.`,
      });
    } catch (err: any) {
      setRedeemRewardMessage({ type: 'error', text: err?.message || 'Erro ao resgatar recompensa.' });
    } finally {
      setIsRedeemingReward(false);
    }
  };

  // Alternar o uso de uma recompensa resgatada no pedido atual (sem perdê-la da carteira)
  const handleToggleRedeemedReward = (recompensa: RecompensaFidelidade) => {
    // Exige autenticação para aplicar recompensa resgatada
    if (!isCustomerAuthenticated) {
      const hasPwd = Boolean(customerProfile?.has_password || customerProfile?.hasPassword);
      if (hasPwd) {
        setIsLoginPasswordModalOpen(true);
      } else {
        setIsCreatePasswordModalOpen(true);
      }
      return;
    }

    if (appliedReward?.recompensa.id === recompensa.id) {
      // Desmarca do pedido, mantendo na carteira de recompensas resgatadas
      handleRemoveReward();
    } else {
      // Aplica ao pedido
      let disc = Number(recompensa.valor_desconto || 0);
      if (recompensa.tipo === 'desconto_porcentagem') {
        disc = cartSubtotal > 0 ? Math.round((cartSubtotal * (disc / 100)) * 100) / 100 : disc;
      } else if (recompensa.tipo === 'frete_gratis') {
        disc = cartDeliveryFee;
      }
      const rewardData = {
        recompensa,
        discountAmount: disc,
      };
      setAppliedReward(rewardData);
      try {
        if (restaurante?.id) {
          localStorage.setItem(`public_applied_reward_${restaurante.id}`, JSON.stringify(rewardData));
        }
      } catch {}
    }
  };

  const handleRemoveReward = () => {
    setAppliedReward(null);
    try {
      if (restaurante?.id) {
        localStorage.removeItem(`public_applied_reward_${restaurante.id}`);
      }
    } catch {}
  };

  // Salvar Edição de Dados do Cliente no Restaurante
  const handleSaveCustomerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurante?.id || !customerProfile?.id) return;

    setIsSavingProfile(true);
    setEditProfileError(null);
    setEditProfileSuccess(null);

    try {
      const res = await updateCustomerProfile({
        clienteId: customerProfile.id,
        restauranteId: restaurante.id,
        nome: editProfileName,
        telefone: customerPhone,
        email: editProfileEmail,
        documento: editProfileCpf,
      });

      if (!res.success || !res.profile) {
        setEditProfileError(res.error || 'Erro ao salvar alterações.');
        return;
      }

      setCustomerProfile(res.profile);
      setCustomerName(res.profile.nome);
      if (res.profile.telefone) {
        setCustomerPhone(formatPhoneNumber(res.profile.telefone));
      }
      try {
        localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(res.profile));
        localStorage.setItem('public_customer_name', res.profile.nome);
        if (res.profile.telefone) {
          localStorage.setItem('public_customer_phone', res.profile.telefone);
        }
      } catch {}

      setEditProfileSuccess('Seus dados foram atualizados com sucesso!');
      setTimeout(() => {
        setIsEditProfileModalOpen(false);
        setEditProfileSuccess(null);
      }, 1200);
    } catch (err: any) {
      setEditProfileError(err?.message || 'Erro ao atualizar dados.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Validador de Endereço Completo
  const isAddressValid = (addr: CustomerAddress | null | undefined): boolean => {
    if (!addr) return false;
    return Boolean(
      addr.rua && addr.rua.trim().length > 0 &&
      addr.numero && addr.numero.trim().length > 0 &&
      addr.cidade && addr.cidade.trim().length > 0
    );
  };

  const normalizeBrazilianStateToUf = (rawState?: string, fallback?: string): string => {
    const clean = (rawState || '').trim();
    if (!clean) return (fallback || '').trim().toUpperCase().substring(0, 2);
    if (/^[a-zA-Z]{2}$/.test(clean)) return clean.toUpperCase();
    const normalized = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const stateMap: Record<string, string> = {
      acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA',
      ceara: 'CE', 'distrito federal': 'DF', 'espirito santo': 'ES', goias: 'GO',
      maranhao: 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
      'minas gerais': 'MG', para: 'PA', paraiba: 'PB', parana: 'PR',
      pernambuco: 'PE', piaui: 'PI', 'rio de janeiro': 'RJ',
      'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO',
      roraima: 'RR', 'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE',
      tocantins: 'TO',
    };
    return stateMap[normalized] || (fallback || clean).trim().toUpperCase().substring(0, 2);
  };

  // Abrir Modal de Endereço
  const handleOpenAddressModal = () => {
    if (customerAddress) {
      setTempAddress({
        ...customerAddress,
        cep: customerAddress.cep || '',
        rua: customerAddress.rua || '',
        numero: customerAddress.numero || '',
        bairro: customerAddress.bairro || '',
        cidade: customerAddress.cidade || restaurante?.cidade || '',
        estado: customerAddress.estado || restaurante?.estado || 'MG',
        complemento: sanitizeComplemento(customerAddress.complemento) || '',
        referencia: customerAddress.referencia || '',
      });
      setAddressEntryStep('form');
    } else {
      setAddressEntryStep('cep');
      setTempAddress({
        cep: '',
        rua: '',
        numero: '',
        bairro: '',
        cidade: restaurante?.cidade || '',
        estado: restaurante?.estado || 'MG',
        complemento: '',
        referencia: '',
      });
    }
    skipAutoStreetSearchRef.current = Boolean(customerAddress);
    setSelectedStreetCoords(customerAddress?.latitude && customerAddress?.longitude ? {lat:customerAddress.latitude,lng:customerAddress.longitude} : null);
    setStreetSuggestions([]);
    setStreetSearchError(null);
    setAddressFormError(null);
    setIsAddressModalOpen(true);
  };

  // Autocomplete de ruas via proxy do próprio MenuJunior, com timeout e cancelamento.
  useEffect(() => {
    const query = tempAddress.rua.trim();
    setStreetSearchError(null);
    if (!isAddressModalOpen || addressEntryStep !== 'form') {
      setStreetSuggestions([]);
      setIsSearchingStreet(false);
      return;
    }
    if (skipAutoStreetSearchRef.current) {
      setStreetSuggestions([]);
      setIsSearchingStreet(false);
      return;
    }
    if (query.length < 3 || selectedStreetCoords) {
      setStreetSuggestions([]);
      setIsSearchingStreet(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearchingStreet(true);
      try {
        const context = [tempAddress.cidade, tempAddress.estado, 'Brasil'].filter(Boolean).join(', ');
        const response = await fetch(`/api/address-search?q=${encodeURIComponent(query + ', ' + context)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Busca falhou');
        const data = await response.json();
        const rawFeatures = Array.isArray(data.features) ? data.features : [];
        const cityFilter = tempAddress.cidade.trim() || restaurante?.cidade || '';
        const stateFilter = tempAddress.estado.trim() || restaurante?.estado || '';
        const matchingFeatures = rawFeatures.filter((f: any) =>
          isFeatureMatchingCityAndState(f, cityFilter, stateFilter)
        );
        const features = matchingFeatures;
        setStreetSuggestions(features);
        if (features.length === 0) setStreetSearchError('Nenhuma sugestão encontrada. Tente completar o nome da rua.');
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setStreetSuggestions([]);
        setStreetSearchError('Não foi possível buscar a rua agora. Tente novamente.');
      } finally {
        setIsSearchingStreet(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tempAddress.rua, tempAddress.cidade, tempAddress.estado, selectedStreetCoords, isAddressModalOpen, addressEntryStep]);

  const selectStreetSuggestion = (feature: any) => {
    const p = feature?.properties || {};
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;
    skipAutoStreetSearchRef.current = true;
    setTempAddress(prev => ({
      ...prev,
      rua: p.street || p.name || prev.rua,
      bairro: p.district || p.suburb || p.neighbourhood || p.locality || prev.bairro,
      cidade: p.city || p.town || p.village || p.county || prev.cidade,
      estado: normalizeBrazilianStateToUf(p.state, prev.estado),
      cep: prev.cep || p.postcode || '',
    }));
    setSelectedStreetCoords({lat:Number(coords[1]),lng:Number(coords[0])});
    setStreetSuggestions([]);
    setStreetSearchError(null);
    setAddressFormError(null);
  };

  // Busca Automática de CEP com máscara e ViaCEP
  const handleCepChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 8) val = val.substring(0, 8);
    const formattedCep = val.length > 5 ? `${val.substring(0, 5)}-${val.substring(5)}` : val;

    setTempAddress((prev) => ({ ...prev, cep: formattedCep }));

    if (val.length === 8) {
      setIsSearchingCep(true);
      setAddressFormError(null);
      setStreetSearchError(null);
      try {
        const addressData = await fetchAddressFromCep(val);
        if (addressData && !addressData.erro) {
          if (addressData.logradouro) {
            skipAutoStreetSearchRef.current = true;
          }
          setSelectedStreetCoords(null);
          setStreetSuggestions([]);
          setTempAddress((prev) => ({
            ...prev,
            cep: formattedCep,
            rua: addressData.logradouro || prev.rua,
            bairro: addressData.bairro || prev.bairro,
            cidade: addressData.localidade || prev.cidade || restaurante?.cidade || '',
            estado: addressData.uf || prev.estado || restaurante?.estado || 'MG',
            // Preserva o complemento digitado pelo usuário (Apto, Bloco, etc.) sem injetar a faixa postal do ViaCEP
            complemento: sanitizeComplemento(prev.complemento),
          }));
          setAddressEntryStep('form');
        } else {
          setAddressFormError('CEP não encontrado. Por favor, preencha o endereço manualmente.');
        }
      } catch (err) {
        console.warn('Erro ao consultar CEP:', err);
      } finally {
        setIsSearchingCep(false);
      }
    }
  };

  // Salva endereço somente depois do cliente confirmar o ponto no mapa.
  const persistConfirmedAddress = (cleanedAddress: CustomerAddress) => {
    setAddressFormError(null);
    setCustomerAddress(cleanedAddress);
    if (restaurante?.id) {
      try {
        localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(cleanedAddress));
      } catch (err) {
        console.error('Erro ao gravar no localStorage:', err);
      }
    }

    // Se temos o perfil do cliente, atualizar também em memória e no banco
    if (customerProfile) {
      const updatedProfile: PublicCustomerProfile = {
        ...customerProfile,
        endereco_entrega: cleanedAddress,
        enderecoEntrega: cleanedAddress,
      };
      setCustomerProfile(updatedProfile);
      if (restaurante?.id) {
        try {
          localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(updatedProfile));
        } catch {}
        if (customerProfile.id && !customerProfile.id.startsWith('local-')) {
          updateCustomerAddress({
            clienteId: customerProfile.id,
            restauranteId: restaurante.id,
            endereco: cleanedAddress,
          }).catch((err) => console.warn('Aviso ao salvar endereço no perfil:', err));
        }
      }
    }

    // Sincronizar campos locais do checkout
    setAddressStreet(cleanedAddress.rua);
    setAddressNumber(cleanedAddress.numero);
    setAddressBairro(cleanedAddress.bairro);
    setAddressCity(cleanedAddress.cidade);
    setAddressComplement(cleanedAddress.complemento || '');
    setAddressCep(cleanedAddress.cep || '');

    setIsAddressModalOpen(false);
    setIsMapConfirmOpen(false);
    setMapSelectedPoint(null);
  };

  const isValidMapCoords = (pt?: { lat?: unknown; lng?: unknown } | null): pt is { lat: number; lng: number } => {
    if (!pt) return false;
    const lat = Number(pt.lat);
    const lng = Number(pt.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  };

  const normalizeLocText = (value?: string | null) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');

  const isFeatureMatchingCityAndState = (
    feature: any,
    expectedCity?: string,
    expectedState?: string
  ): boolean => {
    const c = feature?.geometry?.coordinates;
    if (!Array.isArray(c) || c.length < 2) return false;
    const lat = Number(c[1]);
    const lng = Number(c[0]);
    if (!isValidMapCoords({ lat, lng })) return false;

    const p = feature?.properties || {};
    const expStateUf = normalizeBrazilianStateToUf(expectedState, '');
    const featStateUf = p.state ? normalizeBrazilianStateToUf(p.state, '') : '';
    if (expStateUf && featStateUf && featStateUf !== expStateUf) {
      return false;
    }

    const expCity = normalizeLocText(expectedCity);
    if (expCity) {
      const candidateCities = [
        p.city,
        p.town,
        p.village,
        p.municipality,
        p.county,
        p.district,
        p.name,
      ]
        .map((v) => normalizeLocText(v))
        .filter(Boolean);

      if (candidateCities.length === 0) return false;
      const cityMatched = candidateCities.some(
        (cand) => cand === expCity || cand.includes(expCity) || expCity.includes(cand)
      );
      if (!cityMatched) return false;
    }

    if (isValidMapCoords({ lat: restaurante?.latitude, lng: restaurante?.longitude })) {
      const distMeters = calculateDistanceMeters(
        Number(restaurante!.latitude),
        Number(restaurante!.longitude),
        lat,
        lng
      );
      if (distMeters > 100000) return false;
    }

    return true;
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressFormError(null);
    if (!tempAddress.rua.trim() || !tempAddress.numero.trim() || !tempAddress.cidade.trim() || !tempAddress.estado.trim()) {
      setAddressFormError('Informe rua, número, cidade e UF para continuar.');
      return;
    }

    setMapLoading(true);
    try {
      let coordsToUse: { lat: number; lng: number } | null = isValidMapCoords(selectedStreetCoords)
        ? { lat: Number(selectedStreetCoords.lat), lng: Number(selectedStreetCoords.lng) }
        : null;
      let zoomToUse = 17;
      let usedRestaurantFallback = false;

      if (!coordsToUse) {
        const geo = await geocodeAddressDetailed({
          cep: tempAddress.cep.trim(),
          rua: tempAddress.rua.trim(),
          numero: tempAddress.numero.trim(),
          bairro: tempAddress.bairro.trim(),
          cidade: tempAddress.cidade.trim(),
          estado: tempAddress.estado.trim(),
        });
        if (geo && geo.precision !== 'failed' && isValidMapCoords(geo)) {
          coordsToUse = { lat: Number(geo.lat), lng: Number(geo.lng) };
          zoomToUse = geo.precision === 'city' ? 14 : geo.precision === 'neighborhood' ? 15 : 17;
        }
      }

      if (!coordsToUse) {
        const expectedCity = tempAddress.cidade.trim() || restaurante?.cidade || '';
        const expectedState = tempAddress.estado.trim() || restaurante?.estado || '';
        const candidateQueries = [
          {
            query: [tempAddress.rua.trim(), expectedCity, expectedState, 'Brasil']
              .filter(Boolean)
              .join(', '),
            zoom: 17,
            city: expectedCity,
            state: expectedState,
          },
          tempAddress.bairro.trim()
            ? {
                query: [tempAddress.bairro.trim(), expectedCity, expectedState, 'Brasil']
                  .filter(Boolean)
                  .join(', '),
                zoom: 15,
                city: expectedCity,
                state: expectedState,
              }
            : null,
        ].filter(
          (item): item is { query: string; zoom: number; city: string; state: string } =>
            Boolean(item && item.query.length >= 3)
        );

        for (const candidate of candidateQueries) {
          try {
            const resp = await fetch(`/api/address-search?q=${encodeURIComponent(candidate.query)}`);
            if (!resp.ok) continue;
            const data = await resp.json().catch(() => null);
            const features = Array.isArray(data?.features) ? data.features : [];
            const match = features.find((f: any) =>
              isFeatureMatchingCityAndState(f, candidate.city, candidate.state)
            );
            if (match) {
              const c = match.geometry.coordinates;
              coordsToUse = { lat: Number(c[1]), lng: Number(c[0]) };
              zoomToUse = candidate.zoom;
              break;
            }
          } catch {
            // Tenta próximo fallback
          }
        }
      }

      // Fallback final: se não conseguiu localizar o endereço do cliente, centraliza na localização/cidade do restaurante
      if (!coordsToUse && isValidMapCoords({ lat: restaurante?.latitude, lng: restaurante?.longitude })) {
        coordsToUse = { lat: Number(restaurante!.latitude), lng: Number(restaurante!.longitude) };
        zoomToUse = 14;
        usedRestaurantFallback = true;
      }

      if (!coordsToUse) {
        const restCity = (restaurante?.cidade || tempAddress.cidade || '').trim();
        const restState = (restaurante?.estado || tempAddress.estado || '').trim();
        if (restCity) {
          try {
            const cityQuery = [restCity, restState, 'Brasil'].filter(Boolean).join(', ');
            const resp = await fetch(`/api/address-search?q=${encodeURIComponent(cityQuery)}`);
            if (resp.ok) {
              const data = await resp.json().catch(() => null);
              const features = Array.isArray(data?.features) ? data.features : [];
              const match = features.find((f: any) =>
                isFeatureMatchingCityAndState(f, restCity, restState)
              );
              if (match) {
                const c = match.geometry.coordinates;
                coordsToUse = { lat: Number(c[1]), lng: Number(c[0]) };
                zoomToUse = 14;
                usedRestaurantFallback = true;
              }
            }
          } catch {
            // Ignora erro no fallback de cidade do restaurante
          }
        }
      }

      if (!coordsToUse) {
        setAddressFormError('Não foi possível localizar esse endereço. Selecione uma rua nas sugestões.');
        return;
      }

      setSelectedStreetCoords(usedRestaurantFallback ? null : coordsToUse);
      setMapStartPoint(coordsToUse);
      setMapStartZoom(zoomToUse);
      setMapSelectedPoint(coordsToUse);
      setIsAddressModalOpen(false);
      setIsMapConfirmOpen(true);
    } catch (err) {
      setAddressFormError('Não foi possível localizar o endereço. Tente novamente.');
    } finally {
      setMapLoading(false);
    }
  };

  // Inicializa o mapa Leaflet e permite ajustar o pin.
  useEffect(() => {
    if (!isMapConfirmOpen || !mapContainerRef.current || !isValidMapCoords(mapStartPoint)) return;
    let cancelled = false;
    let cssLinkEl: HTMLLinkElement | null = null;
    const initMap = async () => {
      const w = window as any;
      const existingCss = (document.querySelector('link[data-customer-leaflet]') || document.querySelector('link[data-leaflet-css]')) as HTMLLinkElement | null;
      if (!existingCss) {
        await new Promise<void>((resolve) => {
          const css = document.createElement('link');
          css.rel = 'stylesheet';
          css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          css.dataset.customerLeaflet = 'true';
          css.onload = () => resolve();
          css.onerror = () => resolve();
          cssLinkEl = css;
          document.head.appendChild(css);
          setTimeout(resolve, 1500);
        });
      } else {
        cssLinkEl = existingCss;
      }

      if (!w.L) {
        await new Promise<void>((resolve, reject) => {
          const existing = (document.querySelector('script[data-customer-leaflet]') || document.querySelector('script[data-leaflet-js]')) as HTMLScriptElement | null;
          if (existing) {
            if (w.L) {
              resolve();
              return;
            }
            if (existing.dataset.loadFailed === 'true') {
              existing.remove();
            } else {
              existing.addEventListener('load', () => resolve(), { once: true });
              existing.addEventListener('error', () => reject(new Error('Falha ao carregar Leaflet')), { once: true });
              return;
            }
          }
          const script = document.createElement('script');
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.dataset.customerLeaflet = 'true';
          script.onload = () => resolve();
          script.onerror = () => {
            script.dataset.loadFailed = 'true';
            reject(new Error('Falha ao carregar Leaflet'));
          };
          document.head.appendChild(script);
        });
      }
      if (cancelled || !mapContainerRef.current || !w.L) return;
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
      const map = w.L.map(mapContainerRef.current).setView([mapStartPoint.lat, mapStartPoint.lng], mapStartZoom);
      w.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      const marker = w.L.marker([mapStartPoint.lat, mapStartPoint.lng], {draggable:true}).addTo(map);
      marker.on('dragend', () => {
        const p = marker.getLatLng();
        setMapSelectedPoint({lat:p.lat, lng:p.lng});
      });
      map.on('click', (e:any) => {
        marker.setLatLng(e.latlng);
        setMapSelectedPoint({lat:e.latlng.lat, lng:e.latlng.lng});
      });
      leafletMapRef.current = map;
      leafletMarkerRef.current = marker;
      if (cssLinkEl) {
        cssLinkEl.addEventListener('load', () => {
          if (!cancelled && leafletMapRef.current) leafletMapRef.current.invalidateSize();
        }, { once: true });
      }
      setTimeout(() => { if (!cancelled && leafletMapRef.current) leafletMapRef.current.invalidateSize(); }, 150);
      setTimeout(() => { if (!cancelled && leafletMapRef.current) leafletMapRef.current.invalidateSize(); }, 450);
    };
    initMap().catch(() => setAddressFormError('Não foi possível carregar o mapa. Verifique sua conexão e tente novamente.'));
    return () => { cancelled = true; };
  }, [isMapConfirmOpen, mapStartPoint, mapStartZoom]);

  useEffect(() => {
    if (!isMapConfirmOpen && leafletMapRef.current) {
      leafletMapRef.current.remove();
      leafletMapRef.current = null;
      leafletMarkerRef.current = null;
    }
  }, [isMapConfirmOpen]);

  const confirmMapAddress = () => {
    if (!mapSelectedPoint) return;
    const cleanedAddress: CustomerAddress = {
      cep: tempAddress.cep.trim(), rua: tempAddress.rua.trim(), numero: tempAddress.numero.trim(),
      bairro: tempAddress.bairro.trim(), cidade: tempAddress.cidade.trim(),
      estado: tempAddress.estado.trim().toUpperCase().substring(0,2),
      complemento: sanitizeComplemento(tempAddress.complemento),
      referencia: tempAddress.referencia?.trim() || '',
      latitude: mapSelectedPoint.lat, longitude: mapSelectedPoint.lng,
    };
    persistConfirmedAddress(cleanedAddress);
  };

  // --------------------------------------------------------------------------
  // FLUXO DE CHECKOUT EM ETAPAS (Mobile-First)
  // --------------------------------------------------------------------------

  // Iniciar fluxo a partir do botão "Continuar" do carrinho
  const handleStartCheckout = () => {
    if (cart.length === 0) return;
    if (!isStoreOpen || restaurante?.aceita_pedidos === false || restaurante?.status === 'inativo') {
      alert(restaurante?.mensagem_fechado || 'O restaurante está fechado no momento para pedidos.');
      return;
    }
    if (pedidoMinimo > 0 && !isMinOrderSatisfied) {
      alert(`O pedido mínimo é de R$ ${pedidoMinimo.toFixed(2)}.`);
      return;
    }

    setIsCartOpen(false);
    setCheckoutError(null);
    setPhoneStepError(null);
    setNameStepError(null);

    // Verificar se já temos telefone e nome válidos gravados
    const phoneVal = validateBrazilianPhone(customerPhone);
    const nameVal = validateFullName(customerName);

    if (!phoneVal.isValid) {
      setPhoneStepInput(formatPhoneNumber(customerPhone));
      setCheckoutStep('phone');
      setIsCheckoutModalOpen(true);
    } else if (!nameVal.isValid) {
      setNameStepInput(customerName);
      setCheckoutStep('name');
      setIsCheckoutModalOpen(true);
    } else {
      // Já possui telefone e nome válidos -> vai direto para o resumo final
      setCheckoutStep('summary');
      setIsCheckoutModalOpen(true);
      // Se for entrega delivery e ainda não possui endereço, abrir modal de endereço
      if (deliveryType === 'delivery' && (!customerAddress || !isAddressValid(customerAddress))) {
        handleOpenAddressModal();
      }
    }
  };

  // Etapa 1: Validar e confirmar Telefone
  const handlePhoneStepSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneStepError(null);

    const validation = validateBrazilianPhone(phoneStepInput);
    if (!validation.isValid) {
      setPhoneStepError(validation.errorMessage || 'Informe um telefone celular ou fixo com DDD válido.');
      return;
    }

    const formatted = formatPhoneNumber(validation.cleanPhone);
    setCustomerPhone(formatted);
    try {
      localStorage.setItem('public_customer_phone', formatted);
    } catch (err) {
      console.warn('Erro ao salvar telefone no storage:', err);
    }

    // Se o cliente já tiver um nome completo válido salvo ou localizado no banco, consulta em modo LEITURA
    if (restaurante) {
      setIsValidatingCustomer(true);
      try {
        const existing = await findCustomerByPhoneOnly({
          restauranteId: restaurante.id,
          telefone: validation.cleanPhone,
        });

        if (existing && existing.nome && existing.nome.trim() !== '') {
          setCustomerName(existing.nome);
          setIsCustomerNameLocked(true);
          setCustomerProfile(existing);
          const profileAddr = parseCustomerAddress(existing.endereco_entrega || existing.enderecoEntrega);
          if (profileAddr && isAddressValid(profileAddr)) {
            setCustomerAddress(profileAddr);
            try {
              localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(profileAddr));
            } catch {}
          } else if (deliveryType === 'delivery') {
            handleOpenAddressModal();
          }
          setCheckoutStep('summary');
        } else {
          // Cliente novo: desbloqueia campo de nome e avança para a etapa de digitação do nome
          setIsCustomerNameLocked(false);
          setNameStepInput(customerName || '');
          setCheckoutStep('name');
        }
      } catch (err) {
        console.warn('Aviso ao consultar cadastro do cliente:', err);
        setCheckoutStep('name');
      } finally {
        setIsValidatingCustomer(false);
      }
    } else {
      setNameStepInput(customerName || '');
      setCheckoutStep('name');
    }
  };

  // Etapa 2: Validar e confirmar Nome Completo
  const handleNameStepSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameStepError(null);

    const validation = validateFullName(nameStepInput);
    if (!validation.isValid) {
      setNameStepError(validation.errorMessage || 'Por favor, informe seu nome e sobrenome.');
      return;
    }

    const cleanName = validation.cleanName;
    setCustomerName(cleanName);
    try {
      localStorage.setItem('public_customer_name', cleanName);
    } catch (err) {
      console.warn('Erro ao salvar nome no storage:', err);
    }

    // Avança para o resumo (o cliente só será gravado no banco ao clicar em "Fazer Pedido")
    setCheckoutStep('summary');

    // Se for entrega delivery e ainda não possui endereço cadastrado, abrir preenchimento do endereço
    if (deliveryType === 'delivery' && (!customerAddress || !isAddressValid(customerAddress))) {
      handleOpenAddressModal();
    }
  };

  // Etapa 3: Finalizar e Enviar Pedido
  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (!restaurante) return;

    if (!isStoreOpen || restaurante.aceita_pedidos === false || restaurante.status !== 'ativo') {
      setCheckoutError(
        restaurante.mensagem_fechado ||
          'Desculpe, o restaurante está fechado no momento e não está aceitando pedidos.'
      );
      return;
    }

    if (cart.length === 0) {
      setCheckoutError('Seu carrinho está vazio.');
      return;
    }

    if (!isMinOrderSatisfied) {
      setCheckoutError(`O pedido mínimo é de R$ ${pedidoMinimo.toFixed(2)}.`);
      return;
    }

    const nameVal = validateFullName(customerName);
    if (!nameVal.isValid) {
      setCheckoutError('Informe seu nome completo antes de finalizar.');
      setCartStep('delivery');
      return;
    }

    const phoneVal = validateBrazilianPhone(customerPhone);
    if (!phoneVal.isValid) {
      setCheckoutError('Informe um WhatsApp válido com DDD antes de finalizar.');
      setCartStep('delivery');
      return;
    }

    // Validação estrita do endereço na entrega delivery e Confirmação Obrigatória
    if (deliveryType === 'delivery') {
      if (!customerAddress || !isAddressValid(customerAddress)) {
        setCheckoutError('Por favor, cadastre seu endereço de entrega antes de finalizar.');
        handleOpenAddressModal();
        return;
      }
      if (distanceBlockReason) {
        setCheckoutError(distanceBlockReason + ' Caso prefira, você pode selecionar a opção "Retirada no Balcão".');
        return;
      }
      // Abre o modal de confirmação do endereço antes de criar o pedido
      setIsConfirmAddressModalOpen(true);
      return;
    }

    // Se for atendimento em mesa, valida o número da mesa
    if (deliveryType === 'mesa') {
      if (!tableNumber.trim()) {
        setCheckoutError('Por favor, informe o número da mesa para consumo no local.');
        return;
      }
    }

    // Se for retirada ou mesa, executa o pedido diretamente
    await executeFinalOrder();
  };

  // Execução final do pedido após confirmação explícita do endereço ou retirada
  const executeFinalOrder = async (emailOverride?: string) => {
    if (!restaurante) return;
    setCheckoutError(null);

    const nameVal = validateFullName(customerName);
    const phoneVal = validateBrazilianPhone(customerPhone);
    if (!nameVal.isValid || !phoneVal.isValid) {
      setCheckoutError('Por favor, valide seu nome e telefone antes de finalizar.');
      return;
    }

    if (deliveryType === 'delivery') {
      if (!customerAddress || !isAddressValid(customerAddress)) {
        setCheckoutError('Endereço de entrega inválido ou incompleto.');
        setIsConfirmAddressModalOpen(false);
        handleOpenAddressModal();
        return;
      }
      if (distanceBlockReason) {
        setCheckoutError(distanceBlockReason + ' Caso prefira, você pode selecionar a opção "Retirada no Balcão".');
        setIsConfirmAddressModalOpen(false);
        return;
      }
    }

    if (deliveryType === 'mesa' && !tableNumber.trim()) {
      setCheckoutError('Por favor, informe o número da mesa.');
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const fullDeliveryAddress =
        deliveryType === 'delivery' && customerAddress
          ? `${customerAddress.rua}, ${customerAddress.numero}${
              customerAddress.complemento ? ` - ${customerAddress.complemento}` : ''
            }, ${customerAddress.bairro}, ${customerAddress.cidade} - ${customerAddress.estado}${
              customerAddress.cep ? ` (CEP: ${customerAddress.cep})` : ''
            }${customerAddress.referencia ? ` | Ref: ${customerAddress.referencia}` : ''}`
          : deliveryType === 'mesa'
          ? `Consumo na Mesa: ${tableNumber.trim()}`
          : 'Retirada no Balcão';

      const itemsPayload: PublicOrderItemPayload[] = cart.map((item) => ({
        produtoId: item.produto.id,
        nomeProduto: item.produto.nome,
        quantidade: item.quantity,
        precoUnitario: item.unitPrice,
        observacao: item.observacao || undefined,
        adicionais: item.selectedAdicionais.map((a) => ({
          adicionalId: a.adicional.id,
          nomeAdicional: a.adicional.nome,
          preco: a.adicional.preco || 0,
        })),
      }));

      if (paymentMethod === 'mercado_pago_online') {
        if (!isMercadoPagoConnected) {
          throw new Error('Este restaurante ainda não conectou o Mercado Pago para pagamentos online.');
        }
        if (appliedReward) {
          throw new Error('Para usar o pagamento online, remova a recompensa de fidelidade do pedido.');
        }

        const checkout = await createMercadoPagoPix({
          restaurante_id: restaurante.id,
          cliente_id: customerProfile?.id,
          cliente_nome: nameVal.cleanName,
          cliente_telefone: phoneVal.cleanPhone,
          tipo_entrega: deliveryType,
          mesa_numero: deliveryType === 'mesa' ? tableNumber.trim() : undefined,
          distancia_km: distanceKm ?? undefined,
          endereco_entrega: fullDeliveryAddress,
          endereco_detalhes:
            deliveryType === 'delivery' && customerAddress
              ? {
                  logradouro: customerAddress.rua,
                  numero: customerAddress.numero,
                  complemento: customerAddress.complemento || undefined,
                  bairro: customerAddress.bairro,
                  cidade: customerAddress.cidade,
                  estado: customerAddress.estado,
                  cep: customerAddress.cep || undefined,
                  referencia: customerAddress.referencia || undefined,
                }
              : undefined,
          observacao: orderNotes.trim() || undefined,
          cupom_codigo: appliedCoupon?.cupom?.codigo || undefined,
          recompensa_id: appliedReward?.recompensa?.id,
          itens: cart.map((item) => ({
            produto_id: item.produto.id,
            nome_produto: item.produto.nome,
            quantidade: item.quantity,
            observacao: item.observacao || undefined,
            adicionais: item.selectedAdicionais.map((a) => ({
              adicional_id: a.adicional.id,
            })),
          })),
        });

        // Mantém o cliente no cardápio e apresenta o QR Code Pix gerado pelo Mercado Pago.
        pixModalOpenedForSessionRef.current = checkout.session_id;
        setPixCheckout({
          session_id: checkout.session_id,
          qr_code: checkout.qr_code,
          qr_code_base64: checkout.qr_code_base64,
          amount: checkout.amount,
          expires_at: checkout.expires_at,
        });
        setIsPixModalOpen(true);
        setMpReturnNotice(null);
        const paymentUrl = new URL(window.location.href);
        paymentUrl.searchParams.set('mp_session_id', checkout.session_id);
        window.history.replaceState({}, '', `${paymentUrl.pathname}${paymentUrl.search}${paymentUrl.hash}`);
        setActivePixSessionId(checkout.session_id);
        setIsCheckoutModalOpen(false);
        return;
      }

      const created = await createPublicOrder({
        empresaId: restaurante.empresa_id,
        restauranteId: restaurante.id,
        clienteId: customerProfile?.id,
        customerName: nameVal.cleanName,
        customerPhone: phoneVal.cleanPhone,
        deliveryType,
        tableNumber: deliveryType === 'mesa' ? tableNumber.trim() : undefined,
        distanciaKm: distanceKm ?? undefined,
        deliveryAddress: fullDeliveryAddress,
        customerAddressDetails:
          deliveryType === 'delivery' && customerAddress
            ? {
                logradouro: customerAddress.rua,
                numero: customerAddress.numero,
                complemento: customerAddress.complemento || undefined,
                bairro: customerAddress.bairro,
                cidade: customerAddress.cidade,
                estado: customerAddress.estado,
                cep: customerAddress.cep || undefined,
                referencia: customerAddress.referencia || undefined,
              }
            : undefined,
        paymentMethod,
        changeFor: paymentMethod === 'dinheiro' && changeFor.trim() ? changeFor.trim() : undefined,
        generalNotes: `${orderNotes.trim()}${
          paymentMethod === 'dinheiro' && changeFor.trim()
            ? ` | Troco para R$ ${changeFor.trim()}`
            : ''
        }`.trim(),
        items: itemsPayload,
        appliedCoupon: appliedCoupon ? appliedCoupon.cupom : undefined,
        appliedReward: appliedReward
          ? {
              id: appliedReward.recompensa.id,
              titulo: appliedReward.recompensa.titulo,
              tipo: appliedReward.recompensa.tipo,
              valorDesconto: rewardDiscount,
            }
          : undefined,
        discountAmount: totalDiscount,
      });

      // Sucesso
      setCompletedOrder({
        id: created.id,
        orderNumber: created.orderNumber,
        total: created.totalValue,
        subtotal: created.subtotal,
        discount: totalDiscount,
        deliveryFee: created.deliveryFee,
        paymentMethod: created.paymentMethod,
        customerName: created.customerName,
        customerPhone: created.customerPhone || customerPhone,
        deliveryAddress: fullDeliveryAddress,
        deliveryType,
        items: cart.map((i) => ({
          name: i.produto.nome,
          quantity: i.quantity,
          price: i.unitPrice * i.quantity,
          notes: i.observacao,
          adicionais: i.selectedAdicionais.map(
            (a) =>
              `${a.adicional.nome}${
                a.adicional.preco > 0 ? ` (+R$ ${a.adicional.preco.toFixed(2)})` : ''
              }`
          ),
        })),
      });

      // Disparar evento Purchase APENAS após criação confirmada do pedido no banco, com deduplicação estrita
      if (
        created?.id &&
        !trackedPurchaseOrderIdsRef.current.has(created.id) &&
        !hasPurchaseBeenTracked(created.id)
      ) {
        trackedPurchaseOrderIdsRef.current.add(created.id);
        markPurchaseAsTracked(created.id);

        if (
          restaurante.status === 'ativo' &&
          pixelConfig?.ativo &&
          pixelConfig.pixel_id &&
          pixelConsent === 'accepted'
        ) {
          const purchaseEventId = generateMetaEventId('purchase', created.id);
          const purchaseTotal = Number(created.totalValue || 0);
          const purchaseContents = cart.map((i) => ({
            id: i.produto.id,
            quantity: i.quantity,
            item_price: i.unitPrice,
            title: i.produto.nome,
          }));
          const purchaseContentIds = purchaseContents.map((c) => c.id);
          const purchaseNumItems = cart.reduce((acc, i) => acc + i.quantity, 0);

          void dispatchMetaPixelAndCapiEvent({
            restauranteId: restaurante.id,
            pixelId: pixelConfig.pixel_id,
            eventName: 'Purchase',
            eventId: purchaseEventId,
            pedidoId: created.id,
            pixelParams: {
              currency: 'BRL',
              value: purchaseTotal,
              content_ids: purchaseContentIds,
              content_type: 'product',
              num_items: purchaseNumItems,
              contents: purchaseContents.map(({ id, quantity, item_price }) => ({
                id,
                quantity,
                item_price,
              })),
              order_id: created.orderNumber,
            },
            customData: {
              currency: 'BRL',
              value: purchaseTotal,
              order_id: created.orderNumber,
              content_ids: purchaseContentIds,
              content_type: 'product',
              num_items: purchaseNumItems,
              contents: purchaseContents,
            },
            userData: {
              name: nameVal.cleanName,
              phone: phoneVal.cleanPhone,
              email: customerProfile?.email || undefined,
              city: deliveryType === 'delivery' ? customerAddress?.cidade : undefined,
              state: deliveryType === 'delivery' ? customerAddress?.estado : undefined,
              zip: deliveryType === 'delivery' ? customerAddress?.cep : undefined,
            },
          });
        }
      }
      checkoutSessionEventIdRef.current = null;

      // Limpar recompensa usada da carteira de recompensas resgatadas
      if (appliedReward?.recompensa?.id && restaurante?.id) {
        setRedeemedRewards((prev) => {
          const next = prev.filter((r) => r.id !== appliedReward.recompensa.id);
          try {
            localStorage.setItem(`public_redeemed_rewards_${restaurante.id}`, JSON.stringify(next));
          } catch {}
          return next;
        });
      }

      // Remove o carrinho do estado e do localStorage após a criação confirmada do pedido.
      clearCartAfterSuccessfulOrder();

      // Atualizar pedidos do cliente em background (somente se autenticado com senha) e recarregar saldo de pontos
      if (isCustomerAuthenticated) {
        loadCustomerOrdersList(phoneVal.cleanPhone);
      }
      syncCustomerData(phoneVal.cleanPhone, nameVal.cleanName, true);
      loadCustomerPontosHistory();
    } catch (err: any) {
      console.error('Erro ao enviar pedido:', err);
      setCheckoutError(err?.message || 'Falha ao processar o pedido. Tente novamente.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleSubmitCheckoutEmail = (e: React.FormEvent) => {
    e.preventDefault();
    setEmailModalError(null);

    const normalizedEmail = emailInput.trim().toLowerCase();
    if (
      normalizedEmail.length > 150 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      setEmailModalError('Informe um e-mail válido para continuar.');
      return;
    }

    setCustomerEmail(normalizedEmail);
    setIsEmailModalOpen(false);
    void executeFinalOrder(normalizedEmail);
  };

  // Criar Senha para Proteção da Conta / Perfil / Pontos / Cupons (Isolada por Restaurante)
  const handleCreateCustomerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!restaurante?.id) {
      setPasswordError('Restaurante não identificado.');
      return;
    }

    const phoneVal = validateBrazilianPhone(customerPhone);
    if (!phoneVal.isValid) {
      setPasswordError('Informe um telefone válido no perfil antes de cadastrar uma senha.');
      return;
    }

    if (passwordInput.length < 6) {
      setPasswordError('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (passwordInput !== passwordConfirmInput) {
      setPasswordError('As senhas digitadas não coincidem.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const result = await createCustomerAuthPassword({
        clienteId: customerProfile?.id || '',
        restauranteId: restaurante.id,
        telefone: phoneVal.cleanPhone,
        nome: customerName || 'Cliente',
        password: passwordInput,
      });

      if (!result.success) {
        setPasswordError(result.error || 'Erro ao cadastrar senha.');
        return;
      }

      authenticatedPhoneRef.current = phoneVal.cleanPhone;
      setPasswordSuccess('Senha criada com sucesso! Sua conta neste restaurante está protegida.');
      setIsCustomerAuthenticated(true);
      if (result.customer) {
        setCustomerProfile(result.customer);
        if (result.customer.nome) setCustomerName(result.customer.nome);
        if (result.customer.telefone) setCustomerPhone(formatPhoneNumber(result.customer.telefone));
        try {
          localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(result.customer));
        } catch {}
      } else if (customerProfile) {
        const updated = { ...customerProfile, hasPassword: true, has_password: true };
        setCustomerProfile(updated);
        try {
          localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(updated));
        } catch {}
      }
      try {
        localStorage.setItem(`public_customer_authenticated_${restaurante.id}`, 'true');
      } catch (e) {
        console.warn('Erro ao salvar auth:', e);
      }
      loadCustomerOrdersList(phoneVal.cleanPhone, result.customer?.id, true);
      loadCustomerPontosHistory();
      setTimeout(() => {
        setIsCreatePasswordModalOpen(false);
        setPasswordInput('');
        setPasswordConfirmInput('');
        setPasswordSuccess(null);
      }, 1500);
    } catch (err: any) {
      setPasswordError(err?.message || 'Erro ao criar senha.');
    } finally {
      setIsSavingPassword(false);
    }
  };

  // Login do Cliente com Senha no Restaurante Específico
  const handleLoginCustomerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!restaurante?.id) {
      setPasswordError('Restaurante não identificado.');
      return;
    }

    const phoneVal = validateBrazilianPhone(customerPhone);
    if (!phoneVal.isValid) {
      setPasswordError('Informe seu telefone para entrar.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const result = await loginCustomerWithPassword({
        restauranteId: restaurante.id,
        telefone: phoneVal.cleanPhone,
        password: passwordInput,
      });

      if (!result.success) {
        setPasswordError(result.error || 'Telefone ou senha incorretos para este restaurante.');
        return;
      }

      authenticatedPhoneRef.current = phoneVal.cleanPhone;
      setPasswordSuccess('Login realizado com sucesso!');
      setIsCustomerAuthenticated(true);

      // Preenche customerProfile com o cliente retornado pelo Supabase
      if (result.customer) {
        setCustomerProfile(result.customer);
        if (result.customer.nome) {
          setCustomerName(result.customer.nome);
          try {
            localStorage.setItem('public_customer_name', result.customer.nome);
          } catch {}
        }
        if (result.customer.telefone) {
          const formatted = formatPhoneNumber(result.customer.telefone);
          setCustomerPhone(formatted);
          try {
            localStorage.setItem('public_customer_phone', formatted);
          } catch {}
        }
        const loginAddr = parseCustomerAddress(result.customer.endereco_entrega || result.customer.enderecoEntrega);
        if (loginAddr && isAddressValid(loginAddr)) {
          setCustomerAddress(loginAddr);
          try {
            localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(loginAddr));
          } catch {}
        }
        try {
          localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(result.customer));
        } catch {}
      }

      try {
        localStorage.setItem(`public_customer_authenticated_${restaurante.id}`, 'true');
      } catch (e) {
        console.warn('Erro ao salvar auth:', e);
      }
      loadCustomerOrdersList(phoneVal.cleanPhone, result.customer?.id, true);
      loadCustomerPontosHistory();
      setTimeout(() => {
        setIsLoginPasswordModalOpen(false);
        setPasswordInput('');
        setPasswordSuccess(null);
      }, 1200);
    } catch (err: any) {
      setPasswordError(err?.message || 'Erro ao realizar login.');
    } finally {
      setIsSavingPassword(false);
    }
  };

  // Dispara solicitação de recuperação de senha via WhatsApp através da Edge Function do Supabase
  const handleRequestPasswordRecovery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (!restaurante?.id) {
      setForgotError('Restaurante não identificado.');
      return;
    }

    const phoneVal = validateBrazilianPhone(forgotPhone);
    if (!phoneVal.isValid) {
      setForgotError('Informe um número de WhatsApp válido com DDD (ex: 34 99999-9999).');
      return;
    }

    if (forgotCooldownSeconds > 0) {
      setForgotError(`Aguarde ${forgotCooldownSeconds}s para solicitar um novo código.`);
      return;
    }

    setIsSendingRecovery(true);
    try {
      const res = await requestCustomerPasswordReset({
        telefone: phoneVal.cleanPhone,
        restauranteId: restaurante.id,
      });

      if (!res.success) {
        setForgotError(res.error || 'Não foi possível enviar o código para o WhatsApp.');
        return;
      }

      setForgotStep('verify');
      setForgotCooldownSeconds(60);
      setForgotSuccess(res.message || 'Código enviado com sucesso para o seu WhatsApp!');
    } catch (err: any) {
      setForgotError(err?.message || 'Erro inesperado ao solicitar recuperação de senha.');
    } finally {
      setIsSendingRecovery(false);
    }
  };

  // Valida o código digitado pelo cliente e redefine a senha de acesso
  const handleVerifyAndResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (!restaurante?.id) {
      setForgotError('Restaurante não identificado.');
      return;
    }

    const cleanCode = forgotCode.trim().replace(/\s/g, '');
    if (!cleanCode) {
      setForgotError('Por favor, digite o código de verificação recebido no WhatsApp.');
      return;
    }

    if (forgotNewPassword.length < 6) {
      setForgotError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('As senhas digitadas não coincidem.');
      return;
    }

    const phoneVal = validateBrazilianPhone(forgotPhone);
    if (!phoneVal.isValid) {
      setForgotError('Número de WhatsApp inválido.');
      return;
    }

    setIsResettingPassword(true);
    try {
      const res = await verifyCustomerResetCodeAndSetPassword({
        telefone: phoneVal.cleanPhone,
        restauranteId: restaurante.id,
        code: cleanCode,
        newPassword: forgotNewPassword,
      });

      if (!res.success) {
        setForgotError(res.error || 'Código inválido ou expirado. Tente novamente.');
        return;
      }

      authenticatedPhoneRef.current = phoneVal.cleanPhone;
      setForgotSuccess('Senha redefinida com sucesso! Você já está conectado.');
      setIsCustomerAuthenticated(true);

      // Preenche dados do perfil e endereço retornados
      if (res.customer) {
        setCustomerProfile(res.customer);
        if (res.customer.nome) {
          setCustomerName(res.customer.nome);
          try {
            localStorage.setItem('public_customer_name', res.customer.nome);
          } catch {}
        }
        if (res.customer.telefone) {
          const formatted = formatPhoneNumber(res.customer.telefone);
          setCustomerPhone(formatted);
          try {
            localStorage.setItem('public_customer_phone', formatted);
          } catch {}
        }
        const loginAddr = parseCustomerAddress(res.customer.endereco_entrega || res.customer.enderecoEntrega);
        if (loginAddr && isAddressValid(loginAddr)) {
          setCustomerAddress(loginAddr);
          try {
            localStorage.setItem(`public_delivery_customer_address_${restaurante.id}`, JSON.stringify(loginAddr));
          } catch {}
        }
        try {
          localStorage.setItem(`public_customer_profile_${restaurante.id}`, JSON.stringify(res.customer));
        } catch {}
      }

      try {
        localStorage.setItem(`public_customer_authenticated_${restaurante.id}`, 'true');
      } catch {}

      loadCustomerOrdersList(phoneVal.cleanPhone, res.customer?.id, true);
      loadCustomerPontosHistory();

      setTimeout(() => {
        setIsForgotPasswordModalOpen(false);
        setForgotStep('request');
        setForgotCode('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setForgotSuccess(null);
        setForgotError(null);
      }, 1500);
    } catch (err: any) {
      setForgotError(err?.message || 'Erro inesperado ao redefinir senha.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Logout do Cliente no Restaurante - restaura o site para o estado inicial de primeira abertura
  const handleLogoutCustomer = async () => {
    // 1. Desconectar autenticação Supabase do cliente
    if (restaurante?.id) {
      try {
        await logoutCustomer(restaurante.id);
      } catch (e) {
        console.warn('Erro no logout do cliente:', e);
      }

      try {
        localStorage.removeItem(`public_customer_authenticated_${restaurante.id}`);
        localStorage.removeItem(`public_customer_profile_${restaurante.id}`);
        localStorage.removeItem(`public_delivery_customer_address_${restaurante.id}`);
        localStorage.removeItem(`public_applied_reward_${restaurante.id}`);
        localStorage.removeItem(`public_redeemed_rewards_${restaurante.id}`);
        localStorage.removeItem(`public_cart_${restaurante.id}`);
        localStorage.removeItem(`sb-customer-${restaurante.id}`);
      } catch {}
    }

    // 2. Limpar chaves globais e residuais de cliente do localStorage
    try {
      localStorage.removeItem('public_customer_name');
      localStorage.removeItem('public_customer_phone');
      localStorage.removeItem('public_customer_address');

      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('public_customer_') || (restaurante?.id && k.includes(restaurante.id)))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}

    // 3. Resetar todos os estados em memória para o estado limpo inicial
    authenticatedPhoneRef.current = null;
    setIsCustomerAuthenticated(false);
    setCustomerProfile(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress(null);
    setCustomerOrdersList([]);
    setPontosHistorico([]);
    setAppliedReward(null);
    setRedeemedRewards([]);
    setCartStep('items');
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponValidationMsg(null);
    setCart([]);
    setSearchOrdersPhone('');
    setCompletedOrder(null);
    setPhoneStepInput('');
    setNameStepInput('');
    setPasswordInput('');
    setPasswordConfirmInput('');
    setPasswordError(null);
    setPasswordSuccess(null);
    setEditProfileName('');
    setEditProfileEmail('');
    setEditProfileCpf('');
    setEditProfileError(null);
    setEditProfileSuccess(null);

    // 4. Fechar todos os modais abertos
    setIsEditProfileModalOpen(false);
    setIsCreatePasswordModalOpen(false);
    setIsLoginPasswordModalOpen(false);
    setIsHistoryModalOpen(false);
    setIsRewardsModalOpen(false);
    setIsCartOpen(false);
    setIsCheckoutModalOpen(false);
    setIsConfirmAddressModalOpen(false);
    setIsAddressModalOpen(false);

    // 5. Retornar à aba inicial do cardápio e rolar ao topo
    setActiveNavTab('inicio');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Gerar link do WhatsApp com resumo do pedido
  const getWhatsAppShareLink = () => {
    if (!completedOrder || !restaurante?.telefone) return '#';
    const phone = restaurante.telefone.replace(/\D/g, '');
    const itemsText = completedOrder.items
      .map(
        (i) =>
          `• ${i.quantity}x ${i.name} (R$ ${i.price.toFixed(2)})${
            i.adicionais && i.adicionais.length > 0
              ? `\n  - Adicionais: ${i.adicionais.join(', ')}`
              : ''
          }${i.notes ? `\n  - Obs: ${i.notes}` : ''}`
      )
      .join('\n');

    const tipoFormatado =
      completedOrder.deliveryType === 'delivery'
        ? 'Entrega (Delivery)'
        : completedOrder.deliveryType === 'mesa'
        ? 'Consumo na Mesa'
        : 'Retirada no Balcão';

    const msg = `Olá, ${restaurante.nome}! Acabei de fazer o pedido *${completedOrder.orderNumber}* pelo cardápio online.\n\n*Cliente:* ${completedOrder.customerName}\n*Telefone:* ${completedOrder.customerPhone}\n*Modalidade:* ${tipoFormatado}\n*Endereço/Local:* ${completedOrder.deliveryAddress}\n\n*Itens:*\n${itemsText}\n\n*Subtotal:* R$ ${completedOrder.subtotal.toFixed(2)}${completedOrder.discount && completedOrder.discount > 0 ? `\n*Desconto / Recompensa:* -R$ ${completedOrder.discount.toFixed(2)}` : ''}\n*Taxa de Entrega:* R$ ${completedOrder.deliveryFee.toFixed(2)}\n*TOTAL:* R$ ${completedOrder.total.toFixed(2)}\n*Forma de Pagamento:* ${completedOrder.paymentMethod.toUpperCase()}`;

    return `https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`;
  };

  // Envio de avaliação do pedido pelo cliente
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewOrderModal || !restaurante?.id) return;
    setIsSubmittingReview(true);
    setReviewError(null);

    try {
      const res = await submitClienteAvaliacao({
        restauranteId: restaurante.id,
        pedidoId: reviewOrderModal.id,
        clienteId: (reviewOrderModal as any).cliente_id || customerProfile?.id,
        avaliacao: reviewRating,
        comentario: reviewComment.trim(),
        clienteNome: customerName || reviewOrderModal.customerName || customerProfile?.nome || 'Cliente',
        clienteTelefone: customerPhone || reviewOrderModal.customerPhone || customerProfile?.telefone,
      });

      if (res.success) {
        setReviewSuccess(true);
        setReviewedOrderIds((prev) => {
          const next = new Set(prev);
          next.add(reviewOrderModal.id);
          try {
            localStorage.setItem(
              `cardapio_reviewed_orders_${restaurante.id}`,
              JSON.stringify(Array.from(next))
            );
          } catch {}
          return next;
        });

        if (res.nota_media !== undefined) {
          setRestauranteNotaMedia(res.nota_media);
        }
        if (res.total_avaliacoes !== undefined) {
          setRestauranteTotalAvaliacoes(res.total_avaliacoes);
        }

        setTimeout(() => {
          setReviewOrderModal(null);
          setReviewSuccess(false);
          setReviewComment('');
          setReviewRating(5);
        }, 2200);
      } else {
        setReviewError(res.error || 'Não foi possível registrar sua avaliação.');
      }
    } catch (err: any) {
      setReviewError(err?.message || 'Erro inesperado ao enviar avaliação.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  // Abrir modal público com feedbacks reais de clientes
  const openPublicReviewsModal = async () => {
    if (!restaurante?.id) return;
    setIsPublicReviewsModalOpen(true);
    setIsLoadingPublicReviews(true);
    try {
      const res = await fetchRestauranteAvaliacoes(restaurante.id);
      setPublicReviewsList(res.avaliacoes || []);
      if (res.stats) {
        setRestauranteNotaMedia(res.stats.media);
        setRestauranteTotalAvaliacoes(res.stats.total);
      }
    } catch (e) {
      console.warn('Erro ao carregar avaliações públicas:', e);
    } finally {
      setIsLoadingPublicReviews(false);
    }
  };

  // Mapeamento de rótulos das estrelas
  const ratingLabels: Record<number, { text: string; emoji: string }> = {
    1: { text: 'Muito Ruim', emoji: '😞' },
    2: { text: 'Ruim', emoji: '😐' },
    3: { text: 'Regular', emoji: '🙂' },
    4: { text: 'Bom', emoji: '😊' },
    5: { text: 'Excelente!', emoji: '🤩' },
  };

  // Renderização do Loading
  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-4">
        <div className="w-14 h-14 rounded-2xl bg-orange-500/10 flex items-center justify-center text-orange-600 mb-4 animate-pulse">
          <Store className="w-7 h-7" />
        </div>
        <p className="text-stone-700 font-semibold text-base flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
          Carregando cardápio...
        </p>
      </div>
    );
  }

  // Renderização de Erro
  if (errorType || errorMsg || !restaurante) {
    const isNotFound = errorType === 'not_found';
    const isInactive = errorType === 'inactive';

    return (
      <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6 text-center">
        <div
          className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 ${
            isNotFound
              ? 'bg-amber-50 border border-amber-200 text-amber-600'
              : isInactive
              ? 'bg-stone-100 border border-stone-200 text-stone-600'
              : 'bg-red-50 border border-red-200 text-red-600'
          }`}
        >
          {isNotFound ? (
            <Store className="w-8 h-8" />
          ) : isInactive ? (
            <AlertCircle className="w-8 h-8" />
          ) : (
            <AlertCircle className="w-8 h-8" />
          )}
        </div>

        <h2 className="text-xl font-bold text-stone-900 mb-2">
          {isNotFound
            ? 'Restaurante não encontrado'
            : isInactive
            ? 'Restaurante Indisponível'
            : 'Cardápio Indisponível'}
        </h2>

        <p className="text-stone-600 max-w-md text-sm mb-6">
          {isNotFound
            ? 'O endereço acessado não corresponde a nenhum restaurante cadastrado. Verifique o link e tente novamente.'
            : isInactive
            ? 'Este restaurante está temporariamente indisponível'
            : errorMsg || 'Não foi possível carregar as informações do cardápio.'}
        </p>

        {onBackToAdmin ? (
          <button
            type="button"
            onClick={onBackToAdmin}
            className="px-5 py-2.5 rounded-xl bg-stone-900 text-white font-semibold text-sm hover:bg-stone-800 transition cursor-pointer"
          >
            Voltar ao Painel
          </button>
        ) : (
          <button
            type="button"
            onClick={loadMenu}
            className="px-5 py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-sm hover:bg-orange-700 transition cursor-pointer"
          >
            Tentar Novamente
          </button>
        )}
      </div>
    );
  }

  // Saldo de pontos seguro: somente acessível se o cliente estiver autenticado com sua senha (Opção 2)
  const currentFidelidadePoints = isCustomerAuthenticated
    ? Math.max(
        customerProfile?.pontos_fidelidade ?? 0,
        customerProfile?.pontos_saldo ?? 0,
        customerProfile?.pontos ?? 0,
        pontosHistorico.reduce((sum, h) => sum + Number(h.pontos || 0), 0)
      )
    : 0;

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-28 sm:pb-32 flex justify-center selection:bg-orange-500 selection:text-white">
      <div className="w-full max-w-xl bg-white shadow-xl min-h-screen flex flex-col relative overflow-x-hidden">
        {pixCheckout && isPixModalOpen && (
          <div className="fixed inset-0 z-[160] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl text-center space-y-3">
              <div className="flex items-center justify-center gap-2 text-emerald-700">
                <QrCode className="w-5 h-5" />
                <h3 className="text-lg font-bold text-stone-900">Pague com Pix</h3>
              </div>
              <p className="text-xs text-stone-600">Escaneie o QR Code no aplicativo do seu banco ou copie o código Pix.</p>
              <p className="text-2xl font-extrabold text-stone-900">
                R$ {Number(pixCheckout.amount).toFixed(2).replace('.', ',')}
              </p>
              <div className="flex justify-center">
                <img
                  src={`data:image/png;base64,${pixCheckout.qr_code_base64}`}
                  alt="QR Code Pix para pagamento do pedido"
                  className="w-56 h-56 object-contain bg-white rounded-xl border border-stone-200 p-2"
                />
              </div>
              <textarea
                readOnly
                value={pixCheckout.qr_code || ''}
                rows={3}
                aria-label="Código Pix copia e cola"
                className="w-full resize-none rounded-lg border border-stone-300 bg-stone-50 p-2 text-[11px] text-stone-700"
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                type="button"
                onClick={() => {
                  if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
                    alert('Selecione o código Pix acima e copie.');
                    return;
                  }
                  void navigator.clipboard.writeText(pixCheckout.qr_code)
                    .then(() => alert('Código Pix copiado!'))
                    .catch(() => alert('Não foi possível copiar automaticamente. Selecione o código acima e copie.'));
                }}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4" />
                Copiar código Pix
              </button>
              <p className="text-[11px] text-stone-500">
                A confirmação é automática. Não feche esta página até o pagamento ser aprovado.
              </p>
              <button
                type="button"
                onClick={() => setIsPixModalOpen(false)}
                className="text-xs font-semibold text-stone-500 underline underline-offset-2"
              >
                Fechar e continuar no cardápio
              </button>
            </div>
          </div>
        )}
        {pixCheckout && !isPixModalOpen && (
          <button
            type="button"
            onClick={() => setIsPixModalOpen(true)}
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] rounded-full bg-emerald-600 text-white shadow-xl px-5 py-3 text-sm font-bold"
          >
            Mostrar QR Code Pix
          </button>
        )}
        {isEmailModalOpen && (
          <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleSubmitCheckoutEmail}
              className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl space-y-4"
            >
              <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-stone-900">Informe seu e-mail</h3>
                <p className="text-sm text-stone-600 mt-1">
                  Vamos usar esse e-mail para preencher seus dados no Mercado Pago e salvá-lo no seu cadastro para as próximas compras.
                </p>
              </div>
              <div>
                <label htmlFor="checkout-customer-email" className="block text-xs font-semibold text-stone-700 mb-1.5">
                  E-mail
                </label>
                <input
                  id="checkout-customer-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  maxLength={150}
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    setEmailModalError(null);
                  }}
                  placeholder="seuemail@exemplo.com"
                  className="w-full px-3.5 py-3 rounded-xl border border-stone-300 text-sm outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                />
                {emailModalError && (
                  <p className="text-xs text-rose-600 mt-2">{emailModalError}</p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsEmailModalOpen(false)}
                  className="flex-1 px-4 py-3 rounded-xl border border-stone-300 text-stone-700 text-sm font-semibold hover:bg-stone-50"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700"
                >
                  Continuar
                </button>
              </div>
            </form>
          </div>
        )}
        {mpReturnNotice && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md rounded-2xl border p-4 text-sm shadow-2xl ${
              mpReturnNotice.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : mpReturnNotice.kind === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : mpReturnNotice.kind === 'loading'
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-3">
              {mpReturnNotice.kind === 'success' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 mt-0.5" />
              ) : mpReturnNotice.kind === 'error' ? (
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
              ) : mpReturnNotice.kind === 'loading' ? (
                <Loader2 className="w-5 h-5 shrink-0 animate-spin mt-0.5" />
              ) : (
                <Info className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold">{mpReturnNotice.title}</p>
                <p className="mt-1 leading-relaxed">{mpReturnNotice.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setMpReturnNotice(null)}
                aria-label="Fechar aviso de pagamento"
                className="shrink-0 rounded-lg p-1 hover:bg-black/5 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {mpReturnNotice.kind === 'pending' && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 text-xs font-bold underline underline-offset-2"
              >
                Atualizar status do pagamento
              </button>
            )}
          </div>
        )}


        {/* CABEÇALHO COMPACTO PARA PÁGINAS INTERNAS (COM BOTÃO VOLTAR) */}
        {activeNavTab !== 'inicio' && (
          <div className="sticky top-0 z-30 bg-white border-b border-stone-200 px-4 py-3 flex items-center justify-between shadow-2xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveNavTab('inicio');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center transition cursor-pointer"
                title="Voltar ao início"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="text-base font-bold text-stone-900 leading-tight">
                {activeNavTab === 'promocoes' && 'Promoções'}
                {activeNavTab === 'pedidos' && 'Pedidos'}
                {activeNavTab === 'perfil' && 'Perfil'}
              </h1>
            </div>
            <span className="text-xs font-semibold text-stone-500 truncate max-w-[140px]">
              {restaurante.nome}
            </span>
          </div>
        )}

        {/* 1. CABEÇALHO DO RESTAURANTE COM BANNER E LOGO (APENAS NA PÁGINA INICIAL) */}
        {activeNavTab === 'inicio' && (
          <>
            <div className="relative bg-white border-b border-stone-200/80 pb-3">
              {/* Banner Superior Estilizado */}
              <div className="h-36 sm:h-44 w-full bg-gradient-to-br from-amber-600 via-yellow-600 to-amber-700 relative overflow-hidden">
                {restaurante.banner_url ? (
                  <img
                    src={restaurante.banner_url}
                    alt="Banner do restaurante"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <>
                    <div className="absolute inset-0 bg-black/15" />
                    {/* Detalhes visuais abstratos tipo app de delivery */}
                    <div className="absolute -top-12 -left-12 w-44 h-44 bg-purple-900/40 rounded-full blur-xl" />
                    <div className="absolute -bottom-10 -right-10 w-48 h-48 bg-amber-400/30 rounded-full blur-2xl pointer-events-none" />
                    <div className="absolute top-4 right-6 w-24 h-24 bg-yellow-300/20 rounded-full blur-lg" />
                  </>
                )}
              </div>

              {/* Logo Sobreposta ao Banner (Centralizada) */}
              <div className="relative -mt-12 sm:-mt-14 flex justify-center z-10">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-white p-1 shadow-xl border-4 border-white flex-shrink-0 overflow-hidden flex items-center justify-center">
                  {restaurante.logo_url ? (
                    <img
                      src={restaurante.logo_url}
                      alt={restaurante.nome}
                      className="w-full h-full object-cover rounded-full"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full bg-amber-500 rounded-full flex items-center justify-center text-white font-bold text-2xl shadow-inner">
                      <Store className="w-10 h-10 text-white" />
                    </div>
                  )}
                </div>
              </div>

              {/* Nome do Restaurante e Detalhes */}
              <div className="px-4 text-center mt-2 space-y-1">
                <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
                  {restaurante.nome}
                </h1>

                {/* Localização e Link Mais Informações */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-stone-600">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-stone-500" />
                    {restaurante.cidade || 'Ituiutaba'} - {restaurante.estado || 'MG'}
                  </span>
                  <span className="text-stone-300">•</span>
                  <button
                    type="button"
                    onClick={() => setIsInfoModalOpen(true)}
                    className="text-stone-700 hover:text-orange-600 font-semibold cursor-pointer underline hover:no-underline transition"
                  >
                    Mais informações
                  </button>
                </div>

                {/* Status Aberto / Fechado em Destaque */}
                <p
                  className={`text-xs sm:text-sm font-bold pt-0.5 ${
                    storeStatusInfo.isOpen ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {storeStatusInfo.text}
                </p>

                {/* Nota Média e Avaliações do Restaurante (Visível quando ativado) */}
                {restaurante.avaliacoes_visiveis_cardapio !== false && (
                  <div className="flex items-center justify-center pt-1">
                    <button
                      type="button"
                      onClick={openPublicReviewsModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 hover:bg-amber-100/80 border border-amber-200/90 text-amber-900 text-xs font-bold transition shadow-2xs cursor-pointer group"
                      title="Clique para ver as avaliações dos clientes"
                    >
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500 group-hover:scale-110 transition-transform" />
                      <span>{Number(restauranteNotaMedia ?? restaurante.nota_media ?? 5.0).toFixed(1)}</span>
                      <span className="text-amber-700 font-normal">
                        ({restauranteTotalAvaliacoes ?? restaurante.total_avaliacoes ?? 0} {Number(restauranteTotalAvaliacoes ?? restaurante.total_avaliacoes ?? 0) === 1 ? 'avaliação' : 'avaliações'})
                      </span>
                      <ChevronRight className="w-3 h-3 text-amber-500 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                )}
              </div>

              {/* 3. Informações Compactas do Restaurante (Chips Elegantes) */}
              <div className="grid grid-cols-4 gap-1.5 px-4 pt-3 mt-2 border-t border-stone-100 text-center">
                <div className="p-1.5 rounded-xl bg-stone-50 border border-stone-100 flex flex-col items-center justify-center">
                  <Clock className="w-3.5 h-3.5 text-orange-600 mb-0.5" />
                  <span className="text-[9px] text-stone-500">Tempo</span>
                  <span className="text-[11px] font-bold text-stone-800 leading-tight">
                    {distanceDeliveryTime
                      ? `${distanceDeliveryTime.min}-${distanceDeliveryTime.max}m`
                      : faixasEntrega.length > 0
                      ? `${faixasEntrega[0].tempo_minimo}-${faixasEntrega[faixasEntrega.length - 1].tempo_maximo}m`
                      : '30-50m'}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-stone-50 border border-stone-100 flex flex-col items-center justify-center">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600 mb-0.5" />
                  <span className="text-[9px] text-stone-500">Taxa</span>
                  <span className="text-[11px] font-bold text-stone-800 leading-tight">
                    {restaurante.usar_taxa_distancia
                      ? distanceDeliveryFee !== null
                        ? distanceDeliveryFee > 0
                          ? `R$ ${distanceDeliveryFee.toFixed(2)}`
                          : 'Grátis'
                        : isCalculatingDistance
                        ? '...'
                        : 'Por km'
                      : restaurante.taxa_entrega_padrao && Number(restaurante.taxa_entrega_padrao) > 0
                      ? `R$ ${Number(restaurante.taxa_entrega_padrao).toFixed(2)}`
                      : 'Grátis'}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-stone-50 border border-stone-100 flex flex-col items-center justify-center">
                  <ShoppingBag className="w-3.5 h-3.5 text-amber-600 mb-0.5" />
                  <span className="text-[9px] text-stone-500">Mínimo</span>
                  <span className="text-[11px] font-bold text-stone-800 leading-tight">
                    {restaurante.pedido_minimo && Number(restaurante.pedido_minimo) > 0
                      ? `R$ ${Number(restaurante.pedido_minimo).toFixed(0)}`
                      : 'Sem mín.'}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-stone-50 border border-stone-100 flex flex-col items-center justify-center">
                  <CreditCard className="w-3.5 h-3.5 text-purple-600 mb-0.5" />
                  <span className="text-[9px] text-stone-500">Pagamento</span>
                  <span className="text-[11px] font-bold text-stone-800 leading-tight truncate max-w-full px-0.5">
                    {isMercadoPagoConnected ? 'Pix online' : 'Pix indisponível'}
                  </span>
                </div>
              </div>
            </div>


            {/* 5. CARD DESTACADO: ENDEREÇO DE ENTREGA (OBJETIVO: REDUZIR ERROS DE ENTREGA) */}
            <div className="mx-4 mt-3">
              {!customerAddress || !isAddressValid(customerAddress) ? (
                /* CASO 1: Endereço NÃO informado ainda */
                <div className="bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/5 rounded-2xl p-4 border-2 border-dashed border-orange-300 shadow-xs transition-all">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs flex-shrink-0">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-xs sm:text-sm font-bold text-stone-900 leading-snug">
                          📍 Endereço de entrega
                        </h2>
                        <p className="text-[11px] sm:text-xs text-stone-600 mt-0.5">
                          {restaurante.usar_taxa_distancia
                            ? 'Informe seu endereço para calcular o frete exato por distância.'
                            : 'Informe o endereço para receber seu pedido com precisão.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddressModal}
                      className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex-shrink-0 min-h-[38px] flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Definir</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* CASO 2: Endereço JÁ informado com card destacado */
                <div
                  className={`bg-white rounded-2xl p-3.5 sm:p-4 border-2 shadow-xs transition-all ${
                    distanceBlockReason
                      ? 'border-rose-300 bg-rose-50/30'
                      : 'border-stone-200 hover:border-orange-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shadow-2xs flex-shrink-0 mt-0.5 ${
                          distanceBlockReason
                            ? 'bg-rose-100 text-rose-600'
                            : 'bg-orange-100 text-orange-600'
                        }`}
                      >
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-stone-900 flex items-center gap-1">
                            <span>📍</span> Endereço de entrega
                          </span>
                          {distanceKm !== null && !distanceBlockReason && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {distanceKm} km • Taxa:{' '}
                              {distanceDeliveryFee !== null && distanceDeliveryFee > 0
                                ? `R$ ${distanceDeliveryFee.toFixed(2)}`
                                : 'Grátis'}
                            </span>
                          )}
                          {isCalculatingDistance && (
                            <span className="text-[10px] text-stone-400 animate-pulse">
                              Calculando distância...
                            </span>
                          )}
                        </div>

                        {/* Rua, número - complemento */}
                        <h3 className="text-xs sm:text-sm font-bold text-stone-900 leading-tight mt-1 truncate">
                          {customerAddress.rua}, {customerAddress.numero}
                          {customerAddress.complemento ? ` - ${customerAddress.complemento}` : ''}
                        </h3>

                        {/* Bairro • Cidade - Estado • CEP */}
                        <p className="text-[11px] sm:text-xs text-stone-600 mt-0.5 truncate">
                          {customerAddress.bairro} • {customerAddress.cidade} - {customerAddress.estado}
                          {customerAddress.cep ? ` • CEP ${customerAddress.cep}` : ''}
                        </p>

                        {/* Alerta de fora de raio */}
                        {distanceBlockReason && (
                          <div className="mt-1.5 p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                            <span>{distanceBlockReason}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Botão de Alterar Endereço */}
                    <button
                      type="button"
                      onClick={handleOpenAddressModal}
                      className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-orange-50 hover:text-orange-700 border border-stone-200 text-stone-700 font-bold text-xs transition cursor-pointer flex-shrink-0 flex items-center gap-1 min-h-[36px]"
                    >
                      <Edit2 className="w-3 h-3 text-orange-600" />
                      <span>Alterar</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* 6. CUPONS PÚBLICOS DISPONÍVEIS (SEÇÃO MODERNA E COMPACTA) */}
        {activeNavTab === 'inicio' && availableCoupons.length > 0 && (
          <div className="px-4 mt-3">
            <div className="bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent border border-orange-500/20 rounded-2xl p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-stone-900 tracking-tight">
                      Cupons de Desconto Disponíveis
                    </h3>
                    <p className="text-[10px] text-stone-500 font-medium">
                      Aproveite vantagens exclusivas para economizar no seu pedido
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-orange-600/10 text-orange-700 border border-orange-600/20">
                  {availableCoupons.length} {availableCoupons.length === 1 ? 'cupom' : 'cupons'}
                </span>
              </div>

              {/* Grid / Carrossel Horizontal de Cupons */}
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5 pt-0.5">
                {availableCoupons.map((cupom) => {
                  const isPercent = cupom.tipo_desconto === 'porcentagem';
                  const valorMinimo = Number(cupom.valor_minimo_pedido || 0);
                  const isCopied = copiedCouponCode === cupom.codigo;
                  const isCurrentlyApplied = appliedCoupon?.cupom.codigo === cupom.codigo;

                  return (
                    <div
                      key={cupom.id}
                      className={`flex-shrink-0 w-64 sm:w-72 bg-white rounded-xl border p-3 flex flex-col justify-between transition-all duration-200 ${
                        isCurrentlyApplied
                          ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-xs'
                          : 'border-stone-200/90 hover:border-orange-300 hover:shadow-sm'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="px-2 py-0.5 rounded-lg bg-orange-600 text-white font-black text-xs tracking-wide">
                            {isPercent ? `${cupom.valor_desconto}% OFF` : `R$ ${Number(cupom.valor_desconto).toFixed(2).replace('.', ',')} OFF`}
                          </span>
                          <span className="font-mono font-bold text-xs bg-stone-100 px-2 py-0.5 rounded border border-stone-200/80 text-stone-800 tracking-wider">
                            {cupom.codigo}
                          </span>
                        </div>

                        {cupom.descricao ? (
                          <p className="text-[11px] font-medium text-stone-700 line-clamp-1">
                            {cupom.descricao}
                          </p>
                        ) : null}

                        <p className="text-[10px] text-stone-500">
                          {valorMinimo > 0
                            ? `Válido para pedidos acima de R$ ${valorMinimo.toFixed(2).replace('.', ',')}`
                            : 'Sem valor mínimo de pedido'}
                        </p>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyCoupon(cupom.codigo)}
                          className="text-[10px] font-bold text-stone-500 hover:text-stone-800 flex items-center gap-1 transition cursor-pointer py-1 px-1.5 rounded hover:bg-stone-50"
                        >
                          {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{isCopied ? 'Copiado!' : 'Copiar código'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleUsePublicCoupon(cupom)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                            isCurrentlyApplied
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-orange-600 hover:bg-orange-700 text-white shadow-2xs'
                          }`}
                        >
                          {isCurrentlyApplied ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Aplicado</span>
                            </>
                          ) : (
                            <>
                              <span>Usar Cupom</span>
                              <ChevronRight className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 7. CATEGORIAS E BUSCA (COMO NA PRIMEIRA IMAGEM) */}
        {activeNavTab === 'inicio' && (
          <div className="px-4 mt-4 space-y-3">
            {/* Linha com Dropdown de Categorias e Campo de Busca */}
            <div className="flex items-center gap-2 relative">
              {/* Dropdown de Categorias */}
              <div className="relative flex-1">
                <button
                  type="button"
                  onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl text-xs sm:text-sm font-semibold text-stone-800 shadow-2xs hover:bg-stone-50 transition cursor-pointer min-h-[42px]"
                >
                  <span className="truncate">
                    {activeCategoryId === 'all'
                      ? 'Lista de categorias'
                      : categorias.find((c) => c.id === activeCategoryId)?.nome || 'Lista de categorias'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-500 transition-transform duration-200 ${
                      isCategoryDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Menu Dropdown Aberto */}
                {isCategoryDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setIsCategoryDropdownOpen(false)}
                    />
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-xl z-40 max-h-60 overflow-y-auto py-1 animate-in fade-in zoom-in-95 duration-150">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCategoryId('all');
                          setIsCategoryDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between hover:bg-stone-50 transition cursor-pointer ${
                          activeCategoryId === 'all' ? 'text-orange-600 bg-orange-50/60' : 'text-stone-700'
                        }`}
                      >
                        <span>Todas as categorias</span>
                        <span className="text-[10px] text-stone-400">
                          {produtos.filter((p) => p.status === 'ativo').length}
                        </span>
                      </button>

                      {categorias.map((cat) => {
                        const count = produtos.filter(
                          (p) => p.categoria_id === cat.id && p.status === 'ativo'
                        ).length;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setActiveCategoryId(cat.id);
                              setIsCategoryDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between hover:bg-stone-50 transition cursor-pointer ${
                              activeCategoryId === cat.id ? 'text-orange-600 bg-orange-50/60' : 'text-stone-700'
                            }`}
                          >
                            <span className="truncate">{cat.nome}</span>
                            <span className="text-[10px] text-stone-400">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Campo de Busca Rápida */}
              <div className="relative w-44 sm:w-52 flex-shrink-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar produto..."
                  className="w-full pl-8 pr-7 py-2.5 bg-white border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition shadow-2xs min-h-[42px]"
                />
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Abas Rápidas de Categorias (Scroll Horizontal Suave) */}
            {!searchQuery && categorias.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 border-b border-stone-100">
                <button
                  type="button"
                  onClick={() => setActiveCategoryId('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    activeCategoryId === 'all'
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  Todos ({produtos.filter((p) => p.status === 'ativo').length})
                </button>
                {categorias.map((cat) => {
                  const count = produtos.filter(
                    (p) => p.categoria_id === cat.id && p.status === 'ativo'
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategoryId(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                        activeCategoryId === cat.id
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      <span>{cat.nome}</span>
                      <span className="text-[10px] opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 7. LISTAGEM DE PRODUTOS / TELAS DE NAVEGAÇÃO */}
        <div className="px-4 mt-4 flex-1">
          {/* ABA 1: INÍCIO (CARDÁPIO COMPLETO) */}
          {activeNavTab === 'inicio' && (
            <>
              {categorizedProducts ? (
                /* Visualização Agrupada por Categorias */
                <div className="space-y-6">
                  {categorizedProducts.map(({ categoria, produtos: catProds }) => (
                    <div key={categoria.id} id={`categoria-${categoria.id}`} className="space-y-2.5">
                      <div className="border-b border-stone-200 pb-1 flex items-center justify-between">
                        <h2 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-1.5">
                          <span>{categoria.nome}</span>
                          <span className="text-xs font-normal text-stone-400">
                            ({catProds.length})
                          </span>
                        </h2>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5">
                        {catProds.map((produto) => (
                          <ProductCard
                            key={produto.id}
                            produto={produto}
                            onSelect={() => handleOpenProduct(produto)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Visualização Filtrada por Categoria ou Busca */
                <div>
                  {filteredProducts.length === 0 ? (
                    <div className="bg-stone-50 rounded-2xl p-8 text-center border border-stone-200 my-4">
                      <div className="w-12 h-12 rounded-xl bg-stone-100 flex items-center justify-center text-stone-400 mx-auto mb-2.5">
                        <Search className="w-6 h-6" />
                      </div>
                      <h3 className="text-sm font-bold text-stone-800">Nenhum produto encontrado</h3>
                      <p className="text-xs text-stone-500 mt-1">
                        Tente buscar por outro termo ou selecione outra categoria.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5">
                      {filteredProducts.map((produto) => (
                        <ProductCard
                          key={produto.id}
                          produto={produto}
                          onSelect={() => handleOpenProduct(produto)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ABA 2: PROMOÇÕES */}
          {activeNavTab === 'promocoes' && (
            <div className="space-y-6 py-2">
              {/* Seção de Cupons Disponíveis */}
              {availableCoupons.length > 0 && (
                <div className="space-y-3">
                  <div className="border-b border-stone-200 pb-1.5 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-1.5">
                        <Ticket className="w-4 h-4 text-orange-600" />
                        Cupons de Desconto
                      </h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Copie ou aplique cupons ativos para economizar no checkout
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-orange-600/10 text-orange-700 border border-orange-600/20">
                      {availableCoupons.length} {availableCoupons.length === 1 ? 'ativo' : 'ativos'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableCoupons.map((cupom) => {
                      const isPercent = cupom.tipo_desconto === 'porcentagem';
                      const valorMinimo = Number(cupom.valor_minimo_pedido || 0);
                      const isCopied = copiedCouponCode === cupom.codigo;
                      const isCurrentlyApplied = appliedCoupon?.cupom.codigo === cupom.codigo;

                      return (
                        <div
                          key={cupom.id}
                          className={`bg-white rounded-xl border p-3.5 flex flex-col justify-between transition-all duration-200 ${
                            isCurrentlyApplied
                              ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-xs'
                              : 'border-stone-200 hover:border-orange-300 hover:shadow-xs'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-lg bg-orange-600 text-white font-black text-xs">
                                {isPercent
                                  ? `${cupom.valor_desconto}% OFF`
                                  : `R$ ${Number(cupom.valor_desconto).toFixed(2).replace('.', ',')} OFF`}
                              </span>
                              <span className="font-mono font-bold text-xs bg-stone-100 px-2 py-0.5 rounded border border-stone-200/80 text-stone-800 tracking-wider">
                                {cupom.codigo}
                              </span>
                            </div>

                            {cupom.descricao ? (
                              <p className="text-xs font-medium text-stone-700">
                                {cupom.descricao}
                              </p>
                            ) : null}

                            <div className="flex items-center justify-between text-[10px] text-stone-500">
                              <span>
                                {valorMinimo > 0
                                  ? `Pedido mín.: R$ ${valorMinimo.toFixed(2).replace('.', ',')}`
                                  : 'Sem valor mínimo'}
                              </span>
                              {cupom.valido_ate && (
                                <span>
                                  Até {new Date(cupom.valido_ate).toLocaleDateString('pt-BR')}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyCoupon(cupom.codigo)}
                              className="text-[11px] font-bold text-stone-500 hover:text-stone-800 flex items-center gap-1 transition cursor-pointer py-1 px-2 rounded hover:bg-stone-50"
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{isCopied ? 'Copiado!' : 'Copiar código'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleUsePublicCoupon(cupom)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                                isCurrentlyApplied
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-orange-600 hover:bg-orange-700 text-white shadow-2xs'
                              }`}
                            >
                              {isCurrentlyApplied ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Aplicado</span>
                                </>
                              ) : (
                                <>
                                  <span>Usar Cupom</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Seção de Pratos e Produtos em Oferta */}
              <div className="space-y-3">
                <div className="border-b border-stone-200 pb-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-orange-600" />
                    Produtos & Ofertas Especiais
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Aproveite pratos e combos selecionados com desconto exclusivo.
                  </p>
                </div>

                {promoProducts.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2.5">
                    {promoProducts.map((produto) => (
                      <ProductCard
                        key={produto.id}
                        produto={produto}
                        onSelect={() => handleOpenProduct(produto)}
                      />
                    ))}
                  </div>
                ) : availableCoupons.length === 0 ? (
                  <div className="bg-stone-50 rounded-2xl p-8 text-center border border-stone-200 my-4">
                    <div className="w-12 h-12 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-2.5">
                      <Tag className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-bold text-stone-800">Nenhuma promoção ativa no momento</h3>
                    <p className="text-xs text-stone-500 mt-1">
                      Confira todos os itens deliciosos no cardápio principal.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveNavTab('inicio')}
                      className="mt-4 px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold hover:bg-orange-700 transition"
                    >
                      Ver Cardápio
                    </button>
                  </div>
                ) : (
                  <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 text-center text-xs text-stone-500">
                    Nenhum produto individual em promoção no momento, mas você pode aproveitar os cupons acima!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 3: PEDIDOS */}
          {activeNavTab === 'pedidos' && (
            <div className="space-y-4 py-2">
              <div className="border-b border-stone-200 pb-2 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-stone-900 flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-orange-600" />
                    Meus Pedidos
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Acompanhe seus pedidos em andamento e histórico.
                  </p>
                </div>
                {isCustomerAuthenticated && (customerPhone || customerProfile?.id) && (
                  <button
                    type="button"
                    onClick={() => loadCustomerOrdersList()}
                    disabled={isLoadingCustomerOrders}
                    className="p-1.5 rounded-lg text-stone-500 hover:text-stone-700 hover:bg-stone-100 transition"
                    title="Atualizar pedidos"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingCustomerOrders ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>

              {/* Bloqueio de segurança: histórico de pedidos exige autenticação com senha */}
              {!isCustomerAuthenticated ? (
                <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-xs text-center space-y-3.5 my-2">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full font-bold mb-1">
                      <Lock className="w-3 h-3" />
                      Exige Senha
                    </div>
                    <h3 className="text-sm font-bold text-stone-900">Histórico de Pedidos Protegido</h3>
                    <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
                      Para proteger seus dados, o histórico de pedidos só pode ser visualizado após entrar com sua senha. Você ainda pode fazer novos pedidos normalmente sem senha.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 pt-1 max-w-xs mx-auto">
                    {customerProfile && !(customerProfile.has_password || customerProfile.hasPassword) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordError(null);
                            setPasswordSuccess(null);
                            setPasswordInput('');
                            setPasswordConfirmInput('');
                            setIsCreatePasswordModalOpen(true);
                          }}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Criar Senha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordError(null);
                            setPasswordSuccess(null);
                            setPasswordInput('');
                            setIsLoginPasswordModalOpen(true);
                          }}
                          className="py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Já tenho senha</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordError(null);
                            setPasswordSuccess(null);
                            setPasswordInput('');
                            setIsLoginPasswordModalOpen(true);
                          }}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Entrar com Senha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordError(null);
                            setPasswordSuccess(null);
                            setPasswordInput('');
                            setPasswordConfirmInput('');
                            setIsCreatePasswordModalOpen(true);
                          }}
                          className="py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Criar Senha</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : isLoadingCustomerOrders ? (
                <div className="bg-stone-50 rounded-2xl p-8 text-center border border-stone-200 my-4">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-600 mx-auto mb-2" />
                  <p className="text-xs text-stone-600 font-semibold">Carregando seus pedidos...</p>
                </div>
              ) : customerOrdersList.length > 0 ? (
                <div className="space-y-3.5">
                  {customerOrdersList.map((order) => {
                    const statusColors: Record<string, { bg: string; text: string; label: string }> = {
                      pendente: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800', label: 'Recebido' },
                      recebido: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800', label: 'Recebido' },
                      novo: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800', label: 'Recebido' },
                      confirmado: { bg: 'bg-sky-50 border-sky-200', text: 'text-sky-800', label: 'Confirmado' },
                      em_preparo: { bg: 'bg-blue-50 border-blue-200', text: 'text-blue-800', label: 'Em Preparo' },
                      preparo: { bg: 'bg-blue-50 border-blue-200', text: 'text-blue-800', label: 'Em Preparo' },
                      pronto: { bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-800', label: 'Pronto' },
                      aguardando_motoboy: { bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800', label: 'Aguardando Entregador' },
                      em_entrega: { bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800', label: 'Saiu para Entrega' },
                      em_rota: { bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800', label: 'Saiu para Entrega' },
                      entregue: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800', label: 'Entregue' },
                      finalizado: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800', label: 'Finalizado' },
                      cancelado: { bg: 'bg-red-50 border-red-200', text: 'text-red-800', label: 'Cancelado' },
                    };

                    const rawStatus = (order as any).status_operacional || order.status || 'pendente';
                    const st = statusColors[rawStatus] || statusColors[order.status] || {
                      bg: 'bg-stone-50 border-stone-200',
                      text: 'text-stone-800',
                      label: String(rawStatus).replace(/_/g, ' ').toUpperCase(),
                    };

                    const rawOrderNumCandidates = [
                      order.orderNumber,
                      (order as any).codigo_pedido,
                      (order as any).numero_pedido,
                      (order as any).numero_sequencial,
                    ];
                    const resolvedOrderCode = rawOrderNumCandidates
                      .map((v) => (v !== null && v !== undefined ? String(v).replace(/^#+/, '').trim() : ''))
                      .find((v) => v.length > 0 && !/^-+$/.test(v));

                    const orderNumberDisplay = resolvedOrderCode
                      ? /^\d+$/.test(resolvedOrderCode) && resolvedOrderCode.length < 4
                        ? resolvedOrderCode.padStart(4, '0')
                        : resolvedOrderCode
                      : order.id.substring(0, 6).toUpperCase();

                    const paymentLabel =
                      order.paymentMethod === 'pix'
                        ? 'PIX'
                        : order.paymentMethod === 'cartao_credito' || order.paymentMethod === 'credit'
                        ? 'Cartão de Crédito'
                        : order.paymentMethod === 'cartao_debito' || order.paymentMethod === 'debit'
                        ? 'Cartão de Débito'
                        : order.paymentMethod === 'dinheiro' || order.paymentMethod === 'cash'
                        ? 'Dinheiro'
                        : order.paymentMethod || 'Não informado';

                    return (
                      <div
                        key={order.id}
                        id={`order-card-${order.id}`}
                        className="bg-white rounded-2xl p-4 border border-stone-200/90 shadow-xs space-y-3.5"
                      >
                        {/* Cabeçalho do Pedido */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-stone-900 bg-stone-100 px-2.5 py-1 rounded-lg border border-stone-200 font-mono">
                              Pedido {orderNumberDisplay.startsWith('#') ? orderNumberDisplay : `#${orderNumberDisplay}`}
                            </span>
                            <span className="text-[11px] text-stone-500 font-medium">
                              {order.createdAt || (order as any).created_at
                                ? new Date((order as any).createdTimestamp || (order as any).created_at || Date.now()).toLocaleTimeString('pt-BR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}
                            </span>
                          </div>
                          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${st.bg} ${st.text}`}>
                            {st.label}
                          </span>
                        </div>

                        {/* Detalhes de Data / Tipo / Endereço */}
                        <div className="text-xs space-y-1.5 text-stone-600 bg-stone-50/70 p-2.5 rounded-xl border border-stone-100">
                          <div className="flex items-center justify-between text-stone-700">
                            <span className="font-semibold flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-stone-400" />
                              {order.createdAt || (order as any).created_at
                                ? new Date((order as any).createdTimestamp || (order as any).created_at || Date.now()).toLocaleDateString('pt-BR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                  })
                                : 'Hoje'}
                            </span>
                            <span className="font-medium text-stone-600">
                              {order.deliveryType === 'delivery' || (order as any).tipo_entrega === 'delivery'
                                ? '🛵 Entrega Delivery'
                                : order.deliveryType === 'mesa' || (order as any).tipo_entrega === 'mesa'
                                ? '🍽️ Consumo na Mesa'
                                : '🛍️ Retirada no Balcão'}
                            </span>
                          </div>

                          {(order.deliveryAddress || (order as any).endereco_entrega) && (
                            <p className="text-[11px] text-stone-600 flex items-start gap-1 pt-1 border-t border-stone-200/60">
                              <MapPin className="w-3 h-3 text-stone-400 shrink-0 mt-0.5" />
                              <span>{formatAddressObjectToString(order.deliveryAddress || (order as any).endereco_entrega)}</span>
                            </p>
                          )}
                        </div>

                        {/* Lista de Itens do Pedido */}
                        {order.items && order.items.length > 0 && (
                          <div className="space-y-2 border-t border-b border-stone-100 py-2.5">
                            <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Itens do Pedido</p>
                            <div className="space-y-2">
                              {order.items.map((item, idx) => (
                                <div key={item.id || idx} className="text-xs">
                                  <div className="flex justify-between items-start gap-2">
                                    <span className="text-stone-800 font-medium">
                                      <span className="font-bold text-stone-900">{item.quantity}x</span> {item.name}
                                    </span>
                                    <span className="font-semibold text-stone-800 shrink-0 font-mono text-xs">
                                      R$ {(item.price * item.quantity).toFixed(2)}
                                    </span>
                                  </div>

                                  {item.notes && (
                                    <p className="text-[11px] text-stone-500 italic pl-5 mt-0.5">
                                      Obs: {item.notes}
                                    </p>
                                  )}

                                  {item.adicionais && item.adicionais.length > 0 && (
                                    <div className="pl-5 mt-0.5 space-y-0.5">
                                      {item.adicionais.map((ad, adIdx) => (
                                        <p key={ad.id || adIdx} className="text-[11px] text-stone-500 flex justify-between">
                                          <span>+ {ad.name}</span>
                                          {ad.price > 0 && <span>+R$ {ad.price.toFixed(2)}</span>}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Observação Geral */}
                        {order.generalNotes && (
                          <div className="text-[11px] bg-amber-50/70 border border-amber-200/80 rounded-xl p-2 text-amber-900">
                            <span className="font-bold">Observação:</span> {order.generalNotes}
                          </div>
                        )}

                        {/* Resumo Financeiro e Pagamento */}
                        <div className="text-xs space-y-1 text-stone-600 pt-0.5">
                          <div className="flex justify-between items-center text-[11px]">
                            <span>Forma de pagamento:</span>
                            <span className="font-semibold text-stone-800">{paymentLabel}</span>
                          </div>

                          {order.subtotal > 0 && order.deliveryFee > 0 && (
                            <div className="flex justify-between items-center text-[11px] text-stone-500">
                              <span>Subtotal:</span>
                              <span>R$ {order.subtotal.toFixed(2)}</span>
                            </div>
                          )}

                          {order.deliveryFee > 0 && (
                            <div className="flex justify-between items-center text-[11px] text-stone-500">
                              <span>Taxa de entrega:</span>
                              <span>R$ {order.deliveryFee.toFixed(2)}</span>
                            </div>
                          )}

                          {order.discount > 0 && (
                            <div className="flex justify-between items-center text-[11px] text-emerald-600 font-medium">
                              <span>Desconto:</span>
                              <span>- R$ {order.discount.toFixed(2)}</span>
                            </div>
                          )}

                          <div className="flex justify-between items-center pt-2 border-t border-stone-100">
                            <span className="font-bold text-stone-900">Total:</span>
                            <span className="font-extrabold text-sm text-orange-600 font-mono">
                              R$ {Number(order.totalValue ?? (order as any).total ?? (order as any).valor_total ?? 0).toFixed(2)}
                            </span>
                          </div>
                        </div>

                        {/* Botão de WhatsApp */}
                        {restaurante.telefone && (
                          <a
                            href={`https://wa.me/55${restaurante.telefone.replace(/\D/g, '')}?text=${encodeURIComponent(
                              `Olá, ${restaurante.nome}! Gostaria de saber sobre o status do meu pedido #${orderNumberDisplay}.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 border border-emerald-200 transition cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Falar no WhatsApp sobre este pedido</span>
                          </a>
                        )}

                        {/* Botão de Avaliação do Pedido (Exclusivo após entrega/conclusão) */}
                        {(() => {
                          const isFinished =
                            order.status === 'entregue' ||
                            (order.status as any) === 'finalizado' ||
                            (order.status as any) === 'concluido';
                          const allowReviews = restaurante.avaliacoes_permitir_clientes !== false;
                          if (!isFinished || !allowReviews) return null;

                          const isReviewed = reviewedOrderIds.has(order.id);

                          return (
                            <div className="pt-1">
                              {isReviewed ? (
                                <div className="w-full py-2.5 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs">
                                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                                  <span>Pedido avaliado • Obrigado pelo feedback!</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewOrderModal(order);
                                    setReviewRating(5);
                                    setReviewComment('');
                                    setReviewError(null);
                                    setReviewSuccess(false);
                                  }}
                                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-98 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                                >
                                  <Star className="w-4 h-4 fill-white" />
                                  <span>Avaliar este Pedido</span>
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-stone-50 rounded-2xl p-8 text-center border border-stone-200 my-4">
                  <div className="w-12 h-12 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center mx-auto mb-2.5">
                    <Receipt className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-bold text-stone-800">Nenhum pedido recente</h3>
                  <p className="text-xs text-stone-500 mt-1">
                    Faça seu pedido pelo cardápio e acompanhe o status aqui em tempo real.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveNavTab('inicio')}
                    className="mt-3 px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold hover:bg-orange-700 transition cursor-pointer"
                  >
                    Ver Cardápio
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ABA 4: PERFIL, PONTOS E CUPONS */}
          {activeNavTab === 'perfil' && (
            <div className="space-y-4 py-2">
              <div className="border-b border-stone-200 pb-2 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-stone-900 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-orange-600" />
                    Meu Perfil & Fidelidade
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Conta exclusiva de <span className="font-semibold text-stone-700">{restaurante.nome}</span>
                  </p>
                </div>
                {(customerPhone || customerProfile || isCustomerAuthenticated) && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        loadCustomerOrdersList();
                        loadCustomerFidelidade();
                        loadRestaurantCoupons();
                      }}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-stone-700 hover:bg-stone-100 transition"
                      title="Atualizar dados"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleLogoutCustomer}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition border border-rose-200/60 cursor-pointer"
                      title="Sair da conta e limpar todos os dados"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sair</span>
                    </button>
                  </div>
                )}
              </div>

              {/* CARD DE FIDELIDADE & PONTOS (Visível apenas se o Programa de Pontos estiver ativado) */}
              {Boolean(restaurante?.fidelidade_ativa) && (
                <div className={`rounded-2xl p-4 text-white shadow-md space-y-3 relative overflow-hidden transition-all ${
                  isCustomerAuthenticated
                    ? 'bg-gradient-to-br from-amber-500 via-orange-500 to-orange-600'
                    : 'bg-gradient-to-br from-stone-850 via-stone-900 to-stone-950 border border-stone-750'
                }`}>
                  <div className="absolute top-0 right-0 -mt-2 -mr-2 w-24 h-24 bg-white/10 rounded-full blur-lg" />
                  
                  {isCustomerAuthenticated ? (
                    // === DESBLOQUEADO: AUTENTICADO COM SENHA ===
                    <>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
                            <Award className="w-5 h-5 text-white" />
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-amber-100 uppercase tracking-wider">
                              Clube de Vantagens
                            </p>
                            <h3 className="text-sm font-bold text-white">
                              {customerProfile?.nome || customerName || 'Cliente'}
                            </h3>
                          </div>
                        </div>
                        <span className="text-[11px] bg-white/20 px-2.5 py-0.5 rounded-full font-bold">
                          {currentFidelidadePoints >= 500
                            ? 'Nível Ouro 👑'
                            : currentFidelidadePoints >= 200
                            ? 'Nível Prata ⭐'
                            : 'Nível Bronze 🥉'}
                        </span>
                      </div>

                      <div className="bg-black/15 backdrop-blur-xs rounded-xl p-3 flex items-center justify-between">
                        <div>
                          <p className="text-[11px] text-amber-100">Seu saldo de pontos</p>
                          <p className="text-2xl font-black text-white tracking-tight">
                            {currentFidelidadePoints}{' '}
                            <span className="text-xs font-normal text-amber-200">pontos</span>
                          </p>
                        </div>
                        <div className="text-right text-[10px] text-amber-100 max-w-[140px] leading-tight space-y-0.5">
                          <p className="font-semibold">
                            Ganhe {Number(restaurante?.pontos_por_real ?? 1)} {Number(restaurante?.pontos_por_real ?? 1) === 1 ? 'ponto' : 'pontos'} a cada R$ 1,00 gasto
                          </p>
                          {Number(restaurante?.pontos_boas_vindas ?? 0) > 0 && (
                            <p className="text-[9px] text-amber-200 font-medium">
                              +{restaurante?.pontos_boas_vindas} pts no 1º pedido
                            </p>
                          )}
                        </div>
                      </div>

                      {restaurante?.regras_fidelidade && (
                        <div className="bg-black/20 backdrop-blur-xs rounded-xl p-3 border border-white/10 text-[11px] text-amber-100 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                            <span>Regras do Programa</span>
                          </div>
                          <p className="text-amber-100/90 leading-relaxed whitespace-pre-line text-[11px]">
                            {restaurante.regras_fidelidade}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsRewardsModalOpen(true)}
                          className="py-2 px-3 rounded-xl bg-white text-orange-700 font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs hover:bg-amber-50 transition cursor-pointer"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          <span>Ver Recompensas</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadCustomerPontosHistory();
                            setIsHistoryModalOpen(true);
                          }}
                          className="py-2 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Extrato de Pontos</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    // === BLOQUEADO: EXIGE AUTENTICAÇÃO COM SENHA PARA VER E RESGATAR PONTOS ===
                    <>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                            <Lock className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-amber-400 uppercase tracking-wider">
                              Clube de Vantagens
                            </p>
                            <h3 className="text-sm font-bold text-white">
                              {customerProfile?.nome || customerName || 'Área Protegida'}
                            </h3>
                          </div>
                        </div>
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Exige Senha
                        </span>
                      </div>

                      <div className="bg-black/40 rounded-xl p-3.5 border border-stone-800 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[11px] text-stone-400">Saldo de pontos</p>
                          <p className="text-xl font-mono font-bold text-amber-400/90 tracking-widest flex items-center gap-1.5">
                            <span>••••</span>
                            <span className="text-xs font-sans font-normal text-stone-400">pontos</span>
                          </p>
                        </div>
                        <div className="text-right text-[11px] text-stone-300 max-w-[170px] leading-tight">
                          <span>Acesse com sua senha para desbloquear seu saldo, ver extrato e resgatar.</span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        {Boolean(customerProfile?.has_password || customerProfile?.hasPassword) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordError(null);
                              setPasswordSuccess(null);
                              setPasswordInput('');
                              setIsLoginPasswordModalOpen(true);
                            }}
                            className="w-full py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                          >
                            <KeyRound className="w-4 h-4" />
                            <span>Entrar com Senha para Ver Pontos</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordError(null);
                                setPasswordSuccess(null);
                                setPasswordInput('');
                                setPasswordConfirmInput('');
                                setIsCreatePasswordModalOpen(true);
                              }}
                              className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                            >
                              <Lock className="w-4 h-4" />
                              <span>Criar Senha para Acessar Pontos</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordError(null);
                                setPasswordSuccess(null);
                                setPasswordInput('');
                                setIsLoginPasswordModalOpen(true);
                              }}
                              className="py-2.5 px-3 rounded-xl bg-stone-750 hover:bg-stone-700 text-stone-200 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <KeyRound className="w-4 h-4" />
                              <span>Já tenho senha</span>
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* CUPONS DE DESCONTO DISPONÍVEIS */}
              <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wide flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-orange-600" />
                    Cupons Disponíveis
                  </h3>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    {availableCoupons.length} Ativos
                  </span>
                </div>

                {availableCoupons.length > 0 ? (
                  <div className="space-y-2">
                    {availableCoupons.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl border border-dashed border-orange-200 bg-orange-50/40 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-orange-950 font-mono tracking-wider">
                              {c.codigo}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">
                              {c.tipo_desconto === 'porcentagem'
                                ? `${c.valor_desconto}% OFF`
                                : `R$ ${Number(c.valor_desconto).toFixed(2)} OFF`}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500 truncate mt-0.5">
                            {c.descricao || (c.valor_minimo_pedido ? `Pedido mín. R$ ${Number(c.valor_minimo_pedido).toFixed(2)}` : 'Válido em todos os itens')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCouponInput(c.codigo);
                            handleApplyCoupon(c.codigo);
                            if (cart.length > 0) {
                              setCartStep('coupons');
                            } else {
                              setCartStep('items');
                            }
                            setIsCartOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs transition cursor-pointer flex-shrink-0"
                        >
                          Usar
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-stone-50 text-center text-xs text-stone-500 border border-stone-200/80">
                    Nenhum cupom público no momento. Fique atento às nossas promoções!
                  </div>
                )}
              </div>

              {/* DADOS DO CLIENTE & ENDEREÇO */}
              <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wide">
                    Dados Cadastrais & Entrega
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditProfileName(customerProfile?.nome || customerName || '');
                      setEditProfileCpf(customerProfile?.documento || '');
                      setEditProfileEmail(customerProfile?.email || '');
                      setIsEditProfileModalOpen(true);
                    }}
                    className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                </div>

                <div className="text-xs space-y-1.5 text-stone-600 bg-stone-50 p-3 rounded-xl border border-stone-200/80">
                  <p><span className="font-semibold text-stone-800">Nome:</span> {customerProfile?.nome || customerName || 'Não informado'}</p>
                  <p><span className="font-semibold text-stone-800">WhatsApp:</span> {customerPhone || 'Não informado'}</p>
                  {customerProfile?.documento && (
                    <p><span className="font-semibold text-stone-800">CPF:</span> {customerProfile.documento}</p>
                  )}
                  {customerProfile?.email && (
                    <p><span className="font-semibold text-stone-800">E-mail:</span> {customerProfile.email}</p>
                  )}
                  <div className="pt-1.5 border-t border-stone-200">
                    <p>
                      <span className="font-semibold text-stone-800">Endereço Principal:</span>{' '}
                      {customerAddress
                        ? `${customerAddress.rua}, ${customerAddress.numero} - ${customerAddress.bairro}, ${customerAddress.cidade}`
                        : 'Nenhum endereço salvo'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAddressModal}
                  className="w-full py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-orange-50 hover:text-orange-700 text-stone-700 text-xs font-bold border border-stone-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-orange-600" />
                  <span>Gerenciar Endereço de Entrega</span>
                </button>
              </div>

              {/* CARD DE PROTEÇÃO DA CONTA / SENHA */}
              <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wide flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Segurança da Conta
                  </h3>
                  {isCustomerAuthenticated && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      Protegida
                    </span>
                  )}
                </div>

                {!isCustomerAuthenticated ? (
                  <div className="bg-stone-50 rounded-xl p-3.5 border border-stone-200/80 space-y-2.5">
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Você pode fazer pedidos livremente sem senha! Caso queira proteger seu histórico de pedidos, acumular cupons e pontos com segurança, cadastre uma senha de acesso para este restaurante.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordError(null);
                          setPasswordSuccess(null);
                          setPasswordInput('');
                          setPasswordConfirmInput('');
                          setIsCreatePasswordModalOpen(true);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Criar Senha</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordError(null);
                          setPasswordSuccess(null);
                          setPasswordInput('');
                          setIsLoginPasswordModalOpen(true);
                        }}
                        className="py-2 px-3 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Entrar com Senha</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between bg-emerald-50/60 p-3 rounded-xl border border-emerald-200 text-xs">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Sua conta neste restaurante está protegida</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogoutCustomer}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 text-xs font-bold border border-rose-200/80 transition shadow-2xs active:scale-95 cursor-pointer"
                      title="Sair da conta e limpar todos os dados"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sair</span>
                    </button>
                  </div>
                )}
              </div>

              {/* INFORMAÇÕES DO RESTAURANTE */}
              <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-2">
                <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wide">
                  Sobre {restaurante.nome}
                </h3>
                <p className="text-xs text-stone-600">
                  {restaurante.descricao || 'Restaurante especializado com atendimento de delivery rápido.'}
                </p>
                <button
                  type="button"
                  onClick={() => setIsInfoModalOpen(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-orange-50 text-orange-700 text-xs font-bold border border-orange-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Ver Horários e Contato</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 8. BARRA FLUTUANTE DA SACOLA (QUANDO HOUVER ITENS NO CARRINHO) */}
        {cart.length > 0 && !isCartOpen && (
          <div className="fixed bottom-16 left-0 right-0 z-40 p-3 max-w-xl mx-auto pointer-events-none">
            <div className="bg-orange-600 text-white rounded-2xl shadow-xl p-3 flex items-center justify-between gap-3 pointer-events-auto border border-orange-500/50 animate-in slide-in-from-bottom-2 duration-200">
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-white text-orange-600 flex items-center justify-center font-bold shadow-xs">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-stone-900 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white shadow">
                    {cart.reduce((acc, i) => acc + i.quantity, 0)}
                  </span>
                </div>
                <div>
                  <p className="text-[11px] text-orange-100">Total do pedido</p>
                  <p className="text-sm font-bold text-white">R$ {cartTotal.toFixed(2)}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCartStep('items');
                  setIsCartOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-orange-50 text-orange-700 font-bold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
              >
                <span>Ver Pedido</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* 9. BARRA INFERIOR FIXA MOBILE (COMO NA PRIMEIRA IMAGEM: Início, Promoções, Pedidos, Perfil) */}
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-2xl py-2 px-3 max-w-xl mx-auto">
          <div className="grid grid-cols-4 gap-1 text-center">
            {/* 1. Início */}
            <button
              type="button"
              onClick={() => {
                setActiveNavTab('inicio');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
                activeNavTab === 'inicio' ? 'text-orange-600' : 'text-stone-400 hover:text-stone-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  activeNavTab === 'inicio' ? 'bg-orange-50 text-orange-600' : ''
                }`}
              >
                <Home className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold mt-0.5">Início</span>
            </button>

            {/* 2. Promoções */}
            <button
              type="button"
              onClick={() => {
                setActiveNavTab('promocoes');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
                activeNavTab === 'promocoes' ? 'text-orange-600' : 'text-stone-400 hover:text-stone-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  activeNavTab === 'promocoes' ? 'bg-orange-50 text-orange-600' : ''
                }`}
              >
                <Gift className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold mt-0.5">Promoções</span>
            </button>

            {/* 3. Pedidos */}
            <button
              type="button"
              onClick={() => {
                setActiveNavTab('pedidos');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer relative ${
                activeNavTab === 'pedidos' ? 'text-orange-600' : 'text-stone-400 hover:text-stone-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  activeNavTab === 'pedidos' ? 'bg-orange-50 text-orange-600' : ''
                }`}
              >
                <Receipt className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold mt-0.5">Pedidos</span>
              {cart.length > 0 && (
                <span className="absolute top-1 right-5 w-2 h-2 rounded-full bg-orange-600" />
              )}
            </button>

            {/* 4. Perfil */}
            <button
              type="button"
              onClick={() => {
                setActiveNavTab('perfil');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
                activeNavTab === 'perfil' ? 'text-orange-600' : 'text-stone-400 hover:text-stone-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  activeNavTab === 'perfil' ? 'bg-orange-50 text-orange-600' : ''
                }`}
              >
                <User className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold mt-0.5">Perfil</span>
            </button>
          </div>
        </div>

      </div>

      {/* MODAL DE DETALHES DO PRODUTO (ADICIONAR AO CARRINHO) */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200 relative">
            {/* Botão de Fechar fixo no topo direito para nunca sumir */}
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="absolute top-3 right-3 z-30 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition shadow-md cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Conteúdo Completo Rolável (Foto, Título, Descrição, Preço, Adicionais e Observações) */}
            <div className="flex-1 overflow-y-auto">
              {/* Header com foto ou imagem */}
              <div className="relative">
                {selectedProduct.imagem_url ? (
                  <div className="h-48 sm:h-56 w-full relative bg-stone-100 overflow-hidden">
                    <img
                      src={selectedProduct.imagem_url}
                      alt={selectedProduct.nome}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  </div>
                ) : (
                  <div className="h-28 w-full bg-gradient-to-r from-stone-100 to-orange-50 flex items-center justify-center text-orange-400">
                    <Store className="w-12 h-12" />
                  </div>
                )}

                <div className="p-4 bg-white border-b border-stone-100">
                  <h3 className="text-lg font-bold text-stone-900">{selectedProduct.nome}</h3>
                  {selectedProduct.descricao && (
                    <p className="text-xs text-stone-600 mt-1">{selectedProduct.descricao}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    {selectedProduct.preco_promocional &&
                    selectedProduct.preco_promocional > 0 ? (
                      <>
                        <span className="text-base font-bold text-emerald-600">
                          R$ {selectedProduct.preco_promocional.toFixed(2)}
                        </span>
                        <span className="text-xs text-stone-400 line-through">
                          R$ {selectedProduct.preco.toFixed(2)}
                        </span>
                      </>
                    ) : (
                      <span className="text-base font-bold text-stone-900">
                        R$ {selectedProduct.preco.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Conteúdo com Grupos de Adicionais e Observação */}
              <div className="p-4 space-y-5">
                {/* Mensagem de Erro de Validação de Adicionais */}
                {productModalError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                    <span>{productModalError}</span>
                  </div>
                )}

              {/* Lista de Grupos de Adicionais */}
              {productApplicableGrupos.length > 0 && (
                <div className="space-y-4">
                  {productApplicableGrupos.map((grupo) => {
                    const grupoSelected = selectedAdicionais.filter(
                      (item) => item.grupo.id === grupo.id
                    );
                    const isRadio = grupo.maximo === 1;

                    return (
                      <div
                        key={grupo.id}
                        className="bg-stone-50 rounded-xl p-3.5 border border-stone-200/80 space-y-2.5"
                      >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-bold text-stone-900">
                                  {grupo.nome}
                                </h4>
                                {grupo.obrigatorio ? (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-100 text-orange-800 uppercase tracking-wide">
                                    Obrigatório
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-stone-500">Opcional</span>
                                )}
                              </div>
                              {grupo.descricao && (
                                <p className="text-xs text-stone-500 mt-0.5">
                                  {grupo.descricao}
                                </p>
                              )}
                            </div>
                            <span className="text-[11px] font-medium text-stone-500 whitespace-nowrap">
                              {isRadio
                                ? 'Escolha 1'
                                : `Escolha até ${grupo.maximo}`}
                            </span>
                          </div>

                          {/* Lista de Opções */}
                          <div className="space-y-1.5 pt-1">
                            {(grupo.adicionais || [])
                              .filter((a) => a.ativo !== false && a.status !== 'inativo')
                              .map((adicional) => {
                                const isSelected = selectedAdicionais.some(
                                  (item) => item.adicional.id === adicional.id
                                );

                                return (
                                  <button
                                    key={adicional.id}
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdicional(grupo, adicional, isSelected)
                                    }
                                    className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-left transition cursor-pointer ${
                                      isSelected
                                        ? 'bg-orange-50/80 border-orange-300 text-orange-950'
                                        : 'bg-white border-stone-200 text-stone-800 hover:bg-stone-100/60'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5">
                                      <div
                                        className={`w-4 h-4 rounded-${
                                          isRadio ? 'full' : 'md'
                                        } flex items-center justify-center border transition ${
                                          isSelected
                                            ? 'bg-orange-600 border-orange-600 text-white'
                                            : 'border-stone-300 bg-white'
                                        }`}
                                      >
                                        {isSelected && <Check className="w-3 h-3" />}
                                      </div>
                                      <span className="text-xs font-semibold">
                                        {adicional.nome}
                                      </span>
                                    </div>
                                    <span className="text-xs font-bold text-stone-700">
                                      {adicional.preco && adicional.preco > 0
                                        ? `+ R$ ${adicional.preco.toFixed(2)}`
                                        : 'Grátis'}
                                    </span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Observações do Item */}
              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1.5">
                  Alguma observação? (Opcional)
                </label>
                <textarea
                  value={productObservacao}
                  onChange={(e) => setProductObservacao(e.target.value)}
                  placeholder="Ex: Sem cebola, molho à parte, bem passado..."
                  rows={2}
                  maxLength={150}
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Rodapé com Seletor de Quantidade e Botão Adicionar */}
          <div className="p-4 border-t border-stone-100 bg-white flex items-center gap-3 shrink-0">
              <div className="flex items-center border border-stone-200 rounded-xl bg-stone-50 p-1">
                <button
                  type="button"
                  onClick={() => setProductQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-200 transition cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-bold text-stone-900">
                  {productQuantity}
                </span>
                <button
                  type="button"
                  onClick={() => setProductQuantity((q) => q + 1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-200 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className="flex-1 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer flex items-center justify-between"
              >
                <span>Adicionar ao Pedido</span>
                <span>R$ {modalItemTotalPrice.toFixed(2)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DO CARRINHO DE COMPRAS EM 4 ETAPAS */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] sm:max-h-[88vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200 overflow-hidden">
            {/* Header Principal do Carrinho */}
            <div className="p-4 border-b border-stone-200 flex items-center justify-between bg-stone-50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shadow-xs">
                  {cartStep === 'items' && <ShoppingBag className="w-5 h-5" />}
                  {cartStep === 'delivery' && <MapPin className="w-5 h-5" />}
                  {cartStep === 'coupons' && <Ticket className="w-5 h-5" />}
                  {cartStep === 'payment' && <CreditCard className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-bold text-base text-stone-900 leading-tight">
                    {cartStep === 'items' && 'Seu Carrinho'}
                    {cartStep === 'delivery' && 'Forma de Entrega'}
                    {cartStep === 'coupons' && 'Cupons & Recompensas'}
                    {cartStep === 'payment' && 'Revisão & Pagamento'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {cartStep === 'items' && `Etapa 1 de 4 • ${cart.reduce((a, b) => a + b.quantity, 0)} ${cart.reduce((a, b) => a + b.quantity, 0) === 1 ? 'item' : 'itens'}`}
                    {cartStep === 'delivery' && 'Etapa 2 de 4 • Selecione como e onde receber'}
                    {cartStep === 'coupons' && 'Etapa 3 de 4 • Cupons e benefícios do clube'}
                    {cartStep === 'payment' && 'Etapa 4 de 4 • Revise e confirme seu pedido'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-200 text-stone-500 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Barra de Progresso / Stepper das 4 Etapas */}
            <div className="px-4 py-2.5 bg-white border-b border-stone-200/80 shadow-2xs shrink-0">
              <div className="flex items-center justify-between max-w-md mx-auto relative px-2">
                <div className="absolute top-3.5 left-6 right-6 h-0.5 bg-stone-200 z-0" />
                <div
                  className="absolute top-3.5 left-6 h-0.5 bg-orange-600 z-0 transition-all duration-300"
                  style={{
                    width:
                      cartStep === 'items'
                        ? '0%'
                        : cartStep === 'delivery'
                        ? '33%'
                        : cartStep === 'coupons'
                        ? '66%'
                        : '88%',
                  }}
                />

                {/* 1. Itens */}
                <button
                  type="button"
                  onClick={() => setCartStep('items')}
                  className="relative z-10 flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                      cartStep === 'items'
                        ? 'bg-orange-600 text-white ring-4 ring-orange-100 shadow'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {cartStep !== 'items' ? <Check className="w-3.5 h-3.5" /> : '1'}
                  </div>
                  <span className={`text-[10px] font-bold ${cartStep === 'items' ? 'text-orange-600' : 'text-stone-600'}`}>
                    Itens
                  </span>
                </button>

                {/* 2. Entrega */}
                <button
                  type="button"
                  onClick={() => {
                    if (cart.length > 0) setCartStep('delivery');
                  }}
                  className="relative z-10 flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                      cartStep === 'delivery'
                        ? 'bg-orange-600 text-white ring-4 ring-orange-100 shadow'
                        : cartStep === 'coupons' || cartStep === 'payment'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    {cartStep === 'coupons' || cartStep === 'payment' ? <Check className="w-3.5 h-3.5" /> : '2'}
                  </div>
                  <span className={`text-[10px] font-bold ${cartStep === 'delivery' ? 'text-orange-600' : 'text-stone-600'}`}>
                    Entrega
                  </span>
                </button>

                {/* 3. Cupons */}
                <button
                  type="button"
                  onClick={handleContinueToCoupons}
                  className="relative z-10 flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                      cartStep === 'coupons'
                        ? 'bg-orange-600 text-white ring-4 ring-orange-100 shadow'
                        : cartStep === 'payment'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    {cartStep === 'payment' ? <Check className="w-3.5 h-3.5" /> : '3'}
                  </div>
                  <span className={`text-[10px] font-bold ${cartStep === 'coupons' ? 'text-orange-600' : 'text-stone-600'}`}>
                    Cupons
                  </span>
                </button>

                {/* 4. Pagamento */}
                <button
                  type="button"
                  onClick={() => {
                    if (cart.length > 0) setCartStep('payment');
                  }}
                  className="relative z-10 flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                      cartStep === 'payment'
                        ? 'bg-orange-600 text-white ring-4 ring-orange-100 shadow'
                        : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    4
                  </div>
                  <span className={`text-[10px] font-bold ${cartStep === 'payment' ? 'text-orange-600' : 'text-stone-600'}`}>
                    Pagamento
                  </span>
                </button>
              </div>
            </div>

            {/* CORPO DO CHECKOUT DE ACORDO COM A ETAPA */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">

              {/* ETAPA 1: SOMENTE OS ITENS ADICIONADOS */}
              {cartStep === 'items' && (
                <div className="space-y-3">
                  {cart.length === 0 ? (
                    <div className="py-16 text-center text-stone-500 space-y-3">
                      <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center text-stone-400 mx-auto">
                        <ShoppingBag className="w-8 h-8" />
                      </div>
                      <p className="text-sm font-semibold text-stone-700">Seu carrinho está vazio</p>
                      <p className="text-xs text-stone-400 max-w-xs mx-auto">
                        Adicione itens deliciosos do cardápio para fazer o seu pedido.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsCartOpen(false)}
                        className="mt-3 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition"
                      >
                        Explorar Cardápio
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between pb-1">
                        <span className="text-xs font-bold text-stone-700 uppercase tracking-wide">
                          Itens Adicionados ({cart.reduce((a, b) => a + b.quantity, 0)})
                        </span>
                        <button
                          type="button"
                          onClick={handleClearCart}
                          className="text-xs text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          Limpar carrinho
                        </button>
                      </div>

                      {cart.map((item) => (
                        <div
                          key={item.cartItemId}
                          className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/80 space-y-2.5 shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-stone-900 leading-snug">
                                {item.produto.nome}
                              </p>
                              <p className="text-xs font-semibold text-stone-500 mt-0.5">
                                R$ {item.unitPrice.toFixed(2)} cada
                              </p>
                            </div>
                            <p className="text-sm font-bold text-stone-900 shrink-0">
                              R$ {item.totalPrice.toFixed(2)}
                            </p>
                          </div>

                          {/* Adicionais selecionados */}
                          {item.selectedAdicionais.length > 0 && (
                            <div className="text-[11px] text-stone-600 bg-white p-2 rounded-xl border border-stone-200/60 space-y-0.5">
                              <span className="font-semibold text-stone-700">Adicionais:</span>
                              {item.selectedAdicionais.map((a, idx) => (
                                <div key={idx} className="flex justify-between text-stone-500">
                                  <span>• {a.adicional.nome}</span>
                                  {a.adicional.preco > 0 && (
                                    <span>+ R$ {a.adicional.preco.toFixed(2)}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Observação */}
                          {item.observacao && (
                            <p className="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200/60">
                              <span className="font-semibold">Obs:</span> {item.observacao}
                            </p>
                          )}

                          {/* Controle de Quantidade e Exclusão */}
                          <div className="flex items-center justify-between pt-1 border-t border-stone-200/60">
                            <button
                              type="button"
                              onClick={() => handleRemoveFromCart(item.cartItemId)}
                              className="text-[11px] text-stone-400 hover:text-rose-600 font-semibold cursor-pointer transition"
                            >
                              Remover item
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(item.cartItemId, -1)}
                                className="w-7 h-7 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center transition cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-xs font-bold text-stone-900 px-1.5 min-w-[20px] text-center">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(item.cartItemId, 1)}
                                className="w-7 h-7 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center transition cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Validação de Pedido Mínimo */}
                      {pedidoMinimo > 0 && !isMinOrderSatisfied && (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                          Faltam <strong>R$ {(pedidoMinimo - cartSubtotal).toFixed(2)}</strong> para
                          atingir o pedido mínimo de R$ {pedidoMinimo.toFixed(2)}.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ETAPA 2: MODALIDADE (DELIVERY, RETIRADA OU MESA) E ENDEREÇO */}
              {cartStep === 'delivery' && (
                <div className="space-y-4">
                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  {/* Identificação do cliente no início da etapa Entrega */}
                  <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between border-b border-stone-200/60 pb-2">
                      <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                        <User className="w-4 h-4 text-orange-600" />
                        Seus Dados de Contato
                      </span>
                      {(isCheckingCustomerPhone || customerPhoneStatus === 'checking') && (
                        <span className="text-[10px] text-orange-600 font-medium flex items-center gap-1 animate-pulse">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Consultando conta...
                        </span>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Seu WhatsApp / Celular *
                      </label>
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => {
                          const formatted = formatPhoneNumber(e.target.value);
                          const normalizePhone = (value: string) => {
                            const digits = cleanPhoneNumber(value);
                            return digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
                          };
                          const previousPhone = normalizePhone(customerPhone);
                          const nextPhone = normalizePhone(formatted);

                          // Não manter nome/endereço de outra conta quando o telefone for trocado.
                          if (previousPhone !== nextPhone) {
                            setCustomerProfile(null);
                            setCustomerName('');
                            setIsCustomerNameLocked(false);
                            setCustomerAddress(null);
                            setAddressStreet('');
                            setAddressNumber('');
                            setAddressBairro('');
                            setAddressCity('');
                            setAddressComplement('');
                            setAddressCep('');
                            setAppliedCoupon(null);
                            setCouponInput('');
                            setCouponValidationMsg(null);
                            setAvailableCoupons([]);
                            setIsLoadingCoupons(false);
                            couponFetchRequestRef.current += 1;
                            try {
                              localStorage.removeItem('public_customer_name');
                              if (restaurante?.id) {
                                localStorage.removeItem(`public_delivery_customer_address_${restaurante.id}`);
                              }
                            } catch {}
                          }

                          const phoneValidation = validateBrazilianPhone(formatted);
                          setCustomerPhoneStatus(phoneValidation.isValid ? 'checking' : 'idle');
                          setCustomerPhone(formatted);
                          setCheckoutError(null);
                          try { localStorage.setItem('public_customer_phone', formatted); } catch {}
                        }}
                        placeholder="(00) 00000-0000"
                        className="w-full p-3 bg-white border border-stone-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      />

                      {customerPhoneStatus === 'found' && (
                        <div className="mt-1.5 p-2 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[11px] text-emerald-800 flex items-center gap-1.5 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Conta localizada! Seus dados e endereço salvos foram carregados.</span>
                        </div>
                      )}
                      {customerPhoneStatus === 'new' && (
                        <div className="mt-1.5 p-2 rounded-xl bg-sky-50 border border-sky-200/80 text-[11px] text-sky-800 flex items-center gap-1.5 font-medium">
                          <User className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          <span>Não encontramos uma conta com este número. Informe seu nome completo.</span>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-bold text-stone-700">
                          Seu Nome Completo *
                        </label>
                        {isCustomerNameLocked && (
                          <span className="text-[10px] text-stone-500 font-medium flex items-center gap-1">
                            <Lock className="w-3 h-3 text-stone-400" />
                            Vinculado à conta
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          readOnly={isCustomerNameLocked}
                          value={customerName}
                          onChange={(e) => {
                            if (isCustomerNameLocked) return;
                            setCustomerName(e.target.value);
                            setCheckoutError(null);
                            try { localStorage.setItem('public_customer_name', e.target.value); } catch {}
                          }}
                          placeholder="Ex: Alexandre Silva"
                          className={`w-full p-3 rounded-xl text-sm font-semibold focus:outline-none transition ${
                            isCustomerNameLocked
                              ? 'bg-stone-100 border border-stone-200 text-stone-700 cursor-not-allowed select-none pr-9'
                              : 'bg-white border border-stone-200 text-stone-900 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500'
                          }`}
                        />
                        {isCustomerNameLocked && (
                          <div
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400"
                            title="Nome vinculado ao telefone informado."
                          >
                            <Lock className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] text-stone-500 mt-1">
                        {isCustomerNameLocked
                          ? 'Nome vinculado a este telefone. Para usar outra conta, informe outro número.'
                          : 'Seus dados serão salvos automaticamente ao fazer o pedido.'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-stone-900">Como deseja receber seu pedido?</h4>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Selecione a modalidade de atendimento para este pedido.
                    </p>
                  </div>

                  {/* Seletor de Modalidade */}
                  <div
                    className={`grid gap-2 ${
                      availableDeliveryTypes.length === 1
                        ? 'grid-cols-1'
                        : availableDeliveryTypes.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                    }`}
                  >
                    {availableDeliveryTypes.includes('delivery') && (
                      <button
                        type="button"
                        onClick={() => setDeliveryType('delivery')}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          deliveryType === 'delivery'
                            ? 'bg-orange-50 border-orange-500 text-orange-950 font-bold shadow-xs'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <MapPin className="w-5 h-5 text-orange-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">Entrega</p>
                          <p className="text-[10px] text-stone-500 truncate">Em seu endereço</p>
                        </div>
                      </button>
                    )}

                    {availableDeliveryTypes.includes('retirada') && (
                      <button
                        type="button"
                        onClick={() => setDeliveryType('retirada')}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          deliveryType === 'retirada'
                            ? 'bg-orange-50 border-orange-500 text-orange-950 font-bold shadow-xs'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <Store className="w-5 h-5 text-orange-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">Retirada</p>
                          <p className="text-[10px] text-stone-500 truncate">No Balcão</p>
                        </div>
                      </button>
                    )}

                    {availableDeliveryTypes.includes('mesa') && (
                      <button
                        type="button"
                        onClick={() => setDeliveryType('mesa')}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          deliveryType === 'mesa'
                            ? 'bg-orange-50 border-orange-500 text-orange-950 font-bold shadow-xs'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <UtensilsCrossed className="w-5 h-5 text-orange-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">Mesa</p>
                          <p className="text-[10px] text-stone-500 truncate">No Local</p>
                        </div>
                      </button>
                    )}
                  </div>

                  {/* Detalhes para Entrega (Delivery) */}
                  {deliveryType === 'delivery' && (
                    <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200/90 space-y-3">
                      <div className="flex items-center justify-between border-b border-stone-200/60 pb-2">
                        <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-orange-600" />
                          Endereço de Entrega
                        </span>
                        {customerAddress && isAddressValid(customerAddress) && (
                          <button
                            type="button"
                            onClick={handleOpenAddressModal}
                            className="text-xs font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                          >
                            Alterar
                          </button>
                        )}
                      </div>

                      {customerAddress && isAddressValid(customerAddress) ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-bold text-stone-900">
                            {customerAddress.rua}, {customerAddress.numero}
                          </p>
                          <p className="text-xs text-stone-600">
                            {customerAddress.bairro}, {customerAddress.cidade} - {customerAddress.estado}
                          </p>
                          {customerAddress.complemento && (
                            <p className="text-[11px] text-stone-500">
                              <span className="font-semibold">Complemento:</span> {customerAddress.complemento}
                            </p>
                          )}
                          {customerAddress.referencia && (
                            <p className="text-[11px] text-stone-500">
                              <span className="font-semibold">Ponto de Referência:</span> {customerAddress.referencia}
                            </p>
                          )}

                          {/* Informações da Taxa de Entrega / Distância */}
                          <div className="pt-2 border-t border-stone-200/60">
                            {restaurante.usar_taxa_distancia ? (
                              isCalculatingDistance ? (
                                <p className="text-xs text-stone-400 flex items-center gap-1.5">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  Calculando frete por distância...
                                </p>
                              ) : distanceBlockReason ? (
                                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                                  ⚠️ {distanceBlockReason}
                                </div>
                              ) : distanceKm !== null ? (
                                <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                                  🛵 {distanceKm} km de distância • Taxa de entrega: {cartDeliveryFee > 0 ? `R$ ${cartDeliveryFee.toFixed(2)}` : 'Grátis'}
                                </p>
                              ) : (
                                <p className="text-xs text-stone-600">
                                  Taxa de entrega: {cartDeliveryFee > 0 ? `R$ ${cartDeliveryFee.toFixed(2)}` : 'Grátis'}
                                </p>
                              )
                            ) : (
                              <p className="text-xs font-bold text-stone-800">
                                Taxa de entrega: {cartDeliveryFee > 0 ? `R$ ${cartDeliveryFee.toFixed(2)}` : 'Grátis'}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2.5 py-1 text-center">
                          <p className="text-xs text-stone-600">
                            Você ainda não cadastrou o endereço onde deseja receber seu pedido.
                          </p>
                          <button
                            type="button"
                            onClick={handleOpenAddressModal}
                            className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center justify-center gap-2"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>+ Cadastrar Endereço de Entrega</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Detalhes para Atendimento em Mesa */}
                  {deliveryType === 'mesa' && (
                    <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
                      <div className="flex items-center gap-2 text-stone-900 font-bold text-xs">
                        <UtensilsCrossed className="w-4 h-4 text-orange-600" />
                        <span>Consumo no Local (Mesa)</span>
                      </div>
                      <p className="text-xs text-stone-500">
                        Informe o número da sua mesa ou o salão onde você está sentado:
                      </p>
                      <div>
                        <input
                          type="text"
                          value={tableNumber}
                          onChange={(e) => setTableNumber(e.target.value)}
                          placeholder="Ex: Mesa 04, Salão 2..."
                          className="w-full p-3 bg-white border border-stone-300 rounded-xl text-xs sm:text-sm font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                        />
                      </div>
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        ✓ Taxa de entrega isenta para consumo no local.
                      </p>
                    </div>
                  )}

                  {/* Detalhes para Retirada no Balcão */}
                  {deliveryType === 'retirada' && (
                    <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2.5">
                      <div className="flex items-center gap-2 text-stone-900 font-bold text-xs">
                        <Store className="w-4 h-4 text-orange-600" />
                        <span>Retirada Presencial no Balcão</span>
                      </div>
                      <p className="text-xs text-stone-600">
                        Seu pedido será preparado e você poderá retirá-lo pessoalmente no seguinte endereço:
                      </p>
                      <p className="text-xs font-bold text-stone-800 bg-white p-2.5 rounded-xl border border-stone-200">
                        {[restaurante.endereco, restaurante.numero, restaurante.bairro, restaurante.cidade].filter(Boolean).join(', ') || 'Endereço informado no restaurante'}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        ✓ Sem cobrança de taxa de entrega.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ETAPA 3: CUPONS DE DESCONTO & RECOMPENSAS RESGATADAS */}
              {cartStep === 'coupons' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-stone-900">Cupons & Recompensas</h4>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Aplique cupons de desconto ou utilize recompensas que você resgatou com seus pontos.
                    </p>
                  </div>

                  {/* 1. SEÇÃO DE RECOMPENSAS RESGATADAS DO CLIENTE */}
                  {redeemedRewards.length > 0 && (
                    <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50/50 rounded-2xl border border-amber-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Award className="w-4 h-4 text-orange-600" />
                          <h5 className="text-xs font-bold text-amber-950 uppercase tracking-wide">
                            Suas Recompensas Resgatadas
                          </h5>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          {redeemedRewards.length} disponível{redeemedRewards.length > 1 ? 'is' : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800/80 leading-snug">
                        Selecione se deseja aplicar sua recompensa agora. Ela continuará salva na sua conta até você utilizá-la em um pedido.
                      </p>

                      <div className="space-y-2">
                        {redeemedRewards.map((reward) => {
                          const isApplied = appliedReward?.recompensa.id === reward.id;
                          return (
                            <div
                              key={reward.id}
                              className={`p-3 rounded-xl border transition flex items-center justify-between gap-2.5 ${
                                isApplied
                                  ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                                  : 'bg-white/80 border-amber-200 hover:border-amber-300'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                  <span className="text-xs font-bold text-stone-900 truncate">
                                    {reward.titulo}
                                  </span>
                                  {isApplied && (
                                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                      Aplicado ✓
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-500 mt-0.5">
                                  {reward.tipo === 'frete_gratis'
                                    ? 'Benefício: Frete Grátis na entrega'
                                    : reward.tipo === 'desconto_porcentagem'
                                    ? `Benefício: ${reward.valor_desconto}% de desconto`
                                    : `Benefício: R$ ${Number(reward.valor_desconto || 0).toFixed(2)} de desconto`}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleToggleRedeemedReward(reward)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                                  isApplied
                                    ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                                    : 'bg-orange-600 hover:bg-orange-700 text-white shadow-xs'
                                }`}
                              >
                                {isApplied ? 'Remover' : 'Usar neste pedido'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 2. CAMPO PARA DIGITAR CUPOM MANUALMENTE */}
                  <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200/90 space-y-3">
                    <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                      <Ticket className="w-4 h-4 text-orange-600" />
                      Digitar Cupom de Desconto
                    </span>

                    {appliedCoupon ? (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>{appliedCoupon.cupom.codigo}</span>
                          <span className="text-[11px] text-emerald-700 font-semibold">
                            (- R$ {appliedCoupon.discountAmount.toFixed(2)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveCoupon}
                          className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={couponInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                            placeholder="Ex: PROMO10"
                            className="flex-1 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold uppercase text-stone-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                          />
                          <button
                            type="button"
                            disabled={isValidatingCoupon || !couponInput.trim()}
                            onClick={() => handleApplyCoupon()}
                            className="px-4 py-2 bg-stone-800 hover:bg-stone-900 disabled:bg-stone-200 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                          >
                            {isValidatingCoupon ? 'Validando...' : 'Aplicar'}
                          </button>
                        </div>
                        {couponValidationMsg && (
                          <p
                            className={`text-xs ${
                              couponValidationMsg.type === 'success'
                                ? 'text-emerald-600 font-semibold'
                                : 'text-rose-600 font-medium'
                            }`}
                          >
                            {couponValidationMsg.text}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. LISTA DE CUPONS PÚBLICOS DISPONÍVEIS */}
                  {availableCoupons.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-stone-700 uppercase tracking-wide">
                        Cupons disponíveis para você
                      </p>
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                        {availableCoupons.map((c) => {
                          const isPercent = c.tipo_desconto === 'porcentagem';
                          const minVal = Number(c.valor_minimo_pedido || 0);
                          const isCurrentlyApplied = appliedCoupon?.cupom.id === c.id;
                          return (
                            <div
                              key={c.id}
                              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 transition ${
                                isCurrentlyApplied
                                  ? 'bg-emerald-50 border-emerald-300'
                                  : 'bg-stone-50 border-stone-200 hover:bg-orange-50/40'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-black text-stone-900 tracking-wider">
                                    {c.codigo}
                                  </span>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">
                                    {isPercent ? `${c.valor_desconto}% OFF` : `R$ ${Number(c.valor_desconto).toFixed(2)} OFF`}
                                  </span>
                                </div>
                                <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                                  {c.descricao || (minVal > 0 ? `Pedido mín. R$ ${minVal.toFixed(2)}` : 'Válido em todos os pedidos')}
                                </p>
                              </div>

                              <button
                                type="button"
                                disabled={isCurrentlyApplied || isValidatingCoupon}
                                onClick={() => handleApplyCoupon(c.codigo)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 ${
                                  isCurrentlyApplied
                                    ? 'bg-emerald-600 text-white opacity-80 cursor-default'
                                    : 'bg-orange-600 hover:bg-orange-700 text-white'
                                }`}
                              >
                                {isCurrentlyApplied ? 'Aplicado' : 'Usar'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!isLoadingCoupons && availableCoupons.length === 0 && (
                    <div className="p-4 rounded-2xl bg-stone-50 border border-dashed border-stone-300 text-center">
                      <Ticket className="w-6 h-6 text-stone-400 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-stone-700">Nenhum cupom disponível para esta conta no momento.</p>
                      <p className="text-[11px] text-stone-500 mt-1">Você ainda pode digitar um código de cupom, caso tenha recebido algum.</p>
                    </div>
                  )}
                </div>
              )}

              {/* ETAPA 4: REVISÃO & PAGAMENTO */}
              {cartStep === 'payment' && (
                <div className="space-y-4">
                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  {/* Identificação do Cliente */}
                  <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
                    <div className="flex items-center justify-between border-b border-stone-200/60 pb-2">
                      <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-orange-600" />
                        Seus Dados de Contato
                      </span>
                      <button
                        type="button"
                        onClick={() => setCartStep('delivery')}
                        className="text-xs font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                      >
                        Alterar
                      </button>
                    </div>
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold text-stone-900">{customerName || 'Nome não informado'}</p>
                      <p className="text-stone-500">{customerPhone || 'Telefone não informado'}</p>
                    </div>
                  </div>

                  {/* Resumo da Modalidade e Endereço */}
                  <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1.5">
                    <div className="flex items-center justify-between border-b border-stone-200/60 pb-1.5">
                      <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                        {deliveryType === 'delivery' ? (
                          <>
                            <MapPin className="w-3.5 h-3.5 text-orange-600" />
                            Entrega (Delivery)
                          </>
                        ) : deliveryType === 'mesa' ? (
                          <>
                            <UtensilsCrossed className="w-3.5 h-3.5 text-orange-600" />
                            Consumo na Mesa
                          </>
                        ) : (
                          <>
                            <Store className="w-3.5 h-3.5 text-orange-600" />
                            Retirada no Balcão
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCartStep('delivery')}
                        className="text-xs font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                      >
                        Alterar
                      </button>
                    </div>

                    {deliveryType === 'delivery' ? (
                      customerAddress ? (
                        <p className="text-xs text-stone-600">
                          {customerAddress.rua}, {customerAddress.numero} - {customerAddress.bairro}, {customerAddress.cidade}
                          {customerAddress.complemento ? ` (${customerAddress.complemento})` : ''}
                        </p>
                      ) : (
                        <p className="text-xs text-rose-600 font-semibold">Endereço não informado.</p>
                      )
                    ) : deliveryType === 'mesa' ? (
                      <p className="text-xs text-stone-700 font-semibold">
                        {tableNumber.trim() ? `Identificação: ${tableNumber.trim()}` : 'Mesa não informada'}
                      </p>
                    ) : (
                      <p className="text-xs text-stone-600">
                        Retirada presencial no restaurante.
                      </p>
                    )}
                  </div>

                  {/* Formas de pagamento: opções na entrega + Pix online */}
                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-bold text-stone-800">
                      Escolha a Forma de Pagamento
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {restaurante.aceita_pix !== false && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('pix')}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                            paymentMethod === 'pix'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                              : 'bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          <QrCode className="w-4 h-4 text-emerald-600" />
                          <span className="text-xs">Pix na entrega</span>
                        </button>
                      )}

                      {restaurante.aceita_cartao_credito !== false && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('cartao_credito')}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                            paymentMethod === 'cartao_credito'
                              ? 'bg-purple-50 border-purple-500 text-purple-950 font-bold'
                              : 'bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          <CreditCard className="w-4 h-4 text-purple-600" />
                          <span className="text-xs">Crédito na entrega</span>
                        </button>
                      )}

                      {restaurante.aceita_cartao_debito !== false && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('cartao_debito')}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                            paymentMethod === 'cartao_debito'
                              ? 'bg-blue-50 border-blue-500 text-blue-950 font-bold'
                              : 'bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          <CreditCard className="w-4 h-4 text-blue-600" />
                          <span className="text-xs">Débito na entrega</span>
                        </button>
                      )}

                      {isMercadoPagoConnected && (
                        <button
                          type="button"
                          disabled={Boolean(appliedReward)}
                          title={
                            appliedReward
                              ? 'Remova a recompensa de fidelidade para usar o Pix online.'
                              : 'Gere um QR Code Pix nesta tela e aguarde a confirmação.'
                          }
                          onClick={() => setPaymentMethod('mercado_pago_online')}
                          className={`col-span-2 p-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                            paymentMethod === 'mercado_pago_online'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                              : 'bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          <Wallet className="w-4 h-4 text-emerald-600" />
                          <span className="text-xs">Pix online (Mercado Pago)</span>
                        </button>
                      )}

                      {restaurante.aceita_dinheiro !== false && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('dinheiro')}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                            paymentMethod === 'dinheiro'
                              ? 'bg-amber-50 border-amber-500 text-amber-950 font-bold'
                              : 'bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          <DollarSign className="w-4 h-4 text-amber-600" />
                          <span className="text-xs">Dinheiro na entrega</span>
                        </button>
                      )}
                    </div>

                    {paymentMethod === 'mercado_pago_online' && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl p-2.5">
                        O QR Code Pix será gerado nesta tela. O pedido só será enviado ao restaurante após a confirmação do pagamento.
                      </p>
                    )}

                    {paymentMethod === 'dinheiro' && (
                      <div className="pt-1">
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Precisa de troco para quanto? (Opcional)
                        </label>
                        <input
                          type="text"
                          value={changeFor}
                          onChange={(e) => setChangeFor(e.target.value)}
                          placeholder="Ex: 50,00 ou 100,00"
                          className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                        />
                      </div>
                    )}
                  </div>

                  {/* Observações do Pedido */}
                  <div>
                    <label className="block text-xs font-bold text-stone-800 mb-1">
                      Observações do Pedido (Opcional)
                    </label>
                    <textarea
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Ex: Tocar o interfone 203, retirar cebola do lanche..."
                      rows={2}
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                </div>
              )}

            </div>

            {/* RODAPÉ FIXO DO MODAL COM RESUMO E BOTÕES DE NAVEGAÇÃO */}
            <div className="p-4 border-t border-stone-200 bg-stone-50 shrink-0 space-y-3">
              {/* Linhas de Valores */}
              <div className="space-y-1 text-xs text-stone-600">
                <div className="flex justify-between">
                  <span>Subtotal ({cart.reduce((a, b) => a + b.quantity, 0)} itens):</span>
                  <span className="font-semibold text-stone-800">R$ {cartSubtotal.toFixed(2)}</span>
                </div>

                {appliedCoupon && (
                  <div className="flex justify-between text-emerald-600 font-semibold">
                    <span>Desconto Cupom ({appliedCoupon.cupom.codigo}):</span>
                    <span>- R$ {appliedCoupon.discountAmount.toFixed(2)}</span>
                  </div>
                )}

                {appliedReward && rewardDiscount > 0 && (
                  <div className="flex justify-between text-orange-600 font-semibold">
                    <span className="flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Recompensa ({appliedReward.recompensa.titulo}):
                    </span>
                    <span>- R$ {rewardDiscount.toFixed(2)}</span>
                  </div>
                )}

                {cartStep !== 'items' && (
                  <div className="flex justify-between">
                    <span>Taxa de Entrega:</span>
                    <span className="font-semibold text-stone-800">
                      {appliedReward?.recompensa.tipo === 'frete_gratis'
                        ? 'Grátis (Recompensa)'
                        : deliveryType === 'delivery'
                        ? cartDeliveryFee > 0
                          ? `R$ ${cartDeliveryFee.toFixed(2)}`
                          : 'Grátis'
                        : deliveryType === 'mesa'
                        ? 'Isento (Mesa)'
                        : 'Isento (Retirada)'}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-sm font-black text-stone-900 pt-1.5 border-t border-stone-200">
                  <span>Total Estimado:</span>
                  <span className="text-orange-600">R$ {cartTotal.toFixed(2)}</span>
                </div>
              </div>

              {/* Botões de Ação por Etapa */}
              <div className="flex items-center gap-2 pt-1">
                {cartStep === 'items' && (
                  <button
                    type="button"
                    disabled={cart.length === 0 || (pedidoMinimo > 0 && !isMinOrderSatisfied) || restaurante?.aceita_pedidos === false || restaurante?.status === 'inativo'}
                    onClick={() => {
                      if (cart.length === 0) return;
                      if (pedidoMinimo > 0 && !isMinOrderSatisfied) {
                        alert(`O pedido mínimo é de R$ ${pedidoMinimo.toFixed(2)}.`);
                        return;
                      }
                      setCartStep('delivery');
                    }}
                    className="w-full py-3.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-bold text-sm shadow-md transition cursor-pointer flex items-center justify-between"
                  >
                    <span>Avançar para Entrega</span>
                    <div className="flex items-center gap-1.5">
                      <span>R$ {cartTotal.toFixed(2)}</span>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </button>
                )}

                {cartStep === 'delivery' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCartStep('items')}
                      className="py-3 px-4 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs transition cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      onClick={handleContinueToCoupons}
                      disabled={isCheckingCustomerPhone || customerPhoneStatus === 'checking' || isLoadingCoupons}
                      className="flex-1 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isLoadingCoupons ? 'Carregando cupons...' : 'Avançar para Cupons'}
                      {!isLoadingCoupons && <ChevronRight className="w-4 h-4" />}
                    </button>
                  </>
                )}

                {cartStep === 'coupons' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCartStep('delivery')}
                      className="py-3 px-4 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs transition cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      onClick={() => setCartStep('payment')}
                      className="flex-1 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Avançar para Pagamento</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                {cartStep === 'payment' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCartStep('coupons')}
                      className="py-3 px-4 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs transition cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      disabled={isSubmittingOrder || cart.length === 0}
                      onClick={handleConfirmOrder}
                      className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSubmittingOrder ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Enviando Pedido...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Confirmar e Fazer Pedido</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO OBRIGATÓRIA DE ENDEREÇO DE ENTREGA */}
      {isConfirmAddressModalOpen && customerAddress && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200 overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-stone-900 leading-tight">
                    Confira seu endereço
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Onde devemos entregar seu pedido?
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmAddressModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-200 text-stone-500 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Conteúdo com detalhes claros do endereço */}
            <div className="p-5 space-y-4">
              <div className="p-4 bg-orange-50/50 rounded-2xl border border-orange-200/80 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <p className="text-sm font-bold text-stone-900 leading-snug">
                      {customerAddress.rua}, {customerAddress.numero}
                    </p>
                    {customerAddress.complemento && (
                      <p className="text-xs text-stone-700 font-medium">
                        Complemento: <span className="font-bold">{customerAddress.complemento}</span>
                      </p>
                    )}
                    <p className="text-xs text-stone-600">
                      Bairro: <span className="font-semibold text-stone-800">{customerAddress.bairro}</span>
                    </p>
                    <p className="text-xs text-stone-600">
                      {customerAddress.cidade} - {customerAddress.estado}
                      {customerAddress.cep ? ` • CEP ${customerAddress.cep}` : ''}
                    </p>
                    {customerAddress.referencia && (
                      <p className="text-[11px] text-stone-500 italic pt-1 border-t border-orange-200/50">
                        Ref: {customerAddress.referencia}
                      </p>
                    )}
                    {restaurante.usar_taxa_distancia && distanceKm !== null && (
                      <div className="pt-2 border-t border-orange-200/60 flex items-center justify-between text-xs text-orange-950 font-medium">
                        <span>Distância: <strong>{distanceKm} km</strong></span>
                        <span>Taxa: <strong>{cartDeliveryFee > 0 ? `R$ ${cartDeliveryFee.toFixed(2)}` : 'Grátis'}</strong></span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs text-stone-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Esse endereço ficará salvo na sua conta para os próximos pedidos.</span>
              </div>

              {/* Botões de Ação */}
              <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsConfirmAddressModalOpen(false);
                    handleOpenAddressModal();
                  }}
                  className="w-full sm:w-auto py-3 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer text-center"
                >
                  Alterar Endereço
                </button>
                <button
                  type="button"
                  disabled={isSubmittingOrder}
                  onClick={executeFinalOrder}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-bold text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {isSubmittingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Enviando Pedido...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirmar endereço</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CRIAR SENHA */}
      {isCreatePasswordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-stone-900">Cadastrar Senha</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatePasswordModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomerPassword} className="space-y-3">
              {passwordError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}
              {passwordSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Seu Telefone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(formatPhoneNumber(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Nova Senha (mínimo 6 caracteres) *
                </label>
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="******"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Confirmar Nova Senha *
                </label>
                <input
                  type="password"
                  required
                  value={passwordConfirmInput}
                  onChange={(e) => setPasswordConfirmInput(e.target.value)}
                  placeholder="******"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreatePasswordModalOpen(false)}
                  className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5"
                >
                  {isSavingPassword ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar Senha</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE ENTRAR COM SENHA */}
      {isLoginPasswordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-stone-900">Entrar na Conta</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLoginPasswordModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleLoginCustomerPassword} className="space-y-3">
              {passwordError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Telefone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(formatPhoneNumber(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Sua Senha *
                </label>
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="******"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsLoginPasswordModalOpen(false);
                    setIsForgotPasswordModalOpen(true);
                    setForgotStep('request');
                    setForgotPhone(customerPhone || '');
                    setForgotCode('');
                    setForgotNewPassword('');
                    setForgotConfirmPassword('');
                    setShowForgotNewPassword(false);
                    setShowForgotConfirmPassword(false);
                    setForgotError(null);
                    setForgotSuccess(null);
                  }}
                  className="text-xs text-orange-600 hover:text-orange-700 font-semibold hover:underline cursor-pointer"
                >
                  Esqueci minha senha
                </button>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsLoginPasswordModalOpen(false)}
                  className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5"
                >
                  {isSavingPassword ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>Entrar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE RECUPERAR SENHA (ESQUECI MINHA SENHA VIA WHATSAPP COM DIGITAÇÃO DE CÓDIGO E NOVA SENHA) */}
      {isForgotPasswordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  forgotStep === 'verify' ? 'bg-orange-100 text-orange-600' : 'bg-emerald-100 text-emerald-600'
                }`}>
                  {forgotStep === 'verify' ? <KeyRound className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="font-bold text-base text-stone-900">
                    {forgotStep === 'verify' ? 'Redefinir Senha' : 'Recuperar Senha'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {forgotStep === 'verify' ? 'Digite o código recebido no WhatsApp' : 'Receba um código no WhatsApp'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsForgotPasswordModalOpen(false);
                  setForgotStep('request');
                  setForgotError(null);
                  setForgotSuccess(null);
                }}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error Message Alert */}
            {forgotError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span className="leading-tight">{forgotError}</span>
              </div>
            )}

            {/* Success Message Alert */}
            {forgotSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-bold block">{forgotSuccess}</span>
                  {forgotStep === 'verify' && (
                    <p className="text-[11px] text-emerald-700">
                      O código foi enviado para o seu WhatsApp. Digite-o abaixo junto com a sua nova senha.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* PASSO 1: SOLICITAR CÓDIGO NO WHATSAPP */}
            {forgotStep === 'request' && (
              <form onSubmit={handleRequestPasswordRecovery} className="space-y-3">
                <p className="text-xs text-stone-600 leading-relaxed">
                  Informe o número de WhatsApp cadastrado na sua conta deste restaurante para receber o código de recuperação:
                </p>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Número do WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={forgotPhone}
                    onChange={(e) => setForgotPhone(formatPhoneNumber(e.target.value))}
                    placeholder="(00) 00000-0000"
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-semibold"
                  />
                  <span className="text-[10px] text-stone-400 mt-1 block">
                    Ex: (34) 99999-9999
                  </span>
                </div>

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPasswordModalOpen(false);
                      setIsLoginPasswordModalOpen(true);
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer"
                  >
                    Voltar ao Login
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingRecovery}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isSendingRecovery ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Enviando código...</span>
                      </>
                    ) : (
                      <>
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Recuperar Senha</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* PASSO 2: DIGITAR O CÓDIGO E A NOVA SENHA */}
            {forgotStep === 'verify' && (
              <form onSubmit={handleVerifyAndResetPassword} className="space-y-3">
                {/* Info badge do WhatsApp com opção de trocar número */}
                <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <div>
                      <span className="text-[10px] text-stone-500 block">Enviado para:</span>
                      <strong className="text-stone-900 font-mono text-xs">{forgotPhone}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep('request');
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold hover:underline cursor-pointer"
                  >
                    Trocar número
                  </button>
                </div>

                {/* Campo: Código de Verificação */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Código de Verificação (WhatsApp) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    autoFocus
                    value={forgotCode}
                    onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl text-center text-lg font-mono font-bold tracking-widest text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  <span className="text-[10px] text-stone-500 mt-1 block text-center">
                    Digite os números recebidos na mensagem de WhatsApp
                  </span>
                </div>

                {/* Campo: Nova Senha */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Nova Senha (mínimo 6 caracteres) *
                  </label>
                  <div className="relative">
                    <input
                      type={showForgotNewPassword ? 'text' : 'password'}
                      required
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      placeholder="Nova senha segura"
                      className="w-full p-2.5 pr-9 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                      className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      {showForgotNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Campo: Confirmar Nova Senha */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Confirmar Nova Senha *
                  </label>
                  <div className="relative">
                    <input
                      type={showForgotConfirmPassword ? 'text' : 'password'}
                      required
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      className="w-full p-2.5 pr-9 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                      className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      {showForgotConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Link para reenviar código */}
                <div className="text-center pt-0.5">
                  <button
                    type="button"
                    disabled={forgotCooldownSeconds > 0 || isSendingRecovery}
                    onClick={() => handleRequestPasswordRecovery()}
                    className="text-xs text-orange-600 hover:text-orange-700 font-semibold hover:underline disabled:text-stone-400 disabled:no-underline cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSendingRecovery ? 'animate-spin' : ''}`} />
                    {forgotCooldownSeconds > 0 ? (
                      <span>Reenviar código em {forgotCooldownSeconds}s</span>
                    ) : (
                      <span>Não recebeu o código? Reenviar</span>
                    )}
                  </button>
                </div>

                {/* Botões de Ação */}
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPasswordModalOpen(false);
                      setIsLoginPasswordModalOpen(true);
                      setForgotStep('request');
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer"
                  >
                    Voltar ao Login
                  </button>
                  <button
                    type="submit"
                    disabled={isResettingPassword}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isResettingPassword ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Redefinindo senha...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Redefinir Senha e Entrar</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE PEDIDO CONFIRMADO / SUCESSO */}
      {completedOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <Check className="w-8 h-8" />
            </div>

            <div>
              <span className="text-xs font-bold text-orange-600 bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
                Pedido {completedOrder.orderNumber}
              </span>
              <h3 className="text-xl font-bold text-stone-900 mt-2">
                Pedido Realizado com Sucesso!
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                O restaurante já recebeu o seu pedido e em breve iniciará o preparo.
              </p>
            </div>

            {/* Chave Pix (caso tenha escolhido Pix) */}
            {completedOrder.paymentMethod === 'pix' && restaurante.chave_pix && (
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-left space-y-1.5">
                <p className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                  Chave Pix do Restaurante:
                </p>
                <div className="flex items-center justify-between bg-white p-2 rounded-lg border border-emerald-200 text-xs">
                  <code className="font-mono text-emerald-800 select-all truncate">
                    {restaurante.chave_pix}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(restaurante.chave_pix || '');
                      alert('Chave Pix copiada para a área de transferência!');
                    }}
                    className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold ml-2 cursor-pointer"
                  >
                    Copiar
                  </button>
                </div>
              </div>
            )}

            {/* Botão de WhatsApp */}
            {restaurante.telefone && (
              <a
                href={getWhatsAppShareLink()}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow transition cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Acompanhar / Enviar no WhatsApp</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setCompletedOrder(null)}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer"
            >
              Fazer Novo Pedido
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE MAIS INFORMAÇÕES E HORÁRIOS */}
      {isInfoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-bold text-base text-stone-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-orange-600" />
                Sobre o Restaurante
              </h3>
              <button
                type="button"
                onClick={() => setIsInfoModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-700">
              {/* Endereço */}
              {(restaurante.endereco || restaurante.cidade) && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-stone-900">Endereço:</p>
                    <p className="text-stone-600">
                      {[
                        restaurante.endereco,
                        restaurante.numero,
                        restaurante.bairro,
                        restaurante.cidade,
                        restaurante.estado,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                </div>
              )}

              {/* Telefone */}
              {restaurante.telefone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-orange-600 flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-stone-900">Telefone / WhatsApp:</p>
                    <p className="text-stone-600">{restaurante.telefone}</p>
                  </div>
                </div>
              )}

              {/* Horários de Funcionamento */}
              <div className="pt-2 border-t border-stone-100">
                <p className="font-bold text-stone-900 mb-2 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-orange-600" />
                  Horários de Atendimento:
                </p>
                <div className="bg-stone-50 rounded-xl p-2.5 border border-stone-200/70 space-y-1.5 text-xs">
                  {horariosAgrupados.length > 0 ? (
                    horariosAgrupados.map((dia) => {
                      const isToday = new Date().getDay() === dia.dia_semana;
                      const textoHorarios = formatarPeriodosTexto(dia.periodos);

                      return (
                        <div
                          key={dia.dia_semana}
                          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between py-1 px-1.5 rounded gap-0.5 ${
                            isToday ? 'bg-orange-100/70 font-bold text-orange-950' : 'text-stone-600'
                          }`}
                        >
                          <span className="font-semibold">
                            {dia.nome_dia}
                            {isToday && ' (Hoje)'}
                          </span>
                          <span
                            className={
                              dia.fechado
                                ? 'text-stone-400 italic text-[11px] sm:text-xs'
                                : 'text-stone-700 font-medium text-[11px] sm:text-xs'
                            }
                          >
                            {dia.fechado ? 'Fechado' : textoHorarios}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-stone-500 text-center py-1">
                      Horários não informados pelo estabelecimento.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsInfoModalOpen(false)}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs transition cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE ENDEREÇO DE ENTREGA (FORMULÁRIO COMPLETO) */}
      {isAddressModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
            {/* Cabeçalho do Modal */}
            <div className="p-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-stone-900 leading-tight">
                    Endereço de Entrega
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Onde seu pedido deve ser entregue?
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddressModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-200 text-stone-500 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addressEntryStep === 'cep' ? (
              <div className="p-5 space-y-4">
                {addressFormError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{addressFormError}</span>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-bold text-stone-800 mb-2">Informe seu CEP</label>
                  <div className="relative">
                    <input type="text" inputMode="numeric" autoFocus value={tempAddress.cep || ''}
                      onChange={handleCepChange} placeholder="00000-000" maxLength={9}
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-xl text-base font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"/>
                    {isSearchingCep && <Loader2 className="w-4 h-4 animate-spin text-orange-600 absolute right-3 top-1/2 -translate-y-1/2"/>}
                  </div>
                  <p className="text-xs text-stone-500 mt-2">Vamos preencher seu endereço automaticamente.</p>
                </div>
                <button type="button" onClick={() => {setAddressEntryStep('form'); setTempAddress(prev => ({...prev, cep: ''})); setAddressFormError(null);}}
                  className="w-full py-3.5 px-4 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-sm">
                  Não sei meu CEP
                </button>
              </div>
            ) : (
            <form onSubmit={handleSaveAddress} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {addressFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{addressFormError}</span>
                </div>
              )}

              {/* Autocomplete de rua */}
              <div className="relative">
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-bold text-stone-800">Rua / Avenida *</label>
                  {isSearchingStreet && <span className="text-[11px] text-orange-600 flex gap-1"><Loader2 className="w-3 h-3 animate-spin"/>Pesquisando...</span>}
                </div>
                <input type="text" required autoComplete="off" value={tempAddress.rua || ''}
                  onChange={e => {skipAutoStreetSearchRef.current = false; setTempAddress(prev=>({...prev,rua:e.target.value}));setSelectedStreetCoords(null);}}
                  placeholder="Digite o nome da rua" className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"/>
                {streetSuggestions.length>0 && <div className="absolute z-[100] left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                  {streetSuggestions.map((feature,index)=>{const p=feature.properties||{};const title=p.street||p.name||'Local encontrado';const sub=[p.district||p.suburb||p.city,p.city||p.state].filter(Boolean).join(' — ');return <button type="button" key={index} onClick={()=>selectStreetSuggestion(feature)} className="w-full text-left p-3 hover:bg-orange-50 border-b last:border-b-0 border-stone-100 text-xs"><div className="font-semibold text-stone-800">{title}</div><div className="text-stone-500 mt-0.5">{sub}</div></button>;})}
                </div>}
                {streetSearchError && <p className="text-[10px] text-red-600 mt-1">{streetSearchError}</p>}
                {selectedStreetCoords && <p className="text-[10px] text-green-600 mt-1">Localização aproximada encontrada. Ajuste no mapa na próxima etapa.</p>}
                <p className="text-[10px] text-stone-400 mt-1">Digite 3 letras ou mais e escolha uma sugestão.</p>
              </div>

              {/* CEP visível para edição e nova consulta */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-stone-800">
                    CEP (Opcional - busca automática)
                  </label>
                  {isSearchingCep && (
                    <span className="text-[11px] text-orange-600 flex items-center gap-1 font-medium">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Buscando endereço...
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={tempAddress.cep || ''}
                    onChange={handleCepChange}
                    placeholder="00000-000"
                    maxLength={9}
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="text-[10px] text-stone-400 mt-1">
                  Digite seu CEP para preencher rua, bairro e cidade automaticamente.
                </p>
              </div>

              {/* Número do endereço */}
              <div>
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    Número *
                  </label>
                  <input
                    type="text"
                    required
                    value={tempAddress.numero || ''}
                    onChange={(e) => setTempAddress((prev) => ({ ...prev, numero: e.target.value }))}
                    placeholder="123"
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-bold"
                  />
                </div>
              </div>

              {/* Bairro */}
              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1">
                  Bairro (opcional)
                </label>
                <input
                  type="text"
                  value={tempAddress.bairro || ''}
                  onChange={(e) => setTempAddress((prev) => ({ ...prev, bairro: e.target.value }))}
                  placeholder="Ex: Centro"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Cidade e Estado */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    Cidade *
                  </label>
                  <input
                    type="text"
                    required
                    value={tempAddress.cidade || ''}
                    onChange={(e) => setTempAddress((prev) => ({ ...prev, cidade: e.target.value }))}
                    placeholder="Ex: Uberlândia"
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    UF *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={tempAddress.estado || ''}
                    onChange={(e) => setTempAddress((prev) => ({ ...prev, estado: e.target.value.toUpperCase() }))}
                    placeholder="MG"
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 uppercase font-bold"
                  />
                </div>
              </div>

              {/* Complemento */}
              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1">
                  Complemento (Opcional)
                </label>
                <input
                  type="text"
                  value={tempAddress.complemento || ''}
                  onChange={(e) => setTempAddress((prev) => ({ ...prev, complemento: e.target.value }))}
                  placeholder="Ex: Apto 102, Bloco C, Casa 2..."
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Ponto de Referência */}
              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1">
                  Ponto de Referência (Opcional)
                </label>
                <input
                  type="text"
                  value={tempAddress.referencia || ''}
                  onChange={(e) => setTempAddress((prev) => ({ ...prev, referencia: e.target.value }))}
                  placeholder="Ex: Em frente à praça, ao lado do mercado..."
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Botões de Ação */}
              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <button
                  type="submit"
                  disabled={mapLoading}
                  className="flex-1 py-3.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
                >
                  <Check className="w-4 h-4" />
                  <span>{mapLoading ? 'Localizando no mapa...' : 'Continuar para o mapa'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddressModalOpen(false)}
                  className="py-3 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs sm:text-sm transition cursor-pointer min-h-[44px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* CONFIRMAÇÃO DO PONTO DE ENTREGA NO MAPA */}
      {isMapConfirmOpen && (
        <div className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[94vh] flex flex-col shadow-2xl">
            <div className="p-4 border-b flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-stone-900">Confirme o local no mapa</h3>
                <p className="text-xs text-stone-500">Arraste o marcador até sua residência.</p>
              </div>
              <button type="button" onClick={() => {setIsMapConfirmOpen(false); setIsAddressModalOpen(true);}} className="p-2 rounded-full hover:bg-stone-100"><X className="w-4 h-4"/></button>
            </div>
            {addressFormError && <div className="mx-3 mt-2 p-2 rounded-lg bg-red-50 text-red-700 text-xs">{addressFormError}</div>}
            <div ref={mapContainerRef} className="w-full h-[min(55vh,420px)] min-h-[300px] bg-stone-100"/>
            <div className="p-4 flex gap-2">
              <button type="button" onClick={() => {setIsMapConfirmOpen(false);setIsAddressModalOpen(true);}} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-700 font-semibold">Voltar</button>
              <button type="button" disabled={!mapSelectedPoint} onClick={confirmMapAddress} className="flex-1 py-3 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2"><Check className="w-4 h-4"/>Confirmar local</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE RECOMPENSAS DO PROGRAMA DE FIDELIDADE */}
      {isRewardsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Gift className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-stone-900">Catálogo de Prêmios</h3>
                  <p className="text-[11px] text-stone-500">
                    Seu saldo atual:{' '}
                    <span className="font-bold text-orange-600">
                      {isCustomerAuthenticated ? `${currentFidelidadePoints} pontos` : '•••• (exige senha)'}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRewardsModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isCustomerAuthenticated && (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Para resgatar prêmios com seus pontos, é necessário autenticar com sua senha.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsRewardsModalOpen(false);
                    if (customerProfile?.has_password || customerProfile?.hasPassword) {
                      setIsLoginPasswordModalOpen(true);
                    } else {
                      setIsCreatePasswordModalOpen(true);
                    }
                  }}
                  className="px-2.5 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  {Boolean(customerProfile?.has_password || customerProfile?.hasPassword) ? 'Entrar' : 'Criar Senha'}
                </button>
              </div>
            )}

            {redeemRewardMessage && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  redeemRewardMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {redeemRewardMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                )}
                <span>{redeemRewardMessage.text}</span>
              </div>
            )}

            {/* Regras e Taxa do Programa de Fidelidade */}
            <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-200 text-xs text-amber-950 space-y-1">
              <div className="flex items-center justify-between font-bold">
                <span className="text-amber-900">Regra de Acúmulo:</span>
                <span className="text-orange-600">
                  R$ 1,00 = {Number(restaurante?.pontos_por_real ?? 1)} {Number(restaurante?.pontos_por_real ?? 1) === 1 ? 'ponto' : 'pontos'}
                </span>
              </div>
              {Number(restaurante?.pontos_boas_vindas ?? 0) > 0 && (
                <div className="flex items-center justify-between text-[11px] text-amber-800">
                  <span>Bônus no 1º Pedido:</span>
                  <span className="font-semibold text-emerald-700">+{restaurante?.pontos_boas_vindas} pontos</span>
                </div>
              )}
              {restaurante?.regras_fidelidade && (
                <p className="text-[11px] text-stone-600 leading-relaxed whitespace-pre-line pt-1 border-t border-amber-200/60">
                  {restaurante.regras_fidelidade}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {fidelidadeRecompensas.length === 0 ? (
                <div className="text-center py-8 text-stone-500 text-xs">
                  Nenhuma recompensa ativa no momento para este restaurante.
                </div>
              ) : (
                fidelidadeRecompensas.map((rec) => {
                  const currentPoints = currentFidelidadePoints;
                  const canRedeem = isCustomerAuthenticated && currentPoints >= rec.pontos_necessarios;
                  const pointsNeeded = rec.pontos_necessarios - currentPoints;

                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/50 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold text-stone-900">{rec.titulo}</h4>
                          {rec.descricao && (
                            <p className="text-[11px] text-stone-500 mt-0.5">{rec.descricao}</p>
                          )}
                        </div>
                        <span className="text-xs font-black text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded-full whitespace-nowrap">
                          {rec.pontos_necessarios} pts
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-stone-500">
                          {!isCustomerAuthenticated ? (
                            <span className="text-amber-700 font-semibold flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Exige senha para resgatar
                            </span>
                          ) : canRedeem ? (
                            <span className="text-emerald-700 font-bold">Disponível para resgate!</span>
                          ) : (
                            <span>Faltam {pointsNeeded} pontos</span>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={isRedeemingReward || (isCustomerAuthenticated && !canRedeem)}
                          onClick={() => {
                            if (!isCustomerAuthenticated) {
                              setIsRewardsModalOpen(false);
                              if (customerProfile?.has_password || customerProfile?.hasPassword) {
                                setIsLoginPasswordModalOpen(true);
                              } else {
                                setIsCreatePasswordModalOpen(true);
                              }
                              return;
                            }
                            handleRedeemReward(rec.id);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-stone-200 disabled:text-stone-400 text-white font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
                        >
                          {isRedeemingReward ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : !isCustomerAuthenticated ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>{!isCustomerAuthenticated ? 'Desbloquear' : 'Resgatar'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsRewardsModalOpen(false)}
              className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs transition cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE EXTRATO DE PONTOS DE FIDELIDADE */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-stone-900">Extrato de Pontos</h3>
                  <p className="text-[11px] text-stone-500">Histórico de movimentações neste restaurante</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isCustomerAuthenticated ? (
              <div className="py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h4 className="font-bold text-stone-900 text-sm">Extrato Protegido por Senha</h4>
                <p className="text-xs text-stone-500 max-w-xs mx-auto">
                  Para visualizar seu extrato de pontos e histórico de movimentações, acesse com sua senha de segurança.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsHistoryModalOpen(false);
                      if (customerProfile?.has_password || customerProfile?.hasPassword) {
                        setIsLoginPasswordModalOpen(true);
                      } else {
                        setIsCreatePasswordModalOpen(true);
                      }
                    }}
                    className="py-2.5 px-5 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
                  >
                    {Boolean(customerProfile?.has_password || customerProfile?.hasPassword) ? 'Entrar com Senha' : 'Criar Senha'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-3 bg-gradient-to-r from-amber-50 to-orange-50 rounded-xl border border-amber-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-700">Saldo Atual:</span>
                    <span className="text-base font-black text-orange-600">
                      {currentFidelidadePoints} pontos
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-600 flex items-center justify-between pt-1 border-t border-amber-200/60">
                    <span>Regra de Acúmulo:</span>
                    <span className="font-bold text-orange-700">
                      R$ 1,00 = {Number(restaurante?.pontos_por_real ?? 1)} {Number(restaurante?.pontos_por_real ?? 1) === 1 ? 'ponto' : 'pontos'}
                    </span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {pontosHistorico.length === 0 ? (
                    <div className="text-center py-8 text-stone-500 text-xs">
                      Nenhuma movimentação de pontos registrada ainda. Faça seu primeiro pedido para acumular!
                    </div>
                  ) : (
                    pontosHistorico.map((h) => {
                      const isCredit = Number(h.pontos) > 0;
                      return (
                        <div
                          key={h.id}
                          className="p-3 rounded-xl border border-stone-100 bg-stone-50/50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-bold text-stone-800">
                              {h.descricao || (isCredit ? 'Crédito de Pontos' : 'Resgate de Recompensa')}
                            </p>
                            <p className="text-[10px] text-stone-400">
                              {new Date(h.created_at).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                          <span
                            className={`font-black text-sm ${
                              isCredit ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {isCredit ? `+${Math.abs(h.pontos)}` : `-${Math.abs(h.pontos)}`}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(false)}
              className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs transition cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE EDIÇÃO DE DADOS CADASTRAIS */}
      {isEditProfileModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl animate-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-stone-900">Editar Meus Dados</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditProfileModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerProfile} className="space-y-3">
              {editProfileError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                  <span>{editProfileError}</span>
                </div>
              )}
              {editProfileSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>{editProfileSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={editProfileName}
                  onChange={(e) => setEditProfileName(e.target.value)}
                  placeholder="Seu nome"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Telefone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(formatPhoneNumber(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  CPF (Opcional - para Nota Fiscal)
                </label>
                <input
                  type="text"
                  value={editProfileCpf}
                  onChange={(e) => setEditProfileCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  E-mail (Opcional)
                </label>
                <input
                  type="email"
                  value={editProfileEmail}
                  onChange={(e) => setEditProfileEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditProfileModalOpen(false)}
                  className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isSavingProfile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: AVALIAÇÃO DE PEDIDO ENTREGUE/CONCLUÍDO                           */}
      {/* ========================================================================= */}
      {reviewOrderModal && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl animate-in zoom-in-95 duration-200 space-y-5 relative">
            <button
              type="button"
              onClick={() => {
                if (!isSubmittingReview) {
                  setReviewOrderModal(null);
                  setReviewSuccess(false);
                  setReviewError(null);
                }
              }}
              className="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-stone-100 text-stone-400 hover:text-stone-700 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {reviewSuccess ? (
              <div className="py-8 text-center space-y-3 animate-in zoom-in duration-300">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                  <Check className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-stone-900">
                  Avaliação Enviada!
                </h3>
                <p className="text-xs text-stone-600 max-w-xs mx-auto">
                  Agradecemos muito pelo seu feedback. Ele ajuda o restaurante a melhorar a cada pedido!
                </p>
                <div className="flex items-center justify-center gap-1 pt-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Star
                      key={i}
                      className={`w-5 h-5 ${
                        i <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-stone-200'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-4">
                {/* Header */}
                <div className="text-center space-y-1">
                  <span className="text-[11px] font-bold text-orange-600 bg-orange-50 px-3 py-0.5 rounded-full border border-orange-200">
                    Pedido #{
                      reviewOrderModal.orderNumber && !/^#*-+$/.test(reviewOrderModal.orderNumber.trim())
                        ? reviewOrderModal.orderNumber.replace(/^#+/, '')
                        : reviewOrderModal.id.substring(0, 6).toUpperCase()
                    }
                  </span>
                  <h3 className="text-lg font-black text-stone-900 pt-1">
                    Como foi sua experiência?
                  </h3>
                  <p className="text-xs text-stone-500">
                    Sua avaliação é fundamental para nós em {restaurante?.nome}.
                  </p>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{reviewError}</span>
                  </div>
                )}

                {/* Seletor Interativo de 5 Estrelas */}
                <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200 text-center space-y-2">
                  <div className="flex items-center justify-center gap-2 py-1">
                    {[1, 2, 3, 4, 5].map((starVal) => {
                      const isFilled =
                        reviewRatingHover !== null
                          ? starVal <= reviewRatingHover
                          : starVal <= reviewRating;

                      return (
                        <button
                          key={starVal}
                          type="button"
                          onMouseEnter={() => setReviewRatingHover(starVal)}
                          onMouseLeave={() => setReviewRatingHover(null)}
                          onClick={() => setReviewRating(starVal)}
                          className="p-1 text-stone-300 hover:scale-125 transition-transform cursor-pointer focus:outline-none"
                        >
                          <Star
                            className={`w-8 h-8 transition-colors ${
                              isFilled ? 'fill-amber-400 text-amber-400' : 'text-stone-300 fill-stone-100'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-xs font-bold text-stone-800 flex items-center justify-center gap-1.5 min-h-[20px]">
                    <span className="text-base">
                      {ratingLabels[reviewRatingHover ?? reviewRating]?.emoji}
                    </span>
                    <span>{ratingLabels[reviewRatingHover ?? reviewRating]?.text}</span>
                  </div>
                </div>

                {/* Campo de Comentário */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Deixe um comentário (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Conte o que achou da comida, do tempo de entrega, da embalagem..."
                    maxLength={500}
                    className="w-full p-3 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 resize-none font-medium"
                  />
                  <div className="flex justify-end text-[10px] text-stone-400 mt-0.5">
                    {reviewComment.length}/500
                  </div>
                </div>

                {/* Identificação do Cliente */}
                <div className="text-[11px] text-stone-500 flex items-center justify-between px-1">
                  <span>
                    Avaliando como: <strong className="text-stone-700">{customerName || reviewOrderModal.customerName || 'Cliente'}</strong>
                  </span>
                  {customerPhone && (
                    <span className="font-mono text-stone-400">{customerPhone}</span>
                  )}
                </div>

                {/* Ações */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSubmittingReview}
                    onClick={() => setReviewOrderModal(null)}
                    className="py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs transition cursor-pointer"
                  >
                    Agora não
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingReview}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmittingReview ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Enviando...</span>
                      </>
                    ) : (
                      <>
                        <Star className="w-4 h-4 fill-white" />
                        <span>Enviar Avaliação</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: AVALIAÇÕES PÚBLICAS DO RESTAURANTE (FEEDBACKS DE CLIENTES)       */}
      {/* ========================================================================= */}
      {isPublicReviewsModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                  <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-stone-900 leading-tight">
                    Avaliações do Restaurante
                  </h3>
                  <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
                    <span className="font-bold text-stone-800">⭐ {Number(restauranteNotaMedia ?? restaurante?.nota_media ?? 5.0).toFixed(1)}</span>
                    <span>•</span>
                    <span>{restauranteTotalAvaliacoes ?? restaurante?.total_avaliacoes ?? 0} {Number(restauranteTotalAvaliacoes ?? restaurante?.total_avaliacoes ?? 0) === 1 ? 'opinião' : 'opiniões'}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPublicReviewsModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-200 text-stone-500 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Lista de Avaliações Rolável */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {isLoadingPublicReviews ? (
                <div className="py-12 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-600 mx-auto" />
                  <p className="text-xs text-stone-500">Carregando opiniões dos clientes...</p>
                </div>
              ) : publicReviewsList.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto">
                    <Star className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-stone-800">Nenhuma avaliação pública ainda</h4>
                  <p className="text-xs text-stone-500 max-w-xs mx-auto">
                    Faça seu pedido hoje mesmo e seja um dos primeiros a avaliar a experiência em {restaurante?.nome}!
                  </p>
                </div>
              ) : (
                publicReviewsList.map((rev) => {
                  const nota = Math.min(5, Math.max(1, Math.round(Number(rev.avaliacao || 5))));
                  const initial = (rev.cliente_nome || 'C').charAt(0).toUpperCase();
                  const dataFormatada = (() => {
                    try {
                      return new Intl.DateTimeFormat('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      }).format(new Date(rev.created_at));
                    } catch {
                      return '';
                    }
                  })();

                  return (
                    <div
                      key={rev.id}
                      className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200/80 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 text-white font-bold text-xs flex items-center justify-center">
                            {initial}
                          </div>
                          <span className="text-xs font-bold text-stone-900">
                            {rev.cliente_nome || 'Cliente'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`w-3 h-3 ${
                                  s <= nota ? 'fill-amber-400 text-amber-400' : 'text-stone-200 fill-stone-100'
                                }`}
                              />
                            ))}
                          </div>
                          {dataFormatada && (
                            <span className="text-[10px] text-stone-400">{dataFormatada}</span>
                          )}
                        </div>
                      </div>

                      {rev.comentario && rev.comentario.trim() && (
                        <p className="text-xs text-stone-700 italic pl-1 leading-relaxed">
                          "{rev.comentario}"
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 bg-stone-50 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setIsPublicReviewsModalOpen(false)}
                className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso de Consentimento LGPD para Pixels de Mensuração */}
      {restaurante?.id &&
        restaurante.status === 'ativo' &&
        pixelConfig?.ativo &&
        pixelConfig.pixel_id &&
        pixelConsent === 'pending' && (
          <div className="fixed bottom-20 md:bottom-4 left-3 right-3 md:left-auto md:right-4 md:max-w-sm z-40 bg-white border border-stone-200 rounded-2xl shadow-lg p-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
              <div className="text-[11px] text-stone-600 leading-relaxed">
                <span className="font-semibold text-stone-900">Privacidade e cookies:</span> este cardápio utiliza cookies de mensuração de anúncios (Meta) apenas com sua autorização para melhorar recomendações.
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  savePixelConsentStatus(restaurante.id, 'rejected');
                  setPixelConsent('rejected');
                }}
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 text-[11px] font-semibold transition cursor-pointer"
              >
                Recusar
              </button>
              <button
                type="button"
                onClick={() => {
                  savePixelConsentStatus(restaurante.id, 'accepted');
                  setPixelConsent('accepted');
                }}
                className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold transition cursor-pointer"
              >
                Aceitar
              </button>
            </div>
          </div>
        )}
    </div>
  );
};

// Componente Card de Produto individual
interface ProductCardProps {
  produto: Produto;
  onSelect: () => void;
}

const ProductCard: React.FC<ProductCardProps> = ({ produto, onSelect }) => {
  const hasPromo = produto.preco_promocional && produto.preco_promocional > 0;

  return (
    <div
      onClick={onSelect}
      className="bg-white rounded-2xl p-3 sm:p-3.5 border border-stone-200/80 hover:border-orange-300 hover:shadow-md transition-all cursor-pointer flex gap-3 group relative overflow-hidden"
    >
      {/* Informações textuais */}
      <div className="flex-1 flex flex-col justify-between min-w-0">
        <div>
          <h3 className="font-bold text-sm text-stone-900 group-hover:text-orange-600 transition-colors line-clamp-1">
            {produto.nome}
          </h3>
          {produto.descricao && (
            <p className="text-xs text-stone-500 mt-1 line-clamp-2 leading-relaxed">
              {produto.descricao}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 mt-3">
          <div className="flex items-baseline gap-1.5">
            {hasPromo ? (
              <>
                <span className="text-sm sm:text-base font-bold text-emerald-600">
                  R$ {produto.preco_promocional!.toFixed(2)}
                </span>
                <span className="text-[11px] text-stone-400 line-through">
                  R$ {produto.preco.toFixed(2)}
                </span>
              </>
            ) : (
              <span className="text-sm sm:text-base font-bold text-stone-900">
                R$ {produto.preco.toFixed(2)}
              </span>
            )}
          </div>

          <button
            type="button"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-orange-50 group-hover:bg-orange-600 text-orange-600 group-hover:text-white flex items-center justify-center transition shadow-xs flex-shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Imagem do Produto */}
      {produto.imagem_url ? (
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-stone-100 overflow-hidden flex-shrink-0 relative">
          <img
            src={produto.imagem_url}
            alt={produto.nome}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            referrerPolicy="no-referrer"
          />
          {hasPromo && (
            <span className="absolute top-1 right-1 bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
              Promo
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
};
