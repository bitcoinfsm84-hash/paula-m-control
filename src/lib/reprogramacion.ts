import type { Cuota, ReprogramacionCuota } from "@/types/models";

/** Limpia la nota de acuerdo: texto plano, espacios simples y tope de 120. */
export function sanitizarNotaPromesa(nota: string | null | undefined): string {
  return String(nota ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/**
 * Aplica una reprogramación a una cuota impaga.
 *
 * Es una función pura: no guarda ni sincroniza. El hook de datos valida fecha,
 * permisos y saldo, y luego persiste el resultado como un UPDATE normal.
 */
export function aplicarReprogramacion(
  cuota: Cuota,
  datos: {
    fechaNueva: string;
    nota?: string | null;
    ahora: string;
    usuarioId?: string | null;
  },
): Cuota {
  const nota = sanitizarNotaPromesa(datos.nota);
  const evento: ReprogramacionCuota = {
    id: crypto.randomUUID(),
    fecha_original: cuota.fecha_vencimiento,
    fecha_nueva: datos.fechaNueva,
    nota: nota || null,
    reprogramada_en: datos.ahora,
    reprogramada_por: datos.usuarioId ?? null,
  };
  const historial = Array.isArray(cuota.historial_reprogramaciones)
    ? cuota.historial_reprogramaciones
    : [];

  return {
    ...cuota,
    fecha_vencimiento: datos.fechaNueva,
    estado: "pendiente",
    nota_promesa: nota || null,
    reprogramada_en: datos.ahora,
    historial_reprogramaciones: [...historial, evento].slice(-50),
    updated_at: datos.ahora,
  };
}
