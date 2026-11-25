/**
 * Novedades del Superadmin (Fase 88).
 *
 * Módulo puro (sin Supabase ni React): normaliza la respuesta de
 * `admin_novedades()` y expone contadores/últimos eventos para el badge y la
 * card del Overview. La RPC se cachea 5 min en el navegador.
 */

export interface EventoNovedad {
  id: number;
  accion: string;
  entidadEmail: string | null;
  creadoEn: string | null;
}

export interface NovedadesSuperadmin {
  dias: number;
  negocios: number;
  usuarios: number;
  empleadas: number;
  revendedoras: number;
  leadsNuevos: number;
  leadsPendientes: number;
  leadsConvertidos: number;
  ultimos: EventoNovedad[];
}

export function novedadesVacias(dias = 7): NovedadesSuperadmin {
  return {
    dias,
    negocios: 0,
    usuarios: 0,
    empleadas: 0,
    revendedoras: 0,
    leadsNuevos: 0,
    leadsPendientes: 0,
    leadsConvertidos: 0,
    ultimos: [],
  };
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function evento(valor: unknown): EventoNovedad | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  const id = Number(fila.id);
  if (!Number.isFinite(id)) return null;
  return {
    id,
    accion: typeof fila.accion === "string" ? fila.accion : "",
    entidadEmail:
      typeof fila.entidad_email === "string" && fila.entidad_email
        ? fila.entidad_email
        : null,
    creadoEn:
      typeof fila.creado_en === "string" && fila.creado_en
        ? fila.creado_en
        : null,
  };
}

/** `null` si la RPC no está disponible o respondió error. */
export function parseNovedades(valor: unknown): NovedadesSuperadmin | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  if (fila.ok !== true) return null;

  const ultimos = Array.isArray(fila.ultimos)
    ? fila.ultimos
        .map(evento)
        .filter((item): item is EventoNovedad => item !== null)
        .slice(0, 5)
    : [];

  return {
    dias: numero(fila.dias) || 7,
    negocios: numero(fila.negocios),
    usuarios: numero(fila.usuarios),
    empleadas: numero(fila.empleadas),
    revendedoras: numero(fila.revendedoras),
    leadsNuevos: numero(fila.leads_nuevos),
    leadsPendientes: numero(fila.leads_pendientes),
    leadsConvertidos: numero(fila.leads_convertidos),
    ultimos,
  };
}

/** Total de altas nuevas del período (sin contar pendientes históricos). */
export function totalNovedades(novedades: NovedadesSuperadmin): number {
  return (
    novedades.negocios +
    novedades.usuarios +
    novedades.empleadas +
    novedades.revendedoras +
    novedades.leadsNuevos
  );
}

export function hayNovedades(novedades: NovedadesSuperadmin): boolean {
  return totalNovedades(novedades) > 0 || novedades.leadsPendientes > 0;
}
