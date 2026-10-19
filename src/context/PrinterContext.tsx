import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Order, Restaurante, PrinterConfig } from '../types';
import {
  DEFAULT_PRINTER_CONFIG,
  getSavedPrinterConfig,
  savePrinterConfig,
  printOrder,
  generateSampleOrder,
  playPrinterBeep,
} from '../utils/printer';
import { useRestaurant } from './RestaurantContext';

interface PrinterContextType {
  config: PrinterConfig;
  updateConfig: (newConfig: Partial<PrinterConfig>) => void;
  saveConfig: (newConfig: PrinterConfig) => void;
  print: (order: Order, overrideConfig?: PrinterConfig) => Promise<boolean>;
  printTestTicket: (overrideConfig?: PrinterConfig) => Promise<boolean>;
  isPrinting: boolean;
  autoPrintEnabled: boolean;
  toggleAutoPrint: () => void;
  playTestBeep: () => void;
}

const PrinterContext = createContext<PrinterContextType | undefined>(undefined);

export const PrinterProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { restaurante } = useRestaurant();
  const [config, setConfig] = useState<PrinterConfig>(() =>
    getSavedPrinterConfig(restaurante?.id)
  );
  const [isPrinting, setIsPrinting] = useState(false);

  // Recarrega configurações quando o restaurante mudar
  useEffect(() => {
    setConfig(getSavedPrinterConfig(restaurante?.id));
  }, [restaurante?.id]);

  // Listener para sincronização caso configurações mudem em outra parte
  useEffect(() => {
    const handleConfigChange = (e: any) => {
      if (e?.detail) {
        setConfig(e.detail);
      }
    };
    window.addEventListener('printer-config-changed', handleConfigChange);
    return () => {
      window.removeEventListener('printer-config-changed', handleConfigChange);
    };
  }, []);

  const updateConfig = useCallback(
    (partial: Partial<PrinterConfig>) => {
      setConfig((prev) => {
        const next = { ...prev, ...partial };
        savePrinterConfig(next, restaurante?.id);
        return next;
      });
    },
    [restaurante?.id]
  );

  const saveConfig = useCallback(
    (newConfig: PrinterConfig) => {
      setConfig(newConfig);
      savePrinterConfig(newConfig, restaurante?.id);
    },
    [restaurante?.id]
  );

  const toggleAutoPrint = useCallback(() => {
    setConfig((prev) => {
      const next = { ...prev, autoPrintNewOrders: !prev.autoPrintNewOrders };
      savePrinterConfig(next, restaurante?.id);
      return next;
    });
  }, [restaurante?.id]);

  const print = useCallback(
    async (order: Order, overrideConfig?: PrinterConfig): Promise<boolean> => {
      setIsPrinting(true);
      try {
        const activeConfig = overrideConfig || config;
        const success = await printOrder(order, activeConfig, restaurante);
        return success;
      } finally {
        setTimeout(() => setIsPrinting(false), 300);
      }
    },
    [config, restaurante]
  );

  const printTestTicket = useCallback(
    async (overrideConfig?: PrinterConfig): Promise<boolean> => {
      setIsPrinting(true);
      try {
        const sample = generateSampleOrder(restaurante);
        const activeConfig = overrideConfig || config;
        const success = await printOrder(sample, activeConfig, restaurante);
        return success;
      } finally {
        setTimeout(() => setIsPrinting(false), 300);
      }
    },
    [config, restaurante]
  );

  const playTestBeep = useCallback(() => {
    playPrinterBeep();
  }, []);

  return (
    <PrinterContext.Provider
      value={{
        config,
        updateConfig,
        saveConfig,
        print,
        printTestTicket,
        isPrinting,
        autoPrintEnabled: config.autoPrintNewOrders,
        toggleAutoPrint,
        playTestBeep,
      }}
    >
      {children}
    </PrinterContext.Provider>
  );
};

export const usePrinter = (): PrinterContextType => {
  const context = useContext(PrinterContext);
  if (!context) {
    throw new Error('usePrinter deve ser usado dentro de um PrinterProvider');
  }
  return context;
};
