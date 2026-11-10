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
} from 'lucide-react';
import { DeliveryType, Order, OrderItem, Produto, Categoria } from '../types';
import { formatPhoneNumber, validateBrazilianPhone } from '../lib/phoneValidation';
import {
  fetchProdutos,
  fetchCategorias,
  findCustomerByPhoneOnly,
  findOrCreateCustomerByPhone,
} from '../lib/supabase';
import { useRestaurant } from '../context/RestaurantContext';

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

  // Estados do Cardápio Real
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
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

  // Estados do Pedido
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('delivery');
  const [address, setAddress] = useState('');
  const [tableNumber, setTableNumber] = useState('01');
  const [customTableNumber, setCustomTableNumber] = useState('');
  const [selectedItems, setSelectedItems] = useState<{
    [productId: string]: { produto: Produto; quantity: number; notes?: string };
  }>({});
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'cartao_credito' | 'cartao_debito' | 'dinheiro'>('pix');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ref para controle de requisições de consulta de telefone (cancelar requisição antiga)
  const phoneLookupAbortRef = useRef<number>(0);

  // Carrega produtos e categorias do restaurante real quando o modal abre
  const loadMenuData = useCallback(async () => {
    if (!targetRestauranteId) return;
    setIsLoadingMenu(true);
    setMenuError(null);
    try {
      const [prods, cats] = await Promise.all([
        fetchProdutos(targetRestauranteId),
        fetchCategorias(targetRestauranteId),
      ]);
      setProdutos(prods.filter((p) => p.disponivel !== false && p.status !== 'inativo'));
      setCategorias(cats.filter((c) => c.status !== 'inativo'));
    } catch (err: any) {
      console.error('Erro ao carregar cardápio no modal de novo pedido:', err);
      setMenuError('Não foi possível carregar os produtos do cardápio.');
    } finally {
      setIsLoadingMenu(false);
    }
  }, [targetRestauranteId]);

  useEffect(() => {
    if (isOpen && targetRestauranteId) {
      loadMenuData();
    }
  }, [isOpen, targetRestauranteId, loadMenuData]);

  // Consulta automática de cliente pelo telefone digitado (mesmo sistema do Cardápio Público)
  const handlePhoneChange = useCallback(
    async (rawPhone: string) => {
      const formatted = formatPhoneNumber(rawPhone);
      setCustomerPhone(formatted);
      if (error && error.toLowerCase().includes('telefone')) {
        setError(null);
      }

      const validation = validateBrazilianPhone(formatted);
      const cleanDigits = validation.cleanPhone;

      // Se apagou ou tem menos de 10 dígitos, volta ao estado ocioso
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

        // Ignora se houve outra digitação enquanto essa consulta ocorria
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

          // Se tiver endereço previamente cadastrado e o campo de endereço estiver vazio, preenche
          const profileAddr = (existing.endereco_entrega || existing.enderecoEntrega) as any;
          if (profileAddr && !address) {
            if (typeof profileAddr === 'string') {
              setAddress(profileAddr);
            } else if (typeof profileAddr === 'object') {
              const formattedAddr = [
                profileAddr.rua || profileAddr.logradouro,
                profileAddr.numero,
                profileAddr.complemento,
                profileAddr.bairro,
                profileAddr.cidade,
              ]
                .filter(Boolean)
                .join(', ');
              if (formattedAddr) setAddress(formattedAddr);
            }
          }
        } else {
          setCustomerStatus('new');
          setFoundCustomerName(null);
          setFoundCustomerId(null);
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
    [targetRestauranteId, error, address]
  );

  // Alteração de quantidade de um produto
  const handleQuantityChange = (produto: Produto, delta: number) => {
    setSelectedItems((prev) => {
      const current = prev[produto.id];
      const currentQty = current ? current.quantity : 0;
      const nextQty = Math.max(0, currentQty + delta);

      const updated = { ...prev };
      if (nextQty === 0) {
        delete updated[produto.id];
      } else {
        updated[produto.id] = {
          produto,
          quantity: nextQty,
          notes: current?.notes,
        };
      }
      return updated;
    });
  };

  // Itens selecionados formatados
  const selectedItemsList = useMemo(() => {
    return (Object.values(selectedItems) as { produto: Produto; quantity: number; notes?: string }[]).filter(
      (item) => item.quantity > 0
    );
  }, [selectedItems]);

  // Cálculo de Subtotal e Taxa de Entrega
  const subtotal = useMemo(() => {
    return selectedItemsList.reduce((sum, item) => {
      const price = item.produto.preco_promocional ?? item.produto.preco;
      return sum + price * item.quantity;
    }, 0);
  }, [selectedItemsList]);

  const deliveryFee = useMemo(() => {
    if (deliveryType !== 'delivery') return 0;
    return Number(restaurante?.taxa_entrega_padrao ?? 5.0);
  }, [deliveryType, restaurante?.taxa_entrega_padrao]);

  const total = subtotal + deliveryFee;

  // Filtragem dos produtos do cardápio real por categoria e busca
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

    if (selectedItemsList.length === 0) {
      setError('Selecione pelo menos um item do cardápio para criar o pedido.');
      return;
    }

    if (deliveryType === 'delivery' && !address.trim()) {
      setError('Por favor, informe o endereço de entrega do cliente.');
      return;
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
      const orderItems: OrderItem[] = selectedItemsList.map((item, index) => {
        const price = item.produto.preco_promocional ?? item.produto.preco;
        return {
          id: `item-${item.produto.id}-${Date.now()}-${index}`,
          productId: item.produto.id,
          name: item.produto.nome,
          quantity: item.quantity,
          price,
          notes: item.notes,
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

      const newOrder: Order = {
        id: `ord-${nextOrderNumber}`,
        empresaId: targetEmpresaId,
        restauranteId: targetRestauranteId,
        orderNumber: `#${nextOrderNumber}`,
        customerName: customerName.trim(),
        customerPhone: formatPhoneNumber(cleanPhone),
        clienteId: finalClienteId || undefined,
        deliveryType,
        deliveryAddress:
          deliveryType === 'delivery' ? address.trim() || 'Endereço a confirmar' : undefined,
        tableNumber: tableFinal,
        items: orderItems,
        subtotal,
        deliveryFee,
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
      setSelectedItems({});
      setAddress('');
      setNotes('');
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
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh] my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header do Modal */}
        <div className="px-5 py-4 border-b border-stone-200 bg-stone-50/80 flex items-center justify-between flex-shrink-0">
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
                Lançamento manual no painel operacional com consulta e cadastro de cliente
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
          {/* 1. IDENTIFICAÇÃO DO CLIENTE (CONSULTA POR NÚMERO & CADASTRO)   */}
          {/* ============================================================== */}
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-orange-600" />
                <span>Dados do Cliente</span>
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

            {/* Endereço (se Delivery) */}
            {deliveryType === 'delivery' && (
              <div className="pt-1">
                <label className="block text-xs font-bold text-stone-700 mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" />
                  <span>Endereço de Entrega *</span>
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número, complemento e bairro"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            )}

            {/* Número da Mesa (se Mesa) */}
            {deliveryType === 'mesa' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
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
          {/* 2. CARDÁPIO REAL DO RESTAURANTE (SELEÇÃO DE PRODUTOS)          */}
          {/* ============================================================== */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-700">
                  Cardápio do Restaurante
                </label>
                <p className="text-[11px] text-stone-500">
                  Produtos sincronizados do cardápio digital oficial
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
                    Carregando cardápio do restaurante...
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
                <div className="max-h-60 overflow-y-auto divide-y divide-stone-100 p-1.5 space-y-1">
                  {filteredProducts.map((produto) => {
                    const selected = selectedItems[produto.id];
                    const qty = selected ? selected.quantity : 0;
                    const price = produto.preco_promocional ?? produto.preco;

                    return (
                      <div
                        key={produto.id}
                        className={`p-2 rounded-xl transition-all flex items-center justify-between gap-3 ${
                          qty > 0
                            ? 'bg-orange-50/70 border border-orange-200/80 shadow-2xs'
                            : 'bg-white hover:bg-stone-50 border border-transparent'
                        }`}
                      >
                        {/* Imagem + Nome e Preço */}
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {produto.imagem_url ? (
                            <img
                              src={produto.imagem_url}
                              alt={produto.nome}
                              className="w-11 h-11 rounded-lg object-cover border border-stone-200/80 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-stone-100 border border-stone-200/80 text-stone-400 flex items-center justify-center flex-shrink-0 text-xs font-bold">
                              🍽️
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h5 className="text-xs font-bold text-stone-900 truncate">
                                {produto.nome}
                              </h5>
                              {produto.categoria?.nome && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-stone-100 text-stone-600 font-medium truncate hidden sm:inline">
                                  {produto.categoria.nome}
                                </span>
                              )}
                            </div>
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

                        {/* Botões de Quantidade */}
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {qty > 0 && (
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(produto, -1)}
                              className="w-7 h-7 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-bold text-xs flex items-center justify-center transition cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {qty > 0 && (
                            <span className="w-6 text-center text-xs font-extrabold text-stone-900">
                              {qty}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleQuantityChange(produto, 1)}
                            className={`h-7 px-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer ${
                              qty > 0
                                ? 'bg-orange-600 hover:bg-orange-700 text-white'
                                : 'bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {qty === 0 && <span>Adicionar</span>}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ============================================================== */}
          {/* 3. RESUMO DOS ITENS SELECIONADOS NO PEDIDO                     */}
          {/* ============================================================== */}
          {selectedItemsList.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-stone-700 uppercase tracking-wider">
                <span>Itens Selecionados ({selectedItemsList.reduce((acc, i) => acc + i.quantity, 0)})</span>
                <span className="text-orange-600 font-extrabold">
                  Subtotal: R$ {subtotal.toFixed(2).replace('.', ',')}
                </span>
              </div>

              <div className="space-y-1.5 divide-y divide-stone-200/60 pt-1">
                {selectedItemsList.map((item) => {
                  const price = item.produto.preco_promocional ?? item.produto.preco;
                  const itemTotal = price * item.quantity;

                  return (
                    <div key={item.produto.id} className="pt-1.5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-orange-600 bg-orange-100 px-1.5 py-0.2 rounded">
                          {item.quantity}x
                        </span>
                        <span className="font-medium text-stone-800">{item.produto.nome}</span>
                      </div>
                      <div className="flex items-center gap-2 font-semibold text-stone-700">
                        <span>R$ {itemTotal.toFixed(2).replace('.', ',')}</span>
                        <button
                          type="button"
                          onClick={() => handleQuantityChange(item.produto, -item.quantity)}
                          className="text-stone-400 hover:text-rose-600 transition cursor-pointer p-0.5"
                          title="Remover item"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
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
                Observações do Pedido
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Sem cebola, troco p/ R$ 50..."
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
                  <span> + Taxa: R$ {deliveryFee.toFixed(2).replace('.', ',')}</span>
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
              disabled={isSubmitting || selectedItemsList.length === 0}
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
      </div>
    </div>
  );
};
