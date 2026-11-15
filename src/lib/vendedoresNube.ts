import { getSupabasePublico } from "@/lib/supabase/publico";

export interface DatosVendedor {
  telefono: string | null;
  nombre: string | null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esRefVendedor(valor: string | null | undefined): boolean {
  return UUID.test((valor ?? "").trim());
}

/** Resuelve teléfono y nombre de la vendedora dueña de un `?ref=uuid`. */
export async function obtenerDatosVendedor(
  slug: string,
  ref: string | null | undefined,
): Promise<DatosVendedor | null> {
  if (!slug || !esRefVendedor(ref)) return null;
  const cliente = getSupabasePublico();
  if (!cliente) return null;

  try {
    const [telefono, nombre] = await Promise.all([
      cliente.rpc("obtener_telefono_vendedor", {
        p_slug: slug,
        p_ref: ref!.trim(),
      }),
      cliente.rpc("obtener_nombre_vendedor", {
        p_slug: slug,
        p_ref: ref!.trim(),
      }),
    ]);

    const tel =
      !telefono.error && typeof telefono.data === "string"
        ? telefono.data.trim()
        : null;
    const nom =
      !nombre.error && typeof nombre.data === "string"
        ? nombre.data.trim()
        : null;

    if (!tel && !nom) return null;
    return { telefono: tel || null, nombre: nom || null };
  } catch {
    return null;
  }
}
