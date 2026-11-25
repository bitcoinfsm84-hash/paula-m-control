/**
 * Límite de tiempo para consultas al backend.
 *
 * No cancela la petición (Supabase sigue su curso), pero evita que una pantalla
 * quede en esqueleto para siempre cuando la red está lenta o caída. Se usa para
 * lecturas del panel (equipo, comisiones, invitaciones), no para escrituras.
 */
export async function conTimeout<T>(
  promesa: PromiseLike<T>,
  ms = 7_000,
  mensaje = "La consulta tardó demasiado. Revisá la conexión y probá de nuevo.",
): Promise<T> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promesa),
      new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(mensaje)), ms);
      }),
    ]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}
