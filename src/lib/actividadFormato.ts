/** Formato compacto para el feed de actividad (sin dependencias de React). */
export function formatRelativeShort(
  fecha: string | null | undefined,
  ahora: Date = new Date(),
): string {
  if (!fecha) return "ahora";

  const instante = new Date(fecha);
  if (Number.isNaN(instante.getTime())) return "ahora";

  const segundos = Math.max(0, Math.round((ahora.getTime() - instante.getTime()) / 1000));
  if (segundos < 60) return "hace instantes";

  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;

  const dias = Math.floor(horas / 24);
  if (dias < 7) return `hace ${dias} d`;

  return instante.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
  });
}
