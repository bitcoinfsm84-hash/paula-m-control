"use client";

import { useSettings } from "@/hooks/useData";
import {
  faltaPerfil,
  perfilCompleto,
  textoFaltaPerfil,
  type DatosPerfil,
} from "@/lib/perfil";

/**
 * Estado del perfil del usuario actual (Fase 57 / P5b).
 *
 * Se basa en las settings locales (sincronizadas con `profiles`), así el
 * candado de compartir y el formulario hablan del mismo dato.
 */
export function usePerfilCompleto(): DatosPerfil & {
  completo: boolean;
  falta: ReturnType<typeof faltaPerfil>;
  textoFalta: string;
} {
  const { settings } = useSettings();
  const datos: DatosPerfil = {
    nombre: settings.perfilNombre,
    telefono: settings.perfilTelefono,
  };
  const completo = perfilCompleto(datos);
  const falta = faltaPerfil(datos);

  return {
    ...datos,
    completo,
    falta,
    textoFalta: textoFaltaPerfil(falta),
  };
}
