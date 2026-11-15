import { Order, Restaurante, PrinterConfig, PaperWidthType, FontSizeOption, MarginOption, FontFamilyOption } from '../types';
import { isQzConnected, ensureQzConnection, printHtmlWithQz } from './qzPrinter';

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  autoPrintNewOrders: false,
  paperWidth: '80mm',
  fontSize: 'medium',
  fontFamily: 'monospace',
  marginSize: 'narrow',
  copies: 1,
  showRestaurantHeader: true,
  showCustomerPhone: true,
  showDeliveryAddress: true,
  showItemNotes: true,
  showOrderNotes: true,
  showPaymentDetails: true,
  showPixQrCode: false,
  customFooterText: 'Agradecemos a sua preferência! Volte sempre.',
  beepOnAutoPrint: true,
  cutPaperFeed: true,
  printerName: '',
};

const STORAGE_KEY_PREFIX = 'cardapio_printer_config_';

/**
 * Carrega as configurações de impressora salvas localmente
 */
export function getSavedPrinterConfig(restauranteId?: string): PrinterConfig {
  try {
    const key = restauranteId ? `${STORAGE_KEY_PREFIX}${restauranteId}` : `${STORAGE_KEY_PREFIX}default`;
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_PRINTER_CONFIG, ...parsed };
    }
  } catch (err) {
    console.warn('Erro ao carregar configurações de impressora:', err);
  }
  return DEFAULT_PRINTER_CONFIG;
}

/**
 * Salva as configurações de impressora no localStorage
 */
export function savePrinterConfig(config: PrinterConfig, restauranteId?: string): void {
  try {
    const key = restauranteId ? `${STORAGE_KEY_PREFIX}${restauranteId}` : `${STORAGE_KEY_PREFIX}default`;
    localStorage.setItem(key, JSON.stringify(config));
    // Dispara evento customizado para sincronizar componentes na mesma aba
    window.dispatchEvent(new CustomEvent('printer-config-changed', { detail: config }));
  } catch (err) {
    console.error('Erro ao salvar configurações de impressora:', err);
  }
}

/**
 * Emite um bipe sonoro via Web Audio API para alertar sobre impressão automática
 */
export function playPrinterBeep(): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(960, ctx.currentTime);
    osc.frequency.setValueAtTime(1240, ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Falha silenciosa caso o navegador não autorize áudio sem interação prévia
  }
}

/**
 * Gera um pedido de teste completo para calibrar e visualizar a impressão
 */
export function generateSampleOrder(restaurant?: Restaurante | null): Order {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  return {
    id: 'sample-test-order-999',
    empresaId: restaurant?.empresa_id || 'sample-empresa',
    restauranteId: restaurant?.id || 'sample-restaurante',
    orderNumber: '#1099',
    customerName: 'Alexandre Figueiredo',
    customerPhone: '(11) 98765-4321',
    deliveryType: 'delivery',
    deliveryAddress: 'Av. Paulista, 1000 - Apto 42, Bela Vista, São Paulo - SP (Ref: Próximo ao metrô Trianon)',
    items: [
      {
        id: 'item-1',
        name: 'Hambúrguer Artesanal Duplo Bacon',
        price: 36.9,
        quantity: 2,
        notes: 'Ponto da carne: Ao ponto. Sem cebola.',
        complements: [
          { name: 'Queijo Cheddar Extra', price: 4.5 },
          { name: 'Molho Especial da Casa', price: 3.0 },
        ],
      },
      {
        id: 'item-2',
        name: 'Batata Rústica com Alecrim (G)',
        price: 18.0,
        quantity: 1,
        notes: 'Bem crocante, por favor',
      },
      {
        id: 'item-3',
        name: 'Refrigerante Lata 350ml (Coca-Cola Zero)',
        price: 7.5,
        quantity: 2,
      },
    ],
    subtotal: 110.8,
    deliveryFee: 6.0,
    discount: 5.0,
    totalValue: 111.8,
    paymentMethod: 'pix',
    paymentStatus: 'pago',
    createdAt: timeStr,
    createdTimestamp: now.getTime(),
    status: 'pendente',
    generalNotes: 'Campainha não toca, por favor chamar no portão ou avisar pelo WhatsApp.',
  };
}

/**
 * Retorna as regras de CSS com base na largura, fonte e margem configuradas
 */
export interface PrinterCssStyles {
  containerWidth: string;
  previewWidthPx: number;
  bodyFontSize: string;
  itemNameFontSize: string;
  titleFontSize: string;
  orderNumberFontSize: string;
  fontFamily: string;
  pageMargin: string;
  wrapperPadding: string;
  lineHeight: string;
}

/**
 * Retorna as regras de CSS com base na largura, fonte e margem configuradas
 */
export function getPrinterCssStyles(config: PrinterConfig): PrinterCssStyles {
  // Proporções de largura da bobina
  let containerWidth = '72mm'; // Padrão 80mm
  let previewWidthPx = 350;

  if (config.paperWidth === '58mm') {
    containerWidth = '48mm';
    previewWidthPx = 270;
  } else if (config.paperWidth === 'a4') {
    containerWidth = '100%';
    previewWidthPx = 520;
  }

  // Margem física e padding efetivo no cupom
  let pageMargin = '2mm';
  let wrapperPadding = '3mm 2.5mm';

  switch (config.marginSize) {
    case 'none':
      pageMargin = '0mm';
      wrapperPadding = '1mm 0.5mm';
      break;
    case 'narrow':
      pageMargin = '2mm';
      wrapperPadding = '3mm 2.5mm';
      break;
    case 'normal':
      pageMargin = '4mm';
      wrapperPadding = '5mm 5mm';
      break;
    case 'wide':
      pageMargin = '7mm';
      wrapperPadding = '8mm 8.5mm';
      break;
  }

  // Tamanho das letras bem nítido e calibrado
  let bodyFontSize = '13px';
  let itemNameFontSize = '14px';
  let titleFontSize = '16.5px';
  let orderNumberFontSize = '22px';
  let lineHeight = '1.35';

  if (config.paperWidth === '58mm') {
    switch (config.fontSize) {
      case 'small':
        bodyFontSize = '9.5px';
        itemNameFontSize = '10.5px';
        titleFontSize = '12.5px';
        orderNumberFontSize = '16px';
        lineHeight = '1.2';
        break;
      case 'medium':
        bodyFontSize = '11.5px';
        itemNameFontSize = '12.5px';
        titleFontSize = '14.5px';
        orderNumberFontSize = '19px';
        lineHeight = '1.3';
        break;
      case 'large':
        bodyFontSize = '13.5px';
        itemNameFontSize = '15px';
        titleFontSize = '17px';
        orderNumberFontSize = '22px';
        lineHeight = '1.35';
        break;
      case 'extralarge':
        bodyFontSize = '16px';
        itemNameFontSize = '17.5px';
        titleFontSize = '20px';
        orderNumberFontSize = '26px';
        lineHeight = '1.4';
        break;
    }
  } else if (config.paperWidth === 'a4') {
    switch (config.fontSize) {
      case 'small':
        bodyFontSize = '12px';
        itemNameFontSize = '13px';
        titleFontSize = '15px';
        orderNumberFontSize = '20px';
        lineHeight = '1.3';
        break;
      case 'medium':
        bodyFontSize = '14px';
        itemNameFontSize = '15.5px';
        titleFontSize = '18px';
        orderNumberFontSize = '24px';
        lineHeight = '1.35';
        break;
      case 'large':
        bodyFontSize = '17px';
        itemNameFontSize = '19px';
        titleFontSize = '22px';
        orderNumberFontSize = '29px';
        lineHeight = '1.4';
        break;
      case 'extralarge':
        bodyFontSize = '21px';
        itemNameFontSize = '23px';
        titleFontSize = '27px';
        orderNumberFontSize = '35px';
        lineHeight = '1.45';
        break;
    }
  } else {
    // 80mm padrão
    switch (config.fontSize) {
      case 'small':
        bodyFontSize = '11px';
        itemNameFontSize = '12px';
        titleFontSize = '14px';
        orderNumberFontSize = '18px';
        lineHeight = '1.25';
        break;
      case 'medium':
        bodyFontSize = '13px';
        itemNameFontSize = '14.5px';
        titleFontSize = '17px';
        orderNumberFontSize = '22px';
        lineHeight = '1.35';
        break;
      case 'large':
        bodyFontSize = '16px';
        itemNameFontSize = '17.5px';
        titleFontSize = '20px';
        orderNumberFontSize = '27px';
        lineHeight = '1.4';
        break;
      case 'extralarge':
        bodyFontSize = '19px';
        itemNameFontSize = '20.5px';
        titleFontSize = '24px';
        orderNumberFontSize = '32px';
        lineHeight = '1.45';
        break;
    }
  }

  // Tipografia
  const fontFamily =
    config.fontFamily === 'monospace'
      ? "'Courier New', Courier, 'Lucida Console', Monaco, monospace"
      : "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";

  return {
    containerWidth,
    previewWidthPx,
    bodyFontSize,
    itemNameFontSize,
    titleFontSize,
    orderNumberFontSize,
    fontFamily,
    pageMargin,
    wrapperPadding,
    lineHeight,
  };
}

/**
 * Constrói o HTML de uma via do pedido
 */
function buildTicketHtml(
  order: Order,
  config: PrinterConfig,
  restaurant?: Restaurante | null,
  viaLabel?: string
): string {
  const deliveryLabel =
    order.deliveryType === 'delivery'
      ? 'ENTREGA (DELIVERY)'
      : order.deliveryType === 'retirada'
      ? 'RETIRADA NO BALCÃO'
      : `MESA ${order.tableNumber || ''}`;

  const paymentMethodLabel =
    order.paymentMethod === 'pix'
      ? 'PIX'
      : order.paymentMethod === 'cartao_credito'
      ? 'CARTÃO DE CRÉDITO'
      : order.paymentMethod === 'cartao_debito'
      ? 'CARTÃO DE DÉBITO'
      : order.paymentMethod === 'dinheiro'
      ? 'DINHEIRO'
      : 'OUTRO';

  const paymentStatusLabel =
    order.paymentStatus === 'pago'
      ? 'PAGO'
      : order.paymentStatus === 'pendente'
      ? 'PAGAR NA ENTREGA/BALCÃO'
      : 'PAGAMENTO PENDENTE';

  const formatPrice = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;

  const restaurantName = restaurant?.nome || 'MenuJunior';
  const restaurantPhone = restaurant?.telefone || '';
  const restaurantAddress = [
    restaurant?.endereco,
    restaurant?.numero,
    restaurant?.bairro,
    restaurant?.cidade,
  ]
    .filter(Boolean)
    .join(', ');

  const separator = `<div class="divider">================================</div>`;
  const thinSeparator = `<div class="divider-thin">--------------------------------</div>`;

  return `
    <div class="ticket-wrapper">
      ${viaLabel ? `<div class="via-badge">${viaLabel}</div>` : ''}

      ${
        config.showRestaurantHeader
          ? `
        <div class="header text-center">
          <div class="restaurant-name">${restaurantName.toUpperCase()}</div>
          ${restaurantPhone ? `<div class="restaurant-sub">Tel: ${restaurantPhone}</div>` : ''}
          ${restaurantAddress ? `<div class="restaurant-sub">${restaurantAddress}</div>` : ''}
        </div>
        ${separator}
      `
          : ''
      }

      <!-- Order ID & Delivery Type -->
      <div class="order-header text-center">
        <div class="order-type-badge">${deliveryLabel}</div>
        <div class="order-number">PEDIDO ${order.orderNumber}</div>
        <div class="order-time">Data/Hora: ${order.createdAt}</div>
      </div>

      ${separator}

      <!-- Customer Details -->
      <div class="customer-section">
        <div class="section-title">DADOS DO CLIENTE</div>
        <div class="customer-row"><strong>Nome:</strong> ${order.customerName}</div>
        ${
          config.showCustomerPhone && order.customerPhone
            ? `<div class="customer-row"><strong>Telefone:</strong> ${order.customerPhone}</div>`
            : ''
        }
        ${
          config.showDeliveryAddress && order.deliveryType === 'delivery' && order.deliveryAddress
            ? `
          <div class="customer-row address-box">
            <strong>Endereço de Entrega:</strong><br/>
            ${order.deliveryAddress}
          </div>
        `
            : ''
        }
      </div>

      ${separator}

      <!-- Items Section -->
      <div class="items-section">
        <div class="section-title">ITENS DO PEDIDO</div>
        <div class="items-list">
          ${order.items
            .map((item) => {
              const complements = item.complements || item.adicionais || [];
              const itemTotal =
                (item.price +
                  (complements.reduce((sum, c) => sum + (c.price || 0), 0) || 0)) *
                item.quantity;

              return `
              <div class="item-entry">
                <div class="item-main-row">
                  <span class="item-qty">${item.quantity}x</span>
                  <span class="item-name">${item.name}</span>
                  <span class="item-price">${formatPrice(itemTotal)}</span>
                </div>
                ${
                  complements && complements.length > 0
                    ? `
                  <div class="complements-list">
                    ${complements
                      .map(
                        (comp) => `
                      <div class="complement-row">
                        + ${comp.name} ${comp.price > 0 ? `(${formatPrice(comp.price)})` : ''}
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                `
                    : ''
                }
                ${
                  config.showItemNotes && item.notes
                    ? `
                  <div class="item-notes">
                    <strong>Obs:</strong> ${item.notes}
                  </div>
                `
                    : ''
                }
              </div>
            `;
            })
            .join(thinSeparator)}
        </div>
      </div>

      ${separator}

      <!-- Financial Totals -->
      <div class="totals-section">
        <div class="total-row">
          <span>Subtotal:</span>
          <span>${formatPrice(order.subtotal || order.totalValue)}</span>
        </div>
        ${
          order.deliveryFee > 0
            ? `
          <div class="total-row">
            <span>Taxa de Entrega:</span>
            <span>${formatPrice(order.deliveryFee)}</span>
          </div>
        `
            : ''
        }
        ${
          order.discount > 0
            ? `
          <div class="total-row text-discount">
            <span>Desconto:</span>
            <span>- ${formatPrice(order.discount)}</span>
          </div>
        `
            : ''
        }
        <div class="total-row total-highlight">
          <span>TOTAL A PAGAR:</span>
          <span>${formatPrice(order.totalValue)}</span>
        </div>
      </div>

      ${
        config.showPaymentDetails
          ? `
        ${thinSeparator}
        <div class="payment-section">
          <div class="payment-row">
            <strong>Pagamento:</strong> ${paymentMethodLabel}
          </div>
          <div class="payment-row">
            <strong>Status:</strong> ${paymentStatusLabel}
          </div>
        </div>
      `
          : ''
      }

      ${
        config.showOrderNotes && order.generalNotes
          ? `
        ${thinSeparator}
        <div class="general-notes-box">
          <div class="section-title">OBSERVAÇÕES DO PEDIDO:</div>
          <div>${order.generalNotes}</div>
        </div>
      `
          : ''
      }

      ${
        config.customFooterText
          ? `
        ${separator}
        <div class="footer-custom text-center">
          ${config.customFooterText}
        </div>
      `
          : ''
      }

      <div class="system-tag text-center">
        --- MenuJunior PDV ---
      </div>

      ${config.cutPaperFeed ? `<div class="cut-paper-feed">&nbsp;<br/>&nbsp;<br/>&nbsp;</div>` : ''}
    </div>
  `;
}

/**
 * Monta o documento HTML completo com CSS para impressão ou preview
 */
export function generateFullTicketHtml(
  order: Order,
  config: PrinterConfig = DEFAULT_PRINTER_CONFIG,
  restaurant?: Restaurante | null
): string {
  const styles = getPrinterCssStyles(config);

  const copiesCount = Math.max(1, Math.min(2, config.copies || 1));
  let ticketsHtml = '';

  if (copiesCount === 1) {
    ticketsHtml = buildTicketHtml(order, config, restaurant);
  } else {
    ticketsHtml = `
      ${buildTicketHtml(order, config, restaurant, '1ª VIA - COZINHA / PRODUÇÃO')}
      <div class="cut-mark">----------------- CORTE AQUI -----------------</div>
      ${buildTicketHtml(order, config, restaurant, '2ª VIA - ENTREGA / BALCÃO')}
    `;
  }

  return `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="utf-8" />
      <title>Pedido ${order.orderNumber} - Impressão</title>
      <style>
        @page {
          size: ${config.paperWidth === 'a4' ? 'auto' : `${styles.containerWidth} auto`};
          margin: ${styles.pageMargin};
        }

        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        body {
          margin: 0;
          padding: 0;
          background: #ffffff;
          color: #000000;
          font-family: ${styles.fontFamily};
          font-size: ${styles.bodyFontSize};
          line-height: ${styles.lineHeight};
        }

        .ticket-wrapper {
          width: ${styles.containerWidth};
          max-width: 100%;
          margin: 0 auto;
          padding: ${styles.wrapperPadding};
          font-family: ${styles.fontFamily};
          font-size: ${styles.bodyFontSize};
          line-height: ${styles.lineHeight};
          background: #ffffff;
        }

        .text-center { text-align: center; }
        .text-right { text-align: right; }

        .restaurant-name {
          font-size: ${styles.titleFontSize};
          font-weight: 900;
          letter-spacing: 0.5px;
        }

        .restaurant-sub {
          font-size: calc(${styles.bodyFontSize} - 1.5px);
          opacity: 0.9;
        }

        .divider {
          text-align: center;
          font-weight: bold;
          overflow: hidden;
          white-space: nowrap;
          margin: 4px 0;
          font-size: ${styles.bodyFontSize};
          line-height: 1.1;
        }

        .divider-thin {
          text-align: center;
          overflow: hidden;
          white-space: nowrap;
          margin: 3px 0;
          font-size: calc(${styles.bodyFontSize} - 1px);
          opacity: 0.8;
          line-height: 1.1;
        }

        .via-badge {
          text-align: center;
          font-weight: bold;
          font-size: calc(${styles.bodyFontSize} - 1px);
          padding: 2px 4px;
          border: 1px dashed #000;
          margin-bottom: 6px;
        }

        .order-type-badge {
          font-size: ${styles.titleFontSize};
          font-weight: 900;
          padding: 2px 0;
          text-transform: uppercase;
        }

        .order-number {
          font-size: ${styles.orderNumberFontSize};
          font-weight: 900;
          margin: 2px 0;
        }

        .order-time {
          font-size: calc(${styles.bodyFontSize} - 1px);
        }

        .section-title {
          font-weight: 900;
          font-size: calc(${styles.bodyFontSize} + 0.5px);
          margin-bottom: 2px;
          text-transform: uppercase;
        }

        .customer-row {
          margin: 2px 0;
          font-size: ${styles.bodyFontSize};
        }

        .address-box {
          margin-top: 3px;
          padding: 3px 5px;
          border-left: 2px solid #000;
          font-size: ${styles.bodyFontSize};
        }

        .item-entry {
          margin: 4px 0;
        }

        .item-main-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          font-weight: bold;
          font-size: ${styles.itemNameFontSize};
          line-height: 1.25;
        }

        .item-qty {
          margin-right: 5px;
          font-weight: 900;
          font-size: ${styles.itemNameFontSize};
        }

        .item-name {
          flex: 1;
          font-size: ${styles.itemNameFontSize};
        }

        .item-price {
          text-align: right;
          margin-left: 6px;
          white-space: nowrap;
          font-size: ${styles.itemNameFontSize};
        }

        .complements-list {
          padding-left: 14px;
          font-size: calc(${styles.bodyFontSize} - 1px);
          font-weight: normal;
        }

        .item-notes {
          padding-left: 14px;
          font-size: calc(${styles.bodyFontSize} - 1px);
          font-style: italic;
          margin-top: 1px;
        }

        .totals-section {
          margin: 4px 0;
        }

        .total-row {
          display: flex;
          justify-content: space-between;
          margin: 1.5px 0;
        }

        .total-highlight {
          font-size: ${styles.titleFontSize};
          font-weight: 900;
          margin-top: 4px;
          padding-top: 2px;
          border-top: 1px solid #000;
        }

        .payment-row {
          margin: 1.5px 0;
        }

        .general-notes-box {
          background-color: #f7f7f7;
          border: 1px solid #ccc;
          padding: 4px;
          margin: 4px 0;
        }

        .footer-custom {
          font-size: calc(${styles.bodyFontSize} - 1px);
          font-style: italic;
          margin: 6px 0;
        }

        .system-tag {
          font-size: calc(${styles.bodyFontSize} - 3px);
          margin-top: 4px;
          opacity: 0.6;
        }

        .cut-mark {
          text-align: center;
          margin: 16px 0;
          font-size: calc(${styles.bodyFontSize} - 2px);
          font-weight: bold;
        }

        .cut-paper-feed {
          height: 35px;
          line-height: 12px;
        }

        @media print {
          body {
            margin: 0;
            padding: 0;
          }
          .no-print {
            display: none !important;
          }
        }
      </style>
    </head>
    <body>
      ${ticketsHtml}
    </body>
    </html>
  `;
}

/**
 * Executa a impressão física da comanda pelo navegador usando um iframe oculto (alternativa/fallback)
 */
function printOrderViaBrowser(fullHtml: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      let iframe = document.getElementById('__order_printer_iframe__') as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = '__order_printer_iframe__';
        iframe.style.position = 'fixed';
        iframe.style.bottom = '0';
        iframe.style.right = '0';
        iframe.style.width = '0px';
        iframe.style.height = '0px';
        iframe.style.border = '0';
        iframe.style.visibility = 'hidden';
        document.body.appendChild(iframe);
      }

      const doc = iframe.contentWindow?.document || iframe.contentDocument;
      if (!doc) {
        console.error('Não foi possível acessar o documento de impressão.');
        resolve(false);
        return;
      }

      doc.open();
      doc.write(fullHtml);
      doc.close();

      // Aguarda carregamento dos estilos e renderização antes de chamar window.print()
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve(true);
        } catch (printErr) {
          console.error('Erro ao acionar janela de impressão:', printErr);
          resolve(false);
        }
      }, 250);
    } catch (err) {
      console.error('Erro ao preparar impressão pelo navegador:', err);
      resolve(false);
    }
  });
}

/**
 * Executa a impressão física da comanda.
 * Quando houver uma impressora configurada e o agente MenuJunior Print estiver conectado
 * (ou disponível para conexão), imprime diretamente via WebSocket preservando o HTML atual.
 * Caso contrário, utiliza a impressão padrão do navegador como alternativa.
 */
export async function printOrder(
  order: Order,
  config?: PrinterConfig,
  restaurant?: Restaurante | null
): Promise<boolean> {
  try {
    const activeConfig = config || getSavedPrinterConfig(restaurant?.id);
    const fullHtml = generateFullTicketHtml(order, activeConfig, restaurant);
    const selectedPrinter = activeConfig.printerName?.trim();

    if (selectedPrinter) {
      try {
        if (!isQzConnected()) {
          await ensureQzConnection();
        }

        await printHtmlWithQz({
          printerName: selectedPrinter,
          html: fullHtml,
          config: activeConfig,
          jobName: `Pedido ${order.orderNumber || order.id}`,
        });

        return true;
      } catch (qzErr) {
        console.warn('Falha ao imprimir pelo MenuJunior Print; alternando para impressão do navegador:', qzErr);
        window.dispatchEvent(
          new CustomEvent('menujunior-print-error', {
            detail: {
              message:
                qzErr instanceof Error
                  ? qzErr.message
                  : 'Não foi possível imprimir pelo MenuJunior Print. Usando impressão pelo navegador.',
            },
          })
        );
      }
    }

    return await printOrderViaBrowser(fullHtml);
  } catch (err) {
    console.error('Erro ao preparar impressão do pedido:', err);
    return false;
  }
}
