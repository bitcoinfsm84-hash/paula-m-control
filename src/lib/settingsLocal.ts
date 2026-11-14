import { db } from "@/db/dexie";
import { DEFAULT_SETTINGS, SETTINGS_KEY, type Settings } from "@/lib/constants";

/**
 * Lectura/escritura de la configuración local (incluye el perfil).
 *
 * Vive aparte de `useData` para que la sincronización del perfil pueda leer y
 * escribir settings sin crear dependencias circulares.
 */

export function decodificarSettings(valor: string | undefined): Settings {
  if (!valor) return { ...DEFAULT_SETTINGS };
  try {
    const parseado = JSON.parse(valor) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...parseado };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function leerSettings(): Promise<Settings> {
  const fila = await db.settings.get(SETTINGS_KEY);
  return decodificarSettings(fila?.value);
}

export async function escribirSettings(settings: Settings): Promise<void> {
  await db.settings.put({
    key: SETTINGS_KEY,
    value: JSON.stringify(settings),
    updated_at: new Date().toISOString(),
  });
}
