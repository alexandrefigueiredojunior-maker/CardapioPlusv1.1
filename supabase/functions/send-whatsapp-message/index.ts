// Supabase Edge Function: send-whatsapp-message
// Permite o envio seguro de mensagens via D-API sem expor credenciais no cliente
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { conversa_id, restaurante_id, telefone, texto } = await req.json();

    if (!conversa_id || !texto?.trim()) {
      return new Response(
        JSON.stringify({ error: "conversa_id e texto são obrigatórios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Grava a mensagem na tabela mensagens_whatsapp
    const { data: insertedMsg, error: insertError } = await supabase
      .from("mensagens_whatsapp")
      .insert({
        conversa_id,
        remetente: "atendente",
        conteudo: texto.trim(),
        tipo: "texto",
        created_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (insertError) {
      throw insertError;
    }

    // 2. Atualiza a conversa
    await supabase
      .from("conversas_whatsapp")
      .update({
        ultima_mensagem: texto.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversa_id);

    // 3. Envia para D-API se chave configurada
    const dapiApiKey = Deno.env.get("DAPI_API_KEY");
    let dapiMessageId = null;

    if (dapiApiKey && telefone) {
      let cleanPhone = String(telefone).replace(/\D/g, "");
      if (cleanPhone.length >= 10 && !cleanPhone.startsWith("55")) {
        cleanPhone = `55${cleanPhone}`;
      }

      let sessionId = restaurante_id;
      if (restaurante_id) {
        const { data: rest } = await supabase
          .from("restaurantes")
          .select("dapi_session_id")
          .eq("id", restaurante_id)
          .maybeSingle();
        if (rest?.dapi_session_id) {
          sessionId = rest.dapi_session_id;
        }
      }

      if (sessionId) {
        const auth = dapiApiKey.startsWith("Bearer ") ? dapiApiKey : `Bearer ${dapiApiKey}`;
        const dapiResp = await fetch(
          `https://api.d-api.cloud/api/v1/sessions/${encodeURIComponent(sessionId)}/send-message`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: auth,
            },
            body: JSON.stringify({ phone: cleanPhone, message: texto.trim() }),
          }
        );

        if (dapiResp.ok) {
          const resJson = await dapiResp.json().catch(() => null);
          dapiMessageId = resJson?.messageId || resJson?.id || null;
          if (dapiMessageId && insertedMsg?.id) {
            await supabase
              .from("mensagens_whatsapp")
              .update({ dapi_message_id: dapiMessageId })
              .eq("id", insertedMsg.id);
          }
        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, message: insertedMsg, dapiMessageId }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
