"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Users } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAccesoSuperadmin, useAppsNube, useUsuariosNube } from "@/hooks/useUsuarios";
import { asignarAppAUsuario } from "@/lib/appsNube";
import { cambiarRolNube } from "@/lib/usuariosNube";
import type { RolUsuario } from "@/types/models";

const ROLES: Array<{ value: RolUsuario; label: string }> = [
  { value: "superadmin", label: "Superadmin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "Usuario" },
];

export default function CuentasPage() {
  const { toast } = useToast();
  const acceso = useAccesoSuperadmin();
  const habilitado = acceso.esSuperadmin === true;
  const cuentas = useUsuariosNube(habilitado);
  const apps = useAppsNube(habilitado);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cuentas.resultado && !cuentas.resultado.ok) {
      setError(cuentas.resultado.error ?? "No pudimos leer las cuentas.");
    } else {
      setError(null);
    }
  }, [cuentas.resultado]);

  const lista = cuentas.resultado?.usuarios ?? [];

  const cambiarRol = async (userId: string, rol: RolUsuario) => {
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
        subtitle="Usuarios globales, rol de plataforma y app asignada."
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

      {error ? (
        <Card className="p-5 text-sm text-danger">{error}</Card>
      ) : cuentas.cargando && lista.length === 0 ? (
        <ListSkeleton rows={5} />
      ) : lista.length === 0 ? (
        <Card className="p-8 text-center">
          <Users aria-hidden="true" className="mx-auto h-7 w-7 text-ink-3" />
          <p className="mt-3 font-semibold text-ink">Sin cuentas para mostrar</p>
          <p className="mt-1 text-sm text-ink-2">
            Cuando haya usuarios registrados van a aparecer acá.
          </p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line bg-surface-2/60 text-[10px] uppercase tracking-[0.12em] text-ink-3">
              <tr>
                <th className="px-4 py-3 font-semibold">Cuenta</th>
                <th className="px-4 py-3 font-semibold">Negocio</th>
                <th className="px-4 py-3 font-semibold">Rol</th>
                <th className="px-4 py-3 font-semibold">App</th>
                <th className="px-4 py-3 text-right font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lista.map((cuenta) => (
                <tr key={cuenta.user_id} className="align-middle">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink">
                      {cuenta.nombre ?? "Sin nombre"}
                    </p>
                    <p className="text-xs text-ink-2">{cuenta.email ?? "Sin email"}</p>
                  </td>
                  <td className="px-4 py-3 text-ink-2">
                    {cuenta.negocio_nombre ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={cuenta.rol}
                      disabled={ocupada === cuenta.user_id}
                      onChange={(event) =>
                        void cambiarRol(cuenta.user_id, event.target.value as RolUsuario)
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
                    <Badge tone={cuenta.rol === "superadmin" ? "accent" : "neutral"}>
                      {cuenta.rol === "superadmin" ? "Superadmin" : "Cuenta"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
