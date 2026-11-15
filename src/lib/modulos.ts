export interface ModulosNegocio {
  catalogo: boolean;
  variantes: boolean;
  pitchMode: boolean;
}

export const MODULOS_DEFAULT: ModulosNegocio = {
  catalogo: true,
  variantes: true,
  pitchMode: true,
};

export function normalizarModulos(valor: unknown): ModulosNegocio {
  if (typeof valor !== "object" || valor === null) return MODULOS_DEFAULT;
  const fila = valor as Record<string, unknown>;
  return {
    catalogo: fila.catalogo !== false,
    variantes: fila.variantes !== false,
    pitchMode: fila.pitch_mode !== false,
  };
}
