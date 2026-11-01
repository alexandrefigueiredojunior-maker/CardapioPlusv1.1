import { ConfiguracaoIntencao, CategoriaIntencao } from '../types';
import { supabase } from '../lib/supabase';

export interface VariavelSubstituicao {
  tag: string;
  label: string;
  descricao: string;
  exemplo: string;
}

export const VARIAVEIS_DISPONIVEIS: VariavelSubstituicao[] = [
  { tag: '{nome}', label: '{nome}', descricao: 'Nome do cliente', exemplo: 'João' },
  { tag: '{restaurante}', label: '{restaurante}', descricao: 'Nome do seu restaurante', exemplo: 'Life Food' },
  { tag: '{link_cardapio}', label: '{link_cardapio}', descricao: 'Link do cardápio digital', exemplo: 'https://menujunior.app/lifefood' },
  { tag: '{horario_funcionamento}', label: '{horario_funcionamento}', descricao: 'Horários de atendimento', exemplo: 'Terça a Domingo das 18h às 23h30' },
  { tag: '{endereco}', label: '{endereco}', descricao: 'Endereço do estabelecimento', exemplo: 'Av. Paulista, 1000 - Bela Vista' },
  { tag: '{link_localizacao}', label: '{link_localizacao}', descricao: 'Link do mapa no Google Maps', exemplo: 'https://maps.google.com/?q=restaurante' },
  { tag: '{formas_pagamento}', label: '{formas_pagamento}', descricao: 'Formas de pagamento aceitas', exemplo: 'Pix, Cartão de Crédito/Débito e Dinheiro' },
];

export interface IntencaoMeta {
  intencao: string;
  nome: string;
  categoria: CategoriaIntencao;
  descricao: string;
  mensagem_padrao: string;
  exemplos: string[];
  acao_automatica: string | null;
}

export const INTENCOES_PADRAO: IntencaoMeta[] = [
  // 1. Categoria: Conversa
  {
    intencao: 'saudacao',
    nome: 'Saudação',
    categoria: 'conversa',
    descricao: 'Disparada quando o cliente inicia a conversa ou cumprimenta o restaurante.',
    mensagem_padrao: 'Olá, {nome}! Tudo bem? Seja bem-vindo ao {restaurante}! Como posso te ajudar hoje?',
    exemplos: ['Olá', 'Oi', 'Boa tarde', 'Gostaria de falar com alguém', 'Bom dia', 'Boa noite'],
    acao_automatica: null,
  },
  {
    intencao: 'agradecimento',
    nome: 'Agradecimento',
    categoria: 'conversa',
    descricao: 'Disparada quando o cliente expressa gratidão ou agradece pelo atendimento.',
    mensagem_padrao: 'Por nada, {nome}! Estamos sempre à disposição. Se precisar de mais alguma coisa, é só chamar!',
    exemplos: ['Obrigado', 'Valeu', 'Agradeço', 'Muito obrigado', 'Muito obrigada'],
    acao_automatica: null,
  },
  {
    intencao: 'despedida',
    nome: 'Despedida',
    categoria: 'conversa',
    descricao: 'Disparada quando o cliente finaliza o contato ou se despede.',
    mensagem_padrao: 'Até logo, {nome}! Obrigado pela preferência e tenha um ótimo dia!',
    exemplos: ['Tchau', 'Até mais', 'Falou', 'Boa noite', 'Até logo', 'Valeu, abraço'],
    acao_automatica: null,
  },
  {
    intencao: 'falar_com_atendente',
    nome: 'Falar com atendente',
    categoria: 'conversa',
    descricao: 'Disparada quando o cliente solicita atendimento com uma pessoa da equipe.',
    mensagem_padrao: 'Com certeza, {nome}! Já vou te transferir para um de nossos atendentes. Um instante, por favor!',
    exemplos: ['Quero falar com uma pessoa', 'Atendente por favor', 'Humano', 'Falar com atendente', 'Pessoa real'],
    acao_automatica: 'Gera solicitação de atendimento humano e aciona alerta sonoro no painel.',
  },

  // 2. Categoria: Informações
  {
    intencao: 'consultar_cardapio',
    nome: 'Consultar cardápio',
    categoria: 'informacoes',
    descricao: 'Disparada quando o cliente pede para ver o cardápio, produtos ou novidades.',
    mensagem_padrao: 'Você pode acessar nosso cardápio completo pelo link: {link_cardapio}. Fique à vontade para escolher!',
    exemplos: ['Ver cardápio', 'Quais as opções?', 'O que vocês vendem?', 'Cardápio por favor', 'Me manda o cardápio'],
    acao_automatica: null,
  },
  {
    intencao: 'horario_funcionamento',
    nome: 'Horário de funcionamento',
    categoria: 'informacoes',
    descricao: 'Disparada quando o cliente pergunta se está aberto ou quais os horários de funcionamento.',
    mensagem_padrao: 'Nosso horário de funcionamento é: {horario_funcionamento}. Esperamos você!',
    exemplos: ['Qual o horário de vocês?', 'Está aberto?', 'Até que horas funciona?', 'Abrem aos domingos?', 'Que horas fecha?'],
    acao_automatica: null,
  },
  {
    intencao: 'endereco_localizacao',
    nome: 'Endereço e localização',
    categoria: 'informacoes',
    descricao: 'Disparada quando o cliente quer saber onde o estabelecimento está situado.',
    mensagem_padrao: 'Estamos localizados em: {endereco}. Veja como chegar pelo link: {link_localizacao}.',
    exemplos: ['Onde fica?', 'Qual o endereço?', 'Como chegar aí?', 'Onde vocês estão?', 'Passa o mapa por favor'],
    acao_automatica: null,
  },
  {
    intencao: 'formas_pagamento',
    nome: 'Formas de pagamento',
    categoria: 'informacoes',
    descricao: 'Disparada quando o cliente quer saber quais métodos de pagamento são aceitos.',
    mensagem_padrao: 'Aceitamos as seguintes formas de pagamento: {formas_pagamento}. Caso tenha dúvidas sobre alguma modalidade, pode perguntar!',
    exemplos: ['Aceitam cartão?', 'Posso pagar no Pix?', 'Quais as formas de pagamento?', 'Aceita dinheiro?', 'Aceita vale refeição?'],
    acao_automatica: null,
  },

  // 3. Categoria: Pedidos
  {
    intencao: 'fazer_pedido',
    nome: 'Fazer pedido',
    categoria: 'pedidos',
    descricao: 'Disparada quando o cliente manifesta intenção de pedir algo.',
    mensagem_padrao: 'Para fazer seu pedido de forma rápida e prática, basta acessar nosso cardápio online: {link_cardapio}. Escolha os itens e finalize diretamente por lá!',
    exemplos: ['Quero pedir uma pizza', 'Fazer um pedido', 'Como peço?', 'Quero fazer um pedido', 'Pedir delivery'],
    acao_automatica: null,
  },
  {
    intencao: 'consultar_status_pedido',
    nome: 'Consultar status do pedido',
    categoria: 'pedidos',
    descricao: 'Disparada quando o cliente pergunta sobre o andamento ou entrega do pedido.',
    mensagem_padrao: 'Vou verificar o status do seu pedido agora mesmo! Um instante...',
    exemplos: ['Cadê meu pedido?', 'Como está a entrega?', 'Demora muito para chegar?', 'Status do pedido', 'Meu pedido já saiu?'],
    acao_automatica: 'Consulta o pedido mais recente do cliente pelo telefone de origem.',
  },
  {
    intencao: 'cancelar_pedido',
    nome: 'Cancelar pedido',
    categoria: 'pedidos',
    descricao: 'Disparada quando o cliente deseja cancelar um pedido feito recentemente.',
    mensagem_padrao: 'Compreendo, {nome}. Vou direcionar sua solicitação de cancelamento para nossa equipe agora mesmo para verificar o status do preparo.',
    exemplos: ['Quero cancelar meu pedido', 'Cancela por favor', 'Desisti do pedido', 'Não vou querer mais', 'Cancelar meu pedido'],
    acao_automatica: 'Gera solicitação de cancelamento e chama um atendente. Não cancela automaticamente.',
  },
  {
    intencao: 'taxa_prazo_entrega',
    nome: 'Taxa e prazo de entrega',
    categoria: 'pedidos',
    descricao: 'Disparada quando o cliente quer saber taxa de entrega, frete ou tempo estimado para seu endereço.',
    mensagem_padrao: 'Para calcular a taxa e o prazo estimado de entrega, por favor nos envie seu endereço ou localização com CEP!',
    exemplos: ['Qual o valor da entrega?', 'Entrega no meu bairro?', 'Quanto tempo demora a entrega?', 'Qual a taxa do motoboy?', 'Quanto custa o delivery?'],
    acao_automatica: 'Solicita o endereço, identifica localização e calcula taxa/prazo com regras do restaurante.',
  },
];

const INTENCAO_META_MAP = new Map<string, IntencaoMeta>(
  INTENCOES_PADRAO.map((item) => [item.intencao, item])
);

/**
 * Mescla registros do banco com metadados estruturados (categoria, descrição e ações automáticas).
 */
export function enriquecerIntencao(raw: Partial<ConfiguracaoIntencao>): ConfiguracaoIntencao {
  const meta = INTENCAO_META_MAP.get(raw.intencao || '') || {
    intencao: raw.intencao || 'desconhecido',
    nome: raw.nome || raw.intencao || 'Intenção',
    categoria: 'conversa' as CategoriaIntencao,
    descricao: 'Configuração de resposta automática para esta mensagem.',
    mensagem_padrao: raw.mensagem_padrao || '',
    exemplos: raw.exemplos || [],
    acao_automatica: null,
  };

  return {
    id: raw.id || `${raw.restaurante_id || 'rest'}-${meta.intencao}`,
    restaurante_id: raw.restaurante_id || '',
    intencao: meta.intencao,
    nome: raw.nome || meta.nome,
    categoria: meta.categoria,
    descricao: meta.descricao,
    mensagem_padrao: raw.mensagem_padrao || meta.mensagem_padrao,
    mensagem_personalizada: raw.mensagem_personalizada ?? null,
    exemplos: raw.exemplos && raw.exemplos.length > 0 ? raw.exemplos : meta.exemplos,
    ativo: raw.ativo ?? true,
    acao_automatica: meta.acao_automatica,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

/**
 * Simula a renderização ao vivo do WhatsApp substituindo as variáveis disponíveis
 */
export function renderPreviewMensagem(
  template: string,
  valoresExemplo?: Partial<Record<string, string>>
): string {
  if (!template) return '';

  const defaults: Record<string, string> = {
    '{nome}': 'João',
    '{restaurante}': valoresExemplo?.['{restaurante}'] || 'Life Food',
    '{link_cardapio}': 'https://menujunior.app/lifefood',
    '{horario_funcionamento}': 'Terça a Domingo das 18h às 23h30',
    '{endereco}': 'Av. Paulista, 1000 - Bela Vista',
    '{link_localizacao}': 'https://maps.google.com/?q=lifefood',
    '{formas_pagamento}': 'Pix, Cartão de Crédito/Débito e Dinheiro',
    ...valoresExemplo,
  };

  let preview = template;
  for (const [tag, val] of Object.entries(defaults)) {
    preview = preview.split(tag).join(val);
  }
  return preview;
}

/**
 * Consulta todas as 12 intenções para um determinado restaurante.
 * Faz a chamada prioritária ao backend (/api/juninho/intencoes/:restauranteId)
 * com fallback inteligente para a tabela do Supabase.
 */
export async function fetchIntencoes(restauranteId: string): Promise<ConfiguracaoIntencao[]> {
  if (!restauranteId) return [];

  try {
    const resp = await fetch(`/api/juninho/intencoes/${encodeURIComponent(restauranteId)}`);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map(enriquecerIntencao);
      }
    }
  } catch (apiErr) {
    console.warn('[Juninho Service] Falha na rota /api/juninho/intencoes, tentando Supabase direto:', apiErr);
  }

  // Fallback: consulta direta no Supabase
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('configuracoes_intencoes')
        .select('*')
        .eq('restaurante_id', restauranteId)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        // Mapeia os dados recebidos
        const mapExistentes = new Map<string, any>(data.map((row: any) => [row.intencao, row]));
        return INTENCOES_PADRAO.map((meta) => {
          const row = mapExistentes.get(meta.intencao);
          if (row) {
            return enriquecerIntencao(row);
          }
          return enriquecerIntencao({
            restaurante_id: restauranteId,
            intencao: meta.intencao,
            nome: meta.nome,
            mensagem_padrao: meta.mensagem_padrao,
            mensagem_personalizada: null,
            ativo: true,
            exemplos: meta.exemplos,
          });
        });
      }
    } catch (dbErr) {
      console.warn('[Juninho Service] Falha na consulta direta ao Supabase:', dbErr);
    }
  }

  // Se nenhum dado for retornado ainda, retorna os valores padrão estruturados
  return INTENCOES_PADRAO.map((meta) =>
    enriquecerIntencao({
      id: `${restauranteId}-${meta.intencao}`,
      restaurante_id: restauranteId,
      intencao: meta.intencao,
      nome: meta.nome,
      mensagem_padrao: meta.mensagem_padrao,
      mensagem_personalizada: null,
      ativo: true,
      exemplos: meta.exemplos,
    })
  );
}

/**
 * Atualiza o status ativo/inativo de uma intenção.
 */
export async function toggleIntencao(
  id: string,
  ativo: boolean,
  restauranteId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await fetch(`/api/juninho/intencoes/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ativo, restaurante_id: restauranteId }),
    });

    if (resp.ok) {
      return { success: true };
    }
  } catch (apiErr) {
    console.warn('[Juninho Service] Falha no toggle via API, tentando Supabase direto:', apiErr);
  }

  // Fallback direto no Supabase
  if (supabase) {
    try {
      const { error } = await supabase
        .from('configuracoes_intencoes')
        .update({ ativo, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (!error) return { success: true };
      return { success: false, error: error.message };
    } catch (e: any) {
      return { success: false, error: e?.message };
    }
  }

  return { success: true };
}

/**
 * Salva a mensagem personalizada de uma intenção (mantendo os placeholders {nome}, etc. intactos).
 */
export async function salvarMensagemPersonalizada(
  id: string,
  mensagemPersonalizada: string,
  restauranteId?: string
): Promise<{ success: boolean; error?: string }> {
  const payload = {
    mensagem_personalizada: mensagemPersonalizada.trim() ? mensagemPersonalizada : null,
    restaurante_id: restauranteId,
  };

  try {
    const resp = await fetch(`/api/juninho/intencoes/${encodeURIComponent(id)}/mensagem`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (resp.ok) {
      return { success: true };
    }
    const errData = await resp.json().catch(() => null);
    if (errData?.error) {
      return { success: false, error: errData.error };
    }
  } catch (apiErr) {
    console.warn('[Juninho Service] Falha ao salvar mensagem via API, tentando Supabase direto:', apiErr);
  }

  // Fallback direto no Supabase
  if (supabase) {
    try {
      const { error } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: payload.mensagem_personalizada,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (!error) return { success: true };
      return { success: false, error: error.message };
    } catch (e: any) {
      return { success: false, error: e?.message };
    }
  }

  return { success: true };
}

/**
 * Restaura a mensagem para a versão padrão (define mensagem_personalizada como null).
 */
export async function restaurarMensagemPadrao(
  id: string,
  restauranteId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await fetch(`/api/juninho/intencoes/${encodeURIComponent(id)}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurante_id: restauranteId }),
    });

    if (resp.ok) {
      return { success: true };
    }
  } catch (apiErr) {
    console.warn('[Juninho Service] Falha ao resetar via API, tentando Supabase direto:', apiErr);
  }

  // Fallback direto no Supabase
  if (supabase) {
    try {
      const { error } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (!error) return { success: true };
      return { success: false, error: error.message };
    } catch (e: any) {
      return { success: false, error: e?.message };
    }
  }

  return { success: true };
}
