"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Inbox, MessageCircle, RefreshCw, Search } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { normalizarWhatsapp } from "@/lib/catalogo";
import { formatDateShort } from "@/lib/format";
import {
  listarSolicitudesAcceso,
  type EstadoSolicitud,
  type SolicitudAccesoAdmin,
} from "@/lib/solicitudesAdminNube";
import { cn } from "@/lib/utils";

/**
 * `/superadmin/solicitudes`: leads del formulario "Empezá con tu boutique".
 *
 * Sólo lectura: la tabla se escribe por RPC y esta pantalla únicamente lista y
 * permite contactar por WhatsApp. Cambiar el estado necesita una RPC nueva.
 */

const FILTROS: readonly EstadoSolicitud[] = [
  "nuevo",
  "contactado",
  "convertido",
  "descartado",
] as const;

const ETIQUETA_ESTADO: Record<EstadoSolicitud, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  convertido: "Convertido",
  descartado: "Descartado",
};

const TONO_ESTADO: Record<EstadoSolicitud, BadgeTone> = {
  nuevo: "accent",
  contactado: "amber",
  convertido: "neutral",
  descartado: "outline",
};

const ETIQUETA_RUBRO: Record<string, string> = {
  ropa: "Ropa",
  calzado: "Calzado",
  accesorios: "Accesorios",
  cosmetica: "Cosmética",
  bazar: "Bazar",
  otro: "Otro",
};

export default function SolicitudesPage() {
  const [solicitudes, setSolicitudes] = useState<SolicitudAccesoAdmin[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<EstadoSolicitud | "todas">("todas");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const resultado = await listarSolicitudesAcceso(200);
    setCargando(false);
    if (!resultado.ok) {
      setError(
        resultado.motivo === "sin_sql"
          ? "Falta aplicar la migración de solicitudes (Fase 75) en la base."
          : resultado.error ?? "No pudimos leer las solicitudes.",
      );
      setSolicitudes([]);
      return;
    }
    setError(null);
    setSolicitudes(resultado.solicitudes);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const conteos = useMemo(() => {
    const base: Record<EstadoSolicitud | "todas", number> = {
      todas: solicitudes.length,
      nuevo: 0,
      contactado: 0,
      convertido: 0,
      descartado: 0,
    };
    for (const solicitud of solicitudes) base[solicitud.estado] += 1;
    return base;
  }, [solicitudes]);

  const filtradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return solicitudes.filter((solicitud) => {
      if (filtro !== "todas" && solicitud.estado !== filtro) return false;
      if (!termino) return true;
      return (
        solicitud.nombre.toLowerCase().includes(termino) ||
        solicitud.negocioNombre.toLowerCase().includes(termino) ||
        solicitud.whatsapp.includes(termino)
      );
    });
  }, [solicitudes, busqueda, filtro]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Solicitudes"
        title="Solicitudes de acceso"
        subtitle="Leads del formulario “Empezá con tu boutique”. Se leen de la nube; esta pantalla no los modifica."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Actualizar
          </Button>
        }
      />

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Input
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              placeholder="Nombre, negocio o WhatsApp"
              aria-label="Buscar solicitud"
              className="pl-9"
              autoComplete="off"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrar solicitudes"
          >
            {(["todas", ...FILTROS] as const).map((valor) => {
              const activo = filtro === valor;
              return (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setFiltro(valor)}
                  className={cn(
                    "inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                    activo
                      ? "border-ink bg-ink text-paper"
                      : "border-line bg-surface text-ink-2 hover:bg-surface-2",
                  )}
                >
                  {valor === "todas" ? "Todas" : ETIQUETA_ESTADO[valor]}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular leading-none",
                      activo ? "bg-white/15 text-paper" : "bg-surface-2 text-ink-3",
                    )}
                  >
                    {conteos[valor]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {cargando && solicitudes.length === 0 ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <Card className="p-5 text-sm text-danger">{error}</Card>
      ) : solicitudes.length === 0 ? (
        <Card className="p-8 text-center">
          <Inbox className="mx-auto h-7 w-7 text-ink-3" aria-hidden="true" />
          <p className="mt-3 font-semibold text-ink">Todavía no hay solicitudes</p>
          <p className="mt-1 text-sm text-ink-2">
            Cuando alguien complete “Empezá con tu boutique”, aparece acá.
          </p>
        </Card>
      ) : filtradas.length === 0 ? (
        <Card className="p-8 text-center">
          <Search className="mx-auto h-7 w-7 text-ink-3" aria-hidden="true" />
          <p className="mt-3 font-semibold text-ink">Ninguna solicitud coincide</p>
          <p className="mt-1 text-sm text-ink-2">
            Probá con otro término o quitá los filtros.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setBusqueda("");
              setFiltro("todas");
            }}
            className="mt-4"
          >
            Limpiar filtros
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtradas.map((solicitud) => {
            const telefono = normalizarWhatsapp(solicitud.whatsapp);
            const rubro =
              ETIQUETA_RUBRO[solicitud.rubro] ?? solicitud.rubro;
            return (
              <Card key={solicitud.id} className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-3">
                      {solicitud.origen} · {rubro}
                      {solicitud.rubroDetalle
                        ? ` · ${solicitud.rubroDetalle}`
                        : ""}
                    </p>
                    <h2 className="mt-1 truncate font-display text-2xl text-ink">
                      {solicitud.negocioNombre}
                    </h2>
                    <p className="mt-1 truncate text-sm text-ink-2">
                      {solicitud.nombre} · {solicitud.whatsapp}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    {solicitud.vinculada ? (
                      <Badge tone="accent">Con cuenta</Badge>
                    ) : null}
                    <Badge tone={TONO_ESTADO[solicitud.estado]}>
                      {ETIQUETA_ESTADO[solicitud.estado]}
                    </Badge>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                      Equipo
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      {solicitud.equipo}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                      Cómo trabaja hoy
                    </p>
                    <p className="mt-1 text-sm text-ink-2">
                      {solicitud.trabajoActual.join(", ") || "—"}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <p className="text-xs text-ink-3">
                    {solicitud.creadoEn
                      ? `Recibida el ${formatDateShort(solicitud.creadoEn)}`
                      : "Sin fecha"}
                  </p>
                  <a
                    href={`https://wa.me/${telefono}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink-2 transition hover:bg-surface-2 hover:text-ink"
                  >
                    <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                    Escribir
                  </a>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
