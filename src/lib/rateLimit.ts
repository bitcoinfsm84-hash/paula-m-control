/**
 * Limitador de peticiones en memoria para el middleware.
 *
 * Es deliberadamente simple y sin dependencias:
 * - ventana fija por clave (IP + scope);
 * - no usa timers ni estado global de Node;
 * - funciona en el runtime Edge de Next.js.
 *
 * LIMITACIÓN IMPORTANTE: en Vercel cada instancia/región tiene su propia
 * memoria. Esto frena fuerza bruta y abuso básico, pero para protección
 * distribuida a gran escala hay que usar un store compartido (Upstash, Redis
 * o una tabla con RPC atómica).
 */

export interface ResultadoLimite {
  permitido: boolean;
  restante: number;
  /** Segundos que faltan para que la ventana se reinicie. */
  reintentarEnSegundos: number;
}

interface Ventana {
  conteo: number;
  reiniciaEn: number;
}

export interface Limitador {
  consumir(clave: string, ahora?: number): ResultadoLimite;
  reiniciar(): void;
}

export function crearLimitador(opciones: {
  limite: number;
  ventanaMs: number;
  maxClaves?: number;
}): Limitador {
  const limite = Math.max(1, Math.floor(opciones.limite));
  const ventanaMs = Math.max(1000, Math.floor(opciones.ventanaMs));
  const maxClaves = Math.max(100, Math.floor(opciones.maxClaves ?? 10_000));
  const ventanas = new Map<string, Ventana>();

  function limpiarVencidas(ahora: number): void {
    if (ventanas.size < maxClaves) return;
    for (const [clave, ventana] of ventanas) {
      if (ventana.reiniciaEn <= ahora) ventanas.delete(clave);
    }
    // Si todavía está lleno, descartamos las claves más viejas.
    while (ventanas.size >= maxClaves) {
      const primera = ventanas.keys().next().value;
      if (primera === undefined) break;
      ventanas.delete(primera);
    }
  }

  return {
    consumir(clave: string, ahora = Date.now()): ResultadoLimite {
      const claveSegura = clave.slice(0, 200) || "sin-clave";
      limpiarVencidas(ahora);

      const actual = ventanas.get(claveSegura);
      if (!actual || actual.reiniciaEn <= ahora) {
        ventanas.set(claveSegura, {
          conteo: 1,
          reiniciaEn: ahora + ventanaMs,
        });
        return {
          permitido: true,
          restante: limite - 1,
          reintentarEnSegundos: Math.ceil(ventanaMs / 1000),
        };
      }

      if (actual.conteo >= limite) {
        return {
          permitido: false,
          restante: 0,
          reintentarEnSegundos: Math.max(
            1,
            Math.ceil((actual.reiniciaEn - ahora) / 1000),
          ),
        };
      }

      actual.conteo += 1;
      return {
        permitido: true,
        restante: Math.max(0, limite - actual.conteo),
        reintentarEnSegundos: Math.max(
          1,
          Math.ceil((actual.reiniciaEn - ahora) / 1000),
        ),
      };
    },

    reiniciar(): void {
      ventanas.clear();
    },
  };
}
