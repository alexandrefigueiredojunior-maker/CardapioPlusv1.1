import React, { useState } from 'react';
import { X, Plus, Bike, Store, Utensils, AlertCircle } from 'lucide-react';
import { DeliveryType, Order, OrderItem } from '../types';
import { formatPhoneNumber, validateBrazilianPhone } from '../lib/phoneValidation';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateOrder: (newOrder: Order) => void;
  nextOrderNumber: number;
}

const SAMPLE_MENU_ITEMS: { name: string; price: number }[] = [
  { name: 'Burger Clássico Artesanal', price: 28.0 },
  { name: 'Smash Bacon Especial', price: 32.0 },
  { name: 'Batata Frita Rústica', price: 16.0 },
  { name: 'Pizza Média Calabresa', price: 46.0 },
  { name: 'Coca-Cola Lata 350ml', price: 6.5 },
  { name: 'Suco de Laranja Natural 400ml', price: 9.0 },
];

export const NewOrderModal: React.FC<NewOrderModalProps> = ({
  isOpen,
  onClose,
  onCreateOrder,
  nextOrderNumber,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('delivery');
  const [address, setAddress] = useState('');
  const [tableNumber, setTableNumber] = useState('Mesa 01');
  const [selectedItems, setSelectedItems] = useState<{ [key: string]: number }>({
    'Burger Clássico Artesanal': 1,
    'Coca-Cola Lata 350ml': 1,
  });
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'cartao_credito' | 'dinheiro'>('pix');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleQuantityChange = (itemName: string, delta: number) => {
    setSelectedItems((prev) => {
      const current = prev[itemName] || 0;
      const nextVal = Math.max(0, current + delta);
      const updated = { ...prev };
      if (nextVal === 0) {
        delete updated[itemName];
      } else {
        updated[itemName] = nextVal;
      }
      return updated;
    });
  };

  const calculateSubtotal = () => {
    return Object.entries(selectedItems).reduce((total: number, [itemName, qty]) => {
      const itemDef = SAMPLE_MENU_ITEMS.find((i) => i.name === itemName);
      const quantityNum = Number(qty);
      return total + (itemDef ? itemDef.price * quantityNum : 0);
    }, 0);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError('Por favor, informe o nome do cliente.');
      return;
    }

    if (!customerPhone.trim()) {
      setError('Por favor, informe o número de telefone do cliente.');
      return;
    }

    const phoneValidation = validateBrazilianPhone(customerPhone);
    if (!phoneValidation.isValid) {
      setError(
        phoneValidation.errorMessage ||
        'Por favor, informe um número de telefone válido com DDD (ex: (11) 99999-0000).'
      );
      return;
    }

    if (Object.keys(selectedItems).length === 0) {
      setError('Adicione ao menos um item ao pedido.');
      return;
    }

    const items: OrderItem[] = Object.entries(selectedItems).map(([name, quantity], index) => {
      const itemDef = SAMPLE_MENU_ITEMS.find((i) => i.name === name);
      return {
        id: `item-new-${Date.now()}-${index}`,
        name,
        quantity: Number(quantity),
        price: itemDef ? itemDef.price : 20.0,
      };
    });

    const now = new Date();
    const timeString = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const subtotal = calculateSubtotal();
    const deliveryFee = deliveryType === 'delivery' ? 5.0 : 0.0;
    const total = subtotal + deliveryFee;

    const newOrder: Order = {
      id: `ord-${nextOrderNumber}`,
      empresaId: '',
      restauranteId: '',
      orderNumber: `#${nextOrderNumber}`,
      customerName: customerName.trim(),
      customerPhone: formatPhoneNumber(phoneValidation.cleanPhone),
      deliveryType,
      deliveryAddress: deliveryType === 'delivery' ? (address.trim() || 'Endereço a confirmar') : undefined,
      tableNumber: deliveryType === 'mesa' ? tableNumber : undefined,
      items,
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
    onClose();
    // Reset fields
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    setNotes('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
          <div>
            <h3 className="text-lg font-bold text-stone-900 tracking-tight">
              Criar Novo Pedido
            </h3>
            <p className="text-xs text-stone-500">
              Registrar pedido manual no fluxo do restaurante (#{nextOrderNumber})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Delivery Type selector */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">
              Tipo de Atendimento
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDeliveryType('delivery')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  deliveryType === 'delivery'
                    ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Bike className="w-3.5 h-3.5" />
                <span>Delivery</span>
              </button>

              <button
                type="button"
                onClick={() => setDeliveryType('retirada')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  deliveryType === 'retirada'
                    ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Balcão</span>
              </button>

              <button
                type="button"
                onClick={() => setDeliveryType('mesa')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  deliveryType === 'mesa'
                    ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Utensils className="w-3.5 h-3.5" />
                <span>Mesa</span>
              </button>
            </div>
          </div>

          {/* Customer info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Nome do Cliente *
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex: João da Silva"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Telefone / WhatsApp *
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => {
                  const formatted = formatPhoneNumber(e.target.value);
                  setCustomerPhone(formatted);
                  if (error && error.toLowerCase().includes('telefone')) {
                    setError(null);
                  }
                }}
                placeholder="(11) 99999-0000"
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 transition-all ${
                  customerPhone && !validateBrazilianPhone(customerPhone).isValid
                    ? 'border-amber-300 focus:border-amber-500 focus:ring-amber-500/20'
                    : customerPhone && validateBrazilianPhone(customerPhone).isValid
                    ? 'border-emerald-300 focus:border-emerald-500 focus:ring-emerald-500/20'
                    : 'border-stone-200 focus:ring-orange-500/20 focus:border-orange-500'
                }`}
              />
              {customerPhone && !validateBrazilianPhone(customerPhone).isValid && (
                <p className="text-[11px] text-amber-600 font-medium mt-1">
                  {validateBrazilianPhone(customerPhone).errorMessage}
                </p>
              )}
            </div>
          </div>

          {deliveryType === 'delivery' && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Endereço de Entrega
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número, complemento e bairro"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          )}

          {deliveryType === 'mesa' && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Número da Mesa
              </label>
              <select
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              >
                <option value="Mesa 01">Mesa 01</option>
                <option value="Mesa 02">Mesa 02</option>
                <option value="Mesa 03">Mesa 03</option>
                <option value="Mesa 04">Mesa 04</option>
                <option value="Mesa 05">Mesa 05</option>
                <option value="Mesa 06">Mesa 06</option>
                <option value="Mesa 07">Mesa 07</option>
                <option value="Mesa 08">Mesa 08</option>
              </select>
            </div>
          )}

          {/* Items Selector */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-2">
              Selecione os Itens do Pedido
            </label>
            <div className="space-y-2 border border-stone-200 rounded-xl p-3 bg-stone-50/50">
              {SAMPLE_MENU_ITEMS.map((item) => {
                const qty = selectedItems[item.name] || 0;
                return (
                  <div
                    key={item.name}
                    className="flex items-center justify-between py-1.5 px-2 rounded-lg bg-white border border-stone-100"
                  >
                    <div>
                      <div className="text-xs font-semibold text-stone-800">{item.name}</div>
                      <div className="text-[11px] text-stone-400">R$ {item.price.toFixed(2).replace('.', ',')}</div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(item.name, -1)}
                        className="w-6 h-6 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs flex items-center justify-center transition-colors"
                      >
                        -
                      </button>
                      <span className="w-5 text-center text-xs font-bold text-stone-800">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(item.name, 1)}
                        className="w-6 h-6 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center transition-colors"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Payment and notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Pagamento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              >
                <option value="pix">Pix (Pago)</option>
                <option value="cartao_credito">Cartão de Crédito</option>
                <option value="dinheiro">Dinheiro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Observações
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Sem cebola, troco p/ 50"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Total Display */}
          <div className="p-3.5 rounded-xl bg-orange-50/60 border border-orange-200/70 flex items-center justify-between">
            <span className="text-xs font-bold text-orange-950 uppercase tracking-wider">
              Total do Pedido:
            </span>
            <span className="text-base font-extrabold text-orange-600">
              R$ {(calculateSubtotal() + (deliveryType === 'delivery' ? 5.0 : 0.0)).toFixed(2).replace('.', ',')}
            </span>
          </div>

          {/* Action buttons */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors shadow-sm shadow-orange-600/20 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Lançar Pedido</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
