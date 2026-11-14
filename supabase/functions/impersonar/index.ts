// Supabase Edge Function: impersonar
//
// Soporte real: un superadmin entra como otra cuenta durante 15 minutos.
//
// Por qué una Edge Function: para firmar una sesión de otra persona hace falta
// la service role key, que NUNCA puede estar en el navegador. Acá se usa del
// lado del servidor, se valida que quien llama sea superadmin, se crea un link
// de un solo uso (magic link) y se deja todo registrado en `audit_log`.
//
// Desplegar:
//   supabase functions deploy impersonar --no-verify-jwt
// (con --no-verify-jwt porque validamos el JWT a mano para poder responder JSON
//  en vez de un 401 pelado; igual verificamos con auth.getUser()).
//
// Variables: SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY las
// inyecta Supabase solo. Opcional: SITE_URL (por defecto el de los redirects).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** Minutos que dura una impersonación. */
const MINUTOS = 15;
/** Motivo mínimo, para que el registro sirva de algo. */
const MOTIVO_MINIMO = 3;

function json(cuerpo: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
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

  // 1) ¿Quién llama? Validamos el JWT del que pide la impersonación.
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

  // 2) ¿Es superadmin? (service role: salta RLS a propósito)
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

  // 3) Acción
  const cuerpo = await req.json().catch(() => ({} as Record<string, unknown>));
  const accion = String(cuerpo.accion ?? "iniciar");

  /* ------------------------------------------------------------ finalizar */
  if (accion === "finalizar") {
    const impersonacionId = String(cuerpo.impersonacion_id ?? "");
    if (!impersonacionId) {
      return json({ error: "Falta impersonacion_id" }, 400);
    }

    const { data: fila } = await admin
      .from("impersonaciones")
      .select("id, actor_user_id, target_email, estado")
      .eq("id", impersonacionId)
      .maybeSingle();

    if (!fila) return json({ error: "No encontramos esa impersonación" }, 404);
    if (fila.actor_user_id !== actor.id) {
      return json({ error: "Esa impersonación no es tuya" }, 403);
    }
    if (fila.estado !== "activa") {
      return json({ ok: true, ya_finalizada: true });
    }

    const { error: updateError } = await admin
      .from("impersonaciones")
      .update({
        estado: "finalizada",
        finalizada_en: new Date().toISOString(),
      })
      .eq("id", impersonacionId);

    if (updateError) {
      return json({ error: updateError.message }, 500);
    }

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

  /* -------------------------------------------------------------- iniciar */
  const targetId = String(cuerpo.target_user_id ?? "");
  const motivo = String(cuerpo.motivo ?? "").trim();

  if (!targetId) return json({ error: "Falta target_user_id" }, 400);
  if (motivo.length < MOTIVO_MINIMO) {
    return json({ error: "Escribí un motivo (mínimo 3 caracteres)" }, 400);
  }
  if (targetId === actor.id) {
    return json({ error: "No podés impersonarte a vos mismo" }, 400);
  }

  const { data: target } = await admin
    .from("usuarios")
    .select("user_id, email, rol")
    .eq("user_id", targetId)
    .maybeSingle();

  if (!target) return json({ error: "La cuenta no existe" }, 404);
  if (!target.email) {
    return json({ error: "La cuenta no tiene email para generar la sesión" }, 409);
  }

  // No acumulamos impersonaciones abiertas del mismo actor.
  const ahora = new Date().toISOString();
  const { data: abiertas } = await admin
    .from("impersonaciones")
    .select("id, expira_en")
    .eq("actor_user_id", actor.id)
    .eq("estado", "activa");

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
      target_email: target.email,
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

  // Link de un solo uso. Vuelve a /auth/impersonar, que canjea el token.
  const siteUrl =
    Deno.env.get("SITE_URL") ?? Deno.env.get("SITE_URL_FALLBACK") ?? "";
  const redirectTo = siteUrl
    ? `${siteUrl.replace(/\/$/, "")}/auth/impersonar`
    : undefined;

  const { data: enlace, error: enlaceError } = await admin.auth.admin.generateLink(
    {
      type: "magiclink",
      email: target.email,
      options: redirectTo ? { redirectTo } : undefined,
    },
  );

  const actionLink = enlace?.properties?.action_link;

  if (enlaceError || !actionLink) {
    // Si falló, no dejamos la impersonación colgada como activa.
    await admin
      .from("impersonaciones")
      .update({ estado: "expirada", finalizada_en: ahora })
      .eq("id", creada.id);

    return json(
      {
        error:
          enlaceError?.message ??
          "Supabase no devolvió el link de acceso. Revisá que el correo esté confirmado.",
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
    entidad_email: target.email,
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
    action_link: actionLink,
    impersonacion_id: creada.id,
    expira_en: expiraEn,
    target_email: target.email,
    minutos: MINUTOS,
  });
});
