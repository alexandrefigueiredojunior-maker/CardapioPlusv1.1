import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const INTERNAL_SECRET = Deno.env.get("JUNINHO_INTERNAL_SECRET")!;

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-juninho-internal-secret",
  "Content-Type": "application/json",
};

function normalizarTelefone(value: string) {
  let numero = (value || "").replace(/\D/g, "");

  if (numero.startsWith("55") && numero.length >= 12) {
    numero = numero.slice(2);
  }

  if (numero.length === 11 && numero[2] === "9") {
    numero = numero.slice(0, 2) + numero.slice(3);
  }

  return numero;
}

function moeda(valor: number | string | null) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarEndereco(endereco: any): string {
  if (!endereco) return "";

  if (typeof endereco === "string") {
    try {
      endereco = JSON.parse(endereco);
    } catch {
      return endereco;
    }
  }

  if (typeof endereco !== "object") return String(endereco);

  return [
    endereco.logradouro || endereco.rua,
    endereco.numero,
    endereco.complemento,
    endereco.bairro,
    endereco.cidade,
    endereco.estado,
    endereco.cep,
    endereco.referencia,
  ]
    .filter(Boolean)
    .join(", ");
}

async function montarItensPedido(pedidoId: string) {
  const { data: itens, error } = await supabase
    .from("pedido_itens")
    .select(`
      id,
      nome_produto,
      quantidade,
      valor_total,
      observacao
    `)
    .eq("pedido_id", pedidoId)
    .order("created_at");

  if (error) throw error;

  if (!itens?.length) return "Itens não disponíveis";

  const linhas: string[] = [];

  for (const item of itens) {
    let linha = `${item.quantidade}x ${item.nome_produto}`;

    const { data: adicionais, error: adicionaisError } = await supabase
      .from("pedido_item_adicionais")
      .select("nome_adicional, preco")
      .eq("pedido_item_id", item.id);

    if (adicionaisError) throw adicionaisError;

    if (adicionais?.length) {
      linha += "\n  Adicionais: " +
        adicionais.map((a) => a.nome_adicional).join(", ");
    }

    if (item.observacao) {
      linha += `\n  Observação: ${item.observacao}`;
    }

    linhas.push(linha);
  }

  return linhas.join("\n");
}

function mensagemPadrao(tipo: string, pedido: any, restaurante: any) {
  switch (tipo) {
    case "PEDIDO_EM_PREPARACAO":
      return `Olá, {nome_cliente}! Seu pedido #{numero_pedido} foi aceito e já está sendo preparado por {nome_restaurante}.`;

    case "PEDIDO_PRONTO":
      return pedido.tipo_entrega === "delivery"
        ? `Olá, {nome_cliente}! Seu pedido #{numero_pedido} está pronto e aguardando a entrega.`
        : `Olá, {nome_cliente}! Seu pedido #{numero_pedido} está pronto para retirada.`;

    case "PEDIDO_SAIU_ENTREGA":
      return pedido.link_rastreamento
        ? `Olá, {nome_cliente}! Seu pedido #{numero_pedido} saiu para entrega. Acompanhe o entregador em tempo real: {link_rastreamento}`
        : `Olá, {nome_cliente}! Seu pedido #{numero_pedido} saiu para entrega. Em breve estará com você!`;

    case "PEDIDO_CONCLUIDO":
      return `Olá, {nome_cliente}! Seu pedido #{numero_pedido} foi concluído. Agradecemos por escolher {nome_restaurante}!`;

    case "PEDIDO_CANCELADO":
      return `Olá, {nome_cliente}. Seu pedido #{numero_pedido} foi cancelado por {nome_restaurante}.`;

    default:
      throw new Error(`Tipo de notificação inválido: ${tipo}`);
  }
}

function mensagemPadraoAvaliacao() {
  return "Sua opinião é muito importante para nós! 😊\n\nDe 1 a 5, que nota você daria para sua experiência?\n\nResponda apenas com um número de 1 a 5.";
}

function substituirVariaveis(
  texto: string,
  dados: Record<string, string>
) {
  return texto.replace(/\{([a-zA-Z0-9_]+)\}/g, (original, chave) => {
    return dados[chave] ?? original;
  });
}

async function atualizarNotificacao(
  id: string,
  dados: Record<string, unknown>
) {
  const { error } = await supabase
    .from("notificacoes_pedidos_whatsapp")
    .update({
      ...dados,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) throw error;
}

async function registrarFalha(
  notificacao: any,
  erro: string
) {
  const tentativa = Number(notificacao.tentativas || 1);
  const maxTentativas = Number(notificacao.max_tentativas || 4);
  const agora = new Date();

  const intervalos = [
    30 * 1000,
    2 * 60 * 1000,
    5 * 60 * 1000,
  ];

  if (tentativa >= maxTentativas) {
    await atualizarNotificacao(notificacao.id, {
      status: "falhou",
      erro,
      ultima_tentativa_em: agora.toISOString(),
      proxima_tentativa: null,
      concluida_em: agora.toISOString(),
    });

    console.error(
      `Notificação ${notificacao.id} falhou definitivamente após ${tentativa} tentativas.`
    );

    return;
  }

  const intervalo = intervalos[tentativa - 1];

  if (intervalo === undefined) {
    await atualizarNotificacao(notificacao.id, {
      status: "falhou",
      erro,
      proxima_tentativa: null,
      concluida_em: agora.toISOString(),
    });

    return;
  }

  const proximaTentativa = new Date(
    agora.getTime() + intervalo
  );

  await atualizarNotificacao(notificacao.id, {
    status: "pendente",
    erro,
    ultima_tentativa_em: agora.toISOString(),
    proxima_tentativa: proximaTentativa.toISOString(),
  });

  console.log(
    `Notificação ${notificacao.id}: tentativa ${tentativa} falhou. Próxima tentativa em ${proximaTentativa.toISOString()}.`
  );
}

async function enviarMensagem(
  conversaId: string,
  mensagem: string
) {
  const resposta = await fetch(
    `${SUPABASE_URL}/functions/v1/DAPI-SEND-MESSAGE`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-juninho-internal-secret": INTERNAL_SECRET,
      },
      body: JSON.stringify({
        conversa_id: conversaId,
        text: mensagem,
      }),
    }
  );

  const resultado = await resposta.json().catch(() => ({}));

  if (!resposta.ok || resultado.success === false) {
    throw new Error(
      resultado.error ||
      `Erro no envio WhatsApp: HTTP ${resposta.status}`
    );
  }

  return resultado;
}

async function registrarControleAvaliacao(dados: {
  pedido: any;
  restauranteId: string;
  conversaId: string;
}) {
  const { pedido, restauranteId, conversaId } = dados;

  const { error } = await supabase
    .from("avaliacoes_whatsapp_controle")
    .upsert(
      {
        pedido_id: pedido.id,
        restaurante_id: restauranteId,
        cliente_id: pedido.cliente_id || null,
        conversa_id: conversaId,
        cliente_nome: pedido.cliente_nome || "Cliente",
        cliente_telefone: pedido.cliente_telefone || "",
        status: "aguardando_nota",
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "pedido_id",
        ignoreDuplicates: true,
      }
    );

  if (error) throw error;
}

async function processarAvaliacoesExpiradas() {
  const agora = new Date().toISOString();

  const { data: controles, error } = await supabase
    .from("avaliacoes_whatsapp_controle")
    .select("id, pedido_id, restaurante_id, cliente_id, cliente_nome, cliente_telefone, nota")
    .eq("status", "aguardando_comentario")
    .lte("aguardando_comentario_ate", agora)
    .limit(100);

  if (error) throw error;

  let finalizadas = 0;
  let ignoradas = 0;
  let falhas = 0;

  for (const controle of controles || []) {
    try {
      if (!controle.nota || controle.nota < 1 || controle.nota > 5) {
        console.error(`Avaliação ${controle.id} sem nota válida; registro não finalizado.`);
        ignoradas++;
        continue;
      }

      const { data: restaurante, error: restauranteError } = await supabase
        .from("restaurantes")
        .select("empresa_id")
        .eq("id", controle.restaurante_id)
        .single();

      if (restauranteError) throw restauranteError;

      const { data: existente, error: existenteError } = await supabase
        .from("avaliacoes")
        .select("id")
        .eq("pedido_id", controle.pedido_id)
        .maybeSingle();

      if (existenteError) throw existenteError;

      if (!existente) {
        const { error: insertError } = await supabase
          .from("avaliacoes")
          .insert({
            empresa_id: restaurante.empresa_id,
            restaurante_id: controle.restaurante_id,
            cliente_id: controle.cliente_id,
            pedido_id: controle.pedido_id,
            avaliacao: controle.nota,
            comentario: null,
            cliente_nome: controle.cliente_nome,
            cliente_telefone: controle.cliente_telefone,
          });

        // O índice único por pedido protege contra duas execuções simultâneas.
        if (insertError && insertError.code !== "23505") {
          throw insertError;
        }
      }

      const { data: atualizado, error: updateError } = await supabase
        .from("avaliacoes_whatsapp_controle")
        .update({
          status: "expirada",
          finalizada_em: agora,
          updated_at: agora,
        })
        .eq("id", controle.id)
        .eq("status", "aguardando_comentario")
        .select("id")
        .maybeSingle();

      if (updateError) throw updateError;
      if (atualizado) finalizadas++;
    } catch (error) {
      falhas++;
      console.error(`Erro ao finalizar avaliação ${controle.id}:`, error);
    }
  }

  return {
    encontradas: controles?.length || 0,
    finalizadas,
    ignoradas,
    falhas,
  };
}


// Processamento em lote acionado pelo Cron. A chamada original do trigger
// continua usando notificacao_id e mantém o envio imediato.
async function processarFilaComTrava() {
  const { data: token, error: travaError } = await supabase.rpc(
    "adquirir_trava_whatsapp",
    { p_duracao_segundos: 120 }
  );

  if (travaError) throw travaError;
  if (!token) {
    return { adquirida: false, message: "Já existe um processamento em andamento." };
  }

  let processadas = 0;
  let chamadas = 0;
  let resultadoAvaliacoes: any = null;
  let erroCiclo: unknown = null;

  try {
    // O limite protege o tempo máximo da Edge. O Cron seguinte continua a fila.
    for (let ciclo = 0; ciclo < 5; ciclo++) {
      const { error: renovarError } = await supabase.rpc(
        "renovar_trava_whatsapp",
        { p_token: token, p_duracao_segundos: 120 }
      );
      if (renovarError) throw renovarError;

      const agora = new Date().toISOString();
      const { data: pendentes, error: filaError } = await supabase
        .from("notificacoes_pedidos_whatsapp")
        .select("id")
        .eq("status", "pendente")
        .lte("proxima_tentativa", agora)
        .order("created_at", { ascending: true })
        .limit(25);

      if (filaError) throw filaError;

      for (const item of pendentes || []) {
        const { error: renovarAntesEnvioError } = await supabase.rpc(
          "renovar_trava_whatsapp",
          { p_token: token, p_duracao_segundos: 120 }
        );
        if (renovarAntesEnvioError) throw renovarAntesEnvioError;

        // Reutiliza o fluxo individual já existente, sem duplicar regras/mensagens.
        const resposta = await fetch(
          `${SUPABASE_URL}/functions/v1/DAPI-ORDER-NOTIFICATIONS`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-juninho-internal-secret": INTERNAL_SECRET,
            },
            body: JSON.stringify({ notificacao_id: item.id }),
          }
        );
        chamadas++;
        if (resposta.ok) processadas++;
        else console.error(`Falha ao processar ${item.id}: HTTP ${resposta.status}`);
      }

      resultadoAvaliacoes = await processarAvaliacoesExpiradas();

      // true significa que chegou nova solicitação enquanto a trava estava ativa.
      const { data: continuar, error: finalizarError } = await supabase.rpc(
        "finalizar_ciclo_whatsapp",
        { p_token: token }
      );
      if (finalizarError) throw finalizarError;
      if (!continuar) {
        return {
          adquirida: true,
          notificacoes_consultadas: chamadas,
          notificacoes_processadas: processadas,
          avaliacoes: resultadoAvaliacoes,
        };
      }
    }

    // Se houve novas solicitações continuamente, libera a trava ao atingir o limite;
    // o próximo ciclo do Cron retoma o trabalho sem manter lock indefinidamente.
    await supabase.rpc("liberar_trava_whatsapp", { p_token: token });
    return {
      adquirida: true,
      limite_ciclos_atingido: true,
      notificacoes_consultadas: chamadas,
      notificacoes_processadas: processadas,
      avaliacoes: resultadoAvaliacoes,
    };
  } catch (error) {
    erroCiclo = error;
    throw error;
  } finally {
    // Liberação condicional: não interfere se finalizar_ciclo já liberou ou
    // se outro worker adquiriu uma trava nova.
    const { error: liberarError } = await supabase.rpc(
      "liberar_trava_whatsapp",
      { p_token: token }
    );
    if (liberarError) console.error("Erro ao liberar trava WhatsApp:", liberarError);
    if (erroCiclo) console.error("Ciclo da fila terminou com erro:", erroCiclo);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json(
      { success: false, error: "Método não permitido" },
      { status: 405, headers: corsHeaders }
    );
  }

  let notificacaoId: string | null = null;

  try {
    const secret = req.headers.get("x-juninho-internal-secret");

    if (!INTERNAL_SECRET || secret !== INTERNAL_SECRET) {
      return Response.json(
        { success: false, error: "Não autorizado" },
        { status: 401, headers: corsHeaders }
      );
    }

    const body = await req.json();

    // Ação do Cron: processa a fila e avaliações vencidas sob trava global.
    if (body.acao === "processar_fila") {
      const resultado = await processarFilaComTrava();
      return Response.json(
        { success: true, acao: "processar_fila", ...resultado },
        { headers: corsHeaders }
      );
    }

    // Mantida para compatibilidade com chamadas antigas.
    if (body.acao === "processar_avaliacoes_expiradas") {
      const resultado = await processarAvaliacoesExpiradas();

      return Response.json(
        {
          success: true,
          acao: "processar_avaliacoes_expiradas",
          ...resultado,
        },
        { headers: corsHeaders }
      );
    }

    notificacaoId = body.notificacao_id;

    if (!notificacaoId) {
      return Response.json(
        { success: false, error: "notificacao_id obrigatório" },
        { status: 400, headers: corsHeaders }
      );
    }

    const { data: registro, error: registroError } = await supabase
      .from("notificacoes_pedidos_whatsapp")
      .select("*")
      .eq("id", notificacaoId)
      .maybeSingle();

    if (registroError) throw registroError;

    if (!registro) {
      return Response.json(
        { success: false, error: "Notificação não encontrada." },
        { status: 404, headers: corsHeaders }
      );
    }

    const agora = new Date().toISOString();

    const { data: notificacao, error: lockError } = await supabase
      .from("notificacoes_pedidos_whatsapp")
      .update({
        status: "processando",
        tentativas: (registro.tentativas || 0) + 1,
        ultima_tentativa_em: agora,
        erro: null,
        updated_at: agora,
      })
      .eq("id", notificacaoId)
      .eq("status", "pendente")
      .lte("proxima_tentativa", agora)
      .select("*")
      .maybeSingle();

    if (lockError) throw lockError;

    if (!notificacao) {
      return Response.json(
        {
          success: true,
          message: "Evento já processado, em processamento ou ainda não chegou o horário da tentativa.",
        },
        { headers: corsHeaders }
      );
    }

    try {
      const { data: pedido, error: pedidoError } = await supabase
        .from("pedidos")
        .select("*")
        .eq("id", notificacao.pedido_id)
        .single();

      if (pedidoError || !pedido) {
        throw new Error("Pedido não encontrado.");
      }

      if (
        pedido.status === "cancelado" &&
        notificacao.tipo_notificacao !== "PEDIDO_CANCELADO"
      ) {
        await atualizarNotificacao(notificacao.id, {
          status: "cancelado",
          erro: "Pedido cancelado antes do envio.",
          proxima_tentativa: null,
          concluida_em: new Date().toISOString(),
        });

        return Response.json(
          { success: true, message: "Notificação cancelada." },
          { headers: corsHeaders }
        );
      }

      const { data: restaurante, error: restauranteError } = await supabase
        .from("restaurantes")
        .select("id, nome, avaliacoes_permitir_clientes, tempo_estimado_min, tempo_estimado_max, endereco, numero, bairro, cidade, cep")
        .eq("id", notificacao.restaurante_id)
        .single();

      if (restauranteError || !restaurante) {
        throw new Error("Restaurante não encontrado.");
      }

      const { data: config, error: configError } = await supabase
        .from("config_notificacoes_pedidos")
        .select("*")
        .eq("restaurante_id", notificacao.restaurante_id)
        .eq("tipo_notificacao", notificacao.tipo_notificacao)
        .maybeSingle();

      if (configError) throw configError;

      if (config && !config.ativo) {
        await atualizarNotificacao(notificacao.id, {
          status: "cancelado",
          erro: "Notificação desativada pelo restaurante.",
          proxima_tentativa: null,
          concluida_em: new Date().toISOString(),
        });

        return Response.json(
          { success: true, message: "Notificação desativada." },
          { headers: corsHeaders }
        );
      }

      if (
        notificacao.tipo_notificacao === "PEDIDO_SAIU_ENTREGA" &&
        pedido.tipo_entrega !== "delivery"
      ) {
        await atualizarNotificacao(notificacao.id, {
          status: "cancelado",
          erro: "Notificação exclusiva para delivery.",
          proxima_tentativa: null,
          concluida_em: new Date().toISOString(),
        });

        return Response.json(
          { success: true, message: "Não se aplica à retirada." },
          { headers: corsHeaders }
        );
      }

      const itensPedido = await montarItensPedido(pedido.id);

      const campoMensagem =
        pedido.tipo_entrega === "delivery"
          ? config?.mensagem_delivery
          : config?.mensagem_retirada;

      const modelo =
        campoMensagem?.trim() ||
        mensagemPadrao(
          notificacao.tipo_notificacao,
          pedido,
          restaurante
        );

      const numeroPedido =
        pedido.numero_pedido ??
        pedido.codigo_pedido ??
        pedido.id.slice(0, 8);

      const variaveis: Record<string, string> = {
  nome: pedido.cliente_nome || "Cliente",
  nome_cliente: pedido.cliente_nome || "Cliente",

  codigo_pedido: String(numeroPedido),
  numero_pedido: String(numeroPedido),

  total_pedido: moeda(pedido.valor_total),
  valor_total: moeda(pedido.valor_total),
  taxa_entrega: moeda(pedido.taxa_entrega || 0),

  itens_pedido: itensPedido,
  endereco_entrega: formatarEndereco(pedido.endereco_entrega),
  link_rastreamento: pedido.link_rastreamento || "",
  forma_pagamento: pedido.forma_pagamento || "",
  observacoes: pedido.observacao || "",
  motivo_cancelamento: pedido.motivo_cancelamento || "",
  nome_restaurante: restaurante.nome || "",
  restaurante: restaurante.nome || "",
  endereco: [
  restaurante.endereco,
  restaurante.numero,
  restaurante.bairro,
  restaurante.cidade,
  restaurante.cep
].filter(Boolean).join(", "),

  tempo_estimado:
  pedido.tempo_estimado_min != null && pedido.tempo_estimado_max != null
    ? `${pedido.tempo_estimado_min} a ${pedido.tempo_estimado_max} minutos`
    : restaurante.tempo_estimado_min != null && restaurante.tempo_estimado_max != null
      ? `${restaurante.tempo_estimado_min} a ${restaurante.tempo_estimado_max} minutos`
      : "Prazo não informado",
};

      let mensagem = substituirVariaveis(modelo, variaveis);

      const { data: conversas, error: conversaError } = await supabase
        .from("conversas_whatsapp")
        .select("id, telefone_cliente")
        .eq("restaurante_id", notificacao.restaurante_id);

      if (conversaError) throw conversaError;

      const telefonePedido = normalizarTelefone(pedido.cliente_telefone);

      const conversa = conversas?.find(
        (item) =>
          normalizarTelefone(item.telefone_cliente) === telefonePedido
      );

      if (!conversa) {
        throw new Error("Conversa WhatsApp do cliente não encontrada.");
      }

      let criarControleAvaliacao = false;

      if (
        notificacao.tipo_notificacao === "PEDIDO_CONCLUIDO" &&
        restaurante.avaliacoes_permitir_clientes === true
      ) {
        const { data: controleExistente, error: controleError } =
          await supabase
            .from("avaliacoes_whatsapp_controle")
            .select("id")
            .eq("pedido_id", pedido.id)
            .maybeSingle();

        if (controleError) throw controleError;

        if (!controleExistente) {
          const modeloAvaliacao =
            config?.mensagem_avaliacao?.trim() ||
            mensagemPadraoAvaliacao();

          const mensagemAvaliacao = substituirVariaveis(
            modeloAvaliacao,
            variaveis
          );

          mensagem += "\n\n" + mensagemAvaliacao;
          criarControleAvaliacao = true;
        }
      }

      await enviarMensagem(conversa.id, mensagem);

      // A notificação principal é encerrada antes de registrar a avaliação.
      // Falha no controle da avaliação não provoca reenvio da mensagem.
      await atualizarNotificacao(notificacao.id, {
        status: "enviado",
        mensagem_enviada: mensagem,
        enviado_em: new Date().toISOString(),
        proxima_tentativa: null,
        concluida_em: new Date().toISOString(),
        erro: null,
      });

      if (criarControleAvaliacao) {
        try {
          await registrarControleAvaliacao({
            pedido,
            restauranteId: notificacao.restaurante_id,
            conversaId: conversa.id,
          });
        } catch (error) {
          console.error(
            "Mensagem enviada, mas não foi possível registrar o controle da avaliação:",
            error
          );
        }
      }

      return Response.json(
        {
          success: true,
          notificacao_id: notificacao.id,
          tentativa: notificacao.tentativas,
          avaliacao_solicitada: criarControleAvaliacao,
          message: "Mensagem aceita para envio.",
        },
        { headers: corsHeaders }
      );

    } catch (error) {
      const mensagemErro =
        error instanceof Error ? error.message : "Erro desconhecido";

      console.error(
        `Falha na notificação ${notificacao.id}:`,
        mensagemErro
      );

      await registrarFalha(notificacao, mensagemErro);

      return Response.json(
        {
          success: false,
          notificacao_id: notificacao.id,
          tentativa: notificacao.tentativas,
          error: mensagemErro,
        },
        { status: 500, headers: corsHeaders }
      );
    }

  } catch (error) {
    console.error("DAPI-ORDER-NOTIFICATIONS:", error);

    return Response.json(
      {
        success: false,
        notificacao_id: notificacaoId,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500, headers: corsHeaders }
    );
  }
});