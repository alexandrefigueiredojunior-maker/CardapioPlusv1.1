import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  Plus,
  Minus,
  Bike,
  Store,
  Utensils,
  AlertCircle,
  CheckCircle2,
  Search,
  Loader2,
  UserCheck,
  UserPlus,
  ShoppingBag,
  CreditCard,
  Banknote,
  QrCode,
  MapPin,
  RefreshCw,
  Package,
  Check,
  Edit3,
  Navigation,
  Sparkles,
  Info,
} from 'lucide-react';
import {
  DeliveryType,
  Order,
  OrderItem,
  Produto,
  Categoria,
  GrupoAdicional,
  Adicional,
  CustomerAddress,
  FaixaEntrega,
} from '../types';
import { formatPhoneNumber, validateBrazilianPhone } from '../lib/phoneValidation';
import {
  fetchProdutos,
  fetchCategorias,
  fetchGruposAdicionais,
  fetchFaixasEntrega,
  findCustomerByPhoneOnly,
  findOrCreateCustomerByPhone,
  parseCustomerAddress,
  formatAddressObjectToString,
} from '../lib/supabase';
import {
  calculateDeliveryForOrder,
  fetchAddressFromCep,
  sanitizeComplemento,
} from '../utils/distance';
import { useRestaurant } from '../context/RestaurantContext';

interface SelectedOrderItem {
  id: string; // ID único desta linha de item no pedido
  produto: Produto;
  quantity: number;
  selectedAdicionais: {
    adicional: Adicional;
    grupo: GrupoAdicional;
  }[];
  notes?: string;
  unitPrice: number; // Preço base + soma dos adicionais
  totalPrice: number; // unitPrice * quantity
}

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateOrder: (newOrder: Order) => void;
  nextOrderNumber: number;
  restauranteId?: string;
  empresaId?: string;
}

export const NewOrderModal: React.FC<NewOrderModalProps> = ({
  isOpen,
  onClose,
  onCreateOrder,
  nextOrderNumber,
  restauranteId: propRestauranteId,
  empresaId: propEmpresaId,
}) => {
  const { restaurante, currentUser } = useRestaurant();

  const targetRestauranteId =
    propRestauranteId || restaurante?.id || currentUser?.restauranteId || '';
  const targetEmpresaId =
    propEmpresaId || restaurante?.empresa_id || currentUser?.empresaId || '';

  // Estados do Cardápio Real e Adicionais
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [gruposAdicionais, setGruposAdicionais] = useState<GrupoAdicional[]>([]);
  const [faixasEntrega, setFaixasEntrega] = useState<FaixaEntrega[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [productSearch, setProductSearch] = useState('');

  // Estados de Identificação do Cliente
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [isCheckingCustomer, setIsCheckingCustomer] = useState(false);
  const [customerStatus, setCustomerStatus] = useState<'idle' | 'checking' | 'found' | 'new'>('idle');
  const [foundCustomerName, setFoundCustomerName] = useState<string | null>(null);
  const [foundCustomerId, setFoundCustomerId] = useState<string | null>(null);

  // Estados de Endereço Estruturado e Taxa de Entrega (igual ao Cardápio Público)
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('delivery');
  const [addressData, setAddressData] = useState<CustomerAddress>({
    cep: '',
    rua: '',
    numero: '',
    bairro: '',
    cidade: restaurante?.cidade || '',
    estado: restaurante?.estado || 'MG',
    complemento: '',
    referencia: '',
  });
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);

  // Cálculo da Taxa de Entrega
  const [isCalculatingFee, setIsCalculatingFee] = useState(false);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [calculatedDeliveryFee, setCalculatedDeliveryFee] = useState<number>(
    Number(restaurante?.taxa_entrega_padrao ?? 5.0)
  );
  const [customFeeOverride, setCustomFeeOverride] = useState<string>('');
  const [isManualFeeOpen, setIsManualFeeOpen] = useState(false);
  const [deliveryFeeWarning, setDeliveryFeeWarning] = useState<string | null>(null);

  // Atendimento em Mesa
  const [tableNumber, setTableNumber] = useState('01');
  const [customTableNumber, setCustomTableNumber] = useState('');

  // Itens Selecionados no Pedido
  const [orderItemsList, setOrderItemsList] = useState<SelectedOrderItem[]>([]);

  // Modal de Personalização / Adicionais do Produto
  const [customizingProduct, setCustomizingProduct] = useState<Produto | null>(null);
  const [editingItemCartId, setEditingItemCartId] = useState<string | null>(null);
  const [modalQuantity, setModalQuantity] = useState(1);
  const [modalSelectedAdicionais, setModalSelectedAdicionais] = useState<
    { adicional: Adicional; grupo: GrupoAdicional }[]
  >([]);
  const [modalItemNotes, setModalItemNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Pagamento e Observações Gerais
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro'>('pix');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ref para controle de requisições de consulta de telefone (cancelar requisição antiga)
  const phoneLookupAbortRef = useRef<number>(0);
  // Ref para identificar se o endereço atual foi carregado automaticamente do cadastro de um cliente
  const lastAutoLoadedCustomerIdRef = useRef<string | null>(null);
  // Ref para debounce do cálculo de frete
  const deliveryCalcAbortRef = useRef<number>(0);

  // Carrega produtos, categorias, grupos de adicionais e faixas de entrega
  const loadMenuData = useCallback(async () => {
    if (!targetRestauranteId) return;
    setIsLoadingMenu(true);
    setMenuError(null);
    try {
      const [prods, cats, grupos, faixas] = await Promise.all([
        fetchProdutos(targetRestauranteId),
        fetchCategorias(targetRestauranteId),
        fetchGruposAdicionais(targetRestauranteId),
        fetchFaixasEntrega(targetRestauranteId),
      ]);
      setProdutos(prods.filter((p) => p.disponivel !== false && p.status !== 'inativo'));
      setCategorias(cats.filter((c) => c.status !== 'inativo'));
      setGruposAdicionais(grupos || []);
      setFaixasEntrega(faixas || []);
    } catch (err: any) {
      console.error('Erro ao carregar cardápio no modal de novo pedido:', err);
      setMenuError('Não foi possível carregar os produtos e adicionais do cardápio.');
    } finally {
      setIsLoadingMenu(false);
    }
  }, [targetRestauranteId]);

  useEffect(() => {
    if (isOpen && targetRestauranteId) {
      loadMenuData();
    }
  }, [isOpen, targetRestauranteId, loadMenuData]);

  useEffect(() => {
    if (!isOpen || !restaurante) return;
    setAddressData((prev) => {
      if (prev.cidade && prev.estado) return prev;
      return {
        ...prev,
        cidade: prev.cidade || restaurante.cidade || '',
        estado: prev.estado || restaurante.estado || 'MG',
      };
    });
  }, [isOpen, restaurante]);

  // Grupos de adicionais aplicáveis a um produto específico
  const getProductApplicableGrupos = useCallback(
    (prod: Produto): GrupoAdicional[] => {
      const productAdicIds = new Set(
        Array.isArray(prod.adicionais_ids) ? prod.adicionais_ids : []
      );

      if (productAdicIds.size === 0) return [];

      return gruposAdicionais
        .filter((g) => g.status === 'ativo')
        .map((g) => {
          const matchingAdicionais = (g.adicionais || []).filter(
            (a) =>
              a.ativo !== false &&
              a.status !== 'inativo' &&
              (productAdicIds.has(a.id) || productAdicIds.has(g.id))
          );
          return {
            ...g,
            adicionais: matchingAdicionais,
          };
        })
        .filter((g) => g.adicionais && g.adicionais.length > 0);
    },
    [gruposAdicionais]
  );

  // Consulta e cálculo da taxa de entrega conforme endereço (mesmo motor do cardápio público)
  const recalculateDeliveryFee = useCallback(
    async (targetAddr: CustomerAddress) => {
      if (deliveryType !== 'delivery') {
        setCalculatedDeliveryFee(0);
        setDistanceKm(null);
        setDeliveryFeeWarning(null);
        return;
      }

      if (!restaurante?.usar_taxa_distancia) {
        setCalculatedDeliveryFee(Number(restaurante?.taxa_entrega_padrao ?? 0));
        setDistanceKm(null);
        setDeliveryFeeWarning(null);
        return;
      }

      const hasValidSavedCoords =
        typeof targetAddr.latitude === 'number' &&
        typeof targetAddr.longitude === 'number' &&
        Number.isFinite(targetAddr.latitude) &&
        Number.isFinite(targetAddr.longitude) &&
        (targetAddr.latitude !== 0 || targetAddr.longitude !== 0);

      const hasMinAddress =
        hasValidSavedCoords ||
        (targetAddr.rua && targetAddr.rua.trim().length > 0) ||
        (targetAddr.bairro && targetAddr.bairro.trim().length > 0) ||
        (targetAddr.cep && targetAddr.cep.replace(/\D/g, '').length === 8);

      if (!hasMinAddress) {
        setCalculatedDeliveryFee(Number(restaurante?.taxa_entrega_padrao ?? 5.0));
        setDistanceKm(null);
        setDeliveryFeeWarning(null);
        return;
      }

      const calcId = ++deliveryCalcAbortRef.current;
      setIsCalculatingFee(true);
      setDeliveryFeeWarning(null);

      try {
        const restParam = {
          id: targetRestauranteId,
          taxa_entrega_padrao: Number(restaurante?.taxa_entrega_padrao ?? 5.0),
          tempo_estimado_min_minutos: restaurante?.tempo_estimado_min_minutos,
          tempo_estimado_max_minutos: restaurante?.tempo_estimado_max_minutos,
          usar_taxa_distancia: restaurante?.usar_taxa_distancia,
          latitude: restaurante?.latitude,
          longitude: restaurante?.longitude,
          cidade: restaurante?.cidade,
          estado: restaurante?.estado,
          cep: restaurante?.cep,
        };

        const result = await calculateDeliveryForOrder(
          restParam,
          targetAddr,
          faixasEntrega,
          { allowStreetFallback: true }
        );

        if (calcId !== deliveryCalcAbortRef.current) return;

        setDistanceKm(result.distanceKm);

        if (result.errorMessage) {
          setDeliveryFeeWarning(result.errorMessage);
          // Usa a taxa de entrega retornada ou a taxa padrão
          setCalculatedDeliveryFee(result.taxaEntrega || Number(restaurante?.taxa_entrega_padrao ?? 5.0));
        } else {
          setCalculatedDeliveryFee(result.taxaEntrega);
          setDeliveryFeeWarning(
            result.isApproximateLocation
              ? 'Distância aproximada pelo logradouro (cliente sem ponto exato salvo no mapa).'
              : null
          );
        }
      } catch (calcErr) {
        console.warn('Erro ao calcular taxa de entrega no modal manual:', calcErr);
        if (calcId === deliveryCalcAbortRef.current) {
          setCalculatedDeliveryFee(Number(restaurante?.taxa_entrega_padrao ?? 5.0));
        }
      } finally {
        if (calcId === deliveryCalcAbortRef.current) {
          setIsCalculatingFee(false);
        }
      }
    },
    [deliveryType, restaurante, targetRestauranteId, faixasEntrega]
  );

  // Recalcular quando mudar tipo de atendimento ou campos de localização (com debounce para digitação)
  useEffect(() => {
    if (!isOpen) return;

    if (deliveryType !== 'delivery') {
      setCalculatedDeliveryFee(0);
      setDistanceKm(null);
      setDeliveryFeeWarning(null);
      return;
    }

    const hasSavedCoords =
      typeof addressData.latitude === 'number' &&
      typeof addressData.longitude === 'number' &&
      Number.isFinite(addressData.latitude) &&
      Number.isFinite(addressData.longitude) &&
      (addressData.latitude !== 0 || addressData.longitude !== 0);

    const delayMs = hasSavedCoords || !restaurante?.usar_taxa_distancia ? 0 : 350;
    const timer = window.setTimeout(() => {
      recalculateDeliveryFee(addressData);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    isOpen,
    deliveryType,
    recalculateDeliveryFee,
    restaurante?.usar_taxa_distancia,
    addressData.cep,
    addressData.rua,
    addressData.numero,
    addressData.bairro,
    addressData.cidade,
    addressData.estado,
    addressData.latitude,
    addressData.longitude,
  ]);

  // Consulta automática de CEP via ViaCEP
  const handleCepLookup = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, '');
    const formatted = clean.length > 5 ? `${clean.substring(0, 5)}-${clean.substring(5, 8)}` : clean;

    const newAddr: CustomerAddress = {
      ...addressData,
      cep: formatted,
      latitude: undefined,
      longitude: undefined,
    };
    setAddressData(newAddr);
    setCepError(null);

    if (clean.length === 8) {
      setIsSearchingCep(true);
      try {
        const viacep = await fetchAddressFromCep(clean);
        if (viacep && !viacep.erro) {
          const updated: CustomerAddress = {
            ...newAddr,
            rua: viacep.logradouro || newAddr.rua,
            bairro: viacep.bairro || newAddr.bairro,
            cidade: viacep.localidade || newAddr.cidade || restaurante?.cidade || '',
            estado: viacep.uf || newAddr.estado || restaurante?.estado || 'MG',
            // Preserva o complemento residencial digitado pelo atendente (Apto, Bloco, etc.)
            complemento: sanitizeComplemento(newAddr.complemento),
            latitude: undefined,
            longitude: undefined,
          };
          setAddressData(updated);
        } else {
          setCepError('CEP não encontrado. Preencha o endereço manualmente.');
        }
      } catch (cepErr) {
        console.warn('Aviso ao consultar CEP:', cepErr);
      } finally {
        setIsSearchingCep(false);
      }
    }
  };

  // Consulta de cliente por telefone
  const handlePhoneChange = useCallback(
    async (rawPhone: string) => {
      const formatted = formatPhoneNumber(rawPhone);
      setCustomerPhone(formatted);
      if (error && error.toLowerCase().includes('telefone')) {
        setError(null);
      }

      const validation = validateBrazilianPhone(formatted);
      const cleanDigits = validation.cleanPhone;

      if (!cleanDigits || cleanDigits.length < 10) {
        setCustomerStatus('idle');
        setFoundCustomerName(null);
        setFoundCustomerId(null);
        return;
      }

      if (!targetRestauranteId) return;

      const lookupId = ++phoneLookupAbortRef.current;
      setIsCheckingCustomer(true);
      setCustomerStatus('checking');

      try {
        const existing = await findCustomerByPhoneOnly({
          restauranteId: targetRestauranteId,
          telefone: cleanDigits,
        });

        if (lookupId !== phoneLookupAbortRef.current) return;

        if (existing) {
          setCustomerStatus('found');
          setFoundCustomerId(existing.id);

          const realName =
            existing.nome &&
            existing.nome.trim() !== '' &&
            existing.nome.trim().toLowerCase() !== 'cliente'
              ? existing.nome.trim()
              : '';

          if (realName) {
            setFoundCustomerName(realName);
            setCustomerName(realName);
          } else {
            setFoundCustomerName(null);
          }

          // Preenche endereço estruturado do cliente se existir (preservando latitude/longitude salvas do mapa)
          const rawProfileAddr = existing.endereco_entrega || existing.enderecoEntrega;
          const parsed = parseCustomerAddress(rawProfileAddr);
          const canReplaceAddress =
            !addressData.rua ||
            !addressData.bairro ||
            (lastAutoLoadedCustomerIdRef.current !== null && lastAutoLoadedCustomerIdRef.current !== existing.id);

          if (parsed && canReplaceAddress) {
            lastAutoLoadedCustomerIdRef.current = existing.id;
            const loadedAddr: CustomerAddress = {
              cep: parsed.cep || '',
              rua: parsed.rua || '',
              numero: parsed.numero || '',
              bairro: parsed.bairro || '',
              cidade: parsed.cidade || restaurante?.cidade || '',
              estado: parsed.estado || restaurante?.estado || 'MG',
              complemento: sanitizeComplemento(parsed.complemento || ''),
              referencia: parsed.referencia || '',
              latitude:
                typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude) && parsed.latitude !== 0
                  ? parsed.latitude
                  : undefined,
              longitude:
                typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude) && parsed.longitude !== 0
                  ? parsed.longitude
                  : undefined,
            };
            setAddressData(loadedAddr);
          }
        } else {
          setCustomerStatus('new');
          setFoundCustomerName(null);
          setFoundCustomerId(null);
          if (lastAutoLoadedCustomerIdRef.current !== null) {
            lastAutoLoadedCustomerIdRef.current = null;
            setAddressData({
              cep: '',
              rua: '',
              numero: '',
              bairro: '',
              cidade: restaurante?.cidade || '',
              estado: restaurante?.estado || 'MG',
              complemento: '',
              referencia: '',
              latitude: undefined,
              longitude: undefined,
            });
          }
        }
      } catch (err) {
        console.warn('Aviso ao consultar cliente por telefone:', err);
        if (lookupId === phoneLookupAbortRef.current) {
          setCustomerStatus('idle');
        }
      } finally {
        if (lookupId === phoneLookupAbortRef.current) {
          setIsCheckingCustomer(false);
        }
      }
    },
    [targetRestauranteId, error, addressData.rua, addressData.bairro, restaurante]
  );

  // Abertura do Modal de Adicionais para um produto
  const handleOpenCustomizeModal = (produto: Produto, existingItem?: SelectedOrderItem) => {
    setCustomizingProduct(produto);
    setModalError(null);

    if (existingItem) {
      setEditingItemCartId(existingItem.id);
      setModalQuantity(existingItem.quantity);
      setModalSelectedAdicionais([...existingItem.selectedAdicionais]);
      setModalItemNotes(existingItem.notes || '');
    } else {
      setEditingItemCartId(null);
      setModalQuantity(1);
      setModalSelectedAdicionais([]);
      setModalItemNotes('');
    }
  };

  // Toggle de opção de adicional no modal
  const handleToggleAdicionalInModal = (
    grupo: GrupoAdicional,
    adicional: Adicional,
    isSelected: boolean
  ) => {
    setModalError(null);
    const grupoSelected = modalSelectedAdicionais.filter((item) => item.grupo.id === grupo.id);

    if (isSelected) {
      // Desmarcar
      setModalSelectedAdicionais((prev) =>
        prev.filter((item) => item.adicional.id !== adicional.id)
      );
    } else {
      // Marcar
      if (grupo.maximo === 1) {
        // Opção única (Radio): substitui qualquer seleção deste grupo
        setModalSelectedAdicionais((prev) => [
          ...prev.filter((item) => item.grupo.id !== grupo.id),
          { adicional, grupo },
        ]);
      } else {
        // Múltipla escolha (Checkbox): respeita limite máximo do grupo
        if (grupoSelected.length >= grupo.maximo) {
          setModalError(`Você pode escolher no máximo ${grupo.maximo} opção(ões) em "${grupo.nome}".`);
          return;
        }
        setModalSelectedAdicionais((prev) => [...prev, { adicional, grupo }]);
      }
    }
  };

  // Cálculo de Preço do Produto no Modal de Personalização
  const modalBasePrice = useMemo(() => {
    if (!customizingProduct) return 0;
    return customizingProduct.preco_promocional && customizingProduct.preco_promocional > 0
      ? customizingProduct.preco_promocional
      : customizingProduct.preco;
  }, [customizingProduct]);

  const modalAdicionaisTotal = useMemo(() => {
    return modalSelectedAdicionais.reduce((sum, item) => sum + (item.adicional.preco || 0), 0);
  }, [modalSelectedAdicionais]);

  const modalUnitTotal = modalBasePrice + modalAdicionaisTotal;
  const modalGrandTotal = modalUnitTotal * modalQuantity;

  // Confirmação do Produto Personalizado para a lista do Pedido
  const handleConfirmCustomizedItem = () => {
    if (!customizingProduct) return;
    setModalError(null);

    const applicable = getProductApplicableGrupos(customizingProduct);

    // Validação de grupos obrigatórios e limites
    for (const grupo of applicable) {
      if (grupo.status === 'inativo') continue;
      const count = modalSelectedAdicionais.filter((item) => item.grupo.id === grupo.id).length;
      if (grupo.obrigatorio && count < (grupo.minimo || 1)) {
        setModalError(
          `O grupo "${grupo.nome}" é obrigatório. Selecione pelo menos ${grupo.minimo || 1} opção(ões).`
        );
        return;
      }
      if (count > grupo.maximo) {
        setModalError(`O grupo "${grupo.nome}" permite no máximo ${grupo.maximo} opção(ões).`);
        return;
      }
    }

    const unitPrice = modalBasePrice + modalAdicionaisTotal;
    const itemTotal = unitPrice * modalQuantity;

    if (editingItemCartId) {
      // Edição de item já existente na lista
      setOrderItemsList((prev) =>
        prev.map((item) =>
          item.id === editingItemCartId
            ? {
                ...item,
                quantity: modalQuantity,
                selectedAdicionais: [...modalSelectedAdicionais],
                notes: modalItemNotes.trim() || undefined,
                unitPrice,
                totalPrice: itemTotal,
              }
            : item
        )
      );
    } else {
      // Novo item inserido
      const newItem: SelectedOrderItem = {
        id: `orditem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        produto: customizingProduct,
        quantity: modalQuantity,
        selectedAdicionais: [...modalSelectedAdicionais],
        notes: modalItemNotes.trim() || undefined,
        unitPrice,
        totalPrice: itemTotal,
      };
      setOrderItemsList((prev) => [...prev, newItem]);
    }

    setCustomizingProduct(null);
    setEditingItemCartId(null);
  };

  // Clique direto no produto da lista: se tiver adicionais abre o modal, se não adiciona direto
  const handleProductCardClick = (produto: Produto) => {
    const applicable = getProductApplicableGrupos(produto);
    if (applicable.length > 0) {
      handleOpenCustomizeModal(produto);
    } else {
      // Adiciona direto 1 unidade do produto simples
      setOrderItemsList((prev) => {
        const existingIdx = prev.findIndex(
          (i) => i.produto.id === produto.id && i.selectedAdicionais.length === 0 && !i.notes
        );
        const price = produto.preco_promocional ?? produto.preco;

        if (existingIdx >= 0) {
          const updated = [...prev];
          const curr = updated[existingIdx];
          const newQty = curr.quantity + 1;
          updated[existingIdx] = {
            ...curr,
            quantity: newQty,
            totalPrice: curr.unitPrice * newQty,
          };
          return updated;
        }

        const newItem: SelectedOrderItem = {
          id: `orditem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          produto,
          quantity: 1,
          selectedAdicionais: [],
          notes: undefined,
          unitPrice: price,
          totalPrice: price,
        };
        return [...prev, newItem];
      });
    }
  };

  // Alteração de quantidade de um item na lista de selecionados
  const handleUpdateItemQuantity = (itemId: string, delta: number) => {
    setOrderItemsList((prev) =>
      prev
        .map((item) => {
          if (item.id === itemId) {
            const nextQty = Math.max(0, item.quantity + delta);
            return {
              ...item,
              quantity: nextQty,
              totalPrice: item.unitPrice * nextQty,
            };
          }
          return item;
        })
        .filter((item) => item.quantity > 0)
    );
  };

  // Remoção de item
  const handleRemoveItem = (itemId: string) => {
    setOrderItemsList((prev) => prev.filter((i) => i.id !== itemId));
  };

  // Subtotal dos itens
  const subtotal = useMemo(() => {
    return orderItemsList.reduce((sum, item) => sum + item.totalPrice, 0);
  }, [orderItemsList]);

  // Taxa de entrega efetiva (permite override manual pelo atendente)
  const effectiveDeliveryFee = useMemo(() => {
    if (deliveryType !== 'delivery') return 0;
    if (customFeeOverride !== '') {
      const parsed = parseFloat(customFeeOverride.replace(',', '.'));
      return !isNaN(parsed) && parsed >= 0 ? parsed : calculatedDeliveryFee;
    }
    return calculatedDeliveryFee;
  }, [deliveryType, customFeeOverride, calculatedDeliveryFee]);

  const total = subtotal + effectiveDeliveryFee;

  // Filtragem dos produtos por busca e categoria
  const filteredProducts = useMemo(() => {
    return produtos.filter((p) => {
      if (selectedCategory !== 'all' && p.categoria_id !== selectedCategory) {
        return false;
      }
      if (productSearch.trim()) {
        const query = productSearch.toLowerCase();
        const matchName = p.nome.toLowerCase().includes(query);
        const matchDesc = (p.descricao || '').toLowerCase().includes(query);
        return matchName || matchDesc;
      }
      return true;
    });
  }, [produtos, selectedCategory, productSearch]);

  // Submissão do Pedido
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerPhone.trim()) {
      setError('Por favor, informe o telefone/WhatsApp do cliente.');
      return;
    }

    const phoneValidation = validateBrazilianPhone(customerPhone);
    if (!phoneValidation.isValid) {
      setError(
        phoneValidation.errorMessage ||
          'Número de telefone inválido. Informe DDD + número (ex: (11) 99999-0000).'
      );
      return;
    }

    if (!customerName.trim()) {
      setError('Por favor, informe o nome do cliente.');
      return;
    }

    if (orderItemsList.length === 0) {
      setError('Selecione pelo menos um item do cardápio para criar o pedido.');
      return;
    }

    if (deliveryType === 'delivery') {
      if (!addressData.rua.trim()) {
        setError('Por favor, informe o nome da rua / logradouro de entrega.');
        return;
      }
      if (!addressData.numero.trim()) {
        setError('Por favor, informe o número da residência.');
        return;
      }
      if (!addressData.bairro.trim()) {
        setError('Por favor, informe o bairro de entrega.');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const cleanPhone = phoneValidation.cleanPhone;
      let finalClienteId = foundCustomerId;

      // 1. Localiza ou cria o cliente sem senha na tabela 'clientes' (conforme requisito)
      if (!finalClienteId && targetRestauranteId) {
        try {
          const clienteRecord = await findOrCreateCustomerByPhone({
            empresaId: targetEmpresaId,
            restauranteId: targetRestauranteId,
            telefone: cleanPhone,
            nome: customerName.trim(),
          });
          if (clienteRecord?.id) {
            finalClienteId = clienteRecord.id;
          }
        } catch (clientErr) {
          console.warn('Aviso ao registrar cliente sem senha:', clientErr);
        }
      }

      // 2. Monta itens no formato do OrderItem
      const finalItems: OrderItem[] = orderItemsList.map((item, index) => {
        const adicionaisMapped = item.selectedAdicionais.map((ad) => ({
          id: ad.adicional.id,
          name: ad.adicional.nome,
          price: ad.adicional.preco || 0,
        }));

        return {
          id: `item-${item.produto.id}-${Date.now()}-${index}`,
          productId: item.produto.id,
          name: item.produto.nome,
          quantity: item.quantity,
          price: item.unitPrice,
          notes: item.notes,
          adicionais: adicionaisMapped,
          complements: adicionaisMapped,
        };
      });

      const now = new Date();
      const timeString = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const tableFinal =
        deliveryType === 'mesa'
          ? customTableNumber.trim()
            ? `Mesa ${customTableNumber.trim()}`
            : `Mesa ${tableNumber}`
          : undefined;

      const formattedDeliveryAddress =
        deliveryType === 'delivery'
          ? formatAddressObjectToString(addressData) || 'Endereço a confirmar'
          : undefined;

      const newOrder: Order = {
        id: `ord-${nextOrderNumber}`,
        empresaId: targetEmpresaId,
        restauranteId: targetRestauranteId,
        orderNumber: `#${nextOrderNumber}`,
        customerName: customerName.trim(),
        customerPhone: formatPhoneNumber(cleanPhone),
        clienteId: finalClienteId || undefined,
        deliveryType,
        deliveryAddress: formattedDeliveryAddress,
        distanciaKm: deliveryType === 'delivery' && distanceKm !== null ? distanceKm : undefined,
        tableNumber: tableFinal,
        items: finalItems,
        subtotal,
        deliveryFee: effectiveDeliveryFee,
        discount: 0,
        totalValue: total,
        paymentMethod,
        paymentStatus: paymentMethod === 'pix' ? 'pago' : 'pendente_entrega',
        createdAt: timeString,
        createdTimestamp: Date.now(),
        status: 'pendente',
        generalNotes: notes.trim() || undefined,
      };

      onCreateOrder(newOrder);

      // Limpar formulário e fechar modal
      setCustomerName('');
      setCustomerPhone('');
      setCustomerStatus('idle');
      setFoundCustomerName(null);
      setFoundCustomerId(null);
      lastAutoLoadedCustomerIdRef.current = null;
      setOrderItemsList([]);
      setAddressData({
        cep: '',
        rua: '',
        numero: '',
        bairro: '',
        cidade: restaurante?.cidade || '',
        estado: restaurante?.estado || 'MG',
        complemento: '',
        referencia: '',
        latitude: undefined,
        longitude: undefined,
      });
      setDistanceKm(null);
      setDeliveryFeeWarning(null);
      setNotes('');
      setCustomFeeOverride('');
      onClose();
    } catch (err: any) {
      console.error('Erro ao registrar novo pedido manual:', err);
      setError(err?.message || 'Ocorreu um erro ao registrar o pedido. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh] my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header do Modal */}
        <div className="px-5 py-4 border-b border-stone-200 bg-stone-50/90 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-stone-900 tracking-tight">
                  Criar Pedido Manual
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 font-extrabold text-xs">
                  #{nextOrderNumber}
                </span>
              </div>
              <p className="text-xs text-stone-500">
                Consulta automática de cliente, cálculo dinâmico de taxa por distância e adicionais do cardápio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulário Principal com Scroll */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          {/* ============================================================== */}
          {/* 1. IDENTIFICAÇÃO DO CLIENTE & ENDEREÇO COM TAXA CALCULADA      */}
          {/* ============================================================== */}
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-orange-600" />
                <span>Dados do Cliente & Entrega</span>
              </h4>
              <span className="text-[11px] text-stone-500">
                Consulta automática por WhatsApp
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Campo de Telefone com Busca Automática */}
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Telefone / WhatsApp *
                </label>
                <div className="relative">
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="(11) 99999-0000"
                    className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border bg-white text-stone-900 focus:outline-none focus:ring-2 transition-all ${
                      customerStatus === 'found'
                        ? 'border-emerald-300 focus:border-emerald-500 focus:ring-emerald-500/20'
                        : customerStatus === 'new'
                        ? 'border-amber-300 focus:border-amber-500 focus:ring-amber-500/20'
                        : 'border-stone-200 focus:ring-orange-500/20 focus:border-orange-500'
                    }`}
                  />
                  {isCheckingCustomer && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[11px] text-stone-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                    </div>
                  )}
                </div>

                {/* Feedback visual da consulta */}
                {customerStatus === 'found' && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200/60 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                    <span>
                      Cliente cadastrado{foundCustomerName ? `: ${foundCustomerName}` : ''}
                    </span>
                  </div>
                )}

                {customerStatus === 'new' && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200/60 font-medium">
                    <UserPlus className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                    <span>Novo cliente (será criado automaticamente sem senha)</span>
                  </div>
                )}
              </div>

              {/* Campo de Nome do Cliente */}
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Nome do Cliente *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex: João da Silva"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
                <span className="text-[10px] text-stone-400 mt-1 block">
                  {customerStatus === 'found'
                    ? 'Nome preenchido automaticamente (editável)'
                    : 'Informe o nome completo do cliente'}
                </span>
              </div>
            </div>

            {/* Tipo de Atendimento: Delivery / Balcão / Mesa */}
            <div className="pt-2 border-t border-stone-200/60">
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                Tipo de Atendimento
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setDeliveryType('delivery')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    deliveryType === 'delivery'
                      ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold shadow-2xs'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Bike className="w-3.5 h-3.5" />
                  <span>Delivery</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryType('retirada')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    deliveryType === 'retirada'
                      ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold shadow-2xs'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Balcão</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryType('mesa')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    deliveryType === 'mesa'
                      ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold shadow-2xs'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Utensils className="w-3.5 h-3.5" />
                  <span>Mesa</span>
                </button>
              </div>
            </div>

            {/* ============================================================== */}
            {/* ENDEREÇO ESTRUTURADO + CÁLCULO DE TAXA (IGUAL CARDÁPIO PÚBLICO)*/}
            {/* ============================================================== */}
            {deliveryType === 'delivery' && (
              <div className="pt-2 border-t border-stone-200/60 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-orange-600" />
                    <span>Endereço de Entrega & Taxa</span>
                  </label>
                  <span className="text-[11px] text-stone-500">
                    CEP preenche rua e bairro automaticamente
                  </span>
                </div>

                {/* Linha 1: CEP com busca ViaCEP e Bairro */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      CEP
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        maxLength={9}
                        value={addressData.cep || ''}
                        onChange={(e) => handleCepLookup(e.target.value)}
                        placeholder="00000-000"
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      />
                      {isSearchingCep && (
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                          <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                        </div>
                      )}
                    </div>
                    {cepError && (
                      <span className="text-[10px] text-rose-500 mt-0.5 block">{cepError}</span>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Bairro *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressData.bairro || ''}
                      onChange={(e) => {
                        setAddressData((prev) => ({
                          ...prev,
                          bairro: e.target.value,
                          latitude: undefined,
                          longitude: undefined,
                        }));
                      }}
                      placeholder="Ex: Centro, Jardim das Flores..."
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                </div>

                {/* Linha 2: Rua e Número */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Rua / Avenida *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressData.rua || ''}
                      onChange={(e) => {
                        setAddressData((prev) => ({
                          ...prev,
                          rua: e.target.value,
                          latitude: undefined,
                          longitude: undefined,
                        }));
                      }}
                      placeholder="Ex: Rua das Palmeiras"
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Número *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressData.numero || ''}
                      onChange={(e) => {
                        setAddressData((prev) => ({
                          ...prev,
                          numero: e.target.value,
                          latitude: undefined,
                          longitude: undefined,
                        }));
                      }}
                      placeholder="Ex: 120"
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                </div>

                {/* Linha 3: Complemento, Referência e Cidade */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Complemento (opcional)
                    </label>
                    <input
                      type="text"
                      value={addressData.complemento || ''}
                      onChange={(e) =>
                        setAddressData((prev) => ({ ...prev, complemento: e.target.value }))
                      }
                      placeholder="Ex: Apto 204, Bloco B"
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Ponto de Referência
                    </label>
                    <input
                      type="text"
                      value={addressData.referencia || ''}
                      onChange={(e) =>
                        setAddressData((prev) => ({ ...prev, referencia: e.target.value }))
                      }
                      placeholder="Ex: Próximo à padaria"
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <div className="col-span-3">
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        Cidade
                      </label>
                      <input
                        type="text"
                        value={addressData.cidade || ''}
                        onChange={(e) =>
                          setAddressData((prev) => ({
                            ...prev,
                            cidade: e.target.value,
                            latitude: undefined,
                            longitude: undefined,
                          }))
                        }
                        placeholder="Cidade"
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        UF
                      </label>
                      <input
                        type="text"
                        maxLength={2}
                        value={addressData.estado || ''}
                        onChange={(e) =>
                          setAddressData((prev) => ({
                            ...prev,
                            estado: e.target.value.toUpperCase(),
                            latitude: undefined,
                            longitude: undefined,
                          }))
                        }
                        placeholder="MG"
                        className="w-full px-2 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-900 uppercase text-center font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Card de Status da Taxa de Entrega Consultada */}
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-orange-600 flex-shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-stone-900">
                          Taxa de Entrega:
                        </span>
                        {isCalculatingFee ? (
                          <span className="text-xs text-orange-700 flex items-center gap-1 font-medium">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Calculando distância...
                          </span>
                        ) : (
                          <span className="text-sm font-black text-orange-600">
                            R$ {effectiveDeliveryFee.toFixed(2).replace('.', ',')}
                          </span>
                        )}
                        {distanceKm !== null && !isCalculatingFee && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-800 font-bold">
                            {distanceKm.toFixed(1)} km
                          </span>
                        )}
                      </div>
                      {deliveryFeeWarning ? (
                        <p className="text-[11px] text-amber-800 mt-0.5">{deliveryFeeWarning}</p>
                      ) : (
                        <p className="text-[10px] text-stone-500 mt-0.5">
                          Calculada automaticamente pelas faixas de distância cadastradas
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Botão de ajuste manual de taxa se necessário */}
                  <div className="flex items-center gap-1.5 self-end sm:self-auto">
                    {isManualFeeOpen ? (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-stone-500">R$</span>
                        <input
                          type="text"
                          value={customFeeOverride}
                          onChange={(e) => setCustomFeeOverride(e.target.value)}
                          placeholder={calculatedDeliveryFee.toFixed(2)}
                          className="w-16 px-2 py-1 text-xs rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCustomFeeOverride('');
                            setIsManualFeeOpen(false);
                          }}
                          className="text-[10px] text-stone-400 hover:text-stone-700 px-1 py-0.5 cursor-pointer"
                        >
                          Resetar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsManualFeeOpen(true)}
                        className="text-[11px] text-orange-600 hover:text-orange-700 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Ajustar taxa</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Número da Mesa (se Mesa) */}
            {deliveryType === 'mesa' && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-200/60">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Mesa Predefinida
                  </label>
                  <select
                    value={tableNumber}
                    onChange={(e) => {
                      setTableNumber(e.target.value);
                      setCustomTableNumber('');
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
                  >
                    {[...Array(20)].map((_, idx) => {
                      const num = String(idx + 1).padStart(2, '0');
                      return (
                        <option key={num} value={num}>
                          Mesa {num}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Ou digite outra mesa
                  </label>
                  <input
                    type="text"
                    value={customTableNumber}
                    onChange={(e) => setCustomTableNumber(e.target.value)}
                    placeholder="Ex: Área externa 05"
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* ============================================================== */}
          {/* 2. CARDÁPIO REAL COM ADICIONAIS & SELEÇÃO DE PRODUTOS          */}
          {/* ============================================================== */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-700">
                  Cardápio do Restaurante
                </label>
                <p className="text-[11px] text-stone-500">
                  Selecione os produtos e personalize os adicionais com valores adicionais
                </p>
              </div>

              {/* Botão de recarregar cardápio */}
              <button
                type="button"
                onClick={loadMenuData}
                disabled={isLoadingMenu}
                className="text-[11px] text-stone-500 hover:text-stone-800 flex items-center gap-1 self-start sm:self-auto cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingMenu ? 'animate-spin text-orange-600' : ''}`} />
                <span>Atualizar cardápio</span>
              </button>
            </div>

            {/* Barra de Filtros e Busca de Produtos */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Buscar produto por nome ou descrição..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Categorias em Chips */}
              {categorias.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                    }`}
                  >
                    Todos ({produtos.length})
                  </button>
                  {categorias.map((cat) => {
                    const count = produtos.filter((p) => p.categoria_id === cat.id).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          selectedCategory === cat.id
                            ? 'bg-orange-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                        }`}
                      >
                        {cat.nome} ({count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lista dos Produtos do Cardápio Real */}
            <div className="border border-stone-200 rounded-2xl overflow-hidden bg-stone-50/40">
              {isLoadingMenu ? (
                <div className="p-8 text-center text-stone-400 space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-orange-600" />
                  <p className="text-xs font-medium text-stone-600">
                    Carregando cardápio e adicionais do restaurante...
                  </p>
                </div>
              ) : menuError ? (
                <div className="p-6 text-center text-xs text-rose-600 space-y-2">
                  <AlertCircle className="w-5 h-5 mx-auto text-rose-500" />
                  <p>{menuError}</p>
                  <button
                    type="button"
                    onClick={loadMenuData}
                    className="text-xs font-bold text-orange-600 hover:underline"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-8 text-center text-stone-400 space-y-1">
                  <Package className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="text-xs font-bold text-stone-600">
                    {productSearch
                      ? 'Nenhum produto encontrado na busca'
                      : 'Nenhum produto cadastrado no cardápio'}
                  </p>
                  <p className="text-[11px] text-stone-400">
                    {productSearch
                      ? 'Tente outro termo de pesquisa ou selecione outra categoria.'
                      : 'Cadastre categorias e produtos na aba Cardápio Digital.'}
                  </p>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-stone-100 p-1.5 space-y-1">
                  {filteredProducts.map((produto) => {
                    const applicableGrupos = getProductApplicableGrupos(produto);
                    const hasAdicionais = applicableGrupos.length > 0;
                    const price = produto.preco_promocional ?? produto.preco;

                    // Quantidade somada deste produto já inserida no pedido
                    const totalQtyInOrder = orderItemsList
                      .filter((i) => i.produto.id === produto.id)
                      .reduce((acc, i) => acc + i.quantity, 0);

                    return (
                      <div
                        key={produto.id}
                        className={`p-2.5 rounded-xl transition-all flex items-center justify-between gap-3 ${
                          totalQtyInOrder > 0
                            ? 'bg-orange-50/70 border border-orange-200/80 shadow-2xs'
                            : 'bg-white hover:bg-stone-50 border border-transparent'
                        }`}
                      >
                        {/* Imagem + Nome e Preço */}
                        <div
                          onClick={() => handleProductCardClick(produto)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                        >
                          {produto.imagem_url ? (
                            <img
                              src={produto.imagem_url}
                              alt={produto.nome}
                              className="w-12 h-12 rounded-xl object-cover border border-stone-200/80 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200/80 text-stone-400 flex items-center justify-center flex-shrink-0 text-base font-bold">
                              🍽️
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h5 className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                                {produto.nome}
                              </h5>
                              {hasAdicionais && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 font-extrabold flex items-center gap-0.5">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  <span>Adicionais ({applicableGrupos.length})</span>
                                </span>
                              )}
                            </div>
                            {produto.descricao && (
                              <p className="text-[11px] text-stone-500 line-clamp-1 mt-0.5">
                                {produto.descricao}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-xs font-extrabold text-orange-600">
                                R$ {price.toFixed(2).replace('.', ',')}
                              </span>
                              {produto.preco_promocional && (
                                <span className="text-[10px] text-stone-400 line-through">
                                  R$ {produto.preco.toFixed(2).replace('.', ',')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Botão de Ação / Adicionar / Personalizar */}
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {hasAdicionais ? (
                            <button
                              type="button"
                              onClick={() => handleOpenCustomizeModal(produto)}
                              className={`h-8 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs ${
                                totalQtyInOrder > 0
                                  ? 'bg-orange-600 hover:bg-orange-700 text-white'
                                  : 'bg-stone-900 hover:bg-stone-800 text-white'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{totalQtyInOrder > 0 ? `+ (${totalQtyInOrder})` : 'Escolher Adicionais'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleProductCardClick(produto)}
                              className={`h-8 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer ${
                                totalQtyInOrder > 0
                                  ? 'bg-orange-600 hover:bg-orange-700 text-white'
                                  : 'bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{totalQtyInOrder > 0 ? `+ (${totalQtyInOrder})` : 'Adicionar'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ============================================================== */}
          {/* 3. RESUMO DOS ITENS SELECIONADOS NO PEDIDO (COM ADICIONAIS)    */}
          {/* ============================================================== */}
          {orderItemsList.length > 0 && (
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-stone-700 uppercase tracking-wider">
                <span>Itens Selecionados ({orderItemsList.reduce((acc, i) => acc + i.quantity, 0)})</span>
                <span className="text-orange-600 font-extrabold">
                  Subtotal: R$ {subtotal.toFixed(2).replace('.', ',')}
                </span>
              </div>

              <div className="space-y-2 divide-y divide-stone-200/60 pt-1">
                {orderItemsList.map((item) => {
                  const hasComplements = item.selectedAdicionais.length > 0;

                  return (
                    <div key={item.id} className="pt-2 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-orange-600 bg-orange-100 px-1.5 py-0.5 rounded text-[11px]">
                            {item.quantity}x
                          </span>
                          <span className="font-bold text-stone-900 text-xs sm:text-sm">
                            {item.produto.nome}
                          </span>
                          <span className="text-[11px] text-stone-500 font-semibold">
                            (R$ {item.unitPrice.toFixed(2).replace('.', ',')} un.)
                          </span>
                        </div>

                        {/* Lista dos adicionais escolhidos */}
                        {hasComplements && (
                          <div className="pl-6 mt-1 flex flex-wrap gap-1">
                            {item.selectedAdicionais.map((ad, adIdx) => (
                              <span
                                key={adIdx}
                                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-stone-200/70 text-stone-700 font-medium"
                              >
                                <span>+ {ad.adicional.nome}</span>
                                {ad.adicional.preco > 0 && (
                                  <span className="font-bold text-stone-900">
                                    (+ R$ {ad.adicional.preco.toFixed(2).replace('.', ',')})
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Observações do item */}
                        {item.notes && (
                          <div className="pl-6 mt-1 text-[11px] text-stone-500 italic">
                            Obs: {item.notes}
                          </div>
                        )}
                      </div>

                      {/* Controles de Quantidade e Preço Total do Item */}
                      <div className="flex items-center gap-2.5 flex-shrink-0 pt-0.5">
                        <span className="font-extrabold text-stone-900 text-xs sm:text-sm whitespace-nowrap">
                          R$ {item.totalPrice.toFixed(2).replace('.', ',')}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQuantity(item.id, -1)}
                            className="w-6 h-6 rounded-md bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold text-stone-800">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQuantity(item.id, 1)}
                            className="w-6 h-6 rounded-md bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Editar ou Remover */}
                        <div className="flex items-center gap-1">
                          {getProductApplicableGrupos(item.produto).length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenCustomizeModal(item.produto, item)}
                              className="p-1 rounded-md text-stone-400 hover:text-orange-600 transition cursor-pointer"
                              title="Editar adicionais"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="p-1 rounded-md text-stone-400 hover:text-rose-600 transition cursor-pointer"
                            title="Remover item"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 4. FORMA DE PAGAMENTO E OBSERVAÇÕES                            */}
          {/* ============================================================== */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Forma de Pagamento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
              >
                <option value="pix">Pix (Pago)</option>
                <option value="cartao_credito">Cartão de Crédito</option>
                <option value="cartao_debito">Cartão de Débito</option>
                <option value="dinheiro">Dinheiro</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Observações Gerais do Pedido
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Troco para R$ 50, entregar na portaria..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>

          {/* ============================================================== */}
          {/* 5. BOX TOTAL DO PEDIDO                                         */}
          {/* ============================================================== */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200/80 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-orange-950 uppercase tracking-wider block">
                Total do Pedido
              </span>
              <span className="text-[11px] text-orange-800">
                Subtotal: R$ {subtotal.toFixed(2).replace('.', ',')}
                {deliveryType === 'delivery' && (
                  <span> + Taxa: R$ {effectiveDeliveryFee.toFixed(2).replace('.', ',')}</span>
                )}
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-orange-600 tracking-tight">
              R$ {total.toFixed(2).replace('.', ',')}
            </span>
          </div>

          {/* Botões de Ação */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-stone-200 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 text-xs font-bold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || orderItemsList.length === 0}
              className="px-5 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-xl transition-all shadow-md shadow-orange-600/20 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registrando Pedido...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Confirmar e Criar Pedido</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* ============================================================== */}
        {/* MODAL DE SELEÇÃO DE ADICIONAIS & PERSONALIZAÇÃO DO PRODUTO     */}
        {/* ============================================================== */}
        {customizingProduct && (
          <div className="fixed inset-0 z-60 bg-stone-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in fade-in zoom-in-95 duration-150">
              {/* Header do Produto */}
              <div className="p-4 border-b border-stone-200 bg-stone-50 flex items-start justify-between gap-3 flex-shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {customizingProduct.imagem_url ? (
                    <img
                      src={customizingProduct.imagem_url}
                      alt={customizingProduct.nome}
                      className="w-14 h-14 rounded-xl object-cover border border-stone-200 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-bold text-xl flex-shrink-0">
                      🍽️
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-stone-900 truncate">
                      {customizingProduct.nome}
                    </h3>
                    {customizingProduct.descricao && (
                      <p className="text-xs text-stone-500 line-clamp-2 mt-0.5">
                        {customizingProduct.descricao}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-xs font-extrabold text-orange-600">
                        Base: R$ {modalBasePrice.toFixed(2).replace('.', ',')}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizingProduct(null)}
                  className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Corpo com Grupos de Adicionais e Observação */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                {modalError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                    <span className="font-medium">{modalError}</span>
                  </div>
                )}

                {/* Grupos de Adicionais Aplicáveis */}
                {getProductApplicableGrupos(customizingProduct).length > 0 ? (
                  <div className="space-y-4">
                    {getProductApplicableGrupos(customizingProduct).map((grupo) => {
                      const isRadio = grupo.maximo === 1;

                      return (
                        <div
                          key={grupo.id}
                          className="bg-stone-50 rounded-xl p-3.5 border border-stone-200/80 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-xs sm:text-sm font-bold text-stone-900">
                                  {grupo.nome}
                                </h4>
                                {grupo.obrigatorio ? (
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 uppercase tracking-wide">
                                    Obrigatório (Mín {grupo.minimo || 1})
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-stone-500 font-medium">
                                    Opcional
                                  </span>
                                )}
                              </div>
                              {grupo.descricao && (
                                <p className="text-[11px] text-stone-500 mt-0.5">
                                  {grupo.descricao}
                                </p>
                              )}
                            </div>
                            <span className="text-[11px] font-bold text-stone-500 whitespace-nowrap">
                              {isRadio ? 'Escolha 1' : `Até ${grupo.maximo}`}
                            </span>
                          </div>

                          {/* Lista das Opções de Adicionais */}
                          <div className="space-y-1.5 pt-1">
                            {(grupo.adicionais || [])
                              .filter((a) => a.ativo !== false && a.status !== 'inativo')
                              .map((adicional) => {
                                const isSelected = modalSelectedAdicionais.some(
                                  (item) => item.adicional.id === adicional.id
                                );

                                return (
                                  <button
                                    key={adicional.id}
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdicionalInModal(grupo, adicional, isSelected)
                                    }
                                    className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-left transition cursor-pointer ${
                                      isSelected
                                        ? 'bg-orange-50 border-orange-400 text-orange-950 font-medium shadow-2xs'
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
                                        ? `+ R$ ${adicional.preco.toFixed(2).replace('.', ',')}`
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
                ) : (
                  <div className="p-4 text-center text-xs text-stone-500 bg-stone-50 rounded-xl">
                    Este produto não possui grupos de adicionais cadastrados.
                  </div>
                )}

                {/* Observações do Item */}
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    Observações do item (opcional)
                  </label>
                  <textarea
                    value={modalItemNotes}
                    onChange={(e) => setModalItemNotes(e.target.value)}
                    placeholder="Ex: Sem cebola, molho à parte, bem passado..."
                    rows={2}
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Rodapé com Seletor de Quantidade e Botão Confirmar */}
              <div className="p-4 border-t border-stone-200 bg-stone-50/80 flex items-center justify-between gap-3 flex-shrink-0">
                <div className="flex items-center border border-stone-200 rounded-xl bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setModalQuantity((q) => Math.max(1, q - 1))}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-100 transition cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center text-xs font-bold text-stone-900">
                    {modalQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalQuantity((q) => q + 1)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-100 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmCustomizedItem}
                  className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-md shadow-orange-600/20"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>
                    {editingItemCartId ? 'Salvar Alterações' : 'Adicionar ao Pedido'} • R${' '}
                    {modalGrandTotal.toFixed(2).replace('.', ',')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
