"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Crown,
  ExternalLink,
  RefreshCw,
  Search,
  Store,
  Users,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { useAccesoSuperadmin, useAppsNube, useUsuariosNube } from "@/hooks/useUsuarios";
import { asignarAppAUsuario } from "@/lib/appsNube";
import { formatDateShort } from "@/lib/format";
import { listarNegociosAdmin } from "@/lib/suscripcionNube";
import { cambiarRolNube } from "@/lib/usuariosNube";
import type { UsuarioNube } from "@/lib/usuariosNube";
import type { RolUsuario } from "@/types/models";

/** Negocio y licencia Founder asociados a una cuenta. */
interface NegocioCuenta {
  negocioId: string;
  slug: string | null;
  nombre: string;
  esFounder: boolean;
  fecha: string | null;
  motivo: string | null;
}

type FiltroCuentas = "todas" | "founder" | "superadmin" | "admin" | "user";

const ROLES: Array<{ value: RolUsuario; label: string }> = [
  { value: "superadmin", label: "Superadmin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "Usuario" },
];

const FILTROS: Array<{ value: FiltroCuentas; label: string }> = [
  { value: "todas", label: "Todas" },
  { value: "founder", label: "Founder" },
  { value: "superadmin", label: "Superadmin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "Usuario" },
];

function claveUsuario(userId: string | null | undefined): string | null {
  const id = userId?.trim();
  return id ? `u:${id}` : null;
}

function claveEmail(email: string | null | undefined): string | null {
  const normalizado = email?.trim().toLowerCase();
  return normalizado ? `e:${normalizado}` : null;
}

export default function CuentasPage() {
  const { toast } = useToast();
  const acceso = useAccesoSuperadmin();
  const accesoActual = useAcceso();
  const habilitado = acceso.esSuperadmin === true;
  const cuentas = useUsuariosNube(habilitado);
  const apps = useAppsNube(habilitado);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [descensoPropio, setDescensoPropio] = useState<{
    cuenta: UsuarioNube;
    rol: RolUsuario;
  } | null>(null);
  const [negociosCuenta, setNegociosCuenta] = useState<
    Record<string, NegocioCuenta>
  >({});
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroCuentas>("todas");

  // Las cuentas viven en `public.usuarios` y no traen la suscripción.
  // Cruzamos por user_id (preferido) y por email (fallback histórico).
  useEffect(() => {
    if (!habilitado) {
      setNegociosCuenta({});
      return;
    }

    let activo = true;
    void (async () => {
      const resultado = await listarNegociosAdmin();
      if (!activo || !resultado.ok) return;

      const mapa: Record<string, NegocioCuenta> = {};
      for (const negocio of resultado.negocios) {
        const info: NegocioCuenta = {
          negocioId: negocio.id,
          slug: negocio.slug,
          nombre: negocio.nombreNegocio,
          esFounder: negocio.suscripcion.esLifetime === true,
          fecha: negocio.suscripcion.lifetimeOtorgadoEn,
          motivo: negocio.suscripcion.lifetimeMotivo,
        };
        const porUsuario = claveUsuario(negocio.dueno.userId);
        if (porUsuario) mapa[porUsuario] = info;
        const porEmail = claveEmail(negocio.dueno.email);
        if (porEmail) mapa[porEmail] = info;
      }
      setNegociosCuenta(mapa);
    })();

    return () => {
      activo = false;
    };
  }, [habilitado]);

  useEffect(() => {
    if (cuentas.resultado && !cuentas.resultado.ok) {
      setError(cuentas.resultado.error ?? "No pudimos leer las cuentas.");
    } else {
      setError(null);
    }
  }, [cuentas.resultado]);

  const lista = cuentas.resultado?.usuarios ?? [];

  const negocioDe = (cuenta: UsuarioNube): NegocioCuenta | undefined => {
    const porUsuario = claveUsuario(cuenta.user_id);
    if (porUsuario && negociosCuenta[porUsuario]) {
      return negociosCuenta[porUsuario];
    }
    const porEmail = claveEmail(cuenta.email);
    return porEmail ? negociosCuenta[porEmail] : undefined;
  };

  const listaFiltrada = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return lista.filter((cuenta) => {
      const negocio = negocioDe(cuenta);
      const coincideFiltro =
        filtro === "todas" ||
        (filtro === "founder"
          ? negocio?.esFounder === true
          : cuenta.rol === filtro);
      if (!coincideFiltro) return false;
      if (!termino) return true;
      const texto = [
        cuenta.nombre,
        cuenta.email,
        cuenta.negocio_nombre,
        negocio?.nombre,
        negocio?.slug,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return texto.includes(termino);
    });
    // negocioDe depende de negociosCuenta; incluirlo mantiene el filtro vivo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, busqueda, filtro, negociosCuenta]);

  const esCuentaPropia = (cuenta: UsuarioNube): boolean => {
    const userId = accesoActual.userId?.trim();
    if (userId && cuenta.user_id === userId) return true;

    const email = accesoActual.acceso?.email?.trim().toLowerCase();
    return Boolean(
      email && cuenta.email?.trim().toLowerCase() === email,
    );
  };

  const ejecutarCambioRol = async (userId: string, rol: RolUsuario) => {
    setOcupada(userId);
    const resultado = await cambiarRolNube(userId, rol);
    setOcupada(null);
    if (!resultado.ok) {
      toast({ title: "No pudimos cambiar el rol", description: resultado.error, tone: "error" });
      return;
    }
    toast({ title: "Rol actualizado", tone: "success" });
    await cuentas.recargar();
  };

  const pedirCambioRol = (cuenta: UsuarioNube, rol: RolUsuario) => {
    // Bajar el rol de la propia cuenta deja el panel sin superadmin y no hay
    // forma de volver a entrar desde la UI: pedimos confirmación explícita.
    if (rol !== "superadmin" && esCuentaPropia(cuenta)) {
      setDescensoPropio({ cuenta, rol });
      return;
    }
    void ejecutarCambioRol(cuenta.user_id, rol);
  };

  const cambiarApp = async (userId: string, appId: string) => {
    setOcupada(userId);
    const resultado = await asignarAppAUsuario(userId, appId || null);
    setOcupada(null);
    if (!resultado.ok) {
      toast({ title: "No pudimos asignar la app", description: resultado.error, tone: "error" });
      return;
    }
    toast({ title: "App actualizada", tone: "success" });
    await cuentas.recargar();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Cuentas"
        title="Cuentas"
        subtitle="Usuarios globales, rol de plataforma, negocio asociado y app asignada."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cuentas.recargar()}
            loading={cuentas.cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Actualizar
          </Button>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative min-w-0 flex-1 md:max-w-md">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
            />
            <Input
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              placeholder="Buscar por nombre, email o negocio…"
              aria-label="Buscar cuentas"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map((opcion) => (
              <Button
                key={opcion.value}
                type="button"
                size="sm"
                variant={filtro === opcion.value ? "primary" : "outline"}
                onClick={() => setFiltro(opcion.value)}
                aria-pressed={filtro === opcion.value}
              >
                {opcion.label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="p-5 text-sm text-danger">{error}</Card>
      ) : cuentas.cargando && lista.length === 0 ? (
        <ListSkeleton rows={5} />
      ) : listaFiltrada.length === 0 ? (
        <Card className="p-8 text-center">
          <Users aria-hidden="true" className="mx-auto h-7 w-7 text-ink-3" />
          <p className="mt-3 font-semibold text-ink">Sin cuentas para mostrar</p>
          <p className="mt-1 text-sm text-ink-2">
            {busqueda || filtro !== "todas"
              ? "Probá con otra búsqueda o quitá el filtro."
              : "Cuando haya usuarios registrados van a aparecer acá."}
          </p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-line bg-surface-2/60 text-[10px] uppercase tracking-[0.12em] text-ink-3">
              <tr>
                <th className="px-4 py-3 font-semibold">Cuenta</th>
                <th className="px-4 py-3 font-semibold">Negocio</th>
                <th className="px-4 py-3 font-semibold">Rol</th>
                <th className="px-4 py-3 font-semibold">App</th>
                <th className="px-4 py-3 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {listaFiltrada.map((cuenta) => {
                const negocio = negocioDe(cuenta);
                return (
                  <tr key={cuenta.user_id} className="align-middle">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">
                        {cuenta.nombre ?? "Sin nombre"}
                      </p>
                      <p className="text-xs text-ink-2">
                        {cuenta.email ?? "Sin email"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-ink-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {negocio ? (
                          <Link
                            href={`/superadmin/negocios/${negocio.negocioId}`}
                            className="focus-ring inline-flex max-w-[220px] items-center gap-1.5 truncate font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
                            aria-label={`Ver negocio ${negocio.nombre}`}
                          >
                            <Store className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                            {negocio.nombre}
                          </Link>
                        ) : (
                          <span className="truncate">
                            {cuenta.negocio_nombre ?? "—"}
                          </span>
                        )}
                        {negocio?.esFounder ? (
                          <Badge
                            tone="amber"
                            className="border border-amber/40"
                            title={
                              negocio.fecha
                                ? `Licencia Founder desde el ${formatDateShort(negocio.fecha)}${
                                    negocio.motivo ? ` · ${negocio.motivo}` : ""
                                  }`
                                : "Licencia Founder de por vida"
                            }
                          >
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Founder
                          </Badge>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={cuenta.rol}
                        disabled={ocupada === cuenta.user_id}
                        onChange={(event) =>
                          pedirCambioRol(
                            cuenta,
                            event.target.value as RolUsuario,
                          )
                        }
                        aria-label={`Rol de ${cuenta.email ?? cuenta.user_id}`}
                        className="focus-ring h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink"
                      >
                        {ROLES.map((rol) => (
                          <option key={rol.value} value={rol.value}>
                            {rol.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={cuenta.app_id ?? ""}
                        disabled={ocupada === cuenta.user_id}
                        onChange={(event) =>
                          void cambiarApp(cuenta.user_id, event.target.value)
                        }
                        aria-label={`App de ${cuenta.email ?? cuenta.user_id}`}
                        className="focus-ring h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink"
                      >
                        <option value="">Sin app</option>
                        {(apps.resultado?.apps ?? []).map((app) => (
                          <option key={app.id} value={app.id}>
                            {app.nombre}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Badge tone={cuenta.rol === "superadmin" ? "accent" : "neutral"}>
                          {cuenta.rol === "superadmin" ? "Superadmin" : "Cuenta"}
                        </Badge>
                        {negocio ? (
                          <Link
                            href={`/superadmin/negocios/${negocio.negocioId}`}
                            className="focus-ring inline-flex min-h-9 items-center gap-1 rounded-md border border-line px-2.5 text-xs font-semibold text-ink-2 hover:bg-surface-2"
                          >
                            Gestionar
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <ConfirmDialog
        open={descensoPropio !== null}
        title="¿Cambiar tu propio rol?"
        description={
          descensoPropio
            ? `Vas a pasar tu cuenta (${descensoPropio.cuenta.email ?? descensoPropio.cuenta.user_id}) de superadmin a ${descensoPropio.rol}. Perderás acceso al panel y no vas a poder restaurarlo desde la app.`
            : ""
        }
        confirmLabel="Sí, cambiarme el rol"
        cancelLabel="Cancelar"
        tone="danger"
        loading={descensoPropio ? ocupada === descensoPropio.cuenta.user_id : false}
        onConfirm={() => {
          if (!descensoPropio) return;
          const objetivo = descensoPropio;
          setDescensoPropio(null);
          void ejecutarCambioRol(objetivo.cuenta.user_id, objetivo.rol);
        }}
        onClose={() => setDescensoPropio(null)}
      />
    </div>
  );
}
