"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { SimboloFestivo } from "./simbolos-festivos";
import {
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_Z_INDEX,
  PARTICULAS_CAIDA_FESTIVA,
  debeMostrarCaidaFestiva,
  seleccionarSimbolosCaida,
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
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    setMontado(true);
  }, []);

  if (!montado || !debeMostrarCaidaFestiva(ocasion) || !ocasion) return null;
  const simbolos = seleccionarSimbolosCaida(
    simbolosCaidaOcasion(ocasion.id),
    PARTICULAS_CAIDA_FESTIVA.length,
  );

  const capa = (
    <div
      aria-hidden="true"
      data-caida-festiva="true"
      data-caida-montaje="body"
      className="caida-festiva-capa pointer-events-none fixed inset-y-0 select-none overflow-hidden"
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

  return createPortal(capa, document.body);
}
