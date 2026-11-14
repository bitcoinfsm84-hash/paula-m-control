/**
 * Copiar al portapapeles con fallback para navegadores viejos o sin permiso.
 *
 * Lo comparten el modal de invitación y la lista de pendientes. Devuelve
 * `false` si no se pudo copiar (la UI muestra el link para copiar a mano).
 */

function copiarConSeleccion(texto: string): boolean {
  if (typeof document === "undefined") return false;

  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copiado = document.execCommand("copy");
    document.body.removeChild(area);
    return copiado;
  } catch {
    return false;
  }
}

export async function copiarAlPortapapeles(texto: string): Promise<boolean> {
  const limpio = (texto ?? "").trim();
  if (!limpio) return false;

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(limpio);
      return true;
    }
  } catch {
    // Permiso denegado o portapapeles bloqueado: probamos el fallback.
  }

  return copiarConSeleccion(limpio);
}
