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
  CheckCircle2,
  WifiOff,
  Loader2,
  Smile,
  MoreVertical,
  X,
  Lock,
  MessageSquare,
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

// Textura sutil do papel de parede clássico do WhatsApp Web
const WHATSAPP_WALLPAPER_SVG = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320' viewBox='0 0 320 320' opacity='0.05'><g fill='%23000000'><path d='M40 30h20v20H40zM120 80h15v15h-15zM220 50h20v20h-20zM60 160h15v15H60zM180 140h20v20h-20zM260 190h15v15h-15zM90 240h20v20H90zM200 250h15v15h-15zM30 220l10-10 10 10-10 10zM150 30l10-10 10 10-10 10zM250 120l10-10 10 10-10 10zM140 210l10-10 10 10-10 10z'/><circle cx='80' cy='90' r='8'/><circle cx='170' cy='90' r='6'/><circle cx='270' cy='40' r='7'/><circle cx='120' cy='170' r='9'/><circle cx='230' cy='170' r='6'/><circle cx='40' cy='120' r='7'/><circle cx='160' cy='270' r='8'/><circle cx='250' cy='240' r='7'/></g></svg>")`;

interface WhatsAppChatViewProps {
  user: RestaurantUser;
  requestedConversaId?: string | null;
  onRequestedConversaHandled?: () => void;
}

export const WhatsAppChatView: React.FC<WhatsAppChatViewProps> = ({
  user,
  requestedConversaId,
  onRequestedConversaHandled,
}) => {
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

  // Imagens com erro de carregamento (fallback para iniciais)
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(new Set());

  // Estado de carregamento e erro da alternância do Juninho
  const [updatingModoConversaId, setUpdatingModoConversaId] = useState<string | null>(null);
  const [modoError, setModoError] = useState<string | null>(null);

  // Filtros e Busca (Estilo WhatsApp Web: Todas, Aguardando/Não lidas, Manual, Juninho)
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

  // Guardas de concorrência e desmontagem
  const isCheckingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  // Referência para auto-scroll das mensagens e textarea
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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
        console.warn('[WhatsAppChatView] Falha ao verificar conexão D-API:', err);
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

  // Limpa erro de modo de atendimento ao trocar de conversa
  useEffect(() => {
    setModoError(null);
  }, [selectedConversaId]);

  // Conversa atualmente selecionada
  const selectedConversa = useMemo(() => {
    return conversas.find((c) => c.id === selectedConversaId) || null;
  }, [conversas, selectedConversaId]);

  // Referências estáveis para callbacks assíncronos e Realtime (evita re-subscrições redundantes)
  const selectedConversaIdRef = useRef(selectedConversaId);
  selectedConversaIdRef.current = selectedConversaId;

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const conversasRef = useRef(conversas);
  conversasRef.current = conversas;

  // Evita consultar repetidamente a foto de perfil da mesma conversa nesta sessão.
  const avatarRequestsRef = useRef<Set<string>>(new Set());

  const scrollToBottom = (smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  };

  /**
   * Seleciona uma conversa, desbloqueia áudio se necessário, zera imediatamente o contador
   * de mensagens não lidas na interface e persiste no banco de dados Supabase.
   */
  const handleSelectConversa = useCallback((conversaId: string) => {
    if (!conversaId) return;

    whatsAppSoundManager.ensureAudioUnlocked();

    setSelectedConversaId(conversaId);

    // Zera contagem de não lidas na interface imediatamente e exclusivamente para a conversa selecionada
    setConversas((prev) =>
      prev.map((c) => (c.id === conversaId ? { ...c, mensagens_nao_lidas: 0 } : c))
    );

    // Persiste no banco Supabase exclusivamente para o ID desta conversa
    marcarConversaComoLida(conversaId);
  }, []);

  useEffect(() => {
    if (!requestedConversaId) return;
    handleSelectConversa(requestedConversaId);
    onRequestedConversaHandled?.();
  }, [requestedConversaId, handleSelectConversa, onRequestedConversaHandled]);

  /**
   * 1. Carga inicial das conversas do restaurante autenticado
   * Ordena estritamente pela data da última mensagem
   * NUNCA seleciona automaticamente nenhuma conversa ao abrir a tela ou carregar a lista,
   * garantindo que nenhum indicador de mensagens não lidas seja apagado.
   */
  const loadConversas = useCallback(async () => {
    if (!restauranteId) return;
    setIsLoadingConversas(true);
    try {
      const data = await fetchConversasWhatsApp(restauranteId);

      // Preserva o estado de não lidas e mantém a conversa atualmente selecionada com 0 apenas se estiver aberta
      setConversas(
        data.map((c) => {
          if (selectedConversaIdRef.current && c.id === selectedConversaIdRef.current) {
            return { ...c, mensagens_nao_lidas: 0 };
          }
          return c;
        })
      );
    } catch (err) {
      console.warn('[WhatsAppChatView] Falha ao carregar conversas:', err);
    } finally {
      setIsLoadingConversas(false);
    }
  }, [restauranteId]);

  useEffect(() => {
    loadConversas();
  }, [loadConversas]);

  useEffect(() => {
    if (!restauranteId || conversas.length === 0) return;

    let cancelled = false;

    const carregarFotosPendentes = async () => {
      const pendentes = conversas.filter((conversa) => {
        const foto = conversa.foto_perfil || (conversa as any).foto_url || (conversa as any).avatar_url;
        return !foto && !avatarRequestsRef.current.has(conversa.id);
      });

      if (pendentes.length === 0) return;

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken || cancelled) return;

      for (const conversa of pendentes) {
        if (cancelled) break;
        avatarRequestsRef.current.add(conversa.id);

        try {
          const response = await fetch(`/api/dapi/conversas/${encodeURIComponent(conversa.id)}/avatar`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
          });
          const result = await response.json().catch(() => null);

          if (response.ok && result?.success && typeof result.avatar === 'string') {
            setConversas((prev) =>
              prev.map((item) =>
                item.id === conversa.id ? { ...item, foto_perfil: result.avatar } : item
              )
            );
          } else if (response.status >= 500) {
            // Permite nova tentativa em uma próxima atualização da lista se houver falha temporária.
            avatarRequestsRef.current.delete(conversa.id);
            console.warn('[WhatsAppChatView] Não foi possível carregar a foto:', result?.error);
          }
        } catch (error) {
          avatarRequestsRef.current.delete(conversa.id);
          console.warn('[WhatsAppChatView] Falha ao consultar foto do contato:', error);
        }
      }
    };

    carregarFotosPendentes();

    return () => {
      cancelled = true;
    };
  }, [conversas, restauranteId]);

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
            if (nova.status === 'aguardando_atendente' && soundEnabledRef.current) {
              whatsAppSoundManager.triggerAlertIfNew(nova.id);
            }
          } else if (payload.eventType === 'UPDATE') {
            const atualizada = payload.new as ConversaWhatsApp;
            setConversas((prev) => {
              const updated = prev.map((c) => {
                if (c.id === atualizada.id) {
                  const isSelected = c.id === selectedConversaIdRef.current;
                  const unreadFromDb =
                    typeof atualizada.mensagens_nao_lidas === 'number'
                      ? atualizada.mensagens_nao_lidas
                      : (c.mensagens_nao_lidas || 0);

                  return {
                    ...c,
                    ...atualizada,
                    mensagens_nao_lidas: isSelected ? 0 : unreadFromDb,
                  };
                }
                return c;
              });
              return sortConversasByLatestMessage(updated);
            });

            // Dispara alerta se entrar em aguardando_atendente
            if (atualizada.status === 'aguardando_atendente' && soundEnabledRef.current) {
              whatsAppSoundManager.triggerAlertIfNew(atualizada.id);
            }
          } else if (payload.eventType === 'DELETE') {
            const removida = payload.old as { id: string };
            setConversas((prev) => prev.filter((c) => c.id !== removida.id));
            if (selectedConversaIdRef.current === removida.id) {
              setSelectedConversaId(null);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restauranteId]);

  /**
   * 3. Carrega as mensagens ao selecionar uma conversa
   * Busca exclusivamente as mensagens da conversa selecionada.
   * A marcação como lida é executada na seleção deliberada do usuário (handleSelectConversa).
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

    return () => {
      isCancelled = true;
    };
  }, [selectedConversaId]);

  /**
   * 4. Supabase Realtime para a tabela `mensagens_whatsapp`
   * Monitora novas mensagens recebidas ou enviadas em qualquer conversa.
   * Reproduz som para mensagens recebidas de clientes e reordena imediatamente a lista.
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
          const currentSelectedId = selectedConversaIdRef.current;
          const isSelected = novaMsg.conversa_id === currentSelectedId;
          const isCliente = novaMsg.remetente === 'cliente';

          // 1. SOM DE NOTIFICAÇÃO:
          // Toca som exclusivamente para mensagens recebidas do cliente (remetente === 'cliente')
          // Não toca para mensagens enviadas pelo próprio restaurante ('atendente') ou pelo Juninho ('robo')
          // Toca mesmo se o usuário estiver vendo outra conversa ou a conversa atual
          if (isCliente && soundEnabledRef.current) {
            whatsAppSoundManager.playIncomingMessageSound(novaMsg.id);
          }

          // 2. Se pertencer à conversa atualmente aberta, adiciona na janela de chat
          if (isSelected) {
            setMensagens((prev) => {
              if (prev.some((m) => m.id === novaMsg.id)) return prev;
              return [...prev, novaMsg];
            });
            setTimeout(() => scrollToBottom(true), 60);

            // Marca conversa como lida no Supabase
            marcarConversaComoLida(currentSelectedId);
          }

          // 3. Atualiza a conversa na lista, incrementa mensagens não lidas e reordena para o topo
          let computedUnreadForDb: number | null = null;
          setConversas((prev) => {
            const existe = prev.some((c) => c.id === novaMsg.conversa_id);
            if (!existe) {
              loadConversas();
              return prev;
            }

            const updatedList = prev.map((c) => {
              if (c.id === novaMsg.conversa_id) {
                const unreadCount = isSelected
                  ? 0
                  : isCliente
                  ? (c.mensagens_nao_lidas || 0) + 1
                  : (c.mensagens_nao_lidas || 0);

                computedUnreadForDb = unreadCount;

                return {
                  ...c,
                  ultima_mensagem: novaMsg.conteudo,
                  ultima_mensagem_em: msgTime,
                  updated_at: msgTime,
                  mensagens_nao_lidas: unreadCount,
                };
              }
              return c;
            });

            return sortConversasByLatestMessage(updatedList);
          });

          // 4. Sincroniza também no Supabase para manter a contagem de não lidas e o horário persistidos
          const updatePayload: Record<string, any> = {
            ultima_mensagem: novaMsg.conteudo,
            ultima_mensagem_em: msgTime,
            updated_at: msgTime,
          };

          if (isSelected) {
            updatePayload.mensagens_nao_lidas = 0;
          } else if (isCliente) {
            const currentConv = conversasRef.current.find((c) => c.id === novaMsg.conversa_id);
            const calculated = (currentConv?.mensagens_nao_lidas || 0) + 1;
            updatePayload.mensagens_nao_lidas = computedUnreadForDb !== null ? computedUnreadForDb : calculated;
          }

          Promise.resolve(
            supabase
              .from('conversas_whatsapp')
              .update(updatePayload)
              .eq('id', novaMsg.conversa_id)
          ).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restauranteId, loadConversas]);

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
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }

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
   */
  const handleToggleJuninho = async (conversa: ConversaWhatsApp) => {
    if (updatingModoConversaId) return;

    const modoAnterior = conversa.modo_atendimento;
    const statusAnterior = conversa.status;
    const novoModo: ModoAtendimentoWhatsApp =
      modoAnterior === 'automatico' ? 'manual' : 'automatico';

    const novoStatus =
      novoModo === 'manual' && statusAnterior === 'aguardando_atendente'
        ? 'em_atendimento'
        : statusAnterior;

    setUpdatingModoConversaId(conversa.id);
    setModoError(null);

    // Atualização otimista imediata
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

      if (novoStatus !== statusAnterior) {
        await atualizarStatusConversa(conversa.id, novoStatus);
        whatsAppSoundManager.clearNotification(conversa.id);
      }
    } catch (err: any) {
      console.error('[WhatsAppChatView] Erro ao alternar atendimento:', err);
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
      if (filterMode === 'aguardando' && c.status !== 'aguardando_atendente' && (c.mensagens_nao_lidas || 0) === 0) return false;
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
    return conversas.filter((c) => c.status === 'aguardando_atendente' || (c.mensagens_nao_lidas || 0) > 0).length;
  }, [conversas]);

  // Formata hora amigável para mensagens (HH:mm)
  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  // Formata data amigável para a lista lateral (ex: 14:22, Ontem, 08/11/2026)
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

  // Separador de datas no chat estilo WhatsApp Web (HOJE, ONTEM, 24 DE OUTUBRO)
  const getMessageDateDivider = (isoString?: string): string => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const isToday =
        date.getDate() === now.getDate() &&
        date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear();
      if (isToday) return 'HOJE';

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const isYesterday =
        date.getDate() === yesterday.getDate() &&
        date.getMonth() === yesterday.getMonth() &&
        date.getFullYear() === yesterday.getFullYear();
      if (isYesterday) return 'ONTEM';

      const monthNames = [
        'JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO',
        'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
      ];
      const day = date.getDate();
      const month = monthNames[date.getMonth()];
      const isThisYear = date.getFullYear() === now.getFullYear();
      return isThisYear ? `${day} DE ${month}` : `${day} DE ${month} DE ${date.getFullYear()}`;
    } catch {
      return '';
    }
  };

  const getMessageDayKey = (isoString?: string): string => {
    if (!isoString) return '';
    return isoString.slice(0, 10);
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

  // Extrai iniciais reais do contato (sem fotos aleatórias)
  const getContactInitials = (name?: string) => {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'C';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Ajusta altura dinâmica do textarea
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputTexto(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleEnviarMensagem();
    }
  };

  // Foto de perfil disponível ou fallback seguro
  const getProfilePhotoUrl = (conversa: ConversaWhatsApp): string | null => {
    const rawPhoto =
      conversa.foto_perfil ||
      (conversa as any).foto_url ||
      (conversa as any).avatar_url ||
      null;
    if (!rawPhoto || failedImageUrls.has(rawPhoto)) return null;
    return rawPhoto;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#f0f2f5] overflow-hidden select-none font-sans text-[#111b21]">
      
      {/* ===================================================================== */}
      {/* ESTRUTURA PRINCIPAL WHATSAPP WEB: 2 COLUNAS INTEGRALMENTE RESPONSIVAS */}
      {/* ===================================================================== */}
      <div className="flex-1 flex overflow-hidden relative">

        {/* ----------------------------------------------------------------- */}
        {/* COLUNA ESQUERDA: LISTA DE CONVERSAS (WHATSAPP WEB SIDEBAR)        */}
        {/* ----------------------------------------------------------------- */}
        <div
          className={`w-full md:w-[360px] lg:w-[410px] xl:w-[440px] bg-white border-r border-[#e9edef] flex flex-col flex-shrink-0 transition-all duration-200 z-10 ${
            selectedConversaId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* TOPO DA COLUNA ESQUERDA (Header WhatsApp Web) */}
          <div className="h-[60px] bg-[#f0f2f5] px-4 flex items-center justify-between border-b border-[#e9edef] flex-shrink-0">
            {/* Perfil do Estabelecimento */}
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-[#dfe5e7] text-[#54656f] flex items-center justify-center font-bold text-sm shadow-2xs overflow-hidden">
                  {restaurante?.logo_url ? (
                    <img
                      src={restaurante.logo_url}
                      alt={restaurante.nome || 'Restaurante'}
                      className="w-full h-full object-cover"
                      onError={() => {}}
                    />
                  ) : (
                    <span>{getContactInitials(restaurante?.nome || user.restaurantName || 'R')}</span>
                  )}
                </div>
                {/* Ponto indicador de conexão */}
                <span
                  title={isConnected ? 'Conectado à D-API' : isExpired ? 'Token Expirado' : 'Desconectado'}
                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                    isConnected
                      ? 'bg-[#25d366]'
                      : isExpired
                      ? 'bg-amber-500 animate-pulse'
                      : isConnecting
                      ? 'bg-sky-500 animate-spin'
                      : 'bg-stone-400'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#111b21] truncate leading-tight">
                  {restaurante?.nome || user.restaurantName || 'WhatsApp'}
                </h3>
                <span className="text-[11px] text-[#667781] block truncate leading-tight">
                  {isConnected ? 'D-API Conectada' : isExpired ? 'Token Expirado' : isConnecting ? 'Verificando...' : 'Desconectado'}
                </span>
              </div>
            </div>

            {/* Ações do Header (Ícones discretos padrão WhatsApp Web) */}
            <div className="flex items-center gap-1 text-[#54656f]">
              {/* Alerta Sonoro */}
              <button
                type="button"
                onClick={() => {
                  whatsAppSoundManager.ensureAudioUnlocked();
                  setSoundEnabled((prev) => {
                    const next = !prev;
                    if (next) {
                      whatsAppSoundManager.playIncomingMessageSound();
                    }
                    return next;
                  });
                }}
                title={soundEnabled ? 'Silenciar notificações sonoras' : 'Ativar notificações sonoras (clique para ativar e testar o som)'}
                className={`p-2 rounded-full transition cursor-pointer ${
                  soundEnabled
                    ? 'text-[#008069] bg-[#e7fce3] hover:bg-[#d8f8d2]'
                    : 'text-stone-400 hover:bg-[#e9edef]'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-5 h-5 text-[#008069]" />
                ) : (
                  <VolumeX className="w-5 h-5 text-stone-400" />
                )}
              </button>

              {/* Botão de Atualizar Status Manual */}
              <button
                type="button"
                onClick={() => checkConnection(true)}
                disabled={isCheckingConnection}
                title={lastConnectionCheckTime ? `Verificar conexão D-API (Última checagem: ${lastConnectionCheckTime})` : 'Verificar conexão D-API agora'}
                className="p-2 rounded-full hover:bg-[#e9edef] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 text-[#54656f] ${isCheckingConnection ? 'animate-spin text-[#00a884]' : ''}`} />
              </button>

              {/* Gerenciar Conexão D-API / QR Code */}
              <button
                type="button"
                onClick={() => setIsConnectionModalOpen(true)}
                title={isConnected ? 'Gerenciar conexão D-API' : 'Conectar WhatsApp via QR Code'}
                className="p-2 rounded-full hover:bg-[#e9edef] text-[#54656f] hover:text-[#00a884] transition cursor-pointer"
              >
                <QrCode className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* ÁREA DE BUSCA & FILTROS (WhatsApp Web Search + Clean Chips) */}
          <div className="p-2 border-b border-[#e9edef] bg-white space-y-2">
            {/* Campo de Busca com fundo #f0f2f5 */}
            <div className="relative flex items-center bg-[#f0f2f5] rounded-lg px-3 py-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-[#00a884] transition-all">
              <Search className="w-4 h-4 text-[#54656f] mr-3 flex-shrink-0" />
              <input
                type="text"
                placeholder="Pesquisar ou começar uma nova conversa"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-transparent text-[14px] text-[#111b21] placeholder-[#667781] outline-hidden"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="p-1 text-[#54656f] hover:text-[#111b21] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Chips de Filtro (Todas, Não lidas/Aguardando, Manual, Juninho) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              <button
                type="button"
                onClick={() => setFilterMode('todos')}
                className={`px-3 py-1 rounded-full text-[13px] transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'todos'
                    ? 'bg-[#e7fce3] text-[#008069] font-medium'
                    : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
                }`}
              >
                Todas
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('aguardando')}
                className={`px-3 py-1 rounded-full text-[13px] transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  filterMode === 'aguardando'
                    ? 'bg-[#e7fce3] text-[#008069] font-medium'
                    : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
                }`}
              >
                <span>Aguardando</span>
                {aguardandoCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-[#25d366] text-white text-[10px] font-bold flex items-center justify-center">
                    {aguardandoCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('manual')}
                className={`px-3 py-1 rounded-full text-[13px] transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'manual'
                    ? 'bg-[#e7fce3] text-[#008069] font-medium'
                    : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
                }`}
              >
                Manual
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('automatico')}
                className={`px-3 py-1 rounded-full text-[13px] transition cursor-pointer whitespace-nowrap ${
                  filterMode === 'automatico'
                    ? 'bg-[#e7fce3] text-[#008069] font-medium'
                    : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
                }`}
              >
                Juninho
              </button>
            </div>
          </div>

          {/* LISTA DE CONVERSAS (WhatsApp Web Rows - 72px de altura) */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#f0f2f5] bg-white">
            {isLoadingConversas ? (
              <div className="p-12 text-center text-[#667781] space-y-3">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#00a884]" />
                <p className="text-xs">Carregando conversas...</p>
              </div>
            ) : conversasFiltradas.length === 0 ? (
              <div className="p-10 text-center text-[#667781] space-y-2">
                <MessageSquare className="w-8 h-8 mx-auto text-stone-300" />
                <p className="text-sm font-medium text-[#111b21]">Nenhuma conversa encontrada</p>
                <p className="text-xs text-[#667781]">
                  {searchTerm ? 'Nenhum resultado para a pesquisa.' : 'Novas conversas de clientes aparecerão aqui automaticamente.'}
                </p>
              </div>
            ) : (
              conversasFiltradas.map((conversa) => {
                const isSelected = conversa.id === selectedConversaId;
                const isAguardando = conversa.status === 'aguardando_atendente';
                const isRoboAtivo = conversa.modo_atendimento === 'automatico';
                const hasUnread = (conversa.mensagens_nao_lidas || 0) > 0;
                const photoUrl = getProfilePhotoUrl(conversa);
                const initials = getContactInitials(conversa.nome_cliente);

                return (
                  <div
                    key={conversa.id}
                    onClick={() => handleSelectConversa(conversa.id)}
                    className={`h-[72px] flex items-center px-3.5 cursor-pointer transition-colors relative border-b border-[#f0f2f5] ${
                      isSelected
                        ? 'bg-[#f0f2f5]'
                        : hasUnread
                        ? 'bg-[#f0f9f4]/70 hover:bg-[#e7f6ec]'
                        : isAguardando
                        ? 'bg-amber-50/50 hover:bg-amber-50/80'
                        : 'hover:bg-[#f5f6f6]'
                    }`}
                  >
                    {/* Indicador visual de nova mensagem não lida na lateral esquerda */}
                    {hasUnread && !isSelected && (
                      <div className="absolute left-0 top-2 bottom-2 w-1 bg-[#25d366] rounded-r" />
                    )}

                    {/* Avatar do Contato (48x48 circular) */}
                    <div className="relative flex-shrink-0 mr-3">
                      <div className="w-12 h-12 rounded-full overflow-hidden bg-[#dfe5e7] text-[#54656f] font-semibold text-sm flex items-center justify-center shadow-2xs">
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={conversa.nome_cliente || 'Cliente'}
                            className="w-full h-full object-cover"
                            onError={() => {
                              setFailedImageUrls((prev) => new Set(prev).add(photoUrl));
                            }}
                          />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </div>

                      {/* Badge discreto de Modo (Robô Juninho vs Manual) */}
                      <span
                        title={isRoboAtivo ? 'Atendimento automático pelo Juninho' : 'Atendimento manual por atendente'}
                        className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center border-2 border-white shadow-2xs ${
                          isRoboAtivo ? 'bg-[#008069] text-white' : 'bg-orange-500 text-white'
                        }`}
                      >
                        {isRoboAtivo ? <Bot className="w-2.5 h-2.5" /> : <User className="w-2.5 h-2.5" />}
                      </span>
                    </div>

                    {/* Conteúdo textual da conversa */}
                    <div className="flex-1 min-w-0 pr-1 flex flex-col justify-center">
                      {/* Linha Superior: Nome do Contato + Horário */}
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span
                          className={`text-[15px] truncate leading-tight ${
                            hasUnread ? 'text-[#111b21] font-bold' : 'text-[#111b21] font-normal'
                          }`}
                        >
                          {conversa.nome_cliente || 'Cliente'}
                        </span>
                        <span
                          className={`text-[12px] whitespace-nowrap ml-2 ${
                            hasUnread ? 'text-[#25d366] font-bold' : 'text-[#667781]'
                          }`}
                        >
                          {formatListTimestamp(conversa.ultima_mensagem_em || conversa.updated_at || conversa.created_at)}
                        </span>
                      </div>

                      {/* Linha Inferior: Telefone / Prévia + Badges */}
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`text-[13px] truncate leading-tight ${
                            hasUnread ? 'text-[#111b21] font-semibold' : 'text-[#667781]'
                          }`}
                        >
                          {conversa.ultima_mensagem || (
                            <span className="italic text-stone-400 font-mono text-[12px]">
                              {formatPhone(conversa.telefone_cliente)}
                            </span>
                          )}
                        </p>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {isAguardando && (
                            <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-md">
                              Aguardando
                            </span>
                          )}

                          {hasUnread && (
                            <span className="min-w-[20px] h-5 rounded-full bg-[#25d366] text-white text-[11px] font-bold px-1.5 flex items-center justify-center shadow-xs">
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
        {/* COLUNA DIREITA: CHAT DO WHATSAPP OU TELA DE BOAS-VINDAS           */}
        {/* ----------------------------------------------------------------- */}
        {selectedConversa ? (
          <div className="flex-1 flex flex-col bg-[#efeae2] h-full overflow-hidden relative">
            
            {/* CABEÇALHO DA CONVERSA (WhatsApp Web Chat Header - Height 60px) */}
            <div className="h-[60px] bg-[#f0f2f5] px-4 flex items-center justify-between border-b border-[#e9edef] z-10 flex-shrink-0 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                {/* Botão Voltar para lista em dispositivos móveis */}
                <button
                  type="button"
                  onClick={() => setSelectedConversaId(null)}
                  className="md:hidden p-1.5 -ml-1 text-[#54656f] hover:text-[#111b21] rounded-full hover:bg-[#e9edef] transition cursor-pointer"
                  title="Voltar para a lista de conversas"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Avatar do Contato */}
                <div className="relative flex-shrink-0">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-[#dfe5e7] text-[#54656f] font-semibold text-sm flex items-center justify-center shadow-2xs">
                    {getProfilePhotoUrl(selectedConversa) ? (
                      <img
                        src={getProfilePhotoUrl(selectedConversa)!}
                        alt={selectedConversa.nome_cliente || 'Cliente'}
                        className="w-full h-full object-cover"
                        onError={() => {
                          const badUrl = getProfilePhotoUrl(selectedConversa);
                          if (badUrl) setFailedImageUrls((prev) => new Set(prev).add(badUrl));
                        }}
                      />
                    ) : (
                      <span>{getContactInitials(selectedConversa.nome_cliente)}</span>
                    )}
                  </div>
                </div>

                {/* Nome, Telefone e Estado da Conversa */}
                <div className="min-w-0">
                  <h2 className="text-[16px] font-medium text-[#111b21] truncate leading-tight">
                    {selectedConversa.nome_cliente || 'Cliente'}
                  </h2>
                  <p className="text-[12px] text-[#667781] truncate leading-tight mt-0.5 flex items-center gap-1.5">
                    <span className="font-mono">{formatPhone(selectedConversa.telefone_cliente)}</span>
                    <span>•</span>
                    {selectedConversa.modo_atendimento === 'automatico' ? (
                      <span className="text-[#008069] font-medium flex items-center gap-1">
                        <Bot className="w-3 h-3" /> Juninho ativo
                      </span>
                    ) : (
                      <span className="text-orange-700 font-medium flex items-center gap-1">
                        <User className="w-3 h-3" /> Atendimento manual
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Controles de Ação no Topo da Conversa */}
              <div className="flex items-center gap-2">
                {/* Botão de Alternância do Juninho */}
                <button
                  type="button"
                  onClick={() => handleToggleJuninho(selectedConversa)}
                  disabled={updatingModoConversaId === selectedConversa.id}
                  title={
                    selectedConversa.modo_atendimento === 'automatico'
                      ? 'Pausar o Juninho para atender manualmente'
                      : 'Ativar atendimento automático pelo Juninho'
                  }
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-50 ${
                    selectedConversa.modo_atendimento === 'automatico'
                      ? 'bg-emerald-50 text-[#008069] border border-emerald-200 hover:bg-emerald-100'
                      : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  {updatingModoConversaId === selectedConversa.id ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : selectedConversa.modo_atendimento === 'automatico' ? (
                    <>
                      <Bot className="w-3.5 h-3.5 text-[#008069]" />
                      <span className="hidden sm:inline">Pausar Juninho</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                      <span className="hidden sm:inline">Ativar Juninho</span>
                    </>
                  )}
                </button>

                {/* Botão de Concluir Conversa */}
                {selectedConversa.status !== 'finalizada' ? (
                  <button
                    type="button"
                    onClick={() => handleAlterarStatus('finalizada')}
                    title="Concluir conversa"
                    className="px-2.5 py-1.5 rounded-full text-xs font-medium text-[#54656f] hover:text-[#111b21] hover:bg-[#e9edef] transition flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="hidden lg:inline">Concluir</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAlterarStatus('em_atendimento')}
                    title="Reabrir conversa"
                    className="px-2.5 py-1.5 rounded-full text-xs font-medium text-stone-500 hover:text-stone-800 hover:bg-[#e9edef] transition flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-stone-500" />
                    <span className="hidden lg:inline">Reabrir</span>
                  </button>
                )}
              </div>
            </div>

            {/* AVISOS DE ERRO (Se houver falha de envio ou alternância) */}
            {sendError && (
              <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700 flex items-center justify-between z-10">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{sendError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSendError(null)}
                  className="text-red-500 hover:text-red-800 font-bold ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {modoError && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-800 flex items-center justify-between z-10">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>{modoError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setModoError(null)}
                  className="text-amber-500 hover:text-amber-800 font-bold ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {/* ÁREA DE MENSAGENS COM TEXTURA CLÁSSICA DO WHATSAPP WEB */}
            <div
              className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-1 relative"
              style={{
                backgroundColor: '#efeae2',
                backgroundImage: WHATSAPP_WALLPAPER_SVG,
              }}
            >
              {isLoadingMensagens ? (
                <div className="h-full flex flex-col items-center justify-center text-[#667781] space-y-3">
                  <RefreshCw className="w-7 h-7 animate-spin text-[#00a884]" />
                  <p className="text-xs">Carregando histórico de mensagens...</p>
                </div>
              ) : mensagens.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-[#667781] space-y-3">
                  <div className="w-12 h-12 rounded-full bg-white/80 shadow-2xs flex items-center justify-center">
                    <MessageSquare className="w-6 h-6 text-[#00a884]" />
                  </div>
                  <div className="text-center max-w-sm">
                    <p className="text-sm font-semibold text-[#111b21]">Início da conversa</p>
                    <p className="text-xs text-[#667781] mt-1">
                      Envie uma mensagem abaixo para iniciar o atendimento no WhatsApp.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {mensagens.map((msg, idx) => {
                    const isCliente = msg.remetente === 'cliente';
                    const isRobo = msg.remetente === 'robo';
                    const isAtendente = msg.remetente === 'atendente';

                    // Verificação de divisor de data (Hoje, Ontem, Data)
                    const isNewDay =
                      idx === 0 ||
                      getMessageDayKey(msg.created_at) !== getMessageDayKey(mensagens[idx - 1]?.created_at);

                    return (
                      <React.Fragment key={msg.id || idx}>
                        {/* Separador de Data estilo WhatsApp Web */}
                        {isNewDay && (
                          <div className="flex justify-center my-3 sticky top-1 z-10 select-none">
                            <span className="px-3 py-1 rounded-md text-[12px] font-medium bg-white/95 text-[#54656f] shadow-2xs border border-[#e9edef]/80 uppercase tracking-wide">
                              {getMessageDateDivider(msg.created_at)}
                            </span>
                          </div>
                        )}

                        {/* Balão de Mensagem: Recebida (Branco à esquerda) vs Enviada (#d9fdd3 à direita) */}
                        <div className={`flex w-full ${isCliente ? 'justify-start' : 'justify-end'} mb-1`}>
                          <div
                            className={`relative max-w-[85%] sm:max-w-[70%] md:max-w-[65%] px-3 pt-1.5 pb-1.5 shadow-2xs text-[#111b21] text-[14.2px] leading-[19px] ${
                              isCliente
                                ? 'bg-white rounded-lg rounded-tl-none border border-stone-200/50'
                                : 'bg-[#d9fdd3] rounded-lg rounded-tr-none border border-emerald-200/40'
                            }`}
                          >
                            {/* Identificador se a mensagem foi disparada pelo robô Juninho */}
                            {isRobo && (
                              <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-800 mb-0.5 select-none">
                                <Bot className="w-3 h-3 text-[#008069]" />
                                <span>Juninho</span>
                              </div>
                            )}

                            {/* Conteúdo da Mensagem com suporte a quebras de linha */}
                            {(() => {
  const tipo = (msg.tipo || '').toLowerCase();

  if ((tipo === 'imagem' || tipo === 'image') && msg.midia_url) {
    return (
      <div>
        <img
          src={msg.midia_url}
          alt="Imagem recebida"
          className="max-w-full max-h-[320px] rounded-md object-contain cursor-pointer"
          loading="lazy"
          onClick={() =>
            window.open(msg.midia_url!, '_blank', 'noopener,noreferrer')
          }
        />

        {msg.conteudo &&
          !/^(imagem|image)$/i.test(msg.conteudo.trim()) && (
            <div className="mt-1 whitespace-pre-wrap break-words">
              {msg.conteudo}
            </div>
          )}
      </div>
    );
  }

  if ((tipo === 'audio' || tipo === 'áudio') && msg.midia_url) {
    return (
      <audio controls preload="metadata" className="max-w-full">
        <source src={msg.midia_url} type="audio/ogg" />
        Seu navegador não suporta áudio.
      </audio>
    );
  }

  return (
    <div className="whitespace-pre-wrap break-words">
      {msg.conteudo}
    </div>
  );
})()}

                            {/* Horário e Indicadores de Entrega no canto inferior direito */}
                            <div className="flex items-center justify-end gap-1 text-[11px] text-[#667781] mt-0.5 select-none float-right ml-3">
                              <span>{formatTime(msg.created_at)}</span>
                              {!isCliente && (
                                <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                              )}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* CAMPO DE DIGITAÇÃO E ENVIO (WhatsApp Web Input Footer) */}
            <div className="bg-[#f0f2f5] px-3 py-2 border-t border-[#e9edef] flex items-end gap-2 flex-shrink-0 z-10">
              {/* Campo de Texto com Fundo Branco Arredondado */}
              <div className="flex-1 bg-white rounded-lg border border-[#e9edef] px-3.5 py-2 flex items-center shadow-2xs focus-within:border-[#00a884] transition-all">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  placeholder="Mensagem"
                  value={inputTexto}
                  onChange={handleTextareaChange}
                  onKeyDown={handleKeyDown}
                  disabled={isSending}
                  className="w-full bg-transparent text-[15px] text-[#111b21] placeholder-[#667781] outline-hidden resize-none max-h-28 overflow-y-auto leading-[20px]"
                />
              </div>

              {/* Botão de Envio Redondo Verde do WhatsApp (#00a884) */}
              <button
                type="button"
                onClick={() => handleEnviarMensagem()}
                disabled={isSending || !inputTexto.trim()}
                title="Enviar mensagem (Enter)"
                className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f72] active:scale-95 text-white flex items-center justify-center transition shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
              >
                {isSending ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <Send className="w-4 h-4 text-white -mr-0.5" />
                )}
              </button>
            </div>
          </div>
        ) : (
          /* TELA INICIAL QUANDO NENHUMA CONVERSA ESTÁ SELECIONADA (WhatsApp Web Welcome) */
          <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-[#f0f2f5] border-b-[6px] border-[#00a884] p-8 text-center select-none">
            <div className="max-w-md flex flex-col items-center">
              {/* Ilustração Circular WhatsApp Web */}
              <div className="w-24 h-24 rounded-full bg-[#dfe5e7]/80 flex items-center justify-center mb-6 shadow-xs">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-12 h-12 text-[#00a884]">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.04 20.15C10.56 20.15 9.11 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15Z" />
                </svg>
              </div>

              <h2 className="text-[28px] font-light text-[#41525d] mb-3">
                WhatsApp Web no Cardápio Plus
              </h2>

              <p className="text-[14px] text-[#667781] leading-relaxed mb-8">
                Envie e receba mensagens dos seus clientes em tempo real. O atendimento automático do Juninho atende pedidos de delivery enquanto você acompanha todas as conversas.
              </p>

              {/* Conexão e Criptografia */}
              <div className="flex items-center gap-1.5 text-[12px] text-[#8696a0]">
                <Lock className="w-3.5 h-3.5" />
                <span>Conectado à D-API com sincronização em tempo real</span>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* ===================================================================== */}
      {/* MODAL DE GERENCIAMENTO DA CONEXÃO D-API & QR CODE                    */}
      {/* ===================================================================== */}
      {isConnectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-stone-200">
            <div className="sticky top-0 bg-white border-b border-stone-200 px-6 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#00a884]" />
                <h3 className="font-bold text-[#111b21] text-base">
                  Conexão WhatsApp (D-API)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsConnectionModalOpen(false);
                  checkConnection(true);
                }}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-[#54656f] transition cursor-pointer"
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
