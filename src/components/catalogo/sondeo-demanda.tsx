"use client";

import { useEffect, useState } from "react";

import { porcentajeSondeo, sumarVotoSondeo, type SondeoPublico } from "@/lib/sondeos";
import { votoYaEmitido, votarSondeo } from "@/lib/sondeosNube";

/**
 * F3b: sondeo de demanda en la vidriera pública.
 * Voto anónimo y agregado; el navegador recuerda si ya votó.
 */
export function SondeoDemanda({ sondeo }: { sondeo: SondeoPublico }) {
  const [votos, setVotos] = useState<number[]>(
    sondeo.opciones.map((opcion) => opcion.votos),
  );
  const [votado, setVotado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  // Honeypot: sólo un bot completa este campo oculto.
  const [trampa, setTrampa] = useState("");

  useEffect(() => {
    if (votoYaEmitido(sondeo.id)) setVotado(true);
  }, [sondeo.id]);

  const total = votos.reduce((suma, valor) => suma + valor, 0);

  const votar = async (indice: number) => {
    if (votado || enviando) return;
    if (trampa.trim()) return;
    setEnviando(true);
    setError("");
    const resultado = await votarSondeo(sondeo.id, indice);
    setEnviando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos registrar tu voto.");
      return;
    }
    if (resultado.votos && resultado.votos.length === votos.length) {
      setVotos(resultado.votos);
    } else {
      setVotos((actuales) => sumarVotoSondeo(actuales, indice));
    }
    setVotado(true);
  };

  return (
    <section
      aria-labelledby="sondeo-demanda"
      className="mt-4 rounded-lg border border-line bg-surface p-3"
    >
      <p className="eyebrow">Sondeo</p>
      <h2
        id="sondeo-demanda"
        className="mt-0.5 font-display text-base leading-snug text-ink"
      >
        {sondeo.pregunta}
      </h2>

      <div className="mt-2 space-y-1.5">
        <input
          type="text"
          name="sitio_web"
          value={trampa}
          onChange={(evento) => setTrampa(evento.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          aria-label="Campo de seguridad"
          className="hidden"
        />
        {sondeo.opciones.map((opcion, indice) => {
          const votosOpcion = votos[indice] ?? 0;
          const porcentaje = porcentajeSondeo(votosOpcion, total);

          if (votado) {
            return (
              <div
                key={`${opcion.texto}-${indice}`}
                className="relative overflow-hidden rounded-md border border-line bg-surface-2/60"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 bg-accent-soft"
                  style={{ width: `${porcentaje}%` }}
                />
                <span className="relative flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-ink">{opcion.texto}</span>
                  <span className="shrink-0 text-xs font-semibold text-ink-2 tabular">
                    {porcentaje}% · {votosOpcion}
                  </span>
                </span>
              </div>
            );
          }

          return (
            <button
              key={`${opcion.texto}-${indice}`}
              type="button"
              onClick={() => void votar(indice)}
              disabled={enviando}
              className="focus-ring flex w-full items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2 text-left text-sm font-medium text-ink transition hover:border-line-strong disabled:opacity-60"
            >
              <span className="min-w-0 truncate">{opcion.texto}</span>
              <span className="shrink-0 text-xs text-ink-3">
                {enviando ? "…" : "Votar"}
              </span>
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-ink-3">
        {votado
          ? `Gracias, ya votaste · ${total} voto${total === 1 ? "" : "s"}`
          : "Tu voto es anónimo."}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}
