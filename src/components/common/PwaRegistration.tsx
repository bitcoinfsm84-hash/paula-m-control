"use client";

import { useEffect, useState } from "react";

import { registrarBackgroundSync } from "@/lib/backgroundSync";

/**
 * Registra el service worker y muestra un aviso discreto cuando hay una
 * versión nueva lista para activarse. En desarrollo no se registra para no
 * servir assets cacheados.
 */
export function PwaRegistration() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    let interval: ReturnType<typeof setInterval> | undefined;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        void registrarBackgroundSync();
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaiting(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              setWaiting(installing);
            }
          });
        });

        interval = setInterval(() => {
          registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      })
      .catch((error) => {
        console.warn("No se pudo registrar el service worker:", error);
      });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (interval) clearInterval(interval);
    };
  }, []);

  if (!waiting) return null;

  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] z-[60] flex justify-center px-4 lg:bottom-6">
      <div className="animate-rise flex w-full max-w-md items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-sheet">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Hay una versión nueva</p>
          <p className="text-sm text-ink-2">Actualizá para seguir cobrando sin errores.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            waiting.postMessage({ type: "SKIP_WAITING" });
            setWaiting(null);
          }}
          className="focus-ring shrink-0 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-surface"
        >
          Actualizar
        </button>
      </div>
    </div>
  );
}
