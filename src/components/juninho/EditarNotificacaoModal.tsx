import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Bot,
  Sparkles,
  RotateCcw,
  Check,
  CheckCheck,
  Info,
  MessageSquare,
  AlertTriangle,
  Truck,
  ShoppingBag,
  Star,
  Heart,
  Clock,
  ShieldAlert,
  Send,
} from 'lucide-react';
import { NotificacaoPedidoConfig } from '../../types';
import { VARIAVEIS_NOTIFICACOES, renderPreviewMensagem } from '../../services/juninho';

interface EditarNotificacaoModalProps {
  notificacao: NotificacaoPedidoConfig | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    codigo: string,
    dados: {
      mensagem_delivery?: string | null;
      mensagem_retirada?: string | null;
      mensagem_avaliacao?: string | null;
      mensagem_agradecimento_avaliacao?: string | null;
    }
  ) => Promise<void>;
  onRestoreDefault: (codigo: string) => Promise<void>;
  restaurantName?: string;
}

export const EditarNotificacaoModal: React.FC<EditarNotificacaoModalProps> = ({
  notificacao,
  isOpen,
  onClose,
  onSave,
  onRestoreDefault,
  restaurantName = 'Life Food',
}) => {
  // Estado das mensagens (utilizando os campos reais da tabela config_notificacoes_pedidos)
  const [mensagemDelivery, setMensagemDelivery] = useState<string>('');
  const [mensagemRetirada, setMensagemRetirada] = useState<string>('');
  const [mensagemAvaliacao, setMensagemAvaliacao] = useState<string>('');
  const [mensagemAgradecimento, setMensagemAgradecimento] = useState<string>('');

  // Sub-abas internas de edição
  const [activeModalidade, setActiveModalidade] = useState<'delivery' | 'retirada'>('delivery');
  const [activeAvaliacaoTab, setActiveAvaliacaoTab] = useState<'solicitacao' | 'agradecimento'>('solicitacao');

  // Estados de ação e feedback
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Inicializa os campos quando a notificação muda ou o modal abre
  useEffect(() => {
    if (notificacao && isOpen) {
      setErrorMessage(null);
      setSaveSuccess(false);

      if (notificacao.isAvaliacao) {
        setMensagemAvaliacao(
          notificacao.mensagem_avaliacao ?? notificacao.mensagem_padrao_solicitacao ?? ''
        );
        setMensagemAgradecimento(
          notificacao.mensagem_agradecimento_avaliacao ?? notificacao.mensagem_padrao_agradecimento ?? ''
        );
        setActiveAvaliacaoTab('solicitacao');
      } else if (notificacao.exclusivoDelivery) {
        setMensagemDelivery(
          notificacao.mensagem_delivery ?? notificacao.mensagem_padrao_delivery ?? ''
        );
        setActiveModalidade('delivery');
      } else {
        setMensagemDelivery(
          notificacao.mensagem_delivery ?? notificacao.mensagem_padrao_delivery ?? ''
        );
        setMensagemRetirada(
          notificacao.mensagem_retirada ?? notificacao.mensagem_padrao_retirada ?? ''
        );
        setActiveModalidade('delivery');
      }
    }
  }, [notificacao, isOpen]);

  if (!isOpen || !notificacao) return null;

  // Determina qual texto está ativo na tela de edição
  const getActiveText = (): string => {
    if (notificacao.isAvaliacao) {
      return activeAvaliacaoTab === 'solicitacao' ? mensagemAvaliacao : mensagemAgradecimento;
    }
    if (notificacao.exclusivoDelivery) {
      return mensagemDelivery;
    }
    return activeModalidade === 'delivery' ? mensagemDelivery : mensagemRetirada;
  };

  // Atualiza o texto do campo ativo
  const setActiveText = (newVal: string) => {
    if (notificacao.isAvaliacao) {
      if (activeAvaliacaoTab === 'solicitacao') setMensagemAvaliacao(newVal);
      else setMensagemAgradecimento(newVal);
    } else if (notificacao.exclusivoDelivery) {
      setMensagemDelivery(newVal);
    } else {
      if (activeModalidade === 'delivery') setMensagemDelivery(newVal);
      else setMensagemRetirada(newVal);
    }
  };

  // Insere uma variável na posição do cursor
  const handleInsertVariable = (tag: string) => {
    const currentText = getActiveText();
    const textarea = textareaRef.current;
    if (!textarea) {
      setActiveText(currentText + tag);
      return;
    }

    const startPos = textarea.selectionStart ?? currentText.length;
    const endPos = textarea.selectionEnd ?? currentText.length;
    const textBefore = currentText.substring(0, startPos);
    const textAfter = currentText.substring(endPos);

    const updated = `${textBefore}${tag}${textAfter}`;
    setActiveText(updated);

    setTimeout(() => {
      textarea.focus();
      const newCursorPos = startPos + tag.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 10);
  };

  // Salvar no Supabase
  const handleSave = async () => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      if (notificacao.isAvaliacao) {
        await onSave(notificacao.codigo, {
          mensagem_avaliacao: mensagemAvaliacao,
          mensagem_agradecimento_avaliacao: mensagemAgradecimento,
        });
      } else if (notificacao.exclusivoDelivery) {
        await onSave(notificacao.codigo, {
          mensagem_delivery: mensagemDelivery,
        });
      } else {
        await onSave(notificacao.codigo, {
          mensagem_delivery: mensagemDelivery,
          mensagem_retirada: mensagemRetirada,
        });
      }

      setSaveSuccess(true);
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      console.error('[EditarNotificacaoModal] Erro ao salvar:', err);
      setErrorMessage(err?.message || 'Falha ao salvar no banco de dados Supabase.');
    } finally {
      setIsSaving(false);
    }
  };

  // Restaurar mensagem padrão
  const handleRestore = async () => {
    setIsRestoring(true);
    setErrorMessage(null);

    try {
      await onRestoreDefault(notificacao.codigo);

      if (notificacao.isAvaliacao) {
        setMensagemAvaliacao(notificacao.mensagem_padrao_solicitacao || '');
        setMensagemAgradecimento(notificacao.mensagem_padrao_agradecimento || '');
      } else if (notificacao.exclusivoDelivery) {
        setMensagemDelivery(notificacao.mensagem_padrao_delivery || '');
      } else {
        setMensagemDelivery(notificacao.mensagem_padrao_delivery || '');
        setMensagemRetirada(notificacao.mensagem_padrao_retirada || '');
      }

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err: any) {
      console.error('[EditarNotificacaoModal] Erro ao restaurar:', err);
      setErrorMessage(err?.message || 'Erro ao restaurar mensagem padrão.');
    } finally {
      setIsRestoring(false);
    }
  };

  // Texto para prévia no WhatsApp
  const previewTexto = renderPreviewMensagem(getActiveText(), {
    '{restaurante}': restaurantName,
  });

  const now = new Date();
  const timeFormatted = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden text-stone-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-stone-200 bg-stone-50/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-stone-900 leading-tight">
                  Personalizar Notificação: {notificacao.nome}
                </h3>
                {notificacao.suportaModalidades && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    Delivery e Retirada
                  </span>
                )}
                {notificacao.exclusivoDelivery && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                    Exclusivo Delivery
                  </span>
                )}
                {notificacao.isAvaliacao && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                    Solicitação e Agradecimento
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-0.5 line-clamp-1">
                {notificacao.descricao}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 flex items-center justify-center transition cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Split in 2 Columns */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Form & Variables (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Seletor de Modalidade (Delivery vs Retirada) */}
            {notificacao.suportaModalidades && (
              <div className="bg-stone-100 p-1 rounded-xl flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveModalidade('delivery')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                    activeModalidade === 'delivery'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Truck className="w-4 h-4 text-orange-600" />
                  <span>Mensagem para Delivery</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModalidade('retirada')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                    activeModalidade === 'retirada'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4 text-blue-600" />
                  <span>Mensagem para Retirada</span>
                </button>
              </div>
            )}

            {/* Seletor de Avaliação (Solicitação vs Agradecimento) */}
            {notificacao.isAvaliacao && (
              <div className="space-y-2">
                <div className="bg-stone-100 p-1 rounded-xl flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveAvaliacaoTab('solicitacao')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                      activeAvaliacaoTab === 'solicitacao'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                    <span>1. Pedir Avaliação (mensagem_avaliacao)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAvaliacaoTab('agradecimento')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                      activeAvaliacaoTab === 'agradecimento'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Heart className="w-4 h-4 text-rose-500" />
                    <span>2. Agradecimento (mensagem_agradecimento_avaliacao)</span>
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 italic">
                  {activeAvaliacaoTab === 'solicitacao'
                    ? 'Mensagem enviada após a conclusão do pedido contendo o link para o cliente avaliar.'
                    : 'Mensagem enviada automaticamente logo após o cliente submeter a avaliação.'}
                </p>
              </div>
            )}

            {/* Caixa de Texto */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-stone-500" />
                  <span>
                    {notificacao.isAvaliacao
                      ? activeAvaliacaoTab === 'solicitacao'
                        ? 'Texto da Solicitação de Avaliação'
                        : 'Texto do Agradecimento'
                      : notificacao.suportaModalidades
                      ? activeModalidade === 'delivery'
                        ? 'Texto para Pedidos Delivery'
                        : 'Texto para Pedidos de Retirada'
                      : 'Mensagem do Juninho'}
                  </span>
                </label>
              </div>

              <textarea
                ref={textareaRef}
                value={getActiveText()}
                onChange={(e) => setActiveText(e.target.value)}
                rows={5}
                placeholder="Digite o texto da notificação..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-sm text-stone-900 bg-white placeholder-stone-400 font-normal leading-relaxed transition-all resize-y min-h-[120px]"
              />
              <p className="text-[11px] text-stone-500 mt-1 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                <span>As variáveis dinâmicas inseridas abaixo são substituídas com os dados reais do pedido no envio.</span>
              </p>
            </div>

            {/* Variáveis Dinâmicas */}
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                  Variáveis Dinâmicas do Pedido
                </span>
                <span className="text-[10px] text-stone-500 font-medium">
                  Clique para inserir no cursor
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {VARIAVEIS_NOTIFICACOES.map((v) => (
                  <button
                    key={v.tag}
                    type="button"
                    onClick={() => handleInsertVariable(v.tag)}
                    title={`${v.descricao} (exemplo: ${v.exemplo})`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold bg-white hover:bg-orange-50 text-orange-700 hover:text-orange-800 border border-stone-200 hover:border-orange-300 shadow-2xs transition-all active:scale-95 cursor-pointer"
                  >
                    <span>{v.tag}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: WhatsApp Live Preview (5 cols) */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="text-xs font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span>Prévia no WhatsApp</span>
              <span className="text-[10px] font-normal text-stone-400 capitalize">
                ({notificacao.isAvaliacao ? activeAvaliacaoTab : notificacao.suportaModalidades ? activeModalidade : 'notificação'})
              </span>
            </div>

            {/* WhatsApp Chat Device Frame */}
            <div className="flex-1 flex flex-col rounded-2xl overflow-hidden border border-emerald-950/20 shadow-md bg-[#efeae2] relative min-h-[340px]">
              {/* WhatsApp Header */}
              <div className="bg-[#075e54] text-white px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
                <div className="w-8 h-8 rounded-full bg-emerald-700 border border-white/20 flex items-center justify-center text-white">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate leading-tight">
                    Juninho • {restaurantName}
                  </p>
                  <p className="text-[10px] text-emerald-200 leading-tight">
                    Notificações de Pedido • online
                  </p>
                </div>
              </div>

              {/* Chat Canvas */}
              <div className="flex-1 p-3 flex flex-col justify-end space-y-2.5 bg-[#e5ddd5]/60 bg-[radial-gradient(#00000008_1px,transparent_1px)] [background-size:16px_16px]">
                {/* Visualização de Simulação de Avaliação: se estiver em agradecimento, mostra a nota dada pelo cliente antes */}
                {notificacao.isAvaliacao && activeAvaliacaoTab === 'agradecimento' && (
                  <div className="self-start max-w-[85%] bg-white rounded-lg rounded-tl-none p-2.5 shadow-2xs text-xs text-stone-800 space-y-1">
                    <p className="font-semibold text-[11px] text-amber-600">⭐⭐⭐⭐⭐ Avaliação enviada!</p>
                    <p className="text-[11px] text-stone-600 italic">&ldquo;Comida quentinha e entrega super rápida! Parabéns!&rdquo;</p>
                    <span className="text-[9px] text-stone-400 block text-right">
                      {timeFormatted}
                    </span>
                  </div>
                )}

                {/* Balão do Juninho (Outbound) */}
                <div className="self-end max-w-[92%] bg-[#d9fdd3] text-stone-900 rounded-lg rounded-tr-none p-3 shadow-2xs relative">
                  <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {previewTexto || (
                      <span className="text-stone-400 italic">
                        Mensagem vazia. Digite um texto ao lado.
                      </span>
                    )}
                  </p>

                  <div className="flex items-center justify-end gap-1 mt-1 text-stone-500">
                    <span className="text-[9px] text-stone-500 font-mono">
                      {timeFormatted}
                    </span>
                    <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                  </div>
                </div>
              </div>

              {/* Footer Note inside chat frame */}
              <div className="bg-[#f0f2f5] px-3 py-1.5 border-t border-stone-200 text-[10px] text-stone-500 text-center">
                Visualização simulada de como o cliente recebe no WhatsApp
              </div>
            </div>
          </div>
        </div>

        {/* Error message alert */}
        {errorMessage && (
          <div className="mx-6 mb-2 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-600" />
            <div className="flex-1">
              <span className="font-bold">Erro ao salvar no Supabase: </span>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-stone-50 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Restore Default Button */}
          <button
            type="button"
            onClick={handleRestore}
            disabled={isRestoring || isSaving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-700 hover:text-stone-900 bg-white hover:bg-stone-100 border border-stone-300 shadow-2xs transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>Restaurar Padrão</span>
          </button>

          {/* Action Buttons */}
          <div className="w-full sm:w-auto flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-800 hover:bg-stone-200/60 transition cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || isRestoring || !getActiveText().trim()}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-orange-600 hover:bg-orange-500 active:scale-95 shadow-sm shadow-orange-950/20 transition-all disabled:opacity-50 cursor-pointer"
            >
              {saveSuccess ? (
                <>
                  <Check className="w-4 h-4 text-white" />
                  <span>Salvo no Supabase!</span>
                </>
              ) : isSaving ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Salvando no Supabase...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
