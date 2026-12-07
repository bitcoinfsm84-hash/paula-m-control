"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, FlaskConical, RefreshCw, ShieldCheck } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SeccionSeguridad } from "@/components/superadmin/fase1";
import { ConfiguracionCobroCard } from "@/components/superadmin/configuracion-cobro-card";
import { ContenidoLandingCard } from "@/components/superadmin/contenido-landing-card";
import {
  resumirVerificacion,
  verificarFunciones,
  type ResultadoChequeo,
} from "@/lib/verificacion";

export default function ConfiguracionTecnicaPage() {
  const [chequeos, setChequeos] = useState<ResultadoChequeo[] | null>(null);
  const [verificando, setVerificando] = useState(false);

  const verificar = async () => {
    setVerificando(true);
    try {
      setChequeos(await verificarFunciones());
    } finally {
      setVerificando(false);
    }
  };

  const resumen = chequeos ? resumirVerificacion(chequeos) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Configuración"
        title="Configuración técnica"
        subtitle="Verificación de funciones, seguridad de la sesión y herramientas internas de QA."
      />

      <ConfiguracionCobroCard />

      <ContenidoLandingCard />

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <FlaskConical aria-hidden="true" className="h-4 w-4 text-accent" />
                <h2 className="text-h2 text-ink">Verificación de funciones</h2>
              </div>
              <p className="mt-1 text-sm text-ink-2">
                Comprueba la base local, las tablas y los ajustes mínimos del
                panel. No modifica datos.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void verificar()}
              loading={verificando}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Verificar
            </Button>
          </div>

          {resumen ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Badge tone={resumen.fallos === 0 ? "accent" : "danger"}>
                {resumen.ok}/{resumen.total} OK
              </Badge>
              {resumen.fallos > 0 ? (
                <span className="text-sm text-danger">
                  {resumen.fallos} chequeo(s) con problemas
                </span>
              ) : (
                <span className="text-sm text-ink-2">Todo en orden.</span>
              )}
            </div>
          ) : null}

          {chequeos ? (
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {chequeos.map((chequeo) => (
                <li
                  key={`${chequeo.modulo}-${chequeo.nombre}`}
                  className="flex items-start gap-3 py-3"
                >
                  {chequeo.ok ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                    />
                  ) : (
                    <CircleAlert
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{chequeo.nombre}</p>
                    <p className="text-xs text-ink-2">
                      {chequeo.modulo} · {chequeo.detalle}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed border-line px-4 py-8 text-center">
              <ShieldCheck
                aria-hidden="true"
                className="mx-auto h-6 w-6 text-ink-3"
              />
              <p className="mt-2 text-sm text-ink-2">
                Ejecutá la verificación para ver el estado.
              </p>
            </div>
          )}
        </Card>

        <SeccionSeguridad />
      </div>
    </div>
  );
}
