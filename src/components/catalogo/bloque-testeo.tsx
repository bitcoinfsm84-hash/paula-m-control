"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVisible } from "@/hooks/useVisible";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Flame, Heart, MessageCircle, Share2 } from "lucide-react";

import { urlProducto, type NegocioCatalogo } from "@/lib/catalogo";
import { initials } from "@/lib/format";
import {
  reaccionarTesteo,
  enviarMensajeTesteo,
  type ItemTesteo,
  type TesteoPublico,
  type TipoReaccionTesteo,
} from "@/lib/testeosNube";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

function etiquetaItem(item: ItemTesteo): string {
  const etiquetas = item.etiquetas.map((e) => e.toLowerCase());
  if (etiquetas.some((e) => e.includes("oferta"))) return "Oferta";
  if (etiquetas.some((e) => e.includes("temporada"))) return "Nueva temporada";
  if (etiquetas.some((e) => e.includes("vendido"))) return "Más vendido";
  return "Para conocer";
}

/**
 * Bloque público de testeo. La dueña activa productos; el visitante reacciona
 * y puede dejar un mensaje privado de hasta 140 caracteres.
 */
export function BloqueTesteo({
  negocio,
  testeo,
  excluirProductoId,
  referido,
}: {
  negocio: NegocioCatalogo;
  testeo: TesteoPublico | null;
  excluirProductoId?: string | null;
  referido?: string | null;
}) {
  const items = useMemo(
    () => (testeo?.items ?? []).filter((item) => item.productoId !== excluirProductoId),
    [testeo, excluirProductoId],
  );
  const [indice, setIndice] = useState(0);
  const [conteos, setConteos] = useState<
    Record<string, { corazones: number; fuegos: number; compartidos: number }>
  >({});
  const [reaccionado, setReaccionado] = useState<Record<string, boolean>>({});
  const [pausado, setPausado] = useState(false);
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const contenedorRef = useRef<HTMLElement | null>(null);
  const visible = useVisible(contenedorRef);

  const total = items.length;
  const activo = Math.min(indice, Math.max(0, total - 1));
  const item = items[activo];

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducirMovimiento(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (total <= 1 || pausado || reducirMovimiento || !visible) return;
    const timer = window.setInterval(() => {
      setIndice((actual) => (actual + 1) % total);
      setMensaje("");
      setAviso("");
      setError("");
    }, 7000);
    return () => window.clearInterval(timer);
  }, [pausado, reducirMovimiento, total, visible]);

  useEffect(() => {
    if (!item) return;
    setConteos((actual) => ({
      ...actual,
      [item.productoId]: {
        corazones: item.corazones,
        fuegos: item.fuegos,
        compartidos: item.compartidos,
      },
    }));
  }, [item]);

  const irA = useCallback(
    (destino: number) => {
      if (total === 0) return;
      setIndice((destino + total) % total);
      setMensaje("");
      setAviso("");
      setError("");
    },
    [total],
  );

  const reaccionar = async (tipo: TipoReaccionTesteo) => {
    if (!item || reaccionado[`${item.productoId}:${tipo}`]) return;
    setError("");
    const resultado = await reaccionarTesteo(testeo?.id ?? "", item.productoId, tipo);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos registrar la reacción.");
      return;
    }
    setConteos((actual) => ({
      ...actual,
      [item.productoId]: {
        corazones: resultado.corazones ?? actual[item.productoId]?.corazones ?? 0,
        fuegos: resultado.fuegos ?? actual[item.productoId]?.fuegos ?? 0,
        compartidos:
          resultado.compartidos ?? actual[item.productoId]?.compartidos ?? 0,
      },
    }));
    setReaccionado((actual) => ({ ...actual, [`${item.productoId}:${tipo}`]: true }));
  };

  const compartir = async () => {
    if (!item) return;
    const ruta = urlProducto(
      negocio.slug,
      item.productoId,
      referido,
    );
    const url = `${window.location.origin}${ruta}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.nombre, url });
      } else {
        await navigator.clipboard.writeText(url);
        setAviso("Link copiado.");
      }
      await reaccionar("compartido");
    } catch {
      /* Compartir cancelado: no contamos el gesto. */
    }
  };

  const enviar = async () => {
    if (!item || enviando) return;
    setError("");
    setAviso("");
    setEnviando(true);
    const resultado = await enviarMensajeTesteo(testeo?.id ?? "", item.productoId, mensaje);
    setEnviando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos enviar el mensaje.");
      return;
    }
    setMensaje("");
    setAviso("Mensaje enviado a la dueña.");
  };

  if (!testeo || !item) return null;

  const cuenta = conteos[item.productoId] ?? {
    corazones: item.corazones,
    fuegos: item.fuegos,
    compartidos: item.compartidos,
  };
  const imagen =
    urlImagenVisible(item.imagenUrl) ??
    urlImagenVisible(item.imagenes[0]) ??
    "";
  const yaCorazon = reaccionado[`${item.productoId}:corazon`] ?? false;
  const yaFuego = reaccionado[`${item.productoId}:fuego`] ?? false;

  return (
    <section
      ref={contenedorRef}
      aria-label="Testeo de productos"
      className="mt-2 w-full max-w-xl"
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onFocusCapture={() => setPausado(true)}
      onBlurCapture={() => setPausado(false)}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex items-start justify-between gap-2 p-2.5">
          <div className="min-w-0">
            <p className="eyebrow text-[9px]">Testeo</p>
            <h2 className="mt-0.5 font-display text-sm font-semibold leading-snug text-ink">
              {testeo.pregunta}
            </h2>
          </div>
          {total > 1 ? (
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => irA(activo - 1)}
                aria-label="Producto anterior del testeo"
                className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => irA(activo + 1)}
                aria-label="Producto siguiente del testeo"
                className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex gap-2.5 px-2.5 pb-2.5">
          <Link
            href={urlProducto(negocio.slug, item.productoId, referido)}
            className="focus-ring relative block aspect-square w-24 shrink-0 overflow-hidden rounded-lg bg-surface-2"
            aria-label={`Ver ${item.nombre}`}
          >
            {imagen ? (
              <ImagenConRespaldo
                src={imagen}
                alt={item.nombre}
                respaldo={initials(item.nombre) || "PM"}
                loading="lazy"
                className="h-full w-full object-contain p-2"
                respaldoClassName="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-ink-3"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-ink-3">
                {initials(item.nombre) || "PM"}
              </span>
            )}
          </Link>

          <div className="flex min-w-0 flex-1 flex-col">
            <span className="inline-flex w-fit rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-2">
              {etiquetaItem(item)}
            </span>
            <Link
              href={urlProducto(negocio.slug, item.productoId, referido)}
              className="focus-ring mt-0.5 min-w-0"
            >
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                {item.nombre}
              </h3>
            </Link>

            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => void reaccionar("corazon")}
                disabled={yaCorazon}
                aria-pressed={yaCorazon}
                aria-label={`Me gusta ${item.nombre}`}
                className="focus-ring inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-2 text-xs font-semibold text-ink-2 disabled:border-danger/40 disabled:text-danger"
              >
                <Heart
                  aria-hidden="true"
                  className={yaCorazon ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"}
                />
                {cuenta.corazones}
              </button>
              <button
                type="button"
                onClick={() => void reaccionar("fuego")}
                disabled={yaFuego}
                aria-pressed={yaFuego}
                aria-label={`Me interesa mucho ${item.nombre}`}
                className="focus-ring inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-2 text-xs font-semibold text-ink-2 disabled:border-amber/40 disabled:text-amber"
              >
                <Flame
                  aria-hidden="true"
                  className={yaFuego ? "h-4 w-4 fill-amber text-amber" : "h-4 w-4"}
                />
                {cuenta.fuegos}
              </button>
              <button
                type="button"
                onClick={() => void compartir()}
                aria-label={`Compartir ${item.nombre}`}
                className="focus-ring inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-2 text-xs font-semibold text-ink-2"
              >
                <Share2 aria-hidden="true" className="h-4 w-4" />
                {cuenta.compartidos}
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-line p-2.5">
          <div className="flex gap-1.5">
            <label htmlFor={`testeo-mensaje-${item.productoId}`} className="sr-only">
              Mensaje privado para la dueña
            </label>
            <input
              id={`testeo-mensaje-${item.productoId}`}
              value={mensaje}
              maxLength={140}
              onChange={(evento) => setMensaje(evento.target.value)}
              placeholder="¿Querés contarle algo a la dueña?"
              className="focus-ring min-h-[40px] min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 text-xs text-ink placeholder:text-ink-3"
            />
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={enviando || !mensaje.trim()}
              className="focus-ring inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-md bg-ink px-2.5 text-xs font-semibold text-paper disabled:opacity-50"
            >
              <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
              Enviar
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[10px] text-ink-3">
              {mensaje.length}/140 · privado para la dueña
            </span>
            {aviso ? <span className="text-[10px] font-medium text-accent">{aviso}</span> : null}
          </div>
          {error ? (
            <p role="alert" className="mt-1 text-xs font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
