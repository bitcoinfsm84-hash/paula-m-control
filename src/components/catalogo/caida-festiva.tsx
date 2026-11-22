"use client";

import type { CSSProperties } from "react";

import { SimboloFestivo } from "./simbolos-festivos";
import {
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_Z_INDEX,
  PARTICULAS_CAIDA_FESTIVA,
  debeMostrarCaidaFestiva,
  simbolosCaidaOcasion,
  type OcasionEstacional,
} from "@/lib/calendarioEstacional";

/**
 * Capa ambiental decorativa. No captura eventos, no tapa tarjetas y sólo se
 * monta mientras la ocasión está activa. En reduced-motion queda quieta.
 */
export function CaidaFestiva({
  ocasion,
}: {
  ocasion: OcasionEstacional | null | undefined;
}) {
  if (!debeMostrarCaidaFestiva(ocasion) || !ocasion) return null;
  const simbolos = simbolosCaidaOcasion(ocasion.id);

  return (
    <div
      aria-hidden="true"
      data-caida-festiva="true"
      className="pointer-events-none fixed inset-0 select-none overflow-hidden"
      style={{
        zIndex: CAIDA_FESTIVA_Z_INDEX,
        pointerEvents: CAIDA_FESTIVA_POINTER_EVENTS,
      }}
    >
      {PARTICULAS_CAIDA_FESTIVA.map((particula, indice) => {
        const simbolo = simbolos[indice % simbolos.length];
        return (
          <span
            key={`${ocasion.id}-${simbolo}-${indice}`}
            className="caida-festiva pointer-events-none absolute block"
            style={
              {
                left: `${particula.left}%`,
                top: `${particula.top}%`,
                width: particula.size,
                height: particula.size,
                "--caida-duracion": `${particula.duration}s`,
                "--caida-retraso": `${particula.delay}s`,
                "--caida-drift": `${particula.drift}px`,
                "--caida-giro": `${particula.giro}deg`,
              } as CSSProperties
            }
          >
            <SimboloFestivo
              simbolo={simbolo}
              className="pointer-events-none h-full w-full"
            />
          </span>
        );
      })}
    </div>
  );
}
