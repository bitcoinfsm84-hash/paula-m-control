"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { WifiOff } from "lucide-react";
import { db } from "@/db/dexie";
import { sincronizarAhora } from "@/db/syncEngine";
import { escucharBackgroundSync } from "@/lib/backgroundSync";
import { useSyncAutomatico } from "@/hooks/useSyncAutomatico";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface SyncBadgeProps {
  className?: string;
}

/**
 * Estado de la libreta: conexión y sincronización, sin alarmar.
 * - Sin conexión: lo dice (ámbar), la app sigue operable.
 * - Modo local (sin Supabase configurado): "Local", sin contadores de cola
 *   que nunca se van a enviar.
 * - Online con cola: "N por enviar".
 * - Al día: punto de acento y "Al día".
 */
export function SyncBadge({ className }: SyncBadgeProps) {
  const [online, setOnline] = React.useState(true);
  const autoSync = useSyncAutomatico();
  const configured = React.useMemo(() => isSupabaseConfigured(), []);

  const pendientes = useLiveQuery(async () => {
    if (!configured) return 0;
    const items = await db.sync_queue.toArray();
    return items.filter(
      (item) =>
        item.status === "pending" ||
        item.status === "syncing" ||
        item.status === "failed",
    ).length;
  }, [configured]);

  React.useEffect(() => {
    if (typeof navigator === "undefined") return;
    setOnline(navigator.onLine);

    const goOnline = () => {
      setOnline(true);
      // Al recuperar la red, empujamos la cola y bajamos cambios de la nube.
      void sincronizarAhora().catch(() => undefined);
    };
    const goOffline = () => setOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    // Al abrir la app con red, intentamos subir pendientes y bajar lo que haya
    // cambiado en otro dispositivo.
    if (navigator.onLine) void sincronizarAhora().catch(() => undefined);

    const dejarDeEscuchar = escucharBackgroundSync(() => {
      void sincronizarAhora().catch(() => undefined);
    });

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      dejarDeEscuchar();
    };
  }, []);

  const pending = pendientes ?? 0;
  const loading = pendientes === undefined;

  const label = !online
    ? "Sin conexión"
    : !configured
      ? "Local"
      : autoSync === "subiendo"
        ? "Subiendo cambios..."
        : autoSync === "ok"
          ? "Sincronizado"
          : loading
            ? "En línea"
            : pending > 0
              ? `${pending} por enviar`
              : "Al día";

  const title = !online
    ? "Trabajando sin conexión: los cobros se guardan y se envían al reconectar."
    : !configured
      ? "Modo local: los datos viven en este dispositivo. Configurá Supabase en Acceso para sincronizar."
      : autoSync === "subiendo"
        ? "Estamos subiendo tus cambios a la nube."
        : autoSync === "ok"
          ? "Cambios sincronizados."
          : pending > 0
            ? `${pending} operación(es) esperando sincronización`
            : "Todo sincronizado";

  return (
    <span
      aria-live="polite"
      title={title}
      className={cn(
        "tabular inline-flex items-center gap-1.5 whitespace-nowrap text-micro font-medium tracking-[0.08em]",
        !online ? "text-amber" : "text-ink-2",
        className,
      )}
    >
      {online ? (
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            !configured
              ? "bg-ink-3"
              : autoSync === "subiendo"
                ? "bg-amber"
                : autoSync === "ok"
                  ? "bg-accent"
                  : loading
                    ? "bg-ink-3"
                    : pending > 0
                      ? "bg-amber"
                      : "bg-accent",
          )}
        />
      ) : (
        <WifiOff aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      )}
      {label}
    </span>
  );
}
