export const MAX_CANTIDAD_CONTROL = 99;

export interface EstadoControlCantidad {
  modo: "agregar" | "control";
  cantidad: number;
  tope: number;
  puedeSumar: boolean;
  puedeRestar: boolean;
}

/**
 * Estado único para la grilla y la promo relámpago.
 * En cero se vuelve al botón Agregar; el tope respeta stock y el límite duro.
 */
export function estadoControlCantidad(
  cantidad: number,
  stock: number,
): EstadoControlCantidad {
  const actual = Math.max(
    0,
    Math.trunc(Number.isFinite(cantidad) ? cantidad : 0),
  );
  const tope = Math.min(
    MAX_CANTIDAD_CONTROL,
    Math.max(0, Math.trunc(Number.isFinite(stock) ? stock : 0)),
  );

  if (actual <= 0) {
    return {
      modo: "agregar",
      cantidad: 0,
      tope,
      puedeSumar: tope > 0,
      puedeRestar: false,
    };
  }

  const cantidadVisible = Math.min(actual, Math.max(1, tope));
  return {
    modo: "control",
    cantidad: cantidadVisible,
    tope,
    puedeSumar: actual < tope,
    puedeRestar: true,
  };
}
