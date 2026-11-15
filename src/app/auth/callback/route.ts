import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { rutaSegura } from "@/lib/authRoutes";

/**
 * Vuelta del ingreso con Google.
 *
 * Canjea el código por una sesión (deja las cookies de Supabase) y devuelve a
 * la persona a la pantalla que quería abrir. Cualquier error vuelve a /login
 * con un mensaje entendible, nunca a una pantalla en blanco.
 */

function volverAlLogin(
  origin: string,
  error: string,
  detalle?: string | null,
): NextResponse {
  const destino = new URL("/login", origin);
  destino.searchParams.set("error", error);
  if (detalle) destino.searchParams.set("detalle", detalle);
  return NextResponse.redirect(destino);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;

  const codigo = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const tipoToken = searchParams.get("type");
  const esRecuperacionPin =
    tipoToken === "recovery" && Boolean(tokenHash);
  const next = rutaSegura(searchParams.get("next"), "/");
  const nextFinal = next.startsWith("/auth/") ? "/" : next;

  const errorProveedor = searchParams.get("error");
  const descripcion = searchParams.get("error_description");

  if (errorProveedor) {
    return volverAlLogin(origin, errorProveedor, descripcion);
  }

  if (!codigo && !esRecuperacionPin) {
    return volverAlLogin(origin, "sin_codigo");
  }

  const urlSupabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const claveSupabase = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
  ).trim();

  if (!urlSupabase || !claveSupabase) {
    return volverAlLogin(origin, "config");
  }

  // La respuesta ya apunta al destino; los cookies de sesión se agregan acá.
  const respuesta = NextResponse.redirect(new URL(nextFinal, origin));

  const supabase = createServerClient(urlSupabase, claveSupabase, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: {
            maxAge?: number;
            domain?: string;
            path?: string;
            secure?: boolean;
            httpOnly?: boolean;
            sameSite?: "lax" | "strict" | "none";
          };
        }>,
      ) => {
        cookiesToSet.forEach(({ name, value, options }) => {
          respuesta.cookies.set(name, value, options);
        });
      },
    },
  });

  try {
    if (esRecuperacionPin && tokenHash) {
      // Algunos templates de Supabase envían `token_hash` en lugar de `code`
      // para recuperación. Verificamos el OTP de recuperación y dejamos la
      // sesión en cookies antes de volver a la Bóveda.
      const { error } = await supabase.auth.verifyOtp({
        type: "recovery",
        token_hash: tokenHash,
      });
      if (error) {
        console.error(
          "[auth/callback] no se pudo verificar la recuperación:",
          error.message,
        );
        return volverAlLogin(origin, "recuperacion", error.message);
      }
    } else if (codigo) {
      const { error } = await supabase.auth.exchangeCodeForSession(codigo);

      if (error) {
        console.error(
          "[auth/callback] no se pudo canjear el código:",
          error.message,
        );
        return volverAlLogin(origin, "intercambio", error.message);
      }
    }
  } catch (excepcion) {
    const mensaje =
      excepcion instanceof Error ? excepcion.message : "Error desconocido";
    console.error("[auth/callback]", mensaje);
    return volverAlLogin(origin, "intercambio", mensaje);
  }

  return respuesta;
}
