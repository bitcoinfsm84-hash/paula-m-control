import type { EntityTable } from "dexie";
import {
  db,
  openDatabase,
  type SyncAction,
  type SyncQueueItem,
  type SyncTable,
} from "@/db/dexie";
import { LAST_SYNC_KEY, USER_ID_LOCAL } from "@/lib/constants";
import {
  getSupabaseClient,
  getSupabaseSession,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

/**
 * Motor de sincronización local ↔ Supabase.
 *
 * Principios:
 * - Sin credenciales reales no hay cliente fantasma: todo queda local y se
 *   informa el estado en vez de fallar en silencio.
 * - Toda escritura pasa por la cola (`sync_queue`) con reintentos y backoff
 *   exponencial con tope; los que superan el tope quedan `failed` a la vista.
 * - Antes de subir se "reclaman" los datos locales (`local-user`) para el
 *   usuario real, para cumplir las políticas RLS sin perder lo cargado offline.
 * - El pull nunca mezcla cuentas: descarta filas de otro `user_id`.
 */

export { isSupabaseConfigured };

/** Reintentos antes de dejar una operación como fallida definitiva. */
export const MAX_REINTENTOS_SYNC = 5;

const BACKOFF_BASE_MS = 5_000;
const BACKOFF_MAX_MS = 5 * 60_000;

const TABLAS_SYNC: readonly SyncTable[] = [
  "clientes",
  "productos",
  "ventas",
  "venta_items",
  "cuotas",
  "pagos",
];

export interface ResultadoSincronizacion {
  successCount: number;
  failedCount: number;
}

export interface SyncState {
  configured: boolean;
  authenticated: boolean;
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
}

export interface ResultadoSincronizacionCompleta extends ResultadoSincronizacion {
  pullOk: boolean;
}

function esOnline(): boolean {
  return typeof navigator === "undefined" ? false : navigator.onLine;
}

/** Objeto serializable a partir de un payload `unknown` de la cola. */
function comoRegistro(valor: unknown): Record<string, unknown> {
  if (typeof valor === "object" && valor !== null && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return {};
}

function mensajeDeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Error desconocido";
}

async function guardarUltimaSincronizacion(iso: string): Promise<void> {
  await db.settings.put({
    key: LAST_SYNC_KEY,
    value: iso,
    updated_at: iso,
  });
}

/** Encola una operación sin disparar la sincronización (usable dentro de transacciones). */
export async function encolarOperacion(
  tabla: SyncTable,
  accion: SyncAction,
  recordId: string,
  payload: unknown,
): Promise<SyncQueueItem> {
  const ahora = new Date().toISOString();
  const item: SyncQueueItem = {
    id: crypto.randomUUID(),
    table: tabla,
    action: accion,
    recordId,
    payload,
    status: "pending",
    retryCount: 0,
    created_at: ahora,
    updated_at: ahora,
  };

  await db.sync_queue.put(item);
  return item;
}

/** Compatibilidad: encola y, si se puede, sincroniza en segundo plano. */
export async function queueSyncOperation(
  tabla: SyncTable,
  accion: SyncAction,
  recordId: string,
  payload: unknown,
): Promise<void> {
  await encolarOperacion(tabla, accion, recordId, payload);
  intentarSincronizarEnSegundoPlano();
}

/** Dispara un intento de sincronización sin bloquear a quien llama. */
export function intentarSincronizarEnSegundoPlano(): void {
  if (!esOnline() || !isSupabaseConfigured()) return;
  void syncPendingQueue().catch(() => {
    // El error queda en la cola con su backoff; no se propaga a la UI.
  });
}

async function reapropiarTabla<
  T extends { id: string; user_id: string; updated_at?: string },
>(tabla: EntityTable<T, "id">, userId: string, ahora: string): Promise<number> {
  const filas = await tabla
    .filter((fila) => fila.user_id === USER_ID_LOCAL)
    .toArray();

  for (const fila of filas) {
    fila.user_id = userId;
    fila.updated_at = ahora;
    await tabla.put(fila);
  }

  return filas.length;
}

/**
 * Reasigna al usuario real los registros creados offline con `local-user`,
 * incluidos los payloads todavía encolados. Devuelve cuántos reclamó.
 *
 * Se llama antes de subir (y en el login) para que RLS no rechace los datos.
 */
export async function claimLocalData(userId: string): Promise<number> {
  if (!userId || userId === USER_ID_LOCAL) return 0;
  await openDatabase();
  const ahora = new Date().toISOString();
  let total = 0;

  await db.transaction(
    "rw",
    [
      db.clientes,
      db.productos,
      db.ventas,
      db.venta_items,
      db.cuotas,
      db.pagos,
      db.sync_queue,
    ],
    async () => {
      total += await reapropiarTabla(db.clientes, userId, ahora);
      total += await reapropiarTabla(db.productos, userId, ahora);
      total += await reapropiarTabla(db.ventas, userId, ahora);
      total += await reapropiarTabla(db.venta_items, userId, ahora);
      total += await reapropiarTabla(db.cuotas, userId, ahora);
      total += await reapropiarTabla(db.pagos, userId, ahora);

      const pendientes = await db.sync_queue
        .where("status")
        .anyOf("pending", "failed")
        .toArray();

      for (const item of pendientes) {
        const registro = comoRegistro(item.payload);
        if (registro.user_id !== USER_ID_LOCAL) continue;
        await db.sync_queue.update(item.id, {
          payload: { ...registro, user_id: userId },
          updated_at: ahora,
        });
      }
    },
  );

  return total;
}

let sincronizacionEnCurso: Promise<ResultadoSincronizacion> | null = null;

/**
 * Procesa la cola pendiente contra Supabase.
 *
 * Los reintentos usan backoff exponencial (5 s → 10 s → … hasta 5 min) y se
 * cortan a los `MAX_REINTENTOS_SYNC`; al superarlo la fila queda `failed` con
 * el mensaje de error para mostrarlo en Admin. Las exitosas se eliminan.
 */
export function syncPendingQueue(): Promise<ResultadoSincronizacion> {
  if (sincronizacionEnCurso) return sincronizacionEnCurso;

  sincronizacionEnCurso = ejecutarSincronizacion().finally(() => {
    sincronizacionEnCurso = null;
  });

  return sincronizacionEnCurso;
}

async function ejecutarSincronizacion(): Promise<ResultadoSincronizacion> {
  const sinResultado: ResultadoSincronizacion = {
    successCount: 0,
    failedCount: 0,
  };

  if (!esOnline() || !isSupabaseConfigured()) return sinResultado;

  const cliente = getSupabaseClient();
  if (!cliente) return sinResultado;

  const session = await getSupabaseSession();
  const userId = session?.user?.id;
  if (!userId) return sinResultado;

  try {
    await openDatabase();
  } catch {
    return sinResultado;
  }

  // Si una sincronización anterior se cortó a mitad (cierre de pestaña, móvil),
  // las filas quedaron "syncing" y nunca se reintentarían. Las devolvemos a
  // "pending" para que esta corrida las procese.
  await db.sync_queue
    .where("status")
    .equals("syncing")
    .modify({ status: "pending", updated_at: new Date().toISOString() });

  // Lo cargado offline pasa a nombre del usuario real antes de subir.
  await claimLocalData(userId);

  const pendientes = await db.sync_queue
    .where("status")
    .equals("pending")
    .toArray();

  let successCount = 0;
  let failedCount = 0;
  const ahoraMs = Date.now();

  for (const item of pendientes) {
    if (item.nextRetryAt) {
      const proximo = new Date(item.nextRetryAt).getTime();
      if (Number.isFinite(proximo) && proximo > ahoraMs) continue;
    }

    await db.sync_queue.update(item.id, {
      status: "syncing",
      updated_at: new Date().toISOString(),
    });

    try {
      if (item.action === "DELETE") {
        const { error } = await cliente
          .from(item.table)
          .delete()
          .eq("id", item.recordId);
        if (error) throw new Error(error.message);
      } else {
        const registro = { ...comoRegistro(item.payload), user_id: userId };
        const { error } = await cliente.from(item.table).upsert(registro);
        if (error) throw new Error(error.message);
      }

      // Éxito: se marca synced y la limpieza de filas viejas se hace al final.
      await db.sync_queue.update(item.id, {
        status: "synced",
        errorMessage: undefined,
        nextRetryAt: undefined,
        updated_at: new Date().toISOString(),
      });
      successCount += 1;
    } catch (error) {
      failedCount += 1;
      const reintentos = item.retryCount + 1;
      const mensaje = mensajeDeError(error);
      const fecha = new Date().toISOString();

      if (reintentos >= MAX_REINTENTOS_SYNC) {
        await db.sync_queue.update(item.id, {
          status: "failed",
          errorMessage: mensaje,
          retryCount: reintentos,
          nextRetryAt: undefined,
          updated_at: fecha,
        });
      } else {
        const espera = Math.min(
          BACKOFF_MAX_MS,
          BACKOFF_BASE_MS * 2 ** item.retryCount,
        );
        await db.sync_queue.update(item.id, {
          status: "pending",
          errorMessage: mensaje,
          retryCount: reintentos,
          nextRetryAt: new Date(Date.now() + espera).toISOString(),
          updated_at: fecha,
        });
      }
    }
  }

  if (successCount > 0) {
    // Limpieza: las operaciones ya sincronizadas no necesitan seguir en la cola.
    await db.sync_queue.where("status").equals("synced").delete();
    await guardarUltimaSincronizacion(new Date().toISOString());
  }

  return { successCount, failedCount };
}

/** Reinicia los fallidos definitivos y vuelve a intentar. Devuelve cuántos. */
export async function reintentarFallidos(): Promise<number> {
  try {
    await openDatabase();
  } catch {
    return 0;
  }

  const fallidos = await db.sync_queue
    .where("status")
    .equals("failed")
    .toArray();

  for (const item of fallidos) {
    await db.sync_queue.update(item.id, {
      status: "pending",
      errorMessage: undefined,
      retryCount: 0,
      nextRetryAt: undefined,
      updated_at: new Date().toISOString(),
    });
  }

  // No disparamos sync acá: el llamador (Sincronizar ahora) lo hace después.
  return fallidos.length;
}

/** Estado real de la sincronización para la pantalla de Cuenta. */
export async function getSyncState(): Promise<SyncState> {
  try {
    await openDatabase();
  } catch {
    return {
      configured: isSupabaseConfigured(),
      authenticated: false,
      online: esOnline(),
      syncing: false,
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAt: null,
    };
  }

  const [items, session, ultima] = await Promise.all([
    db.sync_queue.toArray(),
    getSupabaseSession(),
    db.settings.get(LAST_SYNC_KEY),
  ]);

  return {
    configured: isSupabaseConfigured(),
    authenticated: Boolean(session?.user),
    online: esOnline(),
    syncing: sincronizacionEnCurso !== null,
    pendingCount: items.filter(
      (item) => item.status === "pending" || item.status === "syncing",
    ).length,
    failedCount: items.filter((item) => item.status === "failed").length,
    lastSyncedAt: ultima?.value ?? null,
  };
}

async function reemplazarTabla<T extends { id: string; user_id: string; updated_at?: string }>(
  tabla: EntityTable<T, "id">,
  filas: unknown[],
  userId: string,
): Promise<void> {
  // Borra lo que sea de otra cuenta real; lo local sin reclamar se conserva.
  await tabla
    .filter((fila) => fila.user_id !== userId && fila.user_id !== USER_ID_LOCAL)
    .delete();

  // Doble seguro contra un RLS mal configurado: solo se guardan filas propias.
  const propias = filas.filter((fila): fila is T => {
    if (typeof fila !== "object" || fila === null) return false;
    return (fila as { user_id?: unknown }).user_id === userId;
  });

  if (propias.length > 0) {
    await tabla.bulkPut(propias);
  }
}

/**
 * Baja los datos del usuario logueado y los deja como fuente local.
 * Devuelve `false` si no hay configuración/sesión/conexión o si falla la red:
 * el estado no se toca a medias porque se escribe en una sola transacción.
 */
export async function pullDataFromSupabase(): Promise<boolean> {
  if (!esOnline() || !isSupabaseConfigured()) return false;

  const cliente = getSupabaseClient();
  if (!cliente) return false;

  const session = await getSupabaseSession();
  const userId = session?.user?.id;
  if (!userId) return false;

  try {
    await openDatabase();
  } catch {
    return false;
  }

  const resultados = await Promise.all(
    TABLAS_SYNC.map((tabla) => cliente.from(tabla).select("*")),
  );

  const datos = new Map<SyncTable, unknown[]>();
  for (const [indice, resultado] of resultados.entries()) {
    if (resultado.error) return false;
    datos.set(TABLAS_SYNC[indice], resultado.data ?? []);
  }

  await db.transaction(
    "rw",
    [
      db.clientes,
      db.productos,
      db.ventas,
      db.venta_items,
      db.cuotas,
      db.pagos,
    ],
    async () => {
      await reemplazarTabla(db.clientes, datos.get("clientes") ?? [], userId);
      await reemplazarTabla(db.productos, datos.get("productos") ?? [], userId);
      await reemplazarTabla(db.ventas, datos.get("ventas") ?? [], userId);
      await reemplazarTabla(
        db.venta_items,
        datos.get("venta_items") ?? [],
        userId,
      );
      await reemplazarTabla(db.cuotas, datos.get("cuotas") ?? [], userId);
      await reemplazarTabla(db.pagos, datos.get("pagos") ?? [], userId);
    },
  );

  await guardarUltimaSincronizacion(new Date().toISOString());
  return true;
}

/** Reclama datos locales, sube la cola y baja lo del usuario. */
export async function sincronizarAhora(): Promise<ResultadoSincronizacionCompleta> {
  try {
    await openDatabase();
  } catch {
    return { successCount: 0, failedCount: 0, pullOk: false };
  }

  const session = await getSupabaseSession();
  if (session?.user?.id) await claimLocalData(session.user.id);

  // "Sincronizar ahora" también reintenta los fallidos definitivos; si no,
  // quedarían visibles para siempre en Admin.
  await reintentarFallidos();

  const push = await syncPendingQueue();
  const pullOk = await pullDataFromSupabase();

  return { ...push, pullOk };
}

/**
 * Dispara una sincronización apenas se encola una escritura. El `setTimeout`
 * deja que la transacción de Dexie termine antes de leer la cola.
 */
db.sync_queue.hook("creating", () => {
  setTimeout(() => intentarSincronizarEnSegundoPlano(), 0);
});
