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

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
      return new Response("Origin not allowed", { status: 403 });
    }
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  if (req.method !== "POST") return jsonResponse(origin, { error: "METHOD_NOT_ALLOWED" }, 405);
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return jsonResponse(origin, { error: "ORIGIN_NOT_ALLOWED" }, 403);
  }

  try {
    const body = await req.json().catch(() => null);
    const restauranteId = String(body?.restaurante_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restauranteId)) {
      return jsonResponse(origin, { error: "INVALID_RESTAURANT_ID" }, 400);
    }

    const customerEmail = String(body?.cliente_email || "").trim().toLowerCase();
    if (
      customerEmail.length > 150 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
    ) {
      return jsonResponse(origin, {
        error: "INVALID_PAYER_EMAIL",
        message: "Informe um e-mail válido para continuar com o pagamento.",
      }, 400);
    }

    const { data: restaurante, error: restauranteError } = await supabaseAdmin
      .from("restaurantes")
      .select("id, nome, slug, status, aceita_pedidos, usar_taxa_distancia")
      .eq("id", restauranteId)
      .maybeSingle();

    if (restauranteError || !restaurante || restaurante.status !== "ativo" || restaurante.aceita_pedidos === false) {
      return jsonResponse(origin, { error: "RESTAURANT_UNAVAILABLE" }, 400);
    }

    if (String(body?.tipo_entrega || "delivery") === "delivery" && restaurante.usar_taxa_distancia === true) {
      return jsonResponse(origin, {
        error: "DISTANCE_FEE_ONLINE_CHECKOUT_NOT_SUPPORTED",
        message: "Para delivery com taxa calculada por distância, use outra forma de pagamento. O pagamento online está disponível para retirada ou consumo no local.",
      }, 409);
    }

    const seller = await getSellerAccess(restauranteId);

    // The database function validates product/add-on IDs and recalculates all prices and discounts.
    // Client-sent prices and totals are intentionally ignored.
    const { data: session, error: sessionError } = await supabaseAdmin.rpc("mercadopago_criar_sessao_checkout", {
      p_dados: body,
    });

    if (sessionError || !session?.session_id || !Number.isFinite(Number(session.valor_total))) {
      console.error("Mercado Pago checkout session creation failed:", sessionError?.code || sessionError?.message || "INVALID_SESSION");
      return jsonResponse(origin, {
        error: "CHECKOUT_SESSION_CREATE_FAILED",
        message: sessionError?.message || "Não foi possível calcular o pedido.",
      }, 400);
    }

    const sessionId = String(session.session_id);

    const { data: checkoutSession, error: checkoutSessionError } = await supabaseAdmin
      .from("mercadopago_checkout_sessions")
      .select("cliente_id")
      .eq("id", sessionId)
      .eq("restaurante_id", restauranteId)
      .single();

    if (checkoutSessionError || !checkoutSession?.cliente_id) {
      console.error("Mercado Pago checkout customer lookup failed:", checkoutSessionError?.code || "CUSTOMER_NOT_FOUND");
      await supabaseAdmin
        .from("mercadopago_checkout_sessions")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
      return jsonResponse(origin, { error: "CHECKOUT_CUSTOMER_LOOKUP_FAILED" }, 500);
    }

    const { data: savedCustomer, error: customerEmailError } = await supabaseAdmin
      .from("clientes")
      .update({ email: customerEmail, updated_at: new Date().toISOString() })
      .eq("id", checkoutSession.cliente_id)
      .eq("restaurante_id", restauranteId)
      .select("id")
      .maybeSingle();

    if (customerEmailError || !savedCustomer) {
      console.error("Mercado Pago customer email persistence failed:", customerEmailError?.code || "CUSTOMER_UPDATE_EMPTY");
      await supabaseAdmin
        .from("mercadopago_checkout_sessions")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
      return jsonResponse(origin, { error: "CUSTOMER_EMAIL_SAVE_FAILED" }, 500);
    }

    const checkoutPath = restaurante.slug
      ? `https://menujunior.com/cardapio/${encodeURIComponent(restaurante.slug)}`
      : APP_ORIGIN;

    const makeReturnUrl = (result: string) => {
      const url = new URL(checkoutPath);
      url.searchParams.set("mp_session_id", sessionId);
      url.searchParams.set("mp_result", result);
      return url.toString();
    };

    const webhookUrl = new URL(`${SUPABASE_URL}/functions/v1/mercadopago-webhook`);
    webhookUrl.searchParams.set("restaurante_id", restauranteId);

    const phone = String(body?.cliente_telefone || "").replace(/\D/g, "");
    const payer: Record<string, unknown> = {
      name: String(body?.cliente_nome || "Cliente").slice(0, 100),
      email: customerEmail,
    };
    if (phone.length >= 10) {
      payer.phone = {
        area_code: phone.slice(0, 2),
        number: phone.slice(2),
      };
    }

    const preferencePayload: Record<string, unknown> = {
      payment_methods: {
        excluded_payment_types: [{ id: "ticket" }],
      },
      items: [{
        id: sessionId,
        title: `Pedido no restaurante ${String(restaurante.nome || "MenuJunior").slice(0, 120)}`,
        description: "Pedido realizado pelo cardápio MenuJunior",
        quantity: 1,
        unit_price: Math.round(Number(session.valor_total) * 100) / 100,
        currency_id: "BRL",
      }],
      payer,
      external_reference: sessionId,
      notification_url: webhookUrl.toString(),
      back_urls: {
        success: makeReturnUrl("success"),
        pending: makeReturnUrl("pending"),
        failure: makeReturnUrl("failure"),
      },
      auto_return: "approved",
      expires: true,
      expiration_date_from: new Date().toISOString(),
      expiration_date_to: new Date(session.expires_at || Date.now() + 60 * 60 * 1000).toISOString(),
      statement_descriptor: "MENUJUNIOR",
      metadata: {
        menujunior_session_id: sessionId,
        restaurante_id: restauranteId,
      },
    };

    // Deliberately omit marketplace_fee/application_fee: MenuJunior charges 0% commission.
    let preferenceResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${seller.accessToken}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Idempotency-Key": sessionId,
      },
      body: JSON.stringify(preferencePayload),
    });

    let preference = await preferenceResponse.json().catch(() => ({}));
    if (preferenceResponse.status === 401) {
      // A token may be revoked before its stored expiry. Force one refresh and retry.
      await supabaseAdmin
        .from("integracoes_mercado_pago")
        .update({ token_expires_at: new Date(0).toISOString(), updated_at: new Date().toISOString() })
        .eq("restaurante_id", restauranteId);
      const refreshedSeller = await getSellerAccess(restauranteId);
      preferenceResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${refreshedSeller.accessToken}`,
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-Idempotency-Key": sessionId,
        },
        body: JSON.stringify(preferencePayload),
      });
      preference = await preferenceResponse.json().catch(() => ({}));
    }

    const checkoutUrl = seller.liveMode
      ? preference.init_point
      : (preference.sandbox_init_point || preference.init_point);

    if (!preferenceResponse.ok || !preference.id || typeof checkoutUrl !== "string" || !checkoutUrl.startsWith("https://")) {
      await supabaseAdmin
        .from("mercadopago_checkout_sessions")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", sessionId);

      console.error("Mercado Pago preference creation failed:", {
        status: preferenceResponse.status,
        error: preference?.error || null,
        cause: preference?.message || null,
      });
      return jsonResponse(origin, { error: "MERCADOPAGO_PREFERENCE_CREATE_FAILED" }, 502);
    }

    const { error: savePreferenceError } = await supabaseAdmin
      .from("mercadopago_checkout_sessions")
      .update({
        preference_id: String(preference.id),
        init_point: checkoutUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    if (savePreferenceError) {
      console.error("Mercado Pago preference persistence failed:", savePreferenceError.code || "DB_ERROR");
      return jsonResponse(origin, { error: "MERCADOPAGO_PREFERENCE_SAVE_FAILED" }, 500);
    }

    return jsonResponse(origin, {
      success: true,
      session_id: sessionId,
      init_point: checkoutUrl,
      amount: Number(session.valor_total),
      currency: "BRL",
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INTERNAL_ERROR";
    const status = code === "MERCADOPAGO_ACCOUNT_NOT_CONNECTED" ? 409
      : code === "MERCADOPAGO_REAUTHORIZATION_REQUIRED" ? 409
      : code === "MERCADOPAGO_CREDENTIALS_MISSING" ? 500
      : 500;
    console.error("Mercado Pago checkout create failed:", code);
    return jsonResponse(origin, { error: code }, status);
  }
});
