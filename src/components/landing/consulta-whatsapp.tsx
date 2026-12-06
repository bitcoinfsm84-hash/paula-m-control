"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import {
  linkConsultaWhatsApp,
  mensajeConsultaLanding,
  type ConsultaWhatsAppDatos,
} from "@/lib/landing";
import { telefonoValido } from "@/lib/perfil";

export interface ConsultaWhatsAppProps {
  telefono: string | null;
  nombreNegocio: string;
  tiposConsulta: string[];
  preview?: boolean;
}

/**
 * Formulario versátil de consulta para la landing.
 *
 * No guarda nada: arma un mensaje en memoria y abre `wa.me` con
 * `encodeURIComponent`. Si el comercio no cargó teléfono, ofrece copiar el
 * texto para que la visitante lo pegue donde quiera.
 */
export function ConsultaWhatsApp({
  telefono,
  nombreNegocio,
  tiposConsulta,
  preview = false,
}: ConsultaWhatsAppProps) {
  const [nombre, setNombre] = useState("");
  const [telefonoCliente, setTelefonoCliente] = useState("");
  const [zona, setZona] = useState("");
  const [tipo, setTipo] = useState("");
  const [detalle, setDetalle] = useState("");
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  const datos = useMemo<ConsultaWhatsAppDatos>(
    () => ({
      nombre,
      telefono: telefonoCliente,
      zona,
      tipo,
      detalle,
    }),
    [detalle, nombre, telefonoCliente, tipo, zona],
  );

  const mensaje = useMemo(
    () => mensajeConsultaLanding(nombreNegocio, datos),
    [datos, nombreNegocio],
  );
  const href = useMemo(
    () => linkConsultaWhatsApp(telefono, nombreNegocio, datos),
    [datos, nombreNegocio, telefono],
  );

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setError("");
    setCopiado(false);

    if (!nombre.trim() || !zona.trim() || !telefonoCliente.trim()) {
      setError("Completá tu nombre, tu teléfono y la zona o localidad.");
      return;
    }
    if (!telefonoValido(telefonoCliente)) {
      setError("Revisá el teléfono: tiene que tener entre 8 y 15 dígitos.");
      return;
    }
    if (preview) {
      setError("La vista previa no envía consultas.");
      return;
    }

    if (href) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      await navigator.clipboard.writeText(mensaje);
      setCopiado(true);
    } catch {
      setError(
        "No pudimos copiar el texto. Escribinos directamente por WhatsApp o copialo a mano.",
      );
    }
  };

  return (
    <section className="border-y border-line bg-surface-2/30 px-5 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <p className="eyebrow">Consulta</p>
        <h2 className="mt-1 font-display text-xl text-ink sm:text-2xl">
          Contanos qué necesitás
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Te respondemos por WhatsApp. No guardamos estos datos en la página.
        </p>

        <form onSubmit={enviar} className="mt-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tu nombre" htmlFor="consulta-nombre" required>
              <Input
                id="consulta-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej.: Ana"
                autoComplete="name"
                maxLength={80}
                required
              />
            </Field>
            <Field
              label="Tu teléfono o WhatsApp"
              htmlFor="consulta-telefono"
              required
            >
              <Input
                id="consulta-telefono"
                value={telefonoCliente}
                onChange={(e) => setTelefonoCliente(e.target.value)}
                placeholder="Ej.: +54 9 351 555-4444"
                autoComplete="tel"
                inputMode="tel"
                maxLength={40}
                required
              />
            </Field>
            <Field
              label="Zona o localidad"
              htmlFor="consulta-zona"
              required
              className="sm:col-span-2"
            >
              <Input
                id="consulta-zona"
                value={zona}
                onChange={(e) => setZona(e.target.value)}
                placeholder="Ej.: Centro, Alta Gracia"
                autoComplete="address-level2"
                maxLength={100}
                required
              />
            </Field>
          </div>

          {tiposConsulta.length > 0 ? (
            <Field label="Tipo de consulta (opcional)" htmlFor="consulta-tipo">
              <select
                id="consulta-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                className="focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink"
              >
                <option value="">Elegí una opción</option>
                {tiposConsulta.map((opcion) => (
                  <option key={opcion} value={opcion}>
                    {opcion}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          <Field
            label="Detalle o idea (opcional)"
            htmlFor="consulta-detalle"
          >
            <Textarea
              id="consulta-detalle"
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              placeholder="Contanos un poco más…"
              maxLength={500}
            />
          </Field>

          {error ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}

          {copiado ? (
            <p
              role="status"
              className="flex items-center gap-1.5 text-sm font-medium text-success"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              Consulta copiada. Pegala en WhatsApp.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={preview}
              iconLeft={<MessageCircle className="h-4 w-4" />}
            >
              {href ? "Enviar por WhatsApp" : "Copiar consulta"}
            </Button>
            {!href && !preview ? (
              <span className="flex items-center gap-1 text-xs text-ink-3">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                El comercio todavía no cargó un teléfono.
              </span>
            ) : null}
          </div>
        </form>
      </div>
    </section>
  );
}
