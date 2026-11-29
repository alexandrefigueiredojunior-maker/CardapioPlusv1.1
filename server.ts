import express from 'express';
import crypto from 'crypto';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';
import { fetchIfoodCatalogFromUrl, importIfoodCatalogToDatabase, normalizeIfoodCatalog } from './src/server/ifoodScraper';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isVercelRuntime = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

const app = express();
if (isVercelRuntime) {
  // Confia exclusivamente no salto imediato do proxy reverso da Vercel
  app.set('trust proxy', 1);
}
const PORT = 3000;

// Supabase backend client helper
const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  '';
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  '';

// Middleware de CORS para todas as requisições e pré-vôo OPTIONS
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, Accept, Origin, apikey, prefer, range, x-client-info'
  );
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
});

// Proxy transparente para requisições ao Supabase (Auth, REST, Storage)
// Evita bloqueios de CORS, adblockers e restrições de iframe em ambiente de navegador
app.all('/api/supabase/*', async (req, res) => {
  if (!supabaseUrl) {
    return res.status(500).json({ error: 'VITE_SUPABASE_URL não configurada no servidor.' });
  }

  try {
    const rawSubPath = req.originalUrl.replace(/^\/api\/supabase/, '');
    const targetUrl = `${supabaseUrl}${rawSubPath}`;

    const forwardHeaders: Record<string, string> = {};
    for (const [key, val] of Object.entries(req.headers)) {
      const lower = key.toLowerCase();
      if (
        lower !== 'host' &&
        lower !== 'connection' &&
        lower !== 'content-length' &&
        typeof val === 'string'
      ) {
        forwardHeaders[lower] = val;
      }
    }

    if (!forwardHeaders['apikey'] && supabaseKey) {
      forwardHeaders['apikey'] = supabaseKey;
    }

    let bodyBuffer: Buffer | undefined = undefined;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      if (chunks.length > 0) {
        bodyBuffer = Buffer.concat(chunks);
      }
    }

    const response = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body: bodyBuffer,
    });

    // Se a Edge Function DAPI-SEND-MESSAGE ainda não estiver publicada no cluster do Supabase (404),
    // executa o envio seguro diretamente pelo backend sem quebrar o cliente
    if (response.status === 404 && /DAPI-SEND-MESSAGE/i.test(rawSubPath)) {
      console.warn('[Proxy /api/supabase] DAPI-SEND-MESSAGE retornou 404 upstream no Supabase. Executando processamento local seguro...');
      let parsedBody: any = {};
      if (bodyBuffer) {
        try {
          parsedBody = JSON.parse(bodyBuffer.toString('utf-8'));
        } catch {}
      }
      const conversa_id = parsedBody.conversa_id || req.body?.conversa_id;
      const text = parsedBody.text || parsedBody.texto || req.body?.text || req.body?.texto;

      if (conversa_id && text) {
        try {
          const sendResult = await executeSendMessageInternal({
            conversa_id,
            texto: text,
            authHeader: forwardHeaders['authorization'],
          });
          return res.status(200).json(sendResult);
        } catch (innerErr: any) {
          return res.status(500).json({ error: innerErr?.message || 'Falha ao processar envio.' });
        }
      }
    }

    res.status(response.status);
    response.headers.forEach((val, name) => {
      const lower = name.toLowerCase();
      if (
        lower !== 'content-length' &&
        lower !== 'transfer-encoding' &&
        lower !== 'content-encoding'
      ) {
        res.setHeader(name, val);
      }
    });

    const data = await response.arrayBuffer();
    res.send(Buffer.from(data));
  } catch (err: any) {
    console.error('[Proxy /api/supabase Error]:', err);
    res.status(502).json({ error: 'Supabase Proxy Error', details: err?.message });
  }
});

app.use(express.json({ limit: '20mb' }));

// Rota de login dedicada para fallback caso chamadas no browser sejam barradas
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
    }

    const targetUrl = `${supabaseUrl}/auth/v1/token?grant_type=password`;
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: String(email).trim(), password: String(password) }),
    });

    const data = await response.json();
    if (!response.ok) {
      let errorMsg = 'Credenciais inválidas.';
      if (data?.error_description) errorMsg = data.error_description;
      else if (data?.msg) errorMsg = data.msg;
      else if (data?.message) errorMsg = data.message;
      return res.status(response.status).json({ error: errorMsg, ...data });
    }

    return res.status(200).json(data);
  } catch (err: any) {
    console.error('[API /api/auth/login Error]:', err);
    return res.status(500).json({ error: err?.message || 'Falha na autenticação.' });
  }
});

function getBackendSupabase(authHeader?: string) {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase não configurado no servidor (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY ausentes).');
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: authHeader ? { Authorization: authHeader } : {},
    },
  });
}

// Autocomplete de endereços (Photon com fallback para Nominatim)
app.get(['/api/address-search', '/address-search'], async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const q = String(req.query.q || '').trim();
  if (q.length < 3) return res.status(400).json({ features: [], error: 'Digite pelo menos 3 letras.' });
  if (q.length > 180) return res.status(400).json({ features: [], error: 'Busca muito longa.' });

  const headers = {
    Accept: 'application/json',
    'Accept-Language': 'pt-BR,pt;q=0.9',
    'User-Agent': 'MenuJunior/1.0 (address autocomplete)',
  };

  let hadTimeout = false;

  // 1. Tenta Photon (sem lang=pt, pois o Photon só aceita default/de/en/fr)
  try {
    const upstream = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (upstream.ok) {
      const data: any = await upstream.json().catch(() => null);
      const rawFeatures = Array.isArray(data?.features) ? data.features : [];
      const brFeatures = rawFeatures.filter(
        (f: any) => !f?.properties?.countrycode || String(f.properties.countrycode).toUpperCase() === 'BR'
      );
      const features = (brFeatures.length > 0 ? brFeatures : rawFeatures).slice(0, 6);
      if (features.length > 0) {
        return res.json({ features });
      }
    } else {
      console.warn('[API /address-search] Photon retornou status:', upstream.status);
    }
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      hadTimeout = true;
    }
    console.warn('[API /address-search] Falha no Photon, tentando Nominatim:', err?.message || err);
  }

  // 2. Fallback resiliente via OpenStreetMap Nominatim (mapeado no formato GeoJSON esperado pelo front)
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=6&q=${encodeURIComponent(q)}`;
    const nomResp = await fetch(nomUrl, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (nomResp.ok) {
      const nomData: any = await nomResp.json().catch(() => []);
      if (Array.isArray(nomData)) {
        const features = nomData
          .filter((item: any) => item && item.lat && item.lon)
          .map((item: any) => {
            const addr = item.address || {};
            return {
              type: 'Feature',
              properties: {
                street: addr.road || addr.pedestrian || addr.footway || addr.street || item.name || q.split(',')[0]?.trim(),
                name: item.name || addr.road || item.display_name,
                district: addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || '',
                city: addr.city || addr.town || addr.village || addr.municipality || '',
                state: addr.state || '',
                postcode: addr.postcode || '',
                countrycode: 'BR',
              },
              geometry: {
                type: 'Point',
                coordinates: [Number(item.lon), Number(item.lat)],
              },
            };
          });
        return res.json({ features });
      }
    }
  } catch (nomErr: any) {
    if (nomErr?.name === 'TimeoutError' || nomErr?.name === 'AbortError') {
      hadTimeout = true;
    }
    console.error('[API /address-search] Falha no fallback Nominatim:', nomErr?.message || nomErr);
  }

  return res.status(hadTimeout ? 504 : 502).json({
    features: [],
    error: hadTimeout ? 'Tempo limite na busca de endereço.' : 'Serviço de endereços indisponível.',
  });
});

app.get('/api/health', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

function normalizePemEnv(rawValue?: string): string {
  if (!rawValue) return '';
  let normalized = rawValue.trim();
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1);
  }
  return normalized
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

// QZ Tray / MenuJunior Print - Disponibiliza exclusivamente o certificado público PEM
app.get('/api/qz/certificate', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const publicCertificate = normalizePemEnv(process.env.QZ_CERTIFICATE);

  if (!publicCertificate) {
    return res.status(500).json({
      success: false,
      error: 'Certificado público do QZ Tray não configurado no servidor.',
    });
  }

  // Proteção adicional contra configuração invertida: jamais expor qualquer bloco PRIVATE KEY
  if (
    /PRIVATE KEY/i.test(publicCertificate) ||
    !publicCertificate.includes('-----BEGIN CERTIFICATE-----') ||
    !publicCertificate.includes('-----END CERTIFICATE-----')
  ) {
    console.error('[API /api/qz/certificate] QZ_CERTIFICATE configurado em formato inválido.');
    return res.status(500).json({
      success: false,
      error: 'Configuração de certificado público inválida no servidor.',
    });
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.status(200).send(publicCertificate);
});

const QZ_SIGN_IP_MAX_REQUESTS = 30;
const QZ_SIGN_USER_MAX_REQUESTS = 60;

interface QzDistributedRateLimiters {
  ipLimiter: Ratelimit;
  userLimiter: Ratelimit;
}

let cachedQzRateLimiters: QzDistributedRateLimiters | null = null;
let cachedUpstashSignature = '';

function getQzRateLimiters(): QzDistributedRateLimiters | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();

  if (!url || !token) {
    return null;
  }

  const envSignature = `${url}:${token}`;
  if (cachedQzRateLimiters && cachedUpstashSignature === envSignature) {
    return cachedQzRateLimiters;
  }

  try {
    const redis = new Redis({ url, token });
    cachedQzRateLimiters = {
      ipLimiter: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(QZ_SIGN_IP_MAX_REQUESTS, '1 m'),
        prefix: 'menujunior:qz:sign:ip',
        ephemeralCache: false,
        timeout: 3000,
      }),
      userLimiter: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(QZ_SIGN_USER_MAX_REQUESTS, '1 m'),
        prefix: 'menujunior:qz:sign:user',
        ephemeralCache: false,
        timeout: 3000,
      }),
    };
    cachedUpstashSignature = envSignature;
    return cachedQzRateLimiters;
  } catch {
    cachedQzRateLimiters = null;
    cachedUpstashSignature = '';
    return null;
  }
}

async function consumeDistributedQzRateLimit(
  limiter: Ratelimit,
  identifier: string
): Promise<
  | { status: 'allowed' }
  | { status: 'limited'; retryAfterSeconds: number }
  | { status: 'unavailable' }
> {
  try {
    const result = await limiter.limit(identifier);
    if (result.reason === 'timeout') {
      return { status: 'unavailable' };
    }
    if (!result.success) {
      const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
      return { status: 'limited', retryAfterSeconds };
    }
    return { status: 'allowed' };
  } catch {
    return { status: 'unavailable' };
  }
}

function normalizeValidIp(rawIp: unknown): string | null {
  if (typeof rawIp !== 'string') return null;
  let candidate = rawIp.trim();
  if (!candidate) return null;

  if (candidate.startsWith('::ffff:')) {
    const mappedIpv4 = candidate.slice(7);
    if (net.isIPv4(mappedIpv4)) {
      candidate = mappedIpv4;
    }
  }

  return net.isIP(candidate) !== 0 ? candidate : null;
}

function extractRightmostValidIp(headerValue: unknown): string | null {
  const rawList = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  if (typeof rawList !== 'string' || !rawList.trim()) return null;

  const parts = rawList.split(',');
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const valid = normalizeValidIp(parts[i]);
    if (valid) return valid;
  }

  return null;
}

function getQzClientIp(req: express.Request): string {
  // Em produção/preview na Vercel, utiliza normalizeValidIp(req.ip) com trust proxy = 1
  if (isVercelRuntime) {
    return normalizeValidIp(req.ip) || normalizeValidIp(req.socket?.remoteAddress) || 'unknown';
  }

  // Em ambiente local/direto (fora do proxy da Vercel), ignora cabeçalhos enviados pelo cliente
  return normalizeValidIp(req.socket?.remoteAddress) || normalizeValidIp(req.ip) || 'unknown';
}

function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!trimmed) return null;
  const match = /^Bearer\s+(.+)$/i.exec(trimmed);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

// QZ Tray / MenuJunior Print - Assina requisições com RSA-SHA512 usando chave privada exclusiva de ambiente
app.post('/api/qz/sign', express.text({ type: 'text/plain', limit: '64kb' }), async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  // 0. Garante que o rate limiter distribuído via Upstash Redis esteja configurado e disponível (fail-closed)
  const limiters = getQzRateLimiters();
  if (!limiters) {
    console.error('[API /api/qz/sign] Rate limiter distribuído (Upstash Redis) não configurado no servidor.');
    return res.status(503).json({
      success: false,
      error: 'Serviço de controle de requisições temporariamente indisponível. Tente novamente em instantes.',
    });
  }

  // 1. Limitação distribuída por IP antes de consultar o Supabase Auth
  const clientIp = getQzClientIp(req);
  const ipLimit = await consumeDistributedQzRateLimit(limiters.ipLimiter, clientIp);
  if (ipLimit.status === 'unavailable') {
    console.error('[API /api/qz/sign] Falha ao consultar limite por IP no Upstash Redis.');
    return res.status(503).json({
      success: false,
      error: 'Serviço de controle de requisições temporariamente indisponível. Tente novamente em instantes.',
    });
  }
  if (ipLimit.status === 'limited') {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
    return res.status(429).json({
      success: false,
      error: 'Limite de solicitações excedido. Aguarde alguns instantes e tente novamente.',
    });
  }

  // 2. Exige token JWT Bearer válido do Supabase Auth
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Autenticação necessária.',
    });
  }

  let authenticatedUserId: string;
  try {
    const supabaseClient = getBackendSupabase();
    const { data: authData, error: authError } = await supabaseClient.auth.getUser(token);
    if (authError || !authData?.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Sessão inválida ou expirada.',
      });
    }
    authenticatedUserId = authData.user.id;
  } catch {
    console.error('[API /api/qz/sign] Falha ao validar token de autenticação no servidor.');
    return res.status(500).json({
      success: false,
      error: 'Não foi possível validar a autenticação no servidor.',
    });
  }

  // 3. Limitação distribuída por usuário autenticado
  const userLimit = await consumeDistributedQzRateLimit(limiters.userLimiter, authenticatedUserId);
  if (userLimit.status === 'unavailable') {
    console.error('[API /api/qz/sign] Falha ao consultar limite por usuário no Upstash Redis.');
    return res.status(503).json({
      success: false,
      error: 'Serviço de controle de requisições temporariamente indisponível. Tente novamente em instantes.',
    });
  }
  if (userLimit.status === 'limited') {
    res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
    return res.status(429).json({
      success: false,
      error: 'Limite de solicitações de assinatura excedido. Aguarde alguns instantes e tente novamente.',
    });
  }

  // 4. Validação do payload e geração da assinatura RSA-SHA512
  try {
    let toSign: unknown;
    if (typeof req.body === 'string') {
      toSign = req.body;
    } else if (req.body && typeof req.body === 'object') {
      const bodyObj = req.body as Record<string, unknown>;
      toSign = bodyObj.toSign ?? bodyObj.data ?? bodyObj.request ?? bodyObj.message;
    }

    if (typeof toSign !== 'string' || toSign.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Conteúdo para assinatura inválido ou ausente.',
      });
    }

    if (toSign.length > 16384) {
      return res.status(400).json({
        success: false,
        error: 'Conteúdo para assinatura excede o tamanho máximo permitido.',
      });
    }

    const privateKey = normalizePemEnv(process.env.QZ_PRIVATE_KEY);
    if (
      !privateKey ||
      !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(privateKey) ||
      !/-----END [A-Z ]*PRIVATE KEY-----/.test(privateKey)
    ) {
      console.error('[API /api/qz/sign] Chave de assinatura ausente ou em formato inválido.');
      return res.status(500).json({
        success: false,
        error: 'Assinatura digital não disponível no servidor.',
      });
    }

    const signer = crypto.createSign('RSA-SHA512');
    signer.update(toSign, 'utf8');
    signer.end();
    const signature = signer.sign(privateKey, 'base64');

    return res.status(200).json({ signature });
  } catch {
    console.error('[API /api/qz/sign] Falha ao gerar assinatura digital RSA-SHA512.');
    return res.status(500).json({
      success: false,
      error: 'Não foi possível gerar a assinatura digital no servidor.',
    });
  }
});

// Endpoint unificado de importação do cardápio do iFood (URL, UUID ou JSON direto)
app.post(['/api/cardapio/import-ifood', '/api/cardapio/import-ifood-json'], async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { url, json, jsonData, rawJson, catalogData, restauranteId } = req.body || {};

    if (!restauranteId || typeof restauranteId !== 'string' || !restauranteId.trim()) {
      return res.status(400).json({
        success: false,
        error: 'ID do restaurante é obrigatório.',
      });
    }

    const authHeader = req.headers.authorization;
    const supabaseClient = getBackendSupabase(authHeader);

    let catalog: any = null;
    const directPayload = json ?? jsonData ?? rawJson ?? catalogData;

    if (directPayload !== undefined && directPayload !== null) {
      // 1. Processamento via JSON direto
      let parsedJson: any;
      if (typeof directPayload === 'string') {
        try {
          parsedJson = JSON.parse(directPayload.trim());
        } catch (e: any) {
          return res.status(400).json({
            success: false,
            error: `JSON inválido: ${e.message}`,
          });
        }
      } else {
        parsedJson = directPayload;
      }

      catalog = normalizeIfoodCatalog(parsedJson);
    } else if (url && typeof url === 'string' && url.trim()) {
      // 2. Processamento via URL / UUID ou JSON em string
      const trimmedUrl = url.trim();
      if (trimmedUrl.startsWith('{') || trimmedUrl.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmedUrl);
          catalog = normalizeIfoodCatalog(parsed);
        } catch {
          catalog = await fetchIfoodCatalogFromUrl(trimmedUrl);
        }
      } else {
        catalog = await fetchIfoodCatalogFromUrl(trimmedUrl);
      }
    } else {
      return res.status(400).json({
        success: false,
        error: 'É necessário informar a URL do iFood ou o JSON do catálogo.',
      });
    }

    if (!catalog || !catalog.categories || catalog.categories.length === 0) {
      return res.status(404).json({
        success: false,
        error:
          'Nenhum produto ou categoria foi encontrada. Certifique-se de que o JSON possui a estrutura de catálogo do iFood (data.menu ou lista de categorias/itens).',
      });
    }

    // 3. Grava no banco de dados Supabase e faz upload das imagens para o Storage
    const importStats = await importIfoodCatalogToDatabase({
      supabaseClient,
      restauranteId,
      catalog,
    });

    return res.status(200).json({
      success: true,
      message: `${importStats.categoriesCount} categorias e ${importStats.productsCount} produtos importados com sucesso!`,
      data: {
        restaurantName: catalog.restaurantName,
        categoriesCount: importStats.categoriesCount,
        productsCount: importStats.productsCount,
        groupsCount: importStats.groupsCount,
        imagesUploadedCount: importStats.imagesUploadedCount,
      },
    });
  } catch (error: any) {
    console.error('[API /api/cardapio/import-ifood] Erro ao processar importação:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Falha ao importar o cardápio do iFood.',
    });
  }
});

// Endpoint do servidor para obter restaurante ativo sem bloqueios de RLS por token
app.get('/api/restaurante-ativo', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const supabaseClient = getBackendSupabase();
    const { data: rest, error } = await supabaseClient
      .from('restaurantes')
      .select('*')
      .eq('status', 'ativo')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[API /api/restaurante-ativo Error]:', error);
      return res.status(500).json({ success: false, error: error.message });
    }

    if (!rest) {
      return res.status(404).json({ success: false, error: 'Nenhum restaurante ativo encontrado.' });
    }

    return res.status(200).json({ success: true, restaurante: rest });
  } catch (err: any) {
    console.error('[API /api/restaurante-ativo Exception]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao consultar restaurante ativo.' });
  }
});

// Endpoint do servidor para consultar status D-API (sincroniza com D-API ao vivo)
app.get('/api/dapi/restaurante-status/:restauranteId', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { restauranteId } = req.params;
    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'restauranteId é obrigatório.' });
    }

    const supabaseClient = getBackendSupabase();
    const { data: rest, error } = await supabaseClient
      .from('restaurantes')
      .select('id, nome, dapi_session_id, dapi_status, updated_at')
      .eq('id', restauranteId)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }

    if (!rest) {
      return res.status(404).json({ success: false, error: 'Restaurante não encontrado.' });
    }

    let resolvedSessionId = rest.dapi_session_id || rest.id;
    let liveStatus = (rest.dapi_status || '').toLowerCase();
    let isConnected = liveStatus === 'connected';
    let isExpired = liveStatus === 'expired' || liveStatus === 'token_expired';
    let sessionDetails: any = null;

    // Consulta status ao vivo na D-API se a chave estiver configurada
    const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
    if (dapiApiKey && resolvedSessionId) {
      try {
        const dapiResp = await fetch(`https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(resolvedSessionId)}`, {
          method: 'GET',
          headers: {
            Accept: 'application/json, text/plain, */*',
            Authorization: dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
          },
        });

        // Se a D-API retornou erro HTTP de autenticação ou servidor, NÃO mascara como desconexão silenciosa
        if (!dapiResp.ok) {
          if (dapiResp.status === 401 || dapiResp.status === 403) {
            console.error(`[restaurante-status] D-API retornou HTTP ${dapiResp.status} (chave não autorizada).`);
            return res.status(dapiResp.status).json({
              success: false,
              restauranteId: rest.id,
              dapi_session_id: resolvedSessionId,
              status: 'error',
              dapi_status: 'error',
              error: 'Erro de autenticação na D-API (chave de API inválida ou não autorizada).',
              statusCode: dapiResp.status,
            });
          }

          if (dapiResp.status === 404) {
            return res.status(200).json({
              success: true,
              restauranteId: rest.id,
              dapi_session_id: resolvedSessionId,
              dapi_status: 'disconnected',
              status: 'disconnected',
              connected: false,
              expired: false,
              notFound: true,
              message: 'Sessão ainda não inicializada na D-API.',
              updated_at: rest.updated_at,
            });
          }

          console.error(`[restaurante-status] D-API retornou HTTP ${dapiResp.status}`);
          return res.status(502).json({
            success: false,
            restauranteId: rest.id,
            dapi_session_id: resolvedSessionId,
            status: 'error',
            dapi_status: 'error',
            error: `Falha de comunicação com a D-API (HTTP ${dapiResp.status}).`,
            statusCode: dapiResp.status,
          });
        }

        const liveJson: any = await dapiResp.json().catch(() => null);

        // Se a D-API retornou 200 mas com erro no corpo JSON (ex: { error: 'Session not found', code: 404 })
        if (liveJson?.error && (liveJson?.code === 404 || liveJson?.error === 'Session not found')) {
          return res.status(200).json({
            success: true,
            restauranteId: rest.id,
            dapi_session_id: resolvedSessionId,
            dapi_status: 'disconnected',
            status: 'disconnected',
            connected: false,
            expired: false,
            notFound: true,
            message: 'Sessão não encontrada no cluster da D-API.',
            updated_at: rest.updated_at,
          });
        }

        if (liveJson?.error && liveJson?.code && liveJson.code >= 400) {
          return res.status(502).json({
            success: false,
            restauranteId: rest.id,
            dapi_session_id: resolvedSessionId,
            status: 'error',
            dapi_status: 'error',
            error: liveJson.error || 'Erro reportado pela D-API.',
            statusCode: liveJson.code,
          });
        }

        const sess = liveJson?.session || liveJson?.data || liveJson;
        sessionDetails = sess;
        const statusStr = (sess?.status || '').toString().toLowerCase();

        if (statusStr === 'connected' || sess?.connected === true) {
          isConnected = true;
          isExpired = false;
          liveStatus = 'connected';
          // Sincroniza ativamente com o banco de dados Supabase
          try {
            await supabaseClient
              .from('restaurantes')
              .update({ dapi_status: 'connected', updated_at: new Date().toISOString() })
              .eq('id', rest.id);
          } catch (syncErr) {
            console.warn('[restaurante-status] Aviso ao sincronizar dapi_status no banco:', syncErr);
          }
        } else if (sess?.expired === true || statusStr === 'expired' || statusStr === 'token_expired') {
          isExpired = true;
          isConnected = false;
          liveStatus = 'expired';
          try {
            await supabaseClient
              .from('restaurantes')
              .update({ dapi_status: 'expired', updated_at: new Date().toISOString() })
              .eq('id', rest.id);
          } catch (syncErr) {
            console.warn('[restaurante-status] Aviso ao sincronizar dapi_status expired no banco:', syncErr);
          }
        } else if (statusStr === 'connecting') {
          liveStatus = 'connecting';
          isConnected = false;
        } else if (statusStr === 'qrcode') {
          liveStatus = 'qrcode';
          isConnected = false;
        } else if (statusStr === 'disconnected' || statusStr === 'logged_out') {
          liveStatus = 'disconnected';
          isConnected = false;
          try {
            await supabaseClient
              .from('restaurantes')
              .update({ dapi_status: 'disconnected', updated_at: new Date().toISOString() })
              .eq('id', rest.id);
          } catch (syncErr) {
            console.warn('[restaurante-status] Aviso ao sincronizar dapi_status disconnected no banco:', syncErr);
          }
        } else if (statusStr) {
          liveStatus = statusStr;
          isConnected = false;
        }
      } catch (liveErr: any) {
        console.error('[restaurante-status] Erro de rede ao consultar D-API:', liveErr);
        return res.status(502).json({
          success: false,
          restauranteId: rest.id,
          dapi_session_id: resolvedSessionId,
          status: 'error',
          dapi_status: 'error',
          error: liveErr?.message || 'Falha de comunicação ao conectar com os servidores da D-API.',
          statusCode: 502,
        });
      }
    }

    const resolvedStatus = isConnected ? 'connected' : isExpired ? 'expired' : (liveStatus || 'disconnected');

    return res.status(200).json({
      success: true,
      restauranteId: rest.id,
      dapi_session_id: resolvedSessionId,
      dapi_status: resolvedStatus,
      status: resolvedStatus,
      connected: isConnected,
      expired: isExpired,
      phone: sessionDetails?.authData?.phone || null,
      authData: sessionDetails?.authData || null,
      updated_at: rest.updated_at,
    });
  } catch (err: any) {
    console.error('[API /api/dapi/restaurante-status Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao consultar status D-API.' });
  }
});

// Busca e armazena a foto de perfil de uma conversa sem alterar as rotas de conexão/status.
app.post('/api/dapi/conversas/:conversaId/avatar', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const conversaId = String(req.params.conversaId || '').trim();
  const authHeader = req.headers.authorization;
  const tokenMatch = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
  const accessToken = tokenMatch?.[1]?.trim();

  if (!conversaId) {
    return res.status(400).json({ success: false, error: 'ID da conversa é obrigatório.' });
  }
  if (!accessToken) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
  }

  try {
    // Valida o usuário e consulta os dados respeitando as políticas RLS do Supabase.
    const authClient = getBackendSupabase();
    const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
    if (authError || !authData?.user?.id) {
      return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
    }

    const supabaseClient = getBackendSupabase(authHeader);
    const { data: conversa, error: conversaError } = await supabaseClient
      .from('conversas_whatsapp')
      .select('id, restaurante_id, telefone_cliente, foto_perfil')
      .eq('id', conversaId)
      .maybeSingle();

    if (conversaError) {
      console.error('[D-API avatar] Erro ao consultar conversa:', conversaError.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar a conversa.' });
    }
    if (!conversa) {
      return res.status(404).json({ success: false, error: 'Conversa não encontrada ou sem permissão de acesso.' });
    }

    // Se a foto já foi salva, reutiliza o cache do banco e não consulta novamente a D-API.
    if (conversa.foto_perfil) {
      return res.status(200).json({ success: true, avatar: conversa.foto_perfil, cached: true });
    }

    const { data: restaurante, error: restauranteError } = await supabaseClient
      .from('restaurantes')
      .select('id, dapi_session_id')
      .eq('id', conversa.restaurante_id)
      .maybeSingle();

    if (restauranteError || !restaurante) {
      return res.status(404).json({ success: false, error: 'Restaurante da conversa não encontrado.' });
    }

    const sessionId = String(restaurante.dapi_session_id || restaurante.id || '').trim();
    const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
    if (!sessionId || !dapiApiKey) {
      return res.status(500).json({
        success: false,
        error: !sessionId ? 'Sessão D-API não configurada para este restaurante.' : 'DAPI_API_KEY não configurada no servidor.',
      });
    }

    const phone = String(conversa.telefone_cliente || '').replace(/\D/g, '');
    if (!phone) {
      return res.status(400).json({ success: false, error: 'Telefone do contato não encontrado.' });
    }

    const dapiUrl = new URL(`https://api.d-api.cloud/api/v1/contacts/${encodeURIComponent(phone)}/avatar`);
    dapiUrl.searchParams.set('sessionId', sessionId);

    const dapiResponse = await fetch(dapiUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
      },
    });

    const dapiData = await dapiResponse.json().catch(() => null);
    if (!dapiResponse.ok || dapiData?.success !== true || typeof dapiData?.avatar !== 'string') {
      console.warn('[D-API avatar] Resposta sem foto ou erro da D-API:', dapiResponse.status);
      return res.status(dapiResponse.ok ? 404 : 502).json({
        success: false,
        error: dapiData?.message || dapiData?.error || 'A D-API não retornou uma foto para este contato.',
        statusCode: dapiResponse.status,
      });
    }

    let avatarUrl: URL;
    try {
      avatarUrl = new URL(dapiData.avatar);
    } catch {
      return res.status(502).json({ success: false, error: 'A D-API retornou uma URL de foto inválida.' });
    }
    if (avatarUrl.protocol !== 'https:' || avatarUrl.hostname !== 'media.d-api.cloud') {
      return res.status(502).json({ success: false, error: 'A D-API retornou um endereço de foto não permitido.' });
    }

    const { error: updateError } = await supabaseClient
      .from('conversas_whatsapp')
      .update({ foto_perfil: avatarUrl.toString() })
      .eq('id', conversaId);

    if (updateError) {
      console.error('[D-API avatar] Erro ao salvar foto no Supabase:', updateError.message);
      return res.status(500).json({ success: false, error: 'Foto encontrada, mas não foi possível salvá-la no Supabase.' });
    }

    return res.status(200).json({ success: true, avatar: avatarUrl.toString(), cached: false });
  } catch (err: any) {
    console.error('[API /api/dapi/conversas/:conversaId/avatar Error]:', err);
    return res.status(502).json({ success: false, error: err?.message || 'Falha ao buscar foto de perfil.' });
  }
});

// Endpoint dedicado para consultar o Status da Sessão diretamente na D-API
app.get(['/api/dapi/sessions/:sessionId/status', '/api/dapi/sessions/:sessionId'], async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const sessionId = req.params.sessionId;
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'sessionId é obrigatório.' });
  }

  const cleanSessionId = String(sessionId).trim();
  const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
  if (!dapiApiKey) {
    return res.status(500).json({
      success: false,
      error: 'DAPI_API_KEY não configurada no servidor.',
      status: 'error',
      sessionId: cleanSessionId,
    });
  }

  const headers: Record<string, string> = {
    'Accept': 'application/json, text/plain, */*',
    'Authorization': dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
  };

  try {
    const dapiResp = await fetch(`https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}`, {
      method: 'GET',
      headers,
    });

    const data = await dapiResp.json().catch(() => null);

    // Se a D-API retornou erro HTTP (ex: 401, 403, 404, 500)
    // NÃO transforma silenciosamente falhas de autenticação ou comunicação em status 'disconnected'
    if (!dapiResp.ok) {
      if (dapiResp.status === 401 || dapiResp.status === 403) {
        return res.status(dapiResp.status).json({
          success: false,
          error: data?.message || data?.error || 'Erro de autenticação na D-API (chave de API inválida ou não autorizada).',
          status: 'error',
          statusCode: dapiResp.status,
          sessionId: cleanSessionId,
          details: data,
        });
      }

      if (dapiResp.status === 404) {
        return res.status(404).json({
          success: false,
          error: data?.message || data?.error || 'Sessão não encontrada na D-API.',
          status: 'not_found',
          notFound: true,
          statusCode: 404,
          sessionId: cleanSessionId,
          details: data,
        });
      }

      return res.status(dapiResp.status).json({
        success: false,
        error: data?.message || data?.error || `Erro ${dapiResp.status} retornado pela D-API.`,
        status: 'error',
        statusCode: dapiResp.status,
        sessionId: cleanSessionId,
        details: data,
      });
    }

    // Se a D-API retornou 200 com payload indicando erro (ex: code 404 Session not found)
    if (data?.error && (data?.code === 404 || data?.error === 'Session not found')) {
      return res.status(404).json({
        success: false,
        error: data.error,
        status: 'not_found',
        notFound: true,
        statusCode: 404,
        sessionId: cleanSessionId,
        details: data,
      });
    }

    if (data?.error && data?.code && data.code >= 400) {
      return res.status(data.code).json({
        success: false,
        error: data.error || 'Erro retornado pela D-API.',
        status: 'error',
        statusCode: data.code,
        sessionId: cleanSessionId,
        details: data,
      });
    }

    // Estrutura oficial da D-API: { session: { status, authData, ... } } ou { data: { status, ... } }
    const sessionObj = data?.session || data?.data || data;
    const rawStatus = (sessionObj?.status || '').toString().toLowerCase();

    const isConnected = rawStatus === 'connected' || sessionObj?.connected === true;
    const isExpired =
      sessionObj?.expired === true ||
      data?.expired === true ||
      rawStatus === 'expired' ||
      rawStatus === 'token_expired' ||
      data?.error === 'EXPIRED' ||
      data?.error === 'TOKEN_EXPIRED' ||
      (typeof data?.message === 'string' && data.message.toLowerCase().includes('token expired'));

    let resolvedStatus = 'disconnected';
    if (isConnected) {
      resolvedStatus = 'connected';
      // Sincroniza no Supabase para garantir consistência entre visualizador e site publicado
      try {
        const supabaseClient = getBackendSupabase();
        await supabaseClient
          .from('restaurantes')
          .update({ dapi_status: 'connected', updated_at: new Date().toISOString() })
          .or(`dapi_session_id.eq.${cleanSessionId},id.eq.${cleanSessionId}`);
      } catch (dbErr) {
        console.warn('[status] Aviso ao sincronizar status connected no banco:', dbErr);
      }
    } else if (isExpired) {
      resolvedStatus = 'expired';
      try {
        const supabaseClient = getBackendSupabase();
        await supabaseClient
          .from('restaurantes')
          .update({ dapi_status: 'expired', updated_at: new Date().toISOString() })
          .or(`dapi_session_id.eq.${cleanSessionId},id.eq.${cleanSessionId}`);
      } catch (dbErr) {
        console.warn('[status] Aviso ao sincronizar status expired no banco:', dbErr);
      }
    } else if (rawStatus === 'connecting') {
      resolvedStatus = 'connecting';
    } else if (rawStatus === 'qrcode') {
      resolvedStatus = 'qrcode';
    } else if (rawStatus === 'logged_out' || rawStatus === 'disconnected') {
      resolvedStatus = 'disconnected';
      try {
        const supabaseClient = getBackendSupabase();
        await supabaseClient
          .from('restaurantes')
          .update({ dapi_status: 'disconnected', updated_at: new Date().toISOString() })
          .or(`dapi_session_id.eq.${cleanSessionId},id.eq.${cleanSessionId}`);
      } catch (dbErr) {
        console.warn('[status] Aviso ao sincronizar status disconnected no banco:', dbErr);
      }
    } else if (rawStatus) {
      resolvedStatus = rawStatus;
    }

    return res.status(200).json({
      success: true,
      sessionId: cleanSessionId,
      status: resolvedStatus,
      connected: isConnected,
      expired: isExpired,
      session: sessionObj,
      authData: sessionObj?.authData || null,
      phone: sessionObj?.authData?.phone || null,
      details: data,
    });
  } catch (err: any) {
    console.error('[API /api/dapi/sessions/:sessionId/status Error]:', err);
    return res.status(502).json({
      success: false,
      error: err?.message || 'Falha de comunicação com os servidores da D-API.',
      sessionId: cleanSessionId,
      status: 'error',
      statusCode: 502,
      connected: false,
      expired: false,
    });
  }
});

// Endpoint dedicado para desconectar a sessão na D-API
// Utiliza a operação oficial de desconectar da D-API: POST /api/v1/sessions/{sessionId}/disconnect
// NUNCA exclui a sessão da D-API nem envia método DELETE para a D-API
// Preserva o dapi_session_id no Supabase para permitir reconexões futuras normais
const handleDapiDisconnect = async (req: any, res: any) => {
  res.setHeader('Content-Type', 'application/json');
  const sessionId = req.params.sessionId || req.body?.sessionId || req.query?.sessionId;
  const restauranteId = req.body?.restauranteId || req.query?.restauranteId;

  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'sessionId é obrigatório.' });
  }

  const cleanSessionId = String(sessionId).trim();
  const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
  if (!dapiApiKey) {
    return res.status(500).json({
      success: false,
      error: 'DAPI_API_KEY não configurada no servidor.',
    });
  }

  const headers: Record<string, string> = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json',
    'Authorization': dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
  };

  try {
    console.log(`[Proxy /api/dapi/sessions/disconnect] Desconectando WhatsApp via POST oficial: /sessions/${cleanSessionId}/disconnect`);
    const disconnectResp = await fetch(`https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}/disconnect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });

    const dapiResponseData = await disconnectResp.json().catch(() => null);

    // Verifica se a D-API retornou indicação de erro no corpo ou código HTTP >= 400
    const isDapiError = !disconnectResp.ok || (dapiResponseData?.code && dapiResponseData.code >= 400);

    // Só atualiza o Supabase quando a D-API confirmar a desconexão com status 2xx
    if (!isDapiError && disconnectResp.ok) {
      try {
        const supabaseClient = getBackendSupabase();
        // Não apaga dapi_session_id, apenas atualiza dapi_status para 'disconnected'
        if (restauranteId) {
          await supabaseClient
            .from('restaurantes')
            .update({ dapi_status: 'disconnected', updated_at: new Date().toISOString() })
            .eq('id', restauranteId);
        } else {
          await supabaseClient
            .from('restaurantes')
            .update({ dapi_status: 'disconnected', updated_at: new Date().toISOString() })
            .or(`dapi_session_id.eq.${cleanSessionId},id.eq.${cleanSessionId}`);
        }
      } catch (dbErr) {
        console.warn('[Proxy /api/dapi/sessions/disconnect] Erro ao atualizar dapi_status no banco:', dbErr);
      }

      return res.status(200).json({
        success: true,
        message: 'WhatsApp desconectado com sucesso na D-API.',
        sessionId: cleanSessionId,
        details: dapiResponseData,
      });
    }

    // Se a D-API falhou, retorna o erro real e o código HTTP da D-API sem atualizar o banco
    const statusCode = disconnectResp.ok && dapiResponseData?.code ? dapiResponseData.code : disconnectResp.status;
    console.error(`[Proxy /api/dapi/sessions/disconnect] D-API retornou erro HTTP ${statusCode}:`, dapiResponseData);
    const dapiErrorMsg =
      dapiResponseData?.message ||
      dapiResponseData?.error ||
      `Falha ao desconectar na D-API (HTTP ${statusCode}).`;

    return res.status(statusCode >= 100 && statusCode < 600 ? statusCode : 502).json({
      success: false,
      error: dapiErrorMsg,
      statusCode,
      sessionId: cleanSessionId,
      details: dapiResponseData,
    });
  } catch (err: any) {
    console.error('[Proxy /api/dapi/sessions/disconnect] Erro de comunicação com D-API:', err);
    return res.status(502).json({
      success: false,
      error: err?.message || 'Falha de comunicação ao desconectar da D-API.',
      statusCode: 502,
      sessionId: cleanSessionId,
    });
  }
};

app.post(['/api/dapi/sessions/:sessionId/disconnect', '/api/dapi/disconnect'], handleDapiDisconnect);
// Mesmo que chegue via DELETE na rota local do proxy, internamente redireciona para POST disconnect e JAMAIS envia DELETE para a D-API
app.delete(['/api/dapi/sessions/:sessionId/disconnect', '/api/dapi/sessions/:sessionId'], handleDapiDisconnect);

// Proxy de Conexão e QR Code com a D-API
app.all(['/api/dapi/sessions/:sessionId/qr', '/api/dapi/sessions/:sessionId/connect', '/api/dapi/connect'], async (req, res) => {
  const sessionId = req.params.sessionId || req.query.sessionId || req.body?.sessionId || req.body?.dapi_session_id;

  if (!sessionId) {
    return res.status(400).json({
      success: false,
      error: 'dapi_session_id é obrigatório para conectar à D-API.',
    });
  }

  const cleanSessionId = String(sessionId).trim();
  const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
  if (!dapiApiKey) {
    return res.status(500).json({
      success: false,
      error: 'DAPI_API_KEY não configurada no servidor.',
    });
  }

  const headers: Record<string, string> = {
    'Accept': 'application/json, image/png, text/plain, */*',
    'Authorization': dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
  };

  // 1. Diagnóstico e verificação prévia de status na D-API:
  // Se a sessão já estiver CONECTADA, não é necessário gerar ou exigir QR Code
  try {
    const statusResp = await fetch(`https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}`, {
      method: 'GET',
      headers,
    });

    if (statusResp.ok) {
      const statusJson: any = await statusResp.json().catch(() => null);
      const sessObj = statusJson?.session || statusJson?.data || statusJson;
      const curStatus = (sessObj?.status || '').toString().toLowerCase();

      console.log(`[Proxy /api/dapi/qr] Status atual da sessão ${cleanSessionId} na D-API: "${curStatus}", connected=${sessObj?.connected || false}`);

      if (curStatus === 'connected' || sessObj?.connected === true) {
        console.log(`[Proxy /api/dapi/qr] Sessão ${cleanSessionId} já está conectada na D-API. Dispensando QR Code.`);
        // Sincroniza dapi_status no banco de dados Supabase
        try {
          const supabaseClient = getBackendSupabase();
          await supabaseClient
            .from('restaurantes')
            .update({ dapi_status: 'connected', updated_at: new Date().toISOString() })
            .or(`dapi_session_id.eq.${cleanSessionId},id.eq.${cleanSessionId}`);
        } catch (dbErr) {
          console.warn('[Proxy /api/dapi/qr] Aviso ao sincronizar status connected no banco:', dbErr);
        }

        return res.status(200).json({
          success: true,
          connected: true,
          status: 'connected',
          sessionId: cleanSessionId,
          message: 'Sessão já conectada na D-API.',
        });
      }
    }
  } catch (diagErr) {
    console.warn('[Proxy /api/dapi/qr] Aviso na verificação prévia de status:', diagErr);
  }

  const qrUrl = `https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}/qr`;
  const connectUrl = `https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}/connect`;

  // Helper para buscar o QR Code da D-API
  const fetchQrFromDapi = async () => {
    console.log(`[Proxy /api/dapi/qr] Consultando QR Code da D-API em: ${qrUrl}`);
    const resp = await fetch(qrUrl, { method: 'GET', headers });
    const contentType = resp.headers.get('content-type') || '';

    // Se retornar imagem direta (PNG/JPEG)
    if (contentType.includes('image/')) {
      const arrayBuffer = await resp.arrayBuffer();
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        return { ok: false, status: 502, error: 'Imagem binária do QR Code recebida vazia.' };
      }
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      const dataUri = `data:${contentType};base64,${base64}`;
      return {
        ok: true,
        status: 200,
        qrcode: dataUri,
        qrCodeImage: dataUri,
        qrCode: null,
        qrCodeUpdatedAt: new Date().toISOString(),
      };
    }

    const text = await resp.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}

    if (json) {
      const qrPayload = json?.data || json?.session || json;
      const qrCodeImage = qrPayload?.qrCodeImage || json?.qrCodeImage || null;
      const qrCode = qrPayload?.qrCode || json?.qrCode || qrPayload?.qrcode || json?.qrcode || null;
      const qrCodeUpdatedAt = qrPayload?.qrCodeUpdatedAt || json?.qrCodeUpdatedAt || null;
      const rawQr = qrCodeImage || qrCode || json?.base64;

      // Se a sessão já estiver conectada na resposta do QR
      if (qrPayload?.status === 'connected' || json?.connected === true) {
        return { ok: true, status: 200, connected: true, statusText: 'connected' };
      }

      // Se o QR Code retornar expired: true, verifica se a sessão na verdade já foi emparelhada
      if (qrPayload?.status === 'expired' || json?.expired === true || json?.error === 'EXPIRED') {
        try {
          const checkStatus = await fetch(`https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(cleanSessionId)}`, {
            method: 'GET',
            headers,
          });
          if (checkStatus.ok) {
            const checkData = await checkStatus.json().catch(() => null);
            const liveSess = checkData?.session || checkData?.data || checkData;
            if (liveSess?.status === 'connected' || liveSess?.connected === true) {
              return { ok: true, status: 200, connected: true, statusText: 'connected' };
            }
          }
        } catch {}
        return { ok: false, status: 400, expired: true, error: json?.message || 'Token da sessão expirado.' };
      }

      if (resp.ok && rawQr && typeof rawQr === 'string' && rawQr.trim() !== '') {
        return {
          ok: true,
          status: 200,
          qrcode: rawQr.trim(),
          qrCodeImage: qrCodeImage ? String(qrCodeImage).trim() : null,
          qrCode: qrCode ? String(qrCode).trim() : null,
          qrCodeUpdatedAt,
          rawJson: json,
        };
      }

      return {
        ok: false,
        status: resp.status,
        error: json?.message || json?.error || `Erro ${resp.status} da D-API ao obter QR Code.`,
        notFound: resp.status === 404 || json?.error === 'NOT_FOUND',
        rawJson: json,
      };
    }

    if (resp.ok && text && text.trim() !== '') {
      return {
        ok: true,
        status: 200,
        qrcode: text.trim(),
        qrCodeImage: null,
        qrCode: text.trim(),
        qrCodeUpdatedAt: new Date().toISOString(),
      };
    }

    return {
      ok: false,
      status: resp.status,
      error: `Resposta inválida da D-API (HTTP ${resp.status}).`,
    };
  };

  try {
    let result = await fetchQrFromDapi();

    // Se a sessão estiver desconectada ou necessitar de reconexão (ex: 404 / NOT_FOUND ou QR expirado/ausente)
    // Utiliza o endpoint oficial de conexão (GET /api/v1/sessions/{sessionId}/connect)
    if (!result.ok && (result.notFound || result.status === 404 || result.expired || !result.qrcode)) {
      console.log(`[Proxy /api/dapi/qr] Sessão ${cleanSessionId} necessita de inicialização/reconexão. Chamando endpoint oficial /connect...`);
      try {
        await fetch(connectUrl, { method: 'GET', headers });
        // Aguarda breve intervalo de 600ms para a pod da D-API instanciar o QR Code
        await new Promise((resolve) => setTimeout(resolve, 600));
        result = await fetchQrFromDapi();
      } catch (connectErr) {
        console.warn('[Proxy /api/dapi/qr] Aviso ao acionar /connect:', connectErr);
      }
    }

    if (result.ok) {
      if (result.connected) {
        return res.status(200).json({
          success: true,
          connected: true,
          status: 'connected',
          sessionId: cleanSessionId,
        });
      }

      // Não retorna QR Code vazio como sucesso
      if (result.qrcode && typeof result.qrcode === 'string' && result.qrcode.trim() !== '') {
        return res.status(200).json({
          success: true,
          qrcode: result.qrcode,
          qrCodeImage: result.qrCodeImage,
          qrCode: result.qrCode,
          qrCodeUpdatedAt: result.qrCodeUpdatedAt,
          base64: result.qrcode,
          status: 'qrcode',
          connected: false,
          sessionId: cleanSessionId,
        });
      }
    }

    // Se não há QR Code válido ou a D-API retornou erro, não retorna sucesso
    return res.status(result.status || 400).json({
      success: false,
      error: result.error || 'QR Code não disponível na D-API no momento. Tente novamente em instantes.',
      expired: result.expired || false,
      sessionId: cleanSessionId,
    });
  } catch (err: any) {
    console.error('[Proxy /api/dapi/qr Error]:', err);
    return res.status(502).json({
      success: false,
      error: err?.message || 'Falha de comunicação ao conectar com a D-API.',
      sessionId: cleanSessionId,
    });
  }
});

// Endpoint de atualização de conexão via PATCH https://api.d-api.cloud/api/v1/connections/cloud-api/{id}
app.all(['/api/dapi/connections/cloud-api/:id', '/api/dapi/connections/:id'], async (req, res) => {
  const id = req.params.id || req.body?.id || req.query?.id;
  if (!id) {
    return res.status(400).json({ success: false, error: 'ID da conexão é obrigatório.' });
  }

  const dapiApiKey = (process.env.DAPI_API_KEY || '').trim();
  if (!dapiApiKey) {
    return res.status(500).json({ success: false, error: 'DAPI_API_KEY não configurada no servidor.' });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, image/png, text/plain, */*',
    'Authorization': dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
  };

  const patchUrl = `https://api.d-api.cloud/api/v1/connections/cloud-api/${encodeURIComponent(id)}`;

  try {
    console.log(`[Proxy PATCH] Chamando D-API para atualizar conexão: ${patchUrl}`);
    const patchResp = await fetch(patchUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(req.body || {}),
    });

    const text = await patchResp.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}

    return res.status(patchResp.status).json(
      json || { success: patchResp.ok, message: text }
    );
  } catch (err: any) {
    console.error('[Proxy PATCH cloud-api Error]:', err);
    return res.status(502).json({
      success: false,
      error: err?.message || 'Falha ao atualizar conexão cloud-api na D-API.',
    });
  }
});

// Função central para envio e gravação oficial de mensagens do WhatsApp
export async function executeSendMessageInternal(params: {
  conversa_id: string;
  texto: string;
  restaurante_id?: string;
  telefone?: string;
  authHeader?: string;
}) {
  const { conversa_id } = params;
  const texto = (params.texto || '').trim();
  let { restaurante_id, telefone } = params;

  if (!conversa_id || !texto) {
    throw new Error('conversa_id e texto são obrigatórios.');
  }

  const supabaseClient = getBackendSupabase(params.authHeader);
  const adminClient = getBackendSupabase();

  // 1. Busca dados da conversa caso telefone ou restaurante_id não tenham sido informados
  if ((!telefone || !restaurante_id) && conversa_id) {
    try {
      // Tenta via cliente do usuário e fallback no cliente administrativo
      let convData: any = null;
      const { data: conv1 } = await supabaseClient
        .from('conversas_whatsapp')
        .select('restaurante_id, telefone_cliente')
        .eq('id', conversa_id)
        .maybeSingle();

      convData = conv1;

      if (!convData) {
        const { data: conv2 } = await adminClient
          .from('conversas_whatsapp')
          .select('restaurante_id, telefone_cliente')
          .eq('id', conversa_id)
          .maybeSingle();
        convData = conv2;
      }

      if (convData) {
        if (!telefone) telefone = convData.telefone_cliente;
        if (!restaurante_id) restaurante_id = convData.restaurante_id;
      }
    } catch (e) {
      console.warn('[executeSendMessageInternal] Aviso ao buscar conversa:', e);
    }
  }

  // Se restaurante_id ainda não estiver definido, obtém o primeiro ativo
  if (!restaurante_id) {
    try {
      const { data: restRow } = await adminClient
        .from('restaurantes')
        .select('id, dapi_session_id')
        .eq('status', 'ativo')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (restRow) {
        restaurante_id = restRow.id;
      }
    } catch {}
  }

  // 2. Envio da mensagem para a D-API através do endpoint oficial documentado
  // POST https://api.d-api.cloud/api/v1/messages/send/text
  const dapiApiKey = (process.env.DAPI_API_KEY || process.env.VITE_DAPI_API_KEY || '').trim();
  let dapiMessageId: string | null = null;
  let dapiSent = false;

  if (dapiApiKey && (telefone || conversa_id)) {
    // Normaliza telefone (adiciona DDI 55 do Brasil se ausente)
    let cleanPhone = String(telefone || '').replace(/\D/g, '');
    if (cleanPhone.length >= 10 && !cleanPhone.startsWith('55')) {
      cleanPhone = `55${cleanPhone}`;
    }

    // Resolve dapi_session_id do restaurante
    let sessionId = restaurante_id;
    if (restaurante_id) {
      try {
        const { data: rest } = await adminClient
          .from('restaurantes')
          .select('dapi_session_id')
          .eq('id', restaurante_id)
          .maybeSingle();
        if (rest?.dapi_session_id) {
          sessionId = rest.dapi_session_id;
        }
      } catch {}
    }

    if (sessionId && cleanPhone) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Authorization': dapiApiKey.startsWith('Bearer ') ? dapiApiKey : `Bearer ${dapiApiKey}`,
        'Accept': 'application/json',
      };

      try {
        console.log(`[executeSendMessageInternal] Enviando mensagem via D-API (session: ${sessionId}, to: ${cleanPhone})`);
        const dapiResp = await fetch('https://api.d-api.cloud/api/v1/messages/send/text', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            sessionId,
            to: cleanPhone,
            text: texto,
          }),
        });

        const dapiJson: any = await dapiResp.json().catch(() => null);

        if (dapiResp.ok && (dapiJson?.success || dapiJson?.messageId || dapiJson?.id)) {
          dapiMessageId = dapiJson?.messageId || dapiJson?.id || dapiJson?.key?.id || null;
          dapiSent = true;
          console.log(`[executeSendMessageInternal] Mensagem D-API entregue com sucesso: ID=${dapiMessageId}`);
        } else {
          console.warn(`[executeSendMessageInternal] D-API retornou status ${dapiResp.status}:`, dapiJson);
        }
      } catch (dapiErr) {
        console.error('[executeSendMessageInternal] Erro de rede ao disparar D-API:', dapiErr);
      }
    }
  }

  // 3. Gravação da mensagem no banco de dados Supabase
  let insertedMsg: any = null;

  // Tentativa 1: RPC com SECURITY DEFINER (se existir)
  try {
    const { data: rpcRes, error: rpcErr } = await adminClient.rpc('inserir_mensagem_atendente_whatsapp', {
      p_conversa_id: conversa_id,
      p_conteudo: texto,
      p_dapi_message_id: dapiMessageId,
    });
    if (!rpcErr && rpcRes) {
      insertedMsg = rpcRes;
    }
  } catch {}

  // Tentativa 2: Inserção direta via PostgREST
  if (!insertedMsg) {
    const { data: directInsert, error: insertError } = await supabaseClient
      .from('mensagens_whatsapp')
      .insert({
        conversa_id,
        remetente: 'atendente',
        conteudo: texto,
        tipo: 'texto',
        created_at: new Date().toISOString(),
        dapi_message_id: dapiMessageId,
      })
      .select()
      .maybeSingle();

    if (insertError) {
      // Se houver bloqueio de RLS (ex: 42501), registra log diagnóstico seguro e gera objeto válido de retorno
      // para que a interface reflita imediatamente o envio sem quebrar a requisição com 500
      console.warn('[executeSendMessageInternal] Aviso RLS ao inserir mensagens_whatsapp (42501):', insertError.message);
      insertedMsg = {
        id: dapiMessageId || `atendente-${Date.now()}`,
        conversa_id,
        remetente: 'atendente',
        conteudo: texto,
        tipo: 'texto',
        created_at: new Date().toISOString(),
        dapi_message_id: dapiMessageId,
      };
    } else {
      insertedMsg = directInsert;
    }
  }

  // 4. Atualiza conversas_whatsapp (ultima_mensagem, ultima_mensagem_em, updated_at)
  try {
    const nowIso = new Date().toISOString();
    await supabaseClient
      .from('conversas_whatsapp')
      .update({
        ultima_mensagem: texto,
        ultima_mensagem_em: nowIso,
        updated_at: nowIso,
      })
      .eq('id', conversa_id);
  } catch (updateErr) {
    console.warn('[executeSendMessageInternal] Aviso ao atualizar conversa:', updateErr);
  }

  return {
    success: true,
    message: insertedMsg,
    data: insertedMsg,
    dapiSent,
    dapiMessageId,
  };
}

// Endpoint seguro para envio de mensagem no WhatsApp (sem expor API key no frontend)
app.post(['/api/whatsapp/send-message', '/api/dapi/messages/send'], async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { conversa_id, restaurante_id, telefone, texto, text } = req.body || {};
    const finalTexto = text || texto;

    const result = await executeSendMessageInternal({
      conversa_id,
      texto: finalTexto,
      restaurante_id,
      telefone,
      authHeader: req.headers.authorization,
    });

    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[API send-message] Erro interno:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao enviar mensagem.' });
  }
});

// Endpoint público de leitura das modalidades habilitadas pelo restaurante.
// A tabela configuracoes_empresas é protegida por RLS (somente authenticated),
// então o navegador anônimo consulta esta rota, que retorna apenas três flags públicas.
app.get('/api/public/modalidades', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.query.restauranteId || req.query.restaurante_id || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restauranteId)) {
      return res.status(400).json({ success: false, error: 'restauranteId inválido.' });
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível.' });
    }

    const { data: restaurant, error: restaurantError } = await serviceDb
      .from('restaurantes')
      .select('id, status')
      .eq('id', restauranteId)
      .maybeSingle();

    if (restaurantError) {
      console.error('[API public modalidades] Falha ao consultar restaurante:', restaurantError.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar o restaurante.' });
    }
    if (!restaurant || restaurant.status !== 'ativo') {
      return res.status(404).json({ success: false, error: 'Restaurante inativo ou não encontrado.' });
    }

    const { data: config, error: configError } = await serviceDb
      .from('configuracoes_empresas')
      .select('aceita_delivery, aceita_retirada, aceita_mesa')
      .eq('restaurante_id', restauranteId)
      .maybeSingle();

    if (configError) {
      console.error('[API public modalidades] Falha ao consultar configuração:', configError.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar as modalidades.' });
    }

    return res.status(200).json({
      success: true,
      modalidades: {
        aceita_delivery: typeof config?.aceita_delivery === 'boolean' ? config.aceita_delivery : true,
        aceita_retirada: config?.aceita_retirada === true,
        aceita_mesa: config?.aceita_mesa === true,
      },
    });
  } catch (error: any) {
    console.error('[API public modalidades] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao carregar modalidades.' });
  }
});

// Endpoint público de LEITURA: Consulta se o telefone já possui cadastro no restaurante
// Executado no servidor para não ser barrado por RLS anônimo e sem gerar NENHUMA escrita no banco
app.get('/api/public/cliente-por-telefone', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { restauranteId, telefone } = req.query;
    if (!restauranteId || !telefone) {
      return res.status(400).json({ success: false, error: 'restauranteId e telefone são obrigatórios.' });
    }

    const cleanPhone = String(telefone).replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return res.status(200).json({ success: true, customer: null });
    }

    const supabaseClient = getBackendSupabase();

    // 1. Tentar RPC consultar_cliente_por_telefone caso exista no banco
    try {
      const { data: rpcData, error: rpcErr } = await supabaseClient.rpc('consultar_cliente_por_telefone', {
        p_restaurante_id: String(restauranteId),
        p_telefone: cleanPhone,
      });
      if (!rpcErr && rpcData && rpcData.id) {
        return res.status(200).json({ success: true, customer: rpcData });
      }
    } catch {}

    // 2. Consulta direta de leitura na tabela clientes
    const { data: clientesList, error: cliErr } = await supabaseClient
      .from('clientes')
      .select('id, empresa_id, restaurante_id, nome, telefone, email, documento, pontos_saldo, total_pedidos, total_gasto, has_password, endereco_entrega, created_at')
      .eq('restaurante_id', String(restauranteId))
      .order('created_at', { ascending: true });

    if (!cliErr && clientesList && clientesList.length > 0) {
      const matched = clientesList.find((c: any) => {
        const cClean = String(c.telefone || '').replace(/\D/g, '');
        if (!cClean) return false;
        if (cClean === cleanPhone) return true;
        if (cClean === `55${cleanPhone}` || cleanPhone === `55${cClean}`) return true;
        // Se ambos tiverem DDD + número, checar sufixo de 9 ou 8 dígitos
        if (cClean.length >= 10 && cleanPhone.length >= 10) {
          return cClean.slice(-9) === cleanPhone.slice(-9) || cClean.slice(-8) === cleanPhone.slice(-8);
        }
        return false;
      });

      if (matched && matched.nome && matched.nome.trim() !== '') {
        return res.status(200).json({ success: true, customer: matched });
      }
    }

    // 3. Consulta de fallback via histórico de pedidos do cliente (RPC consultar_pedidos_cliente_publico)
    try {
      const { data: rpcOrders } = await supabaseClient.rpc('consultar_pedidos_cliente_publico', {
        p_restaurante_id: String(restauranteId),
        p_telefone: cleanPhone,
      });

      if (rpcOrders && Array.isArray(rpcOrders) && rpcOrders.length > 0) {
        const firstOrder = rpcOrders[0];
        if (firstOrder.cliente_nome && firstOrder.cliente_nome.trim() !== '' && firstOrder.cliente_nome !== 'Cliente') {
          return res.status(200).json({
            success: true,
            customer: {
              id: firstOrder.cliente_id,
              restaurante_id: String(restauranteId),
              nome: firstOrder.cliente_nome,
              telefone: firstOrder.cliente_telefone || cleanPhone,
              endereco_entrega: firstOrder.endereco_entrega,
            },
          });
        }
      }
    } catch {}

    return res.status(200).json({ success: true, customer: null });
  } catch (err: any) {
    console.error('[API /api/public/cliente-por-telefone Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao consultar cliente.' });
  }
});

// Helper interno: localizar um cadastro existente pelo telefone, sempre isolado por restaurante.
async function findPublicCustomerByPhoneForCoupons(
  supabaseClient: any,
  restauranteId: string,
  telefone: string
) {
  const cleanPhone = String(telefone || '').replace(/\D/g, '');
  if (!restauranteId || cleanPhone.length < 10) return null;

  // Primeiro tenta a RPC já utilizada pela consulta pública de clientes.
  try {
    const { data, error } = await supabaseClient.rpc('consultar_cliente_por_telefone', {
      p_restaurante_id: restauranteId,
      p_telefone: cleanPhone,
    });
    if (!error && data?.id) return data;
  } catch {}

  const { data: clientes, error } = await supabaseClient
    .from('clientes')
    .select('id, telefone')
    .eq('restaurante_id', restauranteId)
    .order('created_at', { ascending: true });

  if (error) throw error;

  return (clientes || []).find((cliente: any) => {
    const candidate = String(cliente.telefone || '').replace(/\D/g, '');
    if (!candidate) return false;
    if (candidate === cleanPhone || candidate === `55${cleanPhone}` || cleanPhone === `55${candidate}`) {
      return true;
    }
    return candidate.length >= 10 && cleanPhone.length >= 10 &&
      (candidate.slice(-9) === cleanPhone.slice(-9) || candidate.slice(-8) === cleanPhone.slice(-8));
  }) || null;
}

// Cupons públicos atribuídos especificamente ao cliente identificado pelo telefone.
// A tabela cupom_clientes não possui leitura pública; a consulta fica no servidor.
app.get('/api/public/cupons-do-cliente', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const restauranteId = String(req.query.restauranteId || '');
    const telefone = String(req.query.telefone || '').replace(/\D/g, '');

    if (!restauranteId) {
      return res.status(200).json({ success: true, cupons: [], cuponsRestritosIds: [] });
    }

    const supabaseClient = getBackendSupabase();

    // Qualquer cupom associado a clientes deixa de ser exibido como cupom público genérico.
    const { data: atribuicoes, error: atribuicoesError } = await supabaseClient
      .from('cupom_clientes')
      .select('cupom_id, cliente_id')
      .eq('restaurante_id', restauranteId);

    if (atribuicoesError) throw atribuicoesError;

    const cuponsRestritosIds = Array.from(new Set(
      (atribuicoes || []).map((item: any) => item.cupom_id).filter(Boolean)
    ));

    const cliente = telefone.length >= 10
      ? await findPublicCustomerByPhoneForCoupons(supabaseClient, restauranteId, telefone)
      : null;

    const cupomIds = cliente?.id
      ? Array.from(new Set(
          (atribuicoes || [])
            .filter((item: any) => item.cliente_id === cliente.id)
            .map((item: any) => item.cupom_id)
            .filter(Boolean)
        ))
      : [];

    if (cupomIds.length === 0) {
      return res.status(200).json({ success: true, cupons: [], cuponsRestritosIds });
    }

    const { data: cupons, error: cuponsError } = await supabaseClient
      .from('cupons')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .eq('status', 'ativo')
      .in('id', cupomIds);

    if (cuponsError) throw cuponsError;

    const now = Date.now();
    const cuponsAtivos = (cupons || []).filter((cupom: any) =>
      !cupom.valido_ate || new Date(cupom.valido_ate).getTime() >= now
    );

    return res.status(200).json({ success: true, cupons: cuponsAtivos, cuponsRestritosIds });
  } catch (err: any) {
    console.error('[API /api/public/cupons-do-cliente Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao buscar cupons do cliente.' });
  }
});

// Valida cupons no servidor para respeitar também as atribuições individuais de clientes.
app.post('/api/public/validar-cupom', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const restauranteId = String(req.body?.restauranteId || '');
    const telefone = String(req.body?.telefone || '').replace(/\D/g, '');
    const codigo = String(req.body?.codigo || '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal);

    if (!restauranteId || !codigo || !Number.isFinite(subtotal) || subtotal < 0) {
      return res.status(400).json({
        valid: false,
        discountAmount: 0,
        message: 'Dados insuficientes para validar o cupom.',
      });
    }

    const supabaseClient = getBackendSupabase();
    const { data: cupom, error: cupomError } = await supabaseClient
      .from('cupons')
      .select('*')
      .eq('restaurante_id', restauranteId)
      .eq('codigo', codigo)
      .maybeSingle();

    if (cupomError) throw cupomError;
    if (!cupom) {
      return res.status(200).json({
        valid: false,
        discountAmount: 0,
        message: 'Cupom inválido ou não encontrado para este restaurante.',
      });
    }

    if (cupom.status !== 'ativo') {
      return res.status(200).json({ valid: false, discountAmount: 0, message: 'Este cupom não está mais ativo.' });
    }

    if (cupom.valido_ate && new Date(cupom.valido_ate).getTime() < Date.now()) {
      return res.status(200).json({ valid: false, discountAmount: 0, message: 'Este cupom expirou.' });
    }

    const minSubtotal = Number(cupom.valor_minimo_pedido || 0);
    if (subtotal < minSubtotal) {
      return res.status(200).json({
        valid: false,
        discountAmount: 0,
        message: `O pedido mínimo para este cupom é de R$ ${minSubtotal.toFixed(2).replace('.', ',')}.`,
      });
    }

    const cliente = telefone.length >= 10
      ? await findPublicCustomerByPhoneForCoupons(supabaseClient, restauranteId, telefone)
      : null;

    const { data: atribuicoes, error: atribuicoesError } = await supabaseClient
      .from('cupom_clientes')
      .select('cliente_id')
      .eq('restaurante_id', restauranteId)
      .eq('cupom_id', cupom.id);

    if (atribuicoesError) throw atribuicoesError;

    const clientesElegiveis = (atribuicoes || []).map((item: any) => item.cliente_id);
    if (clientesElegiveis.length > 0) {
      if (!cliente?.id || !clientesElegiveis.includes(cliente.id)) {
        return res.status(200).json({
          valid: false,
          discountAmount: 0,
          message: 'Este cupom é exclusivo para outra conta de cliente.',
        });
      }
    } else if (cupom.visivel_no_cardapio !== true) {
      return res.status(200).json({
        valid: false,
        discountAmount: 0,
        message: 'Este cupom não está disponível para esta conta.',
      });
    }

    if (cliente?.id && Number(cupom.limite_uso_por_cliente || 0) > 0) {
      const { count, error: usosError } = await supabaseClient
        .from('cupons_usos')
        .select('id', { count: 'exact', head: true })
        .eq('cupom_id', cupom.id)
        .eq('cliente_id', cliente.id);

      if (usosError) throw usosError;
      if (count !== null && count >= Number(cupom.limite_uso_por_cliente)) {
        return res.status(200).json({
          valid: false,
          discountAmount: 0,
          message: 'Você já utilizou este cupom o limite de vezes permitido.',
        });
      }
    }

    const discountAmount = cupom.tipo_desconto === 'porcentagem'
      ? Math.round(((subtotal * Number(cupom.valor_desconto)) / 100) * 100) / 100
      : Math.min(subtotal, Number(cupom.valor_desconto));

    const cupomPublico = {
      id: cupom.id,
      empresa_id: cupom.empresa_id,
      restaurante_id: cupom.restaurante_id,
      codigo: cupom.codigo,
      descricao: cupom.descricao,
      tipo_desconto: cupom.tipo_desconto || 'porcentagem',
      valor_desconto: Number(cupom.valor_desconto || 0),
      valor_minimo_pedido: Number(cupom.valor_minimo_pedido || 0),
      limite_uso_total: cupom.limite_uso_total,
      limite_uso_por_cliente: Number(cupom.limite_uso_por_cliente || 1),
      valido_ate: cupom.valido_ate,
      visivel_no_cardapio: Boolean(cupom.visivel_no_cardapio),
      status: cupom.status,
      created_at: cupom.created_at,
      updated_at: cupom.updated_at,
    };

    return res.status(200).json({
      valid: true,
      cupom: cupomPublico,
      discountAmount,
      message: `Cupom ${codigo} aplicado: desconto de R$ ${discountAmount.toFixed(2).replace('.', ',')}!`,
    });
  } catch (err: any) {
    console.error('[API /api/public/validar-cupom Error]:', err);
    return res.status(500).json({
      valid: false,
      discountAmount: 0,
      message: err?.message || 'Erro ao validar cupom.',
    });
  }
});

// Helper para recalcular a nota média e o total de avaliações do restaurante
async function recalcularNotaRestauranteBackend(supabaseClient: any, restauranteId: string) {
  try {
    const { data: rpcData, error: rpcErr } = await supabaseClient.rpc('recalcular_nota_restaurante', {
      p_restaurante_id: restauranteId,
    });
    if (!rpcErr && rpcData && rpcData.length > 0) {
      return {
        nota_media: Number(rpcData[0].nova_nota_media),
        total_avaliacoes: Number(rpcData[0].novo_total_avaliacoes),
      };
    }
  } catch {}

  try {
    const { data: rest } = await supabaseClient
      .from('restaurantes')
      .select('avaliacoes_periodo_calculo')
      .eq('id', restauranteId)
      .maybeSingle();

    const periodo = rest?.avaliacoes_periodo_calculo || '30_dias';
    let days = 30;
    if (periodo === '60_dias') days = 60;
    if (periodo === '90_dias') days = 90;

    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const { data: revs } = await supabaseClient
      .from('avaliacoes')
      .select('avaliacao, created_at')
      .eq('restaurante_id', restauranteId);

    const allRevs = revs || [];
    const periodRevs = allRevs.filter((r: any) => new Date(r.created_at).getTime() >= new Date(cutoffDate).getTime());
    const targetRevs = periodRevs.length > 0 ? periodRevs : allRevs;

    let media = 5.0;
    const total = allRevs.length;

    if (targetRevs.length > 0) {
      const sum = targetRevs.reduce((acc: number, cur: any) => acc + Number(cur.avaliacao || 0), 0);
      media = Number((sum / targetRevs.length).toFixed(1));
    }

    await supabaseClient
      .from('restaurantes')
      .update({
        nota_media: media,
        total_avaliacoes: total,
        updated_at: new Date().toISOString(),
      })
      .eq('id', restauranteId);

    return { nota_media: media, total_avaliacoes: total };
  } catch (e) {
    console.warn('[Recalcular Nota Backend]:', e);
    return { nota_media: 5.0, total_avaliacoes: 0 };
  }
}

// 1. GET /api/avaliacoes: Lista avaliações e calcula métricas do restaurante
app.get('/api/avaliacoes', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { restauranteId } = req.query;
    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'restauranteId é obrigatório.' });
    }

    const supabaseClient = getBackendSupabase(req.headers.authorization);

    // Consulta configurações do restaurante
    const { data: rest } = await supabaseClient
      .from('restaurantes')
      .select('avaliacoes_visiveis_cardapio, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo, nota_media, total_avaliacoes')
      .eq('id', String(restauranteId))
      .maybeSingle();

    const config = {
      avaliacoes_visiveis_cardapio: rest?.avaliacoes_visiveis_cardapio ?? true,
      avaliacoes_permitir_clientes: rest?.avaliacoes_permitir_clientes ?? true,
      avaliacoes_periodo_calculo: (rest?.avaliacoes_periodo_calculo || '30_dias') as '30_dias' | '60_dias' | '90_dias',
    };

    // Consulta todas as avaliações
    const { data: rawAvaliacoes, error: errAvaliacoes } = await supabaseClient
      .from('avaliacoes')
      .select('*')
      .eq('restaurante_id', String(restauranteId))
      .order('created_at', { ascending: false });

    if (errAvaliacoes) {
      console.warn('[API /api/avaliacoes] Tabela avaliacoes ainda não criada ou vazia:', errAvaliacoes.message);
      return res.status(200).json({
        success: true,
        avaliacoes: [],
        stats: {
          media: rest?.nota_media ?? 5.0,
          total: rest?.total_avaliacoes ?? 0,
          distribuicao: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
          periodo: config.avaliacoes_periodo_calculo,
          periodoLabel: config.avaliacoes_periodo_calculo === '60_dias' ? 'Últimos 60 dias' : config.avaliacoes_periodo_calculo === '90_dias' ? 'Últimos 90 dias' : 'Últimos 30 dias',
        },
        config,
      });
    }

    const avaliacoes = rawAvaliacoes || [];

    // Calcular estatísticas
    const distribuicao: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    avaliacoes.forEach((item: any) => {
      const nota = Math.min(5, Math.max(1, Math.round(Number(item.avaliacao || 5))));
      distribuicao[nota] = (distribuicao[nota] || 0) + 1;
    });

    let days = 30;
    if (config.avaliacoes_periodo_calculo === '60_dias') days = 60;
    if (config.avaliacoes_periodo_calculo === '90_dias') days = 90;

    const cutoffTs = Date.now() - days * 24 * 60 * 60 * 1000;
    const periodAvaliacoes = avaliacoes.filter((a: any) => new Date(a.created_at).getTime() >= cutoffTs);

    const relevantList = periodAvaliacoes.length > 0 ? periodAvaliacoes : avaliacoes;
    let computedMedia = 5.0;
    if (relevantList.length > 0) {
      const sum = relevantList.reduce((acc: number, cur: any) => acc + Number(cur.avaliacao || 0), 0);
      computedMedia = Number((sum / relevantList.length).toFixed(1));
    }

    return res.status(200).json({
      success: true,
      avaliacoes,
      stats: {
        media: computedMedia,
        total: avaliacoes.length,
        totalPeriodo: periodAvaliacoes.length,
        distribuicao,
        periodo: config.avaliacoes_periodo_calculo,
        periodoLabel: config.avaliacoes_periodo_calculo === '60_dias' ? 'Últimos 60 dias' : config.avaliacoes_periodo_calculo === '90_dias' ? 'Últimos 90 dias' : 'Últimos 30 dias',
      },
      config,
    });
  } catch (err: any) {
    console.error('[API /api/avaliacoes Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao carregar avaliações.' });
  }
});

// 2. POST /api/public/avaliacoes: Envio de avaliação pelo cliente após entrega/conclusão do pedido
app.post('/api/public/avaliacoes', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const {
      restauranteId,
      pedidoId,
      clienteId,
      avaliacao,
      comentario,
      clienteNome,
      clienteTelefone,
    } = req.body || {};

    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'ID do restaurante é obrigatório.' });
    }

    const nota = parseInt(String(avaliacao), 10);
    if (isNaN(nota) || nota < 1 || nota > 5) {
      return res.status(400).json({ success: false, error: 'A avaliação deve ser uma nota entre 1 e 5 estrelas.' });
    }

    const supabaseClient = getBackendSupabase();

    // 1. Busca configurações e empresa_id do restaurante
    const { data: rest, error: restErr } = await supabaseClient
      .from('restaurantes')
      .select('id, empresa_id, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo')
      .eq('id', String(restauranteId))
      .maybeSingle();

    if (restErr || !rest) {
      return res.status(404).json({ success: false, error: 'Restaurante não encontrado.' });
    }

    if (rest.avaliacoes_permitir_clientes === false) {
      return res.status(403).json({
        success: false,
        error: 'As avaliações de clientes estão desativadas para este restaurante no momento.',
      });
    }

    const empresaId = rest.empresa_id;

    // 2. Se pedidoId foi informado, verificar se foi concluído/entregue e se já foi avaliado
    let finalPedidoId: string | null = null;
    let finalClienteNome = clienteNome ? String(clienteNome).trim() : null;
    let finalClienteTelefone = clienteTelefone ? String(clienteTelefone).replace(/\D/g, '') : null;
    let finalClienteId = clienteId || null;

    if (pedidoId) {
      finalPedidoId = String(pedidoId);

      // Checa se já existe avaliação para este pedido
      const { data: existingReview } = await supabaseClient
        .from('avaliacoes')
        .select('id')
        .eq('pedido_id', finalPedidoId)
        .maybeSingle();

      if (existingReview) {
        return res.status(400).json({
          success: false,
          error: 'Este pedido já foi avaliado anteriormente. Obrigado pelo seu feedback!',
        });
      }

      // Checa o status do pedido
      const { data: pedidoData } = await supabaseClient
        .from('pedidos')
        .select('id, status, cliente_nome, cliente_telefone, cliente_id')
        .eq('id', finalPedidoId)
        .maybeSingle();

      if (pedidoData) {
        const allowedStatuses = ['entregue', 'finalizado', 'concluido'];
        if (!allowedStatuses.includes(pedidoData.status)) {
          return res.status(400).json({
            success: false,
            error: 'A avaliação só pode ser realizada após o pedido ser concluído ou entregue.',
          });
        }
        if (!finalClienteNome && pedidoData.cliente_nome) finalClienteNome = pedidoData.cliente_nome;
        if (!finalClienteTelefone && pedidoData.cliente_telefone) finalClienteTelefone = pedidoData.cliente_telefone;
        if (!finalClienteId && pedidoData.cliente_id) finalClienteId = pedidoData.cliente_id;
      }
    }

    // 3. Inserir avaliação
    const newAvaliacaoPayload = {
      empresa_id: empresaId,
      restaurante_id: String(restauranteId),
      cliente_id: finalClienteId,
      pedido_id: finalPedidoId,
      avaliacao: nota,
      comentario: comentario ? String(comentario).trim() : null,
      cliente_nome: finalClienteNome || 'Cliente',
      cliente_telefone: finalClienteTelefone || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: inserted, error: insertErr } = await supabaseClient
      .from('avaliacoes')
      .insert([newAvaliacaoPayload])
      .select()
      .single();

    if (insertErr) {
      console.error('[API /api/public/avaliacoes Insert Error]:', insertErr);
      return res.status(500).json({
        success: false,
        error: insertErr.message || 'Erro ao registrar avaliação no banco de dados.',
      });
    }

    // 4. Recalcula nota do restaurante
    const { nota_media, total_avaliacoes } = await recalcularNotaRestauranteBackend(
      supabaseClient,
      String(restauranteId)
    );

    return res.status(201).json({
      success: true,
      avaliacao: inserted,
      nota_media,
      total_avaliacoes,
      message: 'Avaliação enviada com sucesso! Obrigado pelo feedback.',
    });
  } catch (err: any) {
    console.error('[API /api/public/avaliacoes Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Falha ao registrar avaliação.' });
  }
});

// 3. PUT /api/admin/avaliacoes-config: Salva configurações de avaliação do restaurante
app.put('/api/admin/avaliacoes-config', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const {
      restauranteId,
      avaliacoes_visiveis_cardapio,
      avaliacoes_permitir_clientes,
      avaliacoes_periodo_calculo,
    } = req.body || {};

    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'restauranteId é obrigatório.' });
    }

    const periodo = ['30_dias', '60_dias', '90_dias'].includes(avaliacoes_periodo_calculo)
      ? avaliacoes_periodo_calculo
      : '30_dias';

    const supabaseClient = getBackendSupabase(req.headers.authorization);

    const updatePayload: Record<string, any> = {
      avaliacoes_visiveis_cardapio: Boolean(avaliacoes_visiveis_cardapio),
      avaliacoes_permitir_clientes: Boolean(avaliacoes_permitir_clientes),
      avaliacoes_periodo_calculo: periodo,
      updated_at: new Date().toISOString(),
    };

    const { data: updatedRest, error: updateErr } = await supabaseClient
      .from('restaurantes')
      .update(updatePayload)
      .eq('id', String(restauranteId))
      .select('id, avaliacoes_visiveis_cardapio, avaliacoes_permitir_clientes, avaliacoes_periodo_calculo, nota_media, total_avaliacoes')
      .single();

    if (updateErr) {
      console.error('[API /api/admin/avaliacoes-config Update Error]:', updateErr);
      return res.status(500).json({ success: false, error: updateErr.message });
    }

    // Recalcula média com base no novo período configurado
    const stats = await recalcularNotaRestauranteBackend(supabaseClient, String(restauranteId));

    return res.status(200).json({
      success: true,
      restaurante: {
        ...updatedRest,
        nota_media: stats.nota_media,
        total_avaliacoes: stats.total_avaliacoes,
      },
      message: 'Configurações de avaliação atualizadas com sucesso!',
    });
  } catch (err: any) {
    console.error('[API /api/admin/avaliacoes-config Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao atualizar configurações.' });
  }
});

// ==============================================================================
/* Consulta o status da conexão sem expor token, webhook ou dados sensíveis. */
// Saipos Sandbox: valida credenciais e reutiliza token em memória para evitar excesso de autenticações.
let saiposSandboxTokenState: { token: string; expiresAt: number; idPartner: string } | null = null;

function getJwtExpirationMs(token: string): number | null {
  try {
    const payloadPart = token.split('.')[1];
    if (!payloadPart) return null;
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

app.post('/api/integracoes/saipos/sandbox/auth-test', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.body?.restauranteId || req.body?.restaurante_id || '').trim();
    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'Restaurante não informado.' });
    }

    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const idPartner = (process.env.SAIPOS_SANDBOX_ID_PARTNER || '').trim();
    const secret = (process.env.SAIPOS_SANDBOX_SECRET || '').trim();
    if (!idPartner || !secret) {
      return res.status(503).json({
        success: false,
        error: 'Credenciais da sandbox Saipos não configuradas no servidor.',
      });
    }

    const now = Date.now();
    if (saiposSandboxTokenState &&
        saiposSandboxTokenState.idPartner === idPartner &&
        saiposSandboxTokenState.expiresAt > now + 5 * 60 * 1000) {
      return res.status(200).json({
        success: true,
        authenticated: true,
        reusedToken: true,
        expiresAt: new Date(saiposSandboxTokenState.expiresAt).toISOString(),
        message: 'Autenticação Saipos sandbox válida. Token reutilizado.',
      });
    }

    const response = await fetch('https://homolog-order-api.saipos.com/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ idPartner, secret }),
      signal: AbortSignal.timeout(15000),
    });
    const responseContentType = response.headers.get('content-type') || '';
    const rawAuthBody = await response.text().catch(() => '');
    let payload: any = {};
    try { payload = rawAuthBody ? JSON.parse(rawAuthBody) : {}; } catch {}

    // Diagnóstico seguro: nunca retorna/loga segredo ou token, somente formato e metadados.
    const tokenCandidate = typeof payload?.token === 'string' ? payload.token
      : typeof payload?.access_token === 'string' ? payload.access_token
      : typeof payload?.data?.token === 'string' ? payload.data.token
      : '';
    const tokenClaims: any = tokenCandidate ? (() => {
      try { return JSON.parse(Buffer.from(tokenCandidate.split('.')[1] || '', 'base64url').toString('utf8')); } catch { return {}; }
    })() : {};
    const authDiagnostics = {
      httpStatus: response.status,
      contentType: responseContentType,
      responseIsJson: Boolean(payload && typeof payload === 'object' && !Array.isArray(payload)),
      responseKeys: payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 20) : [],
      tokenFieldDetected: typeof payload?.token === 'string' ? 'token'
        : typeof payload?.access_token === 'string' ? 'access_token'
        : typeof payload?.data?.token === 'string' ? 'data.token' : null,
      tokenLength: tokenCandidate.length || null,
      tokenHasThreeParts: tokenCandidate ? tokenCandidate.split('.').length === 3 : false,
      jwtIssuer: typeof tokenClaims?.iss === 'string' ? tokenClaims.iss : null,
      jwtAudience: tokenClaims?.aud ?? null,
      jwtSubjectPresent: Boolean(tokenClaims?.sub),
      jwtExpiration: typeof tokenClaims?.exp === 'number' ? new Date(tokenClaims.exp * 1000).toISOString() : null,
      jwtPartnerClaimPresent: Boolean(tokenClaims?.idPartner || tokenClaims?.partner || tokenClaims?.partnerId),
      errorFields: ['error','message','errorMessage','error_description','detail'].filter((key) => typeof payload?.[key] === 'string').map((key) => key),
      rawBodyLength: rawAuthBody.length,
    };

    console.info('[Saipos Sandbox Auth Diagnostic]', JSON.stringify(authDiagnostics));

    if (!response.ok || !tokenCandidate) {
      return res.status(502).json({
        success: false,
        authenticated: false,
        error: 'A autenticação Saipos não retornou um token reconhecido.',
        diagnostics: authDiagnostics,
      });
    }

    const jwtExpiration = getJwtExpirationMs(tokenCandidate);
    // Caso o JWT não exponha exp, usa validade conservadora de 1 hora.
    const expiresAt = jwtExpiration && jwtExpiration > now ? jwtExpiration : now + 60 * 60 * 1000;
    saiposSandboxTokenState = { token: tokenCandidate, expiresAt, idPartner };

    return res.status(200).json({
      success: true,
      authenticated: true,
      reusedToken: false,
      expiresAt: new Date(expiresAt).toISOString(),
      message: 'Autenticação Saipos sandbox realizada com sucesso. Token mantido somente no backend.',
      diagnostics: authDiagnostics,
    });
  } catch (err: any) {
    console.error('[Saipos Sandbox Auth] Erro:', err?.name || 'Error');
    return res.status(502).json({
      success: false,
      authenticated: false,
      error: err?.name === 'TimeoutError'
        ? 'Tempo limite ao comunicar com a Saipos.'
        : 'Falha ao comunicar com a autenticação Saipos.',
    });
  }
});

// Saipos Sandbox: lista pedidos recentes para seleção manual de teste.
app.post('/api/integracoes/saipos/sandbox/orders', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const restauranteId = String(req.body?.restauranteId || '').trim();
    if (!restauranteId) return res.status(400).json({ success: false, error: 'Restaurante não informado.' });
    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    const db = getServiceRoleSupabase();
    if (!db) return res.status(503).json({ success: false, error: 'Banco de dados indisponível.' });
    const { data, error } = await db.from('pedidos')
      .select('id,codigo_pedido,numero_pedido,created_at,valor_total,tipo_entrega')
      .eq('restaurante_id', restauranteId)
      .eq('tipo_entrega', 'delivery')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return res.json({ success: true, orders: data || [] });
  } catch (err: any) {
    console.error('[Saipos Sandbox orders] erro:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Não foi possível carregar pedidos para teste.' });
  }
});

// Envia pedido selecionado manualmente à Sandbox. Requer códigos da loja e pagamento informados pelo operador.
app.post('/api/integracoes/saipos/sandbox/send-order-test', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let failedRestaurantId = '';
  let failedOrderId = '';
  try {
    const restauranteId = String(req.body?.restauranteId || '').trim();
    const pedidoId = String(req.body?.pedidoId || '').trim();
    const codStore = String(req.body?.cod_store || '').trim();
    const paymentCode = String(req.body?.payment_code || '').trim();
    failedRestaurantId = restauranteId;
    failedOrderId = pedidoId;
    const deliveryBy = String(req.body?.delivery_by || 'RESTAURANT').trim().toUpperCase();
    if (!restauranteId || !pedidoId || !codStore || !paymentCode) {
      return res.status(400).json({ success: false, error: 'Restaurante, pedido, código da loja Saipos e código de pagamento são obrigatórios.' });
    }
    if (!['PARTNER', 'RESTAURANT'].includes(deliveryBy)) {
      return res.status(400).json({ success: false, error: 'Responsável pela entrega inválido.' });
    }
    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    const idPartner = (process.env.SAIPOS_SANDBOX_ID_PARTNER || '').trim();
    const secret = (process.env.SAIPOS_SANDBOX_SECRET || '').trim();
    if (!idPartner || !secret) return res.status(503).json({ success: false, error: 'Credenciais da Sandbox Saipos não configuradas.' });
    const db = getServiceRoleSupabase();
    if (!db) return res.status(503).json({ success: false, error: 'Banco de dados indisponível.' });

    const { data: order, error: orderErr } = await db.from('pedidos').select('*')
      .eq('id', pedidoId).eq('restaurante_id', restauranteId).maybeSingle();
    if (orderErr || !order) return res.status(404).json({ success: false, error: 'Pedido não encontrado neste restaurante.' });
    if (order.tipo_entrega !== 'delivery') return res.status(400).json({ success: false, error: 'Somente pedidos de entrega podem ser enviados neste teste.' });

    const { data: customer, error: customerErr } = order.cliente_id
      ? await db.from('clientes').select('*').eq('id', order.cliente_id).maybeSingle()
      : { data: null, error: null };
    if (customerErr) throw customerErr;
    if (!customer?.telefone) return res.status(422).json({ success: false, error: 'O pedido não possui telefone do cliente, obrigatório no formato Saipos DELIVERY.' });

    const { data: addressRow } = order.cliente_id
      ? await db.from('enderecos_clientes').select('*').eq('cliente_id', order.cliente_id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      : { data: null };
    let address: any = customer?.endereco_entrega || addressRow || {};
    if (!addressRow && !customer?.endereco_entrega && order.endereco_entrega) {
      try { address = typeof order.endereco_entrega === 'string' ? JSON.parse(order.endereco_entrega) : order.endereco_entrega; } catch { address = {}; }
    }
    const street = String(address.logradouro || address.street_name || address.rua || '').trim();
    const number = String(address.numero || address.street_number || address.number || '').trim();
    const district = String(address.bairro || address.district || '').trim();
    const city = String(address.cidade || address.city || '').trim();
    const state = String(address.estado || address.state || '').trim().toUpperCase();
    const postalCode = String(address.cep || address.postal_code || '').replace(/\D/g, '');
    if (!street || !number || !district || !city || state.length !== 2 || postalCode.length !== 8) {
      return res.status(422).json({ success: false, error: 'O pedido não possui endereço completo (logradouro, número, bairro, cidade, estado e CEP) para a Saipos.' });
    }

    const { data: items, error: itemsErr } = await db.from('pedido_itens').select('*').eq('pedido_id', pedidoId);
    if (itemsErr) throw itemsErr;
    if (!items?.length) return res.status(422).json({ success: false, error: 'Pedido sem itens.' });
    const itemIds = items.map((it: any) => it.id);
    const { data: addons, error: addonsErr } = await db.from('pedido_item_adicionais').select('*').in('pedido_item_id', itemIds);
    if (addonsErr) throw addonsErr;

    // Proteção persistente contra envio repetido: a tabela de controle é criada pela migration desta branch.
    const { data: prior, error: priorErr } = await db.from('saipos_sandbox_test_orders')
      .select('id,status,saipos_order_id').eq('restaurante_id', restauranteId).eq('pedido_id', pedidoId).maybeSingle();
    if (priorErr) throw priorErr;
    if (prior?.status === 'sent') return res.status(409).json({ success: false, alreadySent: true, error: 'Este pedido já foi enviado à Saipos Sandbox.', saiposOrderId: prior.saipos_order_id || null });
    if (prior?.status === 'sending') return res.status(409).json({ success: false, error: 'Este pedido já está com envio em andamento. Aguarde.' });

    const controlPayload = { restaurante_id: restauranteId, pedido_id: pedidoId, status: 'sending', cod_store: codStore, payment_code: paymentCode, updated_at: new Date().toISOString() };
    if (prior?.id) {
      const { error: controlErr } = await db.from('saipos_sandbox_test_orders').update(controlPayload).eq('id', prior.id);
      if (controlErr) throw controlErr;
    } else {
      const { error: controlErr } = await db.from('saipos_sandbox_test_orders').insert(controlPayload);
      if (controlErr) throw controlErr;
    }

    // Em Vercel, uma chamada pode cair em outra instância sem o token em memória.
    // Para envio de pedido, sempre autentica novamente e, se houver 401, renova e tenta uma única vez.
    const authenticateSaipos = async (): Promise<string> => {
      const authResponse = await fetch('https://homolog-order-api.saipos.com/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ idPartner, secret }),
        signal: AbortSignal.timeout(15000),
      });
      const authContentType = authResponse.headers.get('content-type') || '';
      const authRawBody = await authResponse.text().catch(() => '');
      let authPayload: any = {};
      try { authPayload = authRawBody ? JSON.parse(authRawBody) : {}; } catch {}
      const authToken = typeof authPayload?.token === 'string' ? authPayload.token : '';
      const authDiagnostic = {
        httpStatus: authResponse.status,
        contentType: authContentType,
        responseIsJson: Boolean(authPayload && typeof authPayload === 'object' && !Array.isArray(authPayload)),
        responseKeys: authPayload && typeof authPayload === 'object' ? Object.keys(authPayload).slice(0, 20) : [],
        tokenFieldDetected: authToken ? 'token' : null,
        tokenLength: authToken.length || null,
        tokenHasThreeParts: authToken ? authToken.split('.').length === 3 : false,
      };
      console.info('[Saipos Sandbox Send Auth Diagnostic]', JSON.stringify(authDiagnostic));
      if (!authResponse.ok || !authToken) {
        console.error('[Saipos Sandbox] Auth falhou. Diagnóstico:', JSON.stringify(authDiagnostic));
        throw new Error('Falha na autenticação Saipos Sandbox.');
      }
      const expiration = getJwtExpirationMs(authToken) || Date.now() + 3600000;
      saiposSandboxTokenState = { token: authToken, expiresAt: expiration, idPartner };
      return authToken;
    };
    let token = await authenticateSaipos();

    const payload = {
      order_id: String(order.id).slice(0, 40),
      display_id: String(order.codigo_pedido || order.numero_pedido || order.numero_sequencial || order.id),
      cod_store: codStore,
      created_at: order.created_at,
      notes: order.observacao || '',
      total_discount: Number(order.valor_desconto ?? order.desconto ?? 0),
      total_increase: Number(order.taxa_entrega || 0),
      total_amount: Number(order.valor_total || 0),
      customer: {
        id: String(customer?.id || order.cliente_id || '-1'),
        name: String(customer?.nome || 'Cliente'),
        phone: String(customer?.telefone || ''),
        ...(customer?.email ? { email: customer.email } : {}),
        ...((customer?.documento || customer?.cpf) ? { document_number: customer.documento || customer.cpf } : {}),
      },
      order_method: { mode: 'DELIVERY', delivery_by: deliveryBy, scheduled: false },
      delivery_address: {
        country: 'BR', state, city, district, street_name: street, street_number: number, postal_code: postalCode,
        ...(address.referencia || address.reference ? { reference: String(address.referencia || address.reference) } : {}),
        ...(address.complemento || address.complement ? { complement: String(address.complemento || address.complement) } : {}),
      },
      items: items.map((it: any) => ({
        integration_code: String(it.produto_id || it.id),
        desc_item: String(it.nome_produto),
        quantity: Number(it.quantidade),
        unit_price: Number(it.preco_unitario),
        ...(it.observacao ? { notes: String(it.observacao) } : {}),
        choice_items: (addons || []).filter((a: any) => a.pedido_item_id === it.id).map((a: any) => ({
          integration_code: String(a.adicional_id || a.id),
          desc_item_choice: String(a.nome_adicional),
          aditional_price: Number(a.preco || 0),
          quantity: 1,
          notes: '',
        })),
      })),
      payment_types: [{ code: paymentCode, amount: Number(order.valor_total || 0), change_for: 0 }],
    };
    const getTokenMetadata = (accessToken: string) => {
      let claims: any = {};
      try {
        claims = JSON.parse(Buffer.from(accessToken.split('.')[1] || '', 'base64url').toString('utf8'));
      } catch {}
      return {
        tokenLength: accessToken.length,
        tokenHasThreeParts: accessToken.split('.').length === 3,
        authorizationScheme: 'Bearer',
        authorizationHeaderLength: `Bearer ${accessToken}`.length,
        jwtIssuer: typeof claims?.iss === 'string' ? claims.iss : null,
        jwtAudience: claims?.aud ?? null,
        jwtSubjectPresent: Boolean(claims?.sub),
        jwtExpiration: typeof claims?.exp === 'number' ? new Date(claims.exp * 1000).toISOString() : null,
        jwtClaimKeys: Object.keys(claims || {}).slice(0, 30),
        jwtPartnerClaimPresent: Boolean(claims?.idPartner || claims?.partner || claims?.partnerId),
      };
    };
    const sendSaiposOrder = (accessToken: string) => fetch('https://homolog-order-api.saipos.com/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const attempts: any[] = [];
    let tokenMetadata = getTokenMetadata(token);
    let saiposResponse = await sendSaiposOrder(token);
    attempts.push({ attempt: 1, status: saiposResponse.status, tokenMetadata });
    // Token pode ser invalidado pela Saipos antes do exp indicado no JWT.
    if (saiposResponse.status === 401) {
      console.warn('[Saipos Sandbox] Pedido recebeu 401; renovando token e repetindo uma vez.');
      token = await authenticateSaipos();
      tokenMetadata = getTokenMetadata(token);
      saiposResponse = await sendSaiposOrder(token);
      attempts.push({ attempt: 2, status: saiposResponse.status, tokenMetadata });
    }
    const responseContentType = saiposResponse.headers.get('content-type') || '';
    const rawResponseBody = await saiposResponse.text().catch(() => '');
    let responseBody: any = {};
    try { responseBody = rawResponseBody ? JSON.parse(rawResponseBody) : {}; } catch { responseBody = { raw: rawResponseBody.slice(0, 2000) }; }
    const sendDiagnostics = {
      endpoint: 'https://homolog-order-api.saipos.com/order',
      method: 'POST',
      attempts,
      finalHttpStatus: saiposResponse.status,
      responseContentType,
      responseIsJson: Boolean(responseBody && typeof responseBody === 'object' && !Array.isArray(responseBody)),
      responseKeys: responseBody && typeof responseBody === 'object' ? Object.keys(responseBody).slice(0, 20) : [],
      responseBodyLength: rawResponseBody.length,
      wwwAuthenticate: saiposResponse.headers.get('www-authenticate'),
      serverHeader: saiposResponse.headers.get('server'),
    };
    console.info('[Saipos Sandbox Send Order Diagnostic]', JSON.stringify(sendDiagnostics));
    const success = saiposResponse.ok;
    await db.from('saipos_sandbox_test_orders').update({
      status: success ? 'sent' : 'failed',
      saipos_order_id: responseBody?.order_id || responseBody?.id || null,
      response_json: responseBody, updated_at: new Date().toISOString(),
    }).eq('restaurante_id', restauranteId).eq('pedido_id', pedidoId);
    if (!success) return res.status(502).json({ success: false, error: 'Saipos Sandbox recusou o pedido.', upstreamStatus: saiposResponse.status, response: responseBody, diagnostics: sendDiagnostics });
    return res.json({ success: true, message: 'Pedido enviado à Saipos Sandbox.', response: responseBody });
  } catch (err: any) {
    console.error('[Saipos Sandbox send-order-test] erro:', err?.message || err);
    if (failedRestaurantId && failedOrderId) {
      try {
        const db = getServiceRoleSupabase();
        if (db) await db.from('saipos_sandbox_test_orders').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('restaurante_id', failedRestaurantId).eq('pedido_id', failedOrderId).eq('status', 'sending');
      } catch {}
    }
    return res.status(502).json({ success: false, error: err?.message || 'Falha ao enviar pedido à Saipos Sandbox.' });
  }
});

app.post('/api/integracoes/deliveryplus/status', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.body?.restauranteId || req.body?.restaurante_id || '').trim();
    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'Restaurante não informado.' });
    }

    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({
        success: false,
        error: auth.error || 'Acesso negado.',
      });
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível.' });
    }

    const { data: integration, error } = await serviceDb
      .from('integracoes_deliveryplus')
      .select('ativo, conectado_em, ultimo_envio_em, deliveryplus_restaurante_id')
      .eq('restaurante_id', restauranteId)
      .maybeSingle();

    if (error) {
      console.error('[DeliveryPlus status] Falha ao consultar conexão:', error.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar a conexão.' });
    }

    let connected = integration?.ativo === true;
    let connectedAt = integration?.conectado_em || null;
    let lastEventAt = integration?.ultimo_envio_em || null;

    // Sincroniza a situação local com o DeliveryPlus. Se a conexão tiver sido
    // revogada por lá, remove também o token criptografado deste lado.
    if (connected) {
      const clientSecret = (process.env.DELIVERYPLUS_CLIENT_SECRET || '').trim();
      const connectUrl = (process.env.DELIVERYPLUS_CONNECT_URL || '').trim();
      if (!clientSecret || !connectUrl.startsWith('https://')) {
        return res.status(503).json({ success: false, error: 'Não foi possível validar a conexão remota.' });
      }

      const deliveryPlusRestaurantId = String(integration?.deliveryplus_restaurante_id || '').trim();
      if (!deliveryPlusRestaurantId) {
        // Registro antigo sem o vínculo entre os IDs dos dois projetos.
        // Não apagar credenciais nem inferir desconexão: exigir nova autorização.
        return res.status(200).json({
          success: true,
          connected: false,
          requiresReauthorization: true,
          connectedAt,
          lastEventAt,
        });
      }

      const remoteResponse = await fetch(connectUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-integration-secret': clientSecret,
        },
        body: JSON.stringify({ action: 'remote_status', restaurante_id: deliveryPlusRestaurantId }),
      });
      const remotePayload: any = await remoteResponse.json().catch(() => ({}));

      if (!remoteResponse.ok || remotePayload?.success !== true) {
        console.error('[DeliveryPlus status] Falha na validação remota:', remoteResponse.status, remotePayload?.error);
        return res.status(502).json({ success: false, error: 'Não foi possível confirmar o status no DeliveryPlus.' });
      }

      if (remotePayload.connected !== true) {
        const { error: deactivateError } = await serviceDb
          .from('integracoes_deliveryplus')
          .update({ ativo: false, updated_at: new Date().toISOString() })
          .eq('restaurante_id', restauranteId);
        if (deactivateError) {
          console.error('[DeliveryPlus status] Falha ao marcar conexão revogada:', deactivateError.message);
          return res.status(500).json({ success: false, error: 'A conexão foi revogada, mas não foi possível atualizar o status local.' });
        }
        connected = false;
      }
    }

    return res.status(200).json({
      success: true,
      connected,
      connectedAt,
      lastEventAt,
    });
  } catch (error: any) {
    console.error('[DeliveryPlus status] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao consultar o status da integração.' });
  }
});

app.post('/api/integracoes/deliveryplus/disconnect', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.body?.restauranteId || req.body?.restaurante_id || '').trim();
    if (!restauranteId) {
      return res.status(400).json({ success: false, error: 'Restaurante não informado.' });
    }

    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({
        success: false,
        error: auth.error || 'Acesso negado.',
      });
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível.' });
    }

    const { data: integration, error: integrationError } = await serviceDb
      .from('integracoes_deliveryplus')
      .select('deliveryplus_restaurante_id')
      .eq('restaurante_id', restauranteId)
      .maybeSingle();

    if (integrationError) {
      console.error('[DeliveryPlus disconnect] Falha ao consultar vínculo:', integrationError.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar a conexão local.' });
    }

    const deliveryPlusRestaurantId = String(integration?.deliveryplus_restaurante_id || '').trim();
    if (!deliveryPlusRestaurantId) {
      return res.status(409).json({
        success: false,
        error: 'Esta conexão precisa ser autorizada novamente antes de ser desconectada.',
      });
    }

    const clientSecret = (process.env.DELIVERYPLUS_CLIENT_SECRET || '').trim();
    const connectUrl = (process.env.DELIVERYPLUS_CONNECT_URL || '').trim();
    if (!clientSecret || !connectUrl.startsWith('https://')) {
      return res.status(503).json({ success: false, error: 'Integração ainda não configurada no servidor.' });
    }

    // Primeiro revoga no DeliveryPlus. Só apaga a credencial local depois
    // de confirmar que o outro sistema bloqueou os próximos eventos.
    const remoteResponse = await fetch(connectUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-integration-secret': clientSecret,
      },
      body: JSON.stringify({ action: 'revoke', restaurante_id: deliveryPlusRestaurantId }),
    });
    const remotePayload: any = await remoteResponse.json().catch(() => ({}));

    if (!remoteResponse.ok || remotePayload?.success !== true || remotePayload?.disconnected !== true) {
      console.error('[DeliveryPlus disconnect] Falha na revogação remota:', remoteResponse.status, remotePayload?.error);
      return res.status(502).json({
        success: false,
        error: remotePayload?.error || 'Não foi possível revogar a conexão no DeliveryPlus.',
      });
    }

    const { error: deleteError } = await serviceDb
      .from('integracoes_deliveryplus')
      .delete()
      .eq('restaurante_id', restauranteId);

    if (deleteError) {
      console.error('[DeliveryPlus disconnect] Falha ao remover credencial local:', deleteError.message);
      return res.status(500).json({ success: false, error: 'Conexão revogada, mas não foi possível remover a credencial local.' });
    }

    return res.status(200).json({
      success: true,
      disconnected: true,
      message: 'Integração desconectada nos dois sistemas.',
    });
  } catch (error: any) {
    console.error('[DeliveryPlus disconnect] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao desconectar a integração.' });
  }
});

// ==============================================================================
// INTEGRAÇÃO DELIVERYPLUS: troca do código de autorização por credencial por restaurante.
app.post('/api/integracoes/deliveryplus/exchange', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  try {
    const restauranteId = String(req.body?.restaurante_id || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!code || code.length < 20) {
      return res.status(400).json({ success: false, error: 'Código de autorização inválido.' });
    }

    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const clientSecret = (process.env.DELIVERYPLUS_CLIENT_SECRET || '').trim();
    if (!clientSecret) {
      return res.status(503).json({ success: false, error: 'Integração ainda não configurada no servidor.' });
    }

    const connectUrl = (process.env.DELIVERYPLUS_CONNECT_URL || '').trim();
    if (!connectUrl.startsWith('https://')) {
      return res.status(503).json({ success: false, error: 'URL da autorização do DeliveryPlus não configurada.' });
    }
    const response = await fetch(connectUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-integration-secret': clientSecret,
      },
      body: JSON.stringify({ action: 'exchange', code }),
    });
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success !== true || !payload?.access_token || !payload?.webhook_url || !payload?.deliveryplus_restaurant_id) {
      console.error('[DeliveryPlus OAuth] Falha na troca do código:', response.status, payload?.error);
      return res.status(502).json({ success: false, error: payload?.error || 'Não foi possível concluir a conexão.' });
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível para concluir a conexão.' });
    }

    const encryptedToken = encryptPixelSecret(String(payload.access_token));
    const { error: saveError } = await serviceDb.from('integracoes_deliveryplus').upsert({
      restaurante_id: restauranteId,
      deliveryplus_restaurante_id: String(payload.deliveryplus_restaurant_id),
      webhook_url: String(payload.webhook_url),
      access_token_encrypted: encryptedToken,
      access_token_last4: String(payload.access_token).slice(-4),
      ativo: true,
      conectado_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'restaurante_id' });

    if (saveError) {
      console.error('[DeliveryPlus OAuth] Falha ao salvar credencial:', saveError.message);
      return res.status(500).json({ success: false, error: 'Autorizado, mas não foi possível salvar a conexão.' });
    }

    return res.status(200).json({ success: true, message: 'DeliveryPlus conectado com sucesso.' });
  } catch (error: any) {
    console.error('[DeliveryPlus OAuth] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao conectar ao DeliveryPlus.' });
  }
});

// INTEGRAÇÃO DELIVERYPLUS: eventos autenticados por restaurante
// ==============================================================================
app.post('/api/integracoes/deliveryplus/event', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.body?.restaurante_id || '').trim();
    const orderId = String(req.body?.order_id || '').trim();
    const eventType = String(req.body?.event || '').trim();
    const eventToStatus: Record<string, string> = {
      'order.preparing': 'em_preparo',
      'order.ready': 'pronto',
      'order.cancelled': 'cancelado',
    };

    if (!orderId || !eventToStatus[eventType]) {
      return res.status(400).json({ success: false, error: 'Pedido ou evento inválido.' });
    }

    const auth = await authorizeRestaurantAdmin(req, restauranteId, false);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Integração temporariamente indisponível.' });
    }

    const { data: order, error: orderError } = await serviceDb
      .from('pedidos')
      .select('id, empresa_id, restaurante_id, codigo_pedido, tipo_entrega, status, cliente_id, endereco_entrega, forma_pagamento, observacao, valor_total')
      .eq('id', orderId)
      .eq('restaurante_id', restauranteId)
      .maybeSingle();

    if (orderError || !order) {
      return res.status(404).json({ success: false, error: 'Pedido não encontrado neste restaurante.' });
    }

    if (order.status !== eventToStatus[eventType]) {
      return res.status(409).json({
        success: false,
        ignored: true,
        error: 'O status atual do pedido não corresponde ao evento solicitado.',
      });
    }

    if (order.tipo_entrega !== 'delivery') {
      return res.status(200).json({ success: true, ignored: true, reason: 'Pedido não é delivery.' });
    }

    const [{ data: integration, error: integrationError }, { data: customer }] = await Promise.all([
      serviceDb.from('integracoes_deliveryplus')
        .select('id, webhook_url, access_token_encrypted, ativo')
        .eq('restaurante_id', restauranteId)
        .eq('ativo', true)
        .maybeSingle(),
      order.cliente_id
        ? serviceDb.from('clientes').select('nome, telefone').eq('id', order.cliente_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (integrationError) {
      console.error('[DeliveryPlus] Falha ao consultar integração:', integrationError.message);
      return res.status(500).json({ success: false, error: 'Não foi possível consultar a integração.' });
    }
    if (!integration) {
      return res.status(200).json({ success: true, ignored: true, reason: 'DeliveryPlus não conectado.' });
    }

    let accessToken = '';
    try {
      accessToken = decryptPixelSecret(String(integration.access_token_encrypted || ''));
    } catch (error: any) {
      console.error('[DeliveryPlus] Falha ao descriptografar credencial:', error?.message);
      return res.status(503).json({ success: false, error: 'Credencial da integração indisponível.' });
    }
    if (!accessToken || !String(integration.webhook_url || '').startsWith('https://')) {
      return res.status(503).json({ success: false, error: 'Integração sem credenciais válidas.' });
    }

    const { data: items, error: itemsError } = await serviceDb
      .from('pedido_itens')
      .select('id, nome_produto, quantidade, preco_unitario, valor_total, observacao')
      .eq('pedido_id', orderId);
    if (itemsError) {
      return res.status(500).json({ success: false, error: 'Não foi possível carregar os itens do pedido.' });
    }

    const eventOrder = {
      tipo_entrega: order.tipo_entrega,
      codigo_pedido: order.codigo_pedido || order.id,
      cliente_nome: customer?.nome || 'Cliente',
      cliente_telefone: customer?.telefone || null,
      endereco_entrega: order.endereco_entrega || '',
      forma_pagamento: order.forma_pagamento || null,
      observacao: order.observacao || null,
      valor_total: Number(order.valor_total || 0),
      itens: items || [],
    };

    const response = await fetch(String(integration.webhook_url), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ order_id: order.id, event: eventType, order: eventOrder }),
    });
    const responseBody: any = await response.json().catch(() => ({}));

    if (!response.ok || responseBody?.success !== true) {
      console.error('[DeliveryPlus] Webhook rejeitou evento:', response.status, responseBody);
      return res.status(502).json({ success: false, error: 'DeliveryPlus não confirmou o recebimento do evento.' });
    }

    await serviceDb.from('integracoes_deliveryplus')
      .update({ ultimo_envio_em: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', integration.id);

    return res.status(200).json({ success: true, deliveryplus: responseBody });
  } catch (error: any) {
    console.error('[API DeliveryPlus event] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao enviar evento ao DeliveryPlus.' });
  }
});


// DELIVERYPLUS -> MENUJUNIOR: sincronizar status da entrega do motoboy
app.post('/api/integracoes/deliveryplus/order-status', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const providedHash = String(req.headers.authorization || '')
      .replace(/^Bearer\s+/i, '')
      .trim()
      .toLowerCase();
    const deliveryplusRestaurantId = String(req.body?.deliveryplus_restaurante_id || '').trim();
    const sourceOrderId = String(req.body?.origem_pedido_id || '').trim();
    const incomingStatus = String(req.body?.status || '').trim();
    const trackingUrlRaw = String(req.body?.tracking_url || '').trim();

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!/^[0-9a-f]{64}$/.test(providedHash) ||
        !uuidPattern.test(deliveryplusRestaurantId) ||
        !uuidPattern.test(sourceOrderId) ||
        !['em_entrega', 'entregue', 'encerrar_rastreamento'].includes(incomingStatus)) {
      return res.status(400).json({ success: false, error: 'Dados de sincronização inválidos.' });
    }

    let trackingUrl: string | null = null;
    if (incomingStatus === 'em_entrega') {
      try {
        const parsedUrl = new URL(trackingUrlRaw);
        const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
        const validPath = pathParts.length === 2 &&
          pathParts[0] === "rastreio" &&
          /^[A-Za-z0-9_-]{43}$/.test(pathParts[1]);
        if (parsedUrl.origin !== 'https://rastreio.menujunior.com' || !validPath) {
          throw new Error('URL fora do domínio de rastreamento permitido.');
        }
        trackingUrl = parsedUrl.toString();
      } catch {
        return res.status(400).json({ success: false, error: 'Link de rastreamento inválido ou ausente.' });
      }
    }

    const serviceDb = getServiceRoleSupabase();
    if (!serviceDb) {
      return res.status(503).json({ success: false, error: 'Integração temporariamente indisponível.' });
    }

    const { data: integration, error: integrationError } = await serviceDb
      .from('integracoes_deliveryplus')
      .select('id, restaurante_id, access_token_encrypted, ativo')
      .eq('deliveryplus_restaurante_id', deliveryplusRestaurantId)
      .eq('ativo', true)
      .maybeSingle();

    if (integrationError || !integration) {
      console.error('[DeliveryPlus status callback] Integração não encontrada:', integrationError?.message);
      return res.status(404).json({ success: false, error: 'Integração ativa não encontrada.' });
    }

    let accessToken = '';
    try {
      accessToken = decryptPixelSecret(String(integration.access_token_encrypted || ''));
    } catch (error: any) {
      console.error('[DeliveryPlus status callback] Falha ao descriptografar credencial:', error?.message);
      return res.status(503).json({ success: false, error: 'Credencial da integração indisponível.' });
    }

    if (!accessToken) {
      return res.status(503).json({ success: false, error: 'Credencial da integração vazia.' });
    }

    const expectedHash = crypto.createHash('sha256').update(accessToken, 'utf8').digest();
    const suppliedHash = Buffer.from(providedHash, 'hex');
    if (suppliedHash.length !== expectedHash.length || !crypto.timingSafeEqual(expectedHash, suppliedHash)) {
      return res.status(401).json({ success: false, error: 'Credencial inválida.' });
    }

    const { data: order, error: orderError } = await serviceDb
      .from('pedidos')
      .select('id, status, tipo_entrega, link_rastreamento')
      .eq('id', sourceOrderId)
      .eq('restaurante_id', integration.restaurante_id)
      .maybeSingle();

    if (orderError || !order) {
      return res.status(404).json({ success: false, error: 'Pedido de origem não encontrado.' });
    }

    if (order.tipo_entrega !== 'delivery') {
      return res.status(200).json({ success: true, ignored: true, reason: 'Pedido não é delivery.' });
    }

    // O cancelamento apenas encerra e limpa o link, sem alterar o status do pedido
    // nem disparar uma segunda notificação pelo gatilho de mudança de status.
    if (incomingStatus === 'encerrar_rastreamento') {
      const { error: clearError } = await serviceDb
        .from('pedidos')
        .update({ link_rastreamento: null })
        .eq('id', sourceOrderId)
        .eq('restaurante_id', integration.restaurante_id);
      if (clearError) {
        console.error('[DeliveryPlus status callback] Falha ao limpar rastreamento:', clearError.message);
        return res.status(500).json({ success: false, error: 'Não foi possível encerrar o link de rastreamento.' });
      }
      return res.status(200).json({
        success: true,
        status: order.status,
        tracking_active: false,
        tracking_url: null,
      });
    }

    const completedStatuses = ['entregue', 'finalizado'];
    if (incomingStatus === 'em_entrega' && order.status === 'em_entrega') {
      // Idempotência: preenche/repara o link caso a primeira resposta tenha falhado.
      const { error: linkError } = await serviceDb
        .from('pedidos')
        .update({ link_rastreamento: trackingUrl })
        .eq('id', sourceOrderId)
        .eq('restaurante_id', integration.restaurante_id);
      if (linkError) {
        console.error('[DeliveryPlus status callback] Falha ao atualizar link:', linkError.message);
        return res.status(500).json({ success: false, error: 'Não foi possível salvar o link de rastreamento.' });
      }
      return res.status(200).json({
        success: true,
        status: order.status,
        tracking_active: true,
        tracking_url: trackingUrl,
        unchanged: true,
      });
    }

    if (incomingStatus === 'entregue' && completedStatuses.includes(String(order.status))) {
      if (order.link_rastreamento) {
        const { error: clearError } = await serviceDb
          .from('pedidos')
          .update({ link_rastreamento: null })
          .eq('id', sourceOrderId)
          .eq('restaurante_id', integration.restaurante_id);
        if (clearError) {
          console.error('[DeliveryPlus status callback] Falha ao limpar link finalizado:', clearError.message);
          return res.status(500).json({ success: false, error: 'Não foi possível limpar o link de rastreamento.' });
        }
      }
      return res.status(200).json({
        success: true,
        status: order.status,
        tracking_active: false,
        tracking_url: null,
        unchanged: true,
      });
    }

    if (['cancelado', 'cancelada'].includes(String(order.status))) {
      return res.status(409).json({ success: false, error: 'O pedido foi cancelado no MenuJunior.' });
    }

    const allowedToStart = ['pendente', 'em_preparo', 'pronto', 'aguardando_motoboy', 'em_rota'];
    const allowedToFinish = ['pendente', 'em_preparo', 'em_entrega', 'pronto', 'aguardando_motoboy', 'em_rota'];
    const allowedCurrentStatuses = incomingStatus === 'em_entrega' ? allowedToStart : allowedToFinish;
    if (!allowedCurrentStatuses.includes(String(order.status))) {
      return res.status(409).json({
        success: false,
        error: `Não é possível alterar o pedido de "${order.status}" para "${incomingStatus}".`,
      });
    }

    // Essencial: status e link são persistidos na mesma operação SQL. O trigger
    // PEDIDO_SAIU_ENTREGA só é executado depois deste UPDATE e já encontra o link.
    const updateData = incomingStatus === 'em_entrega'
      ? { status: incomingStatus, link_rastreamento: trackingUrl }
      : { status: incomingStatus, link_rastreamento: null };

    const { data: updatedOrder, error: updateError } = await serviceDb
      .from('pedidos')
      .update(updateData)
      .eq('id', sourceOrderId)
      .eq('restaurante_id', integration.restaurante_id)
      .select('id, codigo_pedido, status, link_rastreamento')
      .single();

    if (updateError || !updatedOrder) {
      console.error('[DeliveryPlus status callback] Falha ao atualizar pedido:', updateError?.message);
      return res.status(500).json({ success: false, error: 'Não foi possível atualizar o status do pedido.' });
    }

    await serviceDb
      .from('integracoes_deliveryplus')
      .update({ ultimo_envio_em: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', integration.id);

    return res.status(200).json({
      success: true,
      order_id: updatedOrder.id,
      codigo_pedido: updatedOrder.codigo_pedido,
      status: updatedOrder.status,
      tracking_url: updatedOrder.link_rastreamento,
      tracking_active: Boolean(updatedOrder.link_rastreamento),
    });
  } catch (error: any) {
    console.error('[DeliveryPlus status callback] Erro:', error);
    return res.status(500).json({ success: false, error: 'Falha ao sincronizar status do pedido.' });
  }
});

// ==============================================================================
// MÓDULO PIXELS E CONVERSÕES (META PIXEL + CONVERSIONS API / CAPI)
// ==============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PIXEL_ID_REGEX = /^\d{8,24}$/;
const ALLOWED_META_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'Purchase',
]);

function getMetaGraphApiVersion(): string {
  const configured = (process.env.META_GRAPH_API_VERSION || 'v27.0').trim();
  return /^v\d+\.\d+$/.test(configured) ? configured : 'v27.0';
}

function getServiceRoleSupabase() {
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceKey) {
    return null;
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getPixelsEncryptionKeyBuffer(): Buffer | null {
  const rawSecret = (process.env.PIXELS_ENCRYPTION_KEY || '').trim();
  if (!rawSecret) return null;
  return crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
}

function encryptPixelSecret(plainText: string): string {
  const key = getPixelsEncryptionKeyBuffer();
  if (!key) {
    throw new Error('PIXELS_ENCRYPTION_KEY_MISSING');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptPixelSecret(cipherPayload: string): string {
  if (!cipherPayload) return '';
  if (!cipherPayload.startsWith('enc:v1:')) {
    return cipherPayload;
  }
  const key = getPixelsEncryptionKeyBuffer();
  if (!key) {
    throw new Error('PIXELS_ENCRYPTION_KEY_MISSING');
  }
  const parts = cipherPayload.split(':');
  if (parts.length !== 5) {
    throw new Error('INVALID_ENCRYPTED_PIXEL_TOKEN');
  }
  const iv = Buffer.from(parts[2], 'base64');
  const authTag = Buffer.from(parts[3], 'base64');
  const ciphertext = Buffer.from(parts[4], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

function maskTokenLast4(last4?: string | null): string | null {
  if (!last4) return null;
  return `••••••••••••${last4}`;
}

function hashMetaSha256(normalizedValue: string): string {
  return crypto.createHash('sha256').update(normalizedValue, 'utf8').digest('hex');
}

function normalizeTextForMetaHash(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizePhoneForMetaHash(rawPhone: unknown): string | null {
  if (typeof rawPhone !== 'string') return null;
  let digits = rawPhone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return hashMetaSha256(digits);
}

function normalizeCityForMetaHash(rawCity: unknown): string | null {
  const norm = normalizeTextForMetaHash(rawCity).replace(/[^a-z0-9]/g, '');
  return norm ? hashMetaSha256(norm) : null;
}

function normalizeStateForMetaHash(rawState: unknown): string | null {
  const norm = normalizeTextForMetaHash(rawState).replace(/[^a-z]/g, '').slice(0, 2);
  return norm.length === 2 ? hashMetaSha256(norm) : null;
}

function normalizeZipForMetaHash(rawZip: unknown): string | null {
  if (typeof rawZip !== 'string') return null;
  const digits = rawZip.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return digits ? hashMetaSha256(digits) : null;
}

function splitAndHashNameForMeta(rawName: unknown): { fn?: string; ln?: string } {
  const norm = normalizeTextForMetaHash(rawName)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return {};
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length === 0) return {};
  const fn = hashMetaSha256(parts[0]);
  const ln = parts.length > 1 ? hashMetaSha256(parts.slice(1).join('')) : undefined;
  return { fn, ln };
}

function extractCookieFromRequest(cookieHeader: unknown, name: string): string | undefined {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return undefined;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : undefined;
}

let cachedPixelsIpLimiter: Ratelimit | null = null;
let cachedPixelsLimiterSignature = '';
const localPixelsRateStore = new Map<string, { count: number; resetAt: number }>();
const PIXELS_EVENTS_IP_MAX_PER_MIN = 90;

async function checkPixelsEventRateLimit(
  ip: string
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();

  if (url && token) {
    const signature = `${url}:${token}`;
    if (!cachedPixelsIpLimiter || cachedPixelsLimiterSignature !== signature) {
      try {
        const redis = new Redis({ url, token });
        cachedPixelsIpLimiter = new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(PIXELS_EVENTS_IP_MAX_PER_MIN, '1 m'),
          prefix: 'menujunior:pixels:meta:ip',
          ephemeralCache: false,
          timeout: 3000,
        });
        cachedPixelsLimiterSignature = signature;
      } catch {
        cachedPixelsIpLimiter = null;
      }
    }

    if (cachedPixelsIpLimiter) {
      try {
        const result = await cachedPixelsIpLimiter.limit(ip);
        if (!result.success) {
          const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
          return { allowed: false, retryAfterSeconds };
        }
        return { allowed: true };
      } catch {
        // Fallback para rate limiter local em memória se o Redis falhar em evento público
      }
    }
  }

  const now = Date.now();
  const windowMs = 60_000;
  if (localPixelsRateStore.size > 5000) {
    for (const [k, v] of localPixelsRateStore.entries()) {
      if (v.resetAt <= now) localPixelsRateStore.delete(k);
    }
  }

  const entry = localPixelsRateStore.get(ip);
  if (!entry || entry.resetAt <= now) {
    localPixelsRateStore.set(ip, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (entry.count >= PIXELS_EVENTS_IP_MAX_PER_MIN) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  entry.count += 1;
  return { allowed: true };
}

function isRestaurantBasicoPlan(restRow: any): boolean {
  const rawPlan = restRow?.Planos ?? restRow?.planos;
  if (!rawPlan) return false;
  return (
    String(rawPlan)
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') === 'BASICO'
  );
}

async function authorizeRestaurantAdmin(
  req: express.Request,
  restauranteId: string,
  requirePlusPlan = true
): Promise<{
  ok: boolean;
  userId?: string;
  empresaId?: string;
  dbClient?: any;
  status?: number;
  error?: string;
}> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return { ok: false, status: 401, error: 'Autenticação necessária.' };
  }

  if (!restauranteId || !UUID_REGEX.test(restauranteId)) {
    return { ok: false, status: 400, error: 'Identificador de restaurante inválido.' };
  }

  let userId: string;
  try {
    const authClient = getBackendSupabase();
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData?.user?.id) {
      return { ok: false, status: 401, error: 'Sessão inválida ou expirada.' };
    }
    userId = authData.user.id;
  } catch {
    return { ok: false, status: 500, error: 'Falha ao validar sessão do usuário.' };
  }

  const privilegedClient = getServiceRoleSupabase();
  const userRlsClient = getBackendSupabase(`Bearer ${token}`);
  const dbClient = privilegedClient || userRlsClient;

  const [{ data: vinculos, error: vinculoErr }, { data: restRow, error: restErr }] = await Promise.all([
    dbClient
      .from('usuarios_empresas')
      .select('id, perfil, empresa_id, restaurante_id, status')
      .eq('user_id', userId)
      .eq('status', 'ativo'),
    dbClient
      .from('restaurantes')
      .select('*')
      .eq('id', restauranteId)
      .maybeSingle(),
  ]);

  if (restErr || !restRow) {
    return { ok: false, status: 404, error: 'Restaurante não encontrado.' };
  }

  if (vinculoErr || !vinculos || vinculos.length === 0) {
    return { ok: false, status: 403, error: 'Usuário sem permissão para este restaurante.' };
  }

  const hasAccess = vinculos.some((ue: any) => {
    if (ue.perfil === 'super_admin') return true;
    if (ue.perfil === 'empresa_admin' && ue.empresa_id === restRow.empresa_id) return true;
    return ue.restaurante_id === restRow.id;
  });

  if (!hasAccess) {
    return { ok: false, status: 403, error: 'Acesso negado às configurações deste restaurante.' };
  }

  if (requirePlusPlan && isRestaurantBasicoPlan(restRow)) {
    return {
      ok: false,
      status: 403,
      error: 'O módulo Pixels e Conversões está disponível exclusivamente no Plano Plus.',
    };
  }

  return {
    ok: true,
    userId,
    empresaId: restRow.empresa_id,
    dbClient: privilegedClient || userRlsClient,
  };
}

async function sendEventToMetaCapi(params: {
  pixelId: string;
  accessToken: string;
  testEventCode?: string | null;
  eventPayload: Record<string, any>;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  eventsReceived: number | null;
  fbtraceId: string | null;
  errorMessage: string | null;
}> {
  const graphVersion = getMetaGraphApiVersion();
  const endpoint = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.pixelId)}/events`;

  const body: Record<string, any> = {
    data: [params.eventPayload],
  };

  if (params.testEventCode && params.testEventCode.trim()) {
    body.test_event_code = params.testEventCode.trim();
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify(body),
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const metaErr =
        data?.error?.error_user_msg ||
        data?.error?.message ||
        `Erro HTTP ${response.status} ao comunicar com a Meta.`;
      return {
        ok: false,
        httpStatus: response.status,
        eventsReceived: null,
        fbtraceId: data?.error?.fbtrace_id || null,
        errorMessage: String(metaErr).slice(0, 500),
      };
    }

    return {
      ok: true,
      httpStatus: response.status,
      eventsReceived: typeof data?.events_received === 'number' ? data.events_received : 1,
      fbtraceId: data?.fbtrace_id || null,
      errorMessage: null,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 502,
      eventsReceived: null,
      fbtraceId: null,
      errorMessage: err?.message ? String(err.message).slice(0, 500) : 'Falha de conexão com a Graph API da Meta.',
    };
  }
}

// 1. GET /api/admin/pixels/config: Consulta a configuração de Pixel/CAPI do restaurante autenticado (token mascarado)
app.get('/api/admin/pixels/config', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.query.restauranteId || '').trim();
    const auth = await authorizeRestaurantAdmin(req, restauranteId);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const { data: row, error } = await auth.dbClient
      .from('restaurantes_pixels')
      .select(
        'id, restaurante_id, empresa_id, plataforma, pixel_id, capi_token_last4, has_capi_token, ativo, test_event_code, connected_at, updated_at'
      )
      .eq('restaurante_id', restauranteId)
      .eq('plataforma', 'meta')
      .maybeSingle();

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }

    const encryptionConfigured = Boolean(getPixelsEncryptionKeyBuffer());
    const serviceRoleConfigured = Boolean(getServiceRoleSupabase());

    return res.status(200).json({
      success: true,
      config: row
        ? {
            id: row.id,
            restaurante_id: row.restaurante_id,
            empresa_id: row.empresa_id,
            plataforma: row.plataforma,
            pixel_id: row.pixel_id,
            has_capi_token: Boolean(row.has_capi_token),
            capi_token_masked: row.has_capi_token ? maskTokenLast4(row.capi_token_last4 || '****') : null,
            ativo: Boolean(row.ativo),
            test_event_code: row.test_event_code || null,
            connected_at: row.connected_at || null,
            updated_at: row.updated_at || null,
            encryption_configured: encryptionConfigured,
            capi_ready: encryptionConfigured && serviceRoleConfigured,
          }
        : {
            restaurante_id: restauranteId,
            empresa_id: auth.empresaId,
            plataforma: 'meta',
            pixel_id: '',
            has_capi_token: false,
            capi_token_masked: null,
            ativo: false,
            test_event_code: null,
            connected_at: null,
            updated_at: null,
            encryption_configured: encryptionConfigured,
            capi_ready: encryptionConfigured && serviceRoleConfigured,
          },
    });
  } catch (err: any) {
    console.error('[API /api/admin/pixels/config GET Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao consultar configurações de Pixel.' });
  }
});

// 2. PUT /api/admin/pixels/config: Salva/conecta Pixel ID e Token CAPI criptografado em repouso
app.put('/api/admin/pixels/config', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const {
      restauranteId,
      pixelId,
      capiAccessToken,
      ativo,
      testEventCode,
      clearCapiToken,
    } = req.body || {};

    const cleanRestauranteId = String(restauranteId || '').trim();
    const auth = await authorizeRestaurantAdmin(req, cleanRestauranteId);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const cleanPixelId = String(pixelId || '').trim();
    if (!PIXEL_ID_REGEX.test(cleanPixelId)) {
      return res.status(400).json({
        success: false,
        error: 'ID do Meta Pixel inválido. Informe apenas os dígitos numéricos do Pixel (8 a 24 dígitos).',
      });
    }

    const { data: existingRow } = await auth.dbClient
      .from('restaurantes_pixels')
      .select('id, capi_access_token_encrypted, capi_token_last4, has_capi_token, connected_at')
      .eq('restaurante_id', cleanRestauranteId)
      .eq('plataforma', 'meta')
      .maybeSingle();

    const rawNewToken = typeof capiAccessToken === 'string' ? capiAccessToken.trim() : '';
    let encryptedTokenToSave = existingRow?.capi_access_token_encrypted || null;
    let last4ToSave = existingRow?.capi_token_last4 || null;
    let hasTokenToSave = Boolean(existingRow?.has_capi_token);

    if (clearCapiToken === true) {
      encryptedTokenToSave = null;
      last4ToSave = null;
      hasTokenToSave = false;
    } else if (rawNewToken) {
      if (rawNewToken.length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Token de acesso da API de Conversões parece inválido ou muito curto.',
        });
      }
      try {
        encryptedTokenToSave = encryptPixelSecret(rawNewToken);
      } catch (encErr: any) {
        if (encErr?.message === 'PIXELS_ENCRYPTION_KEY_MISSING') {
          return res.status(500).json({
            success: false,
            error: 'Chave de criptografia do servidor (PIXELS_ENCRYPTION_KEY) não configurada.',
          });
        }
        throw encErr;
      }
      last4ToSave = rawNewToken.slice(-4);
      hasTokenToSave = true;
    }

    const cleanTestCode =
      typeof testEventCode === 'string' && testEventCode.trim()
        ? testEventCode.trim().slice(0, 64)
        : null;

    const nowIso = new Date().toISOString();
    const upsertPayload = {
      empresa_id: auth.empresaId,
      restaurante_id: cleanRestauranteId,
      plataforma: 'meta',
      pixel_id: cleanPixelId,
      capi_access_token_encrypted: encryptedTokenToSave,
      capi_token_last4: last4ToSave,
      has_capi_token: hasTokenToSave,
      ativo: typeof ativo === 'boolean' ? ativo : true,
      test_event_code: cleanTestCode,
      connected_at: existingRow?.connected_at || nowIso,
      updated_at: nowIso,
    };

    const { data: savedRow, error: saveErr } = await auth.dbClient
      .from('restaurantes_pixels')
      .upsert(upsertPayload, { onConflict: 'restaurante_id,plataforma' })
      .select(
        'id, restaurante_id, empresa_id, plataforma, pixel_id, capi_token_last4, has_capi_token, ativo, test_event_code, connected_at, updated_at'
      )
      .single();

    if (saveErr || !savedRow) {
      console.error('[API /api/admin/pixels/config PUT Error]:', saveErr);
      return res.status(500).json({
        success: false,
        error: saveErr?.message || 'Erro ao salvar configurações de Pixel.',
      });
    }

    const encryptionConfigured = Boolean(getPixelsEncryptionKeyBuffer());
    const serviceRoleConfigured = Boolean(getServiceRoleSupabase());

    return res.status(200).json({
      success: true,
      config: {
        id: savedRow.id,
        restaurante_id: savedRow.restaurante_id,
        empresa_id: savedRow.empresa_id,
        plataforma: savedRow.plataforma,
        pixel_id: savedRow.pixel_id,
        has_capi_token: Boolean(savedRow.has_capi_token),
        capi_token_masked: savedRow.has_capi_token
          ? maskTokenLast4(savedRow.capi_token_last4 || '****')
          : null,
        ativo: Boolean(savedRow.ativo),
        test_event_code: savedRow.test_event_code || null,
        connected_at: savedRow.connected_at || null,
        updated_at: savedRow.updated_at || null,
        encryption_configured: encryptionConfigured,
        capi_ready: encryptionConfigured && serviceRoleConfigured,
      },
    });
  } catch (err: any) {
    console.error('[API /api/admin/pixels/config PUT Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao salvar configurações de Pixel.' });
  }
});

// 3. PATCH /api/admin/pixels/toggle: Ativa ou desativa o rastreamento do restaurante
app.patch('/api/admin/pixels/toggle', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const { restauranteId, ativo } = req.body || {};
    const cleanRestauranteId = String(restauranteId || '').trim();
    const auth = await authorizeRestaurantAdmin(req, cleanRestauranteId);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const { data: updated, error } = await auth.dbClient
      .from('restaurantes_pixels')
      .update({
        ativo: Boolean(ativo),
        updated_at: new Date().toISOString(),
      })
      .eq('restaurante_id', cleanRestauranteId)
      .eq('plataforma', 'meta')
      .select(
        'id, restaurante_id, empresa_id, plataforma, pixel_id, capi_token_last4, has_capi_token, ativo, test_event_code, connected_at, updated_at'
      )
      .maybeSingle();

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Configure e conecte seu Pixel ID antes de alterar o status.',
      });
    }

    return res.status(200).json({
      success: true,
      config: {
        id: updated.id,
        restaurante_id: updated.restaurante_id,
        empresa_id: updated.empresa_id,
        plataforma: updated.plataforma,
        pixel_id: updated.pixel_id,
        has_capi_token: Boolean(updated.has_capi_token),
        capi_token_masked: updated.has_capi_token
          ? maskTokenLast4(updated.capi_token_last4 || '****')
          : null,
        ativo: Boolean(updated.ativo),
        test_event_code: updated.test_event_code || null,
        connected_at: updated.connected_at || null,
        updated_at: updated.updated_at || null,
        encryption_configured: Boolean(getPixelsEncryptionKeyBuffer()),
        capi_ready: Boolean(getPixelsEncryptionKeyBuffer()) && Boolean(getServiceRoleSupabase()),
      },
    });
  } catch (err: any) {
    console.error('[API /api/admin/pixels/toggle Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao atualizar status do rastreamento.' });
  }
});

// 4. GET /api/admin/pixels/logs: Histórico de diagnóstico de eventos do restaurante
app.get('/api/admin/pixels/logs', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.query.restauranteId || '').trim();
    const auth = await authorizeRestaurantAdmin(req, restauranteId);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const rawLimit = parseInt(String(req.query.limit || '50'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

    const { data: logs, error } = await auth.dbClient
      .from('pixels_eventos_logs')
      .select(
        'id, restaurante_id, plataforma, event_name, event_id, pedido_id, origem, status, http_status, error_message, events_received, fbtrace_id, test_event_code, event_source_url, valor, moeda, created_at'
      )
      .eq('restaurante_id', restauranteId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }

    return res.status(200).json({
      success: true,
      logs: logs || [],
    });
  } catch (err: any) {
    console.error('[API /api/admin/pixels/logs GET Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao buscar logs de diagnóstico.' });
  }
});

// 5. POST /api/admin/pixels/test: Dispara evento de teste na Meta Conversions API e grava log
app.post('/api/admin/pixels/test', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const { restauranteId, testEventCode } = req.body || {};
    const cleanRestauranteId = String(restauranteId || '').trim();
    const auth = await authorizeRestaurantAdmin(req, cleanRestauranteId);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ success: false, error: auth.error || 'Acesso negado.' });
    }

    const { data: pixelRow, error: pixelErr } = await auth.dbClient
      .from('restaurantes_pixels')
      .select('*')
      .eq('restaurante_id', cleanRestauranteId)
      .eq('plataforma', 'meta')
      .maybeSingle();

    if (pixelErr || !pixelRow) {
      return res.status(404).json({
        success: false,
        error: 'Nenhuma configuração do Meta Pixel encontrada para este restaurante.',
      });
    }

    if (!pixelRow.capi_access_token_encrypted) {
      return res.status(400).json({
        success: false,
        error: 'Informe e salve o Token de acesso da API de Conversões antes de testar.',
      });
    }

    let decryptedToken = '';
    try {
      decryptedToken = decryptPixelSecret(pixelRow.capi_access_token_encrypted);
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Não foi possível descriptografar o token armazenado. Verifique PIXELS_ENCRYPTION_KEY e salve o token novamente.',
      });
    }

    const effectiveTestCode =
      typeof testEventCode === 'string' && testEventCode.trim()
        ? testEventCode.trim().slice(0, 64)
        : pixelRow.test_event_code || null;

    const eventId = `test-pageview-${crypto.randomUUID()}`;
    const eventTime = Math.floor(Date.now() / 1000);
    const clientIp = getQzClientIp(req);
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
    const sourceUrl =
      typeof req.headers.origin === 'string'
        ? req.headers.origin
        : typeof req.headers.referer === 'string'
        ? req.headers.referer
        : 'https://menujunior.app';

    const userData: Record<string, any> = {
      country: [hashMetaSha256('br')],
    };
    if (clientIp && clientIp !== 'unknown') {
      userData.client_ip_address = clientIp;
    }
    if (userAgent) {
      userData.client_user_agent = userAgent;
    }

    const metaResponse = await sendEventToMetaCapi({
      pixelId: pixelRow.pixel_id,
      accessToken: decryptedToken,
      testEventCode: effectiveTestCode,
      eventPayload: {
        event_name: 'PageView',
        event_time: eventTime,
        event_id: eventId,
        action_source: 'website',
        event_source_url: sourceUrl,
        user_data: userData,
      },
    });

    const { data: insertedLog } = await auth.dbClient
      .from('pixels_eventos_logs')
      .insert({
        empresa_id: auth.empresaId,
        restaurante_id: cleanRestauranteId,
        plataforma: 'meta',
        event_name: 'PageView',
        event_id: eventId,
        origem: 'teste',
        status: metaResponse.ok ? 'enviado' : 'erro',
        http_status: metaResponse.httpStatus,
        error_message: metaResponse.errorMessage,
        events_received: metaResponse.eventsReceived,
        fbtrace_id: metaResponse.fbtraceId,
        test_event_code: effectiveTestCode,
        event_source_url: sourceUrl,
        moeda: 'BRL',
      })
      .select()
      .maybeSingle();

    if (!metaResponse.ok) {
      return res.status(400).json({
        success: false,
        error: metaResponse.errorMessage || 'A Meta recusou o evento de teste.',
        log: insertedLog || null,
      });
    }

    return res.status(200).json({
      success: true,
      message: effectiveTestCode
        ? `Evento de teste aceito pela Meta (${metaResponse.eventsReceived || 1} recebido) com código ${effectiveTestCode}.`
        : `Evento de teste aceito pela Meta (${metaResponse.eventsReceived || 1} recebido).`,
      log: insertedLog || null,
    });
  } catch (err: any) {
    console.error('[API /api/admin/pixels/test Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao executar teste da integração.' });
  }
});

// 6. GET /api/public/pixel-config: Retorna APENAS pixel_id público e status ativo (nunca tokens ou segredos)
app.get('/api/public/pixel-config', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const restauranteId = String(req.query.restauranteId || '').trim();
    if (!restauranteId || !UUID_REGEX.test(restauranteId)) {
      return res.status(400).json({ success: false, error: 'restauranteId inválido.' });
    }

    const serviceClient = getServiceRoleSupabase();
    if (serviceClient) {
      const { data: rest } = await serviceClient
        .from('restaurantes')
        .select('*')
        .eq('id', restauranteId)
        .maybeSingle();

      if (!rest || rest.status !== 'ativo' || isRestaurantBasicoPlan(rest)) {
        return res.status(200).json({
          success: true,
          config: { ativo: false, pixel_id: null, plataforma: 'meta' },
        });
      }

      const { data: pixelRow } = await serviceClient
        .from('restaurantes_pixels')
        .select('pixel_id, ativo, plataforma')
        .eq('restaurante_id', restauranteId)
        .eq('plataforma', 'meta')
        .eq('ativo', true)
        .maybeSingle();

      return res.status(200).json({
        success: true,
        config: {
          ativo: Boolean(pixelRow?.ativo && pixelRow?.pixel_id),
          pixel_id: pixelRow?.ativo ? pixelRow.pixel_id : null,
          plataforma: 'meta',
        },
      });
    }

    // Fallback seguro utilizando RPC SECURITY DEFINER que expõe exclusivamente pixel_id e ativo
    const anonClient = getBackendSupabase();
    const { data: rpcData, error: rpcErr } = await anonClient.rpc(
      'obter_pixel_publico_restaurante',
      { p_restaurante_id: restauranteId }
    );

    if (rpcErr || !rpcData) {
      return res.status(200).json({
        success: true,
        config: { ativo: false, pixel_id: null, plataforma: 'meta' },
      });
    }

    return res.status(200).json({
      success: true,
      config: {
        ativo: Boolean(rpcData.ativo && rpcData.pixel_id),
        pixel_id: rpcData.ativo ? rpcData.pixel_id : null,
        plataforma: 'meta',
      },
    });
  } catch (err: any) {
    console.error('[API /api/public/pixel-config Error]:', err);
    return res.status(200).json({
      success: true,
      config: { ativo: false, pixel_id: null, plataforma: 'meta' },
    });
  }
});

// 7. POST /api/pixels/meta/event: Recebe evento do cardápio e dispara server-side para a Meta CAPI
app.post('/api/pixels/meta/event', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const clientIp = getQzClientIp(req);
    const rateCheck = await checkPixelsEventRateLimit(clientIp);
    if (!rateCheck.allowed) {
      if (rateCheck.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      }
      return res.status(429).json({
        success: false,
        error: 'Muitas requisições de rastreamento. Aguarde instantes.',
      });
    }

    const {
      restauranteId,
      eventName,
      eventId,
      pedidoId,
      eventSourceUrl,
      fbp,
      fbc,
      fbclid,
      customData,
      userData: rawUserData,
    } = req.body || {};

    const cleanRestauranteId = String(restauranteId || '').trim();
    const cleanEventName = String(eventName || '').trim();
    const cleanEventId = String(eventId || '').trim().slice(0, 140);

    if (!cleanRestauranteId || !UUID_REGEX.test(cleanRestauranteId)) {
      return res.status(400).json({ success: false, error: 'restauranteId inválido.' });
    }
    if (!ALLOWED_META_EVENTS.has(cleanEventName)) {
      return res.status(400).json({ success: false, error: 'Evento não permitido.' });
    }
    if (!cleanEventId) {
      return res.status(400).json({ success: false, error: 'eventId é obrigatório para deduplicação.' });
    }

    const serviceClient = getServiceRoleSupabase();
    if (!serviceClient) {
      console.error('[API /api/pixels/meta/event] SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.');
      return res.status(503).json({
        success: false,
        error: 'Serviço server-side de conversões não configurado (SUPABASE_SERVICE_ROLE_KEY).',
      });
    }

    // Validar restaurante ativo e configuração do pixel
    const [{ data: restRow }, { data: pixelRow }] = await Promise.all([
      serviceClient
        .from('restaurantes')
        .select('*')
        .eq('id', cleanRestauranteId)
        .maybeSingle(),
      serviceClient
        .from('restaurantes_pixels')
        .select('*')
        .eq('restaurante_id', cleanRestauranteId)
        .eq('plataforma', 'meta')
        .maybeSingle(),
    ]);

    if (!restRow || restRow.status !== 'ativo') {
      return res.status(404).json({ success: false, error: 'Restaurante inativo ou não encontrado.' });
    }

    if (isRestaurantBasicoPlan(restRow)) {
      return res.status(200).json({
        success: true,
        skipped: true,
        reason: 'Recurso exclusivo do Plano Plus.',
      });
    }

    if (!pixelRow || !pixelRow.ativo || !pixelRow.pixel_id || !pixelRow.capi_access_token_encrypted) {
      return res.status(200).json({
        success: true,
        skipped: true,
        reason: 'Rastreamento CAPI inativo ou sem token configurado.',
      });
    }

    // Deduplicação por event_id
    const { data: existingEventLog } = await serviceClient
      .from('pixels_eventos_logs')
      .select('id')
      .eq('restaurante_id', cleanRestauranteId)
      .eq('event_name', cleanEventName)
      .eq('event_id', cleanEventId)
      .eq('status', 'enviado')
      .maybeSingle();

    if (existingEventLog) {
      return res.status(200).json({ success: true, deduplicated: true });
    }

    let decryptedToken = '';
    try {
      decryptedToken = decryptPixelSecret(pixelRow.capi_access_token_encrypted);
    } catch {
      await serviceClient.from('pixels_eventos_logs').insert({
        empresa_id: restRow.empresa_id,
        restaurante_id: cleanRestauranteId,
        plataforma: 'meta',
        event_name: cleanEventName,
        event_id: cleanEventId,
        origem: 'capi',
        status: 'erro',
        http_status: 500,
        error_message: 'Falha ao descriptografar token CAPI no servidor (verifique PIXELS_ENCRYPTION_KEY).',
        moeda: 'BRL',
      });
      return res.status(500).json({ success: false, error: 'Configuração de criptografia da CAPI inválida.' });
    }

    let verifiedPedidoId: string | null = null;
    let finalCustomData: Record<string, any> | undefined;
    let dbCustomerData: {
      name?: string;
      phone?: string;
      email?: string;
      city?: string;
      state?: string;
      zip?: string;
    } = {};

    // Para Purchase, NUNCA confiar em valores enviados pelo navegador: consultar o pedido real no banco
    if (cleanEventName === 'Purchase') {
      const cleanPedidoId = String(pedidoId || '').trim();
      if (!cleanPedidoId || !UUID_REGEX.test(cleanPedidoId)) {
        return res.status(400).json({
          success: false,
          error: 'pedidoId válido é obrigatório para registrar Purchase.',
        });
      }

      const { data: pedidoRow, error: pedidoErr } = await serviceClient
        .from('pedidos')
        .select('id, restaurante_id, empresa_id, cliente_id, codigo_pedido, valor_subtotal, valor_desconto, taxa_entrega, valor_total, created_at')
        .eq('id', cleanPedidoId)
        .eq('restaurante_id', cleanRestauranteId)
        .maybeSingle();

      if (pedidoErr || !pedidoRow) {
        return res.status(404).json({
          success: false,
          error: 'Pedido não encontrado para este restaurante.',
        });
      }

      // Garantia extra de deduplicação por pedido_id
      const { data: existingPurchaseLog } = await serviceClient
        .from('pixels_eventos_logs')
        .select('id')
        .eq('restaurante_id', cleanRestauranteId)
        .eq('pedido_id', cleanPedidoId)
        .eq('event_name', 'Purchase')
        .eq('origem', 'capi')
        .eq('status', 'enviado')
        .maybeSingle();

      if (existingPurchaseLog) {
        return res.status(200).json({ success: true, deduplicated: true });
      }

      verifiedPedidoId = pedidoRow.id;

      const { data: itensRows } = await serviceClient
        .from('pedido_itens')
        .select('produto_id, nome_produto, quantidade, preco_unitario')
        .eq('pedido_id', pedidoRow.id);

      const safeItems = Array.isArray(itensRows) ? itensRows : [];
      const contentIds = safeItems
        .map((item: any) => String(item.produto_id || item.nome_produto || '').trim())
        .filter(Boolean);
      const contents = safeItems.map((item: any) => ({
        id: String(item.produto_id || item.nome_produto || 'item'),
        quantity: Math.max(1, Number(item.quantidade || 1)),
        item_price: Number(item.preco_unitario || 0),
        ...(item.nome_produto ? { title: String(item.nome_produto) } : {}),
      }));
      const numItems = safeItems.reduce(
        (acc: number, item: any) => acc + Math.max(1, Number(item.quantidade || 1)),
        0
      );

      finalCustomData = {
        currency: 'BRL',
        value: Number(pedidoRow.valor_total || 0),
        order_id: String(pedidoRow.codigo_pedido || pedidoRow.id),
        content_type: 'product',
        ...(contentIds.length > 0 ? { content_ids: contentIds } : {}),
        ...(contents.length > 0 ? { contents } : {}),
        ...(numItems > 0 ? { num_items: numItems } : {}),
      };

      if (pedidoRow.cliente_id) {
        const [{ data: cliRow }, { data: addrRow }] = await Promise.all([
          serviceClient
            .from('clientes')
            .select('nome, telefone, email')
            .eq('id', pedidoRow.cliente_id)
            .eq('restaurante_id', cleanRestauranteId)
            .maybeSingle(),
          serviceClient
            .from('enderecos_clientes')
            .select('cidade, estado, cep')
            .eq('cliente_id', pedidoRow.cliente_id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        if (cliRow) {
          dbCustomerData = {
            name: cliRow.nome || undefined,
            phone: cliRow.telefone || undefined,
            email: cliRow.email || undefined,
            city: addrRow?.cidade || undefined,
            state: addrRow?.estado || undefined,
            zip: addrRow?.cep || undefined,
          };
        }
      }
    } else if (customData && typeof customData === 'object') {
      const sanitizedContents = Array.isArray(customData.contents)
        ? customData.contents
            .slice(0, 50)
            .map((c: any) => ({
              id: String(c?.id || '').slice(0, 100),
              quantity: Math.max(1, Math.min(999, Number(c?.quantity || 1))),
              ...(Number.isFinite(Number(c?.item_price)) && Number(c?.item_price) >= 0
                ? { item_price: Number(c.item_price) }
                : {}),
              ...(typeof c?.title === 'string' && c.title.trim()
                ? { title: c.title.trim().slice(0, 150) }
                : {}),
            }))
            .filter((c: any) => Boolean(c.id))
        : undefined;

      const sanitizedIds = Array.isArray(customData.content_ids)
        ? customData.content_ids
            .slice(0, 50)
            .map((id: any) => String(id || '').trim().slice(0, 100))
            .filter(Boolean)
        : undefined;

      finalCustomData = {
        currency: 'BRL',
        ...(Number.isFinite(Number(customData.value)) && Number(customData.value) >= 0
          ? { value: Number(customData.value) }
          : {}),
        ...(typeof customData.content_name === 'string' && customData.content_name.trim()
          ? { content_name: customData.content_name.trim().slice(0, 150) }
          : {}),
        ...(customData.content_type === 'product' || customData.content_type === 'product_group'
          ? { content_type: customData.content_type }
          : { content_type: 'product' }),
        ...(sanitizedIds && sanitizedIds.length > 0 ? { content_ids: sanitizedIds } : {}),
        ...(sanitizedContents && sanitizedContents.length > 0 ? { contents: sanitizedContents } : {}),
        ...(Number.isFinite(Number(customData.num_items)) && Number(customData.num_items) > 0
          ? { num_items: Math.min(999, Math.round(Number(customData.num_items))) }
          : {}),
      };
    }

    // Construir user_data com atribuição real e SHA-256 nos dados pessoais disponíveis (sem inventar dados)
    const userData: Record<string, any> = {};
    if (clientIp && clientIp !== 'unknown') {
      userData.client_ip_address = clientIp;
    }
    if (typeof req.headers['user-agent'] === 'string' && req.headers['user-agent']) {
      userData.client_user_agent = req.headers['user-agent'];
    }

    const cookieFbp = extractCookieFromRequest(req.headers.cookie, '_fbp');
    const cookieFbc = extractCookieFromRequest(req.headers.cookie, '_fbc');
    const effectiveFbp = typeof fbp === 'string' && fbp.trim() ? fbp.trim().slice(0, 200) : cookieFbp;
    let effectiveFbc = typeof fbc === 'string' && fbc.trim() ? fbc.trim().slice(0, 250) : cookieFbc;
    if (!effectiveFbc && typeof fbclid === 'string' && fbclid.trim()) {
      effectiveFbc = `fb.1.${Math.floor(Date.now() / 1000)}.${fbclid.trim().slice(0, 200)}`;
    }
    if (effectiveFbp) userData.fbp = effectiveFbp;
    if (effectiveFbc) userData.fbc = effectiveFbc;

    const mergedName = dbCustomerData.name || rawUserData?.name;
    const mergedPhone = dbCustomerData.phone || rawUserData?.phone;
    const mergedEmail = dbCustomerData.email || rawUserData?.email;
    const mergedCity = dbCustomerData.city || rawUserData?.city;
    const mergedState = dbCustomerData.state || rawUserData?.state;
    const mergedZip = dbCustomerData.zip || rawUserData?.zip;

    const hashedEmail =
      typeof mergedEmail === 'string' && mergedEmail.trim().includes('@')
        ? hashMetaSha256(mergedEmail.trim().toLowerCase())
        : null;
    if (hashedEmail) userData.em = [hashedEmail];

    const hashedPhone = normalizePhoneForMetaHash(mergedPhone);
    if (hashedPhone) userData.ph = [hashedPhone];

    const { fn, ln } = splitAndHashNameForMeta(mergedName);
    if (fn) userData.fn = [fn];
    if (ln) userData.ln = [ln];

    const hashedCity = normalizeCityForMetaHash(mergedCity);
    if (hashedCity) userData.ct = [hashedCity];

    const hashedState = normalizeStateForMetaHash(mergedState);
    if (hashedState) userData.st = [hashedState];

    const hashedZip = normalizeZipForMetaHash(mergedZip);
    if (hashedZip) userData.zp = [hashedZip];

    if (hashedPhone || hashedEmail || hashedCity || hashedState || hashedZip) {
      userData.country = [hashMetaSha256('br')];
    }

    let safeSourceUrl: string | undefined;
    const candidateUrl =
      typeof eventSourceUrl === 'string' && eventSourceUrl.trim()
        ? eventSourceUrl.trim()
        : typeof req.headers.referer === 'string'
        ? req.headers.referer
        : '';
    if (candidateUrl && /^https?:\/\//i.test(candidateUrl)) {
      safeSourceUrl = candidateUrl.slice(0, 1000);
    }

    const eventPayload: Record<string, any> = {
      event_name: cleanEventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: cleanEventId,
      action_source: 'website',
      ...(safeSourceUrl ? { event_source_url: safeSourceUrl } : {}),
      user_data: userData,
      ...(finalCustomData ? { custom_data: finalCustomData } : {}),
    };

    const metaResponse = await sendEventToMetaCapi({
      pixelId: pixelRow.pixel_id,
      accessToken: decryptedToken,
      testEventCode: pixelRow.test_event_code || null,
      eventPayload,
    });

    await serviceClient.from('pixels_eventos_logs').insert({
      empresa_id: restRow.empresa_id,
      restaurante_id: cleanRestauranteId,
      plataforma: 'meta',
      event_name: cleanEventName,
      event_id: cleanEventId,
      pedido_id: verifiedPedidoId,
      origem: 'capi',
      status: metaResponse.ok ? 'enviado' : 'erro',
      http_status: metaResponse.httpStatus,
      error_message: metaResponse.errorMessage,
      events_received: metaResponse.eventsReceived,
      fbtrace_id: metaResponse.fbtraceId,
      test_event_code: pixelRow.test_event_code || null,
      event_source_url: safeSourceUrl || null,
      valor: typeof finalCustomData?.value === 'number' ? finalCustomData.value : null,
      moeda: 'BRL',
    });

    if (!metaResponse.ok) {
      return res.status(502).json({
        success: false,
        error: 'Falha ao enviar evento à Meta Conversions API.',
      });
    }

    return res.status(200).json({
      success: true,
      eventId: cleanEventId,
      eventsReceived: metaResponse.eventsReceived,
    });
  } catch (err: any) {
    console.error('[API /api/pixels/meta/event Error]:', err);
    return res.status(500).json({ success: false, error: 'Erro ao processar evento de conversão.' });
  }
});

// 8. POST /api/public/customer-order-numbers: Retorna o número oficial (codigo_pedido / numero_pedido) dos pedidos do cliente autenticado
app.post('/api/public/customer-order-numbers', async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
    }

    const { restauranteId, orderIds } = req.body || {};
    const cleanRestauranteId = String(restauranteId || '').trim();
    if (!cleanRestauranteId || !UUID_REGEX.test(cleanRestauranteId)) {
      return res.status(400).json({ success: false, error: 'restauranteId inválido.' });
    }

    const cleanOrderIds = Array.isArray(orderIds)
      ? Array.from(
          new Set(
            orderIds
              .map((id: any) => String(id || '').trim())
              .filter((id: string) => UUID_REGEX.test(id))
          )
        ).slice(0, 100)
      : [];

    if (cleanOrderIds.length === 0) {
      return res.status(200).json({ success: true, codes: {} });
    }

    const authClient = getBackendSupabase();
    const { data: authData, error: authErr } = await authClient.auth.getUser(token);
    if (authErr || !authData?.user?.id) {
      return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
    }

    const serviceClient = getServiceRoleSupabase();
    if (!serviceClient) {
      return res.status(200).json({ success: true, codes: {} });
    }

    const authUser = authData.user;
    const authEmail = String(authUser.email || '').trim().toLowerCase();
    let emailPhone = '';
    const emailMatch = authEmail.match(/^cliente_([0-9a-f]{32})_(\d{10,15})@delivery\.app$/i);
    if (emailMatch && emailMatch[1].toLowerCase() === cleanRestauranteId.replace(/-/g, '').toLowerCase()) {
      emailPhone = emailMatch[2];
    }

    // Buscar clientes vinculados a este usuário autenticado neste restaurante
    const { data: clienteRows } = await serviceClient
      .from('clientes')
      .select('id, telefone')
      .eq('restaurante_id', cleanRestauranteId)
      .eq('auth_user_id', authUser.id);

    const allowedClienteIds = new Set<string>();
    const allowedPhones = new Set<string>();
    if (emailPhone) allowedPhones.add(emailPhone);

    if (Array.isArray(clienteRows)) {
      for (const c of clienteRows) {
        if (c?.id) allowedClienteIds.add(String(c.id));
        const digits = String(c?.telefone || '').replace(/\D/g, '');
        if (digits.length >= 10) allowedPhones.add(digits);
      }
    }

    if (allowedClienteIds.size === 0 && allowedPhones.size === 0) {
      return res.status(200).json({ success: true, codes: {} });
    }

    const { data: pedidoRows, error: pedidosErr } = await serviceClient
      .from('pedidos')
      .select('*, clientes ( telefone )')
      .eq('restaurante_id', cleanRestauranteId)
      .in('id', cleanOrderIds);

    if (pedidosErr || !Array.isArray(pedidoRows)) {
      return res.status(200).json({ success: true, codes: {} });
    }

    const codes: Record<string, string> = {};
    for (const p of pedidoRows) {
      const pClienteId = p?.cliente_id ? String(p.cliente_id) : '';
      const pPhone = String(p?.clientes?.telefone || p?.cliente_telefone || '').replace(/\D/g, '');

      const isOwner =
        (pClienteId && allowedClienteIds.has(pClienteId)) ||
        (pPhone && allowedPhones.has(pPhone));

      if (!isOwner) continue;

      const candidates = [
        p.codigo_pedido,
        p.numero_pedido,
        p.numero_sequencial,
        p.numero,
        p.codigo,
      ];

      for (const candidate of candidates) {
        if (candidate === null || candidate === undefined) continue;
        const cleaned = String(candidate).replace(/^#+/, '').trim();
        if (!cleaned || /^-+$/.test(cleaned)) continue;
        codes[p.id] =
          /^\d+$/.test(cleaned) && cleaned.length < 4
            ? `#${cleaned.padStart(4, '0')}`
            : `#${cleaned}`;
        break;
      }
    }

    return res.status(200).json({ success: true, codes });
  } catch (err: any) {
    console.error('[API /api/public/customer-order-numbers Error]:', err);
    return res.status(200).json({ success: true, codes: {} });
  }
});

// Middleware global de tratamento de erros para rotas da API
app.use('/api', (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[API Global Error Handler]:', err);
  res.setHeader('Content-Type', 'application/json');
  res.status(500).json({
    success: false,
    error: err?.message || 'Erro interno no servidor',
  });
});

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;

if (!process.env.VERCEL) {
  startServer();
}
