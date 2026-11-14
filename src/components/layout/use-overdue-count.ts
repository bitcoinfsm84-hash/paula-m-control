"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { db } from "@/db/dexie";
import {
  clientesVisibles,
  filtrarPorClientes,
  idsVisibles,
} from "@/lib/tenencia";

/** Fecha local en YYYY-MM-DD (nunca UTC: evita restar un día en Argentina). */
function hoyISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Cuotas vencidas con saldo pendiente, para el badge de navegación.
 *
 * Se cuenta sobre lo que ESTE rol puede ver: para la revendedora, solo las
 * cuotas de sus propios clientes (el número tiene que coincidir con su pestaña
 * "Hoy"). Admin y empleada cuentan todo el negocio.
 *
 * Reactivo a IndexedDB; devuelve 0 mientras carga para no mostrar "0" falso
 * en ningún lado (el badge simplemente no aparece hasta tener el dato).
 */
export function useOverdueCount(): number {
  const { acceso } = useAcceso();

  const count = useLiveQuery(async () => {
    if (!acceso || acceso.rol === "superadmin") return 0;

    const hoy = hoyISO();
    const [cuotas, ventas, clientes] = await Promise.all([
      db.cuotas.toArray(),
      db.ventas.toArray(),
      db.clientes.toArray(),
    ]);

    // Solo contamos lo que este rol puede ver: para la revendedora son las
    // cuotas de sus clientes; para admin/empleada, todo el negocio (las filas
    // de otro negocio que hayan quedado en el dispositivo no suman).
    const idsClientes = idsVisibles(clientes, acceso);
    const ventaACliente = new Map(
      ventas.map((venta) => [venta.id, venta.cliente_id]),
    );
    const visibles = filtrarPorClientes(cuotas, idsClientes, ventaACliente);

    return visibles.filter(
      (cuota) =>
        cuota.estado !== "pagada" &&
        cuota.fecha_vencimiento < hoy &&
        cuota.monto - (cuota.monto_pagado ?? 0) > 0.01,
    ).length;
  }, [acceso?.userId ?? null, acceso?.rol ?? null, acceso?.negocioId ?? null]);

  return count ?? 0;
}
