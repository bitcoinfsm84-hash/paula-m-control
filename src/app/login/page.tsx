"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { useSyncStatus } from "@/hooks/useData";
import {
  getSupabaseClient,
  getSupabaseSession,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { sincronizarAhora } from "@/db/syncEngine";
import { finalizarIngreso, finalizarSalida } from "@/lib/ingreso";
import { formatDateTime } from "@/lib/format";

type Modo = "ingresar" | "registrar";

const MODOS: Array<{ value: Modo; label: string }> = [
  { value: "ingresar", label: "Ingresar" },
  { value: "registrar", label: "Crear cuenta" },
];

/**
 * Traduce los errores de Supabase a algo que se entienda sin saber qué es Supabase.
 * Nunca mostramos "Failed to fetch" crudo.
 */
function mensajeHumano(mensaje: string): string {
  const texto = (mensaje ?? "").toLowerCase();

  if (
    texto.includes("failed to fetch") ||
    texto.includes("networkerror") ||
    texto.includes("network request failed") ||
    texto.includes("fetch")
  ) {
    return "No pudimos conectar con Supabase. Revisá tu conexión a internet y volvé a probar.";
  }
  if (texto.includes("invalid login credentials")) {
    return "El correo o la contraseña no coinciden. Revisalos y volvé a intentar.";
  }
  if (texto.includes("email not confirmed")) {
    return "Falta confirmar el correo. Buscá el mensaje que te enviamos y tocá el enlace de confirmación.";
  }
  if (texto.includes("already registered") || texto.includes("user already")) {
    return "Ese correo ya tiene una cuenta. Probá ingresar en lugar de crear una nueva.";
  }
  if (texto.includes("password should be") || texto.includes("password is too short")) {
    return "La contraseña es demasiado corta: usá al menos 6 caracteres.";
  }
  if (texto.includes("rate limit") || texto.includes("too many")) {
    return "Hubo demasiados intentos seguidos. Esperá un minuto y probá otra vez.";
  }
  if (texto.includes("invalid email") || texto.includes("email address is invalid")) {
    return "Ese correo no parece válido. Revisá que esté bien escrito.";
  }
  if (texto.includes("service unavailable") || texto.includes("database error")) {
    return "Supabase está respondiendo con problemas. Probá de nuevo en unos minutos.";
  }
  return "No pudimos completar la operación. Probá otra vez en unos segundos.";
}

function textoFecha(valor: unknown): string {
  if (!valor) return "Todavía no sincronizaste";
  const fecha =
    valor instanceof Date
      ? valor
      : typeof valor === "string"
        ? new Date(valor)
        : null;
  if (!fecha || Number.isNaN(fecha.getTime())) return "Todavía no sincronizaste";
  return formatDateTime(fecha.toISOString());
}

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const sync = useSyncStatus();

  const configurado = isSupabaseConfigured();

  const [modo, setModo] = useState<Modo>("ingresar");

  // Google OAuth login
  const iniciarConGoogle = async () => {
    if (!configurado) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setProcesando(true);
    setError("");

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) setError(mensajeHumano(error.message));
    } catch (excepcion) {
      setError(mensajeHumano(excepcion instanceof Error ? excepcion.message : ""));
    } finally {
      setProcesando(false);
    }
  };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nombre, setNombre] = useState("");
  const [verPassword, setVerPassword] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [usuario, setUsuario] = useState<string | null>(null);
  const [cargandoSesion, setCargandoSesion] = useState(configurado);

  useEffect(() => {
    if (!configurado) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    let activo = true;

    getSupabaseSession()
      .then((sesion) => {
        if (!activo) return;
        setUsuario(sesion?.user?.email ?? null);
        setCargandoSesion(false);
      })
      .catch(() => {
        if (activo) setCargandoSesion(false);
      });

    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      if (activo) setUsuario(sesion?.user?.email ?? null);
    });

    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
  }, [configurado]);

  const ingresar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!configurado) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(
        "No pudimos inicializar la conexión con Supabase. Revisá la configuración.",
      );
      return;
    }

    if (!email.trim() || !password) {
      setError("Completá el correo y la contraseña.");
      return;
    }

    setProcesando(true);
    setError("");
    setAviso("");

    try {
      const { data, error: fallo } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (fallo) {
        setError(mensajeHumano(fallo.message));
        return;
      }

      const uid = data.user?.id;
      if (uid) {
        const { migrados } = await finalizarIngreso(uid);
        toast({
          title: "Sesión iniciada",
          description:
            migrados > 0
              ? `Importamos ${migrados} registros de este dispositivo a tu cuenta.`
              : "Abriendo tu libreta…",
          tone: "success",
        });
        window.location.replace("/");
        return;
      }

      setUsuario(data.user?.email ?? null);
      toast({
        title: "Sesión iniciada",
        description: "Tus datos se van a sincronizar con la nube.",
        tone: "success",
      });

      void sincronizarAhora().catch(() => undefined);
      router.push("/");
    } catch (excepcion) {
      setError(
        mensajeHumano(excepcion instanceof Error ? excepcion.message : ""),
      );
    } finally {
      setProcesando(false);
    }
  };

  const registrar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!configurado) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(
        "No pudimos inicializar la conexión con Supabase. Revisá la configuración.",
      );
      return;
    }

    if (!email.trim() || password.length < 6) {
      setError("Usá un correo válido y una contraseña de al menos 6 caracteres.");
      return;
    }

    setProcesando(true);
    setError("");
    setAviso("");

    try {
      const { data, error: fallo } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: nombre.trim() ? { data: { nombre: nombre.trim() } } : undefined,
      });

      if (fallo) {
        setError(mensajeHumano(fallo.message));
        return;
      }

      if (data.session) {
        const uid = data.user?.id;
        if (uid) {
          const { migrados } = await finalizarIngreso(uid);
          toast({
            title: "Cuenta creada",
            description:
              migrados > 0
                ? `Importamos ${migrados} registros de este dispositivo a tu cuenta.`
                : "Ya podés usar la nube de Paula M control.",
            tone: "success",
          });
          window.location.replace("/");
          return;
        }
        setUsuario(data.user?.email ?? null);
        toast({
          title: "Cuenta creada",
          description: "Ya podés usar la nube de Paula M control.",
          tone: "success",
        });
        // Si había datos cargados antes de registrarse, se reclaman y suben.
        void sincronizarAhora().catch(() => undefined);
        router.push("/");
        return;
      }

      setAviso(
        "Cuenta creada. Te enviamos un correo para confirmarla: abrí ese mensaje y tocá el enlace. Después volvé acá para ingresar.",
      );
    } catch (excepcion) {
      setError(
        mensajeHumano(excepcion instanceof Error ? excepcion.message : ""),
      );
    } finally {
      setProcesando(false);
    }
  };

  const salir = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setProcesando(true);
    try {
      await supabase.auth.signOut();
      // Vuelve al modo invitado con su propia base local y recarga.
      finalizarSalida();
    } catch (excepcion) {
      toast({
        title: "No pudimos cerrar la sesión",
        description: mensajeHumano(
          excepcion instanceof Error ? excepcion.message : "",
        ),
        tone: "error",
      });
    } finally {
      setProcesando(false);
    }
  };

  const sincronizar = async () => {
    setProcesando(true);
    try {
      await sincronizarAhora();
      toast({
        title: "Sincronización terminada",
        description: "Los datos del dispositivo quedaron al día.",
        tone: "success",
      });
    } catch (excepcion) {
      toast({
        title: "No pudimos sincronizar",
        description: mensajeHumano(
          excepcion instanceof Error ? excepcion.message : "",
        ),
        tone: "error",
      });
    } finally {
      setProcesando(false);
    }
  };

  const formularioDeshabilitado = !configurado;
  const sesionActiva = Boolean(usuario);

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        backHref="/"
        eyebrow="Cuenta"
        title="Tu cuenta"
        subtitle="La cuenta es opcional: sin ella, todo funciona y se guarda en este dispositivo."
      />

      <Link
        href="/registro"
        className="focus-ring flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent-soft/50 px-4 py-3 text-sm font-semibold text-accent transition-colors hover:bg-accent-soft"
      >
        <span>¿Sos cliente? Entrá o creá tu cuenta con tu teléfono</span>
        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
        <div className="order-2 space-y-4 lg:order-1">
          <Card>
            <div className="p-4 md:p-5 space-y-4">
              <h2 className="text-h2 text-ink">Cómo funciona</h2>

              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-line bg-surface-2 text-ink-2">
                  <HardDrive
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </span>
                <div>
                  <p className="font-semibold text-ink">Modo local (siempre activo)</p>
                  <p className="text-sm text-ink-2">
                    Clientes, créditos, cobros e inventario se guardan en este
                    dispositivo. Funciona sin internet y sin cuenta. Hacé respaldos
                    desde Administración.
                  </p>
                </div>
              </div>

              <hr className="rule" />

              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-line bg-surface-2 text-ink-2">
                  <Cloud className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold text-ink">Con cuenta (nube)</p>
                  <p className="text-sm text-ink-2">
                    Con Supabase configurado podés iniciar sesión para respaldar en la
                    nube y abrir la libreta desde otro teléfono.
                  </p>
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <div className="p-4 md:p-5 space-y-3">
              <h2 className="text-h2 text-ink">Estado de la conexión</h2>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={configurado ? "accent" : "neutral"}>
                  {configurado ? "Supabase configurado" : "Sin Supabase"}
                </Badge>
                <Badge tone={sync.authenticated ? "accent" : "neutral"}>
                  {sync.authenticated ? "Sesión activa" : "Sin sesión"}
                </Badge>
                <Badge tone={sync.online ? "accent" : "neutral"}>
                  {sync.online ? "Con conexión" : "Sin conexión"}
                </Badge>
              </div>
              <p className="text-sm text-ink-2 tabular">
                {sync.configured
                  ? `Operaciones pendientes de subir: ${sync.pendingCount}${
                      sync.failedCount > 0 ? ` · ${sync.failedCount} con error` : ""
                    }`
                  : "Modo local: los cambios se guardan sólo en este dispositivo."}
              </p>
              <p className="text-sm text-ink-3">
                Última sincronización: {textoFecha(sync.lastSyncedAt)}
              </p>
              <Link
                href="/admin"
                className="inline-flex text-sm font-semibold text-accent underline-offset-4 hover:underline focus-ring"
              >
                Ir a Administración para respaldar los datos
              </Link>
            </div>
          </Card>
        </div>

        <div className="order-1 space-y-4 lg:order-2">
          {!configurado ? (
            <Card>
              <div className="p-4 md:p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <HardDrive
                    className="h-5 w-5 text-accent"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h2 className="text-h2 text-ink">Modo local</h2>
                </div>

                <p className="text-sm text-ink-2">
                  Esta copia de Paula M control no tiene Supabase configurado, así que no
                  hay cuentas ni inicio de sesión. La app funciona completa: podés
                  cargar clientes, vender en cuotas, cobrar y descargar respaldos.
                </p>

                <form className="space-y-3" aria-describedby="modo-local-ayuda">
                  <fieldset disabled className="space-y-3 opacity-60">
                    <Field label="Correo electrónico" htmlFor="login-email">
                      <Input
                        id="login-email"
                        type="email"
                        placeholder="duena@negocio.com"
                        autoComplete="email"
                      />
                    </Field>
                    <Field label="Contraseña" htmlFor="login-password">
                      <Input
                        id="login-password"
                        type="password"
                        placeholder="••••••••"
                        autoComplete="current-password"
                      />
                    </Field>
                    <Button type="submit" fullWidth disabled>
                      Ingresar
                    </Button>
                  </fieldset>
                </form>

                <p
                  id="modo-local-ayuda"
                  className="flex items-start gap-2 rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-ink-2"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  El acceso está deshabilitado porque faltan las claves de Supabase.
                  Si querés activarlo, configurá el proyecto en el archivo de
                  entorno.
                </p>

                <Link
                  href="/admin"
                  className={`${buttonVariants({ variant: "outline" })} w-full`}
                >
                  Descargar un respaldo
                </Link>
              </div>
            </Card>
          ) : sesionActiva ? (
            <Card>
              <div className="p-4 md:p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-5 w-5 text-accent"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h2 className="text-h2 text-ink">Sesión activa</h2>
                </div>

                <p className="break-words text-sm text-ink-2">{usuario}</p>

                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={sincronizar}
                    loading={procesando}
                    className="gap-2"
                  >
                    <RefreshCw
                      className="h-4 w-4"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Sincronizar ahora
                  </Button>
                  <Button
                    variant="outline"
                    onClick={salir}
                    disabled={procesando}
                    className="gap-2 text-danger"
                  >
                    <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Cerrar sesión
                  </Button>
                </div>

                <p className="text-sm text-ink-3">
                  Los datos de este dispositivo se asocian a tu cuenta cuando
                  sincronizás.
                </p>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="p-4 md:p-5 space-y-4">
                <Segmented
                  value={modo}
                  onChange={(valor) => {
                    setModo(valor as Modo);
                    setError("");
                    setAviso("");
                  }}
                  options={MODOS}
                />

                {cargandoSesion ? (
                  <p className="text-sm text-ink-3">Revisando la sesión…</p>
                ) : (
                  <form
                    onSubmit={modo === "ingresar" ? ingresar : registrar}
                    className="space-y-3"
                  >
                    {modo === "registrar" ? (
                      <Field
                        label="Tu nombre"
                        htmlFor="registro-nombre"
                        hint="Opcional, para los recibos."
                      >
                        <Input
                          id="registro-nombre"
                          value={nombre}
                          onChange={(evento) => setNombre(evento.target.value)}
                          placeholder="Paula"
                          autoComplete="name"
                          disabled={procesando}
                        />
                      </Field>
                    ) : null}

                    <Field label="Correo electrónico" htmlFor="auth-email" required>
                      <Input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(evento) => setEmail(evento.target.value)}
                        placeholder="duena@negocio.com"
                        autoComplete="email"
                        required
                        disabled={procesando}
                      />
                    </Field>

                    <Field
                      label="Contraseña"
                      htmlFor="auth-password"
                      hint={
                        modo === "registrar" ? "Al menos 6 caracteres." : undefined
                      }
                      required
                    >
                      <div className="relative">
                        <Input
                          id="auth-password"
                          type={verPassword ? "text" : "password"}
                          value={password}
                          onChange={(evento) => setPassword(evento.target.value)}
                          placeholder="••••••••"
                          autoComplete={
                            modo === "registrar" ? "new-password" : "current-password"
                          }
                          required
                          disabled={procesando}
                          className="pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setVerPassword((valor) => !valor)}
                          aria-label={
                            verPassword
                              ? "Ocultar la contraseña"
                              : "Mostrar la contraseña"
                          }
                          className="focus-ring absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-sm text-ink-3 transition-colors hover:text-ink"
                        >
                          {verPassword ? (
                            <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </Field>

                    {error ? (
                      <p
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
                      >
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        {error}
                      </p>
                    ) : null}

                    {aviso ? (
                      <p
                        role="status"
                        className="flex items-start gap-2 rounded-md border border-accent/40 bg-accent-soft/60 px-3 py-2 text-sm text-accent-ink"
                      >
                        <Mail
                          className="mt-0.5 h-4 w-4 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        {aviso}
                      </p>
                    ) : null}

                    {configurado && modo === "ingresar" && (
                      <Button
                        type="button"
                        variant="outline"
                        fullWidth
                        onClick={iniciarConGoogle}
                        disabled={procesando}
                        className="gap-2"
                      >
                        <svg
                          className="h-4 w-4"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                          />
                        </svg>
                        Continuar con Google
                      </Button>
                    )}

                    <Button
                      type="submit"
                      fullWidth
                      loading={procesando}
                      disabled={procesando || !email.trim() || !password}
                    >
                      {modo === "ingresar" ? "Ingresar" : "Crear cuenta"}
                    </Button>
                  </form>
                )}

                <p className="flex items-start gap-2 text-sm text-ink-3">
                  <Lock
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  La cuenta se usa solo para respaldar en la nube. Nada de lo que
                  cargás se comparte con terceros.
                </p>
              </div>
            </Card>
          )}

          <p className="flex items-center justify-center gap-2 text-sm text-ink-3">
            <ShieldCheck
              className="h-4 w-4 text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Sin cuenta también podés cobrar: la libreta vive en el dispositivo.
          </p>
        </div>
      </div>
    </div>
  );
}
