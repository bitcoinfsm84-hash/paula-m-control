"use client";

import type { CSSProperties } from "react";

import { Adorno } from "./insignia-ocasion";
import {
  debeMostrarCaidaFestiva,
  motivoOcasion,
  type OcasionEstacional,
} from "@/lib/calendarioEstacional";

/** Posiciones fijas: mismo render en servidor y cliente, sin saltos. */
const PARTICULAS = [
  { left: 4, top: 7, size: 22, duration: 22, delay: -3, drift: 18, giro: 18 },
  { left: 18, top: 31, size: 16, duration: 28, delay: -11, drift: -14, giro: -22 },
  { left: 33, top: 12, size: 28, duration: 25, delay: -17, drift: 22, giro: 26 },
  { left: 48, top: 53, size: 18, duration: 31, delay: -7, drift: -20, giro: -16 },
  { left: 61, top: 21, size: 24, duration: 24, delay: -21, drift: 12, giro: 20 },
  { left: 75, top: 64, size: 17, duration: 29, delay: -13, drift: -16, giro: -25 },
  { left: 88, top: 16, size: 26, duration: 27, delay: -5, drift: 20, giro: 24 },
  { left: 9, top: 72, size: 18, duration: 33, delay: -19, drift: 16, giro: -18 },
  { left: 41, top: 86, size: 22, duration: 26, delay: -9, drift: -22, giro: 22 },
  { left: 82, top: 78, size: 15, duration: 30, delay: -15, drift: 14, giro: -20 },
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
  const motivo = motivoOcasion(ocasion.id);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden"
    >
      {PARTICULAS.map((particula, indice) => (
        <span
          key={`${ocasion.id}-${indice}`}
          className="caida-festiva absolute block"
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
          <Adorno motivo={motivo} className="h-full w-full" />
        </span>
      ))}
    </div>
  );
}
