"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CreditCard, MessageCircle, Ticket } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DURACIONES_PLAN,
  MESES_POR_DURACION,
  combinarPlanes,
  etiquetaDuracion,
  precioPeriodo,
  type DuracionPlan,
  type PlanComercial,
} from "@/lib/planesComerciales";
import { formatMoney } from "@/lib/format";
import { leerPlanesPublicosCliente } from "@/lib/planesPublicosCliente";
import {
  linkComprobante,
  textoDatosCobro,
  type DatosCobro,
} from "@/lib/pagosInfo";
import { cn } from "@/lib/utils";

/**
 * Tarjeta de contratación que aparece cuando se llega desde una tarjeta de
 * plan (`/suscripcion?plan=equipo&dias=90`).
 *
 * Muestra el total vigente, los datos de transferencia y el paso a paso para
 * pagar. La activación se completa con el código prepago que se entrega al
 * acreditar el pago (o con uno que la persona ya tenga). No inventa una
 * pasarela de pago ni activa el plan sin acreditación.
 */
export function ContratarPlan({
  negocioNombre,
  cobro,
}: {
  negocioNombre: string | null;
  cobro: DatosCobro;
}) {
  const [planes, setPlanes] = useState<PlanComercial[]>(
    combinarPlanes(null),
  );
  const [planId, setPlanId] = useState<string | null>(null);
  const [dias, setDias] = useState<DuracionPlan>(30);

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search);
    const plan = parametros.get("plan");
    const plazo = Number(parametros.get("dias"));
    setPlanId(plan);
    if (DURACIONES_PLAN.includes(plazo as DuracionPlan)) {
      setDias(plazo as DuracionPlan);
    }
  }, []);

  useEffect(() => {
    let activo = true;
    void leerPlanesPublicosCliente().then((nube) => {
      if (activo && nube.length > 0) setPlanes(combinarPlanes(nube));
    });
    return () => {
      activo = false;
    };
  }, []);

  const plan = useMemo(
    () => planes.find((item) => item.id === planId) ?? null,
    [planes, planId],
  );

  if (!plan || plan.precioArs === 0) return null;

  const precio = precioPeriodo(plan, dias);
  const mensaje = `${plan.nombre} · ${etiquetaDuracion(dias)} · ${formatMoney(
    precio,
  )}`;
  const whatsapp = linkComprobante(cobro, negocioNombre, mensaje);
  const datos = textoDatosCobro(cobro);

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-title text-ink">
              Contratar {plan.nombre}
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              {plan.para} · hasta {plan.limiteEmpleados} empleadas y{" "}
              {plan.limiteRevendedores} revendedoras.
            </p>
          </div>
          <Badge tone="accent">Pago del período</Badge>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Plazo">
          {DURACIONES_PLAN.map((opcion) => (
            <button
              key={opcion}
              type="button"
              aria-pressed={dias === opcion}
              onClick={() => setDias(opcion)}
              className={cn(
                "focus-ring min-h-[38px] rounded-full border px-3 text-xs",
                dias === opcion
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-surface text-ink-2 hover:border-line-strong",
              )}
            >
              {etiquetaDuracion(opcion)}
            </button>
          ))}
        </div>

        <div className="rounded-md border border-accent/25 bg-accent-soft/30 p-3">
          <p className="flex flex-wrap items-baseline gap-1.5">
            <span className="amount text-[2rem] text-ink">
              {formatMoney(precio)}
            </span>
            <span className="text-xs text-ink-2">
              por {dias} días ·{" "}
              {formatMoney(Math.round(precio / MESES_POR_DURACION[dias]))}/mes
            </span>
          </p>
          <p className="mt-1 text-xs text-ink-2">
            Precio por negocio (una dueña), no por persona.
          </p>
        </div>

        {cobro.configurado ? (
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-ink">
              Transferí y enviá el comprobante
            </p>
            <p className="text-ink-2">
              {datos || "Pedinos los datos de cobro por WhatsApp."}
            </p>
            <p className="text-xs text-ink-2">
              Al acreditar el pago te enviamos el código para activar este plan
              y plazo. También podés canjear un código de 30, 90, 180 o 365 días
              si ya lo tenés.
            </p>
          </div>
        ) : (
          <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            Faltan configurar los datos de cobro. Coordiná el pago por WhatsApp;
            el plan se activa con el código que te enviamos.
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "primary", size: "md" }),
                "gap-2",
              )}
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              Enviar comprobante
            </a>
          ) : null}
          <a
            href="#codigo-prepago"
            className={cn(
              buttonVariants({ variant: "outline", size: "md" }),
              "gap-2",
            )}
          >
            <Ticket aria-hidden="true" className="h-4 w-4" />
            Ya tengo un código
          </a>
          <Link
            href="/inicio#precios"
            className={cn(
              buttonVariants({ variant: "ghost", size: "md" }),
              "gap-2",
            )}
          >
            Ver todos los planes
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>

        <p className="flex items-center gap-1.5 text-xs text-ink-3">
          <CreditCard aria-hidden="true" className="h-3.5 w-3.5" />
          Pago por transferencia o código prepago. Sin comisión por venta.
        </p>
      </div>
    </Card>
  );
}
