"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn, ShoppingBag } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Button } from "@/components/ui/button";
import { consultarAccesoNube } from "@/lib/accesoNube";
import { esRefVendedor } from "@/lib/vendedoresNube";

type Estado = "verificando" | "sin-sesion" | "vendedor" | "otro";

/**
 * Banner de intención de venta de un link ?vender=1.
 *
 * El catálogo público no monta el AccesoProvider completo (un visitante no
 * necesita la libreta), así que leemos el acceso puntualmente. Si el dueño ya
 * tiene el acceso en memoria, se usa; si no, se consulta la nube una vez.
 */
export function BannerIntencionVenta({
  productoId,
  negocioId,
  negocioSlug,
  clienteId,
  referido,
}: {
  productoId: string;
  negocioId: string;
  negocioSlug: string;
  clienteId?: string | null;
  /** Fase 55: link de quien compartió (`?ref=`), para atribuir la venta. */
  referido?: string | null;
}) {
  const router = useRouter();
  const { acceso: accesoEnMemoria } = useAcceso();
  const [estado, setEstado] = useState<Estado>("verificando");

  useEffect(() => {
    let activo = true;

    const resolver = async () => {
      // Acceso ya cargado por la app privada en esta pestaña.
      if (accesoEnMemoria) {
        const mismoNegocio =
          accesoEnMemoria.negocioId === negocioId ||
          accesoEnMemoria.slug === negocioSlug;
        if (
          mismoNegocio &&
          (accesoEnMemoria.rol === "admin" ||
            accesoEnMemoria.rol === "empleado" ||
            accesoEnMemoria.rol === "revendedor")
        ) {
          if (activo) setEstado("vendedor");
          return;
        }
        if (activo) setEstado("otro");
        return;
      }

      const resultado = await consultarAccesoNube();
      if (!activo) return;

      if (resultado.estado === "sin-sesion") {
        setEstado("sin-sesion");
        return;
      }

      const acceso = resultado.acceso;
      const mismoNegocio =
        acceso?.negocioId === negocioId || acceso?.slug === negocioSlug;
      if (
        acceso &&
        mismoNegocio &&
        (acceso.rol === "admin" ||
          acceso.rol === "empleado" ||
          acceso.rol === "revendedor")
      ) {
        setEstado("vendedor");
        return;
      }
      setEstado("otro");
    };

    void resolver();
    return () => {
      activo = false;
    };
  }, [accesoEnMemoria, negocioId, negocioSlug]);

  if (estado === "verificando" || estado === "otro") return null;

  const rutaVenta = `/ventas/nueva?producto_id=${encodeURIComponent(productoId)}${
    clienteId ? `&cliente_id=${encodeURIComponent(clienteId)}` : ""
  }${
    // Fase 55: sólo un uuid válido viaja como origen de la venta.
    referido && esRefVendedor(referido)
      ? `&ref=${encodeURIComponent(referido.trim())}`
      : ""
  }`;

  const cargar = () => {
    if (estado === "sin-sesion") {
      router.push(`/login?next=${encodeURIComponent(rutaVenta)}`);
      return;
    }
    router.push(rutaVenta);
  };

  return (
    <div className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-2xl sm:inset-x-auto sm:left-1/2 sm:w-[min(42rem,calc(100vw-2rem))] sm:-translate-x-1/2">
      <div className="rounded-2xl border border-white/15 bg-ink p-4 text-paper shadow-2xl sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-surface">
              <ShoppingBag aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-lg font-semibold leading-tight">
                {estado === "sin-sesion"
                  ? "Iniciá sesión para cargar esta venta"
                  : "Estás viendo este producto como vendedor"}
              </p>
              <p className="mt-1 text-sm text-paper/70">
                {estado === "sin-sesion"
                  ? "Después de entrar, el producto queda precargado en Nueva venta."
                  : "Podés abrir Nueva venta con este producto ya seleccionado."}
              </p>
            </div>
          </div>

          <Button
            onClick={cargar}
            variant="primary"
            className="w-full shrink-0 gap-2 sm:w-auto"
            data-soporte-permitido
          >
            {estado === "sin-sesion" ? (
              <>
                <LogIn aria-hidden="true" className="h-4 w-4" />
                Iniciar sesión
              </>
            ) : (
              <>
                Cargar esta venta en el sistema
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
