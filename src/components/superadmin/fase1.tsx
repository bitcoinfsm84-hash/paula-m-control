"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Eye,
  LifeBuoy,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import { SectionHeading } from "@/components/ui/section";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";
import { Stat } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import type { AppNube } from "@/lib/appsNube";
import type { UsuarioNube } from "@/lib/usuariosNube";
import {
  ACCIONES_AUDITORIA,
  cerrarTodasLasSesiones,
  estadoSeguridad,
  etiquetaAccion,
  listarAuditoria,
  registrarEvento,
  verResumenCuenta,
  type EstadoSeguridad,
  type EventoAuditoria,
  type ResumenCuenta,
} from "@/lib/auditoriaNube";
import { iniciarImpersonacion } from "@/lib/impersonacionNube";

/** Tono del badge según la familia de la acción. */
function tonoAccion(accion: string): BadgeTone {
  if (accion.includes("baja") || accion.includes("pausada")) return "danger";
  if (accion.startsWith("cuenta_rol") || accion.startsWith("cuenta_app")) return "amber";
  if (accion.startsWith("soporte")) return "accent";
  return "neutral";
}

/** Resume el detalle JSON en una línea legible. */
function detalleCorto(detalle: Record<string, unknown>): string {
  const partes: string[] = [];

  for (const [clave, valor] of Object.entries(detalle ?? {})) {
    if (valor === null || valor === undefined || valor === "") continue;

    if (clave === "rol_anterior" || clave === "rol_nuevo") {
      partes.push(`rol ${String(valor)}`);
      continue;
    }
    if (clave === "app_anterior" || clave === "app_nueva") {
      partes.push(`app ${valor ? "asignada" : "quitada"}`);
      continue;
    }

    const texto = typeof valor === "object" ? JSON.stringify(valor) : String(valor);
    partes.push(`${clave}: ${texto}`);
  }

  return partes.join(" · ");
}

/* -------------------------------------------------------------------------- */
/* Auditoría                                                                  */
/* -------------------------------------------------------------------------- */

export function SeccionAuditoria({ apps }: { apps: AppNube[] }) {
  const { toast } = useToast();
  const [eventos, setEventos] = useState<EventoAuditoria[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [accion, setAccion] = useState("");
  const [texto, setTexto] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true);
    const resultado = await listarAuditoria({ accion, texto, limite: 150 });
    setCargando(false);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos leer la auditoría.");
      setEventos([]);
      return;
    }

    setError(null);
    setEventos(resultado.eventos);
  }, [accion, texto]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const nombreApp = (id: string | null): string | null => {
    if (!id) return null;
    return apps.find((app) => app.id === id)?.nombre ?? null;
  };

  return (
    <section className="space-y-4">
      <SectionHeading
        title="Auditoría"
        hint="Quién hizo qué. La escriben triggers del servidor: no se puede editar ni borrar desde la app."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Recargar
          </Button>
        }
      />

      <Card className="space-y-4 p-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select
            aria-label="Filtrar por acción"
            value={accion}
            onChange={(evento) => setAccion(evento.target.value)}
            className="sm:w-[220px]"
          >
            {ACCIONES_AUDITORIA.map((opcion) => (
              <option key={opcion.value || "todas"} value={opcion.value}>
                {opcion.label}
              </option>
            ))}
          </Select>

          <Input
            value={texto}
            onChange={(evento) => setTexto(evento.target.value)}
            placeholder="Buscar por email o acción"
            aria-label="Buscar en la auditoría"
            className="sm:flex-1"
          />
        </div>

        {error ? (
          <p className="rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : eventos === null ? (
          <p className="text-sm text-ink-2">Leyendo auditoría…</p>
        ) : eventos.length === 0 ? (
          <p className="text-sm text-ink-2">
            No hay eventos con ese filtro todavía.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {eventos.map((evento) => {
              const app = nombreApp(evento.app_id);

              return (
                <li key={evento.id} className="flex items-start gap-3 py-3">
                  <Activity
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-ink-3"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={tonoAccion(evento.accion)}>
                        {etiquetaAccion(evento.accion)}
                      </Badge>
                      <span className="text-sm text-ink-3">
                        {formatDateTime(evento.creado_en)}
                      </span>
                    </div>

                    <p className="mt-1 truncate text-sm text-ink">
                      <span className="font-medium">
                        {evento.actor_email ?? "sistema"}
                      </span>
                      {evento.entidad_email ? (
                        <>
                          {" → "}
                          <span className="font-medium">{evento.entidad_email}</span>
                        </>
                      ) : null}
                      {app ? <span className="text-ink-3"> ({app})</span> : null}
                    </p>

                    {detalleCorto(evento.detalle) ? (
                      <p className="mt-0.5 truncate text-sm text-ink-3">
                        {detalleCorto(evento.detalle)}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Soporte (solo lectura, auditado)                                           */
/* -------------------------------------------------------------------------- */

export function SeccionSoporte({ cuentas }: { cuentas: UsuarioNube[] }) {
  const { toast } = useToast();
  const [userId, setUserId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [resumen, setResumen] = useState<ResumenCuenta | null>(null);
  const [entrando, setEntrando] = useState(false);

  const ver = useCallback(async () => {
    if (!userId) {
      toast({ title: "Elegí una cuenta", tone: "error" });
      return;
    }
    if (motivo.trim().length < 3) {
      toast({
        title: "Motivo obligatorio",
        description: "Escribí por qué necesitás ver esta cuenta (queda auditado).",
        tone: "error",
      });
      return;
    }

    setCargando(true);
    const resultado = await verResumenCuenta(userId, motivo);
    setCargando(false);

    if (!resultado.ok || !resultado.resumen) {
      toast({
        title: "No pudimos ver la cuenta",
        description: resultado.error ?? "Probá de nuevo.",
        tone: "error",
      });
      return;
    }

    setResumen(resultado.resumen);
    toast({
      title: "Acceso registrado",
      description: "El motivo quedó guardado en la auditoría.",
      tone: "success",
    });
  }, [motivo, toast, userId]);

  /** Impersonación real: pide el link a la Edge Function y redirige. */
  const entrar = useCallback(async () => {
    if (!userId) {
      toast({ title: "Elegí una cuenta", tone: "error" });
      return;
    }
    if (motivo.trim().length < 3) {
      toast({
        title: "Motivo obligatorio",
        description:
          "La impersonación siempre pide motivo: queda registrada con tu email.",
        tone: "error",
      });
      return;
    }

    setEntrando(true);
    const cuenta = cuentas.find((item) => item.user_id === userId);
    const resultado = await iniciarImpersonacion(
      userId,
      motivo,
      cuenta?.email ?? undefined,
    );
    setEntrando(false);

    if (!resultado.ok || (!resultado.actionLink && !resultado.redirectTo)) {
      toast({
        title: "No pudimos entrar como esa cuenta",
        description: resultado.error ?? "Probá de nuevo.",
        tone: "error",
      });
      return;
    }

    // Guardamos la sesión propia antes de salir (lo hace iniciarImpersonacion).
    window.location.assign(resultado.actionLink ?? resultado.redirectTo ?? "/");
  }, [motivo, toast, userId]);

  return (
    <section className="space-y-4">
      <SectionHeading
        title="Soporte"
        hint="Resumen de solo lectura de una cuenta. Cada acceso pide motivo y queda auditado."
      />

      <Card className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cuenta" htmlFor="soporte-cuenta">
            <Select
              id="soporte-cuenta"
              value={userId}
              onChange={(evento) => setUserId(evento.target.value)}
            >
              <option value="">Elegí una cuenta</option>
              {cuentas.map((cuenta) => (
                <option key={cuenta.user_id} value={cuenta.user_id}>
                  {cuenta.email ?? cuenta.nombre ?? cuenta.user_id}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Motivo del acceso"
            htmlFor="soporte-motivo"
            hint="Ej. reclamo de un cobro que no aparece."
          >
            <Input
              id="soporte-motivo"
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value)}
              placeholder="Motivo (queda en auditoría)"
            />
          </Field>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => void ver()}
            loading={cargando}
            disabled={!userId}
            iconLeft={<Eye className="h-4 w-4" />}
          >
            Ver resumen de la cuenta
          </Button>

          <Button
            variant="outline"
            onClick={() => void entrar()}
            loading={entrando}
            disabled={!userId}
            iconLeft={<LifeBuoy className="h-4 w-4" />}
          >
            Entrar como esta cuenta (15 min)
          </Button>
        </div>

        <p className="text-sm text-ink-3">
          “Entrar como” abre una sesión real de esa cuenta por 15 minutos y queda
          auditada con tu email y el motivo. Arriba de la app vas a ver el aviso
          para salir.
        </p>

        {resumen ? (
          <div className="space-y-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">{resumen.rol ?? "sin rol"}</Badge>
              <span className="text-sm text-ink-2">
                {resumen.email ?? "sin email"}
                {resumen.negocio_nombre ? ` · ${resumen.negocio_nombre}` : ""}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              <Stat label="Clientes" value={resumen.clientes} />
              <Stat label="Productos" value={resumen.productos} />
              <Stat label="Ventas" value={resumen.ventas} />
              <Stat label="Cuotas" value={resumen.cuotas} />
              <Stat label="Pagos" value={resumen.pagos} />
              <Stat label="Cierres" value={resumen.cierres} />
            </div>

            <p className="text-sm text-ink-3">
              Solo lectura: desde acá no se pueden modificar datos de la cuenta.
            </p>
          </div>
        ) : null}
      </Card>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Seguridad de la sesión                                                     */
/* -------------------------------------------------------------------------- */

export function SeccionSeguridad() {
  const { toast } = useToast();
  const [estado, setEstado] = useState<EstadoSeguridad | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => {
    let activo = true;
    estadoSeguridad().then((siguiente) => {
      if (activo) setEstado(siguiente);
    });
    return () => {
      activo = false;
    };
  }, []);

  const cerrarTodo = useCallback(async () => {
    setCerrando(true);
    try {
      // Se anota antes: después del signOut global ya no hay sesión para escribir.
      await registrarEvento("sesiones_cerradas", {
        nivel_2fa: estado?.nivelActual ?? null,
      });
      const { ok, error } = await cerrarTodasLasSesiones();

      if (!ok) {
        toast({
          title: "No pudimos cerrar las sesiones",
          description: error ?? "Probá de nuevo.",
          tone: "error",
        });
        return;
      }

      window.location.href = "/login";
    } finally {
      setCerrando(false);
    }
  }, [estado, toast]);

  const conDosPasos = estado?.nivelSiguiente === "aal2" && estado?.nivelActual !== "aal2";

  return (
    <section className="space-y-4">
      <SectionHeading
        title="Seguridad"
        hint="Sesión del superadmin y segundo factor."
      />

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {estado === null ? (
            <Badge tone="neutral">Consultando…</Badge>
          ) : estado.nivelActual === "aal2" ? (
            <Badge tone="accent">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
              2FA activo
            </Badge>
          ) : (
            <Badge tone="amber">
              <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
              Sin segundo factor
            </Badge>
          )}
          <span className="text-sm text-ink-2">
            Nivel de la sesión: <code className="font-mono">{estado?.nivelActual ?? "—"}</code>
          </span>
        </div>

        <p className="text-sm text-ink-2">
          {conDosPasos
            ? "Tu cuenta tiene 2FA configurado pero esta sesión no lo verificó. Cerrá todas las sesiones y volvé a entrar para completarlo."
            : "Para exigir 2FA en el panel: activalo en Supabase (Authentication → Multi-Factor) y volvé a entrar; la app te va a pedir el código antes de dejarte operar."}
        </p>

        {confirmando ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" onClick={() => void cerrarTodo()} loading={cerrando}>
              Sí, cerrar en todos los dispositivos
            </Button>
            <Button variant="ghost" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            onClick={() => setConfirmando(true)}
            iconLeft={<LogOut className="h-4 w-4" />}
          >
            Cerrar todas mis sesiones
          </Button>
        )}
      </Card>
    </section>
  );
}
