"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle, ShieldCheck } from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { rutaDeIngreso } from "@/lib/authRoutes";
import {
  getSupabaseClient,
  getSupabaseSessionConTiempo,
  isSupabaseConfigured,
  tieneCookieDeSesionSupabase,
} from "@/lib/supabase/client";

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
      window.location.replace(
        rutaDeIngreso(window.location.pathname, window.location.search),
      );
    };

    (async () => {
      const sesion = await getSupabaseSessionConTiempo(6000);
      if (cancelado) return;

      if (sesion || tieneCookieDeSesionSupabase()) {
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

  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-md border border-line bg-surface text-accent shadow-card">
          <BrandMark className="h-6 w-6" />
        </span>

        {estado === "revisando" ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <LoaderCircle
                className="h-4 w-4 animate-spin text-accent"
                aria-hidden="true"
              />
              Verificando tu cuenta…
            </p>
            <p className="text-sm text-ink-2">
              Estamos abriendo tu libreta con la cuenta de Google que iniciaste.
            </p>
          </>
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
  );
}
