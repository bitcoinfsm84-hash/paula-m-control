"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Fingerprint, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  actualizarPinSeguridad,
  enviarEmailRecuperacionPin,
  estadoPinSeguridad,
  verificarPinSeguridad,
} from "@/lib/pinNube";
import {
  biometriaRegistrada,
  biometriaSoportada,
  desbloquearConBiometria,
} from "@/lib/webauthnBoveda";

const CLAVE_SESION = "pm.boveda.unlocked.";

function leerDesbloqueado(usuarioId: string | null | undefined): boolean {
  if (typeof window === "undefined" || !usuarioId) return false;
  try {
    return window.sessionStorage.getItem(`${CLAVE_SESION}${usuarioId}`) === "1";
  } catch {
    return false;
  }
}

function guardarDesbloqueo(usuarioId: string): void {
  try {
    window.sessionStorage.setItem(`${CLAVE_SESION}${usuarioId}`, "1");
  } catch {
    /* almacenamiento bloqueado */
  }
}

export function BalanceVault({ children }: { children: React.ReactNode }) {
  const { acceso } = useAcceso();
  const { toast } = useToast();
  const usuarioId = acceso?.userId ?? null;
  const email = acceso?.email ?? "";
  const nombre = acceso?.nombre ?? "Dueña";

  const [listo, setListo] = useState(false);
  const [desbloqueado, setDesbloqueado] = useState(false);
  const [tienePin, setTienePin] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [pinConfirmacion, setPinConfirmacion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [puedeBiometria, setPuedeBiometria] = useState(false);
  const [modoRecuperacion, setModoRecuperacion] = useState(false);
  const intentoBiometrico = useRef(false);

  useEffect(() => {
    if (!usuarioId) return;
    try {
      const parametros = new URLSearchParams(window.location.search);
      if (
        parametros.get("resetPin") === "1" ||
        parametros.get("recuperarPin") === "1"
      ) {
        setModoRecuperacion(true);
      }
    } catch {
      /* URL inválida */
    }
    let activo = true;
    (async () => {
      const estado = EstadoInicial(usuarioId);
      if (activo && estado) {
        setDesbloqueado(true);
        setListo(true);
        return;
      }
      const resultado = await estadoPinSeguridad();
      if (!activo) return;
      if (!resultado.ok) {
        setError(resultado.error ?? "No pudimos leer la Bóveda.");
        setTienePin(false);
      } else {
        setTienePin(resultado.hasPin);
        setPuedeBiometria(resultado.hasPin && biometriaRegistrada(usuarioId));
      }
      setListo(true);
    })();
    return () => {
      activo = false;
    };
  }, [usuarioId]);

  // Intento silencioso: si la credencial está registrada, el navegador muestra
  // el prompt nativo. Si el navegador exige un gesto, queda el botón visible.
  useEffect(() => {
    if (
      !listo ||
      desbloqueado ||
      !tienePin ||
      !usuarioId ||
      !puedeBiometria ||
      intentoBiometrico.current
    ) {
      return;
    }
    intentoBiometrico.current = true;
    void desbloquearConBiometria(usuarioId).then((resultado) => {
      if (resultado.ok) desbloquear();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, desbloqueado, tienePin, usuarioId, puedeBiometria]);

  const desbloquear = () => {
    if (!usuarioId) return;
    guardarDesbloqueo(usuarioId);
    setDesbloqueado(true);
  };

  const creandoPin = tienePin === false || modoRecuperacion;
  const pinValido = /^\d{4,6}$/.test(pin);
  const pinesCoinciden = pin === pinConfirmacion;
  const puedeCrearPin = pinValido && pinesCoinciden;

  const validarPin = async () => {
    if (!/^\d{4,6}$/.test(pin)) {
      setError("Ingresá un PIN de 4 a 6 dígitos.");
      return;
    }
    setProcesando(true);
    setError(null);

    if (creandoPin && !pinesCoinciden) {
      setProcesando(false);
      setError("Los PINs no coinciden");
      return;
    }

    if (creandoPin) {
      const guardado = await actualizarPinSeguridad(pin);
      setProcesando(false);
      if (!guardado.ok) {
        setError(guardado.error ?? "No pudimos crear el PIN.");
        return;
      }
      setTienePin(true);
      setPin("");
      setPinConfirmacion("");
      setPuedeBiometria(biometriaRegistrada(usuarioId ?? ""));
      if (modoRecuperacion) {
        window.history.replaceState(null, "", window.location.pathname);
        setModoRecuperacion(false);
      }
      toast({ title: "PIN creado", description: "Bóveda desbloqueada.", tone: "success" });
      desbloquear();
      return;
    }

    const resultado = await verificarPinSeguridad(pin);
    setProcesando(false);
    if (!resultado.ok || !resultado.valido) {
      setError(
        resultado.motivo === "pin_incorrecto"
          ? "PIN incorrecto."
          : resultado.error ?? "No pudimos verificar el PIN.",
      );
      return;
    }
    setError(null);
    desbloquear();
  };

  const usarBiometria = async () => {
    if (!usuarioId) return;
    setProcesando(true);
    const resultado = await desbloquearConBiometria(usuarioId);
    setProcesando(false);
    if (!resultado.ok) {
      toast({
        title: "No pudimos usar biometría",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    desbloquear();
  };

  const recuperar = async () => {
    setProcesando(true);
    const resultado = await enviarEmailRecuperacionPin();
    setProcesando(false);
    if (!resultado.ok) {
      toast({
        title: "No pudimos enviar el email",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    toast({
      title: "Email enviado",
      description: `Revisá ${resultado.email ?? "tu correo"} para recuperar el acceso y definir un nuevo PIN.`,
      tone: "success",
    });
  };

  const biometricoDisponible = useMemo(
    () => Boolean(usuarioId && biometriaSoportada() && puedeBiometria),
    [puedeBiometria, usuarioId],
  );

  if (desbloqueado) return <>{children}</>;

  if (!listo) {
    return (
      <div className="mx-auto w-full max-w-lg py-16 text-center text-sm text-ink-3">
        Verificando la Bóveda…
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg py-6 sm:py-10">
      <Card className="overflow-hidden">
        <div className="border-b border-line bg-surface-2/50 px-5 py-5">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <LockKeyhole aria-hidden="true" className="h-6 w-6" />
          </span>
          <h1 className="mt-3 font-display text-title text-ink">
            Bóveda de Contabilidad Protegida
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            {creandoPin
              ? "Creá un PIN para proteger tus métricas, ventas y caja."
              : "Ingresá tu PIN o usá la biometría para abrir el Balance."}
          </p>
        </div>

        <div className="space-y-4 p-5">
          <Field
            label={
              creandoPin
                ? "Crear PIN (4 a 6 dígitos)"
                : "PIN de seguridad"
            }
            htmlFor="boveda-pin"
          >
            <Input
              id="boveda-pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={pin}
              onChange={(evento) =>
                setPin(evento.target.value.replace(/\D/g, "").slice(0, 6))
              }
              onKeyDown={(evento) => {
                if (evento.key === "Enter") void validarPin();
              }}
              placeholder="••••"
              className="text-center font-mono text-2xl tracking-[0.4em]"
            />
          </Field>

          {creandoPin ? (
            <Field
              label="Confirmar PIN"
              htmlFor="boveda-pin-confirmacion"
              hint="Repetí el mismo PIN para evitar bloqueos por error."
            >
              <Input
                id="boveda-pin-confirmacion"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pinConfirmacion}
                onChange={(evento) =>
                  setPinConfirmacion(
                    evento.target.value.replace(/\D/g, "").slice(0, 6),
                  )
                }
                onKeyDown={(evento) => {
                  if (evento.key === "Enter") void validarPin();
                }}
                placeholder="••••"
                className="text-center font-mono text-2xl tracking-[0.4em]"
              />
            </Field>
          ) : null}

          {creandoPin && pinConfirmacion.length >= 4 && !pinesCoinciden ? (
            <p role="alert" className="text-sm text-danger">
              Los PINs no coinciden
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <Button
            fullWidth
            onClick={() => void validarPin()}
            loading={procesando}
            disabled={creandoPin ? !puedeCrearPin : pin.length < 4}
            iconLeft={<KeyRound className="h-4 w-4" />}
          >
            {creandoPin ? "Crear PIN y desbloquear" : "Desbloquear"}
          </Button>

          {tienePin !== false ? (
            <Button
              fullWidth
              variant="outline"
              onClick={() => void usarBiometria()}
              disabled={!biometricoDisponible || procesando}
              iconLeft={<Fingerprint className="h-4 w-4" />}
              data-soporte-permitido
            >
              Usar huella / FaceID
            </Button>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => void recuperar()}
              className="focus-ring rounded-sm text-sm font-medium text-accent hover:underline"
            >
              Olvidé mi PIN
            </button>
            <span className="flex items-center gap-1 text-xs text-ink-3">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              PIN hasheado · sesión privada
            </span>
          </div>

          {tienePin !== false && !biometricoDisponible ? (
            <p className="text-xs text-ink-3">
              Podés activar la biometría desde la configuración de tu perfil.
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function EstadoInicial(usuarioId: string): boolean {
  return leerDesbloqueado(usuarioId);
}
