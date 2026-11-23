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
 * - Modo local: "Local".
 * - Automática en curso: "Subiendo cambios...".
 * - Sin confirmación en 15 s: "Sincronización demorada".
 * - Fallidos / pendientes: cuenta explícita.
 * - Al día: punto de acento.
 */
export function SyncBadge({ className }: SyncBadgeProps) {
  const [online, setOnline] = React.useState(true);
  const autoSync = useSyncAutomatico();
  const configured = React.useMemo(() => isSupabaseConfigured(), []);

  const cola = useLiveQuery(async () => {
    if (!configured) return { pendientes: 0, fallidos: 0 };
    const items = await db.sync_queue.toArray();
    return {
      pendientes: items.filter(
        (item) => item.status === "pending" || item.status === "syncing",
      ).length,
      fallidos: items.filter((item) => item.status === "failed").length,
    };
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

  const pendientes = cola?.pendientes ?? 0;
  const fallidos = cola?.fallidos ?? 0;
  const loading = cola === undefined;
  const demorado = autoSync === "demorado";

  const label = !online
    ? "Sin conexión"
    : !configured
      ? "Local"
      : autoSync === "subiendo"
        ? "Subiendo cambios..."
        : autoSync === "ok"
          ? "Sincronizado"
          : fallidos > 0
            ? `${fallidos} con error`
            : demorado
              ? "Sincronización demorada"
              : loading
                ? "En línea"
                : pendientes > 0
                  ? `${pendientes} por enviar`
                  : "Al día";

  const title = !online
    ? "Trabajando sin conexión: los cobros se guardan y se envían al reconectar."
    : !configured
      ? "Modo local: los datos viven en este dispositivo. Configurá Supabase en Acceso para sincronizar."
      : autoSync === "subiendo"
        ? "Estamos subiendo tus cambios a la nube."
        : autoSync === "ok"
          ? "Cambios sincronizados."
          : fallidos > 0
            ? `${fallidos} cambio(s) con error. Revisá la cola o probá Sincronizar.`
            : demorado
              ? "La sincronización no confirmó en 15 segundos. Revisá la conexión o probá Sincronizar."
              : pendientes > 0
                ? `${pendientes} operación(es) esperando sincronización.`
                : "Todo sincronizado";

  const color = !online
    ? "text-amber"
    : demorado
      ? "text-amber"
      : fallidos > 0
        ? "text-danger"
        : "text-ink-2";

  return (
    <span
      aria-live="polite"
      title={title}
      className={cn(
        "tabular inline-flex items-center gap-1.5 whitespace-nowrap text-micro font-medium tracking-[0.08em]",
        color,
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
              : fallidos > 0
                ? "bg-danger"
                : autoSync === "subiendo" || demorado
                  ? "bg-amber"
                  : autoSync === "ok"
                    ? "bg-accent"
                    : loading
                      ? "bg-ink-3"
                      : pendientes > 0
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
