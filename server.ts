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

// Health check endpoint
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
  // Em produção/preview na Vercel, prioriza x-vercel-forwarded-for e usa req.ip (trust proxy = 1) como fallback
  if (isVercelRuntime) {
    const vercelForwardedIp = extractRightmostValidIp(req.headers['x-vercel-forwarded-for']);
    if (vercelForwardedIp) {
      return vercelForwardedIp;
    }

    // Com trust proxy = 1, req.ip resolve o último salto confiável de x-forwarded-for (ignorando prefixos forjados à esquerda)
    const trustedExpressIp = normalizeValidIp(req.ip);
    if (trustedExpressIp) {
      return trustedExpressIp;
    }
  }

  // Em ambiente local/direto (fora do proxy da Vercel), ignora cabeçalhos encaminhados pelo cliente
  const socketIp = normalizeValidIp(req.socket?.remoteAddress) || normalizeValidIp(req.ip);
  return socketIp || 'unknown';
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
