import { TERMINOS_VERSION } from "@/lib/legal";
import { normalizarTelefono, telefonoAEmail } from "@/lib/telefono";
import { getSupabaseClient } from "@/lib/supabase/client";

/**
 * Registro e ingreso con número de teléfono.
 *
 * Supabase Auth trabaja con email + contraseña. Para no depender de un
 * proveedor de SMS, el teléfono se transforma en un email interno
 * determinístico (ver `lib/telefono.ts`). El usuario solo ve su teléfono.
 *
 * Requisito de proyecto: en Supabase, Authentication → Providers → Email,
 * desactivar «Confirm email». Si está activo, el alta queda pendiente y el
 * mensaje se lo explica al usuario.
 */

export interface ResultadoTelefono {
  ok: boolean;
  error?: string;
  requiereConfirmacion?: boolean;
  userId?: string;
}

function traducir(mensaje: string): string {
  const texto = (mensaje ?? "").toLowerCase();

  if (
    texto.includes("already registered") ||
    texto.includes("already been registered") ||
    texto.includes("user already")
  ) {
    return "Ese teléfono ya tiene una cuenta. Probá ingresar.";
  }
  if (texto.includes("invalid login credentials")) {
    return "Teléfono o contraseña incorrectos.";
  }
  if (texto.includes("email not confirmed")) {
    return "La cuenta existe pero falta confirmar el correo interno. Un administrador debe desactivar la confirmación por email en Supabase.";
  }
  if (
    texto.includes("password should be") ||
    texto.includes("password is too short")
  ) {
    return "La contraseña es demasiado corta: usá al menos 6 caracteres.";
  }
  if (texto.includes("rate limit") || texto.includes("too many")) {
    return "Hubo demasiados intentos seguidos. Esperá un minuto y probá otra vez.";
  }
  if (texto.includes("signup_disabled") || texto.includes("signups not allowed")) {
    return "El registro está desactivado en el proyecto de Supabase. Un administrador debe habilitar «Allow new users to sign up».";
  }
  if (
    texto.includes("failed to fetch") ||
    texto.includes("network") ||
    texto.includes("timeout")
  ) {
    return "No pudimos conectar. Revisá tu conexión a internet.";
  }
  return "No pudimos completar la operación. Probá de nuevo en unos segundos.";
}

export interface RegistroTelefonoInput {
  telefono: string;
  password: string;
  nombre: string;
  negocioNombre?: string;
  aceptaTerminos: boolean;
}

export async function registrarConTelefono(
  input: RegistroTelefonoInput,
): Promise<ResultadoTelefono> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      error:
        "Supabase no está configurado. La app funciona en modo local de una sola persona.",
    };
  }
  if (!input.aceptaTerminos) {
    return { ok: false, error: "Para crear la cuenta tenés que aceptar los términos." };
  }

  const email = telefonoAEmail(input.telefono);

  try {
    const { data, error } = await cliente.auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          nombre: input.nombre.trim(),
          telefono: normalizarTelefono(input.telefono),
          negocio_nombre: input.negocioNombre?.trim() || "",
          terminos_version: TERMINOS_VERSION,
          terminos_aceptados_en: new Date().toISOString(),
        },
      },
    });

    if (error) return { ok: false, error: traducir(error.message) };
    if (data.session && data.user) return { ok: true, userId: data.user.id };

    // Si no hubo sesión, puede ser que el proyecto exija confirmar email.
    // Probamos ingresar por si la confirmación está desactivada.
    const ingreso = await cliente.auth.signInWithPassword({
      email,
      password: input.password,
    });
    if (!ingreso.error && ingreso.data.user) {
      return { ok: true, userId: ingreso.data.user.id };
    }

    return {
      ok: true,
      requiereConfirmacion: true,
      userId: data.user?.id,
      error:
        "La cuenta se creó, pero Supabase pide confirmar el correo interno. Pedile al administrador que desactive «Confirm email» para habilitar el registro por teléfono.",
    };
  } catch (excepcion) {
    return {
      ok: false,
      error: traducir(excepcion instanceof Error ? excepcion.message : ""),
    };
  }
}

export async function ingresarConTelefono(
  telefono: string,
  password: string,
): Promise<ResultadoTelefono> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      error:
        "Supabase no está configurado. La app funciona en modo local de una sola persona.",
    };
  }

  try {
    const { data, error } = await cliente.auth.signInWithPassword({
      email: telefonoAEmail(telefono),
      password,
    });
    if (error) return { ok: false, error: traducir(error.message) };
    return { ok: true, userId: data.user?.id };
  } catch (excepcion) {
    return {
      ok: false,
      error: traducir(excepcion instanceof Error ? excepcion.message : ""),
    };
  }
}
