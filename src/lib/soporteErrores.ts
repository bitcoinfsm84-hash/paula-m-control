/**
 * Mensajes de error de la Edge Function de soporte.
 *
 * Cuando la función no está desplegada, Supabase devuelve un 404 y el SDK de
 * `functions.invoke` lo muestra crudo como "Failed to send a request to the
 * Edge Function". Acá lo traducimos a una indicación accionable.
 */

export function mensajeErrorInvocacionSoporte(
  mensaje: string | null | undefined,
  status?: number,
  detalle?: string | null,
): string {
  const propio = String(detalle ?? "").trim();
  if (propio) return propio;

  const crudo = String(mensaje ?? "").trim();
  const noDesplegada =
    status === 404 ||
    /failed to send a request|failed to fetch|networkerror|fetch failed/i.test(
      crudo,
    );

  if (noDesplegada) {
    return "No pudimos contactar la función de soporte (impersonar). Revisá que esté desplegada en Supabase (`supabase functions deploy impersonar --no-verify-jwt`) y que la URL del proyecto sea la correcta.";
  }

  return crudo || "No pudimos contactar la función de soporte.";
}
