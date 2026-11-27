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

  if (expiresAt > 0 && expiresAt <= Date.now() + 10 * 60 * 1000) {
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

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") return jsonResponse(origin, { error: "METHOD_NOT_ALLOWED" }, 405);
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return jsonResponse(origin, { error: "ORIGIN_NOT_ALLOWED" }, 403);

  try {
    const body = await req.json().catch(() => ({}));
    const restauranteId = String(body?.restaurante_id || "").trim();
    const sessionId = String(body?.session_id || "").trim();
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restauranteId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    ) {
      return jsonResponse(origin, { error: "INVALID_CHECKOUT_REFERENCE" }, 400);
    }

    const { data: session, error } = await supabaseAdmin
      .from("mercadopago_checkout_sessions")
      .select("id, restaurante_id, payment_status, pedido_id, valor_total, expires_at, order_data")
      .eq("id", sessionId)
      .eq("restaurante_id", restauranteId)
      .maybeSingle();

    if (error || !session) return jsonResponse(origin, { error: "CHECKOUT_NOT_FOUND" }, 404);

    let status = session.payment_status;
    if (status === "pending" && new Date(session.expires_at).getTime() < Date.now()) {
      status = "expired";
    }

    let orderCode: string | null = null;
    if (session.pedido_id) {
      const { data: order } = await supabaseAdmin
        .from("pedidos")
        .select("codigo_pedido, numero_pedido")
        .eq("id", session.pedido_id)
        .maybeSingle();
      orderCode = order?.codigo_pedido || (order?.numero_pedido ? String(order.numero_pedido) : null);
    }

    const pixData = session.order_data?.mp_pix || {};

    return jsonResponse(origin, {
      status,
      order_id: session.pedido_id || null,
      order_code: orderCode,
      amount: Number(session.valor_total || 0),
      expires_at: session.expires_at,
      qr_code: status === "pending" ? String(pixData.qr_code || "") : null,
      qr_code_base64: status === "pending" ? String(pixData.qr_code_base64 || "") : null,
    });
  } catch {
    return jsonResponse(origin, { error: "INTERNAL_ERROR" }, 500);
  }
});
