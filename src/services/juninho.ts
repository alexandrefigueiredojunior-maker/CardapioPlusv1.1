import { ConfiguracaoIntencao, CategoriaIntencao, NotificacaoPedidoConfig } from '../types';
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

export const VARIAVEIS_NOTIFICACOES: VariavelSubstituicao[] = [
  { tag: '{nome}', label: '{nome}', descricao: 'Nome do cliente', exemplo: 'João Silva' },
  { tag: '{codigo_pedido}', label: '{codigo_pedido}', descricao: 'Número/código do pedido', exemplo: '#1042' },
  { tag: '{itens_pedido}', label: '{itens_pedido}', descricao: 'Resumo dos produtos pedidos', exemplo: '1x Pizza Calabresa, 1x Coca-Cola' },
  { tag: '{total_pedido}', label: '{total_pedido}', descricao: 'Valor total do pedido', exemplo: 'R$ 64,90' },
  { tag: '{tempo_estimado}', label: '{tempo_estimado}', descricao: 'Tempo estimado de espera', exemplo: '35 a 45 min' },
  { tag: '{taxa_entrega}', label: '{taxa_entrega}', descricao: 'Valor da taxa de entrega', exemplo: 'R$ 5,00' },
  { tag: '{endereco_entrega}', label: '{endereco_entrega}', descricao: 'Endereço de entrega do cliente', exemplo: 'Rua das Flores, 123 - Apto 42' },
  { tag: '{endereco}', label: '{endereco}', descricao: 'Endereço do estabelecimento (retirada)', exemplo: 'Av. Paulista, 1000 - Bela Vista' },
  { tag: '{restaurante}', label: '{restaurante}', descricao: 'Nome do seu restaurante', exemplo: 'Life Food' },
  { tag: '{link_cardapio}', label: '{link_cardapio}', descricao: 'Link do cardápio digital', exemplo: 'https://menujunior.app/lifefood' },
  { tag: '{link_rastreamento}', label: '{link_rastreamento}', descricao: 'Link de acompanhamento do pedido', exemplo: 'https://menujunior.app/pedido/1042' },
  { tag: '{link_avaliacao}', label: '{link_avaliacao}', descricao: 'Link para o cliente avaliar o pedido', exemplo: 'https://menujunior.app/avaliar/1042' },
  { tag: '{motivo_cancelamento}', label: '{motivo_cancelamento}', descricao: 'Motivo do cancelamento do pedido', exemplo: 'Cozinha sobrecarregada' },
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
  const codigoReal = (raw.intencao || '').trim();
  const meta =
    INTENCAO_META_MAP.get(codigoReal) ||
    INTENCAO_META_MAP.get(codigoReal.toLowerCase()) || {
      intencao: raw.intencao || 'desconhecido',
      nome: raw.nome || raw.intencao || 'Intenção',
      categoria: ((raw as any).categoria as CategoriaIntencao) || 'conversa',
      descricao: (raw as any).descricao || 'Configuração de resposta automática para esta mensagem.',
      mensagem_padrao: raw.mensagem_padrao || '',
      exemplos: raw.exemplos || [],
      acao_automatica: null,
    };

  return {
    id: raw.id || '',
    restaurante_id: raw.restaurante_id || '',
    // CRÍTICO: Usa exatamente o campo intencao retornado pelo Supabase, sem converter ou traduzir
    intencao: raw.intencao || meta.intencao,
    nome: raw.nome || meta.nome,
    categoria: ((raw as any).categoria as CategoriaIntencao) || meta.categoria,
    descricao: (raw as any).descricao || meta.descricao,
    mensagem_padrao: raw.mensagem_padrao || meta.mensagem_padrao,
    mensagem_personalizada: raw.mensagem_personalizada ?? null,
    exemplos: raw.exemplos && raw.exemplos.length > 0 ? raw.exemplos : meta.exemplos,
    ativo: raw.ativo ?? true,
    acao_automatica: (raw as any).acao_automatica || meta.acao_automatica,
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
    '{nome}': 'João Silva',
    '{restaurante}': valoresExemplo?.['{restaurante}'] || 'Life Food',
    '{link_cardapio}': 'https://menujunior.app/lifefood',
    '{horario_funcionamento}': 'Terça a Domingo das 18h às 23h30',
    '{endereco}': 'Av. Paulista, 1000 - Bela Vista',
    '{link_localizacao}': 'https://maps.google.com/?q=lifefood',
    '{formas_pagamento}': 'Pix, Cartão de Crédito/Débito e Dinheiro',
    '{codigo_pedido}': '#1042',
    '{itens_pedido}': '1x Pizza Calabresa Grande, 1x Coca-Cola 2L',
    '{total_pedido}': 'R$ 64,90',
    '{tempo_estimado}': '35 a 45 min',
    '{taxa_entrega}': 'R$ 5,00',
    '{endereco_entrega}': 'Rua das Flores, 123 - Apto 42',
    '{link_rastreamento}': 'https://menujunior.app/pedido/1042',
    '{link_avaliacao}': 'https://menujunior.app/avaliar/1042',
    '{motivo_cancelamento}': 'Ingredientes esgotados',
    ...valoresExemplo,
  };

  let preview = template;
  for (const [tag, val] of Object.entries(defaults)) {
    preview = preview.split(tag).join(val);
  }
  return preview;
}

/**
 * Consulta todas as intenções para um determinado restaurante diretamente no Supabase.
 * Apenas consulta a tabela public.configuracoes_intencoes (sem INSERT ou UPSERT).
 * Retorna os registros reais do Supabase preservando exatamente o campo intencao.
 */
export async function fetchIntencoes(restauranteId: string): Promise<ConfiguracaoIntencao[]> {
  if (!supabase || !restauranteId) {
    return [];
  }

  const cleanRestauranteId = restauranteId.trim();

  // Consulta direta na tabela public.configuracoes_intencoes
  const { data: dbRows, error: fetchError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .order('created_at', { ascending: true });

  if (fetchError) {
    console.error('[fetchIntencoes] Erro ao consultar public.configuracoes_intencoes:', fetchError);
    throw fetchError;
  }

  // Os registros já existem no Supabase. Retornamos diretamente os registros do banco,
  // garantindo que a intenção selecionada use exatamente o campo `intencao` retornado pelo Supabase,
  // sem converter, traduzir ou gerar outro código.
  if (dbRows && dbRows.length > 0) {
    return dbRows.map((row: any) => enriquecerIntencao(row));
  }

  return [];
}

/**
 * Atualiza o status ativo/inativo de uma intenção executando UPDATE real no Supabase.
 * Utiliza a chave única (restaurante_id, intencao).
 */
export async function toggleIntencao(
  codigoDaIntencao: string,
  ativo: boolean,
  restauranteId: string,
  intencaoId?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const cleanIntencao = codigoDaIntencao;
  const cleanRestauranteId = restauranteId?.trim();

  if (!cleanIntencao) {
    throw new Error('Código da intenção não informado.');
  }

  if (!cleanRestauranteId) {
    throw new Error('ID do restaurante não informado.');
  }

  // Confirmação prévia de existência
  const { data: existingRows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao);

  if (checkError) {
    console.error('[toggleIntencao] Erro ao verificar existência do registro:', checkError);
    throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
  }

  if (!existingRows || existingRows.length === 0) {
    console.warn('[toggleIntencao] Registro não localizado:', {
      restaurante_id: cleanRestauranteId,
      intencao: cleanIntencao,
    });
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada no banco de dados.`
    );
  }

  const { data: updateData, error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      ativo,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao)
    .select();

  if (updateError) {
    console.error('[toggleIntencao] Erro no UPDATE Supabase:', updateError);
    throw new Error(`Erro ao atualizar status: ${updateError.message}`);
  }

  if (!updateData || updateData.length === 0) {
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada para alteração de status.`
    );
  }

  return enriquecerIntencao(updateData[0]);
}

/**
 * Salva a mensagem personalizada executando UPDATE real no Supabase.
 * - Confirma pré-existência com restaurante_id e intencao exatos
 * - Executa UPDATE com .select() sem .single()
 * - Trata separadamente o caso de 0 registros retornados
 * - Preserva as variáveis ({nome}, {restaurante}, etc.) intactas no banco
 */
export async function salvarMensagemPersonalizada(
  codigoDaIntencao: string,
  mensagemPersonalizada: string,
  restauranteId: string,
  intencaoId?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const cleanIntencao = codigoDaIntencao;
  const cleanRestauranteId = restauranteId?.trim();

  if (!cleanIntencao) {
    throw new Error('Código da intenção não informado.');
  }

  if (!cleanRestauranteId) {
    throw new Error('ID do restaurante não informado.');
  }

  // Diagnóstico solicitado imediatamente antes do UPDATE no Supabase
  const { data: authData } = await supabase.auth.getUser();
  const authUid = authData?.user?.id || null;

  console.log('[Personalizar o Juninho] Dados antes do UPDATE:', {
    'restauranteId utilizado': cleanRestauranteId,
    'codigoDaIntencao (intencao)': cleanIntencao,
    'intencaoId utilizado': intencaoId || '(chave restaurante_id + intencao)',
    'usuário autenticado (auth.uid())': authUid,
  });

  // Confirmação prévia de que existe um registro com:
  // - restaurante_id correto;
  // - intencao igual ao código da intenção selecionada.
  const { data: existingRows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao);

  if (checkError) {
    console.error('[salvarMensagemPersonalizada] Erro ao verificar existência do registro:', checkError);
    throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
  }

  if (!existingRows || existingRows.length === 0) {
    console.warn('[salvarMensagemPersonalizada] Registro não localizado:', {
      restaurante_id: cleanRestauranteId,
      intencao: cleanIntencao,
    });
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada no banco de dados para o restaurante informado.`
    );
  }

  const textoLimpo = mensagemPersonalizada.trim() ? mensagemPersonalizada : null;

  // Executa o UPDATE real no Supabase utilizando a chave única (restaurante_id, intencao) com .select()
  // Não utiliza .single() diretamente para tratar separadamente o caso de 0 registros retornados
  const { data: updateData, error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: textoLimpo,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao)
    .select();

  if (updateError) {
    console.error('[salvarMensagemPersonalizada] Erro no UPDATE Supabase:', updateError);
    throw new Error(`Erro ao atualizar no Supabase: ${updateError.message}`);
  }

  if (!updateData || updateData.length === 0) {
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada para atualização.`
    );
  }

  return enriquecerIntencao(updateData[0]);
}

/**
 * Restaura a mensagem para a versão padrão executando UPDATE real no Supabase:
 * define mensagem_personalizada como NULL utilizando a chave única (restaurante_id, intencao).
 */
export async function restaurarMensagemPadrao(
  codigoDaIntencao: string,
  restauranteId: string,
  intencaoId?: string
): Promise<ConfiguracaoIntencao> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const cleanIntencao = codigoDaIntencao;
  const cleanRestauranteId = restauranteId?.trim();

  if (!cleanIntencao) {
    throw new Error('Código da intenção não informado.');
  }

  if (!cleanRestauranteId) {
    throw new Error('ID do restaurante não informado.');
  }

  // Confirmação prévia de existência
  const { data: existingRows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao);

  if (checkError) {
    console.error('[restaurarMensagemPadrao] Erro ao verificar existência do registro:', checkError);
    throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
  }

  if (!existingRows || existingRows.length === 0) {
    console.warn('[restaurarMensagemPadrao] Registro não localizado:', {
      restaurante_id: cleanRestauranteId,
      intencao: cleanIntencao,
    });
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada no banco de dados para este restaurante.`
    );
  }

  const { data: updateData, error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: null,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', cleanIntencao)
    .select();

  if (updateError) {
    console.error('[restaurarMensagemPadrao] Erro no UPDATE Supabase:', updateError);
    throw new Error(`Erro ao restaurar mensagem padrão: ${updateError.message}`);
  }

  if (!updateData || updateData.length === 0) {
    throw new Error(
      `A configuração da intenção "${cleanIntencao}" não foi localizada para restauração.`
    );
  }

  return enriquecerIntencao(updateData[0]);
}

// ============================================================================
// ============================================================================
// SEÇÃO: NOTIFICAÇÕES DE PEDIDOS DO JUNINHO (WHATSAPP)
// ============================================================================

export const NOTIFICACOES_PEDIDO_PADRAO: NotificacaoPedidoConfig[] = [
  {
    codigo: 'PEDIDO_EM_PREPARACAO',
    tipo_notificacao: 'PEDIDO_EM_PREPARACAO',
    nome: 'Pedido em preparação',
    descricao: 'Enviada automaticamente quando o restaurante aceita o pedido e inicia o preparo na cozinha.',
    ativo: true,
    suportaModalidades: false,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao: 'Olá, {nome}! Seu pedido {codigo_pedido} foi confirmado e nossa cozinha já iniciou o preparo com muito carinho! 👨‍🍳🔥 Tempo estimado: {tempo_estimado}.',
    mensagem_personalizada: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{itens_pedido}', '{total_pedido}', '{tempo_estimado}', '{restaurante}'],
  },
  {
    codigo: 'PEDIDO_PRONTO',
    tipo_notificacao: 'PEDIDO_PRONTO',
    nome: 'Pedido pronto',
    descricao: 'Enviada quando o pedido termina de ser preparado. Possui mensagens específicas para Delivery e Retirada no balcão.',
    ativo: true,
    suportaModalidades: true,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao_delivery: 'Oba, {nome}! Seu pedido {codigo_pedido} está prontinho e aguardando a saída do entregador! 🛵 Logo estará com você.',
    mensagem_padrao_retirada: 'Oba, {nome}! Seu pedido {codigo_pedido} já está prontinho para retirada no balcão! 🛍️ Pode vir buscar quando quiser no endereço: {endereco}.',
    mensagem_personalizada_delivery: null,
    mensagem_personalizada_retirada: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{itens_pedido}', '{total_pedido}', '{endereco}', '{restaurante}'],
  },
  {
    codigo: 'PEDIDO_SAIU_ENTREGA',
    tipo_notificacao: 'PEDIDO_SAIU_ENTREGA',
    nome: 'Pedido saiu para entrega',
    descricao: 'Enviada exclusivamente para pedidos na modalidade Delivery quando o motoboy inicia a rota até o cliente.',
    ativo: true,
    suportaModalidades: false,
    exclusivoDelivery: true,
    isAvaliacao: false,
    mensagem_padrao: 'Seu pedido {codigo_pedido} acabou de sair para entrega! 🛵💨 Nosso entregador está a caminho de {endereco_entrega}. Fique de olho!',
    mensagem_personalizada: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{endereco_entrega}', '{taxa_entrega}', '{total_pedido}', '{restaurante}', '{link_rastreamento}'],
  },
  {
    codigo: 'PEDIDO_CONCLUIDO',
    tipo_notificacao: 'PEDIDO_CONCLUIDO',
    nome: 'Pedido concluído',
    descricao: 'Enviada assim que o pedido é entregue ao cliente ou retirado no balcão.',
    ativo: true,
    suportaModalidades: true,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao_delivery: 'Seu pedido {codigo_pedido} foi entregue com sucesso! 🎉 Bom apetite! Esperamos que goste de cada detalhe.',
    mensagem_padrao_retirada: 'Seu pedido {codigo_pedido} foi retirado com sucesso! 🎉 Bom apetite! Agradecemos muito pela preferência.',
    mensagem_personalizada_delivery: null,
    mensagem_personalizada_retirada: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{itens_pedido}', '{total_pedido}', '{restaurante}'],
  },
  {
    codigo: 'PEDIDO_CANCELADO',
    tipo_notificacao: 'PEDIDO_CANCELADO',
    nome: 'Pedido cancelado',
    descricao: 'Enviada caso o pedido seja cancelado pelo restaurante, informando o motivo para o cliente.',
    ativo: true,
    suportaModalidades: false,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao: 'Olá, {nome}. Informamos que seu pedido {codigo_pedido} foi cancelado. Motivo: {motivo_cancelamento}. Se tiver qualquer dúvida, estamos à disposição para ajudar!',
    mensagem_personalizada: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{motivo_cancelamento}', '{restaurante}'],
  },
  {
    codigo: 'AVALIACAO_AUTOMATICA',
    tipo_notificacao: 'AVALIACAO_AUTOMATICA',
    nome: 'Avaliação automática',
    descricao: 'Enviada após a conclusão do pedido convidando o cliente a avaliar a experiência, seguida de uma mensagem de agradecimento.',
    ativo: true,
    suportaModalidades: false,
    exclusivoDelivery: false,
    isAvaliacao: true,
    mensagem_padrao_solicitacao: 'Olá, {nome}! O que achou do seu pedido {codigo_pedido}? ⭐ Sua opinião é muito importante para nós! Avalie nosso atendimento e sabor: {link_avaliacao}',
    mensagem_padrao_agradecimento: 'Muito obrigado pela sua avaliação, {nome}! ❤️ Sua opinião nos ajuda a evoluir a cada dia. Esperamos você novamente no {restaurante}!',
    mensagem_personalizada_solicitacao: null,
    mensagem_personalizada_agradecimento: null,
    variaveis: ['{nome}', '{codigo_pedido}', '{link_avaliacao}', '{restaurante}'],
  },
];

/**
 * Retorna lista de identificadores compatíveis para busca no banco,
 * priorizando o código exato em MAIÚSCULAS usado pelo backend.
 */
export function getTiposCompativeisNotificacao(codigo: string): string[] {
  const upper = (codigo || '').trim().toUpperCase();
  const lower = (codigo || '').trim().toLowerCase();
  const list = new Set<string>();

  if (upper) {
    list.add(upper);
  }
  if (lower) {
    list.add(lower);
  }

  if (upper === 'PEDIDO_EM_PREPARACAO' || lower === 'pedido_em_preparacao') {
    list.add('PEDIDO_EM_PREPARACAO');
    list.add('pedido_em_preparacao');
    list.add('EM_PREPARO');
    list.add('em_preparo');
    list.add('PREPARO');
    list.add('preparo');
    list.add('PREPARANDO');
    list.add('preparando');
    list.add('PEDIDO_PREPARACAO');
    list.add('pedido_preparacao');
  } else if (upper === 'PEDIDO_PRONTO' || lower === 'pedido_pronto') {
    list.add('PEDIDO_PRONTO');
    list.add('pedido_pronto');
    list.add('PRONTO');
    list.add('pronto');
    list.add('PEDIDO_PRONTO_GERAL');
    list.add('pedido_pronto_geral');
  } else if (upper === 'PEDIDO_SAIU_ENTREGA' || lower === 'pedido_saiu_entrega') {
    list.add('PEDIDO_SAIU_ENTREGA');
    list.add('pedido_saiu_entrega');
    list.add('SAIU_ENTREGA');
    list.add('saiu_entrega');
    list.add('SAIU_PARA_ENTREGA');
    list.add('saiu_para_entrega');
    list.add('EM_ENTREGA');
    list.add('em_entrega');
    list.add('PEDIDO_EM_ENTREGA');
    list.add('pedido_em_entrega');
  } else if (upper === 'PEDIDO_CONCLUIDO' || lower === 'pedido_concluido') {
    list.add('PEDIDO_CONCLUIDO');
    list.add('pedido_concluido');
    list.add('CONCLUIDO');
    list.add('concluido');
    list.add('ENTREGUE');
    list.add('entregue');
    list.add('FINALIZADO');
    list.add('finalizado');
    list.add('PEDIDO_ENTREGUE');
    list.add('pedido_entregue');
  } else if (upper === 'PEDIDO_CANCELADO' || lower === 'pedido_cancelado') {
    list.add('PEDIDO_CANCELADO');
    list.add('pedido_cancelado');
    list.add('CANCELADO');
    list.add('cancelado');
  } else if (
    upper === 'AVALIACAO_AUTOMATICA' ||
    lower === 'avaliacao_automatica' ||
    upper === 'AVALIACAO' ||
    lower === 'avaliacao'
  ) {
    list.add('AVALIACAO_AUTOMATICA');
    list.add('avaliacao_automatica');
    list.add('AVALIACAO');
    list.add('avaliacao');
    list.add('MENSAGEM_AVALIACAO');
    list.add('mensagem_avaliacao');
    list.add('SOLICITAR_AVALIACAO');
    list.add('solicitar_avaliacao');
  }

  return Array.from(list);
}

/**
 * Consulta e monta as 6 configurações de notificações de pedidos a partir de public.config_notificacoes_pedidos.
 * Filtra exclusivamente por restaurante_id e tipo_notificacao (em MAIÚSCULAS).
 */
export async function fetchNotificacoesPedidos(restauranteId: string): Promise<NotificacaoPedidoConfig[]> {
  if (!supabase || !restauranteId) {
    return NOTIFICACOES_PEDIDO_PADRAO;
  }

  const cleanRestauranteId = restauranteId.trim();

  // Consulta exclusiva na tabela public.config_notificacoes_pedidos
  const { data: dbRows, error } = await supabase
    .from('config_notificacoes_pedidos')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId);

  if (error) {
    console.warn('[fetchNotificacoesPedidos] Erro na consulta a config_notificacoes_pedidos:', error);
    return NOTIFICACOES_PEDIDO_PADRAO;
  }

  const rows = dbRows || [];
  console.log('[fetchNotificacoesPedidos] Registros carregados de config_notificacoes_pedidos:', rows);

  // Mapeia cada uma das 6 notificações padrão mesclando com os registros reais do banco
  return NOTIFICACOES_PEDIDO_PADRAO.map((padrao) => {
    const compativeis = getTiposCompativeisNotificacao(padrao.codigo);

    // Busca a linha correspondente pelo tipo_notificacao (compatível com identificadores em maiúsculas do backend)
    const row = rows.find((r) => {
      const tipo = (r.tipo_notificacao || '').trim();
      return compativeis.includes(tipo) || compativeis.includes(tipo.toUpperCase());
    });

    if (!row) {
      return {
        ...padrao,
        restaurante_id: cleanRestauranteId,
        tipo_notificacao: padrao.codigo,
      };
    }

    const tipoNotificacaoReal = row.tipo_notificacao || padrao.codigo;
    const isAtivo = row.ativo ?? row.habilitado ?? padrao.ativo;

    // 1. Caso de Avaliação Automática: mensagens de solicitação e agradecimento
    if (padrao.isAvaliacao) {
      let msgSolicitacao: string | null =
        row.mensagem_avaliacao ?? row.mensagem_solicitacao ?? row.mensagem_personalizada ?? row.mensagem ?? null;
      let msgAgradecimento: string | null =
        row.mensagem_agradecimento_avaliacao ?? row.mensagem_agradecimento ?? null;

      // Se a mensagem estiver em formato JSON no campo mensagem/mensagem_personalizada
      const jsonCandidate = row.mensagem_personalizada || row.mensagem;
      if (jsonCandidate && typeof jsonCandidate === 'string' && jsonCandidate.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(jsonCandidate);
          if (parsed && typeof parsed === 'object') {
            msgSolicitacao = parsed.mensagem_avaliacao || parsed.solicitacao || msgSolicitacao;
            msgAgradecimento = parsed.mensagem_agradecimento_avaliacao || parsed.agradecimento || msgAgradecimento;
          }
        } catch {}
      }

      return {
        ...padrao,
        id: row.id,
        restaurante_id: cleanRestauranteId,
        tipo_notificacao: tipoNotificacaoReal,
        ativo: isAtivo,
        mensagem_personalizada_solicitacao: msgSolicitacao,
        mensagem_personalizada_agradecimento: msgAgradecimento,
        updated_at: row.updated_at,
      };
    }

    // 2. Notificações com Suporte a Delivery e Retirada (PEDIDO_PRONTO, PEDIDO_CONCLUIDO)
    if (padrao.suportaModalidades) {
      let msgDelivery: string | null =
        row.mensagem_delivery ?? row.mensagem_personalizada_delivery ?? row.mensagem_personalizada ?? row.mensagem ?? null;
      let msgRetirada: string | null =
        row.mensagem_retirada ?? row.mensagem_personalizada_retirada ?? null;

      const jsonCandidate = row.mensagem_personalizada || row.mensagem;
      if (jsonCandidate && typeof jsonCandidate === 'string' && jsonCandidate.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(jsonCandidate);
          if (parsed && typeof parsed === 'object') {
            msgDelivery = parsed.delivery || msgDelivery;
            msgRetirada = parsed.retirada || msgRetirada;
          }
        } catch {}
      }

      return {
        ...padrao,
        id: row.id,
        restaurante_id: cleanRestauranteId,
        tipo_notificacao: tipoNotificacaoReal,
        ativo: isAtivo,
        mensagem_personalizada_delivery: msgDelivery,
        mensagem_personalizada_retirada: msgRetirada,
        updated_at: row.updated_at,
      };
    }

    // 3. Notificações Simples (PEDIDO_EM_PREPARACAO, PEDIDO_SAIU_ENTREGA, PEDIDO_CANCELADO)
    const msgSimples = row.mensagem_personalizada ?? row.mensagem ?? null;

    return {
      ...padrao,
      id: row.id,
      restaurante_id: cleanRestauranteId,
      tipo_notificacao: tipoNotificacaoReal,
      ativo: isAtivo,
      mensagem_personalizada: msgSimples,
      updated_at: row.updated_at,
    };
  });
}

/**
 * Alterna o status ativo/inativo de uma notificação na tabela public.config_notificacoes_pedidos.
 * Se o registro já existir, executa UPDATE.
 * Se ainda não existir, cria o registro (INSERT) utilizando o identificador em MAIÚSCULAS do backend.
 */
export async function toggleNotificacao(
  codigo: string,
  ativo: boolean,
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();
  const codigoUpper = (codigo || '').trim().toUpperCase();
  const tiposParaBuscar = getTiposCompativeisNotificacao(codigoUpper);

  // Diagnóstico pré-operação
  try {
    const authData = await supabase.auth.getUser();
    console.log('[toggleNotificacao] Operação em config_notificacoes_pedidos:', {
      'restaurante_id': cleanRestauranteId,
      'tipo_notificacao': codigoUpper,
      ativo,
      'auth.uid': authData?.data?.user?.id || null,
    });
  } catch {}

  // Consulta existência em config_notificacoes_pedidos
  const { data: rows, error: checkError } = await supabase
    .from('config_notificacoes_pedidos')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('tipo_notificacao', tiposParaBuscar);

  if (checkError) {
    console.error('[toggleNotificacao] Erro ao consultar config_notificacoes_pedidos:', checkError);
    throw new Error(`Erro ao verificar notificação no banco: ${checkError.message}`);
  }

  // Se já existir registro: executa UPDATE
  if (rows && rows.length > 0) {
    const tipoReal = rows[0].tipo_notificacao || codigoUpper;
    const { error: updateError } = await supabase
      .from('config_notificacoes_pedidos')
      .update({
        ativo,
        updated_at: new Date().toISOString(),
      })
      .eq('restaurante_id', cleanRestauranteId)
      .eq('tipo_notificacao', tipoReal)
      .select();

    if (updateError) {
      console.error('[toggleNotificacao] Erro no UPDATE em config_notificacoes_pedidos:', updateError);
      throw new Error(`Erro ao atualizar status da notificação: ${updateError.message}`);
    }

    return true;
  }

  // Se ainda NÃO existir: cria o registro (INSERT) utilizando o identificador em MAIÚSCULAS
  console.log(`[toggleNotificacao] Criando novo registro em config_notificacoes_pedidos para ${codigoUpper}`);
  const insertPayload: Record<string, any> = {
    restaurante_id: cleanRestauranteId,
    tipo_notificacao: codigoUpper,
    ativo,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { error: insertError } = await supabase
    .from('config_notificacoes_pedidos')
    .insert(insertPayload)
    .select();

  if (insertError) {
    console.warn('[toggleNotificacao] Erro na inserção padrão, tentando fallback simplificado:', insertError);

    // Fallback simplificado sem created_at caso a coluna não exista
    const fallbackPayload = {
      restaurante_id: cleanRestauranteId,
      tipo_notificacao: codigoUpper,
      ativo,
      updated_at: new Date().toISOString(),
    };

    const { error: fallbackError } = await supabase
      .from('config_notificacoes_pedidos')
      .insert(fallbackPayload)
      .select();

    if (fallbackError) {
      console.error('[toggleNotificacao] Erro fatal no INSERT em config_notificacoes_pedidos:', fallbackError);
      throw new Error(`Erro ao criar registro da notificação: ${fallbackError.message}`);
    }
  }

  return true;
}

/**
 * Salva as mensagens de uma notificação na tabela public.config_notificacoes_pedidos.
 * Se o registro já existir, executa UPDATE utilizando o identificador do backend.
 * Se ainda não existir, cria o registro (INSERT) em config_notificacoes_pedidos.
 */
export async function salvarNotificacaoMensagem(
  codigo: string,
  dados: {
    mensagem?: string;
    mensagem_delivery?: string;
    mensagem_retirada?: string;
    mensagem_solicitacao?: string;
    mensagem_agradecimento?: string;
  },
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();
  const codigoUpper = (codigo || '').trim().toUpperCase();
  const tiposParaBuscar = getTiposCompativeisNotificacao(codigoUpper);

  // Diagnóstico pré-operação
  try {
    const authData = await supabase.auth.getUser();
    console.log('[salvarNotificacaoMensagem] Dados para salvar em config_notificacoes_pedidos:', {
      'restaurante_id': cleanRestauranteId,
      'tipo_notificacao': codigoUpper,
      dados,
      'auth.uid': authData?.data?.user?.id || null,
    });
  } catch {}

  const { data: rows, error: checkError } = await supabase
    .from('config_notificacoes_pedidos')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('tipo_notificacao', tiposParaBuscar);

  if (checkError) {
    console.error('[salvarNotificacaoMensagem] Erro ao consultar config_notificacoes_pedidos:', checkError);
    throw new Error(`Erro ao verificar notificação no banco: ${checkError.message}`);
  }

  const existingRow = rows && rows.length > 0 ? rows[0] : null;

  // =========================================================================
  // CASO 1: Registro JÁ EXISTE no banco -> Executa UPDATE
  // =========================================================================
  if (existingRow) {
    const tipoReal = existingRow.tipo_notificacao || codigoUpper;
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (codigoUpper === 'AVALIACAO_AUTOMATICA' || codigoUpper === 'AVALIACAO') {
      const solLimpo = dados.mensagem_solicitacao?.trim() || null;
      const agrLimpo = dados.mensagem_agradecimento?.trim() || null;

      if ('mensagem_avaliacao' in existingRow) updatePayload.mensagem_avaliacao = solLimpo;
      if ('mensagem_agradecimento_avaliacao' in existingRow) updatePayload.mensagem_agradecimento_avaliacao = agrLimpo;
      if ('mensagem_solicitacao' in existingRow) updatePayload.mensagem_solicitacao = solLimpo;
      if ('mensagem_agradecimento' in existingRow) updatePayload.mensagem_agradecimento = agrLimpo;

      if (!('mensagem_avaliacao' in existingRow) && !('mensagem_solicitacao' in existingRow)) {
        const serialized = JSON.stringify({
          mensagem_avaliacao: solLimpo,
          mensagem_agradecimento_avaliacao: agrLimpo,
        });
        if ('mensagem_personalizada' in existingRow) updatePayload.mensagem_personalizada = serialized;
        else if ('mensagem' in existingRow) updatePayload.mensagem = serialized;
        else {
          updatePayload.mensagem_avaliacao = solLimpo;
          updatePayload.mensagem_agradecimento_avaliacao = agrLimpo;
        }
      }
    } else if (codigoUpper === 'PEDIDO_PRONTO' || codigoUpper === 'PEDIDO_CONCLUIDO') {
      const delLimpo = dados.mensagem_delivery?.trim() || null;
      const retLimpo = dados.mensagem_retirada?.trim() || null;

      if ('mensagem_delivery' in existingRow) updatePayload.mensagem_delivery = delLimpo;
      if ('mensagem_retirada' in existingRow) updatePayload.mensagem_retirada = retLimpo;

      if (!('mensagem_delivery' in existingRow)) {
        const serialized = JSON.stringify({ delivery: delLimpo, retirada: retLimpo });
        if ('mensagem_personalizada' in existingRow) updatePayload.mensagem_personalizada = serialized;
        else if ('mensagem' in existingRow) updatePayload.mensagem = serialized;
        else {
          updatePayload.mensagem_delivery = delLimpo;
          updatePayload.mensagem_retirada = retLimpo;
        }
      }
    } else {
      const msgLimpo = dados.mensagem?.trim() || null;
      if ('mensagem_personalizada' in existingRow) updatePayload.mensagem_personalizada = msgLimpo;
      if ('mensagem' in existingRow) updatePayload.mensagem = msgLimpo;
      if (!('mensagem_personalizada' in existingRow) && !('mensagem' in existingRow)) {
        updatePayload.mensagem_personalizada = msgLimpo;
      }
    }

    const { error: updateError } = await supabase
      .from('config_notificacoes_pedidos')
      .update(updatePayload)
      .eq('restaurante_id', cleanRestauranteId)
      .eq('tipo_notificacao', tipoReal)
      .select();

    if (updateError) {
      console.error('[salvarNotificacaoMensagem] Erro no UPDATE em config_notificacoes_pedidos:', updateError);

      if (updateError.message?.includes('column') && updateError.message?.includes('does not exist')) {
        const fallbackPayload: any = { updated_at: new Date().toISOString() };
        if (codigoUpper === 'AVALIACAO_AUTOMATICA' || codigoUpper === 'AVALIACAO') {
          fallbackPayload.mensagem = dados.mensagem_solicitacao || null;
        } else if (codigoUpper === 'PEDIDO_PRONTO' || codigoUpper === 'PEDIDO_CONCLUIDO') {
          fallbackPayload.mensagem = dados.mensagem_delivery || null;
        } else {
          fallbackPayload.mensagem = dados.mensagem || null;
        }

        const { error: fallbackError } = await supabase
          .from('config_notificacoes_pedidos')
          .update(fallbackPayload)
          .eq('restaurante_id', cleanRestauranteId)
          .eq('tipo_notificacao', tipoReal)
          .select();

        if (fallbackError) {
          throw new Error(`Erro ao salvar no banco: ${fallbackError.message}`);
        }
        return true;
      }

      throw new Error(`Erro ao salvar no Supabase: ${updateError.message}`);
    }

    return true;
  }

  // =========================================================================
  // CASO 2: Registro AINDA NÃO EXISTE no banco -> Executa INSERT
  // =========================================================================
  console.log(`[salvarNotificacaoMensagem] Criando novo registro em config_notificacoes_pedidos para ${codigoUpper}`);

  const insertPayload: Record<string, any> = {
    restaurante_id: cleanRestauranteId,
    tipo_notificacao: codigoUpper,
    ativo: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (codigoUpper === 'AVALIACAO_AUTOMATICA' || codigoUpper === 'AVALIACAO') {
    insertPayload.mensagem_avaliacao = dados.mensagem_solicitacao?.trim() || null;
    insertPayload.mensagem_agradecimento_avaliacao = dados.mensagem_agradecimento?.trim() || null;
  } else if (codigoUpper === 'PEDIDO_PRONTO' || codigoUpper === 'PEDIDO_CONCLUIDO') {
    insertPayload.mensagem_delivery = dados.mensagem_delivery?.trim() || null;
    insertPayload.mensagem_retirada = dados.mensagem_retirada?.trim() || null;
  } else {
    insertPayload.mensagem_personalizada = dados.mensagem?.trim() || null;
  }

  const { error: insertError } = await supabase
    .from('config_notificacoes_pedidos')
    .insert(insertPayload)
    .select();

  if (insertError) {
    console.warn('[salvarNotificacaoMensagem] Erro no INSERT com colunas específicas, tentando fallback:', insertError);

    // Fallback com campos genéricos
    const fallbackPayload: Record<string, any> = {
      restaurante_id: cleanRestauranteId,
      tipo_notificacao: codigoUpper,
      ativo: true,
      updated_at: new Date().toISOString(),
    };

    if (codigoUpper === 'AVALIACAO_AUTOMATICA' || codigoUpper === 'AVALIACAO') {
      fallbackPayload.mensagem = dados.mensagem_solicitacao || null;
    } else if (codigoUpper === 'PEDIDO_PRONTO' || codigoUpper === 'PEDIDO_CONCLUIDO') {
      fallbackPayload.mensagem = dados.mensagem_delivery || null;
    } else {
      fallbackPayload.mensagem = dados.mensagem || null;
    }

    const { error: fallbackError } = await supabase
      .from('config_notificacoes_pedidos')
      .insert(fallbackPayload)
      .select();

    if (fallbackError) {
      console.error('[salvarNotificacaoMensagem] Erro fatal no INSERT fallback:', fallbackError);
      throw new Error(`Erro ao criar registro da notificação: ${fallbackError.message}`);
    }
  }

  return true;
}

/**
 * Restaura as mensagens padrão de uma notificação na tabela public.config_notificacoes_pedidos.
 * Se existir, define as mensagens personalizadas como NULL.
 * Se não existir, não é necessário fazer nada pois o padrão já se aplica.
 */
export async function restaurarNotificacaoPadrao(
  codigo: string,
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();
  const codigoUpper = (codigo || '').trim().toUpperCase();
  const tiposParaBuscar = getTiposCompativeisNotificacao(codigoUpper);

  const { data: rows, error: checkError } = await supabase
    .from('config_notificacoes_pedidos')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('tipo_notificacao', tiposParaBuscar);

  if (checkError) {
    throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
  }

  if (!rows || rows.length === 0) {
    // Se o registro não existe no banco, as mensagens padrão já estão ativas por definição
    return true;
  }

  const existingRow = rows[0];
  const tipoReal = existingRow.tipo_notificacao || codigoUpper;

  const resetPayload: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if ('mensagem_personalizada' in existingRow) resetPayload.mensagem_personalizada = null;
  if ('mensagem' in existingRow) resetPayload.mensagem = null;
  if ('mensagem_delivery' in existingRow) resetPayload.mensagem_delivery = null;
  if ('mensagem_retirada' in existingRow) resetPayload.mensagem_retirada = null;
  if ('mensagem_avaliacao' in existingRow) resetPayload.mensagem_avaliacao = null;
  if ('mensagem_agradecimento_avaliacao' in existingRow) resetPayload.mensagem_agradecimento_avaliacao = null;
  if ('mensagem_solicitacao' in existingRow) resetPayload.mensagem_solicitacao = null;
  if ('mensagem_agradecimento' in existingRow) resetPayload.mensagem_agradecimento = null;

  const { error: updateError } = await supabase
    .from('config_notificacoes_pedidos')
    .update(resetPayload)
    .eq('restaurante_id', cleanRestauranteId)
    .eq('tipo_notificacao', tipoReal)
    .select();

  if (updateError) {
    throw new Error(`Erro ao restaurar mensagem padrão: ${updateError.message}`);
  }

  return true;
}



