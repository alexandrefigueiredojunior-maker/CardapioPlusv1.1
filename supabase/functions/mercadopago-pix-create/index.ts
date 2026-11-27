import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.3";

const APP_ORIGIN = "https://menujunior.com";
const PAYER_EMAIL = "menujuniorpagamentos@gmail.com";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ALLOWED_ORIGINS = [
  "https://menujunior.com",
  "https://www.menujunior.com",
  "https://cardapio-plus-git-feature-p-bd4222-alexandres-projects-e9a29cc1.vercel.app",
  "capacitor://localhost",
  "http://localhost:5173",
  "http://localhost:3000",
];

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(origin: string | null, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(encoded: string): Uint8Array {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - encoded.length % 4) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function getEncryptionKey(): Promise<CryptoKey> {
  const { data, error } = await supabaseAdmin.rpc("mercadopago_get_encryption_key");
  if (error || typeof data !== "string" || !data) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_UNAVAILABLE");
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_INVALID");
  return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
}

async function decryptSecret(value: string): Promise<string> {
  const [version, ivPart, encryptedPart] = value.split(".");
  if (version !== "v1" || !ivPart || !encryptedPart) throw new Error("INVALID_ENCRYPTED_MERCADOPAGO_SECRET");
  const key = await getEncryptionKey();
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(ivPart) },
    key,
    fromBase64Url(encryptedPart),
  );
  return new TextDecoder().decode(decrypted);
}

function getMercadoPagoCredentials() {
  const clientId = Deno.env.get("MERCADOPAGO_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("MERCADOPAGO_CLIENT_SECRET")?.trim();
  if (!clientId || !clientSecret) throw new Error("MERCADOPAGO_CREDENTIALS_MISSING");
  return { clientId, clientSecret };
}

async function getSellerAccess(restauranteId: string) {
  const { data: integration, error } = await supabaseAdmin
    .from("integracoes_mercado_pago")
    .select("restaurante_id, mp_user_id, access_token_encrypted, refresh_token_encrypted, token_expires_at, live_mode, status")
    .eq("restaurante_id", restauranteId)
    .maybeSingle();

  if (error) throw new Error("MERCADOPAGO_INTEGRATION_LOOKUP_FAILED");
  if (!integration || integration.status !== "connected") throw new Error("MERCADOPAGO_ACCOUNT_NOT_CONNECTED");

  let accessToken = await decryptSecret(integration.access_token_encrypted);
  const refreshToken = await decryptSecret(integration.refresh_token_encrypted);
  const expiresAt = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;

  if (expiresAt <= Date.now() + 10 * 60 * 1000) {
    const { clientId, clientSecret } = getMercadoPagoCredentials();
    const refreshResponse = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
    const refreshed = await refreshResponse.json().catch(() => ({}));
    if (!refreshResponse.ok || !refreshed?.access_token || !refreshed?.refresh_token) {
      await supabaseAdmin.from("integracoes_mercado_pago")
        .update({ status: "reauthorization_required", updated_at: new Date().toISOString() })
        .eq("restaurante_id", restauranteId);
      throw new Error("MERCADOPAGO_REAUTHORIZATION_REQUIRED");
    }

    accessToken = String(refreshed.access_token);
    const expiresIn = Number(refreshed.expires_in || 180 * 24 * 60 * 60);
    const [accessTokenEncrypted, refreshTokenEncrypted] = await Promise.all([
      (async () => {
        const key = await getEncryptionKeyForWrite();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          key,
          new TextEncoder().encode(accessToken),
        );
        return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
      })(),
      (async () => {
        const key = await getEncryptionKeyForWrite();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          key,
          new TextEncoder().encode(String(refreshed.refresh_token)),
        );
        return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
      })(),
    ]);

    const { error: saveError } = await supabaseAdmin.from("integracoes_mercado_pago")
      .update({
        access_token_encrypted: accessTokenEncrypted,
        refresh_token_encrypted: refreshTokenEncrypted,
        token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
        mp_public_key: refreshed.public_key ? String(refreshed.public_key) : null,
        status: "connected",
        updated_at: new Date().toISOString(),
      })
      .eq("restaurante_id", restauranteId);
    if (saveError) throw new Error("MERCADOPAGO_TOKEN_REFRESH_SAVE_FAILED");
  }

  return {
    accessToken,
    mpUserId: String(integration.mp_user_id),
    liveMode: Boolean(integration.live_mode),
  };
}

async function getEncryptionKeyForWrite(): Promise<CryptoKey> {
  const { data, error } = await supabaseAdmin.rpc("mercadopago_get_encryption_key");
  if (error || typeof data !== "string" || !data) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_UNAVAILABLE");
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_INVALID");
  return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
}

async function createPayment(accessToken: string, sessionId: string, paymentPayload: Record<string, unknown>) {
  return await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
      "X-Idempotency-Key": sessionId,
    },
    body: JSON.stringify(paymentPayload),
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") return jsonResponse(origin, { error: "METHOD_NOT_ALLOWED" }, 405);
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return jsonResponse(origin, { error: "ORIGIN_NOT_ALLOWED" }, 403);

  try {
    const body = await req.json().catch(() => null);
    const restauranteId = String(body?.restaurante_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restauranteId)) {
      return jsonResponse(origin, { error: "INVALID_RESTAURANT_ID" }, 400);
    }

    const { data: restaurante, error: restauranteError } = await supabaseAdmin
      .from("restaurantes")
      .select("id, nome, status, aceita_pedidos")
      .eq("id", restauranteId)
      .maybeSingle();

    if (restauranteError || !restaurante || restaurante.status !== "ativo" || restaurante.aceita_pedidos === false) {
      return jsonResponse(origin, { error: "RESTAURANT_UNAVAILABLE" }, 400);
    }

    let seller = await getSellerAccess(restauranteId);

    // A RPC valida produtos/adicionais e recalcula todos os valores no banco.
    // Não recebe nem exige e-mail do cliente.
    const { data: session, error: sessionError } = await supabaseAdmin.rpc("mercadopago_criar_sessao_checkout", {
      p_dados: body,
    });
    if (sessionError || !session?.session_id || !Number.isFinite(Number(session.valor_total))) {
      console.error("Mercado Pago Pix session creation failed:", sessionError?.code || sessionError?.message || "INVALID_SESSION");
      return jsonResponse(origin, {
        error: "CHECKOUT_SESSION_CREATE_FAILED",
        message: sessionError?.message || "Não foi possível calcular o pedido.",
      }, 400);
    }

    const sessionId = String(session.session_id);
    const { data: checkoutSession, error: checkoutSessionError } = await supabaseAdmin
      .from("mercadopago_checkout_sessions")
      .select("order_data, cliente_id")
      .eq("id", sessionId)
      .eq("restaurante_id", restauranteId)
      .single();

    if (checkoutSessionError || !checkoutSession) {
      console.error("Mercado Pago Pix session lookup failed:", checkoutSessionError?.code || "SESSION_NOT_FOUND");
      return jsonResponse(origin, { error: "CHECKOUT_SESSION_LOOKUP_FAILED" }, 500);
    }

    const amount = Math.round(Number(session.valor_total) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      await supabaseAdmin.from("mercadopago_checkout_sessions")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
      return jsonResponse(origin, { error: "INVALID_PAYMENT_AMOUNT" }, 400);
    }

    const checkoutSessionUrl = new URL(`${SUPABASE_URL}/functions/v1/mercadopago-webhook`);
    checkoutSessionUrl.searchParams.set("restaurante_id", restauranteId);

    const { data: customerData } = await supabaseAdmin
      .from("clientes")
      .select("documento")
      .eq("id", checkoutSession.cliente_id)
      .eq("restaurante_id", restauranteId)
      .maybeSingle();
    const nameParts = String(body?.cliente_nome || "Cliente").trim().split(/\s+/).filter(Boolean);
    const phoneDigits = String(body?.cliente_telefone || "").replace(/\D/g, "");
    const payer: Record<string, unknown> = {
      email: PAYER_EMAIL,
      first_name: (nameParts[0] || "Cliente").slice(0, 100),
    };
    const documentDigits = String(customerData?.documento || "").replace(/\D/g, "");
    if (documentDigits.length === 11) {
      payer.identification = { type: "CPF", number: documentDigits };
    } else if (documentDigits.length === 14) {
      payer.identification = { type: "CNPJ", number: documentDigits };
    }
    if (nameParts.length > 1) payer.last_name = nameParts.slice(1).join(" ").slice(0, 100);
    if (phoneDigits.length >= 10) {
      const localPhone = phoneDigits.startsWith("55") && phoneDigits.length > 11 ? phoneDigits.slice(2) : phoneDigits;
      payer.phone = { area_code: localPhone.slice(0, 2), number: localPhone.slice(2) };
    }

    const paymentPayload: Record<string, unknown> = {
      transaction_amount: amount,
      description: `Pedido no restaurante ${String(restaurante.nome || "MenuJunior").slice(0, 120)}`,
      payment_method_id: "pix",
      payer,
      external_reference: sessionId,
      notification_url: checkoutSessionUrl.toString(),
      date_of_expiration: new Date(session.expires_at || Date.now() + 60 * 60 * 1000).toISOString(),
      metadata: {
        menujunior_session_id: sessionId,
        restaurante_id: restauranteId,
      },
    };

    let paymentResponse = await createPayment(seller.accessToken, sessionId, paymentPayload);
    let payment = await paymentResponse.json().catch(() => ({}));
    if (paymentResponse.status === 401) {
      await supabaseAdmin.from("integracoes_mercado_pago")
        .update({ token_expires_at: new Date(0).toISOString(), updated_at: new Date().toISOString() })
        .eq("restaurante_id", restauranteId);
      seller = await getSellerAccess(restauranteId);
      paymentResponse = await createPayment(seller.accessToken, sessionId, paymentPayload);
      payment = await paymentResponse.json().catch(() => ({}));
    }

    const transactionData = payment?.point_of_interaction?.transaction_data || {};
    const qrCode = String(transactionData.qr_code || "");
    const qrCodeBase64 = String(transactionData.qr_code_base64 || "");
    const paymentId = payment?.id ? String(payment.id) : "";
    const paymentStatus = String(payment?.status || "").toLowerCase();

    if (
      !paymentResponse.ok ||
      !paymentId ||
      String(payment.collector_id || "") !== seller.mpUserId ||
      Math.round(Number(payment.transaction_amount || 0) * 100) !== Math.round(amount * 100) ||
      String(payment.currency_id || "") !== "BRL" ||
      (payment.live_mode !== undefined && Boolean(payment.live_mode) !== seller.liveMode) ||
      (paymentStatus !== "approved" && (!qrCode || !qrCodeBase64))
    ) {
      await supabaseAdmin.from("mercadopago_checkout_sessions")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", sessionId);

      console.error("Mercado Pago Pix creation failed:", {
        status: paymentResponse.status,
        error: payment?.error || null,
        cause: payment?.message || null,
      });
      return jsonResponse(origin, {
        error: "MERCADOPAGO_PIX_CREATE_FAILED",
        message: "Não foi possível gerar o Pix. Confira a conexão do Mercado Pago do restaurante e tente novamente.",
      }, 502);
    }

    const ticketUrl = typeof transactionData.ticket_url === "string" ? transactionData.ticket_url : null;
    const savedOrderData = {
      ...(checkoutSession.order_data || {}),
      mp_pix: {
        qr_code: qrCode,
        qr_code_base64: qrCodeBase64,
        ticket_url: ticketUrl,
      },
    };

    const { error: savePaymentError } = await supabaseAdmin.from("mercadopago_checkout_sessions")
      .update({
        payment_id: paymentId,
        payment_type: String(payment.payment_type_id || "bank_transfer"),
        init_point: ticketUrl,
        order_data: savedOrderData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId)
      .eq("restaurante_id", restauranteId);

    if (savePaymentError) {
      console.error("Mercado Pago Pix save failed:", savePaymentError.code || "DB_ERROR");
      return jsonResponse(origin, { error: "MERCADOPAGO_PIX_SAVE_FAILED" }, 500);
    }

    if (paymentStatus === "approved") {
      const { error: finalizeError } = await supabaseAdmin.rpc("mercadopago_finalizar_checkout", {
        p_session_id: sessionId,
        p_payment_id: paymentId,
        p_payment_type: String(payment.payment_type_id || "bank_transfer"),
      });
      if (finalizeError) {
        console.error("Mercado Pago Pix immediate finalization failed:", finalizeError.code || "DB_ERROR");
        return jsonResponse(origin, { error: "PIX_FINALIZATION_PENDING" }, 500);
      }
    }

    return jsonResponse(origin, {
      success: true,
      session_id: sessionId,
      payment_id: paymentId,
      qr_code: qrCode,
      qr_code_base64: qrCodeBase64,
      ticket_url: ticketUrl,
      amount,
      currency: "BRL",
      expires_at: session.expires_at,
      status: paymentStatus || "pending",
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INTERNAL_ERROR";
    const status = code === "MERCADOPAGO_ACCOUNT_NOT_CONNECTED" || code === "MERCADOPAGO_REAUTHORIZATION_REQUIRED" ? 409 : 500;
    console.error("Mercado Pago Pix create failed:", code);
    return jsonResponse(origin, { error: code }, status);
  }
});
