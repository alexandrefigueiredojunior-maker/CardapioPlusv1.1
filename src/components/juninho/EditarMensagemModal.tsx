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
} from 'lucide-react';
import { ConfiguracaoIntencao } from '../../types';
import { VARIAVEIS_DISPONIVEIS, renderPreviewMensagem } from '../../services/juninho';

interface EditarMensagemModalProps {
  intencao: ConfiguracaoIntencao | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (intencao: ConfiguracaoIntencao, novaMensagem: string) => Promise<ConfiguracaoIntencao>;
  onRestoreDefault: (intencao: ConfiguracaoIntencao) => Promise<ConfiguracaoIntencao>;
  restaurantName?: string;
}

export const EditarMensagemModal: React.FC<EditarMensagemModalProps> = ({
  intencao,
  isOpen,
  onClose,
  onSave,
  onRestoreDefault,
  restaurantName = 'Life Food',
}) => {
  const [mensagem, setMensagem] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sincroniza estado inicial sempre que o modal abre ou a intenção muda
  useEffect(() => {
    if (intencao && isOpen) {
      setMensagem(intencao.mensagem_personalizada ?? intencao.mensagem_padrao);
      setSaveSuccess(false);
      setErrorMessage(null);
    }
  }, [intencao, isOpen]);

  if (!isOpen || !intencao) return null;

  // Insere uma variável na posição atual do cursor no textarea
  const handleInsertVariable = (tag: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setMensagem((prev) => prev + tag);
      return;
    }

    const startPos = textarea.selectionStart ?? mensagem.length;
    const endPos = textarea.selectionEnd ?? mensagem.length;
    const textBefore = mensagem.substring(0, startPos);
    const textAfter = mensagem.substring(endPos);

    const updated = `${textBefore}${tag}${textAfter}`;
    setMensagem(updated);

    // Reposiciona o cursor após a variável inserida e refoca
    setTimeout(() => {
      textarea.focus();
      const newCursorPos = startPos + tag.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 10);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      // Executa o UPDATE real no Supabase com os dados reais da intenção selecionada
      const updatedRecord = await onSave(intencao, mensagem);

      if (!updatedRecord) {
        throw new Error('O banco de dados não retornou a confirmação do registro.');
      }

      // Atualiza o estado interno da mensagem e confirma sucesso
      setMensagem(updatedRecord.mensagem_personalizada ?? updatedRecord.mensagem_padrao);
      setSaveSuccess(true);

      // Fecha o modal somente após confirmação do salvamento
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      console.error('[EditarMensagemModal] Erro ao salvar:', err);
      // Mantém o modal aberto e informa o motivo
      setErrorMessage(err?.message || 'Erro ao persistir mensagem no Supabase. Verifique sua conexão e tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestore = async () => {
    setIsRestoring(true);
    setErrorMessage(null);
    try {
      // Executa o UPDATE real no Supabase com os dados reais da intenção selecionada
      const updatedRecord = await onRestoreDefault(intencao);

      if (!updatedRecord) {
        throw new Error('O banco de dados não retornou a confirmação da restauração.');
      }

      // Restaura o campo de texto para a mensagem padrão
      setMensagem(updatedRecord.mensagem_padrao);
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err: any) {
      console.error('[EditarMensagemModal] Erro ao restaurar:', err);
      // Mantém o modal aberto e informa o motivo
      setErrorMessage(err?.message || 'Erro ao restaurar mensagem padrão no Supabase.');
    } finally {
      setIsRestoring(false);
    }
  };

  const previewTexto = renderPreviewMensagem(mensagem, {
    '{restaurante}': restaurantName,
  });

  const isCustomized =
    mensagem.trim() !== intencao.mensagem_padrao.trim();

  // Formatação da hora atual para o balão do WhatsApp
  const now = new Date();
  const timeFormatted = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-stone-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-stone-200 bg-stone-50/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-stone-900 leading-tight">
                  Personalizar Mensagem: {intencao.nome}
                </h3>
                <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                  {intencao.categoria}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 line-clamp-1">
                {intencao.descricao}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 flex items-center justify-center transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Split in 2 columns on medium+ screens */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Textarea & Variables (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Automatic Action Alert if present */}
            {intencao.acao_automatica && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-900 text-xs flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-bold">Ação Automática Integrada: </span>
                  <span>{intencao.acao_automatica}</span>
                </div>
              </div>
            )}

            {/* Mensagem Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-stone-500" />
                  Mensagem do Juninho
                </label>
                {isCustomized ? (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                    Mensagem Editada
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                    Mensagem Padrão
                  </span>
                )}
              </div>

              <textarea
                ref={textareaRef}
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                rows={5}
                placeholder="Digite a resposta do Juninho..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-sm text-stone-900 bg-white placeholder-stone-400 font-normal leading-relaxed transition-all resize-y min-h-[120px]"
              />
              <p className="text-[11px] text-stone-500 mt-1 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                Dica: Você pode inserir quebras de linha e emojis à vontade.
              </p>
            </div>

            {/* Variáveis Clicáveis */}
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                  Variáveis Dinâmicas
                </span>
                <span className="text-[10px] text-stone-500 font-medium">
                  Clique para inserir no cursor
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {VARIAVEIS_DISPONIVEIS.map((v) => (
                  <button
                    key={v.tag}
                    type="button"
                    onClick={() => handleInsertVariable(v.tag)}
                    title={`${v.descricao} (ex: ${v.exemplo})`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold bg-white hover:bg-orange-50 text-orange-700 hover:text-orange-800 border border-stone-200 hover:border-orange-300 shadow-2xs transition-all active:scale-95 cursor-pointer"
                  >
                    <span>{v.tag}</span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-stone-500 mt-2.5 leading-relaxed">
                As variáveis são salvas intactas no banco e substituídas pelo Juninho no momento do envio pelo WhatsApp.
              </p>
            </div>

            {/* Exemplos de gatilhos do cliente */}
            {intencao.exemplos && intencao.exemplos.length > 0 && (
              <div className="pt-2">
                <span className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block mb-1.5">
                  Exemplos de mensagens que acionam esta resposta:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {intencao.exemplos.map((ex, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-0.5 rounded-md bg-stone-100 text-stone-700 text-xs border border-stone-200/60"
                    >
                      &ldquo;{ex}&rdquo;
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: WhatsApp Live Preview (5 cols) */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="text-xs font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span>Prévia no WhatsApp</span>
              <span className="text-[10px] font-normal text-stone-400 capitalize">
                (Visualização simulada)
              </span>
            </div>

            {/* WhatsApp Chat Device Frame */}
            <div className="flex-1 flex flex-col rounded-2xl overflow-hidden border border-emerald-950/20 shadow-md bg-[#efeae2] relative min-h-[320px]">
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
                    Assistente Virtual • online
                  </p>
                </div>
              </div>

              {/* Chat Canvas with Wallpaper Dots */}
              <div className="flex-1 p-3 flex flex-col justify-end space-y-2.5 bg-[#e5ddd5]/60 bg-[radial-gradient(#00000008_1px,transparent_1px)] [background-size:16px_16px]">
                {/* Simulated Customer Question (Inbound) */}
                {intencao.exemplos && intencao.exemplos[0] && (
                  <div className="self-start max-w-[85%] bg-white rounded-lg rounded-tl-none p-2.5 shadow-2xs text-xs text-stone-800 relative">
                    <p className="leading-snug">{intencao.exemplos[0]}</p>
                    <span className="text-[9px] text-stone-400 block text-right mt-1">
                      {timeFormatted}
                    </span>
                  </div>
                )}

                {/* Simulated Juninho Response Bubble (Outbound) */}
                <div className="self-end max-w-[90%] bg-[#d9fdd3] text-stone-900 rounded-lg rounded-tr-none p-3 shadow-2xs relative">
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
                Visualização fiel de como seu cliente receberá no WhatsApp
              </div>
            </div>
          </div>
        </div>

        {/* Error message alert */}
        {errorMessage && (
          <div className="mx-6 mb-2 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2.5 animate-shake">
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
            <span>Restaurar Mensagem Padrão</span>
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
              disabled={isSaving || isRestoring || !mensagem.trim()}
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
                  <Check className="w-3.5 h-3.5" />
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
