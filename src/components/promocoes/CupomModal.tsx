import React, { useState, useEffect } from 'react';
import { X, Tag, Users, AlertCircle, Calendar, DollarSign, Percent, Eye, EyeOff } from 'lucide-react';
import { Cupom, ClienteResumoFidelidade } from '../../types';

interface CupomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (cupomData: any) => Promise<void>;
  cupomToEdit?: Cupom | null;
  clientes: ClienteResumoFidelidade[];
}

export const CupomModal: React.FC<CupomModalProps> = ({
  isOpen,
  onClose,
  onSave,
  cupomToEdit,
  clientes,
}) => {
  const [codigo, setCodigo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [tipoDesconto, setTipoDesconto] = useState<'porcentagem' | 'fixo'>('fixo');
  const [valorDesconto, setValorDesconto] = useState<string>('');
  const [valorMinimoPedido, setValorMinimoPedido] = useState<string>('0');
  const [limiteUsoTotal, setLimiteUsoTotal] = useState<string>('');
  const [limiteUsoPorCliente, setLimiteUsoPorCliente] = useState<string>('1');
  const [validoAte, setValidoAte] = useState<string>('');
  const [visivelNoCardapio, setVisivelNoCardapio] = useState<boolean>(true);
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');

  // Elegibilidade
  const [restricaoClientes, setRestricaoClientes] = useState<'todos' | 'especificos'>('todos');
  const [clientesSelecionados, setClientesSelecionados] = useState<string[]>([]);
  const [buscaCliente, setBuscaCliente] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (cupomToEdit) {
        setCodigo(cupomToEdit.codigo || '');
        setDescricao(cupomToEdit.descricao || '');
        setTipoDesconto(cupomToEdit.tipo_desconto || 'fixo');
        setValorDesconto(cupomToEdit.valor_desconto ? String(cupomToEdit.valor_desconto) : '');
        setValorMinimoPedido(cupomToEdit.valor_minimo_pedido ? String(cupomToEdit.valor_minimo_pedido) : '0');
        setLimiteUsoTotal(cupomToEdit.limite_uso_total ? String(cupomToEdit.limite_uso_total) : '');
        setLimiteUsoPorCliente(String(cupomToEdit.limite_uso_por_cliente ?? 1));
        setValidoAte(cupomToEdit.valido_ate ? cupomToEdit.valido_ate.slice(0, 16) : '');
        setVisivelNoCardapio(cupomToEdit.visivel_no_cardapio ?? true);
        setStatus(cupomToEdit.status || 'ativo');

        if (cupomToEdit.clientes_elegiveis && cupomToEdit.clientes_elegiveis.length > 0) {
          setRestricaoClientes('especificos');
          setClientesSelecionados(cupomToEdit.clientes_elegiveis);
        } else {
          setRestricaoClientes('todos');
          setClientesSelecionados([]);
        }
      } else {
        setCodigo('');
        setDescricao('');
        setTipoDesconto('fixo');
        setValorDesconto('');
        setValorMinimoPedido('0');
        setLimiteUsoTotal('');
        setLimiteUsoPorCliente('1');
        setValidoAte('');
        setVisivelNoCardapio(true);
        setStatus('ativo');
        setRestricaoClientes('todos');
        setClientesSelecionados([]);
      }
      setBuscaCliente('');
      setError(null);
    }
  }, [isOpen, cupomToEdit]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCodigo = codigo.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCodigo) {
      setError('Informe o código do cupom.');
      return;
    }

    const numDesconto = Number(valorDesconto.replace(',', '.'));
    if (isNaN(numDesconto) || numDesconto <= 0) {
      setError('Informe um valor de desconto válido e maior que zero.');
      return;
    }

    if (tipoDesconto === 'porcentagem' && (numDesconto <= 0 || numDesconto > 100)) {
      setError('A porcentagem de desconto deve estar entre 1% e 100%.');
      return;
    }

    const numMinimo = Number(valorMinimoPedido.replace(',', '.')) || 0;
    const numLimiteTotal = limiteUsoTotal ? Number(limiteUsoTotal) : null;
    const numLimiteCliente = Number(limiteUsoPorCliente) || 1;

    if (restricaoClientes === 'especificos' && clientesSelecionados.length === 0) {
      setError('Selecione pelo menos um cliente para o cupom exclusivo ou mude para "Todos os clientes".');
      return;
    }

    setLoading(true);
    try {
      await onSave({
        codigo: cleanCodigo,
        descricao: descricao.trim() || null,
        tipo_desconto: tipoDesconto,
        valor_desconto: numDesconto,
        valor_minimo_pedido: numMinimo,
        limite_uso_total: numLimiteTotal,
        limite_uso_por_cliente: numLimiteCliente,
        valido_ate: validoAte ? new Date(validoAte).toISOString() : null,
        visivel_no_cardapio: visivelNoCardapio,
        status,
        clientes_elegiveis_ids: restricaoClientes === 'especificos' ? clientesSelecionados : [],
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar cupom.');
    } finally {
      setLoading(false);
    }
  };

  const toggleCliente = (clienteId: string) => {
    setClientesSelecionados((prev) =>
      prev.includes(clienteId) ? prev.filter((id) => id !== clienteId) : [...prev, clienteId]
    );
  };

  const filteredClientes = clientes.filter(
    (c) =>
      c.nome.toLowerCase().includes(buscaCliente.toLowerCase()) ||
      c.telefone.includes(buscaCliente)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-stone-900 border border-stone-800 w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-stone-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {cupomToEdit ? 'Editar Cupom' : 'Novo Cupom de Desconto'}
              </h2>
              <p className="text-xs text-stone-400">
                Configure as regras, descontos e restrições de uso
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Código e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Código do Cupom *
              </label>
              <input
                type="text"
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                placeholder="Ex: PROMO10, BEMVINDO, VIP20"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-mono font-bold tracking-wider placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Status
              </label>
              <select
                value={status}
                onChange={(e: any) => setStatus(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white focus:outline-none focus:border-orange-500 transition"
              >
                <option value="ativo">Ativo</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          </div>

          {/* Descrição */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
              Descrição / Regra (Opcional)
            </label>
            <input
              type="text"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: R$ 10 OFF em compras acima de R$ 50"
              className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
            />
          </div>

          {/* Tipo de Desconto e Valor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-950/40 border border-stone-800/80">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Tipo de Desconto
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTipoDesconto('fixo')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold border transition ${
                    tipoDesconto === 'fixo'
                      ? 'bg-orange-600 border-orange-500 text-white'
                      : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  Valor Fixo (R$)
                </button>
                <button
                  type="button"
                  onClick={() => setTipoDesconto('porcentagem')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold border transition ${
                    tipoDesconto === 'porcentagem'
                      ? 'bg-orange-600 border-orange-500 text-white'
                      : 'bg-stone-800/60 border-stone-700 text-stone-400 hover:text-white'
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  Porcentagem (%)
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Valor do Desconto {tipoDesconto === 'fixo' ? '(R$)' : '(%)'} *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={valorDesconto}
                onChange={(e) => setValorDesconto(e.target.value)}
                placeholder={tipoDesconto === 'fixo' ? '10.00' : '15'}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white font-semibold placeholder-stone-500 focus:outline-none focus:border-orange-500 transition"
              />
            </div>
          </div>

          {/* Pedido Mínimo e Limites */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Pedido Mínimo (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={valorMinimoPedido}
                onChange={(e) => setValorMinimoPedido(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Usos por Cliente
              </label>
              <input
                type="number"
                min="1"
                value={limiteUsoPorCliente}
                onChange={(e) => setLimiteUsoPorCliente(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Limite Total (Opcional)
              </label>
              <input
                type="number"
                min="1"
                value={limiteUsoTotal}
                onChange={(e) => setLimiteUsoTotal(e.target.value)}
                placeholder="Ilimitado"
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>
          </div>

          {/* Validade e Visibilidade */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-stone-400" />
                Válido Até (Opcional)
              </label>
              <input
                type="datetime-local"
                value={validoAte}
                onChange={(e) => setValidoAte(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-stone-800/80 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:border-orange-500 transition text-sm"
              />
            </div>

            <div className="flex flex-col justify-end space-y-1.5">
              <label className="text-xs font-semibold text-stone-300 uppercase tracking-wide">
                Exibição no Cardápio
              </label>
              <button
                type="button"
                onClick={() => setVisivelNoCardapio(!visivelNoCardapio)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-medium transition ${
                  visivelNoCardapio
                    ? 'bg-emerald-950/30 border-emerald-700/60 text-emerald-300'
                    : 'bg-stone-800/60 border-stone-700 text-stone-400'
                }`}
              >
                <div className="flex items-center gap-2">
                  {visivelNoCardapio ? <Eye className="w-4 h-4 text-emerald-400" /> : <EyeOff className="w-4 h-4" />}
                  <span>{visivelNoCardapio ? 'Visível no Cardápio' : 'Oculto (Cupom Secreto)'}</span>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-md bg-stone-800 font-bold">
                  {visivelNoCardapio ? 'PÚBLICO' : 'PRIVADO'}
                </span>
              </button>
            </div>
          </div>

          {/* Restrição de Clientes (Elegibilidade) */}
          <div className="p-4 rounded-xl bg-stone-950/40 border border-stone-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-500" />
                <span className="text-xs font-semibold text-stone-200 uppercase tracking-wide">
                  Público Alvo / Elegibilidade
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRestricaoClientes('todos')}
                  className={`text-xs px-3 py-1 rounded-lg border font-medium transition ${
                    restricaoClientes === 'todos'
                      ? 'bg-orange-600 border-orange-500 text-white'
                      : 'bg-stone-800 border-stone-700 text-stone-400 hover:text-white'
                  }`}
                >
                  Todos os Clientes
                </button>
                <button
                  type="button"
                  onClick={() => setRestricaoClientes('especificos')}
                  className={`text-xs px-3 py-1 rounded-lg border font-medium transition ${
                    restricaoClientes === 'especificos'
                      ? 'bg-orange-600 border-orange-500 text-white'
                      : 'bg-stone-800 border-stone-700 text-stone-400 hover:text-white'
                  }`}
                >
                  Clientes Selecionados ({clientesSelecionados.length})
                </button>
              </div>
            </div>

            {restricaoClientes === 'especificos' && (
              <div className="space-y-2 pt-2 border-t border-stone-800">
                <input
                  type="text"
                  value={buscaCliente}
                  onChange={(e) => setBuscaCliente(e.target.value)}
                  placeholder="Pesquisar cliente por nome ou telefone..."
                  className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-lg text-xs text-white placeholder-stone-500 focus:outline-none focus:border-orange-500"
                />

                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {filteredClientes.length === 0 ? (
                    <p className="text-xs text-stone-500 py-3 text-center">
                      Nenhum cliente cadastrado ou encontrado.
                    </p>
                  ) : (
                    filteredClientes.map((c) => {
                      const isSelected = clientesSelecionados.includes(c.id);
                      return (
                        <div
                          key={c.id}
                          onClick={() => toggleCliente(c.id)}
                          className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${
                            isSelected
                              ? 'bg-orange-500/20 border border-orange-500/50 text-white'
                              : 'bg-stone-900/60 hover:bg-stone-800/80 text-stone-300'
                          }`}
                        >
                          <div className="flex flex-col">
                            <span className="font-medium">{c.nome}</span>
                            <span className="text-[11px] text-stone-400">{c.telefone}</span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isSelected ? 'bg-orange-600 text-white' : 'bg-stone-800 text-stone-400'
                            }`}
                          >
                            {isSelected ? 'SELECIONADO' : 'SELECIONAR'}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-stone-800 bg-stone-950/40">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-stone-400 hover:text-white rounded-xl hover:bg-stone-800 transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-5 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Salvando...' : cupomToEdit ? 'Atualizar Cupom' : 'Criar Cupom'}
          </button>
        </div>
      </div>
    </div>
  );
};
