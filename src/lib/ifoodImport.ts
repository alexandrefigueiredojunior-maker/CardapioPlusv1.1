import { supabase } from './supabase';

export interface ImportIfoodResult {
  success: boolean;
  message: string;
  data?: {
    restaurantName?: string;
    categoriesCount: number;
    productsCount: number;
    groupsCount: number;
    imagesUploadedCount: number;
  };
  error?: string;
}

/**
 * Envia o JSON copiado da API do iFood (data.menu) para processamento e inserção no banco
 */
export async function importIfoodJson(
  restauranteId: string,
  jsonData: string | object
): Promise<ImportIfoodResult> {
  if (!jsonData) {
    throw new Error('Por favor, cole o JSON do cardápio do iFood.');
  }

  if (!restauranteId) {
    throw new Error('ID do restaurante não identificado.');
  }

  // Validação preliminar do JSON
  let parsed: any;
  if (typeof jsonData === 'string') {
    const trimmed = jsonData.trim();
    if (!trimmed) {
      throw new Error('O campo de JSON está vazio. Cole a resposta copiada da aba Network.');
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (parseErr: any) {
      throw new Error(`JSON com formato inválido: ${parseErr.message}`);
    }
  } else {
    parsed = jsonData;
  }

  // Verifica se o JSON parece conter a estrutura do iFood
  const hasMenu =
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

  if (!hasMenu) {
    throw new Error(
      'O JSON colado não contém a estrutura de catálogo do iFood (data.menu ou lista de categorias). Certifique-se de ter copiado a resposta completa da rota catalog ou menu.'
    );
  }

  let token = '';
  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      token = sessionData.session?.access_token || '';
    } catch (e) {
      console.warn('Erro ao obter sessão auth para importação iFood:', e);
    }
  }

  let response: Response;
  try {
    response = await fetch('/api/cardapio/import-ifood', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        restauranteId,
        jsonData: parsed,
      }),
    });
  } catch (netErr: any) {
    throw new Error(
      `Falha na conexão com o servidor: ${netErr?.message || 'Verifique se o backend está em execução.'}`
    );
  }

  if (!response.ok) {
    let errorText = '';
    try {
      errorText = await response.text();
      try {
        const parsedErr = JSON.parse(errorText);
        if (parsedErr?.error) {
          errorText = parsedErr.error;
        }
      } catch {
        // Mantém erro original
      }
    } catch {
      errorText = response.statusText || 'Sem detalhes';
    }

    throw new Error(`Erro HTTP ${response.status}: ${errorText || 'Falha ao processar requisição'}`);
  }

  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(`Erro HTTP ${response.status}: O servidor retornou uma resposta vazia.`);
  }

  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch (parseErr: any) {
    throw new Error(`Erro ao interpretar resposta do servidor: ${rawText.slice(0, 150)}`);
  }

  if (!data.success) {
    throw new Error(data.error || 'Ocorreu um erro ao importar o JSON do iFood.');
  }

  return data;
}

/**
 * Envia a URL do iFood para o backend processar a extração e cadastro dos produtos
 */
export async function importIfoodMenu(
  restauranteId: string,
  ifoodUrl: string
): Promise<ImportIfoodResult> {
  if (!ifoodUrl || !ifoodUrl.trim()) {
    throw new Error('Por favor, informe o link do restaurante no iFood.');
  }

  if (!restauranteId) {
    throw new Error('ID do restaurante não identificado.');
  }

  let token = '';
  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      token = sessionData.session?.access_token || '';
    } catch (e) {
      console.warn('Erro ao obter sessão auth para importação iFood:', e);
    }
  }

  let response: Response;
  try {
    response = await fetch('/api/cardapio/import-ifood', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        restauranteId,
        url: ifoodUrl.trim(),
      }),
    });
  } catch (netErr: any) {
    throw new Error(
      `Falha na conexão com o servidor: ${netErr?.message || 'Verifique se o backend está em execução.'}`
    );
  }

  // 1. Se a resposta não for OK, captura o texto e lança um erro legível com o status HTTP
  if (!response.ok) {
    let errorText = '';
    try {
      errorText = await response.text();
      // Tenta extrair mensagem amigável caso seja JSON
      try {
        const parsedErr = JSON.parse(errorText);
        if (parsedErr?.error) {
          errorText = parsedErr.error;
        }
      } catch {
        // Mantém o texto bruto se não for JSON
      }
    } catch {
      errorText = response.statusText || 'Sem detalhes';
    }

    throw new Error(`Erro HTTP ${response.status}: ${errorText || 'Falha ao processar requisição'}`);
  }

  // 2. Se a resposta for OK, faz o parse seguro do JSON
  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(`Erro HTTP ${response.status}: O servidor retornou uma resposta vazia.`);
  }

  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch (parseErr: any) {
    throw new Error(`Erro ao interpretar resposta do servidor: ${rawText.slice(0, 150)}`);
  }

  if (!data.success) {
    throw new Error(data.error || 'Ocorreu um erro ao importar o cardápio do iFood.');
  }

  return data;
}
