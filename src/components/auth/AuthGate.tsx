"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { LogoGadu } from "@/components/layout/logo-gadu";
import { MarcaApertura } from "@/components/layout/marca-apertura";
import { rutaDeIngreso } from "@/lib/authRoutes";
import { redirigirUnaVez } from "@/lib/ingreso";
import {
  getSupabaseClient,
  getSupabaseUserConTiempo,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  olvidarUsuarioSesion,
  usuarioSesionDedupe,
} from "@/lib/usuarioSesion";

type Estado = "revisando" | "adentro" | "afuera";

/**
 * Puerta de la app en el cliente.
 *
 * El middleware ya no sirve pantallas privadas sin sesión, pero esta segunda
 * barrera cubre navegaciones internas, cierres de sesión y el caso de una
 * pestaña vieja. Mientras se comprueba, no se monta ni un dato de la libreta.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [estado, setEstado] = useState<Estado>("revisando");

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      // Sin Supabase no hay a quién pedirle sesión. En producción el middleware
      // ya mandó a /login con el error de configuración.
      setEstado("adentro");
      return;
    }

    let cancelado = false;

    const mandarAlLogin = () => {
      if (typeof window === "undefined") return;
      if (window.location.pathname.startsWith("/login")) return;
      redirigirUnaVez(
        rutaDeIngreso(window.location.pathname, window.location.search),
      );
    };

    (async () => {
      // Dedupe: un solo `getUser()` por ventana corta, aunque el componente
      // se vuelva a montar (StrictMode, navegación rápida).
      const usuario = await usuarioSesionDedupe(getSupabaseUserConTiempo, {
        timeoutMs: 15000,
      });
      if (cancelado) return;

      if (usuario) {
        setEstado("adentro");
        return;
      }

      setEstado("afuera");
      mandarAlLogin();
    })();

    const cliente = getSupabaseClient();
    const suscripcion = cliente?.auth.onAuthStateChange((evento, sesion) => {
      if (cancelado) return;
      if (evento === "SIGNED_OUT") {
        olvidarUsuarioSesion();
        setEstado("afuera");
        mandarAlLogin();
        return;
      }
      if (sesion) setEstado("adentro");
    });

    return () => {
      cancelado = true;
      suscripcion?.data.subscription.unsubscribe();
    };
  }, []);

  if (estado === "adentro") return <>{children}</>;

  // Mientras se verifica la sesión, sólo la marca (logo + nombre) centrada.
  if (estado === "revisando") {
    return (
      <div
        role="status"
        aria-label="Verificando tu cuenta"
        className="grid min-h-dvh place-items-center bg-paper px-4"
      >
        <MarcaApertura />
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <LogoGadu alt="GADU Control" className="h-14 w-auto" />

        <p className="text-sm font-semibold text-ink">
          Necesitás iniciar sesión
        </p>
        <p className="text-sm text-ink-2">
          Para ver la libreta entrá con tu cuenta de Google.
        </p>
        <Link
          href="/login"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong px-4 text-sm font-semibold text-ink hover:bg-surface-2"
        >
          <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
          Ir a iniciar sesión
        </Link>
      </div>
    </div>
  );
}
