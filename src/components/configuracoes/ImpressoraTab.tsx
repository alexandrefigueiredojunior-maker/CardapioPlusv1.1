import React, { useState, useMemo, useEffect } from 'react';
import {
  Printer,
  Check,
  CheckCircle2,
  Volume2,
  Maximize2,
  Eye,
  Type,
  Layers,
  Monitor,
  Copy,
  ShieldCheck,
  Sparkles,
  Terminal,
  Download,
  Info,
  AlertTriangle,
  RefreshCw,
  Wifi,
  WifiOff,
  Loader2,
  Plug,
} from 'lucide-react';
import { usePrinter } from '../../context/PrinterContext';
import { useRestaurant } from '../../context/RestaurantContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import {
  PaperWidthType,
  FontSizeOption,
  MarginOption,
  FontFamilyOption,
  PrinterConfig,
} from '../../types';
import {
  generateSampleOrder,
  generateFullTicketHtml,
  getPrinterCssStyles,
} from '../../utils/printer';
import {
  subscribeQzState,
  getQzState,
  connectQzPrinter,
  disconnectQzPrinter,
  findWindowsPrinters,
  QzStateSnapshot,
} from '../../utils/qzPrinter';

export const ImpressoraTab: React.FC = () => {
  const { restaurante } = useRestaurant();
  const {
    config,
    saveConfig,
    printTestTicket,
    isPrinting,
    playTestBeep,
  } = usePrinter();
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [copiedParam, setCopiedParam] = useState(false);
  const [copiedFullCommand, setCopiedFullCommand] = useState(false);

  const copyKioskParam = () => {
    navigator.clipboard.writeText('--kiosk-printing');
    setCopiedParam(true);
    setTimeout(() => setCopiedParam(false), 2500);
  };

  const copyFullCommand = () => {
    const full = `--kiosk-printing --user-data-dir="%LOCALAPPDATA%\\GestorPedidosProfile"`;
    navigator.clipboard.writeText(full);
    setCopiedFullCommand(true);
    setTimeout(() => setCopiedFullCommand(false), 2500);
  };

  const downloadSilentBat = () => {
    const appUrl = window.location.origin;
    const batContent = `@echo off
chcp 65001 > nul
title Gestor de Pedidos - Impressao Silenciosa Automatica
echo ===================================================================
echo     GESTOR DE PEDIDOS - ATIVACAO DE IMPRESSAO SILENCIOSA (WINDOWS)
echo ===================================================================
echo.
echo Criando atalho na sua Area de Trabalho configurado com Kiosk Printing...
echo.

set APP_URL=${appUrl}
set PROFILE_DIR=%LOCALAPPDATA%\\GestorPedidosProfile

:: Procura Chrome ou Edge no computador
set BROWSER_PATH=
if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set BROWSER_PATH="%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"
if "%BROWSER_PATH%"=="" if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set BROWSER_PATH="%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"
if "%BROWSER_PATH%"=="" if exist "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" set BROWSER_PATH="%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe"
if "%BROWSER_PATH%"=="" if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set BROWSER_PATH="%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if "%BROWSER_PATH%"=="" if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set BROWSER_PATH="%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"

if "%BROWSER_PATH%"=="" (
    echo [ERRO] Nao foi possivel localizar o Google Chrome ou Microsoft Edge no caminho padrao.
    echo Por favor, verifique se o Chrome ou Edge estao instalados.
    pause
    exit /b
)

:: Cria o script VBS temporario para gerar o atalho .lnk na Area de Trabalho
set SCRIPT_DIR=%TEMP%\\criar_atalho_gestor_%RANDOM%.vbs
echo Set oWS = WScript.CreateObject("WScript.Shell") > "%SCRIPT_DIR%"
echo sLinkFile = oWS.SpecialFolders("Desktop") ^& "\\Gestor de Pedidos (Silencioso).lnk" >> "%SCRIPT_DIR%"
echo Set oLink = oWS.CreateShortcut(sLinkFile) >> "%SCRIPT_DIR%"
echo oLink.TargetPath = %BROWSER_PATH% >> "%SCRIPT_DIR%"
echo oLink.Arguments = "--app=""" ^& "%APP_URL%" ^& """ --kiosk-printing --user-data-dir=""" ^& "%PROFILE_DIR%" ^& """" >> "%SCRIPT_DIR%"
echo oLink.Description = "Gestor de Pedidos com Impressao Silenciosa Automatica" >> "%SCRIPT_DIR%"
echo oLink.Save >> "%SCRIPT_DIR%"
cscript //nologo "%SCRIPT_DIR%"
del "%SCRIPT_DIR%"

echo ===================================================================
echo  [SUCESSO] Atalho criado na sua Area de Trabalho:
echo  "Gestor de Pedidos (Silencioso)"
echo.
echo  IMPORTANTE: Lembre-se de definir sua impressora termica como
echo  IMPRESSORA PADRAO no painel de dispositivos do Windows!
echo ===================================================================
echo.
echo Iniciando o Gestor de Pedidos no modo silencioso agora...
start "" %BROWSER_PATH% --app="%APP_URL%" --kiosk-printing --user-data-dir="%PROFILE_DIR%"
exit
`;

    const blob = new Blob([batContent], { type: 'application/bat' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Ativar_Impressao_Silenciosa_Windows.bat';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Local state for editing
  const [formData, setFormData] = useState<PrinterConfig>({ ...config });
  const [savedSuccess, setSavedSuccess] = useState(false);

  // MenuJunior Print (QZ Tray) State
  const [qzState, setQzState] = useState<QzStateSnapshot>(() => getQzState());
  const [isLoadingPrinters, setIsLoadingPrinters] = useState(false);
  const [qzActionError, setQzActionError] = useState<string | null>(null);
  const [selectedPrinterDraft, setSelectedPrinterDraft] = useState<string>(config.printerName || '');
  const [printerSavedFeedback, setPrinterSavedFeedback] = useState(false);

  useEffect(() => {
    setFormData({ ...config });
    setSelectedPrinterDraft(config.printerName || '');
  }, [config]);

  useEffect(() => {
    const unsubscribe = subscribeQzState((snapshot) => {
      setQzState(snapshot);
      if (snapshot.error) {
        setQzActionError(snapshot.error);
      } else if (snapshot.status === 'connected') {
        setQzActionError(null);
      }
    });

    const handlePrintErrorEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        setQzActionError(detail.message);
      }
    };
    window.addEventListener('menujunior-print-error', handlePrintErrorEvent);

    // Se já estiver conectado ao abrir a aba, carrega a lista sem reconectar
    const initial = getQzState();
    if (initial.status === 'connected' && initial.printers.length === 0) {
      findWindowsPrinters().catch(() => {});
    }

    return () => {
      unsubscribe();
      window.removeEventListener('menujunior-print-error', handlePrintErrorEvent);
    };
  }, []);

  // Computed styles based on current form selections (width, font size, margins)
  const currentStyles = useMemo(() => {
    return getPrinterCssStyles(formData);
  }, [formData]);

  const sampleOrder = useMemo(() => generateSampleOrder(restaurante), [restaurante]);

  const previewHtml = useMemo(() => {
    return generateFullTicketHtml(sampleOrder, formData, restaurante);
  }, [sampleOrder, formData, restaurante]);

  // Immediately apply and persist changes so preview and printing reflect them in real time
  const updateSetting = <K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) => {
    setFormData((prev) => {
      const updated = { ...prev, [key]: value };
      saveConfig(updated);
      return updated;
    });
  };

  const handleManualSave = () => {
    const updated = { ...formData, printerName: selectedPrinterDraft };
    setFormData(updated);
    saveConfig(updated);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleConnectMenuJuniorPrint = async () => {
    setQzActionError(null);
    setIsLoadingPrinters(true);
    try {
      await connectQzPrinter();
      const printers = await findWindowsPrinters();
      if (printers.length === 0) {
        setQzActionError('Nenhuma impressora foi encontrada no Windows pelo MenuJunior Print.');
      }
    } catch (err) {
      setQzActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao agente MenuJunior Print.'
      );
    } finally {
      setIsLoadingPrinters(false);
    }
  };

  const handleRefreshPrinters = async () => {
    setQzActionError(null);
    setIsLoadingPrinters(true);
    try {
      const printers = await findWindowsPrinters();
      if (printers.length === 0) {
        setQzActionError('Nenhuma impressora foi encontrada no Windows.');
      }
    } catch (err) {
      setQzActionError(
        err instanceof Error ? err.message : 'Erro ao buscar impressoras instaladas.'
      );
    } finally {
      setIsLoadingPrinters(false);
    }
  };

  const handleDisconnectMenuJuniorPrint = async () => {
    setQzActionError(null);
    try {
      await disconnectQzPrinter();
    } catch (err) {
      setQzActionError(
        err instanceof Error ? err.message : 'Erro ao desconectar do MenuJunior Print.'
      );
    }
  };

  const handleSaveSelectedPrinter = () => {
    updateSetting('printerName', selectedPrinterDraft);
    setPrinterSavedFeedback(true);
    setTimeout(() => setPrinterSavedFeedback(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Introduction */}
      <div className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-600 flex-shrink-0">
              <Printer className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-black text-stone-900 tracking-tight">
                  Configurações da Impressora & Comandas
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                  Térmica & Padrão
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-1 max-w-2xl">
                Configure as proporções de largura do papel (80mm / 58mm), tamanho das letras e ative a impressão automática dos pedidos assim que chegam no painel.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            <button
              type="button"
              onClick={handleManualSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 shadow-sm shadow-orange-600/30 transition-all cursor-pointer"
            >
              {savedSuccess ? (
                <>
                  <Check className="w-4 h-4 text-white" />
                  <span>Configurações Salvas!</span>
                </>
              ) : (
                <>
                  <SaveIcon />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Grid: Settings Columns & Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Configuration Form (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Card 0: Conexão com MenuJunior Print (Agente Local QZ Tray) */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <Plug className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    MenuJunior Print (Agente Local)
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Conecte ao agente local no Windows para listar e escolher a impressora dos pedidos
                  </p>
                </div>
              </div>

              {/* Indicador de conexão com o MenuJunior Print */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                {qzState.status === 'connected' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                    Conectado ao MenuJunior Print
                  </span>
                ) : qzState.status === 'connecting' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    Conectando...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
                    <WifiOff className="w-3.5 h-3.5 text-stone-500" />
                    Desconectado
                  </span>
                )}
              </div>
            </div>

            {/* Botões de conexão e busca de impressoras */}
            <div className="flex flex-wrap items-center gap-2.5">
              {qzState.status !== 'connected' ? (
                <button
                  type="button"
                  onClick={handleConnectMenuJuniorPrint}
                  disabled={qzState.status === 'connecting' || isLoadingPrinters}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 shadow-xs transition-all cursor-pointer"
                >
                  {qzState.status === 'connecting' || isLoadingPrinters ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plug className="w-4 h-4" />
                  )}
                  <span>
                    {qzState.status === 'connecting' || isLoadingPrinters
                      ? 'Conectando...'
                      : 'Conectar impressora'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRefreshPrinters}
                    disabled={isLoadingPrinters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-200 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-orange-600 ${isLoadingPrinters ? 'animate-spin' : ''}`} />
                    <span>{isLoadingPrinters ? 'Buscando impressoras...' : 'Atualizar impressoras'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectMenuJuniorPrint}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 transition-colors cursor-pointer"
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Desconectar</span>
                  </button>
                </>
              )}

              {formData.printerName && (
                <span className="text-[11px] text-stone-600 bg-stone-50 px-2.5 py-1.5 rounded-lg border border-stone-200">
                  Impressora salva: <strong className="text-stone-900">{formData.printerName}</strong>
                </span>
              )}
            </div>

            {/* Erro claro de conexão ou impressão */}
            {qzActionError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Aviso do MenuJunior Print</p>
                  <p className="text-[11px] mt-0.5 text-rose-700">{qzActionError}</p>
                </div>
              </div>
            )}

            {/* Lista e seleção da impressora encontrada no Windows */}
            <div className="space-y-2.5 pt-1">
              <label className="block text-xs font-bold text-stone-800">
                Impressora selecionada para pedidos:
              </label>

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedPrinterDraft}
                  onChange={(e) => setSelectedPrinterDraft(e.target.value)}
                  className="flex-1 px-3 py-2.5 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                >
                  <option value="">Usar impressão padrão do navegador (sem agente)</option>
                  {selectedPrinterDraft && !qzState.printers.includes(selectedPrinterDraft) && (
                    <option value={selectedPrinterDraft}>
                      {selectedPrinterDraft} (salva)
                    </option>
                  )}
                  {qzState.printers.map((printer) => (
                    <option key={printer} value={printer}>
                      {printer}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleSaveSelectedPrinter}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  {printerSavedFeedback ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Impressora salva!</span>
                    </>
                  ) : (
                    <>
                      <SaveIcon />
                      <span>Salvar impressora</span>
                    </>
                  )}
                </button>
              </div>

              {qzState.printers.length > 0 && (
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80 space-y-1.5">
                  <p className="text-[11px] font-bold text-stone-700">
                    Impressoras encontradas no Windows ({qzState.printers.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {qzState.printers.map((printer) => {
                      const isSelected = selectedPrinterDraft === printer;
                      return (
                        <button
                          key={printer}
                          type="button"
                          onClick={() => setSelectedPrinterDraft(printer)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-orange-600 text-white border-orange-600'
                              : 'bg-white text-stone-700 border-stone-200 hover:border-orange-300'
                          }`}
                        >
                          <Printer className="w-3 h-3" />
                          <span>{printer}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-stone-500 flex items-start gap-1.5 pt-0.5">
                <Info className="w-3.5 h-3.5 text-stone-400 flex-shrink-0 mt-0.5" />
                <span>
                  Quando o MenuJunior Print não estiver conectado, o sistema utiliza automaticamente a impressão pelo navegador. A assinatura digital para autorização automática será configurada na próxima etapa.
                </span>
              </p>
            </div>
          </div>

          {/* Card 1: Impressão Automática (High Priority) */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  ⚡
                </div>
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    Impressão Automática ao Chegar Pedido
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Envia automaticamente para a impressora assim que o cliente finalizar
                  </p>
                </div>
              </div>

              {/* Master Switch */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.autoPrintNewOrders}
                  onChange={(e) => updateSetting('autoPrintNewOrders', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-12 h-6 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div
              className={`p-3.5 rounded-xl border transition-colors ${
                formData.autoPrintNewOrders
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-600'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                    formData.autoPrintNewOrders ? 'text-emerald-600' : 'text-stone-400'
                  }`}
                />
                <div className="text-xs">
                  <span className="font-bold">
                    {formData.autoPrintNewOrders
                      ? 'Impressão automática ativada!'
                      : 'Impressão automática desativada'}
                  </span>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    {formData.autoPrintNewOrders
                      ? 'Ao receber novos pedidos no painel, a comanda será aberta para impressão automaticamente sem necessidade de cliques manuais.'
                      : 'Você poderá imprimir qualquer pedido manualmente clicando no botão com ícone de impressora no card ou detalhes.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Sub-options for auto-print */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <label className="flex items-center justify-between p-3 rounded-xl border border-stone-200 hover:border-stone-300 transition-colors cursor-pointer bg-stone-50/50">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-stone-500" />
                  <span className="text-xs font-medium text-stone-800">
                    Bipe sonoro ao auto-imprimir
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formData.beepOnAutoPrint}
                  onChange={(e) => updateSetting('beepOnAutoPrint', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
              </label>

              <button
                type="button"
                onClick={playTestBeep}
                className="flex items-center justify-center gap-1.5 p-3 rounded-xl border border-stone-200 hover:bg-stone-100 text-xs font-semibold text-stone-700 transition-colors cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-stone-500" />
                <span>Testar som do bipe</span>
              </button>
            </div>
          </div>

          {/* Card: Modo Impressão Silenciosa no Windows (PWA Standalone) */}
          <div className="bg-gradient-to-br from-stone-900 to-stone-950 text-white rounded-2xl border border-stone-850 p-5 sm:p-6 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-600/20 border border-orange-500/30 flex items-center justify-center text-orange-400 font-bold flex-shrink-0">
                  <Monitor className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white">
                      Impressão Silenciosa no Windows (Sem Diálogo)
                    </h3>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/20 text-orange-400 border border-orange-500/30">
                      Modo Kiosk
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    Imprime automaticamente e direto na impressora térmica sem abrir a caixa de diálogo
                  </p>
                </div>
              </div>

              {/* Status indicator */}
              <div className="flex items-center gap-1.5 self-start sm:self-auto">
                {isInstalled ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    App Standalone Instalado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-950/80 text-amber-300 border border-amber-800/80">
                    <Info className="w-3.5 h-3.5 text-amber-400" />
                    Navegador Web
                  </span>
                )}
              </div>
            </div>

            {/* Explicação Importante: Por que a janela abriu? */}
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-amber-200 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <span>Por que a janela de impressão abriu mesmo após instalar o app?</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-amber-200/90">
                Por políticas de segurança nativas do Windows e do Chrome/Edge, <strong>qualquer site ou aplicativo PWA comum é bloqueado</strong> de enviar impressões físicas sem exibir a tela de confirmação. Além disso, se o Chrome já estiver aberto no computador, o atalho comum reutiliza o Chrome sem modo silencioso.
              </p>
              <p className="text-[11.5px] leading-relaxed text-amber-200/90 font-medium">
                👉 Para eliminar 100% essa janela (exatamente como o iFood faz), utilize a solução automática de 1-clique abaixo:
              </p>
            </div>

            {/* Solução 1: Criador de Atalho Automático (.bat) */}
            <div className="bg-stone-800/60 rounded-xl p-4 border border-stone-700/80 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-orange-400" />
                    Opção 1 (Recomendada): Gerador Automático de Atalho Silencioso
                  </h4>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    Cria automaticamente o atalho com perfil isolado e flag <code className="text-orange-300 font-mono">--kiosk-printing</code> na sua Área de Trabalho.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={downloadSilentBat}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-500 hover:to-orange-400 shadow-md shadow-orange-950/50 transition-all cursor-pointer active:scale-95"
                >
                  <Download className="w-4 h-4 text-white" />
                  <span>Baixar Criador de Atalho Silencioso (.bat)</span>
                </button>
              </div>

              <div className="p-2.5 rounded-lg bg-stone-900/80 text-[11px] text-stone-300 space-y-1 border border-stone-800">
                <p><strong>Como usar o arquivo baixado:</strong></p>
                <ol className="list-decimal list-inside space-y-0.5 text-stone-400 pl-1">
                  <li>Clique no botão acima para baixar o arquivo <strong>Ativar_Impressao_Silenciosa_Windows.bat</strong>.</li>
                  <li>Dê dois cliques no arquivo baixado no seu computador.</li>
                  <li>Ele criará o ícone <strong>"Gestor de Pedidos (Silencioso)"</strong> na sua Área de Trabalho e abrirá o gestor.</li>
                  <li>Pronto! Ao chegar qualquer pedido, sairá direto na impressora sem nenhuma janela!</li>
                </ol>
              </div>
            </div>

            {/* Solução 2: Manual (Propriedades do Atalho) */}
            <div className="bg-stone-800/40 rounded-xl p-3.5 border border-stone-700/60 space-y-2.5">
              <h4 className="text-xs font-bold text-stone-300 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-stone-400" />
                Opção 2 (Manual): Ajustar o Atalho Existente
              </h4>

              <div className="space-y-1.5 text-xs text-stone-300">
                <p className="text-[11px] text-stone-400">
                  Se você já tem o atalho na Área de Trabalho e prefere editar manualmente:
                </p>
                <div className="space-y-1 text-[11.5px] text-stone-300 pl-1">
                  <div>1. Clique com o botão direito no atalho &rarr; <strong>Propriedades</strong>.</div>
                  <div>2. No campo <strong>Destino (Target)</strong>, vá até o final e adicione os parâmetros:</div>
                </div>

                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <div className="flex-1 min-w-[240px] px-2.5 py-1.5 rounded-lg bg-stone-950 text-orange-400 font-mono text-[11px] border border-stone-800 truncate select-all">
                    --kiosk-printing --user-data-dir="%LOCALAPPDATA%\GestorPedidosProfile"
                  </div>
                  <button
                    type="button"
                    onClick={copyFullCommand}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-stone-700 hover:bg-stone-600 text-stone-200 transition cursor-pointer"
                  >
                    {copiedFullCommand ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-orange-400" />
                        <span>Copiar Parâmetros</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Test action & Default Printer tip */}
            <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-stone-800/80">
              <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>
                  <strong>Atenção:</strong> Sua impressora térmica deve estar como a <strong>Impressora Padrão</strong> no painel de controle do Windows.
                </span>
              </div>

              <button
                type="button"
                onClick={() => printTestTicket(formData)}
                disabled={isPrinting}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5 text-orange-400" />
                <span>{isPrinting ? 'Enviando cupom...' : 'Testar Impressão'}</span>
              </button>
            </div>
          </div>

          {/* Card 2: Proporções de Tamanho do Papel */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <Maximize2 className="w-4 h-4 text-orange-600" />
                <h3 className="text-sm font-bold text-stone-900">
                  Proporções de Tamanho do Papel (Largura da Bobina)
                </h3>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Escolha o padrão de bobina da sua impressora térmica de cupom
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Option 1: 80mm */}
              <button
                type="button"
                onClick={() => updateSetting('paperWidth', '80mm')}
                className={`p-3.5 rounded-xl border text-left transition-all relative cursor-pointer ${
                  formData.paperWidth === '80mm'
                    ? 'border-orange-600 bg-orange-50/50 ring-2 ring-orange-500/20'
                    : 'border-stone-200 hover:border-stone-300 bg-stone-50/30'
                }`}
              >
                <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[9px] font-bold bg-orange-500 text-white">
                  Padrão
                </span>
                <p className="text-xs font-bold text-stone-900">Bobina 80mm</p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Largura padrão de restaurantes (Epson, Elgin, Bematech, etc.)
                </p>
              </button>

              {/* Option 2: 58mm */}
              <button
                type="button"
                onClick={() => updateSetting('paperWidth', '58mm')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  formData.paperWidth === '58mm'
                    ? 'border-orange-600 bg-orange-50/50 ring-2 ring-orange-500/20'
                    : 'border-stone-200 hover:border-stone-300 bg-stone-50/30'
                }`}
              >
                <p className="text-xs font-bold text-stone-900">Bobina 58mm</p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Mini bobina compacta / maquininhas POS e térmicas estreitas
                </p>
              </button>

              {/* Option 3: A4 */}
              <button
                type="button"
                onClick={() => updateSetting('paperWidth', 'a4')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  formData.paperWidth === 'a4'
                    ? 'border-orange-600 bg-orange-50/50 ring-2 ring-orange-500/20'
                    : 'border-stone-200 hover:border-stone-300 bg-stone-50/30'
                }`}
              >
                <p className="text-xs font-bold text-stone-900">Folha A4 / A5</p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Impressoras de escritório (Laser ou Jato de Tinta comum)
                </p>
              </button>
            </div>

            {/* Margens de Impressão */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-stone-800">
                  Margem do Papel:
                </label>
                <span className="text-[11px] font-mono text-stone-500">
                  Configurado: <strong className="text-stone-900">{formData.marginSize.toUpperCase()}</strong> ({currentStyles.wrapperPadding})
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'none', label: 'Sem margem', spec: '0mm • Borda total' },
                    { id: 'narrow', label: 'Estreita', spec: '2mm • Econômica' },
                    { id: 'normal', label: 'Normal', spec: '4mm • Padrão' },
                    { id: 'wide', label: 'Larga', spec: '7mm • Ampla' },
                  ] as { id: MarginOption; label: string; spec: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateSetting('marginSize', m.id)}
                    className={`py-2.5 px-2 text-center rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      formData.marginSize === m.id
                        ? 'bg-stone-900 text-white border-stone-900 shadow-xs ring-2 ring-stone-900/20'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <p className="font-bold">{m.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        formData.marginSize === m.id ? 'text-stone-300' : 'text-stone-400'
                      }`}
                    >
                      {m.spec}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Card 3: Tamanho das Letras & Tipografia */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4 text-orange-600" />
                <h3 className="text-sm font-bold text-stone-900">
                  Tamanho das Letras & Tipografia
                </h3>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Ajuste o tamanho da fonte para máxima legibilidade na cozinha ou balcão
              </p>
            </div>

            {/* Font Size Pills */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-stone-800">
                  Tamanho da Fonte:
                </label>
                <span className="text-[11px] font-mono text-stone-500">
                  Corpo: <strong className="text-stone-900">{currentStyles.bodyFontSize}</strong> • Título: <strong className="text-stone-900">{currentStyles.titleFontSize}</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { id: 'small', label: 'Pequena', desc: 'Compacto • Economiza' },
                    { id: 'medium', label: 'Média', desc: 'Padrão Balanceado' },
                    { id: 'large', label: 'Grande', desc: 'Fácil Leitura Cozinha' },
                    { id: 'extralarge', label: 'Muito Grande', desc: 'Máximo Destaque' },
                  ] as { id: FontSizeOption; label: string; desc: string }[]
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => updateSetting('fontSize', s.id)}
                    className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                      formData.fontSize === s.id
                        ? 'bg-orange-600 text-white border-orange-600 shadow-xs shadow-orange-600/30 ring-2 ring-orange-500/20'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <p className="text-xs font-bold">{s.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        formData.fontSize === s.id ? 'text-orange-100' : 'text-stone-400'
                      }`}
                    >
                      {s.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Font Family Choice */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => updateSetting('fontFamily', 'monospace')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  formData.fontFamily === 'monospace'
                    ? 'border-orange-600 bg-orange-50/40 ring-1 ring-orange-500/30'
                    : 'border-stone-200 bg-stone-50/50'
                }`}
              >
                <p className="text-xs font-bold font-mono text-stone-900">
                  Fonte Cupom PDV (Monospace)
                </p>
                <p className="text-[11px] text-stone-500 font-mono mt-0.5">
                  Estilo clássico de impressora térmica
                </p>
              </button>

              <button
                type="button"
                onClick={() => updateSetting('fontFamily', 'sans-serif')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  formData.fontFamily === 'sans-serif'
                    ? 'border-orange-600 bg-orange-50/40 ring-1 ring-orange-500/30'
                    : 'border-stone-200 bg-stone-50/50'
                }`}
              >
                <p className="text-xs font-bold text-stone-900 font-sans">
                  Fonte Moderna (Sans-serif)
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Visual limpo e tipografia contemporânea
                </p>
              </button>
            </div>
          </div>

          {/* Card 4: Vias e Conteúdo do Cupom */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-orange-600" />
                <h3 className="text-sm font-bold text-stone-900">
                  Vias de Impressão & Conteúdo do Cupom
                </h3>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Escolha o número de vias e quais dados devem aparecer na comanda
              </p>
            </div>

            {/* Copies */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-stone-800">Número de Vias:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateSetting('copies', 1)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    formData.copies === 1
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  1 Via (Padrão)
                </button>
                <button
                  type="button"
                  onClick={() => updateSetting('copies', 2)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    formData.copies === 2
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  2 Vias (Cozinha + Entrega)
                </button>
              </div>
            </div>

            {/* Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.showRestaurantHeader}
                  onChange={(e) => updateSetting('showRestaurantHeader', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Exibir cabeçalho com dados da loja</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.showCustomerPhone}
                  onChange={(e) => updateSetting('showCustomerPhone', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Exibir telefone do cliente</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.showDeliveryAddress}
                  onChange={(e) => updateSetting('showDeliveryAddress', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Exibir endereço completo no Delivery</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.showItemNotes}
                  onChange={(e) => updateSetting('showItemNotes', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Exibir observações e complementos</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.showPaymentDetails}
                  onChange={(e) => updateSetting('showPaymentDetails', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Exibir forma de pagamento</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.cutPaperFeed}
                  onChange={(e) => updateSetting('cutPaperFeed', e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span>Avançar linhas para corte/picote</span>
              </label>
            </div>

            {/* Custom Footer Input */}
            <div className="pt-2">
              <label className="block text-xs font-bold text-stone-800 mb-1">
                Mensagem de Rodapé:
              </label>
              <input
                type="text"
                value={formData.customFooterText}
                onChange={(e) => updateSetting('customFooterText', e.target.value)}
                placeholder="Ex: Agradecemos a sua preferência! Volte sempre."
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>
        </div>

        {/* Right: Live Preview Panel (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-stone-900 text-white rounded-2xl p-4 sm:p-5 shadow-md flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-orange-400" />
              <h3 className="text-sm font-bold tracking-tight">
                Pré-visualização
              </h3>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-stone-800 text-stone-300 border border-stone-700">
                {formData.paperWidth}
              </span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-orange-950 text-orange-300 border border-orange-800/80">
                Margem: {formData.marginSize}
              </span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-stone-800 text-stone-300 border border-stone-700">
                Fonte: {formData.fontSize}
              </span>
            </div>
          </div>

          {/* Paper Mockup Container with Live iFrame */}
          <div className="bg-stone-200/90 p-3 sm:p-4 rounded-2xl border border-stone-300 flex flex-col items-center overflow-x-auto min-h-[540px]">
            {/* Receipt Simulation Roll Header */}
            <div
              className="bg-white rounded-t-xl shadow-xl border border-stone-300/80 flex flex-col overflow-hidden transition-all duration-200"
              style={{
                width: `${currentStyles.previewWidthPx}px`,
                maxWidth: '100%',
              }}
            >
              {/* Paper meta bar */}
              <div className="bg-stone-100 px-3 py-1.5 border-b border-dashed border-stone-300 flex items-center justify-between text-[10px] text-stone-600 font-mono">
                <span className="font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                  BOBINA {formData.paperWidth.toUpperCase()}
                </span>
                <span>PADRÃO TÉRMICO</span>
              </div>

              {/* Real iframe rendering the exact ticket HTML + CSS */}
              <iframe
                key={`${formData.paperWidth}-${formData.fontSize}-${formData.marginSize}-${formData.fontFamily}-${formData.copies}-${formData.showRestaurantHeader}-${formData.showCustomerPhone}-${formData.showDeliveryAddress}-${formData.showItemNotes}-${formData.showOrderNotes}-${formData.showPaymentDetails}-${formData.cutPaperFeed}`}
                srcDoc={previewHtml}
                title="Pré-visualização da Comanda"
                className="w-full border-0 bg-white"
                style={{
                  height: '620px',
                }}
              />

              {/* Tear off zig-zag effect simulation */}
              <div className="h-5 bg-stone-100 border-t border-dashed border-stone-300 flex items-center justify-center text-[9px] text-stone-400 font-mono select-none">
                ┈┈┈┈┈┈┈┈┈┈ CORTE DA GUILHOTINA ┈┈┈┈┈┈┈┈┈┈
              </div>
            </div>
          </div>

          {/* Quick Action Button at Bottom of Preview */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => printTestTicket(formData)}
              disabled={isPrinting}
              className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-stone-900 hover:bg-stone-800 text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Printer className="w-4 h-4 text-orange-400" />
              <span>{isPrinting ? 'Enviando para impressora...' : 'Imprimir Cupom de Teste'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const SaveIcon = () => (
  <svg
    className="w-4 h-4"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"
    />
  </svg>
);
