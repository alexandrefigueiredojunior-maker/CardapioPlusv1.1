import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.3";

const APP_ORIGIN = "https://menujunior.com";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ALLOWED_ORIGINS = [
  "https://menujunior.com",
  "https://www.menujunior.com",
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
  if (error || typeof data !== "string" || !data) {
    throw new Error("MERCADOPAGO_ENCRYPTION_KEY_UNAVAILABLE");
  }
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_INVALID");
  return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptSecret(plainText: string): Promise<string> {
  const key = await getEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plainText),
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

async function decryptSecret(value: string): Promise<string> {
  const [version, ivPart, encryptedPart] = value.split(".");
  if (version !== "v1" || !ivPart || !encryptedPart) {
    throw new Error("INVALID_ENCRYPTED_MERCADOPAGO_SECRET");
  }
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
  if (!integration || integration.status !== "connected") {
    throw new Error("MERCADOPAGO_ACCOUNT_NOT_CONNECTED");
  }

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
      await supabaseAdmin
        .from("integracoes_mercado_pago")
        .update({ status: "reauthorization_required", updated_at: new Date().toISOString() })
        .eq("restaurante_id", restauranteId);
      throw new Error("MERCADOPAGO_REAUTHORIZATION_REQUIRED");
    }

    accessToken = String(refreshed.access_token);
    const expiresIn = Number(refreshed.expires_in || 180 * 24 * 60 * 60);
    const [accessTokenEncrypted, refreshTokenEncrypted] = await Promise.all([
      encryptSecret(accessToken),
      encryptSecret(String(refreshed.refresh_token)),
    ]);

    const { error: saveError } = await supabaseAdmin
      .from("integracoes_mercado_pago")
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

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validWebhookSignature(req: Request, dataId: string): Promise<boolean> {
  const secret = Deno.env.get("MERCADOPAGO_WEBHOOK_SECRET")?.trim();
  if (!secret) {
    // Payment authenticity is still checked by querying the seller's authenticated Payments API.
    console.warn("MERCADOPAGO_WEBHOOK_SECRET is not set; verifying the payment directly with Mercado Pago API.");
    return true;
  }

  const signature = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  const parts = Object.fromEntries(signature.split(",").map((part) => {
    const [key, ...value] = part.trim().split("=");
    return [key, value.join("=")];
  }));
  const ts = parts.ts || "";
  const v1 = parts.v1 || "";
  if (!ts || !v1 || !requestId || !dataId) return false;

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const expected = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(expected.toLowerCase(), v1.toLowerCase());
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200 });
  if (req.method !== "POST" && req.method !== "GET") return new Response("Method not allowed", { status: 405 });

  try {
    const url = new URL(req.url);
    let body: any = {};
    if (req.method === "POST") {
      body = await req.json().catch(() => ({}));
    }

    const dataId = String(
      url.searchParams.get("data.id") ||
      url.searchParams.get("id") ||
      body?.data?.id ||
      body?.id ||
      "",
    ).trim();
    const restauranteId = String(url.searchParams.get("restaurante_id") || "").trim();

    if (!dataId || !restauranteId) {
      return new Response(JSON.stringify({ received: true, ignored: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!await validWebhookSignature(req, dataId)) {
      console.warn("Mercado Pago webhook rejected: invalid signature");
      return new Response("Invalid signature", { status: 401 });
    }

    let seller = await getSellerAccess(restauranteId);
    const paymentUrl = `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`;
    let paymentResponse = await fetch(paymentUrl, {
      headers: {
        "Authorization": `Bearer ${seller.accessToken}`,
        "Accept": "application/json",
      },
    });

    if (paymentResponse.status === 401) {
      await supabaseAdmin
        .from("integracoes_mercado_pago")
        .update({ token_expires_at: new Date(0).toISOString(), updated_at: new Date().toISOString() })
        .eq("restaurante_id", restauranteId);
      seller = await getSellerAccess(restauranteId);
      paymentResponse = await fetch(paymentUrl, {
        headers: {
          "Authorization": `Bearer ${seller.accessToken}`,
          "Accept": "application/json",
        },
      });
    }

    const payment = await paymentResponse.json().catch(() => ({}));
    if (!paymentResponse.ok || !payment?.id) {
      console.error("Mercado Pago payment lookup failed:", {
        status: paymentResponse.status,
        error: payment?.error || null,
      });
      return new Response("Payment lookup failed", { status: 502 });
    }

    const sessionId = String(payment.external_reference || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) {
      return new Response("Invalid external reference", { status: 200 });
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("mercadopago_checkout_sessions")
      .select("id, restaurante_id, empresa_id, valor_total, currency_id, payment_status, pedido_id, expires_at")
      .eq("id", sessionId)
      .eq("restaurante_id", restauranteId)
      .maybeSingle();

    if (sessionError || !session) {
      console.warn("Mercado Pago webhook references an unknown checkout session.");
      return new Response("Unknown checkout session", { status: 200 });
    }

    if (String(payment.collector_id) !== seller.mpUserId) {
      console.error("Mercado Pago webhook collector mismatch for checkout session:", sessionId);
      return new Response("Collector mismatch", { status: 200 });
    }

    const paymentAmountCents = Math.round(Number(payment.transaction_amount || 0) * 100);
    const sessionAmountCents = Math.round(Number(session.valor_total || 0) * 100);
    if (
      paymentAmountCents !== sessionAmountCents ||
      String(payment.currency_id || "") !== "BRL" ||
      (payment.live_mode !== undefined && Boolean(payment.live_mode) !== seller.liveMode)
    ) {
      console.error("Mercado Pago webhook amount/currency/mode mismatch:", sessionId);
      return new Response("Payment data mismatch", { status: 200 });
    }

    if (String(payment.status || "").toLowerCase() !== "approved") {
      // Other payment attempts can still be made from the same preference.
      return new Response(JSON.stringify({
        received: true,
        status: String(payment.status || "unknown"),
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (session.pedido_id) {
      return new Response(JSON.stringify({
        received: true,
        already_processed: true,
        pedido_id: session.pedido_id,
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: finalized, error: finalizeError } = await supabaseAdmin.rpc(
      "mercadopago_finalizar_checkout",
      {
        p_session_id: sessionId,
        p_payment_id: String(payment.id),
        p_payment_type: String(payment.payment_type_id || ""),
      },
    );

    if (finalizeError || !finalized?.success) {
      console.error("Mercado Pago payment finalization failed:", finalizeError?.code || finalizeError?.message || "DB_ERROR");
      return new Response("Could not finalize paid order", { status: 500 });
    }

    console.log("Mercado Pago paid order finalized:", {
      session_id: sessionId,
      pedido_id: finalized.pedido_id,
    });

    return new Response(JSON.stringify({
      received: true,
      success: true,
      pedido_id: finalized.pedido_id,
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INTERNAL_ERROR";
    console.error("Mercado Pago webhook failed:", code);
    return new Response("Webhook processing failed", { status: 500 });
  }
});
