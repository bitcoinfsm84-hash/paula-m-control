import type { Settings } from "@/lib/constants";
import { escribirSettings, leerSettings } from "@/lib/settingsLocal";
import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import {
  huellaPerfil,
  marcarPerfilSubido,
  perfilYaSubido,
} from "./perfilHuella.ts";

/**
 * Sincronización del perfil (foto y datos personales) con Supabase.
 *
 * - La copia local (IndexedDB) sigue siendo la fuente para los comprobantes.
 * - Al guardar el perfil se sube a `profiles` en segundo plano (si hay sesión).
 * - Al iniciar sesión en otro equipo se baja la copia de la nube.
 *
 * Columnas necesarias en `profiles`:
 *   contacto_email, perfil_direccion, foto_url (ver schema.sql / migración).
 * Si no existen, se ignora el error y la app sigue funcionando en local.
 */

interface PerfilNubeRow {
  nombre: string | null;
  negocio_nombre: string | null;
  telefono: string | null;
  telefono_personal: string | null;
  contacto_email: string | null;
  perfil_direccion: string | null;
  foto_url: string | null;
  updated_at: string | null;
}

function tienePerfilLocal(settings: Settings): boolean {
  return Boolean(
    settings.perfilNombre ||
      settings.perfilEmail ||
      settings.perfilDireccion ||
      settings.perfilFoto ||
      settings.negocioTelefono,
  );
}

export async function subirPerfilNube(settings?: Settings): Promise<void> {
  const cliente = getSupabaseClient();
  if (!cliente) return;

  const sesion = await getSupabaseSession();
  const uid = sesion?.user?.id;
  if (!uid) return;

  const local = settings ?? (await leerSettings());
  const actualizadoEn =
    local.perfilActualizadoEn || new Date().toISOString();

  // F2: si este dispositivo ya subió exactamente este contenido, no repetimos
  // el POST en cada apertura de la app.
  const huella = huellaPerfil({
    nombre: local.perfilNombre || null,
    negocioNombre: local.negocioNombre || null,
    email: local.perfilEmail || null,
    direccion: local.perfilDireccion || null,
    foto: local.perfilFoto || null,
    telefonoNegocio: local.negocioTelefono || null,
    telefonoPersonal: local.perfilTelefono || null,
  });
  if (perfilYaSubido(uid, huella)) return;

  const { error } = await cliente.from("profiles").upsert(
    {
      id: uid,
      nombre: local.perfilNombre || null,
      negocio_nombre: local.negocioNombre || null,
      telefono: local.negocioTelefono || null,
      contacto_email: local.perfilEmail || null,
      perfil_direccion: local.perfilDireccion || null,
      foto_url: local.perfilFoto || null,
      telefono_personal: local.perfilTelefono || null,
      updated_at: actualizadoEn,
    },
    { onConflict: "id" },
  );

  if (error) {
    // Si el esquema no tiene las columnas extendidas, marcar igual: el error
    // es permanente y reintentarlo en cada carga sólo suma POST y logs.
    if (/column|does not exist|PGRST204|42703/i.test(error.message)) {
      marcarPerfilSubido(uid, huella);
    }
    // Si el SQL del perfil extendido no se corrió, no rompemos la app local.
    console.warn("[perfil] no se pudo sincronizar:", error.message);
    return;
  }

  marcarPerfilSubido(uid, huella);
}

export async function descargarPerfilNube(): Promise<PerfilNubeRow | null> {
  const cliente = getSupabaseClient();
  if (!cliente) return null;

  const sesion = await getSupabaseSession();
  const uid = sesion?.user?.id;
  if (!uid) return null;

  const { data, error } = await cliente
    .from("profiles")
    .select(
      "nombre, negocio_nombre, telefono, telefono_personal, contacto_email, perfil_direccion, foto_url, updated_at",
    )
    .eq("id", uid)
    .maybeSingle();

  if (error || !data) return null;
  return data as PerfilNubeRow;
}

/**
 * Sincroniza al abrir la app:
 * - Si la nube tiene datos más nuevos (o el local está vacío), baja y aplica.
 * - Si el local tiene datos más nuevos, sube.
 */
export async function sincronizarPerfilNube(): Promise<void> {
  const nube = await descargarPerfilNube();
  if (!nube) return;

  const local = await leerSettings();
  const localTs = local.perfilActualizadoEn || "";
  const nubeTs = nube.updated_at || "";
  const nubeTieneDatos = Boolean(
    nube.nombre ||
      nube.negocio_nombre ||
      nube.contacto_email ||
      nube.perfil_direccion ||
      nube.foto_url ||
      nube.telefono ||
      nube.telefono_personal,
  );

  if (!nubeTieneDatos) {
    if (tienePerfilLocal(local)) await subirPerfilNube(local);
    return;
  }

  if (!tienePerfilLocal(local) || nubeTs > localTs) {
    const fusionado: Settings = {
      ...local,
      perfilNombre: nube.nombre ?? "",
      perfilEmail: nube.contacto_email ?? "",
      perfilDireccion: nube.perfil_direccion ?? "",
      perfilTelefono: nube.telefono_personal ?? "",
      perfilFoto: nube.foto_url ?? "",
      negocioNombre: nube.negocio_nombre || local.negocioNombre,
      negocioTelefono: nube.telefono ?? local.negocioTelefono,
      perfilActualizadoEn: nubeTs || local.perfilActualizadoEn,
    };
    await escribirSettings(fusionado);
    return;
  }

  if (tienePerfilLocal(local)) {
    await subirPerfilNube(local);
  }
}
