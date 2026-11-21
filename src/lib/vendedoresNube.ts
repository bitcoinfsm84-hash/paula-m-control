import { getSupabasePublico } from "@/lib/supabase/publico";

/** Rol del miembro que compartió el link (`?ref=`). */
export type RolVendedor = "admin" | "empleado" | "revendedor";

export interface DatosVendedor {
  telefono: string | null;
  nombre: string | null;
  /**
   * Fase 54: rol del miembro. `null` cuando la RPC nueva no está aplicada
   * (base vieja): en ese caso se trata como NO público (destino = negocio).
   */
  rol: RolVendedor | null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esRefVendedor(valor: string | null | undefined): boolean {
  return UUID.test((valor ?? "").trim());
}

function limpiar(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function rolValido(valor: unknown): RolVendedor | null {
  return valor === "admin" || valor === "empleado" || valor === "revendedor"
    ? valor
    : null;
}

/**
 * Resuelve el vendedor dueño de un `?ref=uuid`.
 *
 * Fase 54: usa `catalogo_vendedor_json` para conocer también el rol. Si la RPC
 * nueva todavía no está aplicada, cae a las dos RPC históricas y devuelve
 * `rol: null` (tratado como no público, para no exponer a una empleada).
 */
export async function obtenerDatosVendedor(
  slug: string,
  ref: string | null | undefined,
): Promise<DatosVendedor | null> {
  if (!slug || !esRefVendedor(ref)) return null;
  const cliente = getSupabasePublico();
  if (!cliente) return null;

  const referencia = ref!.trim();

  try {
    const { data, error } = await cliente.rpc("catalogo_vendedor_json", {
      p_slug: slug,
      p_ref: referencia,
    });

    if (!error) {
      const fila = Array.isArray(data) ? data[0] : data;
      if (fila && typeof fila === "object") {
        const objeto = fila as Record<string, unknown>;
        const nombre = limpiar(objeto.nombre);
        const telefono = limpiar(objeto.telefono);
        const rol = rolValido(objeto.rol);
        if (nombre || telefono || rol) {
          return { nombre, telefono, rol };
        }
      }
    }
  } catch {
    /* cae al modo histórico */
  }

  // Compatibilidad: base sin la Fase 54.
  try {
    const [telefono, nombre] = await Promise.all([
      cliente.rpc("obtener_telefono_vendedor", {
        p_slug: slug,
        p_ref: referencia,
      }),
      cliente.rpc("obtener_nombre_vendedor", {
        p_slug: slug,
        p_ref: referencia,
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
    return { telefono: tel || null, nombre: nom || null, rol: null };
  } catch {
    return null;
  }
}
