import { getSupabaseClient } from "@/lib/supabase/client";
import {
  calcularResumenPresupuesto,
  type PagoPresupuesto,
  type ResumenPresupuesto,
  type TipoPagoPresupuesto,
} from "@/lib/gestionDuenia";

/**
 * Gestión de la dueña (Fase 66). Server-only, sin Dexie ni sync.
 */

export interface ProveedorGestion {
  id: string;
  nombre: string;
  telefono: string | null;
  notas: string | null;
  activo: boolean;
}

export interface PresupuestoGestion {
  id: string;
  nombre: string;
  descripcion: string | null;
  montoTotal: number;
  proveedorId: string | null;
  proveedorNombre: string | null;
  deposito: string | null;
  estado: "activo" | "completado" | "cancelado";
  creadoEn: string;
  pagos: PagoPresupuesto[];
  resumen: ResumenPresupuesto;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function esFuncionInexistente(error: { message?: string; code?: string }): boolean {
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

export async function listarGestion(
  negocioId: string,
): Promise<{
  ok: boolean;
  proveedores: ProveedorGestion[];
  presupuestos: PresupuestoGestion[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, proveedores: [], presupuestos: [], error: "Supabase no configurado." };

  try {
    const [proveedoresRes, presupuestosRes] = await Promise.all([
      cliente
        .from("proveedores")
        .select("id, nombre, telefono, notas, activo")
        .eq("negocio_id", negocioId)
        .order("nombre", { ascending: true }),
      cliente
        .from("presupuestos_inversion")
        .select(
          "id, nombre, descripcion, monto_total, proveedor_id, deposito, estado, creado_en, presupuesto_pagos(id, monto, tipo, fecha, nota), proveedores(nombre)",
        )
        .eq("negocio_id", negocioId)
        .order("creado_en", { ascending: false }),
    ]);

    if (proveedoresRes.error) {
      return {
        ok: false,
        proveedores: [],
        presupuestos: [],
        error: proveedoresRes.error.message,
      };
    }
    if (presupuestosRes.error) {
      return {
        ok: false,
        proveedores: [],
        presupuestos: [],
        error: presupuestosRes.error.message,
      };
    }

    const proveedores: ProveedorGestion[] = (proveedoresRes.data ?? [])
      .map((fila): ProveedorGestion | null => {
        const obj = objeto(fila);
        const id = obj ? texto(obj.id) : null;
        const nombre = obj ? texto(obj.nombre) : null;
        if (!obj || !id || !nombre) return null;
        return {
          id,
          nombre,
          telefono: texto(obj.telefono),
          notas: texto(obj.notas),
          activo: obj.activo !== false,
        };
      })
      .filter((fila): fila is ProveedorGestion => fila !== null);

    const presupuestos: PresupuestoGestion[] = (presupuestosRes.data ?? [])
      .map((fila): PresupuestoGestion | null => {
        const obj = objeto(fila);
        const id = obj ? texto(obj.id) : null;
        const nombre = obj ? texto(obj.nombre) : null;
        if (!obj || !id || !nombre) return null;

        const pagos: PagoPresupuesto[] = Array.isArray(obj.presupuesto_pagos)
          ? obj.presupuesto_pagos
              .map((crudo): PagoPresupuesto | null => {
                const pago = objeto(crudo);
                const tipo = pago?.tipo;
                if (!pago || (tipo !== "sena" && tipo !== "avance")) return null;
                return {
                  id: texto(pago.id) ?? undefined,
                  monto: numero(pago.monto),
                  tipo: tipo as TipoPagoPresupuesto,
                  fecha: texto(pago.fecha) ?? "",
                  nota: texto(pago.nota),
                };
              })
              .filter((pago): pago is PagoPresupuesto => pago !== null)
          : [];

        const proveedor = Array.isArray(obj.proveedores)
          ? objeto(obj.proveedores[0])
          : objeto(obj.proveedores);
        const montoTotal = numero(obj.monto_total);
        const estado = texto(obj.estado);
        return {
          id,
          nombre,
          descripcion: texto(obj.descripcion),
          montoTotal,
          proveedorId: texto(obj.proveedor_id),
          proveedorNombre: proveedor ? texto(proveedor.nombre) : null,
          deposito: texto(obj.deposito),
          estado:
            estado === "completado" || estado === "cancelado"
              ? estado
              : "activo",
          creadoEn: texto(obj.creado_en) ?? "",
          pagos,
          resumen: calcularResumenPresupuesto(montoTotal, pagos),
        };
      })
      .filter((fila): fila is PresupuestoGestion => fila !== null);

    return { ok: true, proveedores, presupuestos };
  } catch (fallo) {
    return {
      ok: false,
      proveedores: [],
      presupuestos: [],
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function guardarProveedor(datos: {
  id?: string | null;
  negocioId: string;
  nombre: string;
  telefono?: string | null;
  notas?: string | null;
  activo?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("guardar_proveedor", {
      p_id: datos.id?.trim() || null,
      p_negocio_id: datos.negocioId,
      p_nombre: datos.nombre,
      p_telefono: datos.telefono ?? null,
      p_notas: datos.notas ?? null,
      p_activo: datos.activo ?? true,
    });
    if (error) {
      return {
        ok: false,
        error: esFuncionInexistente(error)
          ? "Falta aplicar la Fase 66 en Supabase."
          : error.message,
      };
    }
    const obj = objeto(data);
    return { ok: true, id: obj ? texto(obj.id) ?? undefined : undefined };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function guardarPresupuesto(datos: {
  id?: string | null;
  negocioId: string;
  nombre: string;
  descripcion?: string | null;
  montoTotal: number;
  sena?: number;
  proveedorId?: string | null;
  deposito?: string | null;
  estado?: "activo" | "completado" | "cancelado";
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("guardar_presupuesto", {
      p_id: datos.id?.trim() || null,
      p_negocio_id: datos.negocioId,
      p_nombre: datos.nombre,
      p_descripcion: datos.descripcion ?? null,
      p_monto_total: datos.montoTotal,
      p_sena: datos.sena ?? 0,
      p_proveedor_id: datos.proveedorId ?? null,
      p_deposito: datos.deposito ?? null,
      p_estado: datos.estado ?? "activo",
    });
    if (error) {
      return {
        ok: false,
        error: esFuncionInexistente(error)
          ? "Falta aplicar la Fase 66 en Supabase."
          : error.message,
      };
    }
    const obj = objeto(data);
    return { ok: true, id: obj ? texto(obj.id) ?? undefined : undefined };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function registrarPagoPresupuesto(datos: {
  presupuestoId: string;
  monto: number;
  tipo: TipoPagoPresupuesto;
  fecha: string;
  nota?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { error } = await cliente.rpc("registrar_pago_presupuesto", {
      p_presupuesto_id: datos.presupuestoId,
      p_monto: datos.monto,
      p_tipo: datos.tipo,
      p_fecha: datos.fecha,
      p_nota: datos.nota ?? null,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function eliminarPresupuesto(
  id: string,
  negocioId: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente
      .from("presupuestos_inversion")
      .delete()
      .eq("id", id)
      .eq("negocio_id", negocioId)
      .select("id");
    if (error) return { ok: false, error: error.message };
    if (!Array.isArray(data) || data.length === 0) {
      return { ok: false, error: "No se borró: no tenés permiso o ya no existe." };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function eliminarProveedor(
  id: string,
  negocioId: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente
      .from("proveedores")
      .delete()
      .eq("id", id)
      .eq("negocio_id", negocioId)
      .select("id");
    if (error) return { ok: false, error: error.message };
    if (!Array.isArray(data) || data.length === 0) {
      return { ok: false, error: "No se borró: no tenés permiso o ya no existe." };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
