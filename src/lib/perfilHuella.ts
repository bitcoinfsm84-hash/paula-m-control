import { almacenDispositivo, type Almacen } from "./almacenDispositivo.ts";

/**
 * Huella del perfil para no re-subirlo cuando no cambió (F2).
 *
 * Antes, cada apertura de la app hacía un `upsert` a `profiles` aunque los
 * datos fueran idénticos. Con la huella, sólo se sube si el contenido cambió
 * (o si nunca se subió en este dispositivo).
 */

export interface PerfilParaHuella {
  nombre: string | null;
  negocioNombre: string | null;
  email: string | null;
  direccion: string | null;
  foto: string | null;
  telefonoNegocio: string | null;
  telefonoPersonal: string | null;
}

const PREFIJO = "pm.perfil.subido.";

function claveDe(uid: string): string {
  return `${PREFIJO}${uid}`;
}

/** Huella estable del contenido (el orden importa y es fijo). */
export function huellaPerfil(perfil: PerfilParaHuella): string {
  return JSON.stringify([
    perfil.nombre ?? "",
    perfil.negocioNombre ?? "",
    perfil.email ?? "",
    perfil.direccion ?? "",
    perfil.foto ?? "",
    perfil.telefonoNegocio ?? "",
    perfil.telefonoPersonal ?? "",
  ]);
}

/** ¿Este dispositivo ya subió exactamente este contenido? */
export function perfilYaSubido(
  uid: string,
  huella: string,
  almacen: Almacen | null = almacenDispositivo(),
): boolean {
  if (!almacen) return false;
  try {
    return almacen.getItem(claveDe(uid)) === huella;
  } catch {
    return false;
  }
}

/** Recuerda que este contenido ya está en la nube. */
export function marcarPerfilSubido(
  uid: string,
  huella: string,
  almacen: Almacen | null = almacenDispositivo(),
): void {
  if (!almacen) return;
  try {
    almacen.setItem(claveDe(uid), huella);
  } catch {
    /* almacenamiento lleno o bloqueado: se vuelve a intentar la próxima */
  }
}

/** Olvida la marca (logout, cambio de cuenta o tests). */
export function olvidarPerfilSubido(
  uid: string,
  almacen: Almacen | null = almacenDispositivo(),
): void {
  if (!almacen) return;
  try {
    almacen.removeItem(claveDe(uid));
  } catch {
    /* sin almacenamiento */
  }
}
