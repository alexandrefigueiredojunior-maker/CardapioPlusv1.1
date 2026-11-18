import { MetaTrackedEventName } from '../types';

declare global {
  interface Window {
    fbq?: ((...args: any[]) => void) & {
      callMethod?: (...args: any[]) => void;
      queue?: any[];
      loaded?: boolean;
      version?: string;
      push?: (...args: any[]) => void;
    };
    _fbq?: any;
  }
}

export type PixelConsentStatus = 'accepted' | 'rejected' | 'pending';

const initializedPixelIds = new Set<string>();
const CONSENT_STORAGE_PREFIX = 'menujunior_pixel_consent_';
const PURCHASE_TRACKED_PREFIX = 'menujunior_purchase_tracked_';

export function getPixelConsentStatus(restauranteId?: string | null): PixelConsentStatus {
  if (!restauranteId || typeof window === 'undefined') return 'pending';
  try {
    const val = window.localStorage.getItem(`${CONSENT_STORAGE_PREFIX}${restauranteId}`);
    if (val === 'accepted' || val === 'rejected') {
      return val;
    }
  } catch {
    // ignore storage access errors
  }
  return 'pending';
}

export function savePixelConsentStatus(restauranteId: string, status: 'accepted' | 'rejected'): void {
  if (!restauranteId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${CONSENT_STORAGE_PREFIX}${restauranteId}`, status);
  } catch {
    // ignore storage access errors
  }
}

export function hasPurchaseBeenTracked(orderId: string): boolean {
  if (!orderId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(`${PURCHASE_TRACKED_PREFIX}${orderId}`) === '1';
  } catch {
    return false;
  }
}

export function markPurchaseAsTracked(orderId: string): void {
  if (!orderId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${PURCHASE_TRACKED_PREFIX}${orderId}`, '1');
  } catch {
    // ignore
  }
}

export function generateMetaEventId(prefix: string, deterministicKey?: string): string {
  if (deterministicKey) {
    return `${prefix}-${deterministicKey}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined' || !document.cookie) return undefined;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : undefined;
}

export function extractMetaAttributionData(): {
  fbp?: string;
  fbc?: string;
  fbclid?: string;
  eventSourceUrl: string;
} {
  if (typeof window === 'undefined') {
    return { eventSourceUrl: '' };
  }

  const eventSourceUrl = window.location.href;
  const fbp = readCookie('_fbp');
  let fbc = readCookie('_fbc');
  let fbclid: string | undefined;

  try {
    const params = new URLSearchParams(window.location.search);
    const rawFbclid = params.get('fbclid');
    if (rawFbclid && rawFbclid.trim()) {
      fbclid = rawFbclid.trim();
      if (!fbc) {
        fbc = `fb.1.${Math.floor(Date.now() / 1000)}.${fbclid}`;
      }
    }
  } catch {
    // ignore URL parse error
  }

  return {
    fbp,
    fbc,
    fbclid,
    eventSourceUrl,
  };
}

function ensureFbqBootstrap(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (!window.fbq) {
    const n: any = function (...args: any[]) {
      if (n.callMethod) {
        n.callMethod.apply(n, args);
      } else {
        n.queue.push(args);
      }
    };
    if (!window._fbq) window._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    window.fbq = n;
  }

  const scriptId = 'menujunior-meta-pixel-sdk';
  if (!document.getElementById(scriptId)) {
    const script = document.createElement('script');
    script.id = scriptId;
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    const firstScript = document.getElementsByTagName('script')[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else if (document.head) {
      document.head.appendChild(script);
    }
  }
}

export function initRestaurantMetaPixel(pixelId: string): boolean {
  const cleanId = String(pixelId || '').trim();
  if (!/^\d{8,24}$/.test(cleanId) || typeof window === 'undefined') {
    return false;
  }

  ensureFbqBootstrap();

  if (!initializedPixelIds.has(cleanId)) {
    window.fbq?.('init', cleanId);
    initializedPixelIds.add(cleanId);
  }

  return true;
}

export interface TrackMetaEventOptions {
  restauranteId: string;
  pixelId: string;
  eventName: MetaTrackedEventName;
  eventId: string;
  pedidoId?: string;
  pixelParams?: Record<string, any>;
  customData?: {
    currency?: string;
    value?: number;
    content_ids?: string[];
    content_name?: string;
    content_type?: 'product' | 'product_group';
    num_items?: number;
    contents?: Array<{
      id: string;
      quantity: number;
      item_price?: number;
      title?: string;
    }>;
    order_id?: string;
  };
  userData?: {
    name?: string;
    phone?: string;
    email?: string;
    city?: string;
    state?: string;
    zip?: string;
  };
}

export async function dispatchMetaPixelAndCapiEvent(options: TrackMetaEventOptions): Promise<void> {
  const {
    restauranteId,
    pixelId,
    eventName,
    eventId,
    pedidoId,
    pixelParams,
    customData,
    userData,
  } = options;

  if (!restauranteId || !pixelId || !eventId) return;
  if (getPixelConsentStatus(restauranteId) !== 'accepted') return;

  const ready = initRestaurantMetaPixel(pixelId);
  if (ready && typeof window !== 'undefined' && window.fbq) {
    try {
      // trackSingle garante isolamento por pixelId caso mais de um cardápio seja aberto na mesma sessão
      if (pixelParams && Object.keys(pixelParams).length > 0) {
        window.fbq('trackSingle', pixelId, eventName, pixelParams, { eventID: eventId });
      } else {
        window.fbq('trackSingle', pixelId, eventName, {}, { eventID: eventId });
      }
    } catch (err) {
      console.warn('[Meta Pixel] Erro ao disparar evento no navegador:', err);
    }
  }

  const attribution = extractMetaAttributionData();

  try {
    await fetch('/api/pixels/meta/event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      keepalive: true,
      body: JSON.stringify({
        restauranteId,
        eventName,
        eventId,
        pedidoId,
        eventSourceUrl: attribution.eventSourceUrl,
        fbp: attribution.fbp,
        fbc: attribution.fbc,
        fbclid: attribution.fbclid,
        customData,
        userData,
      }),
    });
  } catch (err) {
    console.warn('[Meta CAPI] Erro ao enviar evento server-side:', err);
  }
}
