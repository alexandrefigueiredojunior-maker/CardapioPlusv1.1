import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';

export interface ExtractedAdicional {
  name: string;
  description?: string;
  price: number;
  order: number;
}

export interface ExtractedGrupoAdicional {
  name: string;
  description?: string;
  mandatory: boolean;
  min: number;
  max: number;
  options: ExtractedAdicional[];
}

export interface ExtractedProduto {
  name: string;
  description?: string;
  price: number;
  promoPrice?: number | null;
  imageUrl?: string;
  order: number;
  optionGroups?: ExtractedGrupoAdicional[];
}

export interface ExtractedCategoria {
  name: string;
  order: number;
  products: ExtractedProduto[];
}

export interface ExtractedCatalogResult {
  restaurantName?: string;
  merchantId?: string;
  categories: ExtractedCategoria[];
}

/**
 * Normaliza valores de preço do iFood (reais, centavos ou strings formatadas)
 */
export function parsePrice(val: any): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') {
    return val;
  }
  if (typeof val === 'string') {
    const clean = val.replace(/[^\d.,]/g, '').replace(',', '.');
    const parsed = parseFloat(clean);
    return isNaN(parsed) ? 0 : parsed;
  }
  if (typeof val === 'object' && val.value !== undefined) {
    return parsePrice(val.value);
  }
  return 0;
}

/**
 * Extrai o UUID do restaurante do iFood a partir de uma URL ou texto direto
 */
export function extractMerchantIdFromUrl(urlOrText: string): string | null {
  const trimmed = urlOrText.trim();
  const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const match = trimmed.match(uuidRegex);
  return match ? match[0] : null;
}

/**
 * Monta URL de imagem completa do iFood se for caminho relativo ou hash
 */
export function formatIfoodImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    return rawUrl;
  }
  const cleanPath = rawUrl.replace(/^\/+/, '');
  if (cleanPath.startsWith('image/upload/')) {
    return `https://static-images.ifood.com.br/${cleanPath}`;
  }
  return `https://static-images.ifood.com.br/static/images/products/${cleanPath}`;
}

/**
 * Faz o download de uma imagem externa e envia para o bucket 'cardapio-imagens' no Supabase Storage
 */
export async function downloadAndUploadImageToStorage(
  supabaseClient: any,
  imageUrl: string,
  restauranteId: string
): Promise<string> {
  if (!imageUrl || !imageUrl.startsWith('http')) {
    return imageUrl;
  }

  try {
    const res = await fetch(imageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://www.ifood.com.br/',
      },
    });

    if (!res.ok) {
      return imageUrl;
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = res.headers.get('content-type') || 'image/jpeg';

    let ext = 'jpg';
    if (contentType.includes('png')) ext = 'png';
    else if (contentType.includes('webp')) ext = 'webp';
    else if (contentType.includes('gif')) ext = 'gif';

    const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${ext}`;
    const filePath = `restaurantes/${restauranteId}/produtos/${fileName}`;

    const { error: uploadError } = await supabaseClient.storage
      .from('cardapio-imagens')
      .upload(filePath, buffer, {
        contentType,
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadError) {
      console.warn('[iFood Scraper] Falha no storage upload:', uploadError.message);
      return imageUrl;
    }

    const { data: publicUrlData } = supabaseClient.storage
      .from('cardapio-imagens')
      .getPublicUrl(filePath);

    return publicUrlData?.publicUrl || imageUrl;
  } catch (err: any) {
    console.warn('[iFood Scraper] Erro ao processar foto:', err?.message || err);
    return imageUrl;
  }
}

/**
 * Extrai categorias, produtos e complementos a partir do formato oficial da API site-api do iFood
 */
export function normalizeIfoodCatalog(catalogData: any): ExtractedCatalogResult {
  const result: ExtractedCatalogResult = {
    restaurantName: undefined,
    categories: [],
  };

  if (!catalogData) return result;

  // 1. Extrair nome do restaurante
  if (catalogData.restaurant?.name) {
    result.restaurantName = catalogData.restaurant.name;
  } else if (catalogData.merchant?.name) {
    result.restaurantName = catalogData.merchant.name;
  } else if (catalogData.data?.menu?.restaurant?.name) {
    result.restaurantName = catalogData.data.menu.restaurant.name;
  } else if (catalogData.data?.merchant?.name) {
    result.restaurantName = catalogData.data.merchant.name;
  }

  // 2. Identificar listas de categorias em diferentes estruturas do iFood
  let rawCategories: any[] = [];

  if (Array.isArray(catalogData)) {
    rawCategories = catalogData;
  } else if (Array.isArray(catalogData.data)) {
    rawCategories = catalogData.data;
  } else if (Array.isArray(catalogData.data?.menu)) {
    rawCategories = catalogData.data.menu;
  } else if (Array.isArray(catalogData.data?.categories)) {
    rawCategories = catalogData.data.categories;
  } else if (Array.isArray(catalogData.data?.catalog)) {
    rawCategories = catalogData.data.catalog;
  } else if (Array.isArray(catalogData.categories)) {
    rawCategories = catalogData.categories;
  } else if (Array.isArray(catalogData.menu)) {
    rawCategories = catalogData.menu;
  } else if (Array.isArray(catalogData.catalog)) {
    rawCategories = catalogData.catalog;
  } else if (Array.isArray(catalogData.itens) || Array.isArray(catalogData.items)) {
    rawCategories = [
      {
        name: 'Geral',
        itens: catalogData.itens || catalogData.items,
      },
    ];
  } else if (catalogData.props?.pageProps) {
    const pageProps = catalogData.props.pageProps;
    if (pageProps.restaurant?.name) result.restaurantName = pageProps.restaurant.name;
    if (pageProps.merchant?.name) result.restaurantName = pageProps.merchant.name;

    if (Array.isArray(pageProps.catalog)) {
      rawCategories = pageProps.catalog;
    } else if (Array.isArray(pageProps.menu)) {
      rawCategories = pageProps.menu;
    } else if (Array.isArray(pageProps.categories)) {
      rawCategories = pageProps.categories;
    } else if (pageProps.initialState?.menu?.categories) {
      rawCategories = pageProps.initialState.menu.categories;
    }
  }

  let catIndex = 0;
  for (const rawCat of rawCategories) {
    const catName =
      rawCat.name ||
      rawCat.title ||
      rawCat.template ||
      rawCat.descricao ||
      rawCat.categoryName ||
      `Categoria ${catIndex + 1}`;

    const rawItems =
      rawCat.itens ||
      rawCat.items ||
      rawCat.products ||
      rawCat.itensCardapio ||
      rawCat.elements ||
      rawCat.categoryItems ||
      [];

    const products: ExtractedProduto[] = [];
    let prodIndex = 0;

    for (const rawProd of rawItems) {
      let prodName = '';
      let prodDesc = '';

      if (rawProd.details !== undefined && rawProd.details !== null && rawProd.description) {
        prodName = String(rawProd.description).trim();
        prodDesc = String(rawProd.details).trim();
      } else if (rawProd.name) {
        prodName = String(rawProd.name).trim();
        prodDesc = String(rawProd.description || rawProd.details || '').trim();
      } else {
        prodName = String(
          rawProd.description ||
          rawProd.title ||
          rawProd.nome ||
          rawProd.productName ||
          ''
        ).trim();
        prodDesc = String(rawProd.details || rawProd.descricao || '').trim();
      }

      if (!prodName) continue;

      const unitPrice = parsePrice(rawProd.unitPrice);
      const unitMinPrice = parsePrice(rawProd.unitMinPrice);
      const fallbackPrice = parsePrice(
        rawProd.price ??
        rawProd.preco ??
        rawProd.originalPrice ??
        rawProd.value ??
        0
      );
      const price = unitPrice > 0 ? unitPrice : (unitMinPrice > 0 ? unitMinPrice : fallbackPrice);

      const rawOriginalPrice = rawProd.originalPrice || rawProd.precoOriginal;
      const promoPrice =
        rawOriginalPrice && price && parsePrice(rawOriginalPrice) > price
          ? parsePrice(rawOriginalPrice)
          : null;

      // Imagem
      const rawImage =
        rawProd.logoUrl ||
        rawProd.imagePath ||
        rawProd.imageUrl ||
        rawProd.image ||
        rawProd.resources?.[0]?.fileName ||
        rawProd.resources?.[0] ||
        rawProd.photo ||
        rawProd.thumbnailUrl;

      const formattedImage = formatIfoodImageUrl(typeof rawImage === 'string' ? rawImage : rawImage?.fileName);

      // Grupos de adicionais / complementos
      const optionGroups: ExtractedGrupoAdicional[] = [];
      const rawGroups =
        rawProd.choices ||
        rawProd.garnishItens ||
        rawProd.garnishGroups ||
        rawProd.optionGroups ||
        rawProd.options ||
        rawProd.complements ||
        rawProd.groups ||
        [];

      let groupIndex = 0;
      for (const rawGroup of rawGroups) {
        const groupName =
          rawGroup.name || rawGroup.title || rawGroup.nome || `Opções ${groupIndex + 1}`;
        const min = Number(rawGroup.min ?? rawGroup.minChoice ?? rawGroup.minimum ?? 0);
        const max = Number(rawGroup.max ?? rawGroup.maxChoice ?? rawGroup.maximum ?? 1);
        const mandatory = Boolean(rawGroup.mandatory ?? rawGroup.obrigatorio ?? min > 0);

        const rawOptions =
          rawGroup.options ||
          rawGroup.itens ||
          rawGroup.items ||
          rawGroup.garnishItens ||
          rawGroup.choices ||
          [];

        const options: ExtractedAdicional[] = [];
        let optIndex = 0;
        for (const rawOpt of rawOptions) {
          const optName = rawOpt.name || rawOpt.title || rawOpt.nome;
          if (!optName) continue;

          const optPrice = parsePrice(
            rawOpt.unitPrice ?? rawOpt.price ?? rawOpt.preco ?? rawOpt.value ?? 0
          );
          const optDesc = rawOpt.description || rawOpt.descricao || undefined;

          options.push({
            name: optName,
            description: optDesc,
            price: optPrice,
            order: optIndex++,
          });
        }

        if (options.length > 0) {
          optionGroups.push({
            name: groupName,
            description: rawGroup.description || undefined,
            mandatory,
            min,
            max: Math.max(max, 1),
            options,
          });
          groupIndex++;
        }
      }

      products.push({
        name: prodName,
        description: prodDesc || undefined,
        price,
        promoPrice,
        imageUrl: formattedImage,
        order: prodIndex++,
        optionGroups: optionGroups.length > 0 ? optionGroups : undefined,
      });
    }

    if (products.length > 0) {
      result.categories.push({
        name: catName,
        order: catIndex++,
        products,
      });
    }
  }

  return result;
}

/**
 * Extrai e normaliza um bloco JSON a partir de texto
 */
function cleanAndParseJson(text: string): any {
  let cleaned = text.trim();
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    cleaned = codeBlockMatch[1].trim();
  } else {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }
  }
  return JSON.parse(cleaned);
}

/**
 * Fallback inteligente com Gemini Flash usando Google Search Grounding quando disponível
 */
export async function extractIfoodWithGeminiSearch(urlOrText: string): Promise<ExtractedCatalogResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }

  const modelsToTry = ['gemini-3.7-flash', 'gemini-3.6-flash'];

  for (const modelName of modelsToTry) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Você é um extrator especialista de cardápio do iFood Brasil altamente preciso.
Analise o seguinte link ou restaurante no iFood: ${urlOrText}

Acesse e pesquise os dados mais recentes do cardápio público deste restaurante no iFood e retorne TODOS os itens, categorias, descrições, preços e adicionais/complementos disponíveis.

Retorne ESTRITAMENTE um objeto JSON válido com a seguinte estrutura:
{
  "restaurantName": "Nome do restaurante",
  "categories": [
    {
      "name": "Nome da Categoria",
      "products": [
        {
          "name": "Nome do Produto",
          "description": "Descrição detalhada do produto",
          "price": 25.90,
          "promoPrice": 19.90,
          "imageUrl": "https://static-images.ifood.com.br/image/upload/...",
          "optionGroups": [
            {
              "name": "Escolha o molho",
              "mandatory": false,
              "min": 0,
              "max": 2,
              "options": [
                {
                  "name": "Molho Especial",
                  "description": "Molho da casa",
                  "price": 3.50
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}

Garanta que os preços sejam numéricos decimais válidos em Reais (ex: 29.90). Se não encontrar adicionais, deixe optionGroups vazio.`;

      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const responseText = response.text?.trim();
      if (!responseText) continue;

      const parsed = cleanAndParseJson(responseText);
      const normalized = normalizeIfoodCatalog(parsed);

      if (normalized.categories.length > 0) {
        console.log(`[iFood Scraper] Gemini (${modelName}) extraiu com sucesso ${normalized.categories.length} categorias e ${normalized.categories.reduce((acc, c) => acc + c.products.length, 0)} produtos.`);
        return normalized;
      }
    } catch (err: any) {
      // Ignora silenciosamente se atingir quota ou falhar
      console.warn(`[iFood Gemini Fallback] Tentativa com ${modelName} falhou:`, err?.message || err);
    }
  }

  return null;
}

/**
 * Raspa e obtém os dados públicos do cardápio do iFood utilizando o endpoint oficial do iFood:
 * GET https://www.ifood.com.br/site-api/v1/merchants/restaurant/{merchantId}/catalog
 */
export async function fetchIfoodCatalogFromUrl(rawInput: string): Promise<ExtractedCatalogResult> {
  const input = rawInput.trim();

  // 1. Se o usuário colou diretamente um JSON
  if (input.startsWith('{') || input.startsWith('[')) {
    try {
      const directJson = JSON.parse(input);
      const normalized = normalizeIfoodCatalog(directJson);
      if (normalized.categories.length > 0) {
        return normalized;
      }
    } catch (e) {
      // continua
    }
  }

  // 2. Extrai o merchantId (UUID) da URL ou do texto
  let merchantUuid = extractMerchantIdFromUrl(input);

  // Headers de navegador
  const browserHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    Referer: 'https://www.ifood.com.br/',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
  };

  // Se não encontrou o UUID diretamente e é uma URL, tenta buscar a página para localizar o merchantId
  if (!merchantUuid && (input.includes('http') || input.includes('ifood.com.br'))) {
    const formattedUrl = input.startsWith('http') ? input : `https://${input}`;
    try {
      const pageRes = await fetch(formattedUrl, {
        headers: {
          ...browserHeaders,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
      });

      if (pageRes.ok) {
        const pageHtml = await pageRes.text();
        const finalUrl = pageRes.url;
        if (finalUrl) {
          merchantUuid = extractMerchantIdFromUrl(finalUrl);
        }

        if (!merchantUuid) {
          const htmlUuidMatch =
            pageHtml.match(/"merchantId"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/i) ||
            pageHtml.match(/"id"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/i) ||
            pageHtml.match(/"restaurantId"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/i) ||
            pageHtml.match(/merchant\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);

          if (htmlUuidMatch && htmlUuidMatch[1]) {
            merchantUuid = htmlUuidMatch[1];
          }
        }

        // Se a página já continha o __NEXT_DATA__ com o catálogo renderizado
        const nextDataMatch = pageHtml.match(
          /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
        );
        if (nextDataMatch && nextDataMatch[1]) {
          try {
            const nextDataParsed = JSON.parse(nextDataMatch[1]);
            const normalized = normalizeIfoodCatalog(nextDataParsed);
            if (normalized.categories.length > 0) {
              return normalized;
            }
          } catch (e) {
            console.warn('[iFood Scraper] Falha ao parsear __NEXT_DATA__:', e);
          }
        }
      }
    } catch (err: any) {
      console.warn('[iFood Scraper] Falha ao consultar HTML da URL:', err?.message);
    }
  }

  // 3. Consulta as rotas da API pública do iFood priorizando a rota oficial solicitada
  if (merchantUuid) {
    const endpointsToTry = [
      // Rota oficial do catálogo público do iFood
      `https://www.ifood.com.br/site-api/v1/merchants/restaurant/${merchantUuid}/catalog`,
      `https://www.ifood.com.br/site-api/v1/merchants/${merchantUuid}/catalog`,
      `https://marketplace.ifood.com.br/v2/merchants/${merchantUuid}/catalog`,
      `https://marketplace.ifood.com.br/v1/merchants/${merchantUuid}/catalog`,
      `https://marketplace.ifood.com.br/v1/merchants/${merchantUuid}/menu`,
      `https://www.ifood.com.br/bff/v1/merchants/${merchantUuid}/catalog`,
    ];

    for (const endpoint of endpointsToTry) {
      try {
        console.log(`[iFood Scraper] Consultando endpoint: ${endpoint}`);
        const apiRes = await fetch(endpoint, {
          headers: browserHeaders,
        });

        if (apiRes.ok) {
          const apiJson = await apiRes.json();
          const normalized = normalizeIfoodCatalog(apiJson);
          if (normalized.categories.length > 0) {
            normalized.merchantId = merchantUuid;
            console.log(
              `[iFood Scraper] Catálogo obtido com sucesso via ${endpoint} (${normalized.categories.length} categorias).`
            );
            return normalized;
          }
        } else {
          console.warn(`[iFood Scraper] Endpoint retornou status ${apiRes.status}: ${endpoint}`);
        }
      } catch (err: any) {
        console.warn(`[iFood Scraper] Erro no endpoint ${endpoint}:`, err?.message);
      }
    }
  }

  // 4. Tenta fallback inteligente com IA (Gemini 3.7 Flash) caso a chave possua cota
  try {
    const aiCatalog = await extractIfoodWithGeminiSearch(input);
    if (aiCatalog && aiCatalog.categories.length > 0) {
      return aiCatalog;
    }
  } catch (e) {
    // Ignora erro de quota do Gemini
  }

  const helpHint = merchantUuid
    ? `Não foi possível carregar os itens a partir do UUID (${merchantUuid}). Isso ocorre quando a rota da loja exige sessão ativa no navegador. Experimente colar diretamente o JSON do catálogo retornado pelo endpoint oficial do iFood.`
    : `Não foi possível identificar o ID do restaurante nesta URL. Verifique se o link está no formato https://www.ifood.com.br/delivery/... ou informe diretamente o UUID (merchantId) ou o JSON do catálogo.`;

  throw new Error(helpHint);
}

/**
 * Importa o catálogo extraído do iFood gravando diretamente no banco Supabase
 */
export async function importIfoodCatalogToDatabase(params: {
  supabaseClient: any;
  restauranteId: string;
  catalog: ExtractedCatalogResult;
}): Promise<{
  categoriesCount: number;
  productsCount: number;
  groupsCount: number;
  imagesUploadedCount: number;
}> {
  const { supabaseClient, restauranteId, catalog } = params;

  // 1. Obter empresa_id associado ao restaurante
  const { data: restRow, error: restError } = await supabaseClient
    .from('restaurantes')
    .select('id, empresa_id')
    .eq('id', restauranteId)
    .single();

  if (restError || !restRow) {
    throw new Error(`Restaurante não encontrado no banco de dados (${restError?.message || 'ID inválido'}).`);
  }

  const empresaId = restRow.empresa_id;

  // 2. Buscar categorias existentes para reutilizar ou criar conforme necessário
  const { data: existingCats } = await supabaseClient
    .from('categorias')
    .select('id, nome, ordem')
    .eq('restaurante_id', restauranteId);

  const categoryMap = new Map<string, string>(); // nome minúsculo -> id
  let currentCategoryOrder = 0;

  if (existingCats && existingCats.length > 0) {
    for (const c of existingCats) {
      if (c.nome) {
        categoryMap.set(c.nome.trim().toLowerCase(), c.id);
      }
      if (c.ordem !== undefined && c.ordem >= currentCategoryOrder) {
        currentCategoryOrder = c.ordem + 1;
      }
    }
  }

  let categoriesCount = 0;
  let productsCount = 0;
  let groupsCount = 0;
  let imagesUploadedCount = 0;

  for (const cat of catalog.categories) {
    const rawCatName = cat.name.trim();
    if (!rawCatName) continue;

    let categoriaId = categoryMap.get(rawCatName.toLowerCase());

    // Se a categoria ainda não existe, cria no banco
    if (!categoriaId) {
      const { data: newCat, error: catError } = await supabaseClient
        .from('categorias')
        .insert({
          empresa_id: empresaId,
          restaurante_id: restauranteId,
          nome: rawCatName,
          ordem: currentCategoryOrder++,
          status: 'ativo',
        })
        .select('id')
        .single();

      if (catError || !newCat) {
        console.error('[iFood Scraper] Erro ao inserir categoria:', catError);
        continue;
      }

      categoriaId = newCat.id;
      categoryMap.set(rawCatName.toLowerCase(), categoriaId);
      categoriesCount++;
    } else {
      // Já existia
      categoriesCount++;
    }

    let prodOrder = 0;
    for (const prod of cat.products) {
      let finalImageUrl: string | null = null;

      if (prod.imageUrl) {
        try {
          const uploadedUrl = await downloadAndUploadImageToStorage(
            supabaseClient,
            prod.imageUrl,
            restauranteId
          );
          finalImageUrl = uploadedUrl;
          if (uploadedUrl && uploadedUrl !== prod.imageUrl) {
            imagesUploadedCount++;
          }
        } catch (e) {
          finalImageUrl = prod.imageUrl;
        }
      }

      // Inserir Produto
      const baseProductPayload = {
        empresa_id: empresaId,
        restaurante_id: restauranteId,
        categoria_id: categoriaId,
        nome: prod.name.trim(),
        descricao: prod.description?.trim() || null,
        preco: prod.price,
        preco_promocional: prod.promoPrice || null,
        imagem_url: finalImageUrl,
        ordem: prodOrder++,
        status: 'ativo',
      };

      let newProductRes = await supabaseClient
        .from('produtos')
        .insert({
          ...baseProductPayload,
          disponivel: true,
        })
        .select('id')
        .single();

      // Compatibilidade de colunas alternativas no schema
      if (
        newProductRes.error &&
        (newProductRes.error.code === 'PGRST204' || newProductRes.error.message?.includes('disponivel'))
      ) {
        newProductRes = await supabaseClient
          .from('produtos')
          .insert(baseProductPayload)
          .select('id')
          .single();
      }

      if (newProductRes.error || !newProductRes.data) {
        console.error('[iFood Scraper] Erro ao inserir produto:', newProductRes.error);
        continue;
      }

      productsCount++;
      const produtoId = newProductRes.data.id;

      // Inserir Grupos de Adicionais / Complementos do produto (se houver)
      if (prod.optionGroups && prod.optionGroups.length > 0) {
        for (const grp of prod.optionGroups) {
          const { data: newGroup, error: grpError } = await supabaseClient
            .from('grupos_adicionais')
            .insert({
              empresa_id: empresaId,
              restaurante_id: restauranteId,
              nome: grp.name.trim(),
              descricao: grp.description?.trim() || null,
              obrigatorio: grp.mandatory,
              minimo: grp.min,
              maximo: grp.max,
              status: 'ativo',
            })
            .select('id')
            .single();

          if (grpError || !newGroup) {
            console.warn('[iFood Scraper] Erro ao inserir grupo de adicionais:', grpError);
            continue;
          }

          groupsCount++;
          const grupoId = newGroup.id;

          // Vincular na tabela produtos_grupos_adicionais
          try {
            await supabaseClient.from('produtos_grupos_adicionais').insert({
              produto_id: produtoId,
              grupo_id: grupoId,
              ordem: 0,
            });
          } catch (pgaErr) {
            // Ignora se tabela não for usada
          }

          // Inserir cada adicional/opção
          let optOrder = 0;
          for (const opt of grp.options) {
            await supabaseClient.from('adicionais').insert({
              empresa_id: empresaId,
              restaurante_id: restauranteId,
              grupo_id: grupoId,
              nome: opt.name.trim(),
              descricao: opt.description?.trim() || null,
              preco: opt.price,
              ordem: optOrder++,
              status: 'ativo',
            });
          }
        }
      }
    }
  }

  return {
    categoriesCount,
    productsCount,
    groupsCount,
    imagesUploadedCount,
  };
}
