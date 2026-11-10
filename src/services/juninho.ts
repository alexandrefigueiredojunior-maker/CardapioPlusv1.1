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
    intencao: 'atendimento_fora_horario',
    nome: 'Atendimento fora do horário',
    categoria: 'conversa',
    descricao: 'Resposta enviada quando o cliente entrar em contato fora do horário de funcionamento do restaurante.',
    mensagem_padrao: 'Olá, {nome}! 😊 No momento estamos fechados. Nosso horário de funcionamento é {horario_funcionamento}. Assim que abrirmos, teremos prazer em atender você! ❤️',
    exemplos: ['Vocês estão abertos?', 'Tem alguém aí?', 'Quero fazer um pedido, mas está fechado?', 'Quando vocês abrem?'],
    acao_automatica: 'Envia a mensagem personalizada quando o restaurante estiver fora do horário de funcionamento, sem iniciar o atendimento normal.',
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
 * Consulta as intenções do restaurante e garante que exista a configuração
 * de atendimento fora do horário.
 *
 * A inserção utiliza somente colunas existentes em public.configuracoes_intencoes.
 * Categoria, descrição e ação automática são metadados locais, não colunas do banco.
 */
export async function fetchIntencoes(restauranteId: string): Promise<ConfiguracaoIntencao[]> {
  if (!supabase || !restauranteId) {
    return [];
  }

  const cleanRestauranteId = restauranteId.trim();
  const codigoForaHorario = 'atendimento_fora_horario';

  const consultarIntencoes = async () => {
    const { data, error } = await supabase
      .from('configuracoes_intencoes')
      .select('*')
      .eq('restaurante_id', cleanRestauranteId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[fetchIntencoes] Erro ao consultar public.configuracoes_intencoes:', error);
      throw error;
    }

    return (data || []) as any[];
  };

  let rows = await consultarIntencoes();

  const foraHorarioExiste = rows.some(
    (row) => (row.intencao || '').trim().toLowerCase() === codigoForaHorario
  );

  // Cria somente se estiver faltando. Não altera registros ou mensagens existentes.
  if (!foraHorarioExiste) {
    const meta = INTENCAO_META_MAP.get(codigoForaHorario);

    if (!meta) {
      throw new Error('Metadados da intenção atendimento_fora_horario não encontrados.');
    }

    const { error: insertError } = await supabase
      .from('configuracoes_intencoes')
      .insert({
        restaurante_id: cleanRestauranteId,
        intencao: meta.intencao,
        nome: meta.nome,
        mensagem_padrao: meta.mensagem_padrao,
        mensagem_personalizada: null,
        exemplos: meta.exemplos,
        ativo: true,
      });

    if (insertError) {
      // Pode ter ocorrido uma criação simultânea por outra sessão.
      rows = await consultarIntencoes();

      const foiCriadaPorOutraSessao = rows.some(
        (row) => (row.intencao || '').trim().toLowerCase() === codigoForaHorario
      );

      if (!foiCriadaPorOutraSessao) {
        console.error('[fetchIntencoes] Erro ao criar atendimento_fora_horario:', insertError);
        throw insertError;
      }
    } else {
      rows = await consultarIntencoes();
    }
  }

  return rows.map((row: any) => enriquecerIntencao(row));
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
// Integração real com a tabela public.config_notificacoes_pedidos utilizada pela
// Edge Function DAPI-ORDER-NOTIFICATIONS.
// Campos reais: restaurante_id, tipo_notificacao, ativo, mensagem_delivery,
// mensagem_retirada, mensagem_avaliacao, mensagem_agradecimento_avaliacao.
// Identificadores reais (5 registros):
// PEDIDO_EM_PREPARACAO, PEDIDO_PRONTO, PEDIDO_SAIU_ENTREGA, PEDIDO_CONCLUIDO, PEDIDO_CANCELADO.
// ============================================================================

export interface ConfigNotificacaoDB {
  id?: string;
  restaurante_id: string;
  tipo_notificacao: string;
  ativo: boolean;
  mensagem_delivery: string | null;
  mensagem_retirada: string | null;
  mensagem_avaliacao: string | null;
  mensagem_agradecimento_avaliacao: string | null;
}

export const CONFIG_NOTIFICACOES_PADRAO: Record<
  string,
  {
    tipo_notificacao: string;
    mensagem_delivery: string | null;
    mensagem_retirada: string | null;
    mensagem_avaliacao: string | null;
    mensagem_agradecimento_avaliacao: string | null;
  }
> = {
  PEDIDO_EM_PREPARACAO: {
    tipo_notificacao: 'PEDIDO_EM_PREPARACAO',
    mensagem_delivery:
      'Olá, {nome}! Seu pedido {codigo_pedido} foi confirmado e nossa cozinha já iniciou o preparo com muito carinho! 👨‍🍳🔥 Tempo estimado: {tempo_estimado}.',
    mensagem_retirada:
      'Olá, {nome}! Seu pedido {codigo_pedido} foi confirmado e nossa cozinha já iniciou o preparo com muito carinho! 👨‍🍳 Avisaremos assim que estiver pronto para retirada no balcão.',
    mensagem_avaliacao: null,
    mensagem_agradecimento_avaliacao: null,
  },
  PEDIDO_PRONTO: {
    tipo_notificacao: 'PEDIDO_PRONTO',
    mensagem_delivery:
      'Oba, {nome}! Seu pedido {codigo_pedido} está prontinho e aguardando a saída do entregador! 🛵 Logo estará com você.',
    mensagem_retirada:
      'Oba, {nome}! Seu pedido {codigo_pedido} já está prontinho para retirada no balcão! 🛍️ Pode vir buscar quando quiser no endereço: {endereco}.',
    mensagem_avaliacao: null,
    mensagem_agradecimento_avaliacao: null,
  },
  PEDIDO_SAIU_ENTREGA: {
    tipo_notificacao: 'PEDIDO_SAIU_ENTREGA',
    mensagem_delivery:
      'Seu pedido {codigo_pedido} acabou de sair para entrega! 🛵💨 Nosso entregador está a caminho de {endereco_entrega}. Fique de olho!',
    mensagem_retirada: null,
    mensagem_avaliacao: null,
    mensagem_agradecimento_avaliacao: null,
  },
  PEDIDO_CONCLUIDO: {
    tipo_notificacao: 'PEDIDO_CONCLUIDO',
    mensagem_delivery:
      'Seu pedido {codigo_pedido} foi entregue com sucesso! 🎉 Bom apetite! Esperamos que goste de cada detalhe.',
    mensagem_retirada:
      'Seu pedido {codigo_pedido} foi retirado com sucesso! 🎉 Bom apetite! Agradecemos muito pela preferência.',
    mensagem_avaliacao:
      'Olá, {nome}! O que achou do seu pedido {codigo_pedido}? ⭐ Sua opinião é muito importante para nós! Avalie nosso atendimento e sabor: {link_avaliacao}',
    mensagem_agradecimento_avaliacao:
      'Muito obrigado pela sua avaliação, {nome}! ❤️ Sua opinião nos ajuda a evoluir a cada dia. Esperamos você novamente no {restaurante}!',
  },
  PEDIDO_CANCELADO: {
    tipo_notificacao: 'PEDIDO_CANCELADO',
    mensagem_delivery:
      'Olá, {nome}. Informamos que seu pedido {codigo_pedido} foi cancelado. Motivo: {motivo_cancelamento}. Se tiver qualquer dúvida, estamos à disposição para ajudar!',
    mensagem_retirada:
      'Olá, {nome}. Informamos que seu pedido {codigo_pedido} para retirada no balcão foi cancelado. Motivo: {motivo_cancelamento}. Se tiver qualquer dúvida, estamos à disposição para ajudar!',
    mensagem_avaliacao: null,
    mensagem_agradecimento_avaliacao: null,
  },
};

export const NOTIFICACOES_PEDIDO_PADRAO: NotificacaoPedidoConfig[] = [
  {
    codigo: 'PEDIDO_EM_PREPARACAO',
    tipo_notificacao: 'PEDIDO_EM_PREPARACAO',
    nome: 'Pedido em preparação',
    descricao: 'Enviada automaticamente quando o restaurante aceita o pedido e inicia o preparo na cozinha.',
    ativo: true,
    suportaModalidades: true,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_EM_PREPARACAO.mensagem_delivery!,
    mensagem_padrao_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_EM_PREPARACAO.mensagem_retirada!,
    mensagem_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_EM_PREPARACAO.mensagem_delivery,
    mensagem_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_EM_PREPARACAO.mensagem_retirada,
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
    mensagem_padrao_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_PRONTO.mensagem_delivery!,
    mensagem_padrao_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_PRONTO.mensagem_retirada!,
    mensagem_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_PRONTO.mensagem_delivery,
    mensagem_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_PRONTO.mensagem_retirada,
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
    mensagem_padrao_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_SAIU_ENTREGA.mensagem_delivery!,
    mensagem_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_SAIU_ENTREGA.mensagem_delivery,
    mensagem_retirada: null,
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
    mensagem_padrao_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_delivery!,
    mensagem_padrao_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_retirada!,
    mensagem_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_delivery,
    mensagem_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_retirada,
    mensagem_avaliacao: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_avaliacao,
    mensagem_agradecimento_avaliacao: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_agradecimento_avaliacao,
    variaveis: ['{nome}', '{codigo_pedido}', '{itens_pedido}', '{total_pedido}', '{restaurante}'],
  },
  {
    codigo: 'PEDIDO_CANCELADO',
    tipo_notificacao: 'PEDIDO_CANCELADO',
    nome: 'Pedido cancelado',
    descricao: 'Enviada caso o pedido seja cancelado pelo restaurante, informando o motivo para o cliente.',
    ativo: true,
    suportaModalidades: true,
    exclusivoDelivery: false,
    isAvaliacao: false,
    mensagem_padrao_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CANCELADO.mensagem_delivery!,
    mensagem_padrao_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CANCELADO.mensagem_retirada!,
    mensagem_delivery: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CANCELADO.mensagem_delivery,
    mensagem_retirada: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CANCELADO.mensagem_retirada,
    variaveis: ['{nome}', '{codigo_pedido}', '{motivo_cancelamento}', '{restaurante}'],
  },
  {
    codigo: 'AVALIACAO_AUTOMATICA',
    tipo_notificacao: 'PEDIDO_CONCLUIDO',
    nome: 'Avaliação automática',
    descricao: 'Enviada após a conclusão do pedido convidando o cliente a avaliar a experiência, seguida de uma mensagem de agradecimento. Pertence ao registro PEDIDO_CONCLUIDO.',
    ativo: true,
    suportaModalidades: false,
    exclusivoDelivery: false,
    isAvaliacao: true,
    mensagem_padrao_solicitacao: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_avaliacao!,
    mensagem_padrao_agradecimento: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_agradecimento_avaliacao!,
    mensagem_avaliacao: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_avaliacao,
    mensagem_agradecimento_avaliacao: CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO.mensagem_agradecimento_avaliacao,
    variaveis: ['{nome}', '{codigo_pedido}', '{link_avaliacao}', '{restaurante}'],
  },
];

/**
 * Converte as linhas do banco (5 tipos) nos cards de configuração da interface.
 * O item de avaliação reflete os campos mensagem_avaliacao e mensagem_agradecimento_avaliacao
 * do próprio registro PEDIDO_CONCLUIDO, sem criar outro registro no banco.
 */
function buildNotificacoesUI(
  rows: ConfigNotificacaoDB[],
  restauranteId: string
): NotificacaoPedidoConfig[] {
  const rowMap = new Map<string, ConfigNotificacaoDB>();
  for (const r of rows) {
    if (r.tipo_notificacao) {
      rowMap.set(r.tipo_notificacao.toUpperCase(), r);
    }
  }

  const rowConcluido = rowMap.get('PEDIDO_CONCLUIDO');

  return NOTIFICACOES_PEDIDO_PADRAO.map((padrao) => {
    // Caso de Avaliação Automática: utiliza os campos do registro PEDIDO_CONCLUIDO
    if (padrao.codigo === 'AVALIACAO_AUTOMATICA') {
      const msgAvaliacao = rowConcluido?.mensagem_avaliacao ?? padrao.mensagem_padrao_solicitacao ?? null;
      const msgAgradecimento = rowConcluido?.mensagem_agradecimento_avaliacao ?? padrao.mensagem_padrao_agradecimento ?? null;
      const isAvaliacaoAtiva = Boolean(rowConcluido?.ativo && rowConcluido?.mensagem_avaliacao !== null);

      return {
        ...padrao,
        id: rowConcluido?.id,
        restaurante_id: restauranteId,
        tipo_notificacao: 'PEDIDO_CONCLUIDO',
        ativo: isAvaliacaoAtiva,
        mensagem_avaliacao: msgAvaliacao,
        mensagem_agradecimento_avaliacao: msgAgradecimento,
      };
    }

    // Para os 5 tipos de pedidos:
    const row = rowMap.get(padrao.tipo_notificacao);
    const padraoConfig = CONFIG_NOTIFICACOES_PADRAO[padrao.tipo_notificacao];

    if (!row) {
      return {
        ...padrao,
        restaurante_id: restauranteId,
        mensagem_delivery: padraoConfig?.mensagem_delivery || null,
        mensagem_retirada: padraoConfig?.mensagem_retirada || null,
        mensagem_avaliacao: padraoConfig?.mensagem_avaliacao || null,
        mensagem_agradecimento_avaliacao: padraoConfig?.mensagem_agradecimento_avaliacao || null,
      };
    }

    return {
      ...padrao,
      id: row.id,
      restaurante_id: restauranteId,
      tipo_notificacao: row.tipo_notificacao,
      ativo: row.ativo ?? true,
      mensagem_delivery: row.mensagem_delivery !== undefined ? row.mensagem_delivery : padraoConfig?.mensagem_delivery || null,
      mensagem_retirada: row.mensagem_retirada !== undefined ? row.mensagem_retirada : padraoConfig?.mensagem_retirada || null,
      mensagem_avaliacao: row.mensagem_avaliacao !== undefined ? row.mensagem_avaliacao : padraoConfig?.mensagem_avaliacao || null,
      mensagem_agradecimento_avaliacao: row.mensagem_agradecimento_avaliacao !== undefined ? row.mensagem_agradecimento_avaliacao : padraoConfig?.mensagem_agradecimento_avaliacao || null,
    };
  });
}

/**
 * Consulta e inicializa as configurações de notificações a partir de public.config_notificacoes_pedidos.
 * Utiliza exclusivamente os 7 campos reais.
 * Se algum dos 5 registros (PEDIDO_EM_PREPARACAO, PEDIDO_PRONTO, PEDIDO_SAIU_ENTREGA, PEDIDO_CONCLUIDO, PEDIDO_CANCELADO)
 * não existir no restaurante, ele é criado automaticamente no Supabase.
 */
export async function fetchNotificacoesPedidos(restauranteId: string): Promise<NotificacaoPedidoConfig[]> {
  if (!supabase || !restauranteId) {
    return NOTIFICACOES_PEDIDO_PADRAO;
  }

  const cleanRestauranteId = restauranteId.trim();

  // Consulta exclusivamente os campos reais na tabela public.config_notificacoes_pedidos
  const { data: dbRows, error: fetchError } = await supabase
    .from('config_notificacoes_pedidos')
    .select('id, restaurante_id, tipo_notificacao, ativo, mensagem_delivery, mensagem_retirada, mensagem_avaliacao, mensagem_agradecimento_avaliacao')
    .eq('restaurante_id', cleanRestauranteId);

  if (fetchError) {
    console.error('[fetchNotificacoesPedidos] Erro na consulta a config_notificacoes_pedidos:', fetchError);
  }

  let rows: ConfigNotificacaoDB[] = (dbRows as any[]) || [];

  // Os 5 identificadores oficiais do backend
  const TIPOS_OFICIAIS = [
    'PEDIDO_EM_PREPARACAO',
    'PEDIDO_PRONTO',
    'PEDIDO_SAIU_ENTREGA',
    'PEDIDO_CONCLUIDO',
    'PEDIDO_CANCELADO',
  ];

  // Identifica quais dos 5 tipos oficiais ainda não existem no banco para este restaurante
  const tiposExistentes = new Set(rows.map((r) => (r.tipo_notificacao || '').trim().toUpperCase()));
  const tiposFaltantes = TIPOS_OFICIAIS.filter((tipo) => !tiposExistentes.has(tipo));

  // Se algum registro não existir, cria-o utilizando exclusivamente os campos reais
  if (tiposFaltantes.length > 0) {
    console.log('[fetchNotificacoesPedidos] Criando registros padrão faltantes:', tiposFaltantes);

    const inserts = tiposFaltantes.map((tipo) => {
      const padrao = CONFIG_NOTIFICACOES_PADRAO[tipo];
      return {
        restaurante_id: cleanRestauranteId,
        tipo_notificacao: tipo,
        ativo: true,
        mensagem_delivery: padrao.mensagem_delivery,
        mensagem_retirada: padrao.mensagem_retirada,
        mensagem_avaliacao: padrao.mensagem_avaliacao,
        mensagem_agradecimento_avaliacao: padrao.mensagem_agradecimento_avaliacao,
      };
    });

    const { data: inserted, error: insertError } = await supabase
      .from('config_notificacoes_pedidos')
      .insert(inserts)
      .select('id, restaurante_id, tipo_notificacao, ativo, mensagem_delivery, mensagem_retirada, mensagem_avaliacao, mensagem_agradecimento_avaliacao');

    if (!insertError && inserted) {
      rows = [...rows, ...(inserted as any[])];
    } else if (insertError) {
      console.error('[fetchNotificacoesPedidos] Erro ao inserir registros faltantes:', insertError);
    }
  }

  return buildNotificacoesUI(rows, cleanRestauranteId);
}

/**
 * Alterna o status ativo/inativo de uma notificação na tabela public.config_notificacoes_pedidos.
 * Atualiza exclusivamente o campo `ativo` (ou mensagem_avaliacao caso seja avaliação),
 * sem apagar ou modificar os demais campos da tabela.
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

  // Caso Avaliação Automática: altera se a avaliação está ativa dentro do registro PEDIDO_CONCLUIDO
  if (codigo === 'AVALIACAO_AUTOMATICA') {
    const padraoAvaliacao = CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO;
    const { error } = await supabase
      .from('config_notificacoes_pedidos')
      .update({
        mensagem_avaliacao: ativo ? padraoAvaliacao.mensagem_avaliacao : null,
      })
      .eq('restaurante_id', cleanRestauranteId)
      .eq('tipo_notificacao', 'PEDIDO_CONCLUIDO');

    if (error) {
      console.error('[toggleNotificacao] Erro ao alternar avaliação em PEDIDO_CONCLUIDO:', error);
      throw new Error(`Erro ao atualizar status da avaliação: ${error.message}`);
    }
    return true;
  }

  // Para os 5 tipos de pedidos: atualiza apenas a coluna `ativo`
  const tipo = codigo.trim().toUpperCase();
  const { error } = await supabase
    .from('config_notificacoes_pedidos')
    .update({
      ativo,
    })
    .eq('restaurante_id', cleanRestauranteId)
    .eq('tipo_notificacao', tipo);

  if (error) {
    console.error('[toggleNotificacao] Erro no UPDATE em config_notificacoes_pedidos:', error);
    throw new Error(`Erro ao atualizar status da notificação: ${error.message}`);
  }

  return true;
}

/**
 * Salva as mensagens de uma notificação na tabela public.config_notificacoes_pedidos.
 * Utiliza exclusivamente os campos:
 * - mensagem_delivery
 * - mensagem_retirada
 * - mensagem_avaliacao
 * - mensagem_agradecimento_avaliacao
 *
 * Atualiza o registro existente sem apagar ou alterar os demais campos.
 * Para avaliação, atualiza exclusivamente o registro PEDIDO_CONCLUIDO.
 */
export async function salvarNotificacaoMensagem(
  codigo: string,
  dados: {
    mensagem_delivery?: string | null;
    mensagem_retirada?: string | null;
    mensagem_avaliacao?: string | null;
    mensagem_agradecimento_avaliacao?: string | null;
  },
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();

  // Caso 1: Avaliação Automática -> atualiza os campos de avaliação no registro PEDIDO_CONCLUIDO
  if (codigo === 'AVALIACAO_AUTOMATICA') {
    const updatePayload: Record<string, any> = {};
    if (dados.mensagem_avaliacao !== undefined) {
      updatePayload.mensagem_avaliacao = dados.mensagem_avaliacao?.trim() || null;
    }
    if (dados.mensagem_agradecimento_avaliacao !== undefined) {
      updatePayload.mensagem_agradecimento_avaliacao = dados.mensagem_agradecimento_avaliacao?.trim() || null;
    }

    const { error } = await supabase
      .from('config_notificacoes_pedidos')
      .update(updatePayload)
      .eq('restaurante_id', cleanRestauranteId)
      .eq('tipo_notificacao', 'PEDIDO_CONCLUIDO');

    if (error) {
      console.error('[salvarNotificacaoMensagem] Erro ao salvar avaliação em PEDIDO_CONCLUIDO:', error);
      throw new Error(`Erro ao salvar no Supabase: ${error.message}`);
    }
    return true;
  }

  // Caso 2: Os 5 tipos de notificações de pedidos
  const tipo = codigo.trim().toUpperCase();
  const updatePayload: Record<string, any> = {};

  if (dados.mensagem_delivery !== undefined) {
    updatePayload.mensagem_delivery = dados.mensagem_delivery?.trim() || null;
  }
  if (dados.mensagem_retirada !== undefined) {
    updatePayload.mensagem_retirada = dados.mensagem_retirada?.trim() || null;
  }

  // Se estiver atualizando PEDIDO_CONCLUIDO e vierem campos de avaliação
  if (tipo === 'PEDIDO_CONCLUIDO') {
    if (dados.mensagem_avaliacao !== undefined) {
      updatePayload.mensagem_avaliacao = dados.mensagem_avaliacao?.trim() || null;
    }
    if (dados.mensagem_agradecimento_avaliacao !== undefined) {
      updatePayload.mensagem_agradecimento_avaliacao = dados.mensagem_agradecimento_avaliacao?.trim() || null;
    }
  }

  const { error } = await supabase
    .from('config_notificacoes_pedidos')
    .update(updatePayload)
    .eq('restaurante_id', cleanRestauranteId)
    .eq('tipo_notificacao', tipo);

  if (error) {
    console.error('[salvarNotificacaoMensagem] Erro no UPDATE em config_notificacoes_pedidos:', error);
    throw new Error(`Erro ao salvar mensagens: ${error.message}`);
  }

  return true;
}

/**
 * Restaura as mensagens padrão de uma notificação na tabela public.config_notificacoes_pedidos.
 * Mantém o registro existente e preserva o campo ativo e os demais campos não restaurados.
 */
export async function restaurarNotificacaoPadrao(
  codigo: string,
  restauranteId: string
): Promise<boolean> {
  if (!supabase) {
    throw new Error('Supabase não conectado.');
  }

  const cleanRestauranteId = restauranteId.trim();

  // Caso Avaliação Automática: restaura mensagens de avaliação do PEDIDO_CONCLUIDO
  if (codigo === 'AVALIACAO_AUTOMATICA') {
    const padrao = CONFIG_NOTIFICACOES_PADRAO.PEDIDO_CONCLUIDO;
    const { error } = await supabase
      .from('config_notificacoes_pedidos')
      .update({
        mensagem_avaliacao: padrao.mensagem_avaliacao,
        mensagem_agradecimento_avaliacao: padrao.mensagem_agradecimento_avaliacao,
      })
      .eq('restaurante_id', cleanRestauranteId)
      .eq('tipo_notificacao', 'PEDIDO_CONCLUIDO');

    if (error) throw new Error(`Erro ao restaurar avaliação: ${error.message}`);
    return true;
  }

  const tipo = codigo.trim().toUpperCase();
  const padrao = CONFIG_NOTIFICACOES_PADRAO[tipo];
  if (!padrao) return true;

  const updatePayload: Record<string, any> = {
    mensagem_delivery: padrao.mensagem_delivery,
    mensagem_retirada: padrao.mensagem_retirada,
  };

  const { error } = await supabase
    .from('config_notificacoes_pedidos')
    .update(updatePayload)
    .eq('restaurante_id', cleanRestauranteId)
    .eq('tipo_notificacao', tipo);

  if (error) throw new Error(`Erro ao restaurar mensagens padrão: ${error.message}`);
  return true;
}



