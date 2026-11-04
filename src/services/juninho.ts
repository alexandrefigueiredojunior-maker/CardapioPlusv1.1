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
// SEÇÃO: NOTIFICAÇÕES DE PEDIDOS DO JUNINHO (WHATSAPP)
// ============================================================================

export const NOTIFICACOES_PEDIDO_PADRAO: NotificacaoPedidoConfig[] = [
  {
    codigo: 'pedido_em_preparacao',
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
    codigo: 'pedido_pronto',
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
    codigo: 'pedido_saiu_entrega',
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
    codigo: 'pedido_concluido',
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
    codigo: 'pedido_cancelado',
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
    codigo: 'avaliacao_automatica',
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
 * Consulta e monta as 6 notificações de pedidos a partir de public.configuracoes_intencoes.
 */
export async function fetchNotificacoesPedidos(restauranteId: string): Promise<NotificacaoPedidoConfig[]> {
  if (!supabase || !restauranteId) {
    return NOTIFICACOES_PEDIDO_PADRAO;
  }

  const cleanRestauranteId = restauranteId.trim();

  // Consulta todos os registros de configuracoes_intencoes para este restaurante
  const { data: dbRows, error } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId);

  if (error) {
    console.warn('[fetchNotificacoesPedidos] Erro na consulta ao banco:', error);
    return NOTIFICACOES_PEDIDO_PADRAO;
  }

  const rows = dbRows || [];

  // Mapeia cada uma das 6 notificações padrão mesclando com os registros reais do banco
  return NOTIFICACOES_PEDIDO_PADRAO.map((padrao) => {
    // 1. Caso de Avaliação Automática
    if (padrao.codigo === 'avaliacao_automatica') {
      const rowPrincipal = rows.find(
        (r) => r.intencao === 'avaliacao_automatica' || r.intencao === 'avaliacao'
      );
      const rowSolicitacao = rows.find(
        (r) => r.intencao === 'mensagem_avaliacao'
      );
      const rowAgradecimento = rows.find(
        (r) => r.intencao === 'mensagem_agradecimento_avaliacao'
      );

      let msgSolicitacao: string | null = null;
      let msgAgradecimento: string | null = null;

      if (rowSolicitacao) {
        msgSolicitacao = rowSolicitacao.mensagem_personalizada;
      }
      if (rowAgradecimento) {
        msgAgradecimento = rowAgradecimento.mensagem_personalizada;
      }

      if (rowPrincipal?.mensagem_personalizada) {
        try {
          const parsed = JSON.parse(rowPrincipal.mensagem_personalizada);
          if (parsed && typeof parsed === 'object') {
            msgSolicitacao = parsed.mensagem_avaliacao || parsed.solicitacao || msgSolicitacao;
            msgAgradecimento = parsed.mensagem_agradecimento_avaliacao || parsed.agradecimento || msgAgradecimento;
          } else {
            msgSolicitacao = msgSolicitacao || rowPrincipal.mensagem_personalizada;
          }
        } catch {
          msgSolicitacao = msgSolicitacao || rowPrincipal.mensagem_personalizada;
        }
      }

      const isAtivo = rowPrincipal ? rowPrincipal.ativo : (rowSolicitacao ? rowSolicitacao.ativo : padrao.ativo);

      return {
        ...padrao,
        id: rowPrincipal?.id || rowSolicitacao?.id,
        restaurante_id: cleanRestauranteId,
        ativo: isAtivo,
        mensagem_personalizada_solicitacao: msgSolicitacao,
        mensagem_personalizada_agradecimento: msgAgradecimento,
        updated_at: rowPrincipal?.updated_at || rowSolicitacao?.updated_at,
      };
    }

    // 2. Notificações com Suporte a Delivery e Retirada (pedido_pronto, pedido_concluido)
    if (padrao.suportaModalidades) {
      const rowPrincipal = rows.find(
        (r) => r.intencao === padrao.codigo || r.intencao === padrao.codigo.replace('pedido_', '')
      );
      const rowDelivery = rows.find(
        (r) => r.intencao === `${padrao.codigo}_delivery`
      );
      const rowRetirada = rows.find(
        (r) => r.intencao === `${padrao.codigo}_retirada`
      );

      let msgDelivery: string | null = rowDelivery?.mensagem_personalizada ?? null;
      let msgRetirada: string | null = rowRetirada?.mensagem_personalizada ?? null;

      if (rowPrincipal?.mensagem_personalizada) {
        try {
          const parsed = JSON.parse(rowPrincipal.mensagem_personalizada);
          if (parsed && typeof parsed === 'object') {
            msgDelivery = parsed.delivery || msgDelivery;
            msgRetirada = parsed.retirada || msgRetirada;
          } else {
            msgDelivery = msgDelivery || rowPrincipal.mensagem_personalizada;
          }
        } catch {
          msgDelivery = msgDelivery || rowPrincipal.mensagem_personalizada;
        }
      }

      const isAtivo = rowPrincipal ? rowPrincipal.ativo : padrao.ativo;

      return {
        ...padrao,
        id: rowPrincipal?.id || rowDelivery?.id,
        restaurante_id: cleanRestauranteId,
        ativo: isAtivo,
        mensagem_personalizada_delivery: msgDelivery,
        mensagem_personalizada_retirada: msgRetirada,
        updated_at: rowPrincipal?.updated_at,
      };
    }

    // 3. Notificações Simples (pedido_em_preparacao, pedido_saiu_entrega, pedido_cancelado)
    const row = rows.find(
      (r) =>
        r.intencao === padrao.codigo ||
        r.intencao === padrao.codigo.replace('pedido_', '') ||
        (padrao.codigo === 'pedido_saiu_entrega' && (r.intencao === 'saiu_entrega' || r.intencao === 'em_entrega'))
    );

    if (row) {
      return {
        ...padrao,
        id: row.id,
        restaurante_id: cleanRestauranteId,
        ativo: row.ativo ?? padrao.ativo,
        mensagem_personalizada: row.mensagem_personalizada,
        updated_at: row.updated_at,
      };
    }

    return {
      ...padrao,
      restaurante_id: cleanRestauranteId,
    };
  });
}

/**
 * Alterna o status de ativação de uma notificação de pedido executando UPDATE real no Supabase.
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

  // Diagnóstico pré-UPDATE
  try {
    const authData = await supabase.auth.getUser();
    console.log('[toggleNotificacao] Dados antes do UPDATE:', {
      restauranteId: cleanRestauranteId,
      codigoNotificacao: codigo,
      ativo,
      authUid: authData?.data?.user?.id || null,
    });
  } catch {}

  // Busca se existe registro com este código ou variações na tabela configuracoes_intencoes
  const codigosParaBuscar = [codigo];
  if (codigo === 'avaliacao_automatica') {
    codigosParaBuscar.push('avaliacao', 'mensagem_avaliacao', 'mensagem_agradecimento_avaliacao');
  } else if (codigo === 'pedido_pronto') {
    codigosParaBuscar.push('pronto', 'pedido_pronto_delivery', 'pedido_pronto_retirada');
  } else if (codigo === 'pedido_concluido') {
    codigosParaBuscar.push('concluido', 'entregue', 'pedido_concluido_delivery', 'pedido_concluido_retirada');
  } else if (codigo === 'pedido_saiu_entrega') {
    codigosParaBuscar.push('saiu_entrega', 'em_entrega');
  } else if (codigo === 'pedido_em_preparacao') {
    codigosParaBuscar.push('em_preparo', 'preparando');
  } else if (codigo === 'pedido_cancelado') {
    codigosParaBuscar.push('cancelado');
  }

  const { data: rows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('intencao', codigosParaBuscar);

  if (checkError) {
    console.error('[toggleNotificacao] Erro ao consultar existência:', checkError);
    throw new Error(`Erro ao verificar notificação no banco: ${checkError.message}`);
  }

  if (!rows || rows.length === 0) {
    console.warn('[toggleNotificacao] Registro não encontrado:', {
      restaurante_id: cleanRestauranteId,
      codigosBuscados: codigosParaBuscar,
    });
    throw new Error(
      `A configuração da notificação "${codigo}" não foi localizada na tabela configuracoes_intencoes.`
    );
  }

  // Executa UPDATE nos registros correspondentes encontrados
  const { error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      ativo,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .in(
      'intencao',
      rows.map((r) => r.intencao)
    )
    .select();

  if (updateError) {
    console.error('[toggleNotificacao] Erro no UPDATE Supabase:', updateError);
    throw new Error(`Erro ao atualizar status da notificação: ${updateError.message}`);
  }

  return true;
}

/**
 * Salva as mensagens de uma notificação de pedido executando UPDATE real no Supabase.
 * - Suporta Delivery e Retirada
 * - Suporta Avaliação (mensagem_avaliacao e mensagem_agradecimento_avaliacao)
 * - Suporta notificações simples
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

  // Diagnóstico pré-UPDATE
  try {
    const authData = await supabase.auth.getUser();
    console.log('[salvarNotificacaoMensagem] Dados antes do UPDATE:', {
      restauranteId: cleanRestauranteId,
      codigoNotificacao: codigo,
      dados,
      authUid: authData?.data?.user?.id || null,
    });
  } catch {}

  // 1. Caso de Avaliação Automática: salva mensagem_avaliacao e mensagem_agradecimento_avaliacao
  if (codigo === 'avaliacao_automatica') {
    const solLimpo = dados.mensagem_solicitacao?.trim() || null;
    const agrLimpo = dados.mensagem_agradecimento?.trim() || null;

    // Verifica quais registros existem no Supabase
    const { data: rows, error: checkError } = await supabase
      .from('configuracoes_intencoes')
      .select('*')
      .eq('restaurante_id', cleanRestauranteId)
      .in('intencao', ['avaliacao_automatica', 'avaliacao', 'mensagem_avaliacao', 'mensagem_agradecimento_avaliacao']);

    if (checkError) {
      throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
    }

    if (!rows || rows.length === 0) {
      throw new Error(
        `A configuração da notificação de avaliação não foi localizada na tabela configuracoes_intencoes para este restaurante.`
      );
    }

    let updatedAny = false;

    // Se existir registro específico 'mensagem_avaliacao', atualiza diretamente
    const rowSol = rows.find((r) => r.intencao === 'mensagem_avaliacao');
    if (rowSol) {
      const { error: errSol } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: solLimpo,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', 'mensagem_avaliacao')
        .select();
      if (!errSol) updatedAny = true;
    }

    // Se existir registro específico 'mensagem_agradecimento_avaliacao', atualiza diretamente
    const rowAgr = rows.find((r) => r.intencao === 'mensagem_agradecimento_avaliacao');
    if (rowAgr) {
      const { error: errAgr } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: agrLimpo,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', 'mensagem_agradecimento_avaliacao')
        .select();
      if (!errAgr) updatedAny = true;
    }

    // Se existir registro central 'avaliacao_automatica' ou 'avaliacao', salva objeto estruturado
    const rowPrincipal = rows.find((r) => r.intencao === 'avaliacao_automatica' || r.intencao === 'avaliacao');
    if (rowPrincipal) {
      const payloadObj = JSON.stringify({
        mensagem_avaliacao: solLimpo,
        mensagem_agradecimento_avaliacao: agrLimpo,
      });

      const { error: errPrinc } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: payloadObj,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', rowPrincipal.intencao)
        .select();

      if (!errPrinc) updatedAny = true;
    }

    if (!updatedAny) {
      throw new Error('Falha ao persistir alterações da avaliação no Supabase.');
    }

    return true;
  }

  // 2. Caso de Notificações com Suporte a Delivery e Retirada (pedido_pronto, pedido_concluido)
  if (codigo === 'pedido_pronto' || codigo === 'pedido_concluido') {
    const delLimpo = dados.mensagem_delivery?.trim() || null;
    const retLimpo = dados.mensagem_retirada?.trim() || null;

    const { data: rows, error: checkError } = await supabase
      .from('configuracoes_intencoes')
      .select('*')
      .eq('restaurante_id', cleanRestauranteId)
      .in('intencao', [
        codigo,
        codigo.replace('pedido_', ''),
        `${codigo}_delivery`,
        `${codigo}_retirada`,
      ]);

    if (checkError) {
      throw new Error(`Erro ao verificar notificação no banco: ${checkError.message}`);
    }

    if (!rows || rows.length === 0) {
      throw new Error(
        `A configuração da notificação "${codigo}" não foi localizada na tabela configuracoes_intencoes.`
      );
    }

    let updatedAny = false;

    // Se existirem registros separados para delivery e retirada
    const rowDel = rows.find((r) => r.intencao === `${codigo}_delivery`);
    if (rowDel) {
      const { error: errDel } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: delLimpo,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', `${codigo}_delivery`)
        .select();
      if (!errDel) updatedAny = true;
    }

    const rowRet = rows.find((r) => r.intencao === `${codigo}_retirada`);
    if (rowRet) {
      const { error: errRet } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: retLimpo,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', `${codigo}_retirada`)
        .select();
      if (!errRet) updatedAny = true;
    }

    // Se existir registro único central, salva formato estruturado JSON com delivery e retirada
    const rowPrincipal = rows.find(
      (r) => r.intencao === codigo || r.intencao === codigo.replace('pedido_', '')
    );
    if (rowPrincipal) {
      const payloadObj = JSON.stringify({
        delivery: delLimpo,
        retirada: retLimpo,
      });

      const { error: errPrinc } = await supabase
        .from('configuracoes_intencoes')
        .update({
          mensagem_personalizada: payloadObj,
          updated_at: new Date().toISOString(),
        })
        .eq('restaurante_id', cleanRestauranteId)
        .eq('intencao', rowPrincipal.intencao)
        .select();

      if (!errPrinc) updatedAny = true;
    }

    if (!updatedAny) {
      throw new Error('Falha ao atualizar mensagem no Supabase.');
    }

    return true;
  }

  // 3. Notificações Simples (pedido_em_preparacao, pedido_saiu_entrega, pedido_cancelado)
  const textoLimpo = dados.mensagem?.trim() || null;

  const codigosBuscados = [codigo, codigo.replace('pedido_', '')];
  if (codigo === 'pedido_saiu_entrega') {
    codigosBuscados.push('saiu_entrega', 'em_entrega');
  }

  const { data: rows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('intencao', codigosBuscados);

  if (checkError) {
    throw new Error(`Erro ao verificar notificação no banco: ${checkError.message}`);
  }

  if (!rows || rows.length === 0) {
    throw new Error(
      `A configuração da notificação "${codigo}" não foi localizada na tabela configuracoes_intencoes.`
    );
  }

  const alvo = rows[0];

  const { error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: textoLimpo,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .eq('intencao', alvo.intencao)
    .select();

  if (updateError) {
    console.error('[salvarNotificacaoMensagem] Erro no UPDATE Supabase:', updateError);
    throw new Error(`Erro ao atualizar mensagem: ${updateError.message}`);
  }

  return true;
}

/**
 * Restaura a mensagem padrão de uma notificação de pedido definindo mensagem_personalizada como NULL.
 */
export async function restaurarNotificacaoPadrao(
  codigo: string,
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();

  const codigosBuscados = [
    codigo,
    codigo.replace('pedido_', ''),
    `${codigo}_delivery`,
    `${codigo}_retirada`,
    'mensagem_avaliacao',
    'mensagem_agradecimento_avaliacao',
    'avaliacao_automatica',
  ];

  const { data: rows, error: checkError } = await supabase
    .from('configuracoes_intencoes')
    .select('*')
    .eq('restaurante_id', cleanRestauranteId)
    .in('intencao', codigosBuscados);

  if (checkError) {
    throw new Error(`Erro ao consultar o banco de dados: ${checkError.message}`);
  }

  if (!rows || rows.length === 0) {
    throw new Error(
      `A configuração da notificação "${codigo}" não foi localizada no banco de dados para este restaurante.`
    );
  }

  const { error: updateError } = await supabase
    .from('configuracoes_intencoes')
    .update({
      mensagem_personalizada: null,
      updated_at: new Date().toISOString(),
    })
    .eq('restaurante_id', cleanRestauranteId)
    .in(
      'intencao',
      rows.map((r) => r.intencao)
    )
    .select();

  if (updateError) {
    throw new Error(`Erro ao restaurar mensagem padrão: ${updateError.message}`);
  }

  return true;
}


