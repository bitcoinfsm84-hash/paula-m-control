"use client";

import type { CSSProperties } from "react";

import { SimboloFestivo } from "./simbolos-festivos";
import {
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_Z_INDEX,
  debeMostrarCaidaFestiva,
  simbolosCaidaOcasion,
  type OcasionEstacional,
} from "@/lib/calendarioEstacional";

/** Posiciones fijas: mismo render en servidor y cliente, sin saltos. */
const PARTICULAS = [
  { left: 4, top: 7, size: 20, duration: 24, delay: -3, drift: 18, giro: 18 },
  { left: 18, top: 31, size: 15, duration: 29, delay: -11, drift: -14, giro: -22 },
  { left: 33, top: 12, size: 24, duration: 27, delay: -17, drift: 22, giro: 26 },
  { left: 48, top: 53, size: 16, duration: 32, delay: -7, drift: -20, giro: -16 },
  { left: 61, top: 21, size: 21, duration: 26, delay: -21, drift: 12, giro: 20 },
  { left: 75, top: 64, size: 15, duration: 30, delay: -13, drift: -16, giro: -25 },
  { left: 88, top: 16, size: 22, duration: 28, delay: -5, drift: 20, giro: 24 },
  { left: 9, top: 72, size: 16, duration: 34, delay: -19, drift: 16, giro: -18 },
  { left: 41, top: 86, size: 20, duration: 27, delay: -9, drift: -22, giro: 22 },
  { left: 82, top: 78, size: 14, duration: 31, delay: -15, drift: 14, giro: -20 },
  { left: 25, top: 43, size: 18, duration: 29, delay: -12, drift: 18, giro: 17 },
  { left: 68, top: 35, size: 17, duration: 33, delay: -4, drift: -13, giro: -21 },
] as const;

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
      {PARTICULAS.map((particula, indice) => {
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
