import { NextResponse, type NextRequest } from "next/server";

import {
  destinoRaizPublica,
  esRutaPublica,
  rutaDeIngreso,
} from "@/lib/authRoutes";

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

/** ¿Hay una cookie de sesión de Supabase? (incluye cookies trozadas `.0`, `.1`). */
function tieneCookieDeSesion(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => {
    if (!name.startsWith("sb-")) return false;
    return name.endsWith("-auth-token") || name.includes("-auth-token.");
  });
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Raíz pública (Fase 12): sin sesión, `/` lleva a la landing; con sesión,
  // `/` sigue siendo el dashboard de la libreta. Se usa redirect (no rewrite)
  // porque el shell del cliente decide el layout según `usePathname`: un
  // rewrite dejaría el pathname en `/` y montaría `AuthGate`.
  const destinoRaiz = destinoRaizPublica(
    pathname,
    tieneCookieDeSesion(request),
  );
  if (destinoRaiz) {
    return NextResponse.redirect(new URL(destinoRaiz, request.url));
  }

  if (esRutaPublica(pathname)) {
    return NextResponse.next();
  }

  const config = leerConfiguracion();

  if (!config) {
    // En desarrollo (npm run dev) se permite el modo local para poder trabajar.
    if (process.env.NODE_ENV !== "production") {
      return NextResponse.next();
    }

    const login = new URL("/login", request.url);
    login.searchParams.set("config", "falta");
    return NextResponse.redirect(login);
  }

  if (!tieneCookieDeSesion(request)) {
    return NextResponse.redirect(
      new URL(rutaDeIngreso(pathname, search), request.url),
    );
  }

  return NextResponse.next();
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
