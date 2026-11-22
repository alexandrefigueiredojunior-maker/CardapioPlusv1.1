import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { ActiveTab, Order, OrderStatus, OrderSubTab, RestaurantUser, HorarioFuncionamento, PlanoAssinatura, ConversaWhatsApp, MensagemWhatsApp, normalizePlano } from './types';
import { LoginScreen } from './components/LoginScreen';
import { LandingPageView } from './components/landing/LandingPageView';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { KanbanBoard } from './components/KanbanBoard';
import { OrderDetailsModal } from './components/OrderDetailsModal';
import { NewOrderModal } from './components/NewOrderModal';
import { CardapioView } from './components/cardapio/CardapioView';
import { ConfiguracoesView } from './components/configuracoes/ConfiguracoesView';
import { WhatsAppView } from './components/whatsapp/WhatsAppView';
import { WhatsAppChatView } from './components/whatsapp/WhatsAppChatView';
import { PromocoesFidelidadeView } from './components/promocoes/PromocoesFidelidadeView';
import { ClientesView } from './components/clientes/ClientesView';
import { FinalizadosView } from './components/pedidos/FinalizadosView';
import { CanceladosView } from './components/pedidos/CanceladosView';
import { PlanosView } from './components/PlanosView';
import { PlanoBloqueadoView } from './components/PlanoBloqueadoView';
import { CancelOrderModal } from './components/pedidos/CancelOrderModal';
import { AvaliacoesView } from './components/avaliacoes/AvaliacoesView';
import { PublicCardapioView } from './components/public/PublicCardapioView';
import { JuninhoView } from './components/juninho/JuninhoView';
import { PixelsConversoesView } from './components/pixels/PixelsConversoesView';
import { IntegracoesView } from './components/integracoes/IntegracoesView';
import {
  RealtimeOverlayNotifications,
  OverlayNotificationItem,
  OrderOverlayNotification,
  WhatsAppOverlayNotification,
} from './components/common/RealtimeOverlayNotifications';
import { RestaurantProvider, useRestaurant } from './context/RestaurantContext';
import {
  Bike,
  Store,
  Utensils,
  UtensilsCrossed,
  X,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Users,
  Menu,
  ClipboardList,
  Zap,
} from 'lucide-react';
import {
  supabase,
  isSupabaseConfigured,
  fetchOrdersFromDatabase,
  updateDbOrderStatus,
  cancelDbOrder,
  createDbOrder,
  updateRestauranteFcmToken,
  fetchHorariosFuncionamento,
  updateRestauranteDetails,
} from './lib/supabase';
import { calcularStatusLoja } from './utils/horariosUtils';
import { orderSoundManager, isPendingAcceptance } from './utils/sound';
import { PrinterProvider, usePrinter } from './context/PrinterContext';
import { playPrinterBeep } from './utils/printer';
import { fetchConversasWhatsApp, whatsAppSoundManager } from './services/whatsappChat';

declare global {
  interface Window {
    AndroidApp?: {
      getFcmToken?: () => string | Promise<string>;
    };
    AndroidBridge?: {
      getFcmToken?: () => string | Promise<string>;
    };
  }
}

const getPublicSlugFromUrl = (): string | null => {
  try {
    const params = new URLSearchParams(window.location.search);
    const querySlug =
      params.get('r') ||
      params.get('cardapio') ||
      params.get('loja') ||
      params.get('slug');
    if (querySlug && querySlug.trim()) {
      return decodeURIComponent(querySlug.trim()).toLowerCase();
    }

    const pathname = window.location.pathname;
    // Captura /cardapio/:slug, /r/:slug, /loja/:slug (com ou sem barra final)
    const match = pathname.match(/^\/(?:cardapio|r|loja)\/([^/?#]+)/i);
    if (match && match[1] && match[1].trim()) {
      return decodeURIComponent(match[1].trim()).toLowerCase();
    }

    return null;
  } catch {
    return null;
  }
};

function AppContent() {
  const {
    currentUser,
    restaurante,
    isLoading: isAuthChecking,
    logout: handleLogout,
    updateRestaurante,
    refreshSession,
  } = useRestaurant();
  const [deliveryPlusConnecting, setDeliveryPlusConnecting] = useState(false);
  const [deliveryPlusResult, setDeliveryPlusResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Detecção de Rota / Slug Público na URL
  const [publicSlug, setPublicSlug] = useState<string | null>(getPublicSlugFromUrl);
  const [isViewingPublicMenu, setIsViewingPublicMenu] = useState(false);

  // Controle de exibição da tela de login vs Landing Page para visitantes não logados
  const [showLoginScreen, setShowLoginScreen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('login') === 'true' ||
        params.get('acesso') === 'true' ||
        window.location.hash === '#login' ||
        window.location.pathname === '/login' ||
        window.location.pathname === '/integracao-deliveryplus'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleLocationChange = () => {
      setPublicSlug(getPublicSlugFromUrl());
      try {
        const params = new URLSearchParams(window.location.search);
        const shouldShowLogin =
          params.get('login') === 'true' ||
          params.get('acesso') === 'true' ||
          window.location.hash === '#login' ||
          window.location.pathname === '/login' ||
          window.location.pathname === '/integracao-deliveryplus';
        setShowLoginScreen(shouldShowLogin);
      } catch {
        // no-op
      }
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  // App Navigation State
  const [activeTab, setActiveTab] = useState<ActiveTab>('pedidos');
  const [orderSubTab, setOrderSubTab] = useState<OrderSubTab>('andamento');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cardapio_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cardapio_sidebar_collapsed', String(next));
      } catch {
        // Ignora erro
      }
      return next;
    });
  };

  // Plano de Assinatura ('plus' ou 'basico')
  // Inicializa com o valor persistido no localStorage (caso exista) como fallback imediato
  const [currentPlan, setCurrentPlan] = useState<PlanoAssinatura>(() => {
    try {
      const savedPlan = localStorage.getItem('cardapio_plus_plano');
      if (savedPlan === 'basico' || savedPlan === 'plus') return savedPlan;
    } catch {
      // Ignora erro no localStorage
    }
    return 'plus';
  });

  // Ao iniciar ou quando os dados do restaurante forem carregados do banco (tabela restaurantes),
  // verifica a coluna "Planos" (ou "planos") e atualiza as permissões de acordo ('plus' ou 'basico').
  useEffect(() => {
    if (!restaurante) return;

    // A coluna no banco pode ser 'Planos' ou 'planos'
    const planoBanco = (restaurante as any).Planos ?? (restaurante as any).planos;
    if (planoBanco !== undefined && planoBanco !== null) {
      const resolvedPlan = normalizePlano(planoBanco);
      console.log(`[Plano] Verificado plano na tabela restaurantes (coluna Planos/planos): "${planoBanco}" -> Definido: "${resolvedPlan}"`);
      setCurrentPlan(resolvedPlan);
      try {
        localStorage.setItem('cardapio_plus_plano', resolvedPlan);
      } catch {
        // Ignora erro no localStorage
      }
    }
  }, [restaurante]);

  // Orders State
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'delivery' | 'retirada' | 'mesa'>('all');

  // Impressora & Auto-impressão de Pedidos
  const { config: printerConfig, print: printOrderFromContext } = usePrinter();
  const autoPrintedOrderIdsRef = useRef<Set<string>>(new Set());

  // Monitora novos pedidos que chegam e aciona impressão automática se ativada
  useEffect(() => {
    if (!orders || orders.length === 0) return;

    if (!printerConfig.autoPrintNewOrders) {
      // Se a auto-impressão estiver desativada, marca pedidos existentes para não imprimir todos de uma vez se for ativada depois
      orders.forEach((o) => autoPrintedOrderIdsRef.current.add(o.id));
      return;
    }

    const now = Date.now();
    orders.forEach((order) => {
      if (autoPrintedOrderIdsRef.current.has(order.id)) return;

      const isPending =
        order.status === 'pendente' ||
        order.status === 'confirmado' ||
        (order.status as any) === 'novo';
      // Chegou nos últimos 10 minutos
      const isRecent = now - order.createdTimestamp < 10 * 60 * 1000;

      if (isPending && isRecent) {
        autoPrintedOrderIdsRef.current.add(order.id);
        console.log('🖨️ [Auto-Print] Enviando pedido automaticamente para impressora:', order.orderNumber);
        if (printerConfig.beepOnAutoPrint) {
          playPrinterBeep();
        }
        printOrderFromContext(order);
      } else {
        autoPrintedOrderIdsRef.current.add(order.id);
      }
    });
  }, [orders, printerConfig, printOrderFromContext]);

  // Aceite automático de novos pedidos (persistido por restaurante)
  const [autoAcceptOrders, setAutoAcceptOrders] = useState<boolean>(false);
  const autoAcceptedOrderIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const restId = currentUser?.restauranteId || restaurante?.id;
    if (!restId) {
      setAutoAcceptOrders(false);
      return;
    }
    try {
      setAutoAcceptOrders(localStorage.getItem(`menujunior_auto_accept_orders_${restId}`) === 'true');
    } catch {
      setAutoAcceptOrders(false);
    }
  }, [currentUser?.restauranteId, restaurante?.id]);

  const handleToggleAutoAcceptOrders = useCallback(() => {
    const restId = currentUser?.restauranteId || restaurante?.id;
    setAutoAcceptOrders((prev) => {
      const next = !prev;
      if (restId) {
        try {
          localStorage.setItem(`menujunior_auto_accept_orders_${restId}`, String(next));
        } catch {
          // Ignora erro no localStorage
        }
      }
      return next;
    });
  }, [currentUser?.restauranteId, restaurante?.id]);

  // Notificações flutuantes que sobrepõem a tela (Novos Pedidos + Novas Mensagens WhatsApp)
  const [overlayNotifications, setOverlayNotifications] = useState<OverlayNotificationItem[]>([]);
  const [requestedWhatsappConversaId, setRequestedWhatsappConversaId] = useState<string | null>(null);
  const overlayTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const seenOverlayOrderIdsRef = useRef<Set<string>>(new Set());
  const seenOverlayWhatsappMsgIdsRef = useRef<Set<string>>(new Set());
  const whatsappConversasCacheRef = useRef<Map<string, ConversaWhatsApp>>(new Map());
  const autoAcceptOrdersRef = useRef(autoAcceptOrders);
  autoAcceptOrdersRef.current = autoAcceptOrders;

  const dismissOverlayNotification = useCallback((id: string) => {
    const existingTimer = overlayTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      overlayTimersRef.current.delete(id);
    }
    setOverlayNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushOverlayNotification = useCallback(
    (item: OverlayNotificationItem, durationMs = 20000) => {
      setOverlayNotifications((prev) => {
        const filtered = prev.filter((existing) => existing.id !== item.id);
        const next = [item, ...filtered];
        if (next.length > 4) {
          const removed = next.slice(4);
          removed.forEach((r) => {
            const t = overlayTimersRef.current.get(r.id);
            if (t) {
              clearTimeout(t);
              overlayTimersRef.current.delete(r.id);
            }
          });
          return next.slice(0, 4);
        }
        return next;
      });

      const oldTimer = overlayTimersRef.current.get(item.id);
      if (oldTimer) clearTimeout(oldTimer);
      const timer = setTimeout(() => {
        overlayTimersRef.current.delete(item.id);
        setOverlayNotifications((prev) => prev.filter((n) => n.id !== item.id));
      }, durationMs);
      overlayTimersRef.current.set(item.id, timer);
    },
    []
  );

  useEffect(() => {
    return () => {
      overlayTimersRef.current.forEach((t) => clearTimeout(t));
      overlayTimersRef.current.clear();
    };
  }, []);

  // Modals State
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<Order | null>(null);
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);

  // Controle de Horários e Abertura/Fechamento da Loja
  const [horarios, setHorarios] = useState<HorarioFuncionamento[]>([]);
  const [isTogglingStore, setIsTogglingStore] = useState(false);

  useEffect(() => {
    if (!restaurante?.id) return;
    let isMounted = true;
    fetchHorariosFuncionamento(restaurante.id)
      .then((data) => {
        if (isMounted) setHorarios(data || []);
      })
      .catch((err) => {
        console.warn('Erro ao carregar horários para cálculo de status da loja:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [restaurante?.id]);

  // Se aceita_pedidos for false, a loja foi fechada manualmente.
  // Se aceita_pedidos for true, a loja aceita pedidos e segue os horários programados.
  const isAcceptingOrders = restaurante ? restaurante.aceita_pedidos !== false : true;

  const isRestaurantOpen = useMemo(() => {
    if (!restaurante) return true;
    if (restaurante.aceita_pedidos === false) {
      return false;
    }
    // Quando aberta manualmente, respeita o horário programado
    if (horarios && horarios.length > 0) {
      return calcularStatusLoja(horarios, true).isOpen;
    }
    return true;
  }, [restaurante, horarios]);

  const handleToggleStoreStatus = useCallback(async () => {
    if (!restaurante?.id) return;
    const currentAccepting = restaurante.aceita_pedidos !== false;
    const nextAccepting = !currentAccepting;

    setIsTogglingStore(true);
    try {
      const updated = await updateRestauranteDetails(restaurante.id, {
        aceita_pedidos: nextAccepting,
      });
      if (updated) {
        updateRestaurante(updated);
      } else {
        updateRestaurante({
          ...restaurante,
          aceita_pedidos: nextAccepting,
        });
      }
    } catch (err) {
      console.error('Erro ao alternar status da loja:', err);
      updateRestaurante({
        ...restaurante,
        aceita_pedidos: nextAccepting,
      });
    } finally {
      setIsTogglingStore(false);
    }
  }, [restaurante, updateRestaurante]);

  // 1. Carregar pedidos vinculados exclusivamente ao restaurante atual
  const loadRestaurantOrders = useCallback(async (restauranteId: string) => {
    if (!restauranteId) {
      setOrders([]);
      setOrdersError(null);
      return;
    }

    try {
      setIsLoadingOrders(true);
      setOrdersError(null);
      const dbOrders = await fetchOrdersFromDatabase(restauranteId);
      setOrders(dbOrders || []);
      if (dbOrders) {
        orderSoundManager.syncOrders(dbOrders);
      }
    } catch (err: any) {
      console.error('Erro ao carregar pedidos do restaurante:', err);
      setOrders([]);
      setOrdersError(
        err?.message || 'Não foi possível conectar e carregar os pedidos do restaurante.'
      );
    } finally {
      setIsLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.restauranteId) {
      loadRestaurantOrders(currentUser.restauranteId);
    } else {
      setOrders([]);
      orderSoundManager.clear();
    }
  }, [currentUser?.restauranteId, loadRestaurantOrders]);

  // ============================================================================
  // Opção 1: Chamada Direta via Objeto Nativo (window.AndroidApp / window.AndroidBridge)
  // Conforme modelo gerado para o APK e painel do restaurante
  // ============================================================================
  const lastSavedFcmTokenRef = useRef<string | null>(null);
  const pendingFcmTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let retryTimeoutId: any = null;
    const targetRestauranteId = currentUser?.restauranteId || restaurante?.id;

    // Se havia um token pendente aguardando a identificação do restaurante
    if (targetRestauranteId && pendingFcmTokenRef.current) {
      const pendingToken = pendingFcmTokenRef.current;
      if (lastSavedFcmTokenRef.current !== pendingToken) {
        console.log('[FCM] Sincronizando token pendente com a loja:', targetRestauranteId);
        updateRestauranteFcmToken(targetRestauranteId, pendingToken).then((res) => {
          if (res.success && !isCancelled) {
            console.log('Token FCM sincronizado com a loja!');
            lastSavedFcmTokenRef.current = pendingToken;
            pendingFcmTokenRef.current = null;
          }
        });
      }
    }

    const sincronizarTokenComBackend = async (token: string) => {
      try {
        const cleanToken = token.trim();
        if (!cleanToken) return;

        if (targetRestauranteId) {
          // Evita UPDATE duplicado se já foi salvo
          if (lastSavedFcmTokenRef.current !== cleanToken) {
            console.log('[FCM] Sincronizando token FCM com o banco de dados da loja:', targetRestauranteId);
            const res = await updateRestauranteFcmToken(targetRestauranteId, cleanToken);
            if (res.success && !isCancelled) {
              console.log('✅ Token FCM sincronizado com a loja!');
              lastSavedFcmTokenRef.current = cleanToken;
              pendingFcmTokenRef.current = null;
            }
          }
        } else {
          // Token capturado antes de o restaurante carregar no estado
          if (pendingFcmTokenRef.current !== cleanToken) {
            console.log('⏳ Token FCM capturado, aguardando dados da loja para sincronizar...');
            pendingFcmTokenRef.current = cleanToken;
          }
        }
      } catch (err) {
        console.error('Erro ao salvar token:', err);
      }
    };

    const obterToken = async () => {
      if (isCancelled) return;

      if (typeof window !== 'undefined' && (window.AndroidApp?.getFcmToken || window.AndroidBridge?.getFcmToken)) {
        try {
          const nativeBridge = window.AndroidApp?.getFcmToken ? window.AndroidApp : window.AndroidBridge;
          const result = nativeBridge?.getFcmToken?.();
          const fcmToken = result instanceof Promise ? await result : result;

          if (fcmToken && typeof fcmToken === 'string' && fcmToken.trim().length > 0) {
            console.log('✅ Token FCM capturado:', fcmToken);
            await sincronizarTokenComBackend(fcmToken);
          } else {
            // Tenta novamente após 1s se o app ainda estava inicializando o token
            console.log('⏳ Token ainda sendo gerado no app, tentando em 1 segundo...');
            retryTimeoutId = setTimeout(obterToken, 1000);
          }
        } catch (err) {
          console.error('Erro ao consultar token nativo:', err);
          retryTimeoutId = setTimeout(obterToken, 2000);
        }
      } else {
        // Site aberto fora do aplicativo (navegador comum)
        // Não gera erro nem poluição desnecessária
      }
    };

    // Executa captura ao montar o componente
    obterToken();

    return () => {
      isCancelled = true;
      if (retryTimeoutId) clearTimeout(retryTimeoutId);
    };
  }, [currentUser?.restauranteId, restaurante?.id]);

  // 2. Inscrição Realtime no Supabase para novos pedidos e atualizações
  useEffect(() => {
    if (!isSupabaseConfigured || !currentUser?.restauranteId || !supabase) return;

    const channel = supabase
      .channel(`pedidos-restaurante-${currentUser.restauranteId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pedidos',
          filter: `restaurante_id=eq.${currentUser.restauranteId}`,
        },
        (payload: any) => {
          const eventType = payload.eventType;
          const newRow = payload.new;
          const oldRow = payload.old;

          if (eventType === 'INSERT') {
            const orderId = newRow?.id;
            const rawStatus = newRow?.status_operacional || newRow?.status;

            // Se for pedido criado manualmente pelo próprio operador nesta sessão, não toca a campainha
            if (orderId && !orderSoundManager.isManuallyCreated(orderId)) {
              if (isPendingAcceptance(rawStatus)) {
                orderSoundManager.addPendingOrder(orderId);
              }

              if (!seenOverlayOrderIdsRef.current.has(orderId)) {
                seenOverlayOrderIdsRef.current.add(orderId);

                const rawCode = newRow?.codigo_pedido || newRow?.numero_pedido || newRow?.numero_sequencial;
                const cleanedCode = rawCode ? String(rawCode).replace(/^#+/, '').trim() : '';
                const formattedNumber = cleanedCode
                  ? /^\d+$/.test(cleanedCode) && cleanedCode.length < 4
                    ? `#${cleanedCode.padStart(4, '0')}`
                    : `#${cleanedCode}`
                  : `#${String(orderId).substring(0, 6).toUpperCase()}`;

                const notifId = `order-${orderId}`;
                const deliveryType = (newRow?.tipo_entrega || 'delivery') as 'delivery' | 'retirada' | 'mesa';
                const createdLabel = new Date(newRow?.created_at || Date.now()).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                });

                pushOverlayNotification(
                  {
                    id: notifId,
                    kind: 'order',
                    orderId,
                    orderNumber: formattedNumber,
                    customerName: newRow?.cliente_nome || 'Novo pedido recebido',
                    deliveryType,
                    tableNumber: newRow?.mesa_numero || undefined,
                    totalValue: Number(newRow?.valor_total || 0),
                    createdAtLabel: createdLabel,
                    canAccept: isPendingAcceptance(rawStatus) && !autoAcceptOrdersRef.current,
                  },
                  25000
                );

                // Se cliente_nome não veio direto na linha de pedidos, busca na tabela clientes para enriquecer o alerta
                if (!newRow?.cliente_nome && newRow?.cliente_id && supabase) {
                  Promise.resolve(
                    supabase
                      .from('clientes')
                      .select('nome')
                      .eq('id', newRow.cliente_id)
                      .maybeSingle()
                  )
                    .then(({ data: cli }) => {
                      if (cli?.nome) {
                        setOverlayNotifications((prev) =>
                          prev.map((item) =>
                            item.id === notifId && item.kind === 'order'
                              ? { ...item, customerName: cli.nome }
                              : item
                          )
                        );
                      }
                    })
                    .catch(() => {});
                }
              }
            }
          } else if (eventType === 'UPDATE') {
            const orderId = newRow?.id;
            const newStatus = newRow?.status_operacional || newRow?.status;

            // Se o pedido foi aceito/avançado ou cancelado e deixou de estar aguardando aceite
            if (orderId && !isPendingAcceptance(newStatus)) {
              orderSoundManager.removePendingOrder(orderId);
            }
          } else if (eventType === 'DELETE') {
            const orderId = oldRow?.id;
            if (orderId) {
              orderSoundManager.removePendingOrder(orderId);
            }
          }

          // Atualiza lista de pedidos em tempo real no Kanban
          loadRestaurantOrders(currentUser.restauranteId);
        }
      )
      .subscribe();

    return () => {
      orderSoundManager.clear();
      supabase.removeChannel(channel);
    };
  }, [currentUser?.restauranteId, loadRestaurantOrders, pushOverlayNotification]);

  // 2B. Inscrição Realtime global para novas mensagens no WhatsApp (independentemente da aba aberta)
  useEffect(() => {
    if (!isSupabaseConfigured || !currentUser?.restauranteId || currentPlan === 'basico' || !supabase) {
      whatsappConversasCacheRef.current.clear();
      return;
    }

    const restId = currentUser.restauranteId;
    let isCancelled = false;

    // Pré-carrega mapa de conversas do restaurante para identificar o remetente instantaneamente
    fetchConversasWhatsApp(restId)
      .then((list) => {
        if (isCancelled) return;
        const map = new Map<string, ConversaWhatsApp>();
        list.forEach((c) => map.set(c.id, c));
        whatsappConversasCacheRef.current = map;
      })
      .catch(() => {});

    const convChannel = supabase
      .channel(`global-conversas-wa-${restId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversas_whatsapp',
          filter: `restaurante_id=eq.${restId}`,
        },
        (payload: any) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const conv = payload.new as ConversaWhatsApp;
            if (conv?.id) {
              whatsappConversasCacheRef.current.set(conv.id, conv);
            }
          } else if (payload.eventType === 'DELETE') {
            const oldConv = payload.old as { id?: string };
            if (oldConv?.id) {
              whatsappConversasCacheRef.current.delete(oldConv.id);
            }
          }
        }
      )
      .subscribe();

    const msgChannel = supabase
      .channel(`global-mensagens-wa-${restId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'mensagens_whatsapp',
        },
        async (payload: any) => {
          const novaMsg = payload.new as MensagemWhatsApp;
          if (!novaMsg || !novaMsg.id || !novaMsg.conversa_id) return;
          if (novaMsg.remetente !== 'cliente') return;
          if (seenOverlayWhatsappMsgIdsRef.current.has(novaMsg.id)) return;

          // Verifica se a conversa pertence a este restaurante
          let conv = whatsappConversasCacheRef.current.get(novaMsg.conversa_id);
          if (!conv && supabase) {
            try {
              const { data: fetchedConv } = await supabase
                .from('conversas_whatsapp')
                .select('*')
                .eq('id', novaMsg.conversa_id)
                .eq('restaurante_id', restId)
                .maybeSingle();
              if (fetchedConv) {
                conv = fetchedConv as ConversaWhatsApp;
                whatsappConversasCacheRef.current.set(conv.id, conv);
              }
            } catch {
              // Ignora erro
            }
          }

          if (!conv || conv.restaurante_id !== restId) return;

          seenOverlayWhatsappMsgIdsRef.current.add(novaMsg.id);
          if (seenOverlayWhatsappMsgIdsRef.current.size > 300) {
            const oldest = seenOverlayWhatsappMsgIdsRef.current.values().next().value;
            if (oldest) seenOverlayWhatsappMsgIdsRef.current.delete(oldest);
          }

          // Reproduz som (deduplicado por ID internamente pelo whatsAppSoundManager)
          whatsAppSoundManager.playIncomingMessageSound(novaMsg.id);

          const createdLabel = new Date(novaMsg.created_at || Date.now()).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          });

          pushOverlayNotification(
            {
              id: `wa-${novaMsg.id}`,
              kind: 'whatsapp',
              conversaId: conv.id,
              messageId: novaMsg.id,
              senderName: conv.nome_cliente || conv.telefone_cliente || 'Cliente WhatsApp',
              senderPhone: conv.telefone_cliente || '',
              messagePreview: novaMsg.conteudo || 'Nova mensagem recebida',
              createdAtLabel: createdLabel,
            },
            14000
          );
        }
      )
      .subscribe();

    return () => {
      isCancelled = true;
      supabase.removeChannel(convChannel);
      supabase.removeChannel(msgChannel);
    };
  }, [currentUser?.restauranteId, currentPlan, pushOverlayNotification]);

  // Recarrega pedidos automaticamente ao voltar para a aba ou alternar de aplicativo,
  // mas SOMENTE quando o usuário estiver na aba "Pedidos" (activeTab === 'pedidos').
  // As demais abas (cardapio, configuracoes, etc.) não sofrem recarga, preservando edições do operador.
  useEffect(() => {
    if (!currentUser?.restauranteId) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && activeTab === 'pedidos') {
        console.log('[Pedidos] Aba ativa e app focado: sincronizando pedidos mais recentes...');
        loadRestaurantOrders(currentUser.restauranteId);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [currentUser?.restauranteId, activeTab, loadRestaurantOrders]);

  // Início do dia atual (00:00:00.000)
  const [startOfToday, setStartOfToday] = useState<number>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  });

  // Atualização automática à meia-noite (00:00) para zerar contagem diária em tempo real
  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout>;

    const scheduleMidnightUpdate = () => {
      const now = new Date();
      // Próxima meia-noite (00:00:01 do dia seguinte)
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1
      );
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

      timerId = setTimeout(() => {
        const d = new Date();
        setStartOfToday(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime());
        scheduleMidnightUpdate();
      }, msUntilMidnight);
    };

    scheduleMidnightUpdate();

    // Verificação periódica a cada 60s para garantir sincronização mesmo se o dispositivo suspender/dormir
    const intervalId = setInterval(() => {
      const now = new Date();
      const currentMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      setStartOfToday((prev) => (prev !== currentMidnight ? currentMidnight : prev));
    }, 60000);

    return () => {
      if (timerId) clearTimeout(timerId);
      clearInterval(intervalId);
    };
  }, []);

  // Contadores para as abas operacionais (Finalizados e Cancelados mostram apenas pedidos do dia, zerando às 00:00)
  const activeOrdersCount = useMemo(() => {
    return orders.filter(
      (o) =>
        o.status !== 'entregue' &&
        (o.status as any) !== 'finalizado' &&
        o.status !== 'cancelado'
    ).length;
  }, [orders]);

  const finishedOrdersCount = useMemo(() => {
    return orders.filter((o) => {
      const isFinished = o.status === 'entregue' || (o.status as any) === 'finalizado';
      if (!isFinished) return false;
      const orderTs = o.finishedTimestamp || o.createdTimestamp || o.updatedTimestamp || 0;
      return orderTs >= startOfToday;
    }).length;
  }, [orders, startOfToday]);

  const canceledOrdersCount = useMemo(() => {
    return orders.filter((o) => {
      if (o.status !== 'cancelado') return false;
      const orderTs = o.cancelledTimestamp || o.createdTimestamp || o.updatedTimestamp || 0;
      return orderTs >= startOfToday;
    }).length;
  }, [orders, startOfToday]);

  // Filtered orders for Kanban Board (Em andamento)
  const filteredActiveOrders = useMemo(() => {
    return orders.filter((order) => {
      // Excluir finalizados e cancelados do Kanban de Em andamento
      if (
        order.status === 'entregue' ||
        (order.status as any) === 'finalizado' ||
        order.status === 'cancelado'
      ) {
        return false;
      }

      // Filtro de tipo de entrega
      if (deliveryFilter !== 'all' && order.deliveryType !== deliveryFilter) {
        return false;
      }

      // Filtro de busca
      if (!searchTerm.trim()) return true;

      const term = searchTerm.toLowerCase();
      const matchNumber = order.orderNumber.toLowerCase().includes(term);
      const matchCustomer = order.customerName.toLowerCase().includes(term);
      const matchItem = order.items.some((item) => item.name.toLowerCase().includes(term));

      return matchNumber || matchCustomer || matchItem;
    });
  }, [orders, searchTerm, deliveryFilter]);

  // Next order number for new orders
  const nextOrderNumber = useMemo(() => {
    const numbers = orders
      .map((o) => {
        const digits = (o.orderNumber || '').replace(/\D/g, '');
        return parseInt(digits, 10);
      })
      .filter((n) => !isNaN(n) && n > 0);
    return numbers.length > 0 ? Math.max(...numbers) + 1 : 1001;
  }, [orders]);

  // Advance Order Status handler
  const handleAdvanceStatus = async (orderId: string, nextStatus: OrderStatus) => {
    const nowIso = new Date().toISOString();
    const nowTimeStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const nowTs = Date.now();

    // Se o pedido foi aceito/avançado para em_preparo, pronto ou entregue, remove da campainha sonora imediatamente
    if (!isPendingAcceptance(nextStatus)) {
      orderSoundManager.removePendingOrder(orderId);
    }

    // Optimistic UI update
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;

        const updated: Order = {
          ...order,
          status: nextStatus,
          updatedAt: nowTimeStr,
          updatedTimestamp: nowTs,
        };

        if (nextStatus === 'em_entrega') {
          updated.dispatchTime = nowTimeStr;
          updated.dispatchTimestamp = nowTs;
        } else if (nextStatus === 'entregue') {
          updated.finishedTime = nowTimeStr;
          updated.finishedTimestamp = nowTs;
        }

        return updated;
      })
    );

    // If modal is open for this order, update it
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder((prev) => {
        if (!prev) return null;
        const updated: Order = {
          ...prev,
          status: nextStatus,
          updatedAt: nowTimeStr,
          updatedTimestamp: nowTs,
        };
        if (nextStatus === 'em_entrega') {
          updated.dispatchTime = nowTimeStr;
          updated.dispatchTimestamp = nowTs;
        } else if (nextStatus === 'entregue') {
          updated.finishedTime = nowTimeStr;
          updated.finishedTimestamp = nowTs;
        }
        return updated;
      });
    }

    // Persist to Supabase if configured
    if (isSupabaseConfigured) {
      try {
        await updateDbOrderStatus(orderId, nextStatus, {
          horario_saida_entrega: nextStatus === 'em_entrega' ? nowIso : undefined,
          data_conclusao: nextStatus === 'entregue' ? nowIso : undefined,
        });
      } catch (err) {
        console.error('Erro ao atualizar status no banco:', err);
      }
    }
  };

  // Quando "Aceite automático" estiver ativo, aceita automaticamente todos os pedidos pendentes -> em_preparo
  const handleAdvanceStatusRef = useRef(handleAdvanceStatus);
  handleAdvanceStatusRef.current = handleAdvanceStatus;

  useEffect(() => {
    if (!autoAcceptOrders) {
      autoAcceptedOrderIdsRef.current.clear();
      return;
    }
    if (!orders || orders.length === 0) return;

    const pendingToAccept = orders.filter(
      (order) => isPendingAcceptance(order.status) && !autoAcceptedOrderIdsRef.current.has(order.id)
    );

    if (pendingToAccept.length === 0) return;

    pendingToAccept.forEach((order) => {
      autoAcceptedOrderIdsRef.current.add(order.id);
      void handleAdvanceStatusRef.current(order.id, 'em_preparo');
    });
  }, [orders, autoAcceptOrders]);

  // Cancel order handler with custom reason
  const handleConfirmCancelOrder = async (orderId: string, reason: string) => {
    const nowTimeStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const nowTs = Date.now();

    // Remove da campainha sonora imediatamente
    orderSoundManager.removePendingOrder(orderId);

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          status: 'cancelado',
          cancellationReason: reason,
          cancelledTime: nowTimeStr,
          cancelledTimestamp: nowTs,
          updatedAt: nowTimeStr,
          updatedTimestamp: nowTs,
        };
      })
    );

    if (selectedOrder?.id === orderId) {
      setSelectedOrder((prev) =>
        prev
          ? {
              ...prev,
              status: 'cancelado',
              cancellationReason: reason,
              cancelledTime: nowTimeStr,
              cancelledTimestamp: nowTs,
            }
          : null
      );
    }

    if (isSupabaseConfigured) {
      try {
        await cancelDbOrder(orderId, reason);
      } catch (err) {
        console.error('Erro ao cancelar pedido no banco:', err);
      }
    }
  };

  // Create new order handler
  const handleCreateOrder = async (newOrder: Order) => {
    if (isSupabaseConfigured && currentUser?.restauranteId && currentUser?.empresaId) {
      try {
        const created = await createDbOrder({
          empresaId: currentUser.empresaId,
          restauranteId: currentUser.restauranteId,
          customerName: newOrder.customerName,
          customerPhone: newOrder.customerPhone,
          clienteId: (newOrder as any).clienteId,
          deliveryType: newOrder.deliveryType,
          tableNumber: newOrder.tableNumber,
          deliveryAddress: newOrder.deliveryAddress,
          distanciaKm: newOrder.distanciaKm,
          deliveryFee: newOrder.deliveryFee,
          orderNumber: newOrder.orderNumber,
          items: newOrder.items,
          paymentMethod: (newOrder.paymentMethod === 'outro' ? 'pix' : newOrder.paymentMethod) as any,
          generalNotes: newOrder.generalNotes,
        });

        if (created) {
          // Marca como criado manualmente pelo próprio operador para não tocar campainha no Realtime INSERT
          orderSoundManager.registerManuallyCreatedOrder(created.id);
          setOrders((prev) => [created, ...prev]);
          if (printerConfig.autoPrintNewOrders) {
            autoPrintedOrderIdsRef.current.add(created.id);
            if (printerConfig.beepOnAutoPrint) playPrinterBeep();
            printOrderFromContext(created);
          }
          return;
        }
      } catch (err) {
        console.error('Erro ao criar pedido no banco:', err);
      }
    }

    // Local fallback
    setOrders((prev) => [newOrder, ...prev]);
    if (printerConfig.autoPrintNewOrders) {
      autoPrintedOrderIdsRef.current.add(newOrder.id);
      if (printerConfig.beepOnAutoPrint) playPrinterBeep();
      printOrderFromContext(newOrder);
    }
  };

  // Se estiver acessando a rota pública com slug ou se o admin clicou para ver o cardápio
  if (publicSlug || isViewingPublicMenu) {
    return (
      <PublicCardapioView
        slug={publicSlug || (isViewingPublicMenu ? restaurante?.slug : undefined)}
        initialRestauranteId={currentUser?.restauranteId}
        onBackToAdmin={
          currentUser
            ? () => {
                setIsViewingPublicMenu(false);
                if (publicSlug) {
                  // Limpa a URL para a raiz do painel administrativo
                  window.history.pushState({}, '', '/');
                  setPublicSlug(null);
                }
              }
            : undefined
        }
      />
    );
  }

  // Enquanto valida sessão e carrega restaurante
  if (isAuthChecking) {
    return (
      <div className="min-h-screen w-full bg-stone-900 flex items-center justify-center text-stone-200">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-medium text-stone-400">Carregando MenuJunior...</span>
        </div>
      </div>
    );
  }

  // Se o usuário não estiver logado: exibe a Landing Page inicial ou a Tela de Login
  if (!currentUser) {
    if (showLoginScreen) {
      return (
        <LoginScreen
          onLoginSuccess={() => {
            refreshSession();
          }}
          onBackToHome={() => {
            setShowLoginScreen(false);
            try {
              window.history.pushState({}, '', '/');
            } catch {
              // no-op
            }
          }}
        />
      );
    }

    return (
      <LandingPageView
        onGoToLogin={() => {
          setShowLoginScreen(true);
          try {
            window.history.pushState({}, '', '#login');
          } catch {
            // no-op
          }
        }}
      />
    );
  }

  const deliveryPlusCode = new URLSearchParams(window.location.search).get('code') || '';
  const isDeliveryPlusAuthorization = window.location.pathname === '/integracao-deliveryplus';

  if (isDeliveryPlusAuthorization) {
    const authorizeDeliveryPlus = async () => {
      if (!restaurante?.id || !deliveryPlusCode) return;
      setDeliveryPlusConnecting(true);
      setDeliveryPlusResult(null);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) throw new Error('Entre na sua conta MenuJunior para autorizar.');
        const response = await fetch('/api/integracoes/deliveryplus/exchange', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ restaurante_id: restaurante.id, code: deliveryPlusCode }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload?.success !== true) {
          throw new Error(payload?.error || 'Não foi possível conectar ao DeliveryPlus.');
        }
        setDeliveryPlusResult({ ok: true, message: 'Restaurante conectado ao DeliveryPlus. Você já pode voltar ao painel de entregas.' });
      } catch (error: any) {
        setDeliveryPlusResult({ ok: false, message: error?.message || 'Falha ao autorizar integração.' });
      } finally {
        setDeliveryPlusConnecting(false);
      }
    };

    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-5">
        <div className="w-full max-w-lg bg-white rounded-3xl border border-stone-200 shadow-xl p-7 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-orange-100 text-orange-700 flex items-center justify-center text-2xl font-black">DP</div>
          <div>
            <h1 className="text-2xl font-black text-stone-900">Conectar ao DeliveryPlus</h1>
            <p className="text-sm text-stone-600 mt-2">Autorize o envio dos pedidos deste restaurante para o painel de entregas.</p>
          </div>
          {!deliveryPlusCode ? (
            <p className="text-sm text-red-700 bg-red-50 rounded-xl p-3">Código de autorização ausente ou inválido. Volte ao DeliveryPlus e inicie a conexão novamente.</p>
          ) : !restaurante?.id ? (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">Não foi possível identificar o restaurante ativo nesta conta. Selecione/acesse o restaurante correto e tente novamente.</p>
          ) : (
            <div className="rounded-2xl border border-stone-200 p-4">
              <p className="text-xs uppercase tracking-wider font-bold text-stone-500">Restaurante que será conectado</p>
              <p className="font-extrabold text-stone-900 mt-1">{restaurante.nome}</p>
              <p className="text-xs text-stone-500 mt-3">Ao autorizar, o MenuJunior enviará ao DeliveryPlus os pedidos deste restaurante quando entrarem em preparo, ficarem prontos ou forem cancelados.</p>
            </div>
          )}
          {deliveryPlusResult && (
            <p className={`text-sm rounded-xl p-3 ${deliveryPlusResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{deliveryPlusResult.message}</p>
          )}
          <div className="flex gap-3">
            <button type="button" onClick={() => { window.location.href = 'https://delivery-plus.iota.vercel.app/app-restaurante'; }} className="flex-1 rounded-xl border border-stone-300 px-4 py-3 text-sm font-bold">Cancelar</button>
            <button type="button" onClick={authorizeDeliveryPlus} disabled={!restaurante?.id || !deliveryPlusCode || deliveryPlusConnecting || deliveryPlusResult?.ok} className="flex-1 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white px-4 py-3 text-sm font-bold">
              {deliveryPlusConnecting ? 'Conectando...' : deliveryPlusResult?.ok ? 'Conectado' : 'Autorizar conexão'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col md:flex-row antialiased font-sans">
      {/* Desktop Fixed Sidebar */}
      <div className="hidden md:block flex-shrink-0">
        <Sidebar
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
          }}
          user={currentUser}
          onLogout={handleLogout}
          ordersCount={activeOrdersCount}
          onOpenPublicMenu={() => setIsViewingPublicMenu(true)}
          restaurantLogoUrl={restaurante?.logo_url || currentUser.restaurantLogoUrl}
          currentPlan={currentPlan}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />
      </div>

      {/* Mobile Drawer Backdrop and Sidebar */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[80vw]">
            <Sidebar
              activeTab={activeTab}
              onTabChange={(tab) => {
                setActiveTab(tab);
                setMobileMenuOpen(false);
              }}
              user={currentUser}
              onLogout={handleLogout}
              ordersCount={activeOrdersCount}
              restaurantLogoUrl={restaurante?.logo_url || currentUser.restaurantLogoUrl}
              currentPlan={currentPlan}
              onOpenPublicMenu={() => {
                setIsViewingPublicMenu(true);
                setMobileMenuOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden pb-16 md:pb-0">
        {/* Header */}
        <Header
          title={
            activeTab === 'pedidos'
              ? 'Pedidos'
              : activeTab === 'cardapio'
              ? 'Cardápio Digital'
              : activeTab === 'configuracoes'
              ? 'Restaurante'
              : activeTab === 'impressora'
              ? 'Configurações de Impressora'
              : activeTab === 'clientes'
              ? 'Clientes'
              : activeTab === 'promocoes'
              ? 'Cupons & Fidelidade'
              : activeTab === 'whatsapp'
              ? 'WhatsApp'
              : activeTab === 'juninho'
              ? 'Juninho'
              : activeTab === 'avaliacoes'
              ? 'Avaliações'
              : activeTab === 'pixels'
              ? 'Pixels e Conversões'
              : activeTab === 'integracoes'
              ? 'Integrações'
              : activeTab === 'planos'
              ? 'Planos de Assinatura'
              : 'Painel'
          }
          restaurantName={restaurante?.nome || currentUser.restaurantName}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onOpenNewOrder={() => setIsNewOrderOpen(true)}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
          isRestaurantOpen={isRestaurantOpen}
          isAcceptingOrders={isAcceptingOrders}
          onToggleStoreStatus={handleToggleStoreStatus}
          isTogglingStore={isTogglingStore}
          onOpenPrinterSettings={() => setActiveTab('impressora')}
          autoPrintEnabled={printerConfig.autoPrintNewOrders}
        />

        {/* Content View */}
        {activeTab === 'pedidos' ? (
          <div className="flex-1 flex flex-col min-h-0 bg-stone-50/50">
            {/* Top Sub-Navigation Tabs: Em andamento, Finalizados, Cancelados */}
            <div className="px-4 sm:px-6 lg:px-8 pt-3 pb-2.5 bg-white border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <button
                  type="button"
                  onClick={() => setOrderSubTab('andamento')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    orderSubTab === 'andamento'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-orange-400" />
                  <span>Em andamento</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      orderSubTab === 'andamento'
                        ? 'bg-orange-500 text-white'
                        : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {activeOrdersCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderSubTab('finalizados')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    orderSubTab === 'finalizados'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Finalizados</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      orderSubTab === 'finalizados'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {finishedOrdersCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderSubTab('cancelados')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    orderSubTab === 'cancelados'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5 text-red-400" />
                  <span>Cancelados</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      orderSubTab === 'cancelados'
                        ? 'bg-red-600 text-white'
                        : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {canceledOrdersCount}
                  </span>
                </button>
              </div>

              {/* Controles à direita: Aceite Automático + Filtros de Modalidade */}
              <div className="flex items-center justify-between sm:justify-end gap-2 overflow-x-auto text-xs">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAcceptOrders}
                  onClick={handleToggleAutoAcceptOrders}
                  title="Quando ativo, novos pedidos são aceitos automaticamente e enviados para Em preparo"
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex-shrink-0 ${
                    autoAcceptOrders
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                      : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Zap className={`w-3.5 h-3.5 ${autoAcceptOrders ? 'text-white fill-white' : 'text-stone-400'}`} />
                  <span>Aceite automático</span>
                  <span
                    className={`inline-flex items-center w-7 h-4 rounded-full p-0.5 transition-colors ${
                      autoAcceptOrders ? 'bg-emerald-800/60 justify-end' : 'bg-stone-200 justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                  </span>
                </button>

                {/* Subtab 'andamento' Quick Filter and Refresh */}
                {orderSubTab === 'andamento' && (
                  <>
                    <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDeliveryFilter('all')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        deliveryFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryFilter('delivery')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        deliveryFilter === 'delivery' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      <Bike className="w-3 h-3 text-orange-600" />
                      <span>Delivery</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryFilter('retirada')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        deliveryFilter === 'retirada' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      <Store className="w-3 h-3 text-stone-500" />
                      <span>Balcão</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryFilter('mesa')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        deliveryFilter === 'mesa' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      <Utensils className="w-3 h-3 text-amber-600" />
                      <span>Mesas</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Refresh indicator / button */}
                    {isSupabaseConfigured && (
                      <button
                        type="button"
                        onClick={() => currentUser?.restauranteId && loadRestaurantOrders(currentUser.restauranteId)}
                        disabled={isLoadingOrders}
                        title="Atualizar lista de pedidos"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin text-orange-600' : ''}`} />
                      </button>
                    )}

                    {/* Reset filter button if active */}
                    {(searchTerm || deliveryFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setDeliveryFilter('all');
                        }}
                        className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1 flex-shrink-0"
                      >
                        <X className="w-3 h-3" />
                        Limpar
                      </button>
                    )}
                  </div>
                  </>
                )}
              </div>
            </div>

            {/* Error Message with Retry */}
            {ordersError && (
              <div className="mx-4 sm:mx-6 lg:mx-8 mt-3 p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-700">
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-red-900">Erro ao carregar pedidos</p>
                    <p className="text-red-600 mt-0.5">{ordersError}</p>
                  </div>
                </div>
                {currentUser?.restauranteId && (
                  <button
                    type="button"
                    onClick={() => loadRestaurantOrders(currentUser.restauranteId)}
                    disabled={isLoadingOrders}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition-colors cursor-pointer disabled:opacity-50 flex-shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
                    <span>Tentar novamente</span>
                  </button>
                )}
              </div>
            )}

            {/* Views based on selected sub-tab */}
            {orderSubTab === 'andamento' ? (
              <KanbanBoard
                orders={filteredActiveOrders}
                onAdvanceStatus={handleAdvanceStatus}
                onRequestCancel={(order) => setCancelModalOrder(order)}
                onSelectOrder={(order) => setSelectedOrder(order)}
              />
            ) : orderSubTab === 'finalizados' ? (
              <FinalizadosView
                orders={orders}
                onSelectOrder={(order) => setSelectedOrder(order)}
              />
            ) : (
              <CanceladosView
                orders={orders}
                onSelectOrder={(order) => setSelectedOrder(order)}
              />
            )}
          </div>
        ) : activeTab === 'cardapio' && currentUser ? (
          <CardapioView user={currentUser} />
        ) : activeTab === 'clientes' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="clientes"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <ClientesView
              restaurante={restaurante}
              onSelectOrder={(order) => setSelectedOrder(order)}
            />
          )
        ) : activeTab === 'promocoes' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="promocoes"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <PromocoesFidelidadeView
              restaurant={restaurante}
              onRefreshRestaurant={refreshSession}
            />
          )
        ) : (activeTab === 'configuracoes' || activeTab === 'impressora') && currentUser ? (
          <ConfiguracoesView
            user={currentUser}
            onRestaurantUpdated={updateRestaurante}
            currentPlan={currentPlan}
            onNavigateToPlanos={() => setActiveTab('planos')}
            initialSubTab={activeTab === 'impressora' ? 'impressora' : undefined}
          />
        ) : activeTab === 'avaliacoes' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="avaliacoes"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <AvaliacoesView
              restaurante={restaurante}
              user={currentUser}
              onUpdateRestaurante={updateRestaurante}
            />
          )
        ) : activeTab === 'whatsapp' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="whatsapp"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <WhatsAppChatView
              user={currentUser}
              requestedConversaId={requestedWhatsappConversaId}
              onRequestedConversaHandled={() => setRequestedWhatsappConversaId(null)}
            />
          )
        ) : activeTab === 'juninho' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="juninho"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <JuninhoView
              restaurante={restaurante}
              user={currentUser}
            />
          )
        ) : activeTab === 'pixels' && currentUser ? (
          currentPlan === 'basico' ? (
            <PlanoBloqueadoView
              tabName="pixels"
              onNavigateToPlanos={() => setActiveTab('planos')}
            />
          ) : (
            <PixelsConversoesView
              restaurante={restaurante}
              user={currentUser}
            />
          )
        ) : activeTab === 'integracoes' && currentUser ? (
          <IntegracoesView
            restauranteId={currentUser.restauranteId || restaurante?.id}
            restauranteNome={restaurante?.nome || currentUser.restaurantName}
          />
        ) : activeTab === 'planos' ? (
          <PlanosView
            currentPlan={currentPlan}
          />
        ) : null}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-stone-200/90 px-2 py-1.5 flex items-center justify-around shadow-lg">
        <button
          type="button"
          onClick={() => setActiveTab('pedidos')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-bold transition-all relative ${
            activeTab === 'pedidos'
              ? 'text-orange-600 font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <ClipboardList className="w-5 h-5 mb-0.5" />
          <span>Pedidos</span>
          {activeOrdersCount > 0 && (
            <span className="absolute top-0 right-1.5 px-1.5 py-0.2 bg-orange-600 text-white rounded-full text-[9px] font-black leading-tight">
              {activeOrdersCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cardapio')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'cardapio'
              ? 'text-orange-600 font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <UtensilsCrossed className="w-5 h-5 mb-0.5" />
          <span>Cardápio</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('configuracoes')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'configuracoes'
              ? 'text-orange-600 font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Store className="w-5 h-5 mb-0.5" />
          <span>Restaurante</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clientes')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'clientes'
              ? 'text-orange-600 font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span>Clientes</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-bold text-stone-500 hover:text-stone-800 transition-all"
        >
          <Menu className="w-5 h-5 mb-0.5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Order Details Modal */}
      <OrderDetailsModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onAdvanceStatus={handleAdvanceStatus}
        onRequestCancel={(order) => setCancelModalOrder(order)}
      />

      {/* Cancel Order Confirmation Modal */}
      <CancelOrderModal
        order={cancelModalOrder}
        isOpen={!!cancelModalOrder}
        onClose={() => setCancelModalOrder(null)}
        onConfirmCancel={handleConfirmCancelOrder}
      />

      {/* New Order Modal */}
      <NewOrderModal
        isOpen={isNewOrderOpen}
        onClose={() => setIsNewOrderOpen(false)}
        onCreateOrder={handleCreateOrder}
        nextOrderNumber={nextOrderNumber}
        restauranteId={currentUser?.restauranteId || restaurante?.id}
        empresaId={currentUser?.empresaId || restaurante?.empresa_id}
      />

      {/* Notificações que sobrepõem a tela (Novos Pedidos e WhatsApp) */}
      <RealtimeOverlayNotifications
        notifications={overlayNotifications}
        onDismiss={dismissOverlayNotification}
        onViewOrder={(notif: OrderOverlayNotification) => {
          dismissOverlayNotification(notif.id);
          setActiveTab('pedidos');
          setOrderSubTab('andamento');
          const found = orders.find((o) => o.id === notif.orderId);
          if (found) {
            setSelectedOrder(found);
          }
        }}
        onAcceptOrder={(notif: OrderOverlayNotification) => {
          dismissOverlayNotification(notif.id);
          setActiveTab('pedidos');
          setOrderSubTab('andamento');
          void handleAdvanceStatus(notif.orderId, 'em_preparo');
        }}
        onOpenWhatsAppConversa={(notif: WhatsAppOverlayNotification) => {
          dismissOverlayNotification(notif.id);
          setRequestedWhatsappConversaId(notif.conversaId);
          setActiveTab('whatsapp');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <RestaurantProvider>
      <PrinterProvider>
        <AppContent />
      </PrinterProvider>
    </RestaurantProvider>
  );
}
