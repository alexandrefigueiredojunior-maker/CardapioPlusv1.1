import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search,
  Send,
  Bot,
  User,
  Clock,
  Phone,
  Check,
  CheckCheck,
  AlertTriangle,
  QrCode,
  Volume2,
  VolumeX,
  ArrowLeft,
  RefreshCw,
  Sparkles,
  UserCheck,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  WifiOff,
  Radio,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { RestaurantUser, ConversaWhatsApp, MensagemWhatsApp, ModoAtendimentoWhatsApp } from '../../types';
import { useRestaurant } from '../../context/RestaurantContext';
import { supabase } from '../../lib/supabase';
import {
  fetchConversasWhatsApp,
  fetchMensagensWhatsApp,
  marcarConversaComoLida,
  toggleModoAtendimento,
  atualizarStatusConversa,
  enviarMensagemWhatsApp,
  whatsAppSoundManager,
  sortConversasByLatestMessage,
} from '../../services/whatsappChat';
import { checkDapiStatus, subscribeToDapiStatus, DapiConnectionState } from '../../services/dapi';
import { WhatsAppView } from './WhatsAppView';

interface WhatsAppChatViewProps {
  user: RestaurantUser;
}

export const WhatsAppChatView: React.FC<WhatsAppChatViewProps> = ({ user }) => {
  const { restaurante, updateRestaurante } = useRestaurant();
  const restauranteId = restaurante?.id || user.restauranteId;
  const restauranteRef = useRef(restaurante);
  restauranteRef.current = restaurante;

  // Estados de Dados
  const [conversas, setConversas] = useState<ConversaWhatsApp[]>([]);
  const [selectedConversaId, setSelectedConversaId] = useState<string | null>(null);
  const [mensagens, setMensagens] = useState<MensagemWhatsApp[]>([]);
  const [isLoadingConversas, setIsLoadingConversas] = useState(true);
  const [isLoadingMensagens, setIsLoadingMensagens] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [inputTexto, setInputTexto] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);

  // Estado de carregamento e erro da alternância do Juninho
  const [updatingModoConversaId, setUpdatingModoConversaId] = useState<string | null>(null);
  const [modoError, setModoError] = useState<string | null>(null);

  // Filtros e Busca
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'todos' | 'aguardando' | 'manual' | 'automatico'>('todos');

  // Modal de Conexão D-API / QR Code
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false);

  // Alerta sonoro ativado/desativado
  const [soundEnabled, setSoundEnabled] = useState(true);

  // =========================================================================
  // STATUS DINÂMICO DA CONEXÃO D-API
  // Sincronização automática a cada 10s e Supabase Realtime
  // =========================================================================
  const [connectionState, setConnectionState] = useState<DapiConnectionState>(() => {
    const raw = (restaurante?.dapi_status || user.dapi_status || '').toLowerCase();
    if (raw === 'connected') return 'connected';
    if (raw === 'expired' || raw === 'token_expired') return 'expired';
    if (raw === 'connecting') return 'connecting';
    return 'disconnected';
  });
  const [isCheckingConnection, setIsCheckingConnection] = useState<boolean>(false);
  const [lastConnectionCheckTime, setLastConnectionCheckTime] = useState<string | null>(null);

  const isConnected = connectionState === 'connected';
  const isExpired = connectionState === 'expired';
  const isConnecting = connectionState === 'connecting';

  // Guardas de concorrência e ciclo de vida
  const isCheckingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  /**
   * Consulta o estado real da sessão na D-API e atualiza imediatamente a interface e o banco.
   * Evita requisições simultâneas utilizando isCheckingRef.
   */
  const checkConnection = useCallback(
    async (isManual = false) => {
      if (!restauranteId) return;
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;

      if (isManual) {
        setIsCheckingConnection(true);
      }

      try {
        const currentRest = restauranteRef.current;
        const res = await checkDapiStatus(restauranteId, currentRest?.dapi_session_id);

        if (!isMountedRef.current) return;
        setLastConnectionCheckTime(new Date().toLocaleTimeString('pt-BR'));

        let resolvedState: DapiConnectionState = 'disconnected';
        if (res.status === 'connected' || res.connected) {
          resolvedState = 'connected';
        } else if (res.isExpired || res.status === 'expired') {
          resolvedState = 'expired';
        } else if (res.status === 'connecting') {
          resolvedState = 'connecting';
        } else if (res.status === 'qrcode') {
          resolvedState = 'qrcode';
        } else if (res.status === 'error') {
          resolvedState = 'error';
        } else {
          resolvedState = 'disconnected';
        }

        setConnectionState(resolvedState);

        // Se o restaurante no contexto possuir status divergente, atualiza
        if (currentRest && currentRest.dapi_status !== resolvedState) {
          updateRestaurante({
            ...currentRest,
            dapi_status: resolvedState,
          });
        }
      } catch (err) {
        console.warn('[WhatsAppChatView] Falha ao verificar status da conexão D-API:', err);
      } finally {
        isCheckingRef.current = false;
        if (isMountedRef.current) {
          setIsCheckingConnection(false);
        }
      }
    },
    [restauranteId, updateRestaurante]
  );

  /**
   * Monitora em tempo real a coluna dapi_status da tabela restaurantes via Supabase Realtime
   */
  useEffect(() => {
    if (!restauranteId) return;

    const unsubscribe = subscribeToDapiStatus(restauranteId, (newStatus, updatedRow) => {
      if (!isMountedRef.current) return;
      const normalized = (newStatus || '').toLowerCase();
      const currentRest = restauranteRef.current;

      let resolvedState: DapiConnectionState = 'disconnected';
      if (normalized === 'connected') {
        resolvedState = 'connected';
      } else if (normalized === 'expired' || normalized === 'token_expired') {
        resolvedState = 'expired';
      } else if (normalized === 'connecting') {
        resolvedState = 'connecting';
      } else if (normalized === 'qrcode') {
        resolvedState = 'qrcode';
      } else {
        resolvedState = 'disconnected';
      }

      setConnectionState(resolvedState);

      if (currentRest && currentRest.dapi_status !== resolvedState) {
        updateRestaurante({
          ...currentRest,
          dapi_status: resolvedState,
          ...(updatedRow || {}),
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [restauranteId, updateRestaurante]);

  /**
   * Polling automático a cada 10 segundos enquanto a tela WhatsApp estiver montada.
   * Não consome requisições desnecessárias quando a aba do navegador estiver oculta.
   */
  useEffect(() => {
    isMountedRef.current = true;
    if (!restauranteId) return;

    // Checagem imediata ao montar
    checkConnection(false);

    // Intervalo de 10 segundos
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      checkConnection(false);
    }, 10000);

    // Ao voltar para a aba do navegador, revalida imediatamente
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkConnection(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [restauranteId, checkConnection]);

  // Sincroniza estado caso o restaurante no contexto seja alterado externamente
  useEffect(() => {
    const raw = (restaurante?.dapi_status || user.dapi_status || '').toLowerCase();
    if (raw === 'connected') setConnectionState('connected');
    else if (raw === 'expired' || raw === 'token_expired') setConnectionState('expired');
    else if (raw === 'connecting') setConnectionState('connecting');
    else if (raw === 'disconnected' || raw === 'logged_out' || raw === 'desconectado') setConnectionState('disconnected');
  }, [restaurante?.dapi_status, user.dapi_status]);

  // Referência para auto-scroll das mensagens
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Limpa erro de modo de atendimento ao trocar de conversa
  useEffect(() => {
    setModoError(null);
  }, [selectedConversaId]);

  // Conversa atualmente selecionada
  const selectedConversa = useMemo(() => {
    return conversas.find((c) => c.id === selectedConversaId) || null;
  }, [conversas, selectedConversaId]);

  const scrollToBottom = (smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  };

  /**
   * 1. Carga inicial das conversas do restaurante autenticado
   */
  const loadConversas = useCallback(async () => {
    if (!restauranteId) return;
    setIsLoadingConversas(true);
    try {
      const data = await fetchConversasWhatsApp(restauranteId);
      setConversas(data);

      // Se há conversas e nenhuma selecionada em desktop, seleciona a primeira
      if (data.length > 0 && !selectedConversaId && window.innerWidth >= 768) {
        setSelectedConversaId(data[0].id);
      }
    } catch (err) {
      console.warn('[WhatsAppChatView] Falha ao carregar conversas:', err);
    } finally {
      setIsLoadingConversas(false);
    }
  }, [restauranteId, selectedConversaId]);

  useEffect(() => {
    loadConversas();
  }, [loadConversas]);

  /**
   * 2. Supabase Realtime para a tabela `conversas_whatsapp`
   * Monitora novas conversas, atualizações de status e mensagens não lidas
   */
  useEffect(() => {
    if (!restauranteId) return;

    const channel = supabase
      .channel(`conversas_whatsapp_realtime_${restauranteId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversas_whatsapp',
          filter: `restaurante_id=eq.${restauranteId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const nova = payload.new as ConversaWhatsApp;
            setConversas((prev) => {
              if (prev.some((c) => c.id === nova.id)) return prev;
              return sortConversasByLatestMessage([nova, ...prev]);
            });

            // Dispara alerta se entrar aguardando atendente
            if (nova.status === 'aguardando_atendente' && soundEnabled) {
              whatsAppSoundManager.triggerAlertIfNew(nova.id);
            }
          } else if (payload.eventType === 'UPDATE') {
            const atualizada = payload.new as ConversaWhatsApp;
            setConversas((prev) => {
              const updated = prev.map((c) => (c.id === atualizada.id ? { ...c, ...atualizada } : c));
              return sortConversasByLatestMessage(updated);
            });

            // Dispara alerta se entrar em aguardando_atendente
            if (atualizada.status === 'aguardando_atendente' && soundEnabled) {
              whatsAppSoundManager.triggerAlertIfNew(atualizada.id);
            }
          } else if (payload.eventType === 'DELETE') {
            const removida = payload.old as { id: string };
            setConversas((prev) => prev.filter((c) => c.id !== removida.id));
            if (selectedConversaId === removida.id) {
              setSelectedConversaId(null);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restauranteId, soundEnabled, selectedConversaId]);

  /**
   * 3. Carrega as mensagens ao selecionar uma conversa
   */
  useEffect(() => {
    if (!selectedConversaId) {
      setMensagens([]);
      return;
    }

    let isCancelled = false;
    setIsLoadingMensagens(true);

    fetchMensagensWhatsApp(selectedConversaId)
      .then((data) => {
        if (!isCancelled) {
          setMensagens(data);
          setTimeout(() => scrollToBottom(false), 50);
        }
      })
      .finally(() => {
        if (!isCancelled) setIsLoadingMensagens(false);
      });

    // Marca mensagens como lidas
    marcarConversaComoLida(selectedConversaId).then((success) => {
      if (success) {
        setConversas((prev) =>
          prev.map((c) => (c.id === selectedConversaId ? { ...c, mensagens_nao_lidas: 0 } : c))
        );
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [selectedConversaId]);

  /**
   * 4. Supabase Realtime para a tabela `mensagens_whatsapp`
   * Monitora novas mensagens recebidas ou enviadas em qualquer conversa.
   * Reordena a lista imediatamente pela data da mensagem e atualiza a prévia.
   */
  useEffect(() => {
    if (!restauranteId) return;

    const channel = supabase
      .channel(`mensagens_whatsapp_realtime_${restauranteId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'mensagens_whatsapp',
        },
        (payload) => {
          const novaMsg = payload.new as MensagemWhatsApp;
          if (!novaMsg || !novaMsg.conversa_id) return;

          const msgTime = novaMsg.created_at || new Date().toISOString();

          // Se pertencer à conversa atualmente aberta, adiciona na lista de mensagens
          if (novaMsg.conversa_id === selectedConversaId) {
            setMensagens((prev) => {
              if (prev.some((m) => m.id === novaMsg.id)) return prev;
              return [...prev, novaMsg];
            });
            setTimeout(() => scrollToBottom(true), 60);

            // Zera contagem de não lidas para a conversa aberta
            marcarConversaComoLida(selectedConversaId);
          }

          // Atualiza a conversa correspondente na lista e reordena imediatamente para o topo
          setConversas((prev) => {
            const existe = prev.some((c) => c.id === novaMsg.conversa_id);
            if (!existe) {
              loadConversas();
              return prev;
            }

            const updatedList = prev.map((c) => {
              if (c.id === novaMsg.conversa_id) {
                const isSelected = c.id === selectedConversaId;
                const unreadIncrement = !isSelected && novaMsg.remetente === 'cliente' ? 1 : 0;
                return {
                  ...c,
                  ultima_mensagem: novaMsg.conteudo,
                  ultima_mensagem_em: msgTime,
                  updated_at: msgTime,
                  mensagens_nao_lidas: (c.mensagens_nao_lidas || 0) + unreadIncrement,
                };
              }
              return c;
            });

            return sortConversasByLatestMessage(updatedList);
          });

          // Atualiza também no Supabase para manter o banco sincronizado
          Promise.resolve(
            supabase
              .from('conversas_whatsapp')
              .update({
                ultima_mensagem: novaMsg.conteudo,
                ultima_mensagem_em: msgTime,
                updated_at: msgTime,
              })
              .eq('id', novaMsg.conversa_id)
          ).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restauranteId, selectedConversaId, loadConversas]);

  /**
   * 5. Envio de mensagem pelo atendente via Edge Function DAPI-SEND-MESSAGE
   */
  const handleEnviarMensagem = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedConversa || !inputTexto.trim() || isSending) return;

    const texto = inputTexto.trim();
    setIsSending(true);
    setSendError(null);

    try {
      const res = await enviarMensagemWhatsApp({
        conversaId: selectedConversa.id,
        texto,
        restauranteId: selectedConversa.restaurante_id || restauranteId,
        telefone: selectedConversa.telefone_cliente,
      });

      if (!res.success) {
        setSendError(res.error || 'Falha ao enviar mensagem pelo WhatsApp.');
        return;
      }

      setInputTexto('');

      if (res.message) {
        const msgReal = res.message;
        setMensagens((prev) => {
          if (prev.some((m) => m.id === msgReal.id)) return prev;
          return [...prev, msgReal];
        });
      }

      // Atualiza o preview e a data da última mensagem, reordenando a lista imediatamente para o topo
      const nowIso = res.message?.created_at || new Date().toISOString();
      setConversas((prev) => {
        const updated = prev.map((c) =>
          c.id === selectedConversa.id
            ? {
                ...c,
                ultima_mensagem: texto,
                ultima_mensagem_em: nowIso,
                updated_at: nowIso,
              }
            : c
        );
        return sortConversasByLatestMessage(updated);
      });

      setTimeout(() => scrollToBottom(true), 60);
    } catch (err: any) {
      console.error('[WhatsAppChatView] Erro ao enviar mensagem:', err);
      setSendError(err?.message || 'Erro inesperado ao enviar mensagem.');
    } finally {
      setIsSending(false);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
    }
  };

  /**
   * 6. Alterna modo de atendimento individual entre automático (Juninho) e manual (atendente humano)
   * Atualiza exclusivamente a conversa selecionada utilizando seu id.
   */
  const handleToggleJuninho = async (conversa: ConversaWhatsApp) => {
    if (updatingModoConversaId) return;

    const modoAnterior = conversa.modo_atendimento;
    const statusAnterior = conversa.status;
    const novoModo: ModoAtendimentoWhatsApp =
      modoAnterior === 'automatico' ? 'manual' : 'automatico';

    // Se estiver ativando o modo manual, remove também da lista de espera 'aguardando_atendente'
    const novoStatus =
      novoModo === 'manual' && statusAnterior === 'aguardando_atendente'
        ? 'em_atendimento'
        : statusAnterior;

    setUpdatingModoConversaId(conversa.id);
    setModoError(null);

    // Atualização otimista imediata para refletir o estado visualmente
    setConversas((prev) =>
      prev.map((c) =>
        c.id === conversa.id
          ? { ...c, modo_atendimento: novoModo, status: novoStatus }
          : c
      )
    );

    try {
      const res = await toggleModoAtendimento(conversa.id, novoModo);

      if (!res.success) {
        // Reverte a atualização otimista em caso de erro
        setConversas((prev) =>
          prev.map((c) =>
            c.id === conversa.id
              ? { ...c, modo_atendimento: modoAnterior, status: statusAnterior }
              : c
          )
        );
        setModoError(res.error || 'Não foi possível atualizar o modo de atendimento no Supabase.');
        return;
      }

      // Se o status da conversa também precisar ser ajustado (ex: saindo de aguardando_atendente)
      if (novoStatus !== statusAnterior) {
        await atualizarStatusConversa(conversa.id, novoStatus);
        whatsAppSoundManager.clearNotification(conversa.id);
      }
    } catch (err: any) {
      console.error('[WhatsAppChatView] Erro ao alternar atendimento:', err);
      // Reverte o estado otimista
      setConversas((prev) =>
        prev.map((c) =>
          c.id === conversa.id
            ? { ...c, modo_atendimento: modoAnterior, status: statusAnterior }
            : c
        )
      );
      setModoError(err?.message || 'Erro inesperado ao alternar atendimento do Juninho.');
    } finally {
      setUpdatingModoConversaId(null);
    }
  };

  /**
   * 7. Marca status da conversa como finalizada ou em atendimento
   */
  const handleAlterarStatus = async (novoStatus: string) => {
    if (!selectedConversa) return;
    setConversas((prev) =>
      prev.map((c) => (c.id === selectedConversa.id ? { ...c, status: novoStatus } : c))
    );
    await atualizarStatusConversa(selectedConversa.id, novoStatus);
    if (novoStatus !== 'aguardando_atendente') {
      whatsAppSoundManager.clearNotification(selectedConversa.id);
    }
  };

  // Filtragem das conversas com ordenação estrita pela data da última mensagem
  const conversasFiltradas = useMemo(() => {
    const filtradas = conversas.filter((c) => {
      // Filtro de aba
      if (filterMode === 'aguardando' && c.status !== 'aguardando_atendente') return false;
      if (filterMode === 'manual' && c.modo_atendimento !== 'manual') return false;
      if (filterMode === 'automatico' && c.modo_atendimento !== 'automatico') return false;

      // Filtro de busca
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      const matchNome = (c.nome_cliente || '').toLowerCase().includes(term);
      const matchTel = (c.telefone_cliente || '').toLowerCase().includes(term);
      const matchMsg = (c.ultima_mensagem || '').toLowerCase().includes(term);
      return matchNome || matchTel || matchMsg;
    });

    return sortConversasByLatestMessage(filtradas);
  }, [conversas, filterMode, searchTerm]);

  // Contadores
  const aguardandoCount = useMemo(() => {
    return conversas.filter((c) => c.status === 'aguardando_atendente').length;
  }, [conversas]);

  const totalNaoLidas = useMemo(() => {
    return conversas.reduce((acc, c) => acc + (c.mensagens_nao_lidas || 0), 0);
  }, [conversas]);

  // Formata hora/data amigável para lista de mensagens
  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  // Formata data amigável para cabeçalho do item da lista
  const formatListTimestamp = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const isToday =
        date.getDate() === now.getDate() &&
        date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear();

      if (isToday) {
        return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      }

      const ontem = new Date();
      ontem.setDate(ontem.getDate() - 1);
      const isOntem =
        date.getDate() === ontem.getDate() &&
        date.getMonth() === ontem.getMonth() &&
        date.getFullYear() === ontem.getFullYear();

      if (isOntem) return 'Ontem';

      return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    } catch {
      return '';
    }
  };

  // Formata número de telefone
  const formatPhone = (phone?: string) => {
    if (!phone) return '';
    const clean = phone.replace(/\D/g, '');
    if (clean.length === 11) {
      return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
    }
    if (clean.length === 13 && clean.startsWith('55')) {
      return `+55 (${clean.slice(2, 4)}) ${clean.slice(4, 9)}-${clean.slice(9)}`;
    }
    return phone;
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-65px)] bg-stone-100 overflow-hidden select-none">
      
      {/* ===================================================================== */}
      {/* BARRA SUPERIOR DE STATUS E CONTROLE DE CONEXÃO D-API */}
      {/* ===================================================================== */}
      <div className="bg-white border-b border-stone-200 px-4 py-2.5 flex items-center justify-between flex-shrink-0 z-10 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-xs">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.04 20.15C10.56 20.15 9.11 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15Z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-stone-900 text-sm">WhatsApp Web</span>
                {aguardandoCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-extrabold text-[11px] animate-pulse flex items-center gap-1 shadow-xs">
                    <AlertTriangle className="w-3 h-3" />
                    <span>{aguardandoCount} aguardando</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 hidden sm:block">
                Atendimento em tempo real com controle individual do Robô
              </p>
            </div>
          </div>
        </div>

        {/* Status da Sessão + Botão de Configuração de QR Code */}
        <div className="flex items-center gap-2">
          {/* Botão de Som */}
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? 'Silenciar alertas sonoros' : 'Ativar alertas sonoros'}
            className={`p-2 rounded-lg border text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              soundEnabled
                ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                : 'bg-stone-100 border-stone-300 text-stone-400 line-through'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <VolumeX className="w-4 h-4 text-stone-400" />
            )}
            <span className="hidden md:inline">{soundEnabled ? 'Som Ativo' : 'Mudo'}</span>
          </button>

          {/* Indicadores de Conexão D-API: Conectado, Desconectado, Token Expirado, Reconectando / Verificando */}
          {isConnected ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs transition-all"
              title={lastConnectionCheckTime ? `Conectado à D-API (Verificado às ${lastConnectionCheckTime})` : 'Conectado à D-API'}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Conectado à D-API</span>
              <span className="sm:hidden">Conectado</span>
            </span>
          ) : isExpired ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs animate-pulse transition-all"
              title="Token expirado. Clique em Gerenciar Conexão para renovar o pareamento."
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>Token Expirado</span>
            </span>
          ) : isConnecting ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200 shadow-2xs transition-all"
              title="Reconectando sessão com a D-API..."
            >
              <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin" />
              <span className="hidden sm:inline">Reconectando WhatsApp...</span>
              <span className="sm:hidden">Reconectando...</span>
            </span>
          ) : isCheckingConnection ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 shadow-2xs transition-all"
              title="Verificando status de conexão na D-API..."
            >
              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
              <span className="hidden sm:inline">Verificando conexão...</span>
              <span className="sm:hidden">Verificando...</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-100 text-stone-600 border border-stone-200 transition-all"
              title={lastConnectionCheckTime ? `Desconectado (Verificado às ${lastConnectionCheckTime})` : 'WhatsApp Desconectado'}
            >
              <WifiOff className="w-3.5 h-3.5 text-stone-400" />
              <span>Desconectado</span>
            </span>
          )}

          {/* Botão de Verificação Manual do Status */}
          <button
            type="button"
            onClick={() => checkConnection(true)}
            disabled={isCheckingConnection}
            title={lastConnectionCheckTime ? `Verificar status da D-API agora (Última checagem: ${lastConnectionCheckTime})` : 'Verificar status da D-API agora'}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 hover:text-stone-900 transition cursor-pointer disabled:opacity-50 flex items-center justify-center shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingConnection ? 'animate-spin text-emerald-600' : ''}`} />
          </button>

          {/* Abrir Modal de QR Code / Conexão */}
          <button
            type="button"
            onClick={() => setIsConnectionModalOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isConnected ? 'Gerenciar Conexão' : 'Conectar QR Code'}</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* ÁREA PRINCIPAL: LAYOUT DE 2 COLUNAS (LISTA À ESQUERDA, CHAT À DIREITA) */}
      {/* ===================================================================== */}
      <div className="flex-1 flex overflow-hidden relative">

        {/* ----------------------------------------------------------------- */}
        {/* COLUNA ESQUERDA: LISTA DE CONVERSAS */}
        {/* ----------------------------------------------------------------- */}
        <div
          className={`w-full md:w-80 lg:w-96 bg-white border-r border-stone-200 flex flex-col flex-shrink-0 transition-all duration-200 z-10 ${
            selectedConversaId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Campo de Busca */}
          <div className="p-3 border-b border-stone-100 bg-stone-50/70 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pesquisar cliente ou conversa..."
                className="w-full pl-9 pr-3 py-2 bg-white rounded-lg border border-stone-200 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs px-1"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Abas de Filtros Rápidos */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setFilterMode('todos')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'todos'
                    ? 'bg-emerald-600 text-white font-bold shadow-2xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                Todas ({conversas.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('aguardando')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  filterMode === 'aguardando'
                    ? 'bg-amber-500 text-white font-bold shadow-2xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                <span>Aguardando</span>
                {aguardandoCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-amber-600 text-white text-[9px] font-black flex items-center justify-center">
                    {aguardandoCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('manual')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'manual'
                    ? 'bg-orange-600 text-white font-bold shadow-2xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                Manual
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('automatico')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'automatico'
                    ? 'bg-emerald-600 text-white font-bold shadow-2xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                Juninho
              </button>
            </div>
          </div>

          {/* Lista de Conversas com Scroll */}
          <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
            {isLoadingConversas ? (
              <div className="p-8 text-center text-stone-400 space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-600" />
                <p className="text-xs">Carregando conversas do WhatsApp...</p>
              </div>
            ) : conversasFiltradas.length === 0 ? (
              <div className="p-8 text-center text-stone-400 space-y-2">
                <MessageSquare className="w-8 h-8 mx-auto text-stone-300" />
                <p className="text-xs font-medium text-stone-600">Nenhuma conversa encontrada</p>
                <p className="text-[11px] text-stone-400">
                  {searchTerm ? 'Tente buscar por outro termo' : 'Novas conversas de clientes aparecerão aqui automaticamente via Realtime.'}
                </p>
              </div>
            ) : (
              conversasFiltradas.map((conversa) => {
                const isSelected = conversa.id === selectedConversaId;
                const isAguardando = conversa.status === 'aguardando_atendente';
                const isRoboAtivo = conversa.modo_atendimento === 'automatico';
                const hasUnread = (conversa.mensagens_nao_lidas || 0) > 0;

                // Iniciais do cliente
                const initials = (conversa.nome_cliente || 'Cliente')
                  .split(' ')
                  .map((n) => n[0])
                  .filter(Boolean)
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();

                return (
                  <div
                    key={conversa.id}
                    onClick={() => setSelectedConversaId(conversa.id)}
                    className={`p-3.5 transition-all cursor-pointer relative group ${
                      isSelected
                        ? 'bg-emerald-50/70 border-l-4 border-emerald-600'
                        : isAguardando
                        ? 'bg-amber-50/60 hover:bg-amber-50 border-l-4 border-amber-500'
                        : 'hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Avatar do Cliente com Badge de Modo */}
                      <div className="relative flex-shrink-0">
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm shadow-2xs ${
                            isAguardando
                              ? 'bg-amber-500 text-white ring-2 ring-amber-300'
                              : isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          {initials}
                        </div>
                        {/* Indicador de Modo de Atendimento (Juninho vs Manual) */}
                        <span
                          title={isRoboAtivo ? 'Juninho ativo nesta conversa' : 'Atendimento manual ativo'}
                          className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-xs ${
                            isRoboAtivo ? 'bg-emerald-600 text-white' : 'bg-orange-500 text-white'
                          }`}
                        >
                          {isRoboAtivo ? <Bot className="w-2.5 h-2.5" /> : <User className="w-2.5 h-2.5" />}
                        </span>
                      </div>

                      {/* Informações da Conversa */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <h4
                            className={`text-xs font-bold truncate ${
                              isSelected ? 'text-emerald-950 font-extrabold' : 'text-stone-900'
                            }`}
                          >
                            {conversa.nome_cliente || 'Cliente WhatsApp'}
                          </h4>
                          <span className="text-[10px] text-stone-400 font-medium whitespace-nowrap">
                            {formatListTimestamp(conversa.ultima_mensagem_em || conversa.updated_at || conversa.created_at)}
                          </span>
                        </div>

                        {/* Telefone */}
                        <p className="text-[11px] text-stone-500 font-mono mb-1 truncate">
                          {formatPhone(conversa.telefone_cliente)}
                        </p>

                        {/* Snippet da Última Mensagem */}
                        <p
                          className={`text-xs line-clamp-1 leading-snug ${
                            hasUnread
                              ? 'text-stone-900 font-bold'
                              : 'text-stone-500'
                          }`}
                        >
                          {conversa.ultima_mensagem || 'Conversa iniciada'}
                        </p>

                        {/* Badges de Status e Não Lidas */}
                        <div className="mt-2 flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isAguardando && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white animate-pulse shadow-2xs">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                Aguardando Atendente
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                isRoboAtivo
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-orange-50 text-orange-700 border border-orange-200'
                              }`}
                            >
                              {isRoboAtivo ? <Bot className="w-2.5 h-2.5 text-emerald-600" /> : <User className="w-2.5 h-2.5 text-orange-600" />}
                              <span>{isRoboAtivo ? 'Juninho' : 'Manual'}</span>
                            </span>
                          </div>

                          {/* Contador de Não Lidas */}
                          {hasUnread && (
                            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-black text-[11px] flex items-center justify-center flex-shrink-0 shadow-xs animate-bounce">
                              {conversa.mensagens_nao_lidas}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* COLUNA DIREITA: HISTÓRICO DA CONVERSA E ENVIO */}
        {/* ----------------------------------------------------------------- */}
        <div
          className={`flex-1 flex flex-col bg-[#efeae2] overflow-hidden ${
            !selectedConversaId ? 'hidden md:flex' : 'flex'
          }`}
          style={{
            backgroundImage: `radial-gradient(#d1d7db 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }}
        >
          {selectedConversa ? (
            <>
              {/* Cabeçalho do Chat Selecionado */}
              <div className="bg-white border-b border-stone-200 px-4 py-3 flex items-center justify-between flex-shrink-0 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Botão Voltar (Mobile) */}
                  <button
                    type="button"
                    onClick={() => setSelectedConversaId(null)}
                    className="md:hidden p-1.5 -ml-1 text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  {/* Avatar do Cliente */}
                  <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-sm shadow-xs flex-shrink-0">
                    {(selectedConversa.nome_cliente || 'C')[0]?.toUpperCase()}
                  </div>

                  {/* Nome e Telefone */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-stone-900 text-sm truncate">
                        {selectedConversa.nome_cliente || 'Cliente'}
                      </h3>
                      {selectedConversa.status === 'aguardando_atendente' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-300 animate-pulse">
                          Aguardando
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-stone-500 font-mono">
                      <span>{formatPhone(selectedConversa.telefone_cliente)}</span>
                    </div>
                  </div>
                </div>

                {/* CONTROLE DO JUNINHO: Botão individual no cabeçalho da conversa */}
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-xl p-1 shadow-2xs">
                    {/* Indicação visual do status atual */}
                    {selectedConversa.modo_atendimento === 'automatico' ? (
                      <span className="text-[11px] font-bold px-2 py-1 rounded-lg flex items-center gap-1.5 bg-emerald-100 text-emerald-800 transition">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <Bot className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="hidden sm:inline">Juninho Ativo</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-1 rounded-lg flex items-center gap-1.5 bg-stone-200 text-stone-700 transition">
                        <User className="w-3.5 h-3.5 text-stone-600" />
                        <span className="hidden sm:inline">Manual</span>
                      </span>
                    )}

                    {/* Botão de Alternância entre Automático (Juninho) e Manual */}
                    <button
                      type="button"
                      onClick={() => handleToggleJuninho(selectedConversa)}
                      disabled={updatingModoConversaId === selectedConversa.id}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-xs disabled:opacity-60 disabled:cursor-not-allowed ${
                        selectedConversa.modo_atendimento === 'automatico'
                          ? 'bg-orange-600 hover:bg-orange-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                      title={
                        selectedConversa.modo_atendimento === 'automatico'
                          ? 'Desativar atendimento automático e assumir manualmente'
                          : 'Ativar atendimento automático pelo assistente Juninho'
                      }
                    >
                      {updatingModoConversaId === selectedConversa.id ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Atualizando...</span>
                        </>
                      ) : selectedConversa.modo_atendimento === 'automatico' ? (
                        <>
                          <User className="w-3.5 h-3.5" />
                          <span>Pausar Juninho</span>
                        </>
                      ) : (
                        <>
                          <Bot className="w-3.5 h-3.5" />
                          <span>Ativar Juninho</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Ação de Finalizar Atendimento */}
                  {selectedConversa.status !== 'finalizada' ? (
                    <button
                      type="button"
                      onClick={() => handleAlterarStatus('finalizada')}
                      title="Marcar conversa como finalizada"
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 text-xs font-medium cursor-pointer transition hidden lg:inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5 text-stone-500" />
                      <span>Concluir</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAlterarStatus('em_atendimento')}
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 text-xs font-medium cursor-pointer transition hidden lg:inline-flex"
                    >
                      <span>Reabrir</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Mensagem de Erro na alternância do modo de atendimento (se houver) */}
              {modoError && (
                <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700 flex items-center justify-between gap-2 shadow-2xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                    <span className="truncate">
                      <strong>Erro ao atualizar modo:</strong> {modoError}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModoError(null)}
                    className="text-red-500 hover:text-red-800 font-bold px-1.5 py-0.5 rounded text-xs cursor-pointer flex-shrink-0"
                    title="Fechar aviso de erro"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Banner de Aviso de Modo de Atendimento */}
              <div
                className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
                  selectedConversa.modo_atendimento === 'automatico'
                    ? 'bg-emerald-50/90 text-emerald-950 border-emerald-100'
                    : 'bg-orange-50/90 text-orange-950 border-orange-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {selectedConversa.modo_atendimento === 'automatico' ? (
                    <>
                      <Bot className="w-4 h-4 text-emerald-600 animate-pulse flex-shrink-0" />
                      <span className="truncate sm:overflow-visible sm:whitespace-normal">
                        <strong>Juninho Ativo:</strong> O assistente virtual está respondendo as dúvidas e recebendo pedidos deste cliente automaticamente pelo WhatsApp.
                      </span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-4 h-4 text-orange-600 flex-shrink-0" />
                      <span className="truncate sm:overflow-visible sm:whitespace-normal">
                        <strong>Atendimento Manual:</strong> O Juninho está pausado. Você ou sua equipe assumiram o controle desta conversa.
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleJuninho(selectedConversa)}
                  disabled={updatingModoConversaId === selectedConversa.id}
                  className="font-bold underline cursor-pointer hover:opacity-80 ml-2 whitespace-nowrap text-xs flex-shrink-0 disabled:opacity-50"
                >
                  {updatingModoConversaId === selectedConversa.id
                    ? 'Atualizando...'
                    : selectedConversa.modo_atendimento === 'automatico'
                    ? 'Pausar e Atender'
                    : 'Reativar Juninho'}
                </button>
              </div>

              {/* Área de Histórico de Mensagens com Scroll */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
                {isLoadingMensagens ? (
                  <div className="flex items-center justify-center h-full text-stone-500 text-xs gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
                    <span>Carregando histórico de mensagens...</span>
                  </div>
                ) : mensagens.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center text-stone-500 space-y-2">
                    <div className="w-12 h-12 rounded-full bg-white/80 shadow-xs flex items-center justify-center text-stone-400">
                      <MessageSquare className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-stone-700">Nenhuma mensagem registrada</p>
                    <p className="text-xs text-stone-500 max-w-sm">
                      Envie uma mensagem abaixo para iniciar o diálogo com o cliente no WhatsApp.
                    </p>
                  </div>
                ) : (
                  mensagens.map((msg) => {
                    const isCliente = msg.remetente === 'cliente';
                    const isRobo = msg.remetente === 'robo';
                    const isAtendente = msg.remetente === 'atendente';

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isCliente ? 'items-start' : 'items-end'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-xs relative transition-all ${
                            isCliente
                              ? 'bg-white text-stone-900 rounded-tl-xs border border-stone-200/60'
                              : isRobo
                              ? 'bg-indigo-50/95 text-stone-900 rounded-tr-xs border border-indigo-200/90'
                              : 'bg-[#d9fdd3] text-stone-900 rounded-tr-xs border border-emerald-300/60'
                          }`}
                        >
                          {/* Badge de Identificação do Remetente */}
                          <div className="flex items-center justify-between gap-3 mb-1 text-[10px] font-bold pb-1 border-b border-black/5">
                            {isCliente && (
                              <span className="text-stone-600 flex items-center gap-1">
                                <User className="w-3 h-3 text-stone-500" />
                                <span>{selectedConversa.nome_cliente || 'Cliente'}</span>
                              </span>
                            )}
                            {isRobo && (
                              <span className="text-emerald-800 flex items-center gap-1 font-extrabold">
                                <Bot className="w-3 h-3 text-emerald-600" />
                                <span>Juninho (Assistente)</span>
                              </span>
                            )}
                            {isAtendente && (
                              <span className="text-emerald-800 flex items-center gap-1 font-extrabold">
                                <UserCheck className="w-3 h-3 text-emerald-700" />
                                <span>Atendente Humano</span>
                              </span>
                            )}

                            {/* Hora */}
                            <span className="text-[10px] font-medium text-stone-400">
                              {formatTime(msg.created_at)}
                            </span>
                          </div>

                          {/* Conteúdo da Mensagem */}
                          <div className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {msg.conteudo}
                          </div>

                          {/* Indicador de Status de Entrega para Atendente */}
                          {!isCliente && (
                            <div className="flex items-center justify-end gap-1 mt-1">
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Barra de Digitação e Envio */}
              <div className="bg-white border-t border-stone-200 p-3 sm:p-4 flex-shrink-0">
                {/* Mensagem de Erro no Envio */}
                {sendError && (
                  <div className="mb-2.5 max-w-4xl mx-auto px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-2 shadow-2xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      <span className="truncate">
                        <strong>Erro ao enviar:</strong> {sendError}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSendError(null)}
                      className="text-red-500 hover:text-red-700 font-bold px-1.5 py-0.5 rounded text-xs cursor-pointer flex-shrink-0"
                      title="Fechar aviso de erro"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleEnviarMensagem}
                  className="flex items-end gap-2 max-w-4xl mx-auto"
                >
                  <div className="flex-1 bg-stone-100 rounded-2xl border border-stone-200 px-3 py-2 focus-within:ring-2 focus-within:ring-emerald-500/30 focus-within:border-emerald-500 focus-within:bg-white transition flex items-center">
                    <textarea
                      ref={textareaRef}
                      value={inputTexto}
                      onChange={(e) => {
                        setInputTexto(e.target.value);
                        if (sendError) setSendError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleEnviarMensagem();
                        }
                      }}
                      placeholder="Digite uma mensagem como atendente... (Pressione Enter para enviar)"
                      rows={1}
                      disabled={isSending}
                      className="w-full bg-transparent resize-none text-xs sm:text-sm text-stone-800 placeholder-stone-400 focus:outline-none max-h-24 scrollbar-thin disabled:opacity-70"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!inputTexto.trim() || isSending}
                    className="h-10 w-10 sm:w-auto sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer flex-shrink-0"
                  >
                    {isSending ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span className="hidden sm:inline">Enviar</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="flex items-center justify-between text-[11px] text-stone-400 mt-2 px-1">
                  <span>Enviando como <strong>Atendente</strong> para {formatPhone(selectedConversa.telefone_cliente)}</span>
                  <span className="hidden sm:inline">Shift + Enter para quebra de linha</span>
                </div>
              </div>
            </>
          ) : (
            /* Tela Vazia: Nenhuma Conversa Selecionada */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white/70 backdrop-blur-xs">
              <div className="max-w-md space-y-4">
                <div className="w-20 h-20 rounded-3xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-10 h-10">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.04 20.15C10.56 20.15 9.11 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15Z" />
                  </svg>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-stone-900">
                    WhatsApp Cardápio Plus
                  </h2>
                  <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                    Selecione uma conversa ao lado para visualizar o histórico de mensagens, atender chamados de suporte e controlar o atendimento automático do Juninho.
                  </p>
                </div>

                <div className="pt-2 grid grid-cols-2 gap-2 text-left">
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                      <Bot className="w-4 h-4 text-emerald-600" />
                      <span>Juninho Automático</span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">
                      Responde clientes e monta pedidos automaticamente pelo WhatsApp.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                      <UserCheck className="w-4 h-4 text-orange-600" />
                      <span>Atendimento Manual</span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">
                      Pause o Juninho a qualquer momento para conversar diretamente com seu cliente.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL DE GERENCIAMENTO DA CONEXÃO D-API & QR CODE */}
      {/* ===================================================================== */}
      {isConnectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-stone-200">
            <div className="sticky top-0 bg-white border-b border-stone-200 px-6 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-stone-900 text-base">
                  Configurações de Conexão WhatsApp (D-API)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsConnectionModalOpen(false);
                  checkConnection(true);
                }}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-6">
              <WhatsAppView user={user} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
