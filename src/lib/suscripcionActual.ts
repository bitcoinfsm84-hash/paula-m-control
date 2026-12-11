// Import relativo con extensión `.ts`: este módulo también corre con
// `node --test` (no resuelve el alias `@/`).
import {
  diasRestantesHasta,
  estaVencida,
  evaluarSuscripcion,
  type EstadoSuscripcion,
  type MotivoBloqueo,
  type PlanSuscripcion,
  type Suscripcion,
  type UsoSuscripcion,
} from "./suscripcion.ts";

/**
 * Estado de la suscripción en memoria + cache del dispositivo.
 *
 * La capa de datos y las pantallas lo leen de forma sincrónica (por ejemplo,
 * para bloquear un alta) sin esperar a la red. El `SuscripcionProvider` lo
 * mantiene actualizado; si todavía no resolvió (`null`) **no se bloquea nada**
 * para no romper la app offline.
 */

export const SUSCRIPCION_SETTINGS_KEY = "app.suscripcion.actual";

let actual: Suscripcion | null = null;
const oyentes = new Set<(suscripcion: Suscripcion | null) => void>();

/** Suscripción vigente (sincrónico). `null` = todavía no se resolvió. */
export function getSuscripcionActual(): Suscripcion | null {
  return actual;
}

/** Deja la suscripción vigente y avisa a los suscriptores. */
export function setSuscripcionActual(siguiente: Suscripcion | null): void {
  const anterior = actual;
  actual = siguiente;

  if (
    anterior === siguiente ||
    (anterior !== null &&
      siguiente !== null &&
      anterior.negocioId === siguiente.negocioId &&
      anterior.estado === siguiente.estado &&
      anterior.estadoEfectivo === siguiente.estadoEfectivo &&
      anterior.fechaVencimiento === siguiente.fechaVencimiento &&
      anterior.saldoDisponible === siguiente.saldoDisponible &&
      anterior.bloqueada === siguiente.bloqueada &&
      // Fase A: un cambio de licencia Founder también tiene que notificar.
      Boolean(anterior.esLifetime) === Boolean(siguiente.esLifetime) &&
      Boolean(anterior.limitesIlimitados) ===
        Boolean(siguiente.limitesIlimitados) &&
      anterior.uso.empleados === siguiente.uso.empleados &&
      anterior.uso.revendedores === siguiente.uso.revendedores)
  ) {
    return;
  }

  for (const oyente of [...oyentes]) {
    try {
      oyente(actual);
    } catch {
      /* un suscriptor roto no rompe la app */
    }
  }
}

export function subscribeSuscripcion(
  oyente: (suscripcion: Suscripcion | null) => void,
): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function limpiarSuscripcionActual(): void {
  setSuscripcionActual(null);
}

/** ¿Hay que bloquear altas? Sólo si el estado ya se resolvió y está bloqueado. */
export function suscripcionBloqueada(): boolean {
  return actual?.bloqueada === true;
}

/** Mensaje de bloqueo vigente (o el genérico si no hay datos). */
export function motivoSuscripcionActual(): MotivoBloqueo | null {
  return actual?.motivo ?? null;
}

/* -------------------------------------------------------------------------- */
/* Cache en `settings` (offline)                                              */
/* -------------------------------------------------------------------------- */

/** Serializa para IndexedDB (todo lo de la UI ya es JSON). */
export function serializarSuscripcion(suscripcion: Suscripcion): string {
  return JSON.stringify(suscripcion);
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function estadoDe(valor: unknown): EstadoSuscripcion {
  return valor === "trial" ||
    valor === "activo" ||
    valor === "vencido" ||
    valor === "cancelado"
    ? valor
    : "trial";
}

function planDe(valor: unknown): PlanSuscripcion | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  const id = texto(fila.id);
  if (!id) return null;
  return {
    id,
    codigo: texto(fila.codigo) ?? undefined,
    nombre: texto(fila.nombre) ?? "Plan",
    precioUsd: numero(fila.precioUsd),
    limiteEmpleados: Math.max(0, Math.trunc(numero(fila.limiteEmpleados))),
    limiteRevendedores: Math.max(0, Math.trunc(numero(fila.limiteRevendedores))),
    limiteProductos: Math.max(0, Math.trunc(numero(fila.limiteProductos ?? 30))),
    liberaLanding: fila.liberaLanding === true,
    temasLanding: Array.isArray(fila.temasLanding)
      ? (fila.temasLanding as string[])
      : [],
    disenosLanding: Array.isArray(fila.disenosLanding)
      ? (fila.disenosLanding as string[])
      : [],
    diasDuracion: Math.max(1, Math.trunc(numero(fila.diasDuracion))),
    activo:
      fila.activo === undefined
        ? undefined
        : fila.activo === true || fila.activo === "true",
    esGratis:
      fila.esGratis === true ||
      numero(fila.precioUsd) === 0 ||
      texto(fila.codigo) === "freemium",
  };
}

function usoDe(valor: unknown): UsoSuscripcion {
  if (typeof valor !== "object" || valor === null) {
    return { administradores: 0, empleados: 0, revendedores: 0 };
  }
  const fila = valor as Record<string, unknown>;
  return {
    administradores: Math.max(0, Math.trunc(numero(fila.administradores))),
    empleados: Math.max(0, Math.trunc(numero(fila.empleados))),
    revendedores: Math.max(0, Math.trunc(numero(fila.revendedores))),
  };
}

/**
 * Reconstruye una suscripción cacheada de forma defensiva y **recalcula** el
 * bloqueo con la fecha actual (un cache de ayer no puede decir "al día").
 */
export function deserializarSuscripcion(
  valor: string | null | undefined,
): Suscripcion | null {
  if (!valor) return null;

  try {
    const datos = JSON.parse(valor) as Partial<Suscripcion>;
    const negocioId = texto(datos.negocioId);
    const fechaVencimiento = texto(datos.fechaVencimiento);
    const plan = planDe(datos.plan);
    if (!negocioId || !fechaVencimiento || !plan) return null;

    const uso = usoDe(datos.uso);
    const estado = estadoDe(datos.estado);
    const saldoDisponible = Math.max(0, numero(datos.saldoDisponible));
    const esLifetime = datos.esLifetime === true;
    const esPruebaPro = datos.esPruebaPro === true;
    const esGratis =
      !esPruebaPro && (datos.esGratis === true || plan.esGratis === true);
    const proTrialHasta = texto(datos.proTrialHasta);
    const proTrialUsado = datos.proTrialUsado === true;
    const fechaVisibleHasta = texto(datos.fechaVisibleHasta) ?? fechaVencimiento;
    const evaluado = evaluarSuscripcion({
      estado,
      fechaVencimiento,
      saldoDisponible,
      esLifetime,
      esGratis,
      esPruebaPro,
      proTrialHasta,
    });

    return {
      negocioId,
      nombreNegocio: texto(datos.nombreNegocio) ?? "",
      plan,
      esLifetime,
      lifetimeOtorgadoEn: texto(datos.lifetimeOtorgadoEn),
      lifetimeMotivo: texto(datos.lifetimeMotivo),
      // Cache viejo (Fase 24): si era Founder, los límites ya eran ilimitados.
      limitesIlimitados: datos.limitesIlimitados === true || esLifetime,
      estado,
      esGratis,
      esPruebaPro,
      proTrialHasta,
      proTrialUsado,
      estadoEfectivo: evaluado.estadoEfectivo,
      fechaInicio: texto(datos.fechaInicio),
      fechaVencimiento,
      fechaVisibleHasta,
      diasVisiblesRestantes: diasRestantesHasta(fechaVisibleHasta),
      enGracia:
        fechaVisibleHasta !== null &&
        estaVencida(fechaVisibleHasta) &&
        !evaluado.vencida,
      saldoDisponible,
      diasRestantes: evaluado.diasRestantes,
      vencida: evaluado.vencida,
      bloqueada: evaluado.bloqueada,
      motivo: evaluado.motivo,
      uso,
      limites: {
        empleados: plan.limiteEmpleados,
        revendedores: plan.limiteRevendedores,
        productos: plan.limiteProductos ?? 30,
      },
      consultadoEn:
        texto(datos.consultadoEn) ?? new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}
