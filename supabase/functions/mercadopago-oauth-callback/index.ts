import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.3";

const APP_ORIGIN = "https://menujunior.com";
const MP_REDIRECT_URI = "https://xyeiqaeqzktqdgwyqdxr.supabase.co/functions/v1/mercadopago-oauth-callback";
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
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : APP_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed,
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

async function authenticateUser(req: Request) {
  const authorization = req.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(match[1]);
  if (error || !data.user) return null;
  return data.user;
}

async function getAuthorizedRestaurant(userId: string, restauranteId: string) {
  const { data: restaurante, error: restauranteError } = await supabaseAdmin
    .from("restaurantes")
    .select("id, empresa_id, nome")
    .eq("id", restauranteId)
    .maybeSingle();

  if (restauranteError) throw new Error("RESTAURANT_LOOKUP_FAILED");
  if (!restaurante) throw new Error("RESTAURANT_NOT_FOUND");

  const { data: memberships, error: membershipError } = await supabaseAdmin
    .from("usuarios_empresas")
    .select("perfil, empresa_id, restaurante_id, status")
    .eq("user_id", userId)
    .eq("status", "ativo");

  if (membershipError) throw new Error("RESTAURANT_MEMBERSHIP_LOOKUP_FAILED");

  const canAccess = (memberships || []).some((membership: any) =>
    membership.perfil === "super_admin" ||
    membership.restaurante_id === restaurante.id ||
    (membership.perfil === "empresa_admin" && membership.empresa_id === restaurante.empresa_id)
  );
  if (!canAccess) throw new Error("RESTAURANT_ACCESS_DENIED");
  return restaurante;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomBase64Url(byteLength = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toBase64Url(new Uint8Array(digest));
}

async function getEncryptionKey(): Promise<CryptoKey> {
  const { data, error } = await supabaseAdmin.rpc("mercadopago_get_encryption_key");
  if (error || typeof data !== "string" || !data) throw new Error("MERCADOPAGO_ENCRYPTION_KEY_UNAVAILABLE");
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
  if (version !== "v1" || !ivPart || !encryptedPart) throw new Error("INVALID_ENCRYPTED_MERCADOPAGO_SECRET");
  const fromBase64Url = (encoded: string) => {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - encoded.length % 4) % 4);
    return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  };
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

function redirectToApp(status: "connected" | "error" | "cancelled"): Response {
  const target = new URL(APP_ORIGIN);
  target.searchParams.set("mp_status", status);
  return Response.redirect(target.toString(), 303);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  if (!state) return redirectToApp("error");

  const stateHash = await sha256Base64Url(state);
  const now = new Date().toISOString();
  const { data: claimedState, error: claimError } = await supabaseAdmin
    .from("mercadopago_oauth_states")
    .update({ consumed_at: now })
    .eq("state_hash", stateHash)
    .is("consumed_at", null)
    .gt("expires_at", now)
    .select("state_hash, restaurante_id, empresa_id, code_verifier_encrypted")
    .maybeSingle();

  if (claimError || !claimedState) {
    console.warn("Mercado Pago callback rejected: invalid, expired or consumed state");
    return redirectToApp("error");
  }

  try {
    if (oauthError || !code) return redirectToApp("cancelled");
    const { clientId, clientSecret } = getMercadoPagoCredentials();
    const codeVerifier = await decryptSecret(claimedState.code_verifier_encrypted);

    const tokenResponse = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: MP_REDIRECT_URI,
        code_verifier: codeVerifier,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData?.access_token || !tokenData?.refresh_token || !tokenData?.user_id) {
      console.error("Mercado Pago token exchange failed:", {
        http_status: tokenResponse.status,
        error: tokenData?.error || "TOKEN_EXCHANGE_FAILED",
        cause: tokenData?.message || null,
      });
      return redirectToApp("error");
    }

    const [accessTokenEncrypted, refreshTokenEncrypted] = await Promise.all([
      encryptSecret(String(tokenData.access_token)),
      encryptSecret(String(tokenData.refresh_token)),
    ]);
    const expiresIn = Number(tokenData.expires_in);
    const tokenExpiresAt = new Date(
      Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 180 * 24 * 60 * 60) * 1000,
    ).toISOString();

    const { error: saveError } = await supabaseAdmin.from("integracoes_mercado_pago").upsert({
      restaurante_id: claimedState.restaurante_id,
      empresa_id: claimedState.empresa_id,
      mp_user_id: String(tokenData.user_id),
      mp_public_key: tokenData.public_key ? String(tokenData.public_key) : null,
      access_token_encrypted: accessTokenEncrypted,
      refresh_token_encrypted: refreshTokenEncrypted,
      token_expires_at: tokenExpiresAt,
      live_mode: tokenData.live_mode !== false,
      status: "connected",
      conectado_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "restaurante_id" });

    if (saveError) {
      console.error("Mercado Pago token persistence failed:", saveError.code || "DB_ERROR");
      return redirectToApp("error");
    }

    console.log("Mercado Pago account connected for restaurant:", claimedState.restaurante_id);
    return redirectToApp("connected");
  } catch (error) {
    const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
    console.error("Mercado Pago callback failed:", message);
    return redirectToApp("error");
  } finally {
    await supabaseAdmin.from("mercadopago_oauth_states").delete().eq("state_hash", stateHash);
  }
});
