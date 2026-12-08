"use client";

import { useEffect, useState } from "react";
import { Copy, Gift, LoaderCircle, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useConfiguracionCobro } from "@/hooks/useConfiguracionCobro";
import {
  consultarCodigoGadu,
  generarCodigoGadu,
  rehabilitarCodigoGadu,
  type CodigoGadu,
} from "@/lib/cuponesNube";

type PlanGadu = "pro" | "premium";

export function CodigoGaduCard({
  negocioId,
  nombreNegocio,
  planCodigo,
  esFounder = false,
}: {
  negocioId: string;
  nombreNegocio: string;
  planCodigo: string | null;
  esFounder?: boolean;
}) {
  const { toast } = useToast();
  const cobro = useConfiguracionCobro();
  const [plan, setPlan] = useState<PlanGadu>(
    planCodigo === "premium" ? "premium" : "pro",
  );
  const [codigo, setCodigo] = useState<CodigoGadu | null>(null);
  const [cargando, setCargando] = useState(false);
  const [cargandoInicial, setCargandoInicial] = useState(true);

  useEffect(() => {
    if (esFounder) {
      setCargandoInicial(false);
      return;
    }
    let activo = true;
    setCargandoInicial(true);
    void consultarCodigoGadu(negocioId).then((resultado) => {
      if (!activo) return;
      if (resultado.ok && resultado.codigo) {
        setCodigo(resultado.codigo);
        if (
          resultado.codigo.planCodigo === "pro" ||
          resultado.codigo.planCodigo === "premium"
        ) {
          setPlan(resultado.codigo.planCodigo);
        }
      }
      setCargandoInicial(false);
    });
    return () => {
      activo = false;
    };
  }, [negocioId, esFounder]);

  if (esFounder) {
    return (
      <Card>
        <div className="p-4 text-sm text-ink-2 md:p-5">
          Este negocio es <strong className="text-ink">Founder</strong>:
          tiene licencia de por vida y no necesita códigos de ciclo.
        </div>
      </Card>
    );
  }

  const ejecutar = async (accion: "generar" | "rehabilitar") => {
    setCargando(true);
    const resultado =
      accion === "generar"
        ? await generarCodigoGadu(negocioId, plan)
        : await rehabilitarCodigoGadu(negocioId, plan);
    setCargando(false);

    if (!resultado.ok || !resultado.codigo) {
      toast({
        title:
          accion === "generar"
            ? "No pudimos generar el código"
            : "No pudimos rehabilitar el ciclo",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    setCodigo(resultado.codigo);
    if (
      resultado.codigo.planCodigo === "pro" ||
      resultado.codigo.planCodigo === "premium"
    ) {
      setPlan(resultado.codigo.planCodigo);
    }
    toast({
      title: accion === "generar" ? "Código GADU listo" : "Ciclo rehabilitado",
      description:
        accion === "generar"
          ? "El código queda disponible para el comercio."
          : "30 días visibles y 40 reales desde el ancla del contrato.",
      tone: "success",
    });
  };

  const origen =
    typeof window !== "undefined" ? window.location.origin : "";

  const mensaje = codigo
    ? [
        `Hola ${nombreNegocio}. Para activar tu Plan ${
          plan === "premium" ? "Premium" : "Pro"
        } en GADU Control:`,
        `1. Entrá a ${origen}/suscripcion?codigo=${encodeURIComponent(codigo.codigo)}`,
        `2. En “Canjear Código Prepago” usá: ${codigo.codigo}`,
        cobro.alias ? `3. Transferí el pago al alias ${cobro.alias}.` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  const copiar = async (texto: string, etiqueta: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: `${etiqueta} copiado`, tone: "success" });
    } catch {
      toast({
        title: "No pudimos copiar",
        description: texto,
        tone: "error",
      });
    }
  };

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Gift className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-h2 text-ink">Código GADU mensual</h2>
            <p className="mt-1 text-sm text-ink-2">
              Código permanente del negocio. Cada rehabilitación reinicia 30
              días visibles y 40 reales, sin acumular días de gracia.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
          <Field label="Plan que activa" htmlFor="gadu-plan">
            <Select
              id="gadu-plan"
              value={plan}
              onChange={(evento) =>
                setPlan(evento.target.value === "premium" ? "premium" : "pro")
              }
            >
              <option value="pro">Pro</option>
              <option value="premium">Premium</option>
            </Select>
          </Field>
          <Button
            type="button"
            onClick={() => void ejecutar("generar")}
            loading={cargando}
            iconLeft={
              cargando ? (
                <LoaderCircle className="h-4 w-4" />
              ) : (
                <Gift className="h-4 w-4" />
              )
            }
          >
            {codigo ? "Actualizar código" : "Generar código"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void ejecutar("rehabilitar")}
            loading={cargando}
            iconLeft={<RotateCw className="h-4 w-4" />}
          >
            Rehabilitar 30 días
          </Button>
        </div>

        {cargandoInicial ? (
          <p className="text-sm text-ink-3">Buscando el código existente…</p>
        ) : codigo ? (
          <div className="space-y-3 rounded-md border border-accent/30 bg-accent-soft/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-3">
              Código del negocio
            </p>
            <p className="font-mono text-lg font-semibold tracking-wide text-ink">
              {codigo.codigo}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copiar(codigo.codigo, "Código")}
                iconLeft={<Copy className="h-3.5 w-3.5" />}
              >
                Copiar código
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copiar(mensaje, "Mensaje")}
                iconLeft={<Copy className="h-3.5 w-3.5" />}
              >
                Copiar mensaje para WhatsApp
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void copiar(
                    `${origen}/suscripcion?codigo=${encodeURIComponent(codigo.codigo)}`,
                    "Link",
                  )
                }
                iconLeft={<Copy className="h-3.5 w-3.5" />}
              >
                Copiar link de canje
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-3">
            Todavía no generaste el código permanente de este negocio.
          </p>
        )}
      </div>
    </Card>
  );
}
