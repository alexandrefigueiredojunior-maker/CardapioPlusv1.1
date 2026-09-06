import React, { useState } from 'react';
import {
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  X,
  Utensils,
  FileCode,
  Link2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { importIfoodMenu, importIfoodJson, ImportIfoodResult } from '../../lib/ifoodImport';

interface IfoodImportBarProps {
  restauranteId: string;
  onImportSuccess: () => void;
}

type ImportMode = 'json' | 'url';

export const IfoodImportBar: React.FC<IfoodImportBarProps> = ({
  restauranteId,
  onImportSuccess,
}) => {
  const [importMode, setImportMode] = useState<ImportMode>('json');
  const [jsonText, setJsonText] = useState('');
  const [ifoodUrl, setIfoodUrl] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string;
  } | null>(null);

  // Validação rápida em tempo real do JSON colado
  const jsonAnalysis = React.useMemo(() => {
    const trimmed = jsonText.trim();
    if (!trimmed) return null;

    try {
      const parsed = JSON.parse(trimmed);
      let catCount = 0;
      let prodCount = 0;

      const rawCats =
        parsed?.data?.menu ||
        parsed?.data?.categories ||
        parsed?.data?.catalog ||
        parsed?.categories ||
        parsed?.menu ||
        (Array.isArray(parsed) ? parsed : null);

      if (Array.isArray(rawCats)) {
        catCount = rawCats.length;
        for (const c of rawCats) {
          const items = c.itens || c.items || c.products || c.categoryItems || [];
          if (Array.isArray(items)) {
            prodCount += items.length;
          }
        }
      }

      return {
        isValidJson: true,
        hasStructure: catCount > 0,
        catCount,
        prodCount,
      };
    } catch {
      return {
        isValidJson: false,
        hasStructure: false,
        catCount: 0,
        prodCount: 0,
      };
    }
  }, [jsonText]);

  const handleImportJson = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const trimmed = jsonText.trim();
    if (!trimmed) {
      setFeedback({
        type: 'error',
        message: 'Por favor, cole o JSON do cardápio copiado da aba Network.',
      });
      return;
    }

    // 1. Validação com JSON.parse no clique
    let parsed: any;
    try {
      parsed = JSON.parse(trimmed);
    } catch (parseErr: any) {
      setFeedback({
        type: 'error',
        message: `JSON inválido: ${parseErr.message}. Verifique se você copiou o conteúdo completo.`,
      });
      return;
    }

    // 2. Verificar se contém data.menu ou array de categorias
    const hasStructure =
      Array.isArray(parsed) ||
      Array.isArray(parsed?.data?.menu) ||
      Array.isArray(parsed?.data?.categories) ||
      Array.isArray(parsed?.data?.catalog) ||
      Array.isArray(parsed?.categories) ||
      Array.isArray(parsed?.menu) ||
      Array.isArray(parsed?.itens) ||
      Array.isArray(parsed?.items) ||
      Array.isArray(parsed?.props?.pageProps?.menu) ||
      Array.isArray(parsed?.props?.pageProps?.catalog);

    if (!hasStructure) {
      setFeedback({
        type: 'error',
        message:
          'O JSON colado não contém a estrutura esperada do iFood (data.menu ou lista de categorias). Certifique-se de copiar a resposta da requisição de catálogo/menu.',
      });
      return;
    }

    setIsImporting(true);
    setFeedback(null);

    try {
      const result: ImportIfoodResult = await importIfoodJson(restauranteId, parsed);

      const stats = result.data;
      const detailsMsg = stats
        ? `${stats.categoriesCount} categorias e ${stats.productsCount} produtos importados com fotos e adicionais.`
        : undefined;

      setFeedback({
        type: 'success',
        message: result.message || 'Cardápio importado com sucesso!',
        details: detailsMsg,
      });

      setJsonText('');
      // Atualiza a listagem na tela
      onImportSuccess();
    } catch (err: any) {
      console.error('Erro na importação do JSON iFood:', err);
      setFeedback({
        type: 'error',
        message: err.message || 'Não foi possível importar os itens do JSON informado.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportUrl = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const trimmedUrl = ifoodUrl.trim();
    if (!trimmedUrl) {
      setFeedback({
        type: 'error',
        message: 'Por favor, informe o link do restaurante no iFood ou o UUID (merchantId).',
      });
      return;
    }

    setIsImporting(true);
    setFeedback(null);

    try {
      const result: ImportIfoodResult = await importIfoodMenu(restauranteId, trimmedUrl);

      const stats = result.data;
      const detailsMsg = stats
        ? `${stats.categoriesCount} categorias e ${stats.productsCount} produtos importados com sucesso.`
        : undefined;

      setFeedback({
        type: 'success',
        message: result.message || 'Cardápio importado com sucesso!',
        details: detailsMsg,
      });

      setIfoodUrl('');
      // Recarrega a listagem
      onImportSuccess();
    } catch (err: any) {
      console.error('Erro na importação por URL:', err);
      setFeedback({
        type: 'error',
        message: err.message || 'Não foi possível importar o cardápio. Experimente usar a aba "Importar JSON direto".',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="mb-6 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-xs">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-stone-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center font-black shadow-xs shadow-red-600/30 flex-shrink-0">
            <span className="text-xs tracking-tighter">iF</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-stone-900">Importação de Cardápio do iFood</h4>
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                <Sparkles className="w-3 h-3" />
                Anti-Bloqueio
              </span>
            </div>
            <p className="text-xs text-stone-500">
              Importe categorias, itens, descrições, preços, fotos e complementos diretamente para o seu sistema
            </p>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="flex items-center bg-stone-100 p-1 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setImportMode('json');
              setFeedback(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              importMode === 'json'
                ? 'bg-white text-red-700 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>Importar JSON do iFood</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImportMode('url');
              setFeedback(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              importMode === 'url'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Por Link / URL</span>
          </button>
        </div>
      </div>

      {/* JSON Direct Import Tab */}
      {importMode === 'json' && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <label htmlFor="ifood-json-textarea" className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
              <span>Cole o JSON do Catálogo (Network &gt; data.menu)</span>
              {jsonAnalysis && jsonAnalysis.isValidJson && jsonAnalysis.hasStructure && (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                  ✓ Detectado: {jsonAnalysis.catCount} categorias, ~{jsonAnalysis.prodCount} produtos
                </span>
              )}
              {jsonAnalysis && !jsonAnalysis.isValidJson && (
                <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                  Digitando JSON...
                </span>
              )}
            </label>

            <button
              type="button"
              onClick={() => setShowInstructions(!showInstructions)}
              className="text-xs font-semibold text-red-600 hover:text-red-700 inline-flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Como pegar o JSON no iFood?</span>
              {showInstructions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Instructions dropdown */}
          {showInstructions && (
            <div className="mb-3 p-3.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-700 space-y-1.5">
              <p className="font-bold text-stone-900">Passo a passo rápido (garante 100% de sucesso sem bloqueio de CAPTCHA):</p>
              <ol className="list-decimal list-inside space-y-1 text-stone-600">
                <li>Abra a página do restaurante no <strong>iFood</strong> pelo seu navegador (Chrome/Edge/Firefox).</li>
                <li>Pressione <kbd className="px-1.5 py-0.5 bg-white border border-stone-300 rounded font-mono text-[11px]">F12</kbd> (ou clique com botão direito &gt; <em>Inspecionar</em>) e vá na aba <strong>Rede / Network</strong>.</li>
                <li>No campo de busca/filtro da aba Network, digite <code className="px-1.5 py-0.5 bg-white border border-stone-300 rounded text-red-700 font-mono">catalog</code> ou <code className="px-1.5 py-0.5 bg-white border border-stone-300 rounded text-red-700 font-mono">menu</code>.</li>
                <li>Recarregue a página da loja ou clique em uma categoria para a requisição aparecer na lista.</li>
                <li>Clique com o botão direito na requisição encontrada &gt; <strong>Copiar</strong> &gt; <strong>Copiar resposta</strong> (<em>Copy response</em>) e cole no campo abaixo.</li>
              </ol>
            </div>
          )}

          <form onSubmit={handleImportJson} className="space-y-3">
            <textarea
              id="ifood-json-textarea"
              rows={5}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              disabled={isImporting}
              placeholder={`Exemplo do JSON da API do iFood:
{
  "code": "00",
  "data": {
    "menu": [
      {
        "name": "Burgers Artesanais",
        "itens": [
          {
            "description": "X-Burguer Especial",
            "details": "Pão brioche, blend 180g, queijo cheddar e molho da casa",
            "unitPrice": 34.9,
            "unitMinPrice": 34.9,
            "logoUrl": "2d317c8e-89ee-4784-9ea7-bb95f4ff83b2/202607271506_NX2B_i.jpg"
          }
        ]
      }
    ]
  }
}`}
              className="w-full p-3 font-mono text-xs rounded-xl border border-stone-300 bg-stone-50/50 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 focus:bg-white transition-all disabled:opacity-60 resize-y"
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-[11px] text-stone-400">
                {jsonText.length > 0 ? `${jsonText.length} caracteres colados` : 'Aceita data.menu, array de categorias ou JSON completo do endpoint'}
              </span>

              <button
                type="submit"
                disabled={isImporting || !jsonText.trim()}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-50 disabled:hover:bg-red-600 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-xs shadow-red-600/30 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap self-end"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Importando Itens...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-white" />
                    <span>Importar Itens</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* URL Import Tab */}
      {importMode === 'url' && (
        <div>
          <p className="text-xs text-stone-600 mb-2 font-medium">
            Informe o link da loja ou o UUID do restaurante no iFood:
          </p>
          <form onSubmit={handleImportUrl} className="flex flex-col sm:flex-row items-stretch gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                <Utensils className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={ifoodUrl}
                onChange={(e) => setIfoodUrl(e.target.value)}
                disabled={isImporting}
                placeholder="Ex: https://www.ifood.com.br/delivery/... ou merchantId (UUID)"
                className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-stone-300 bg-white text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all disabled:opacity-60 disabled:bg-stone-50"
              />
            </div>

            <button
              type="submit"
              disabled={isImporting || !ifoodUrl.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-60 disabled:hover:bg-red-600 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-xs shadow-red-600/30 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap min-w-[170px]"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Importando...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-white" />
                  <span>Copiar Cardápio</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* Feedback Toast / Alert */}
      {feedback && (
        <div
          className={`mt-4 p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs transition-all ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold">{feedback.message}</p>
              {feedback.details && (
                <p className="mt-0.5 text-[11px] opacity-90">{feedback.details}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 text-stone-400 hover:text-stone-700 rounded-md transition-colors"
            title="Fechar"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

