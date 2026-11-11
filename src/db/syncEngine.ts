import { db, type SyncQueueItem } from "@/db/dexie";
import { createClient } from "@/lib/supabase/client";

/**
 * Encola una mutación en Dexie para ser sincronizada con Supabase
 */
export async function queueSyncOperation(
  table: SyncQueueItem["table"],
  action: SyncQueueItem["action"],
  recordId: string,
  payload: any
): Promise<void> {
  const item: SyncQueueItem = {
    id: crypto.randomUUID(),
    table,
    action,
    recordId,
    payload,
    status: "pending",
    retryCount: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  await db.sync_queue.put(item);

  // Intenta sincronizar de inmediato si hay conexión a internet
  if (typeof navigator !== "undefined" && navigator.onLine) {
    syncPendingQueue().catch((err) =>
      console.warn("Sincronización en segundo plano pendiente:", err)
    );
  }
}

/**
 * Procesa la cola de operaciones pendientes y las envía a Supabase
 */
export async function syncPendingQueue(): Promise<{
  successCount: number;
  failedCount: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { successCount: 0, failedCount: 0 };
  }

  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();

  // Si no hay sesión activa en Supabase, no podemos enviar las operaciones protegidas por RLS
  if (!session?.user?.id) {
    return { successCount: 0, failedCount: 0 };
  }

  const pendingItems = await db.sync_queue
    .where("status")
    .equals("pending")
    .toArray();

  let successCount = 0;
  let failedCount = 0;

  for (const item of pendingItems) {
    try {
      await db.sync_queue.update(item.id, { status: "syncing" });

      if (item.action === "INSERT" || item.action === "UPDATE") {
        // Aseguramos que el user_id esté asignado para cumplir la política RLS
        const payloadWithUser = {
          ...item.payload,
          user_id: session.user.id,
        };

        const { error } = await supabase
          .from(item.table)
          .upsert(payloadWithUser);

        if (error) throw error;
      } else if (item.action === "DELETE") {
        const { error } = await supabase
          .from(item.table)
          .delete()
          .eq("id", item.recordId);

        if (error) throw error;
      }

      // Marcar como sincronizado
      await db.sync_queue.update(item.id, {
        status: "synced",
        updated_at: new Date().toISOString(),
      });
      successCount++;
    } catch (err: any) {
      console.error(`Error sincronizando item ${item.id} en ${item.table}:`, err);
      failedCount++;
      await db.sync_queue.update(item.id, {
        status: "failed",
        errorMessage: err.message || "Error desconocido",
        retryCount: item.retryCount + 1,
        updated_at: new Date().toISOString(),
      });
    }
  }

  return { successCount, failedCount };
}

/**
 * Descarga todos los datos del usuario desde Supabase hacia Dexie (Pull inicial o de sincronización)
 */
export async function pullDataFromSupabase(): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }

  try {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session?.user?.id) return false;

    // 1. Clientes
    const { data: clientes } = await supabase.from("clientes").select("*");
    if (clientes && clientes.length > 0) {
      await db.clientes.bulkPut(clientes);
    }

    // 2. Productos
    const { data: productos } = await supabase.from("productos").select("*");
    if (productos && productos.length > 0) {
      await db.productos.bulkPut(productos);
    }

    // 3. Ventas
    const { data: ventas } = await supabase.from("ventas").select("*");
    if (ventas && ventas.length > 0) {
      await db.ventas.bulkPut(ventas);
    }

    // 4. Venta Items
    const { data: items } = await supabase.from("venta_items").select("*");
    if (items && items.length > 0) {
      await db.venta_items.bulkPut(items);
    }

    // 5. Cuotas
    const { data: cuotas } = await supabase.from("cuotas").select("*");
    if (cuotas && cuotas.length > 0) {
      await db.cuotas.bulkPut(cuotas);
    }

    // 6. Pagos
    const { data: pagos } = await supabase.from("pagos").select("*");
    if (pagos && pagos.length > 0) {
      await db.pagos.bulkPut(pagos);
    }

    return true;
  } catch (err) {
    console.error("Error al descargar datos de Supabase:", err);
    return false;
  }
}
