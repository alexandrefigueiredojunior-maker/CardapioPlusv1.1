import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

interface WebhookPayload {
  type: string
  table: string
  record: {
    id: string
    restaurante_id: string
    total: number
    cliente: string
    [key: string]: any
  }
  schema: string
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const cleanPem = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s/g, "")

  const binaryDerString = atob(cleanPem)
  const binaryDer = new Uint8Array(binaryDerString.length)
  for (let i = 0; i < binaryDerString.length; i++) {
    binaryDer[i] = binaryDerString.charCodeAt(i)
  }

  return await crypto.subtle.importKey(
    "pkcs8",
    binaryDer.buffer,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: { name: "SHA-256" },
    },
    false,
    ["sign"]
  )
}

async function getFirebaseAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const expiry = now + 3600
  const tokenUri = "https://oauth2.googleapis.com/token"

  const header = { alg: "RS256", typ: "JWT" }
  const payload = {
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: tokenUri,
    iat: now,
    exp: expiry,
  }

  const base64UrlEncode = (data: Uint8Array | string) => {
    let str = typeof data === "string" ? data : String.fromCharCode(...data)
    return btoa(str).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
  }

  const encodedHeader = base64UrlEncode(JSON.stringify(header))
  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
  const unsignedToken = `${encodedHeader}.${encodedPayload}`

  const privateKey = await importPrivateKey(privateKeyPem)
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(unsignedToken)
  )

  const encodedSignature = base64UrlEncode(new Uint8Array(signature))
  const jwt = `${unsignedToken}.${encodedSignature}`

  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  })

  const data = await response.json()
  if (!data.access_token) {
    throw new Error(`Falha ao obter access token do Firebase: ${JSON.stringify(data)}`)
  }

  return data.access_token
}

serve(async (req) => {
  try {
    console.log("--- INÍCIO DA EXECUÇÃO DA EDGE FUNCTION ---")

    if (req.method !== "POST") {
      return new Response("Método não permitido", { status: 405 })
    }

    const payload: WebhookPayload = await req.json()
    const pedido = payload.record

    if (!pedido || !pedido.restaurante_id) {
      return new Response("Dados do pedido inválidos", { status: 400 })
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Busca o token FCM do restaurante
    const { data: restaurante, error: dbError } = await supabase
      .from("restaurantes")
      .select("fcm_token")
      .eq("id", pedido.restaurante_id)
      .single()

    if (dbError || !restaurante || !restaurante.fcm_token) {
      console.error("Restaurante sem FCM Token:", dbError)
      return new Response(JSON.stringify({ error: "Restaurante sem FCM Token" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })
    }

    // Lendo os Secrets individuais
    const privateKey = Deno.env.get("FIREBASE_PRIVATE_KEY")
    const clientEmail = Deno.env.get("FIREBASE_CLIENT_EMAIL")
    const projectId = Deno.env.get("FIREBASE_PROJECT_ID")

    if (!privateKey || !clientEmail || !projectId) {
      throw new Error("As variáveis de segredo do Firebase não estão configuradas.")
    }

    const accessToken = await getFirebaseAccessToken(clientEmail, privateKey)
    console.log("Token OAuth 2.0 gerado com sucesso!")

    const valorTotal = Number(pedido.total ?? pedido.valor_total ?? 0).toFixed(2)
    const nomeCliente = String(pedido.cliente ?? pedido.cliente_nome ?? "Cliente")

    // Payload FCM HTTP v1 corrigido sem campos inválidos no objeto notification
    const fcmPayload = {
      message: {
        token: restaurante.fcm_token,
        data: {
          click_action: "FLUTTER_NOTIFICATION_CLICK",
          pedido_id: String(pedido.id),
          cliente: nomeCliente,
          total: valorTotal,
          tipo: "novo_pedido",
        },
        android: {
          priority: "HIGH",
          notification: {
            title: "Novo Pedido Recebido! 🚀",
            body: `Pedido de R$ ${valorTotal} por ${nomeCliente}`,
            sound: "pedido_alarm",
            channel_id: "pedidos_urgentes",
          },
        },
      },
    }

    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`
    const fcmResponse = await fetch(fcmUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(fcmPayload),
    })

    const fcmResult = await fcmResponse.json()

    if (!fcmResponse.ok) {
      console.error("Erro do FCM:", JSON.stringify(fcmResult))
      return new Response(JSON.stringify({ error: "Erro no FCM", details: fcmResult }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      })
    }

    console.log("Notificação enviada com sucesso! Message ID:", fcmResult.name)
    return new Response(JSON.stringify({ success: true, messageId: fcmResult.name }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })

  } catch (error: any) {
    console.error("Erro crítico na Edge Function:", error.message)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
})