import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import {
  esRutaPublica,
  rutaDeIngreso,
} from "@/lib/authRoutes";
import { crearLimitador } from "@/lib/rateLimit";

/**
 * Puerta de entrada de la app.
 *
 * Sin una cookie de sesión de Supabase no se sirve ninguna pantalla de la
 * libreta: todo va a `/login`. La comprobación es local (solo lee la cookie),
 * así que funciona sin red y no ralentiza cada navegación. La validación real
 * de la sesión la hace el cliente (AuthGate) y, sobre todo, las políticas RLS
 * de Supabase.
 *
 * Si el proyecto no tiene Supabase configurado, en producción se cierra la app
 * igual (login muestra el error de configuración). En desarrollo se deja pasar
 * para poder trabajar con la base local.
 */

const PLACEHOLDER =
  /placeholder|tu[-_]?proyecto|your[-_]?project|example|changeme|xxx+/i;

/**
 * Rate limiting básico por IP.
 *
 * - 5 intentos cada 15 minutos para login/registro.
 * - 60 peticiones por minuto para APIs.
 *
 * Es memoria local: sirve para una instancia y para desarrollo. En producción
 * distribuida hay que reemplazarlo por un store compartido.
 */
const limitadorAuth = crearLimitador({
  limite: 5,
  ventanaMs: 15 * 60 * 1000,
});
const limitadorApi = crearLimitador({
  limite: 60,
  ventanaMs: 60 * 1000,
});

function ipDe(request: NextRequest): string {
  const reenviada = request.headers.get("x-forwarded-for");
  if (reenviada) {
    const primera = reenviada.split(",")[0]?.trim();
    if (primera) return primera;
  }
  return request.headers.get("x-real-ip")?.trim() || "sin-ip";
}

function respuesta429(reintentarEnSegundos: number, mensaje: string) {
  return NextResponse.json(
    {
      error: mensaje,
      retry_after: reintentarEnSegundos,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(reintentarEnSegundos),
        "Cache-Control": "no-store",
      },
    },
  );
}

/** Aplica el límite antes de tocar sesión, Supabase o cualquier dato. */
function limitarPeticion(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  const esAuth = pathname === "/login" || pathname === "/registro";
  const esApi = pathname.startsWith("/api/");
  if (!esAuth && !esApi) return null;

  const ip = ipDe(request);
  const clave = `${esAuth ? "auth" : "api"}:${ip}`;
  const resultado = (esAuth ? limitadorAuth : limitadorApi).consumir(clave);

  if (!resultado.permitido) {
    return respuesta429(
      resultado.reintentarEnSegundos,
      esAuth
        ? "Demasiados intentos de ingreso. Esperá unos minutos y volvé a probar."
        : "Demasiadas solicitudes. Esperá un momento y volvé a intentar.",
    );
  }

  return null;
}

interface ConfigSupabase {
  url: string;
  anonKey: string;
}

function leerConfiguracion(): ConfigSupabase | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!url || !anonKey) return null;
  if (PLACEHOLDER.test(url) || PLACEHOLDER.test(anonKey)) return null;
  if (anonKey.length < 20) return null;

  try {
    const parseada = new URL(url);
    if (parseada.protocol !== "https:" && parseada.protocol !== "http:") {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

/** ¿Hay una cookie de sesión de Supabase? (incluye cookies trozadas `.0`, `.1`).
 *  Es solo una pista para evitar ir a la red cuando NO hay ninguna cookie:
 *  la autenticación real siempre se valida con `auth.getUser()`. */
function hayCookieDeSesion(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => {
    if (!name.startsWith("sb-")) return false;
    return name.endsWith("-auth-token") || name.includes("-auth-token.");
  });
}

/**
 * Tope de la validación remota de sesión.
 *
 * Si Supabase Auth está lento, el middleware no puede quedarse esperando hasta
 * que Vercel lo mate con `MIDDLEWARE_INVOCATION_TIMEOUT`. Con cookie presente,
 * dejamos pasar la navegación y AuthGate (con su propio timeout) + RLS deciden.
 *
 * Ajustado a 4s para tolerar demoras cortas de Supabase sin redirecciones falsas.
 */
const TIMEOUT_VALIDACION_SESION_MS = 4_000;

/**
 * Valida la firma de la sesión contra Supabase, no solo la existencia de una
 * cookie. Devuelve la respuesta con las cookies que Supabase haya refrescado.
 */
async function validarSesion(request: NextRequest): Promise<{
  autenticado: boolean;
  respuesta: NextResponse;
  /** `true` si la validación remota no respondió dentro del tope. */
  demoro: boolean;
}> {
  const config = leerConfiguracion();
  const respuesta = NextResponse.next({ request });

  if (!config) {
    return { autenticado: false, respuesta, demoro: false };
  }

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (
        cookies: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>,
      ) => {
        cookies.forEach(({ name, value, options }) => {
          respuesta.cookies.set(name, value, options);
        });
      },
    },
  });

  let temporizador: ReturnType<typeof setTimeout> | undefined;

  try {
    const resultado = await Promise.race([
      supabase.auth.getUser().then(({ data, error }) => ({
        autenticado: Boolean(data.user) && !error,
        demoro: false,
      })),
      new Promise<{ autenticado: boolean; demoro: boolean }>((resolver) => {
        temporizador = setTimeout(
          () => resolver({ autenticado: false, demoro: true }),
          TIMEOUT_VALIDACION_SESION_MS,
        );
      }),
    ]);

    return {
      autenticado: resultado.autenticado,
      respuesta,
      demoro: resultado.demoro,
    };
  } catch {
    return { autenticado: false, respuesta, demoro: false };
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const limitado = limitarPeticion(request);
  if (limitado) return limitado;

  // Las rutas públicas no necesitan sesión ni red.
  if (esRutaPublica(pathname)) {
    return NextResponse.next();
  }

  const config = leerConfiguracion();
  const hayCookie = hayCookieDeSesion(request);

  // Raíz sin cookie: landing pública, sin ir a Supabase.
  if (pathname === "/" && !hayCookie) {
    return NextResponse.redirect(new URL("/inicio", request.url));
  }

  if (!config) {
    // En desarrollo se permite el modo local para poder trabajar.
    if (process.env.NODE_ENV !== "production") {
      return NextResponse.next();
    }

    const login = new URL("/login", request.url);
    login.searchParams.set("config", "falta");
    return NextResponse.redirect(login);
  }

  // Sin cookie no puede haber sesión válida: evitamos una llamada de red.
  if (!hayCookie) {
    return NextResponse.redirect(
      new URL(rutaDeIngreso(pathname, search), request.url),
    );
  }

  // La cookie puede ser falsa: se valida el JWT contra Supabase.
  const { autenticado, respuesta, demoro } = await validarSesion(request);

  // Supabase Auth quedó lento: no habilitamos una sesión no verificada.
  // En APIs devolvemos un error explícito y en pantallas mandamos al login.
  if (demoro) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "No pudimos verificar la sesión. Reintentá en unos segundos." },
        {
          status: 503,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    if (pathname === "/") {
      return NextResponse.redirect(new URL("/inicio", request.url));
    }

    return NextResponse.redirect(
      new URL(rutaDeIngreso(pathname, search), request.url),
    );
  }

  if (!autenticado) {
    // La raíz vuelve a la landing; el resto, al login.
    if (pathname === "/") {
      return NextResponse.redirect(new URL("/inicio", request.url));
    }
    return NextResponse.redirect(
      new URL(rutaDeIngreso(pathname, search), request.url),
    );
  }

  // `/` con sesión válida sigue siendo el dashboard.
  return respuesta;
}

export const config = {
  matcher: [
    /*
     * Todas las rutas excepto assets estáticos. Lo público se decide en
     * `esRutaPublica` para tener una única fuente de verdad.
     */
    "/((?!_next/static|_next/image|favicon\\.ico|icons/|sw\\.js|manifest\\.json|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|woff|woff2|ttf|otf)$).*)",
  ],
};
