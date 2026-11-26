"use client";

import { getSupabaseClient } from "@/lib/supabase/client";
import {
  entradasDevolucion,
  type ItemDevolucionPedido,
} from "./devoluciones";
import type { DevolucionItemVenta } from "@/types/models";

/**
 * RPC de devolución de ventas (Fase 90).
 *
 * Online-only a propósito: la revendedora no puede actualizar `productos` por
 * RLS y la RPC hace venta + stock + auditoría en una sola transacción.
 */

export interface ProductoStockDevuelto {
  id: string;
  stock_actual: number;
}

export interface ResultadoDevolucion {
  ok: boolean;
  motivo?: string;
  error?: string;
  idempotente?: boolean;
  estado?: string;
  devueltoTotal?: number;
  devolucionTotal?: boolean;
  devueltaEn?: string | null;
  devueltaPor?: string | null;
  items?: DevolucionItemVenta[];
  productos?: ProductoStockDevuelto[];
}

const MOTIVOS: Record<string, string> = {
  sin_sesion: "Se venció la sesión: volvé a iniciar sesión.",
  venta_no_existe: "La venta ya no existe. Recargá la lista.",
  no_autorizado: "No tenés permiso para devolver esta venta.",
  estado: "Esta venta ya está cancelada o devuelta.",
  motivo: "El motivo tiene que tener entre 3 y 200 caracteres.",
  items: "Elegí al menos un item para devolver.",
  item_duplicado: "Hay items repetidos en la devolución.",
  cantidad: "Las cantidades tienen que ser mayores a 0.",
  item_no_existe: "Uno de los items ya no pertenece a la venta.",
  producto_ajeno: "Uno de los productos no pertenece a este negocio.",
  cantidad_excedida: "Estás devolviendo más unidades de las vendidas.",
  plan_invalido: "No pudimos validar la venta.",
};

function esFuncionInexistente(error: {
  code?: string | null;
  message?: string | null;
} | null | undefined): boolean {
  if (!error) return false;
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

export async function registrarDevolucion(entrada: {
  ventaId: string;
  items: readonly ItemDevolucionPedido[];
  motivo: string;
  clave?: string | null;
}): Promise<ResultadoDevolucion> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no está configurado." };
  }

  const ventaId = String(entrada.ventaId ?? "").trim();
  if (!ventaId) {
    return { ok: false, motivo: "venta_no_existe", error: MOTIVOS.venta_no_existe };
  }

  try {
    const { data, error } = await cliente.rpc("registrar_devolucion", {
      p_venta_id: ventaId,
      p_items: entrada.items.map((item) => ({
        venta_item_id: item.ventaItemId,
        cantidad: Math.trunc(item.cantidad),
      })),
      p_motivo: String(entrada.motivo ?? "").trim(),
      p_clave: entrada.clave?.trim() || null,
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: esFuncionInexistente(error)
          ? "Falta aplicar la Fase 90 en Supabase (supabase/sql/fase90-devoluciones-ventas.sql)."
          : error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};
    if (cuerpo.ok === false) {
      const motivo = String(cuerpo.motivo ?? "error");
      return {
        ok: false,
        motivo,
        error: MOTIVOS[motivo] ?? "No pudimos registrar la devolución.",
      };
    }

    const productos = Array.isArray(cuerpo.productos)
      ? cuerpo.productos
          .map((fila) => {
            if (typeof fila !== "object" || fila === null) return null;
            const registro = fila as Record<string, unknown>;
            const id = String(registro.id ?? "").trim();
            if (!id) return null;
            return { id, stock_actual: Math.trunc(numero(registro.stock_actual)) };
          })
          .filter((fila): fila is ProductoStockDevuelto => fila !== null)
      : [];

    return {
      ok: true,
      idempotente: cuerpo.idempotente === true,
      estado: typeof cuerpo.estado === "string" ? cuerpo.estado : undefined,
      devueltoTotal: numero(cuerpo.devuelto_total),
      devolucionTotal: cuerpo.devolucion_total === true,
      devueltaEn:
        typeof cuerpo.devuelta_en === "string" ? cuerpo.devuelta_en : null,
      devueltaPor:
        typeof cuerpo.devuelta_por === "string" ? cuerpo.devuelta_por : null,
      items: entradasDevolucion({
        devolucion_items: Array.isArray(cuerpo.items) ? cuerpo.items : [],
      }),
      productos,
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}
