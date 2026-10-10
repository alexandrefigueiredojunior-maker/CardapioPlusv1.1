import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { fetchIfoodCatalogFromUrl, importIfoodCatalogToDatabase, normalizeIfoodCatalog } from './src/server/ifoodScraper';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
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

startServer();
