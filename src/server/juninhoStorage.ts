import fs from 'fs';
import path from 'path';

export interface IntencaoDbRecord {
  id: string;
  restaurante_id: string;
  intencao: string;
  nome: string;
  mensagem_padrao: string;
  mensagem_personalizada: string | null;
  exemplos: string[];
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

const STORAGE_FILE = path.resolve(process.cwd(), 'src/server/juninho_intencoes_cache.json');

export const DEFAULT_12_INTENCOES = [
  // 1. Conversa
  {
    intencao: 'saudacao',
    nome: 'Saudação',
    mensagem_padrao: 'Olá, {nome}! Tudo bem? Seja bem-vindo ao {restaurante}! Como posso te ajudar hoje?',
    exemplos: ['Olá', 'Oi', 'Boa tarde', 'Gostaria de falar com alguém', 'Bom dia', 'Boa noite'],
  },
  {
    intencao: 'agradecimento',
    nome: 'Agradecimento',
    mensagem_padrao: 'Por nada, {nome}! Estamos sempre à disposição. Se precisar de mais alguma coisa, é só chamar!',
    exemplos: ['Obrigado', 'Valeu', 'Agradeço', 'Muito obrigado', 'Muito obrigada'],
  },
  {
    intencao: 'despedida',
    nome: 'Despedida',
    mensagem_padrao: 'Até logo, {nome}! Obrigado pela preferência e tenha um ótimo dia!',
    exemplos: ['Tchau', 'Até mais', 'Falou', 'Boa noite', 'Até logo', 'Valeu, abraço'],
  },
  {
    intencao: 'falar_com_atendente',
    nome: 'Falar com atendente',
    mensagem_padrao: 'Com certeza, {nome}! Já vou te transferir para um de nossos atendentes. Um instante, por favor!',
    exemplos: ['Quero falar com uma pessoa', 'Atendente por favor', 'Humano', 'Falar com atendente', 'Pessoa real'],
  },

  // 2. Informações
  {
    intencao: 'consultar_cardapio',
    nome: 'Consultar cardápio',
    mensagem_padrao: 'Você pode acessar nosso cardápio completo pelo link: {link_cardapio}. Fique à vontade para escolher!',
    exemplos: ['Ver cardápio', 'Quais as opções?', 'O que vocês vendem?', 'Cardápio por favor', 'Me manda o cardápio'],
  },
  {
    intencao: 'horario_funcionamento',
    nome: 'Horário de funcionamento',
    mensagem_padrao: 'Nosso horário de funcionamento é: {horario_funcionamento}. Esperamos você!',
    exemplos: ['Qual o horário de vocês?', 'Está aberto?', 'Até que horas funciona?', 'Abrem aos domingos?', 'Que horas fecha?'],
  },
  {
    intencao: 'endereco_localizacao',
    nome: 'Endereço e localização',
    mensagem_padrao: 'Estamos localizados em: {endereco}. Veja como chegar pelo link: {link_localizacao}.',
    exemplos: ['Onde fica?', 'Qual o endereço?', 'Como chegar aí?', 'Onde vocês estão?', 'Passa o mapa por favor'],
  },
  {
    intencao: 'formas_pagamento',
    nome: 'Formas de pagamento',
    mensagem_padrao: 'Aceitamos as seguintes formas de pagamento: {formas_pagamento}. Caso tenha dúvidas sobre alguma modalidade, pode perguntar!',
    exemplos: ['Aceitam cartão?', 'Posso pagar no Pix?', 'Quais as formas de pagamento?', 'Aceita dinheiro?', 'Aceita vale refeição?'],
  },

  // 3. Pedidos
  {
    intencao: 'fazer_pedido',
    nome: 'Fazer pedido',
    mensagem_padrao: 'Para fazer seu pedido de forma rápida e prática, basta acessar nosso cardápio online: {link_cardapio}. Escolha os itens e finalize diretamente por lá!',
    exemplos: ['Quero pedir uma pizza', 'Fazer um pedido', 'Como peço?', 'Quero fazer um pedido', 'Pedir delivery'],
  },
  {
    intencao: 'consultar_status_pedido',
    nome: 'Consultar status do pedido',
    mensagem_padrao: 'Vou verificar o status do seu pedido agora mesmo! Um instante...',
    exemplos: ['Cadê meu pedido?', 'Como está a entrega?', 'Demora muito para chegar?', 'Status do pedido', 'Meu pedido já saiu?'],
  },
  {
    intencao: 'cancelar_pedido',
    nome: 'Cancelar pedido',
    mensagem_padrao: 'Compreendo, {nome}. Vou direcionar sua solicitação de cancelamento para nossa equipe agora mesmo para verificar o status do preparo.',
    exemplos: ['Quero cancelar meu pedido', 'Cancela por favor', 'Desisti do pedido', 'Não vou querer mais', 'Cancelar meu pedido'],
  },
  {
    intencao: 'taxa_prazo_entrega',
    nome: 'Taxa e prazo de entrega',
    mensagem_padrao: 'Para calcular a taxa e o prazo estimado de entrega, por favor nos envie seu endereço ou localização com CEP!',
    exemplos: ['Qual o valor da entrega?', 'Entrega no meu bairro?', 'Quanto tempo demora a entrega?', 'Qual a taxa do motoboy?', 'Quanto custa o delivery?'],
  },
];

function readCache(): Record<string, Record<string, IntencaoDbRecord>> {
  try {
    if (fs.existsSync(STORAGE_FILE)) {
      const raw = fs.readFileSync(STORAGE_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[JuninhoStorage] Erro ao ler arquivo de cache:', e);
  }
  return {};
}

function writeCache(data: Record<string, Record<string, IntencaoDbRecord>>) {
  try {
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[JuninhoStorage] Erro ao gravar arquivo de cache:', e);
  }
}

/**
 * Garante que o restaurante possua as 12 intenções devidamente registradas.
 */
export function getOrSeedLocalIntencoes(restauranteId: string): IntencaoDbRecord[] {
  const cache = readCache();
  if (!cache[restauranteId]) {
    cache[restauranteId] = {};
  }

  const restStore = cache[restauranteId];
  const now = new Date().toISOString();

  for (const def of DEFAULT_12_INTENCOES) {
    if (!restStore[def.intencao]) {
      restStore[def.intencao] = {
        id: `${restauranteId}-${def.intencao}`,
        restaurante_id: restauranteId,
        intencao: def.intencao,
        nome: def.nome,
        mensagem_padrao: def.mensagem_padrao,
        mensagem_personalizada: null,
        exemplos: def.exemplos,
        ativo: true,
        created_at: now,
        updated_at: now,
      };
    }
  }

  writeCache(cache);
  return Object.values(restStore);
}

export function updateLocalIntencao(
  id: string,
  restauranteId: string | undefined,
  patch: Partial<IntencaoDbRecord>
): IntencaoDbRecord | null {
  const cache = readCache();
  let found: IntencaoDbRecord | null = null;
  const now = new Date().toISOString();

  for (const restId of Object.keys(cache)) {
    if (restauranteId && restId !== restauranteId) continue;
    const items = cache[restId];
    for (const intencaoKey of Object.keys(items)) {
      if (items[intencaoKey].id === id || intencaoKey === id || items[intencaoKey].id.endsWith(`-${id}`)) {
        items[intencaoKey] = {
          ...items[intencaoKey],
          ...patch,
          updated_at: now,
        };
        found = items[intencaoKey];
        break;
      }
    }
    if (found) break;
  }

  if (found) {
    writeCache(cache);
  }
  return found;
}
