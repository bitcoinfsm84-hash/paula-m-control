// Supabase Edge Function: impersonar
//
// Entrar como otra cuenta durante 15 minutos (soporte real).
//
// Seguridad:
//   - Valida el JWT del llamador con la anon key.
//   - Usa la service role SOLO del lado servidor para consultar el rol y
//     generar el magic link.
//   - Nunca acepta un rol enviado por el navegador.
//   - Deja registro en `impersonaciones` y `audit_log`.
//
// Desplegar:
//   supabase functions deploy impersonar --project-ref <PROJECT_REF> --no-verify-jwt
//
// `--no-verify-jwt` es necesario porque validamos el JWT a mano y queremos
// devolver JSON incluso cuando falta o es inválido. La función igual verifica
// la sesión con auth.getUser().
//
// Secrets necesarios:
//   SUPABASE_URL
//   SUPABASE_ANON_KEY
//   SUPABASE_SERVICE_ROLE_KEY
//   SITE_URL (recomendado; URL pública de la app)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version, accept, origin",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};

const MINUTOS = 15;
const MOTIVO_MINIMO = 3;

function json(cuerpo: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

Deno.serve(async (req: Request): Promise<Response> => {
  // El preflight NUNCA debe pasar por la validación de sesión.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return json({ error: "Método no permitido" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "Faltan variables de entorno de Supabase" }, 500);
  }

  // 1. Validar la sesión del que llama.
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json({ error: "Falta la sesión" }, 401);

  const comoUsuario = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await comoUsuario.auth.getUser();
  const actor = authData?.user;
  if (authError || !actor) return json({ error: "Sesión inválida" }, 401);

  // 2. Cliente administrador: salta RLS a propósito y nunca llega al navegador.
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: perfil, error: perfilError } = await admin
    .from("usuarios")
    .select("rol")
    .eq("user_id", actor.id)
    .maybeSingle();

  if (perfilError) {
    return json({ error: `No pudimos leer tu rol: ${perfilError.message}` }, 500);
  }
  if (!perfil || perfil.rol !== "superadmin") {
    return json({ error: "Solo un superadmin puede impersonar" }, 403);
  }

  const cuerpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const accion = texto(cuerpo.accion) || "iniciar";

  // 3. Finalizar una impersonación existente.
  if (accion === "finalizar") {
    const impersonacionId = texto(cuerpo.impersonacion_id);
    if (!impersonacionId) {
      return json({ error: "Falta impersonacion_id" }, 400);
    }

    const { data: fila, error: filaError } = await admin
      .from("impersonaciones")
      .select("id, actor_user_id, target_email, estado")
      .eq("id", impersonacionId)
      .maybeSingle();

    if (filaError) return json({ error: filaError.message }, 500);
    if (!fila) return json({ error: "No encontramos esa impersonación" }, 404);
    if (fila.actor_user_id !== actor.id) {
      return json({ error: "Esa impersonación no es tuya" }, 403);
    }
    if (fila.estado !== "activa") return json({ ok: true, ya_finalizada: true });

    const { error: updateError } = await admin
      .from("impersonaciones")
      .update({
        estado: "finalizada",
        finalizada_en: new Date().toISOString(),
      })
      .eq("id", impersonacionId);

    if (updateError) return json({ error: updateError.message }, 500);

    await admin.from("audit_log").insert({
      actor_user_id: actor.id,
      actor_email: actor.email ?? null,
      accion: "impersonacion_fin",
      entidad: "usuarios",
      entidad_id: impersonacionId,
      entidad_email: fila.target_email ?? null,
      detalle: { impersonacion_id: impersonacionId },
    });

    return json({ ok: true });
  }

  // 4. Iniciar: acepta email (contrato nuevo) o target_user_id (compatibilidad).
  const email = texto(cuerpo.email).toLowerCase();
  const targetIdPedido = texto(cuerpo.target_user_id);
  const motivo = texto(cuerpo.motivo);

  if (!email && !targetIdPedido) {
    return json({ error: "Falta email o target_user_id" }, 400);
  }
  if (motivo.length < MOTIVO_MINIMO) {
    return json({ error: `Escribí un motivo (mínimo ${MOTIVO_MINIMO} caracteres)` }, 400);
  }

  let consulta = admin
    .from("usuarios")
    .select("user_id, email, rol")
    .limit(1);

  consulta = targetIdPedido
    ? consulta.eq("user_id", targetIdPedido)
    : consulta.eq("email", email);

  const { data: target, error: targetError } = await consulta.maybeSingle();

  if (targetError) return json({ error: targetError.message }, 500);
  if (!target) {
    return json(
      { error: email ? "No existe una cuenta con ese email" : "La cuenta no existe" },
      404,
    );
  }

  const targetId = String(target.user_id);
  const targetEmail = texto(target.email).toLowerCase();

  if (targetId === actor.id) {
    return json({ error: "No podés impersonarte a vos mismo" }, 400);
  }
  if (!targetEmail) {
    return json({ error: "La cuenta no tiene email para generar la sesión" }, 409);
  }

  // No acumular sesiones de soporte abiertas del mismo actor.
  const ahora = new Date().toISOString();
  const { data: abiertas, error: abiertasError } = await admin
    .from("impersonaciones")
    .select("id, expira_en")
    .eq("actor_user_id", actor.id)
    .eq("estado", "activa");

  if (abiertasError) return json({ error: abiertasError.message }, 500);

  const activas = (abiertas ?? []).filter(
    (fila) => String(fila.expira_en) > ahora,
  );
  if (activas.length > 0) {
    return json(
      {
        error:
          "Ya tenés una impersonación activa. Salí de esa sesión antes de abrir otra.",
        impersonacion_activa: activas[0].id,
      },
      409,
    );
  }

  const expiraEn = new Date(Date.now() + MINUTOS * 60_000).toISOString();

  const { data: creada, error: crearError } = await admin
    .from("impersonaciones")
    .insert({
      actor_user_id: actor.id,
      actor_email: actor.email ?? null,
      target_user_id: targetId,
      target_email: targetEmail,
      motivo,
      expira_en: expiraEn,
    })
    .select("id")
    .single();

  if (crearError || !creada) {
    return json(
      { error: crearError?.message ?? "No pudimos registrar la impersonación" },
      500,
    );
  }

  // 5. Magic link. El navegador puede consumir hashed_token con verifyOtp o,
  // como fallback, abrir action_link.
  const siteUrl = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
  const redirectTo = siteUrl ? `${siteUrl}/auth/impersonar` : undefined;

  const { data: enlace, error: enlaceError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: targetEmail,
    options: redirectTo ? { redirectTo } : undefined,
  });

  const actionLink = enlace?.properties?.action_link ?? null;
  const hashedToken = enlace?.properties?.hashed_token ?? null;

  if (enlaceError || (!actionLink && !hashedToken)) {
    await admin
      .from("impersonaciones")
      .update({ estado: "expirada", finalizada_en: ahora })
      .eq("id", creada.id);

    return json(
      {
        error:
          enlaceError?.message ??
          "Supabase no devolvió un token de acceso. Revisá que el correo esté confirmado.",
      },
      500,
    );
  }

  await admin.from("audit_log").insert({
    actor_user_id: actor.id,
    actor_email: actor.email ?? null,
    accion: "impersonacion_inicio",
    entidad: "usuarios",
    entidad_id: targetId,
    entidad_email: targetEmail,
    detalle: {
      motivo,
      impersonacion_id: creada.id,
      expira_en: expiraEn,
      minutos: MINUTOS,
      rol_objetivo: target.rol ?? null,
    },
  });

  return json({
    ok: true,
    impersonacion_id: creada.id,
    expira_en: expiraEn,
    target_email: targetEmail,
    target_user_id: targetId,
    hashed_token: hashedToken,
    action_link: actionLink,
    minutos: MINUTOS,
  });
});
