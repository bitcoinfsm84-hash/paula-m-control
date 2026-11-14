"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Phone,
  ShieldCheck,
  Store,
  UserRound,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { finalizarIngreso } from "@/lib/ingreso";
import { TERMINOS_VERSION } from "@/lib/legal";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  ingresarConTelefono,
  registrarConTelefono,
} from "@/lib/supabase/authTelefono";
import { telefonoLegible, telefonoValido } from "@/lib/telefono";

type Modo = "ingresar" | "crear";

const MODOS: Array<{ value: Modo; label: string }> = [
  { value: "ingresar", label: "Ingresar" },
  { value: "crear", label: "Crear cuenta" },
];

export default function RegistroPage() {
  const { toast } = useToast();
  const configurado = isSupabaseConfigured();

  const [modo, setModo] = useState<Modo>("crear");
  const [telefono, setTelefono] = useState("");
  const [password, setPassword] = useState("");
  const [nombre, setNombre] = useState("");
  const [negocio, setNegocio] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [verPassword, setVerPassword] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setError("");
    setAviso("");

    if (!configurado) {
      setError(
        "Supabase no está configurado en esta instalación. La app funciona en modo local de una sola persona.",
      );
      return;
    }
    if (!telefonoValido(telefono)) {
      setError("Ingresá un teléfono válido: código de área y número (ej. 11 5555-4444).");
      return;
    }
    if (password.length < 6) {
      setError("La contraseña necesita al menos 6 caracteres.");
      return;
    }
    if (modo === "crear") {
      if (!nombre.trim()) {
        setError("Ingresá tu nombre.");
        return;
      }
      if (!acepta) {
        setError("Para crear la cuenta tenés que aceptar los términos y el aviso legal.");
        return;
      }
    }

    setProcesando(true);
    try {
      const resultado =
        modo === "crear"
          ? await registrarConTelefono({
              telefono,
              password,
              nombre,
              negocioNombre: negocio,
              aceptaTerminos: acepta,
            })
          : await ingresarConTelefono(telefono, password);

      if (!resultado.ok) {
        setError(resultado.error ?? "No pudimos completar la operación.");
        return;
      }

      if (resultado.requiereConfirmacion || !resultado.userId) {
        setAviso(
          resultado.error ??
            "La cuenta se creó pero falta confirmar el correo interno. Un administrador debe desactivar «Confirm email» en Supabase.",
        );
        return;
      }

      const { migrados } = await finalizarIngreso(resultado.userId);
      toast({
        title: modo === "crear" ? "Cuenta creada" : "Sesión iniciada",
        description:
          migrados > 0
            ? `Importamos ${migrados} registros de este dispositivo a tu cuenta.`
            : "Abriendo tu libreta…",
        tone: "success",
      });
      window.location.replace("/");
    } catch (excepcion) {
      setError(
        excepcion instanceof Error
          ? excepcion.message
          : "No pudimos preparar tu cuenta en este dispositivo.",
      );
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md space-y-5">
      <PageHeader
        eyebrow="Tu cuenta"
        title={modo === "crear" ? "Crear cuenta con tu teléfono" : "Ingresar con tu teléfono"}
        subtitle="Tu teléfono es tu usuario. Cada cuenta tiene su propia libreta."
        backHref="/login"
      />

      <div className="surface surface-pad space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-line bg-accent-soft/50 p-3 text-sm text-ink-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <p>
            Los datos de cada cuenta se guardan por separado. Aunque compartas el
            teléfono, nadie más ve tus clientes, ventas ni pagos.
          </p>
        </div>

        {!configurado ? (
          <div className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/60 p-3 text-sm text-amber">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Las cuentas multiusuario necesitan Supabase configurado. Mientras
              tanto podés{" "}
              <Link href="/" className="font-semibold underline">
                usar la app en modo local
              </Link>
              .
            </p>
          </div>
        ) : null}

        <Segmented
          value={modo}
          onChange={(valor) => {
            setModo(valor as Modo);
            setError("");
            setAviso("");
          }}
          options={MODOS}
          ariaLabel="Tipo de acceso"
        />

        <form onSubmit={enviar} className="space-y-4" noValidate>
          <Field label="Teléfono" htmlFor="telefono">
            <div className="relative">
              <Phone
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <Input
                id="telefono"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                className="pl-9"
                placeholder="11 5555-4444"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                required
              />
            </div>
          </Field>

          {modo === "crear" ? (
            <>
              <Field label="Tu nombre" htmlFor="nombre">
                <div className="relative">
                  <UserRound
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                    aria-hidden="true"
                  />
                  <Input
                    id="nombre"
                    autoComplete="name"
                    className="pl-9"
                    placeholder="Ej. Paula Gómez"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    required
                  />
                </div>
              </Field>

              <Field label="Nombre del negocio (opcional)" htmlFor="negocio">
                <div className="relative">
                  <Store
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                    aria-hidden="true"
                  />
                  <Input
                    id="negocio"
                    autoComplete="organization"
                    className="pl-9"
                    placeholder="Ej. Paula M control"
                    value={negocio}
                    onChange={(e) => setNegocio(e.target.value)}
                  />
                </div>
              </Field>
            </>
          ) : null}

          <Field label="Contraseña" htmlFor="password">
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <Input
                id="password"
                type={verPassword ? "text" : "password"}
                autoComplete={modo === "crear" ? "new-password" : "current-password"}
                className="pl-9 pr-10"
                placeholder="Mínimo 6 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setVerPassword((valor) => !valor)}
                aria-label={verPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="focus-ring absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 hover:text-ink"
              >
                {verPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </Field>

          {modo === "crear" ? (
            <label className="flex items-start gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={acepta}
                onChange={(e) => setAcepta(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-accent"
                required
              />
              <span>
                Acepto los{" "}
                <Link href="/terminos" className="font-semibold text-accent underline">
                  Términos y condiciones
                </Link>{" "}
                y el{" "}
                <Link href="/aviso-legal" className="font-semibold text-accent underline">
                  Aviso legal y de privacidad
                </Link>{" "}
                (versión {TERMINOS_VERSION}).
              </span>
            </label>
          ) : null}

          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          {aviso ? (
            <p className="rounded-md border border-amber/40 bg-amber-soft/60 p-3 text-sm text-amber" role="status">
              {aviso}
            </p>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={procesando}
            disabled={procesando}
            className="min-h-12"
            iconLeft={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
          >
            {modo === "crear" ? "Crear mi cuenta" : "Ingresar"}
          </Button>
        </form>

        <p className="text-center text-xs text-ink-3">
          {telefonoValido(telefono) ? `Tu usuario: ${telefonoLegible(telefono)}` : "Usá el mismo teléfono para volver a entrar"}
        </p>
      </div>

      <p className="text-center text-sm text-ink-2">
        ¿Preferís email o Google?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Ingresá desde la cuenta de administración
        </Link>
      </p>
    </div>
  );
}
