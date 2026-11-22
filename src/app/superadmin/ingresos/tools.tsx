"use client";

import { useState } from "react";
import { Copy, Download, Gift, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { generarCupon } from "@/lib/cuponesNube";
import { formatearArs } from "@/lib/suscripcion";
import {
  listarNegociosAdmin,
  type NegocioAdmin,
} from "@/lib/suscripcionNube";

function celdaCsv(valor: string | number | null | undefined): string {
  const crudo = String(valor ?? "");
  const seguro = /^[=+\-@\t\r]/.test(crudo) ? `'${crudo}` : crudo;
  return `"${seguro.replace(/"/g, '""')}"`;
}

export function CuponesPanel() {
  const { toast } = useToast();
  const [dias, setDias] = useState("30");
  const [monto, setMonto] = useState("0");
  const [usos, setUsos] = useState("1");
  const [generando, setGenerando] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);

  const generar = async () => {
    const diasNumero = Math.trunc(Number(dias));
    const montoNumero = Number(monto.replace(",", "."));
    const usosNumero = Math.trunc(Number(usos));
    if (!Number.isFinite(diasNumero) || diasNumero <= 0) {
      toast({ title: "Días inválidos", tone: "error" });
      return;
    }
    if (!Number.isFinite(montoNumero) || montoNumero < 0) {
      toast({ title: "Monto inválido", tone: "error" });
      return;
    }
    if (!Number.isFinite(usosNumero) || usosNumero <= 0) {
      toast({ title: "Usos inválidos", tone: "error" });
      return;
    }

    setGenerando(true);
    const resultado = await generarCupon(diasNumero, montoNumero, usosNumero);
    setGenerando(false);
    if (!resultado.ok || !resultado.cupon) {
      toast({
        title: "No pudimos generar el código",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    setCodigo(resultado.cupon.codigo);
    toast({ title: "Código prepago generado", tone: "success" });
  };

  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      toast({ title: "Código copiado", tone: "success" });
    } catch {
      toast({ title: "No pudimos copiar", description: codigo, tone: "error" });
    }
  };

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-soft text-amber">
            <Gift aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-h2 text-ink">Generar Código Prepago</h2>
            <p className="mt-1 text-sm text-ink-2">
              El código suma días y saldo cuando la clienta lo canjea desde Mi
              suscripción.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Días" htmlFor="cupon-dias">
            <Input
              id="cupon-dias"
              type="number"
              min="1"
              value={dias}
              onChange={(evento) => setDias(evento.target.value)}
            />
          </Field>
          <Field label="Saldo (ARS)" htmlFor="cupon-monto">
            <Input
              id="cupon-monto"
              type="number"
              min="0"
              step="0.01"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value)}
            />
          </Field>
          <Field label="Usos" htmlFor="cupon-usos">
            <Input
              id="cupon-usos"
              type="number"
              min="1"
              value={usos}
              onChange={(evento) => setUsos(evento.target.value)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => void generar()}
            loading={generando}
            iconLeft={generando ? <LoaderCircle className="h-4 w-4" /> : <Gift className="h-4 w-4" />}
          >
            Generar Código Prepago
          </Button>
          {codigo ? (
            <>
              <span className="rounded-md border border-amber/30 bg-amber-soft px-3 py-2 font-mono text-sm font-semibold tracking-wide text-amber">
                {codigo}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copiar()}
                iconLeft={<Copy className="h-4 w-4" />}
              >
                Copiar Código
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function ExportarReporte() {
  const { toast } = useToast();
  const [exportando, setExportando] = useState(false);

  const descargar = async () => {
    setExportando(true);
    const resultado = await listarNegociosAdmin();
    setExportando(false);
    if (!resultado.ok) {
      toast({
        title: "No pudimos exportar",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    const filas = [
      ["Nombre del Negocio", "Dueño (Email)", "Plan", "Estado", "Saldo", "Fecha de Vencimiento"],
      ...resultado.negocios.map((negocio: NegocioAdmin) => [
        negocio.nombreNegocio,
        negocio.dueno.email,
        negocio.plan?.nombre,
        negocio.suscripcion.estadoEfectivo,
        negocio.suscripcion.saldoDisponible.toFixed(2),
        negocio.suscripcion.fechaVencimiento,
      ]),
    ];
    const csv = filas
      .map((fila) => fila.map((valor) => celdaCsv(valor)).join(","))
      .join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `negocios-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    URL.revokeObjectURL(url);
    toast({ title: "Reporte CSV descargado", tone: "success" });
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void descargar()}
      loading={exportando}
      iconLeft={<Download className="h-4 w-4" />}
    >
      Exportar Reporte CSV
    </Button>
  );
}
