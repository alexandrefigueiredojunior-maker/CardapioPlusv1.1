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
  { tag: '{link_localizacao}', label: '{link_localizacao}', descricao: 'Link do mapa no Google Maps', exemplo: 'https://maps.google.com/?q=lifefood' },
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

export const INTENCAO_META_MAP = new Map<string, IntencaoMeta>(
  INTENCOES_PADRAO.map((item) => [item.intencao, item])
);

/**
 * Mescla registros da tabela public.configuracoes_intencoes com metadados estruturados (categoria, descrição e ações automáticas).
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
    id: raw.id || '',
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
 * Consulta todas as 12 intenções para um determinado restaurante diretamente no Supabase.
 * Se o restaurante ainda não tiver registros na tabela public.configuracoes_intencoes,
 * realiza o seed automático das 12 intenções padrão diretamente no banco.
 */
export async function fetchIntencoes(restauranteId: string): Promise<ConfiguracaoIntencao[]> {
  if (!supabase || !restauranteId) {
    return [];
  }

  // Consulta direta na tabela public.configuracoes_intencoes
  const { data: dbRows, error: fetchError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .order('created_at', { ascending: true });

  if (fetchError) {
    console.error('[fetchIntencoes] Erro ao consultar public.configuracoes_intencoes:', fetchError);
    throw fetchError;
  }

  const existingMap = new Map<string, any>((dbRows || []).map((row: any) => [row.intencao, row]));

  // Identifica intenções faltantes que precisam ser inicializadas
  const toInsert: any[] = [];
  for (const meta of INTENCOES_PADRAO) {
    if (!existingMap.has(meta.intencao)) {
      toInsert.push({
        restaurante_id: restauranteId,
        intencao: meta.intencao,
        nome: meta.nome,
        mensagem_padrao: meta.mensagem_padrao,
        mensagem_personalizada: null,
        exemplos: meta.exemplos,
        ativo: true,
      });
    }
  }

  // Se houver intenções faltantes, inicializa no Supabase
  if (toInsert.length > 0) {
    console.info(`[fetchIntencoes] Inicializando ${toInsert.length} intenções padrão no Supabase para o restaurante ${restauranteId}...`);
    const { data: insertedRows, error: insertError } = await supabase
      .from('configuracoes_intencoes')
      .insert(toInsert)
      .select('*');

    if (insertError) {
      console.warn('[fetchIntencoes] Aviso ao inicializar intenções no Supabase:', insertError);
    } else if (Array.isArray(insertedRows)) {
      for (const row of insertedRows) {
        existingMap.set(row.intencao, row);
      }
    }
  }

  // Mapeia na ordem canônica das 12 intenções
  return INTENCOES_PADRAO.map((meta) => {
    const row = existingMap.get(meta.intencao);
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

/**
 * Atualiza o status ativo/inativo de uma intenção executando UPDATE real no Supabase.
 */
export async function toggleIntencao(
  intencaoId: string,
  ativo: boolean,
  restauranteId: string,
  intencaoKey?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  let targetId = intencaoId;
  if (!targetId && intencaoKey) {
    const { data: existing } = await supabase
      .from('configuracoes_intencoes')
      .select('id')
      .eq('restaurante_id', restauranteId)
      .eq('intencao', intencaoKey)
      .maybeSingle();

    if (existing?.id) {
      targetId = existing.id;
    }
  }

  const { data, error } = await supabase
    .from('configuracoes_intencoes')
    .update({
      ativo,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetId)
    .eq('restaurante_id', restauranteId)
    .select()
    .single();

  if (error) {
    console.error('[toggleIntencao] Erro no UPDATE Supabase:', error);
    throw error;
  }

  return enriquecerIntencao(data);
}

/**
 * Salva a mensagem personalizada executando UPDATE real no Supabase.
 * Preserva as variáveis ({nome}, {restaurante}, etc.) intactas no banco.
 */
export async function salvarMensagemPersonalizada(
  intencaoId: string,
  mensagemPersonalizada: string,
  restauranteId: string,
  intencaoKey?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const textoLimpo = mensagemPersonalizada.trim() ? mensagemPersonalizada : null;
  let targetId = intencaoId;

  // Se o ID não estiver preenchido, tenta resolver pelo par restaurante_id + intencao
  if (!targetId && intencaoKey) {
    const { data: existing } = await supabase
      .from('configuracoes_intencoes')
      .select('id')
      .eq('restaurante_id', restauranteId)
      .eq('intencao', intencaoKey)
      .maybeSingle();

    if (existing?.id) {
      targetId = existing.id;
    } else {
      const meta = INTENCAO_META_MAP.get(intencaoKey);
      const { data: created, error: createErr } = await supabase
        .from('configuracoes_intencoes')
        .insert({
          restaurante_id: restauranteId,
          intencao: intencaoKey,
          nome: meta?.nome || intencaoKey,
          mensagem_padrao: meta?.mensagem_padrao || '',
          mensagem_personalizada: textoLimpo,
          exemplos: meta?.exemplos || [],
          ativo: true,
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (createErr) throw createErr;
      return enriquecerIntencao(created);
    }
  }

  // Diagnóstico solicitado: dados imediatamente antes do UPDATE no Supabase
  const { data: authData } = await supabase.auth.getUser();
  const authUid = authData?.user?.id || null;

  console.log('[Personalizar o Juninho] Dados antes do UPDATE:', {
    'restauranteId utilizado': restauranteId,
    'intencaoId utilizado': targetId || intencaoId,
    'usuário autenticado (auth.uid())': authUid,
  });

  // Executa o UPDATE real no Supabase conforme especificado
  const { data, error } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: textoLimpo,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetId)
    .eq('restaurante_id', restauranteId)
    .select()
    .single();

  if (error) {
    console.error('[salvarMensagemPersonalizada] Erro no UPDATE Supabase:', error);
    throw error;
  }

  return enriquecerIntencao(data);
}

/**
 * Restaura a mensagem para a versão padrão executando UPDATE real no Supabase:
 * define mensagem_personalizada como NULL.
 */
export async function restaurarMensagemPadrao(
  intencaoId: string,
  restauranteId: string,
  intencaoKey?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  let targetId = intencaoId;
  if (!targetId && intencaoKey) {
    const { data: existing } = await supabase
      .from('configuracoes_intencoes')
      .select('id')
      .eq('restaurante_id', restauranteId)
      .eq('intencao', intencaoKey)
      .maybeSingle();

    if (existing?.id) {
      targetId = existing.id;
    }
  }

  const { data, error } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetId)
    .eq('restaurante_id', restauranteId)
    .select()
    .single();

  if (error) {
    console.error('[restaurarMensagemPadrao] Erro no UPDATE Supabase:', error);
    throw error;
  }

  return enriquecerIntencao(data);
}
