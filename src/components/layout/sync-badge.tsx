"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { WifiOff } from "lucide-react";
import { db } from "@/db/dexie";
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

    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const pending = pendientes ?? 0;
  const loading = pendientes === undefined;

  const label = !online
    ? "Sin conexión"
    : !configured
      ? "Local"
      : loading
        ? "En línea"
        : pending > 0
          ? `${pending} por enviar`
          : "Al día";

  const title = !online
    ? "Trabajando sin conexión: los cobros se guardan y se envían al reconectar."
    : !configured
      ? "Modo local: los datos viven en este dispositivo. Configurá Supabase en Acceso para sincronizar."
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
