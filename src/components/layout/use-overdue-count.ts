"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/dexie";

/** Fecha local en YYYY-MM-DD (nunca UTC: evita restar un día en Argentina). */
function hoyISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Cuotas vencidas con saldo pendiente, para el badge de navegación.
 * Reactivo a IndexedDB; devuelve 0 mientras carga para no mostrar "0" falso
 * en ningún lado (el badge simplemente no aparece hasta tener el dato).
 */
export function useOverdueCount(): number {
  const count = useLiveQuery(async () => {
    const hoy = hoyISO();
    const cuotas = await db.cuotas.toArray();
    return cuotas.filter(
      (cuota) =>
        cuota.estado !== "pagada" &&
        cuota.fecha_vencimiento < hoy &&
        cuota.monto - (cuota.monto_pagado ?? 0) > 0.01,
    ).length;
  }, []);

  return count ?? 0;
}
