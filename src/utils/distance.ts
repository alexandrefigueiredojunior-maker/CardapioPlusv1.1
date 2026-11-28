import { FaixaEntrega } from '../types';
import { fetchRestaurantOriginData } from '../lib/supabase';

/**
 * Cache em memória para resultados de geocodificação
 */
const geoCache = new Map<string, { lat: number; lng: number; displayName?: string; precision?: string }>();

/**
 * Interface para resultado da consulta ViaCEP
 */
export interface ViaCepAddress {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  localidade: string;
  uf: string;
  erro?: boolean;
}

/**
 * Detecta se uma string de complemento é na verdade uma faixa de numeração postal dos Correios/ViaCEP
 * Exemplo: "de 1126/1127 ao fim", "de 971/972 a 1399/1400", "até 500", "lado ímpar", "(lado par)".
 */
export function isPostalRangeComplement(text?: string | null): boolean {
  if (!text) return false;
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    /^(de\s+\d+|até\s+\d+|ate\s+\d+)/i.test(trimmed) ||
    /^(lado\s+(par|ímpar|impar)|\(lado\s+(par|ímpar|impar)\))/i.test(trimmed) ||
    /ao fim$/i.test(trimmed) ||
    /de\s+\d+.*(a|ao fim)\s*/i.test(trimmed)
  );
}

/**
 * Remove faixas de numeração dos Correios do campo complemento (mantendo apenas complemento residencial real: apto, bloco, casa, fundos, etc.)
 */
export function sanitizeComplemento(text?: string | null): string {
  if (!text) return '';
  if (isPostalRangeComplement(text)) return '';
  return text.trim();
}

/**
 * Consulta endereço a partir do CEP usando ViaCEP
 */
export async function fetchAddressFromCep(rawCep: string): Promise<ViaCepAddress | null> {
  const clean = rawCep.replace(/\D/g, '');
  if (clean.length !== 8) return null;

  // Tenta recuperar do localStorage para agilidade
  const cacheKey = `viacep_${clean}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && !parsed.erro) {
        return {
          ...parsed,
          // O campo 'complemento' do ViaCEP contém apenas o seccionamento dos Correios (ex: "de 1126/1127 ao fim"), nunca o complemento do morador (apto, bloco).
          complemento: '',
        };
      }
    }
  } catch {}

  try {
    const response = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
    if (!response.ok) return null;
    const data = await response.json();
    if (data && !data.erro) {
      const res: ViaCepAddress = {
        cep: data.cep || clean,
        logradouro: data.logradouro || '',
        // Nunca popula o complemento com a faixa de numeração postal dos Correios
        complemento: '',
        bairro: data.bairro || '',
        localidade: data.localidade || '',
        uf: data.uf || '',
      };
      try {
        localStorage.setItem(cacheKey, JSON.stringify(res));
      } catch {}
      return res;
    }
    return null;
  } catch (err) {
    console.warn('[ViaCEP] Erro ao buscar CEP:', err);
    return null;
  }
}

/**
 * Calcula a distância em metros entre dois pares de coordenadas usando a fórmula de Haversine.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (
    typeof lat1 !== 'number' ||
    typeof lon1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lon2 !== 'number' ||
    isNaN(lat1) ||
    isNaN(lon1) ||
    isNaN(lat2) ||
    isNaN(lon2)
  ) {
    return 0;
  }

  const R = 6371000; // Raio da Terra em Metros
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance);
}

/**
 * Calcula a distância em quilômetros entre dois pares de coordenadas usando a fórmula de Haversine.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const meters = calculateDistanceMeters(lat1, lon1, lat2, lon2);
  return Math.round((meters / 1000) * 100) / 100;
}

export interface AddressForGeocoding {
  cep?: string;
  rua?: string;
  endereco?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  latitude?: number;
  longitude?: number;
}

export interface GeocodeDetailedResult {
  lat: number;
  lng: number;
  isPrecise: boolean; // True se encontrou na rua, número ou bairro específico
  precision: 'exact' | 'street' | 'neighborhood' | 'city' | 'failed';
  displayName?: string;
  errorMessage?: string;
}

/**
 * Geocodifica um endereço com alta precisão através do OpenStreetMap Nominatim.
 * Nunca utiliza coordenadas genéricas de centro de cidade quando um logradouro/bairro é informado.
 */
export async function geocodeAddressDetailed(
  address: AddressForGeocoding
): Promise<GeocodeDetailedResult | null> {
  // 1. Se já possui coordenadas válidas diretas
  const rawLat = typeof address.latitude === 'string' ? parseFloat(address.latitude) : address.latitude;
  const rawLng = typeof address.longitude === 'string' ? parseFloat(address.longitude) : address.longitude;
  if (
    typeof rawLat === 'number' &&
    typeof rawLng === 'number' &&
    !isNaN(rawLat) &&
    !isNaN(rawLng) &&
    (rawLat !== 0 || rawLng !== 0)
  ) {
    return {
      lat: rawLat,
      lng: rawLng,
      isPrecise: true,
      precision: 'exact',
      displayName: `Coordenadas salvas (${rawLat.toFixed(5)}, ${rawLng.toFixed(5)})`,
    };
  }

  const cleanCep = (address.cep || '').replace(/\D/g, '');
  const ruaNorm = (address.rua || address.endereco || '').trim();
  const numNorm = (address.numero || '').trim();
  const hasNum = numNorm && numNorm !== 'S/N' && numNorm !== 's/n' && !isNaN(Number(numNorm));
  const bairroNorm = (address.bairro || '').trim();
  const cidadeNorm = (address.cidade || '').trim();
  const estadoNorm = (address.estado || '').trim();

  // Chave de cache
  const cacheKey = `geo_v2_${ruaNorm}_${numNorm}_${bairroNorm}_${cidadeNorm}_${estadoNorm}_${cleanCep}`.toLowerCase();

  if (geoCache.has(cacheKey)) {
    const cached = geoCache.get(cacheKey)!;
    return {
      lat: cached.lat,
      lng: cached.lng,
      isPrecise: cached.precision !== 'city' && cached.precision !== 'failed',
      precision: (cached.precision as any) || 'street',
      displayName: cached.displayName,
    };
  }

  // Tenta recuperar do localStorage
  try {
    const saved = localStorage.getItem(`geocode_${cacheKey}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.lat === 'number' && typeof parsed.lng === 'number') {
        geoCache.set(cacheKey, parsed);
        return {
          lat: parsed.lat,
          lng: parsed.lng,
          isPrecise: parsed.precision !== 'city',
          precision: parsed.precision || 'street',
          displayName: parsed.displayName,
        };
      }
    }
  } catch {}

  // Normaliza textos para conferir se o resultado pertence à cidade/UF informadas.
  const normalizeLocationText = (value: unknown): string =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const stateNamesByUf: Record<string, string> = {
    AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia',
    CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás',
    MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais',
    PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí',
    RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul',
    RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo',
    SE: 'Sergipe', TO: 'Tocantins',
  };
  const expectedStateName = stateNamesByUf[estadoNorm.toUpperCase()] || estadoNorm;

  // Helper para consultar o Nominatim. Não aceita um resultado de outra cidade/UF.
  const queryNominatim = async (query: string, useStructuredCep = false): Promise<{
    lat: number;
    lng: number;
    displayName: string;
    type?: string;
    class?: string;
    address?: Record<string, string>;
  } | null> => {
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('countrycodes', 'br');
      url.searchParams.set('limit', '5');
      url.searchParams.set('addressdetails', '1');
      if (useStructuredCep && cleanCep.length === 8) {
        url.searchParams.set('postalcode', cleanCep);
        url.searchParams.set('city', cidadeNorm);
        if (expectedStateName) url.searchParams.set('state', expectedStateName);
        url.searchParams.set('country', 'Brazil');
      } else {
        url.searchParams.set('q', query);
      }

      const resp = await fetch(url.toString(), {
        headers: {
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      });
      if (resp.ok) {
        const results = await resp.json();
        if (Array.isArray(results) && results.length > 0) {
          for (const item of results) {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            if (
              isNaN(lat) ||
              isNaN(lng) ||
              lat < -90 || lat > 90 ||
              lng < -180 || lng > 180 ||
              (lat === 0 && lng === 0)
            ) {
              continue;
            }

            const addressDetails: Record<string, string> =
              item.address && typeof item.address === 'object' ? item.address : {};
            const cityCandidates = [
              addressDetails.city,
              addressDetails.town,
              addressDetails.municipality,
              addressDetails.village,
            ].map(normalizeLocationText).filter(Boolean);
            const stateCandidates = [
              addressDetails.state,
              addressDetails.state_code,
              addressDetails['ISO3166-2-lvl4'],
            ].map(normalizeLocationText).filter(Boolean);
            const normalizedCity = normalizeLocationText(cidadeNorm);
            const normalizedUf = normalizeLocationText(estadoNorm);
            const normalizedStateName = normalizeLocationText(expectedStateName);
            const resultPostcode = String(addressDetails.postcode || '').replace(/\D/g, '');
            const countryCode = normalizeLocationText(addressDetails.country_code || '');
            const cityMatches =
              !normalizedCity || cityCandidates.some((candidate) => candidate === normalizedCity);
            const stateMatches =
              !estadoNorm ||
              stateCandidates.some((candidate) =>
                candidate === normalizedUf ||
                candidate === normalizedStateName ||
                candidate.endsWith(` ${normalizedUf}`)
              );
            const countryMatches = !countryCode || countryCode === 'br';
            const postcodeMatches =
              !cleanCep || !resultPostcode || resultPostcode === cleanCep;

            if (!cityMatches || !stateMatches || !countryMatches || !postcodeMatches) {
              console.warn('[Geocoding] Resultado descartado por divergência de cidade/UF:', {
                query,
                resultado: item.display_name,
                cidadeEsperada: cidadeNorm,
                estadoEsperado: estadoNorm,
              });
              continue;
            }

            return {
              lat,
              lng,
              displayName: item.display_name || query,
              type: item.type,
              class: item.class,
              address: addressDetails,
            };
          }
        }
      }
    } catch (err) {
      console.warn('[Geocoding] Falha ao consultar Nominatim:', query, err);
    }
    return null;
  };

  // 1. Tentar busca de máxima precisão (Rua + Número + Bairro + Cidade + Estado + Brasil)
  if (ruaNorm && cidadeNorm) {
    const queries = [
      // O CEP identifica melhor o logradouro quando há ruas com nomes semelhantes em outras cidades.
      cleanCep.length === 8
        ? `${cleanCep}, ${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil`
        : null,
      hasNum
        ? `${ruaNorm}, ${numNorm}, ${bairroNorm ? `${bairroNorm}, ` : ''}${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil`
        : null,
      hasNum ? `${ruaNorm}, ${numNorm}, ${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil` : null,
      bairroNorm ? `${ruaNorm}, ${bairroNorm}, ${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil` : null,
      `${ruaNorm}, ${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil`,
    ].filter(Boolean) as string[];

    // Primeiro tenta uma consulta estruturada pelo CEP, cidade e estado.
    const cepMatch = cleanCep.length === 8
      ? await queryNominatim(`CEP ${cleanCep}, ${cidadeNorm}, ${estadoNorm}`, true)
      : null;
    const candidates = cepMatch
      ? [{ query: `CEP ${cleanCep}`, match: cepMatch }]
      : await (async () => {
          const found: Array<{ query: string; match: NonNullable<Awaited<ReturnType<typeof queryNominatim>>> }> = [];
          for (const query of queries) {
            const result = await queryNominatim(query);
            if (result) {
              found.push({ query, match: result });
              break;
            }
          }
          return found;
        })();

    for (const candidate of candidates) {
      const q = candidate.query;
      const match = candidate.match;
      if (match) {
        const precision = hasNum && q.includes(numNorm) ? 'exact' : 'street';
        const resObj = {
          lat: match.lat,
          lng: match.lng,
          displayName: match.displayName,
          precision,
        };
        geoCache.set(cacheKey, resObj);
        try {
          localStorage.setItem(`geocode_${cacheKey}`, JSON.stringify(resObj));
        } catch {}
        return {
          lat: match.lat,
          lng: match.lng,
          isPrecise: true,
          precision,
          displayName: match.displayName,
        };
      }
    }
  }

  // 2. Se informou bairro e cidade, tenta localizar pelo Bairro + Cidade
  if (bairroNorm && cidadeNorm) {
    const queryBairro = `${bairroNorm}, ${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil`;
    const match = await queryNominatim(queryBairro);
    if (match) {
      const resObj = {
        lat: match.lat,
        lng: match.lng,
        displayName: match.displayName,
        precision: 'neighborhood',
      };
      geoCache.set(cacheKey, resObj);
      try {
        localStorage.setItem(`geocode_${cacheKey}`, JSON.stringify(resObj));
      } catch {}
      return {
        lat: match.lat,
        lng: match.lng,
        isPrecise: true,
        precision: 'neighborhood',
        displayName: match.displayName,
      };
    }
  }

  // 3. Se nenhuma rua ou bairro foi encontrado, mas foi informada uma rua específica
  if (ruaNorm) {
    // Não devemos usar silenciosamente o centro da cidade quando uma rua foi informada
    return {
      lat: 0,
      lng: 0,
      isPrecise: false,
      precision: 'failed',
      errorMessage: `Não foi possível encontrar a rua "${ruaNorm}" em ${cidadeNorm || 'sua cidade'} no mapa. Verifique se o nome da rua e a cidade estão grafados corretamente.`,
    };
  }

  // 4. Se o usuário só informou a cidade (sem rua nem bairro)
  if (cidadeNorm) {
    const queryCidade = `${cidadeNorm}, ${estadoNorm ? `${estadoNorm}, ` : ''}Brasil`;
    const match = await queryNominatim(queryCidade);
    if (match) {
      return {
        lat: match.lat,
        lng: match.lng,
        isPrecise: false,
        precision: 'city',
        displayName: match.displayName,
        errorMessage: 'Apenas a cidade foi localizada. Informe a rua e número do estabelecimento para precisão total na taxa de entrega.',
      };
    }
  }

  return null;
}

/**
 * Geocodifica um endereço (restaurante ou cliente) obtendo latitude e longitude.
 */
export async function geocodeAddress(
  address: AddressForGeocoding
): Promise<{ lat: number; lng: number } | null> {
  const result = await geocodeAddressDetailed(address);
  if (result && result.isPrecise && result.lat !== 0 && result.lng !== 0) {
    return { lat: result.lat, lng: result.lng };
  }
  // Se for o único fallback possível (apenas se lat e lng forem válidos e não for falha de rua)
  if (result && result.lat !== 0 && result.lng !== 0 && result.precision !== 'failed') {
    return { lat: result.lat, lng: result.lng };
  }
  return null;
}

export interface RangeMatchResult {
  isOutOfRange: boolean;
  matchedFaixa: FaixaEntrega | null;
  maxDistanciaKm: number;
  maxDistanciaMetros: number;
  taxaEntrega: number;
  tempoMinimo: number;
  tempoMaximo: number;
}

/**
 * Encontra a faixa de entrega correspondente à distância em metros.
 * Regras:
 * - 1 km = limite de 1.000 metros (intervalo de 0 a 1.000 m)
 * - 2 km = limite de 2.000 metros (intervalo de 1.001 a 2.000 m)
 * - 3 km = limite de 3.000 metros (intervalo de 2.001 a 3.000 m)
 * - etc.
 */
export function matchDeliveryRange(
  distanciaMetros: number,
  faixas: FaixaEntrega[],
  fallbackTaxa = 0,
  fallbackTempoMin = 30,
  fallbackTempoMax = 50
): RangeMatchResult {
  if (!faixas || faixas.length === 0) {
    return {
      isOutOfRange: false,
      matchedFaixa: null,
      maxDistanciaKm: 0,
      maxDistanciaMetros: 0,
      taxaEntrega: fallbackTaxa,
      tempoMinimo: fallbackTempoMin,
      tempoMaximo: fallbackTempoMax,
    };
  }

  // Ordena as faixas de forma crescente pelo limite máximo em metros
  const sorted = [...faixas].sort(
    (a, b) => (Number(a.distancia_maxima_km) * 1000) - (Number(b.distancia_maxima_km) * 1000)
  );

  const lastFaixa = sorted[sorted.length - 1];
  const maxDistanciaKm = Number(lastFaixa.distancia_maxima_km);
  const maxDistanciaMetros = Math.round(maxDistanciaKm * 1000);

  // Se a distância for maior que o limite máximo em metros da última faixa cadastrada
  if (distanciaMetros > maxDistanciaMetros) {
    return {
      isOutOfRange: true,
      matchedFaixa: null,
      maxDistanciaKm,
      maxDistanciaMetros,
      taxaEntrega: 0,
      tempoMinimo: fallbackTempoMin,
      tempoMaximo: fallbackTempoMax,
    };
  }

  // Encontra a primeira faixa onde a distância em metros é menor ou igual ao limite máximo em metros da faixa
  const matched =
    sorted.find((f) => distanciaMetros <= Math.round(Number(f.distancia_maxima_km) * 1000)) ||
    sorted[sorted.length - 1];

  return {
    isOutOfRange: false,
    matchedFaixa: matched,
    maxDistanciaKm,
    maxDistanciaMetros,
    taxaEntrega: Number(matched.taxa_entrega || 0),
    tempoMinimo: matched.tempo_minimo || fallbackTempoMin,
    tempoMaximo: matched.tempo_maximo || fallbackTempoMax,
  };
}

export interface DeliveryCalculationResult {
  distanceKm: number | null;
  distanceMeters: number | null;
  taxaEntrega: number;
  tempoMinimo: number;
  tempoMaximo: number;
  isOutOfRange: boolean;
  maxDistanciaKm: number;
  matchedFaixa: FaixaEntrega | null;
  errorMessage?: string;
}

/**
 * Calcula a entrega completa para um pedido considerando as coordenadas e faixas configuradas em metros.
 * 
 * Regra estrita:
 * - Ponto de Origem: OBRIGATORIAMENTE latitude e longitude da tabela restaurantes (restaurantes.latitude e restaurantes.longitude).
 * - Ponto de Destino: latitude e longitude obtidas a partir do endereço de entrega informado pelo cliente.
 * - NUNCA utiliza a localização do navegador, GPS do cliente, centro de cidade ou coordenadas fixas.
 * - A distância é comparada diretamente em metros contra as faixas de entrega configuradas.
 */
export async function calculateDeliveryForOrder(
  restaurante: {
    id?: string;
    taxa_entrega_padrao?: number;
    tempo_estimado_min_minutos?: number;
    tempo_estimado_max_minutos?: number;
    usar_taxa_distancia?: boolean;
    latitude?: number;
    longitude?: number;
    rua?: string;
    endereco?: string;
    numero?: string;
    bairro?: string;
    cidade?: string;
    estado?: string;
    cep?: string;
  },
  clienteAddress: AddressForGeocoding | null,
  faixas: FaixaEntrega[]
): Promise<DeliveryCalculationResult> {
  const fallbackTaxa = Number(restaurante.taxa_entrega_padrao || 0);
  const fallbackMinTime = restaurante.tempo_estimado_min_minutos || 30;
  const fallbackMaxTime = restaurante.tempo_estimado_max_minutos || 50;

  if (!clienteAddress) {
    return {
      distanceKm: null,
      distanceMeters: null,
      taxaEntrega: fallbackTaxa,
      tempoMinimo: fallbackMinTime,
      tempoMaximo: fallbackMaxTime,
      isOutOfRange: false,
      maxDistanciaKm: 0,
      matchedFaixa: null,
    };
  }

  // 1. ORIGEM OBRIGATÓRIA: Buscar latitude e longitude salvas na tabela 'restaurantes'
  let restCoords: { lat: number; lng: number } | null = null;
  let restauranteIdUtilizado = restaurante.id || 'desconhecido';

  // Tenta consultar as coordenadas em tempo real no banco de dados se o ID do restaurante foi fornecido
  if (restaurante.id) {
    try {
      const freshRest = await fetchRestaurantOriginData(restaurante.id);
      if (freshRest && freshRest.latitude !== null && freshRest.longitude !== null && (freshRest.latitude !== 0 || freshRest.longitude !== 0)) {
        restCoords = {
          lat: freshRest.latitude,
          lng: freshRest.longitude,
        };
      }
    } catch (err) {
      console.warn('[CALCULO ENTREGA] Aviso ao buscar coordenadas atualizadas da tabela restaurantes:', err);
    }
  }

  // Se não obteve via query direta, verifica os campos latitude/longitude do objeto restaurante recebido
  if (!restCoords) {
    const rawLat = typeof restaurante.latitude === 'string' ? parseFloat(restaurante.latitude) : restaurante.latitude;
    const rawLng = typeof restaurante.longitude === 'string' ? parseFloat(restaurante.longitude) : restaurante.longitude;
    if (
      typeof rawLat === 'number' &&
      typeof rawLng === 'number' &&
      !isNaN(rawLat) &&
      !isNaN(rawLng) &&
      (rawLat !== 0 || rawLng !== 0)
    ) {
      restCoords = { lat: rawLat, lng: rawLng };
    }
  }

  // Se o restaurante ainda não possui coordenadas salvas no banco
  if (!restCoords) {
    console.error('[CALCULO ENTREGA] ERRO: Restaurante sem coordenadas válidas cadastradas (latitude/longitude são nulos ou 0).', {
      restaurante_id: restauranteIdUtilizado,
      latitude: restaurante.latitude,
      longitude: restaurante.longitude,
    });

    return {
      distanceKm: null,
      distanceMeters: null,
      taxaEntrega: fallbackTaxa,
      tempoMinimo: fallbackMinTime,
      tempoMaximo: fallbackMaxTime,
      isOutOfRange: false,
      maxDistanciaKm: 0,
      matchedFaixa: null,
      errorMessage: 'O restaurante ainda não possui coordenadas cadastradas no sistema. Acesse o painel do restaurante (Configurações > Informações da Loja) para salvar o endereço e obter as coordenadas exatas.',
    };
  }

  // 2. DESTINO: Coordenadas do endereço de entrega informado pelo cliente
  const clientDetailed = await geocodeAddressDetailed(clienteAddress);
  const clientCoords = clientDetailed ? { lat: clientDetailed.lat, lng: clientDetailed.lng } : null;

  if (!clientCoords) {
    console.warn('[CALCULO ENTREGA] Endereço do cliente não localizado:', clienteAddress);
    return {
      distanceKm: null,
      distanceMeters: null,
      taxaEntrega: fallbackTaxa,
      tempoMinimo: fallbackMinTime,
      tempoMaximo: fallbackMaxTime,
      isOutOfRange: false,
      maxDistanciaKm: 0,
      matchedFaixa: null,
      errorMessage: 'Não foi possível localizar o endereço de entrega informado no mapa. Verifique o CEP, rua, número e bairro digitados.',
    };
  }

  // 3. DISTÂNCIA EM METROS: Cálculo direto entre as coordenadas do restaurante e do cliente
  const distanceMeters = calculateDistanceMeters(
    restCoords.lat,
    restCoords.lng,
    clientCoords.lat,
    clientCoords.lng
  );

  // Distância formatada em km com 2 casas decimais para exibição
  const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;

  // Proteção: se restaurante e cliente informaram a mesma cidade/UF, uma geocodificação
  // a centenas ou milhares de quilômetros é inválida e não pode bloquear o pedido com uma falsa distância.
  const normalizePlace = (value?: string): string =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const sameCity =
    Boolean(restaurante.cidade && clienteAddress.cidade) &&
    normalizePlace(restaurante.cidade) === normalizePlace(clienteAddress.cidade);
  const sameState =
    !restaurante.estado ||
    !clienteAddress.estado ||
    normalizePlace(restaurante.estado) === normalizePlace(clienteAddress.estado);

  if (sameCity && sameState && distanceMeters > 100000) {
    console.error('[CALCULO ENTREGA] Coordenada descartada: endereço e restaurante estão na mesma cidade, mas a geocodificação retornou distância incompatível.', {
      restauranteId: restauranteIdUtilizado,
      restauranteCoords: restCoords,
      clienteCoords: clientCoords,
      distanceMeters,
      cidade: clienteAddress.cidade,
      estado: clienteAddress.estado,
    });

    return {
      distanceKm: null,
      distanceMeters: null,
      taxaEntrega: fallbackTaxa,
      tempoMinimo: fallbackMinTime,
      tempoMaximo: fallbackMaxTime,
      isOutOfRange: false,
      maxDistanciaKm: 0,
      matchedFaixa: null,
      errorMessage: 'Não foi possível confirmar a localização deste endereço no mapa. Confira o CEP, a cidade e o estado e tente novamente.',
    };
  }

  // 4. IDENTIFICAÇÃO DA FAIXA EM METROS
  // 0 até 1.000m -> faixa 1 km
  // 1.001 até 2.000m -> faixa 2 km
  // 2.001 até 3.000m -> faixa 3 km
  // etc.
  const match = matchDeliveryRange(
    distanceMeters,
    faixas,
    fallbackTaxa,
    fallbackMinTime,
    fallbackMaxTime
  );

  const taxaAplicada = match.isOutOfRange ? 0 : match.taxaEntrega;

  // 5. LOGS DE DIAGNÓSTICO DETALHADOS
  const diagnosticData = {
    'restaurante_id utilizado': restauranteIdUtilizado,
    'latitude do restaurante utilizada no cálculo': restCoords.lat,
    'longitude do restaurante utilizada no cálculo': restCoords.lng,
    'latitude do cliente': clientCoords.lat,
    'longitude do cliente': clientCoords.lng,
    'distância calculada em metros': distanceMeters,
    'distância calculada em km': `${distanceKm} km`,
    'faixa de entrega encontrada': match.matchedFaixa
      ? `Até ${match.matchedFaixa.distancia_maxima_km} km (${Math.round(Number(match.matchedFaixa.distancia_maxima_km) * 1000)} metros)`
      : (match.isOutOfRange ? `Fora do raio (Máximo: ${match.maxDistanciaKm} km)` : 'Nenhuma faixa cadastrada'),
    'taxa de entrega aplicada': `R$ ${taxaAplicada.toFixed(2)}`,
    'tempo estimado aplicado': `${match.tempoMinimo} a ${match.tempoMaximo} min`,
    'status': match.isOutOfRange ? 'BLOQUEADO_FORA_RAIO' : 'APROVADO',
  };

  console.group('🛵 [DIAGNÓSTICO DO CÁLCULO DE DISTÂNCIA E ENTREGA]');
  console.log('📌 Restaurante ID:', diagnosticData['restaurante_id utilizado']);
  console.log('📍 Origem (Restaurante):', `Lat ${diagnosticData['latitude do restaurante utilizada no cálculo']}, Lng ${diagnosticData['longitude do restaurante utilizada no cálculo']}`);
  console.log('📍 Destino (Cliente):', `Lat ${diagnosticData['latitude do cliente']}, Lng ${diagnosticData['longitude do cliente']}`);
  console.log('📏 Distância em Metros:', `${diagnosticData['distância calculada em metros']} metros (${diagnosticData['distância calculada em km']})`);
  console.log('🏷️ Faixa Encontrada:', diagnosticData['faixa de entrega encontrada']);
  console.log('💰 Taxa Aplicada:', diagnosticData['taxa de entrega aplicada']);
  console.table(diagnosticData);
  console.groupEnd();

  return {
    distanceKm,
    distanceMeters,
    taxaEntrega: taxaAplicada,
    tempoMinimo: match.tempoMinimo,
    tempoMaximo: match.tempoMaximo,
    isOutOfRange: match.isOutOfRange,
    maxDistanciaKm: match.maxDistanciaKm,
    matchedFaixa: match.matchedFaixa,
    errorMessage: match.isOutOfRange
      ? `Seu endereço está a ${distanceKm} km (${distanceMeters.toLocaleString('pt-BR')} metros). A distância máxima atendida por este restaurante para entrega é de ${match.maxDistanciaKm} km.`
      : undefined,
  };
}

/**
 * Formata o tempo estimado em minutos (ex: "20–30 min" ou "30 min")
 */
export function formatEstimateTime(min?: number, max?: number): string {
  const minVal = min || 30;
  const maxVal = max || 50;
  if (minVal === maxVal) {
    return `${minVal} min`;
  }
  return `${minVal}–${maxVal} min`;
}
