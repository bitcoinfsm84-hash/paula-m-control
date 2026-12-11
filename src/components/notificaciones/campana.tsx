"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarClock,
  CheckCheck,
  LifeBuoy,
  Package,
  X,
} from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { cn } from "@/lib/utils";
import {
  listarSolicitudesSoporte,
  type SolicitudSoporte,
} from "@/lib/soporteConsentimientoNube";
import {
  escucharSolicitudesSoporte,
  solicitudesSoporteDedupe,
} from "@/lib/solicitudesSoporte";
import { SolicitudSoporteModal } from "./solicitud-soporte-modal";
import {
  limpiarLeidas,
  marcarLeida,
  marcarTodasLeidas,
} from "@/lib/notificaciones";
import {
  useNotificaciones,
  useNotificacionesSinLeer,
} from "@/hooks/useNotificaciones";
import type { Notificacion } from "@/types/models";

/** "hace 5 min", "hace 2 h", "hace 3 d". */
function hace(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";

  const minutos = Math.max(0, Math.round((Date.now() - fecha.getTime()) / 60000));
  if (minutos < 1) return "recién";
  if (minutos < 60) return `hace ${minutos} min`;

  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;

  const dias = Math.round(horas / 24);
  return `hace ${dias} d`;
}

function IconoAviso({ aviso }: { aviso: Notificacion }) {
  const Icono = aviso.tipo === "stock_bajo" || aviso.tipo === "sin_stock"
    ? Package
    : CalendarClock;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md",
        aviso.severidad === "alta"
          ? "bg-danger-soft text-danger"
          : "bg-amber-soft text-amber",
      )}
    >
      <Icono className="h-4 w-4" />
    </span>
  );
}

export function CampanaNotificaciones({
  className,
  alineacion = "derecha",
}: {
  className?: string;
  alineacion?: "derecha" | "izquierda";
}) {
  const avisos = useNotificaciones();
  const sinLeer = useNotificacionesSinLeer();
  const { cargando: cargandoAcceso, rol } = useAcceso();
  const pathname = usePathname();

  const [abierto, setAbierto] = useState(false);
  const [solicitudes, setSolicitudes] = useState<SolicitudSoporte[]>([]);
  const [solicitudAbierta, setSolicitudAbierta] = useState<SolicitudSoporte | null>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const cerrar = useCallback(() => setAbierto(false), []);

  // El panel vive en un portal y sobrevive al cambio de ruta; si quedó abierto,
  // su velo móvil (z-998) taparía el bottom nav. Lo cerramos al navegar.
  useEffect(() => {
    setAbierto(false);
  }, [pathname]);

  useEffect(() => {
    if (!abierto) return;

    const alClicFuera = (evento: MouseEvent) => {
      const objetivo = evento.target as Node;
      if (
        !contenedor.current?.contains(objetivo) &&
        !panel.current?.contains(objetivo)
      ) {
        cerrar();
      }
    };
    const alEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") cerrar();
    };

    document.addEventListener("mousedown", alClicFuera);
    document.addEventListener("keydown", alEscape);
    return () => {
      document.removeEventListener("mousedown", alClicFuera);
      document.removeEventListener("keydown", alEscape);
    };
  }, [abierto, cerrar]);

  useEffect(() => {
    if (cargandoAcceso || rol !== "admin") {
      setSolicitudes([]);
      return;
    }

    let activo = true;

    // Sin intervalos: se consulta al montar, al volver a la pestaña y al
    // enfocar. La caché compartida evita que las dos campanas (header + riel)
    // dupliquen el POST y limita el ritmo a una consulta por minuto.
    const cargar = async (forzar = false) => {
      const resultado = await solicitudesSoporteDedupe(
        listarSolicitudesSoporte,
        { forzar },
      );
      if (activo && resultado.ok) setSolicitudes(resultado.solicitudes);
    };

    const desuscribir = escucharSolicitudesSoporte<SolicitudSoporte>((lista) => {
      if (activo) setSolicitudes(lista);
    });

    const alVolver = () => {
      if (document.visibilityState === "visible") void cargar();
    };
    const alEnfocar = () => void cargar();

    void cargar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alEnfocar);

    return () => {
      activo = false;
      desuscribir();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alEnfocar);
    };
  }, [cargandoAcceso, rol]);

  // Abrir la campana es intención explícita: refresca (la caché decide si
  // hace falta red). No crea temporizadores.
  useEffect(() => {
    if (!abierto || rol !== "admin") return;
    let activo = true;

    void solicitudesSoporteDedupe(listarSolicitudesSoporte).then((resultado) => {
      if (activo && resultado.ok) setSolicitudes(resultado.solicitudes);
    });

    return () => {
      activo = false;
    };
  }, [abierto, rol]);

  const lista = avisos ?? [];
  const leidas = lista.filter((aviso) => aviso.leida_en).length;
  const nuevas = sinLeer + solicitudes.length;

  return (
    <div ref={contenedor} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setAbierto((previo) => !previo)}
        aria-label={
          nuevas > 0
            ? `Notificaciones: ${nuevas} sin leer`
            : "Notificaciones"
        }
        aria-expanded={abierto}
        aria-haspopup="dialog"
        className="focus-ring relative inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-2 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2 hover:text-ink"
      >
        <Bell aria-hidden="true" className="h-[18px] w-[18px]" />
        {nuevas > 0 ? (
          <span
            aria-hidden="true"
            className="tabular absolute right-1.5 top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-surface"
          >
            {nuevas > 99 ? "99+" : nuevas}
          </span>
        ) : null}
      </button>

      {abierto && typeof document !== "undefined"
        ? createPortal(
            <>
              {/* Velo móvil: cierra al tocar fuera. En escritorio se usa el clic fuera. */}
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                onClick={cerrar}
                className="fixed inset-0 z-[998] cursor-default bg-ink/10 sm:hidden"
              />

              <div
                ref={panel}
                role="dialog"
                aria-label="Notificaciones"
                className={cn(
                  // Portal al body: ningún overflow-hidden, transform o
                  // stacking context del header/riel puede tapar el panel.
                  "fixed left-auto right-4 top-16 z-[999] flex max-h-[calc(100dvh-5rem)] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl",
                  alineacion === "izquierda" &&
                    "lg:bottom-6 lg:left-[264px] lg:right-auto lg:top-auto",
                )}
              >
          <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
              Notificaciones
              {nuevas > 0 ? (
                <span className="ml-1.5 text-ink-3">({nuevas})</span>
              ) : null}
            </p>


            <button
              type="button"
              onClick={() => void marcarTodasLeidas()}
              disabled={sinLeer === 0}
              aria-label="Marcar todas como leídas"
              title="Marcar todas como leídas"
              className="focus-ring inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40"
            >
              <CheckCheck aria-hidden="true" className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={cerrar}
              aria-label="Cerrar notificaciones"
              className="focus-ring inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto overscroll-contain">
            {solicitudes.map((solicitud) => (
              <li key={solicitud.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSolicitudAbierta(solicitud);
                    setAbierto(false);
                  }}
                  className="focus-ring flex w-full items-start gap-3 bg-danger-soft/60 px-4 py-3 text-left transition-colors hover:bg-danger-soft"
                >
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-danger text-surface">
                    <LifeBuoy aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-danger">
                      Solicitud de soporte técnico
                    </span>
                    <span className="mt-0.5 block break-words text-sm text-ink">
                      El equipo de soporte técnico quiere ingresar por este motivo:
                      {" "}
                      {solicitud.motivo}
                    </span>
                    <span className="mt-1 block text-xs text-ink-2">
                      Tocá para generar el código de 6 dígitos.
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {lista.length === 0 && solicitudes.length === 0 ? (
              <li className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">Todo al día</p>
                <p className="mt-1 text-sm text-ink-2">
                  No hay deudas vencidas ni stock bajo.
                </p>
              </li>
            ) : (
              lista.map((aviso) => (
                <li key={aviso.id}>
                  <Link
                    href={aviso.href}
                    onClick={() => {
                      void marcarLeida(aviso.id);
                      cerrar();
                    }}
                    className={cn(
                      "focus-ring flex items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2/70",
                      !aviso.leida_en && "bg-accent-soft/25",
                    )}
                  >
                    <IconoAviso aviso={aviso} />

                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 break-words text-sm font-semibold text-ink">
                          {aviso.titulo}
                        </span>
                        {!aviso.leida_en ? (
                          <span
                            aria-label="Sin leer"
                            className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                          />
                        ) : null}
                      </span>
                      <span className="mt-0.5 block break-words text-sm text-ink-2">
                        {aviso.detalle}
                      </span>
                      <span className="mt-1 block text-xs text-ink-3">
                        {hace(aviso.creada_en)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))
            )}
          </ul>

          {leidas > 0 ? (
            <div className="border-t border-line px-4 py-2.5 text-right">
              <button
                type="button"
                onClick={() => void limpiarLeidas()}
                className="focus-ring rounded-md px-2 py-1 text-xs font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                Limpiar leídas
              </button>
            </div>
          ) : null}
              </div>
            </>,
            document.body,
          )
        : null}

      <SolicitudSoporteModal
        solicitud={solicitudAbierta}
        open={Boolean(solicitudAbierta)}
        onClose={() => setSolicitudAbierta(null)}
      />
    </div>
  );
}
