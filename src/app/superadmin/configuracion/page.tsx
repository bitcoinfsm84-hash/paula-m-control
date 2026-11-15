"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  Copy,
  Crown,
  Download,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  LogIn,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { SectionHeading } from "@/components/ui/section";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { SinPermiso } from "@/components/auth/SinPermiso";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";
import { Stat } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import type { RolUsuario, Usuario } from "@/types/models";
import {
  USUARIO_SUPERADMIN_DEMO,
  activarUsuario,
  actualizarUsuario,
  crearUsuario,
  eliminarUsuario,
  sembrarUsuariosDemo,
  useAccesoSuperadmin,
  useAppsNube,
  useUsuarioActivo,
  useUsuarios,
  useUsuariosNube,
  type UsuarioInput,
} from "@/hooks/useUsuarios";
import { cambiarRolNube, reclamarSuperadmin } from "@/lib/usuariosNube";
import {
  asignarAppAUsuario,
  cambiarActivoAppNube,
  crearAppNube,
} from "@/lib/appsNube";
import {
  getSupabaseClient,
  iniciarSesionConGoogle,
} from "@/lib/supabase/client";
import {
  SeccionAuditoria,
  SeccionSeguridad,
  SeccionSoporte,
} from "@/components/superadmin/fase1";
import { SuscripcionesPanel } from "@/components/superadmin/suscripciones-panel";
import {
  resumirVerificacion,
  verificarFunciones,
  type ResultadoChequeo,
} from "@/lib/verificacion";

const ROLES: ReadonlyArray<{ value: RolUsuario; label: string }> = [
  { value: "superadmin", label: "Superadmin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "Usuario" },
];

function tonoRol(rol: RolUsuario): BadgeTone {
  if (rol === "superadmin") return "accent";
  if (rol === "admin") return "amber";
  return "neutral";
}

function etiquetaRol(rol: RolUsuario): string {
  return ROLES.find((opcion) => opcion.value === rol)?.label ?? "Usuario";
}

const FORM_VACIO: UsuarioInput = {
  email: "",
  nombre: "",
  negocio_nombre: "",
  telefono: "",
  rol: "user",
};

function SuperadminContenido() {
  const { toast } = useToast();
  const usuarios = useUsuarios();
  const activo = useUsuarioActivo();
  const acceso = useAccesoSuperadmin();
  const esSuperadmin = acceso.esSuperadmin;

  const [formulario, setFormulario] = useState<UsuarioInput>(FORM_VACIO);
  const [creando, setCreando] = useState(false);
  const [sembrando, setSembrando] = useState(false);
  const [aBorrar, setABorrar] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [resultados, setResultados] = useState<ResultadoChequeo[] | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [reclamando, setReclamando] = useState(false);
  const [faltantesBase, setFaltantesBase] = useState<string[] | null>(null);

  const lista = useMemo(() => usuarios ?? [], [usuarios]);
  const nube = useUsuariosNube(acceso.fuente === "nube");
  const cuentasNube = nube.resultado?.usuarios ?? [];
  const apps = useAppsNube(acceso.fuente === "nube");
  const listaApps = apps.resultado?.apps ?? [];

  const [nuevaApp, setNuevaApp] = useState("");
  const [creandoApp, setCreandoApp] = useState(false);
  const [entrandoGoogle, setEntrandoGoogle] = useState(false);
  const resumen = useMemo(
    () => ({
      total: lista.length,
      superadmins: lista.filter((u) => u.rol === "superadmin").length,
      admins: lista.filter((u) => u.rol === "admin").length,
      comunes: lista.filter((u) => u.rol === "user").length,
    }),
    [lista],
  );

  const resumenChequeos = resultados ? resumirVerificacion(resultados) : null;

  const emailCuenta =
    acceso.remoto?.email ?? acceso.remoto?.rol?.email ?? null;

  const sqlPromover = useMemo(() => {
    const email = (emailCuenta ?? "TU-CORREO@gmail.com").replace(/'/g, "''");
    return [
      "insert into public.usuarios (user_id, email, nombre, rol)",
      "select id, email, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'), 'superadmin'",
      "from auth.users",
      `where email = '${email}'`,
      "on conflict (user_id) do update set rol = 'superadmin';",
      "",
      "select user_id, email, rol from public.usuarios order by creado_en;",
    ].join("\n");
  }, [emailCuenta]);

  const copiarSql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(sqlPromover);
      setCopiado(true);
      toast({
        title: "SQL copiado",
        description: "Pegalo en Supabase → SQL Editor y tocá Run.",
        tone: "success",
      });
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      toast({
        title: "No pudimos copiar",
        description: "Seleccioná el texto del recuadro y copialo a mano.",
        tone: "error",
      });
    }
  }, [sqlPromover, toast]);

  const reclamarAcceso = useCallback(async () => {
    setReclamando(true);
    try {
      const resultado = await reclamarSuperadmin();

      if (resultado.ok) {
        toast({
          title: "Acceso reclamado",
          description: "Ya tenés rol superadmin. Actualizando el panel…",
          tone: "success",
        });
        await acceso.refrescar();
        return;
      }

      if (resultado.motivo === "ya_existe_superadmin") {
        toast({
          title: "Ya existe un superadmin",
          description:
            "Entrá con esa cuenta o usá el SQL de abajo para asignarte el rol.",
          tone: "error",
        });
        return;
      }

      toast({
        title: "No pudimos reclamar el acceso",
        description:
          resultado.error ??
          "Falta aplicar el script de reparación en Supabase. Usá el SQL de abajo.",
        tone: "error",
      });
    } catch (error) {
      toast({
        title: "No pudimos reclamar el acceso",
        description:
          error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setReclamando(false);
    }
  }, [acceso.refrescar, toast]);

  // Detecta tablas del panel que todavía no existen en la base (auditoría /
  // impersonaciones). Se muestra un cartel con el script de reparación.
  useEffect(() => {
    if (esSuperadmin !== true) return;

    const cliente = getSupabaseClient();
    if (!cliente) return;

    let activo = true;
    const tablas = ["audit_log", "impersonaciones"] as const;

    Promise.all(
      tablas.map((tabla) => cliente.from(tabla).select("id").limit(1)),
    )
      .then((resultadosConsulta) => {
        if (!activo) return;
        setFaltantesBase(
          tablas.filter((_, indice) => Boolean(resultadosConsulta[indice]?.error)),
        );
      })
      .catch(() => {
        if (activo) setFaltantesBase(null);
      });

    return () => {
      activo = false;
    };
  }, [esSuperadmin]);

  const activarDemo = useCallback(async () => {
    setSembrando(true);
    try {
      const { creados } = await sembrarUsuariosDemo();
      await activarUsuario(USUARIO_SUPERADMIN_DEMO.id);
      toast({
        title: "Modo superadmin activado",
        description:
          creados > 0
            ? `Se crearon ${creados} usuario(s) de prueba.`
            : "Los usuarios de prueba ya existían.",
        tone: "success",
      });
    } catch (error) {
      toast({
        title: "No pudimos activar el modo superadmin",
        description:
          error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setSembrando(false);
    }
  }, [toast]);

  const enviarFormulario = useCallback(
    async (evento: React.FormEvent<HTMLFormElement>) => {
      evento.preventDefault();

      if (!formulario.email.trim() && !formulario.nombre.trim()) {
        toast({
          title: "Falta un dato",
          description: "Cargá al menos un nombre o un email para la cuenta.",
          tone: "error",
        });
        return;
      }

      setCreando(true);
      try {
        await crearUsuario(formulario);
        setFormulario(FORM_VACIO);
        toast({ title: "Cuenta creada", tone: "success" });
      } catch (error) {
        toast({
          title: "No pudimos crear la cuenta",
          description:
            error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
          tone: "error",
        });
      } finally {
        setCreando(false);
      }
    },
    [formulario, toast],
  );

  const cambiarRol = useCallback(
    async (usuario: Usuario, rol: RolUsuario) => {
      if (usuario.rol === rol) return;
      try {
        await actualizarUsuario(usuario.id, { rol });
        toast({
          title: "Rol actualizado",
          description: `${usuario.nombre ?? usuario.email ?? "Cuenta"} ahora es ${etiquetaRol(rol)}.`,
          tone: "success",
        });
      } catch (error) {
        toast({
          title: "No pudimos cambiar el rol",
          description:
            error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
          tone: "error",
        });
      }
    },
    [toast],
  );

  const usarCuenta = useCallback(
    async (usuario: Usuario) => {
      const listo = await activarUsuario(usuario.id);
      toast({
        title: listo ? "Cuenta activa" : "No encontramos la cuenta",
        description: listo
          ? `Ahora estás operando como ${usuario.nombre ?? usuario.email ?? "esta cuenta"}.`
          : undefined,
        tone: listo ? "success" : "error",
      });
    },
    [toast],
  );

  /** Cambia el rol de una cuenta real en Supabase (requiere ser superadmin). */
  const cambiarRolEnNube = useCallback(
    async (userId: string, email: string | null, rol: RolUsuario) => {
      const { ok, error } = await cambiarRolNube(userId, rol);

      if (!ok) {
        toast({
          title: "Supabase rechazó el cambio",
          description: error ?? "Revisá las políticas de la tabla usuarios.",
          tone: "error",
        });
        return;
      }

      toast({
        title: "Rol actualizado en la nube",
        description: `${email ?? "La cuenta"} ahora es ${etiquetaRol(rol)}.`,
        tone: "success",
      });

      await nube.recargar();
      // Si me cambié el rol a mí mismo, el panel tiene que releer el suyo.
      await acceso.refrescar();
    },
    [acceso, nube, toast],
  );

  /** Ingreso con Google desde el propio panel (vuelve a /superadmin). */
  const entrarConGoogle = useCallback(async () => {
    setEntrandoGoogle(true);
    try {
      const { ok, error } = await iniciarSesionConGoogle("/superadmin");
      if (!ok) {
        toast({
          title: "No pudimos entrar con Google",
          description: error ?? "Revisá la configuración del proveedor.",
          tone: "error",
        });
      }
      // Si salió bien, el navegador ya se fue a Google.
    } finally {
      setEntrandoGoogle(false);
    }
  }, [toast]);

  const crearApp = useCallback(
    async (evento: React.FormEvent<HTMLFormElement>) => {
      evento.preventDefault();
      if (!nuevaApp.trim()) return;

      setCreandoApp(true);
      try {
        const { ok, error } = await crearAppNube(nuevaApp);
        if (!ok) {
          toast({
            title: "No pudimos crear la app",
            description: error ?? "Probá con otro nombre.",
            tone: "error",
          });
          return;
        }

        setNuevaApp("");
        await apps.recargar();
        toast({ title: "App creada", tone: "success" });
      } finally {
        setCreandoApp(false);
      }
    },
    [apps, nuevaApp, toast],
  );

  const alternarApp = useCallback(
    async (id: string, activo: boolean) => {
      const { ok, error } = await cambiarActivoAppNube(id, activo);
      if (!ok) {
        toast({
          title: "No pudimos actualizar la app",
          description: error ?? "Probá de nuevo.",
          tone: "error",
        });
        return;
      }
      await apps.recargar();
    },
    [apps, toast],
  );

  const asignarApp = useCallback(
    async (userId: string, email: string | null, appId: string | null) => {
      const { ok, error } = await asignarAppAUsuario(userId, appId);
      if (!ok) {
        toast({
          title: "No pudimos asignar la app",
          description: error ?? "Probá de nuevo.",
          tone: "error",
        });
        return;
      }

      await nube.recargar();
      toast({
        title: appId ? "App asignada" : "App quitada",
        description: email ?? "La cuenta",
        tone: "success",
      });
    },
    [nube, toast],
  );

  const borrarCuenta = useCallback(
    async (usuario: Usuario) => {
      if (usuario.id === USUARIO_SUPERADMIN_DEMO.id) {
        toast({
          title: "No se puede borrar",
          description: "El superadmin de prueba es la llave de respaldo del panel.",
          tone: "error",
        });
        return;
      }

      try {
        await eliminarUsuario(usuario.id);
        setABorrar(null);
        toast({ title: "Cuenta eliminada", tone: "success" });
      } catch (error) {
        toast({
          title: "No pudimos eliminar la cuenta",
          description:
            error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
          tone: "error",
        });
      }
    },
    [toast],
  );

  const revisarTodo = useCallback(async () => {
    setVerificando(true);
    try {
      const chequeos = await verificarFunciones();
      setResultados(chequeos);
      const { fallos } = resumirVerificacion(chequeos);
      toast({
        title: fallos === 0 ? "Todo funciona" : `${fallos} chequeo(s) con problemas`,
        description:
          fallos === 0
            ? "Se revisaron todos los módulos de la libreta."
            : "Mirá el detalle abajo para ver qué falló.",
        tone: fallos === 0 ? "success" : "error",
      });
    } catch (error) {
      toast({
        title: "La verificación no terminó",
        description:
          error instanceof Error ? error.message : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setVerificando(false);
    }
  }, [toast]);

  /* ---------------------------------------------------------------- gate */
  if (esSuperadmin === undefined) {
    return (
      <div className="space-y-6">
        <PageHeader
          backHref="/superadmin/overview"
          eyebrow="Gestión"
          title="Configuración"
          subtitle="Este panel administra las cuentas y los roles de la app."
        />
        <Card className="p-6">
          <p className="text-sm text-ink-2">Abriendo la libreta de cuentas…</p>
        </Card>
      </div>
    );
  }

  if (esSuperadmin === false) {
    // Con sesión activa el rol lo manda Supabase: activar el demo local no sirve.
    const conSesion = acceso.fuente === "nube";
    const falloRemoto = acceso.remoto?.estado === "error";
    const sinFila = acceso.remoto?.estado === "sin-fila";

    return (
      <div className="space-y-6">
        <PageHeader
          backHref="/superadmin/overview"
          eyebrow="Gestión"
          title="Configuración"
          subtitle="Este panel administra las cuentas y los roles de la app."
        />

        <Card className="space-y-4 p-6">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
              <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-h2 text-ink">
                {falloRemoto
                  ? "No pudimos verificar tu rol"
                  : "Necesitás permisos de superadmin"}
              </h2>
              {falloRemoto ? (
                <p className="mt-1 max-w-prose text-sm text-ink-2">
                  Falló la consulta a Supabase
                  {acceso.remoto?.error ? ` (${acceso.remoto.error})` : ""}. Por
                  seguridad el panel queda cerrado: reintentá con conexión.
                </p>
              ) : conSesion ? (
                <p className="mt-1 max-w-prose text-sm text-ink-2">
                  {acceso.cuenta ? `La cuenta ${acceso.cuenta}` : "Tu cuenta"} inició
                  sesión pero{" "}
                  {sinFila
                    ? "no tiene fila en public.usuarios"
                    : `su rol en la nube es ${acceso.rol ? etiquetaRol(acceso.rol) : "sin asignar"}`}
                  . Pedile a un superadmin que te lo cambie en{" "}
                  <code className="font-mono">public.usuarios</code>, o corré el UPDATE
                  desde el SQL Editor de Supabase.
                </p>
              ) : (
                <p className="mt-1 max-w-prose text-sm text-ink-2">
                  La cuenta activa
                  {activo ? ` (${activo.nombre ?? activo.email ?? activo.id})` : ""} no
                  tiene rol superadmin. Podés activar el usuario de prueba para entrar
                  al panel sin tocar datos reales.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {conSesion ? (
              <Button
                variant="outline"
                onClick={() => void acceso.refrescar()}
                loading={acceso.refrescando}
                iconLeft={<RefreshCw className="h-4 w-4" />}
              >
                Volver a leer mi rol
              </Button>
            ) : (
              <Button
                onClick={activarDemo}
                loading={sembrando}
                iconLeft={<FlaskConical className="h-4 w-4" />}
              >
                Activar superadmin de prueba
              </Button>
            )}
            <Button variant="outline" onClick={revisarTodo} loading={verificando}>
              Revisar funciones
            </Button>
          </div>
        </Card>

        {conSesion && !falloRemoto ? (
          <Card className="space-y-5 p-6">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-md bg-amber-soft text-amber">
                <KeyRound aria-hidden="true" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-h2 text-ink">Recuperar acceso de superadmin</h2>
                <p className="mt-1 max-w-prose text-sm text-ink-2">
                  Por seguridad, la app no puede autoasignarse el rol: la política
                  RLS solo deja que un superadmin lo cambie. Para la primera
                  cuenta hay dos caminos.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  1. Opción rápida: ejecutá este SQL en Supabase
                </p>
                <p className="mt-1 text-sm text-ink-2">
                  Supabase → SQL Editor → New query → pegá y tocá Run. Después
                  volvé acá y tocá “Volver a leer mi rol”.
                  {emailCuenta ? (
                    <>
                      {" "}
                      El SQL ya está preparado para{" "}
                      <span className="font-medium text-ink">{emailCuenta}</span>.
                    </>
                  ) : null}
                </p>
              </div>

              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface-2 p-3 text-xs leading-relaxed text-ink-2">
                {sqlPromover}
              </pre>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copiarSql()}
                  iconLeft={<Copy className="h-4 w-4" />}
                >
                  {copiado ? "SQL copiado" : "Copiar SQL"}
                </Button>
                <Link
                  href="/sql/reparar-superadmin.sql"
                  download
                  className={buttonVariants({ variant: "outline" })}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Descargar reparación
                </Link>
              </div>
            </div>

            <hr className="rule" />

            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  2. Si ya aplicaste el script de reparación
                </p>
                <p className="mt-1 text-sm text-ink-2">
                  Reclamá el rol desde acá. Solo funciona si todavía no existe
                  ningún otro superadmin en la base.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => void reclamarAcceso()}
                loading={reclamando}
                disabled={reclamando}
                iconLeft={<KeyRound className="h-4 w-4" />}
              >
                Reclamar superadmin
              </Button>
            </div>

            <p className="rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-ink-2">
              <span className="font-semibold text-ink">
                ¿El panel aparece incompleto?
              </span>{" "}
              La auditoría y el soporte necesitan las tablas{" "}
              <code className="font-mono">audit_log</code> e{" "}
              <code className="font-mono">impersonaciones</code>. El botón
              “Descargar reparación” trae el script que las crea sin borrar datos.
            </p>
          </Card>
        ) : null}
      </div>
    );
  }

  /* --------------------------------------------------------------- panel */
  return (
    <div className="space-y-8">
      <PageHeader
        backHref="/superadmin/overview"
        eyebrow="Gestión"
        title="Configuración"
        subtitle="Herramientas internas: verificación, cuentas, soporte, auditoría y seguridad."
        action={
          <Badge tone="accent" className="max-w-full shrink-0">
            <Crown aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="truncate">
              {acceso.cuenta ?? activo?.nombre ?? "Superadmin"}
            </span>
          </Badge>
        }
      />

      {faltantesBase && faltantesBase.length > 0 ? (
        <Card className="border-amber/40 bg-amber-soft/40">
          <div className="space-y-3 p-4 md:p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber">
              <CircleAlert className="h-4 w-4" aria-hidden="true" />
              Faltan tablas para el panel completo
            </p>
            <p className="text-sm text-ink-2">
              La base no tiene: {faltantesBase.join(", ")}. Ejecutá el script de
              reparación en Supabase → SQL Editor y recargá esta página. Crea las
              tablas sin borrar datos.
            </p>
            <Link
              href="/sql/reparar-superadmin.sql"
              download
              className={buttonVariants({ variant: "outline" })}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Descargar script de reparación
            </Link>
          </div>
        </Card>
      ) : null}

      {/* Resumen */}
      <Card className="grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4">
        <Stat label="Cuentas" value={resumen.total} icon={Users} />
        <Stat label="Superadmin" value={resumen.superadmins} tone="accent" icon={Crown} />
        <Stat label="Admin" value={resumen.admins} tone="amber" icon={ShieldCheck} />
        <Stat label="Usuario" value={resumen.comunes} icon={UserRound} />
      </Card>

      {/* Cuenta de la nube: de dónde sale el rol que habilita este panel */}
      <section className="space-y-4">
        <SectionHeading
          title="Tu cuenta"
          hint="El rol real se lee de Supabase al iniciar sesión."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void acceso.refrescar()}
              loading={acceso.refrescando}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Actualizar rol
            </Button>
          }
        />

        <Card className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={acceso.fuente === "nube" ? "accent" : "neutral"}>
              {acceso.fuente === "nube" ? "Rol en la nube" : "Modo local"}
            </Badge>
            {acceso.rol ? (
              <Badge tone={tonoRol(acceso.rol)}>{etiquetaRol(acceso.rol)}</Badge>
            ) : null}
            {acceso.fuente === "nube" && acceso.remoto?.rol?.consultado_en ? (
              <span className="text-sm text-ink-3">
                leído {formatDateTime(acceso.remoto.rol.consultado_en)}
              </span>
            ) : null}
          </div>

          <p className="text-sm text-ink-2">
            {acceso.remoto?.estado === "ok" && acceso.cuenta
              ? `Sesión activa: ${acceso.cuenta}. El rol que ves viene de la tabla usuarios de Supabase.`
              : acceso.remoto?.estado === "sin-sesion"
                ? "No hay sesión de Supabase: estás operando con las cuentas locales de este dispositivo."
                : acceso.remoto?.estado === "sin-fila"
                  ? "Tu cuenta inició sesión pero no tiene fila en public.usuarios, así que no tiene rol asignado."
                  : acceso.remoto?.estado === "sin-configurar"
                    ? "Supabase no está configurado: todo se resuelve con las cuentas locales."
                    : acceso.remoto?.estado === "error"
                      ? `No pudimos leer el rol en la nube: ${acceso.remoto.error ?? "error de red"}.`
                      : "Consultando tu rol en la nube…"}
          </p>

          {acceso.remoto?.estado === "sin-fila" ? (
            <p className="rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-ink-2">
              Para habilitarlo, corré en el SQL Editor de Supabase el INSERT que
              asigna rol <code className="font-mono">superadmin</code> a tu email en{" "}
              <code className="font-mono">public.usuarios</code>.
            </p>
          ) : null}

          {acceso.remoto?.estado === "sin-sesion" ? (
            <Button
              onClick={() => void entrarConGoogle()}
              loading={entrandoGoogle}
              iconLeft={<LogIn className="h-4 w-4" />}
            >
              Entrar con Google
            </Button>
          ) : null}

          {acceso.fuente === "local" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={activarDemo}
                loading={sembrando}
                iconLeft={<FlaskConical className="h-4 w-4" />}
              >
                Sembrar usuarios de prueba
              </Button>
            </div>
          ) : null}
        </Card>
      </section>

      {/* Verificación funcional */}
      <section className="space-y-4">
        <SectionHeading
          title="Verificación de funciones"
          hint="Revisa cada módulo con el usuario de prueba: base local, tablas y comprobante."
          action={
            <Button
              onClick={revisarTodo}
              loading={verificando}
              iconLeft={<BadgeCheck className="h-4 w-4" />}
            >
              Revisar ahora
            </Button>
          }
        />

        {resumenChequeos ? (
          <Card className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={resumenChequeos.fallos === 0 ? "accent" : "danger"}>
                {resumenChequeos.ok}/{resumenChequeos.total} OK
              </Badge>
              <span className="text-sm text-ink-2">
                {resumenChequeos.fallos === 0
                  ? "Todos los módulos respondieron."
                  : `${resumenChequeos.fallos} módulo(s) con problemas.`}
              </span>
            </div>

            <ul className="divide-y divide-line">
              {resultados?.map((chequeo) => (
                <li
                  key={`${chequeo.modulo}-${chequeo.nombre}`}
                  className="flex items-start gap-3 py-2.5"
                >
                  {chequeo.ok ? (
                    <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  ) : (
                    <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">
                      {chequeo.nombre}
                      <span className="ml-2 text-micro uppercase tracking-[0.1em] text-ink-3">
                        {chequeo.modulo}
                      </span>
                    </p>
                    <p className={chequeo.ok ? "text-sm text-ink-2" : "text-sm text-danger"}>
                      {chequeo.detalle}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card className="p-5">
            <p className="text-sm text-ink-2">
              Todavía no corriste la verificación. Con “Revisar ahora” se cuentan los
              registros de cada módulo y se genera un comprobante de prueba en memoria
              (no se guarda nada).
            </p>
          </Card>
        )}
      </section>

      {/* Suscripciones y billetera (Fase 4) */}
      <SuscripcionesPanel />

      {/* Cuentas */}
      {/* Apps (locales) administradas */}
      {acceso.fuente === "nube" ? (
        <section className="space-y-4">
          <SectionHeading
            title="Apps"
            hint="Cada app agrupa cuentas. Se guardan en public.apps."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void apps.recargar()}
                loading={apps.cargando}
                iconLeft={<RefreshCw className="h-4 w-4" />}
              >
                Recargar
              </Button>
            }
          />

          <Card className="space-y-4 p-5">
            <form onSubmit={crearApp} className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={nuevaApp}
                onChange={(evento) => setNuevaApp(evento.target.value)}
                placeholder="Nombre de la app (Ej. Local Centro)"
                aria-label="Nombre de la nueva app"
                className="sm:flex-1"
              />
              <Button
                type="submit"
                loading={creandoApp}
                disabled={!nuevaApp.trim()}
                iconLeft={<Plus className="h-4 w-4" />}
              >
                Crear app
              </Button>
            </form>

            {apps.resultado && !apps.resultado.ok ? (
              <p className="rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-danger">
                No pudimos leer las apps: {apps.resultado.error}
              </p>
            ) : listaApps.length === 0 ? (
              <p className="text-sm text-ink-2">
                {apps.cargando ? "Leyendo apps…" : "Todavía no hay apps creadas."}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {listaApps.map((app) => {
                  const miembros = cuentasNube.filter(
                    (cuenta) => cuenta.app_id === app.id,
                  ).length;

                  return (
                    <li
                      key={app.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <LayoutGrid
                            aria-hidden="true"
                            className="h-4 w-4 text-ink-3"
                          />
                          <p className="truncate text-body font-semibold text-ink">
                            {app.nombre}
                          </p>
                          <Badge tone={app.activo ? "accent" : "neutral"}>
                            {app.activo ? "Activa" : "Pausada"}
                          </Badge>
                        </div>
                        <p className="mt-0.5 truncate text-sm text-ink-3">
                          <code className="font-mono">{app.slug}</code> ·{" "}
                          {miembros} {miembros === 1 ? "cuenta" : "cuentas"}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant={app.activo ? "outline" : "success"}
                        onClick={() => void alternarApp(app.id, !app.activo)}
                      >
                        {app.activo ? "Pausar" : "Activar"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>
      ) : null}

      {/* Cuentas reales en Supabase */}
      {acceso.fuente === "nube" ? (
        <section className="space-y-4">
          <SectionHeading
            title="Cuentas en la nube"
            hint="Se leen de public.usuarios. El rol se guarda en Supabase."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void nube.recargar()}
                loading={nube.cargando}
                iconLeft={<RefreshCw className="h-4 w-4" />}
              >
                Recargar
              </Button>
            }
          />

          {nube.resultado && !nube.resultado.ok ? (
            <Card className="space-y-2 p-5">
              <p className="text-sm font-medium text-danger">
                No pudimos leer las cuentas de la nube
              </p>
              <p className="text-sm text-ink-2">{nube.resultado.error}</p>
              <p className="text-sm text-ink-3">
                Revisá que hayas corrido el SQL de la tabla usuarios y sus políticas.
              </p>
            </Card>
          ) : cuentasNube.length === 0 ? (
            <Card className="p-5">
              <p className="text-sm text-ink-2">
                {nube.cargando
                  ? "Leyendo cuentas…"
                  : "Todavía no hay filas en public.usuarios."}
              </p>
            </Card>
          ) : (
            <Card className="divide-y divide-line">
              {cuentasNube.map((cuenta) => (
                <div
                  key={cuenta.user_id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-body font-semibold text-ink">
                        {cuenta.nombre ?? cuenta.email ?? "Sin nombre"}
                      </p>
                      <Badge tone={tonoRol(cuenta.rol)}>{etiquetaRol(cuenta.rol)}</Badge>
                      {cuenta.email && cuenta.email === acceso.cuenta ? (
                        <Badge tone="outline">Vos</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-ink-2">
                      {cuenta.email ?? "sin email"}
                      {cuenta.negocio_nombre ? ` · ${cuenta.negocio_nombre}` : ""}
                    </p>
                    {cuenta.creado_en ? (
                      <p className="mt-0.5 text-sm text-ink-3">
                        Alta {formatDateTime(cuenta.creado_en)}
                      </p>
                    ) : null}
                    {cuenta.app_id ? (
                      <p className="mt-0.5 text-sm text-ink-3">
                        App:{" "}
                        {listaApps.find((app) => app.id === cuenta.app_id)?.nombre ??
                          "—"}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label={`App de ${cuenta.email ?? cuenta.user_id}`}
                      value={cuenta.app_id ?? ""}
                      onChange={(evento) =>
                        void asignarApp(
                          cuenta.user_id,
                          cuenta.email,
                          evento.target.value || null,
                        )
                      }
                      className="h-9 w-[170px] text-sm"
                    >
                      <option value="">Sin app</option>
                      {listaApps.map((app) => (
                        <option key={app.id} value={app.id}>
                          {app.nombre}
                        </option>
                      ))}
                    </Select>

                    <Select
                      aria-label={`Rol de ${cuenta.email ?? cuenta.user_id}`}
                      value={cuenta.rol}
                      onChange={(evento) =>
                        void cambiarRolEnNube(
                          cuenta.user_id,
                          cuenta.email,
                          evento.target.value as RolUsuario,
                        )
                      }
                      className="h-9 w-[140px] text-sm"
                    >
                      {ROLES.map((rol) => (
                        <option key={rol.value} value={rol.value}>
                          {rol.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>
      ) : null}

      {acceso.fuente === "nube" ? (
        <>
          <SeccionSoporte cuentas={cuentasNube} />
          <SeccionAuditoria apps={listaApps} />
          <SeccionSeguridad />
        </>
      ) : null}

      <section className="space-y-4">
        <SectionHeading
          title="Cuentas de prueba en este dispositivo"
          hint="Viven en IndexedDB y solo existen en este navegador."
        />

        {lista.length === 0 ? (
          <Card className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm text-ink-2">
              No hay cuentas cargadas. Creá el usuario de prueba para empezar.
            </p>
            <Button onClick={activarDemo} loading={sembrando} iconLeft={<FlaskConical className="h-4 w-4" />}>
              Sembrar usuarios de prueba
            </Button>
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {lista.map((usuario) => {
              const esActivo = activo?.id === usuario.id;
              const esDemo = usuario.id === USUARIO_SUPERADMIN_DEMO.id;

              return (
                <div key={usuario.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-body font-semibold text-ink">
                        {usuario.nombre ?? "Sin nombre"}
                      </p>
                      <Badge tone={tonoRol(usuario.rol)}>{etiquetaRol(usuario.rol)}</Badge>
                      {esActivo ? <Badge tone="outline">Activa</Badge> : null}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-ink-2">
                      {usuario.email ?? "sin email"}
                      {usuario.negocio_nombre ? ` · ${usuario.negocio_nombre}` : ""}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-3">
                      Alta {formatDateTime(usuario.creado_en)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label={`Rol de ${usuario.nombre ?? usuario.email ?? "la cuenta"}`}
                      value={usuario.rol}
                      onChange={(evento) =>
                        void cambiarRol(usuario, evento.target.value as RolUsuario)
                      }
                      className="h-9 w-[140px] text-sm"
                    >
                      {ROLES.map((rol) => (
                        <option key={rol.value} value={rol.value}>
                          {rol.label}
                        </option>
                      ))}
                    </Select>

                    <Button
                      size="sm"
                      variant={esActivo ? "success" : "outline"}
                      disabled={esActivo}
                      onClick={() => void usarCuenta(usuario)}
                    >
                      {esActivo ? "En uso" : "Usar"}
                    </Button>

                    {aBorrar === usuario.id ? (
                      <span className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void borrarCuenta(usuario)}
                        >
                          Confirmar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setABorrar(null)}
                          iconLeft={<X className="h-4 w-4" />}
                        >
                          Cancelar
                        </Button>
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={esDemo}
                        title={esDemo ? "El superadmin de prueba no se puede borrar" : "Eliminar cuenta"}
                        onClick={() => setABorrar(usuario.id)}
                        iconLeft={<Trash2 className="h-4 w-4" />}
                      >
                        Eliminar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>

      {/* Nueva cuenta */}
      <section className="space-y-4">
        <SectionHeading
          title="Nueva cuenta local"
          hint="Alta de prueba en este dispositivo. No crea un usuario en Supabase."
        />

        <Card className="p-5">
          <form onSubmit={enviarFormulario} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" htmlFor="usuario-nombre">
              <Input
                id="usuario-nombre"
                value={formulario.nombre}
                onChange={(evento) =>
                  setFormulario((previo) => ({ ...previo, nombre: evento.target.value }))
                }
                placeholder="Nombre y apellido"
                autoComplete="name"
              />
            </Field>

            <Field label="Email" htmlFor="usuario-email">
              <Input
                id="usuario-email"
                type="email"
                value={formulario.email}
                onChange={(evento) =>
                  setFormulario((previo) => ({ ...previo, email: evento.target.value }))
                }
                placeholder="cuenta@correo.com"
                autoComplete="email"
              />
            </Field>

            <Field label="Negocio" htmlFor="usuario-negocio">
              <Input
                id="usuario-negocio"
                value={formulario.negocio_nombre ?? ""}
                onChange={(evento) =>
                  setFormulario((previo) => ({ ...previo, negocio_nombre: evento.target.value }))
                }
                placeholder="Nombre del local"
              />
            </Field>

            <Field label="Teléfono" htmlFor="usuario-telefono">
              <Input
                id="usuario-telefono"
                value={formulario.telefono ?? ""}
                onChange={(evento) =>
                  setFormulario((previo) => ({ ...previo, telefono: evento.target.value }))
                }
                placeholder="5491122334455"
                inputMode="tel"
              />
            </Field>

            <Field label="Rol" htmlFor="usuario-rol">
              <Select
                id="usuario-rol"
                value={formulario.rol}
                onChange={(evento) =>
                  setFormulario((previo) => ({ ...previo, rol: evento.target.value as RolUsuario }))
                }
              >
                {ROLES.map((rol) => (
                  <option key={rol.value} value={rol.value}>
                    {rol.label}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="flex items-end sm:col-span-2">
              <Button type="submit" loading={creando} iconLeft={<Plus className="h-4 w-4" />}>
                Crear cuenta
              </Button>
            </div>
          </form>
        </Card>
      </section>

      <p className="text-sm text-ink-3">
        ¿Buscás los datos del negocio?{" "}
        <Link href="/admin" className="font-medium text-accent underline-offset-2 hover:underline">
          Ir a Balance
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * Guard de `/superadmin`.
 *
 * El panel global es solo para el soporte de la plataforma. `RutaPorRol`
 * también redirige al superadmin a este panel, pero el guard de la pantalla es
 * la última barrera: si no es superadmin, no se monta ningún dato.
 */
export default function SuperadminPage() {
  const acceso = useAcceso();

  if (acceso.cargando && !acceso.acceso) {
    return (
      <p role="status" className="py-16 text-center text-sm text-ink-3">
        Verificando tu acceso…
      </p>
    );
  }

  if (!acceso.esSuperadmin) {
    return (
      <SinPermiso motivo="El panel de soporte es solo para el superadmin de la plataforma." />
    );
  }

  return <SuperadminContenido />;
}
