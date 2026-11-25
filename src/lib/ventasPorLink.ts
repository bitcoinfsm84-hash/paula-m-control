// Imports relativos: se testea con node --test (sin alias `@/`).

/**
 * Reporte interno "Ventas por link" (Fase 55).
 *
 * Agrupa las ventas que llegaron por el link de un miembro (`ventas.origen_ref`)
 * para que la dueña mida el rendimiento de las empleadas. **No** calcula ni paga
 * comisiones: eso sigue siendo exclusivo de las revendedoras (Fase 36).
 */

export interface VentaConOrigen {
  origen_ref?: string | null;
  total: number;
  fecha: string;
  estado?: string | null;
  /** Cuenta que cargó la venta (Fase 35). */
  creado_por?: string | null;
  /** Fase 90: monto devuelto acumulado (la venta puede ser parcial). */
  devuelto_total?: number | null;
}

export interface MiembroLink {
  usuarioId: string;
  nombre: string | null;
  rol: string;
}

export interface FilaVentaPorLink {
  /** uuid del miembro que compartió el link. */
  ref: string;
  /** Nombre del miembro (o `null` si ya no está en el equipo). */
  nombre: string | null;
  rol: string | null;
  cantidad: number;
  total: number;
  /** Fecha de la venta más reciente con ese link. */
  ultimaFecha: string;
  /** Quién cargó la venta más reciente (uuid), o `null`. */
  cargadoPor: string | null;
  /** Nombre de quien cargó la venta más reciente, o `null`. */
  cargadoPorNombre: string | null;
}

const ROLES: ReadonlyArray<string> = ["admin", "empleado", "revendedor"];

/**
 * Agrupa por `origen_ref`.
 *
 * - Ignora ventas sin link y canceladas.
 * - Si el ref no está en el equipo, la fila queda con `nombre: null` (la UI
 *   muestra "Miembro del equipo" y el uuid recortado).
 * - Ordena por total descendente y, a igual total, por cantidad y nombre.
 */
export function agruparVentasPorLink(
  ventas: readonly VentaConOrigen[],
  miembros: readonly MiembroLink[] = [],
): FilaVentaPorLink[] {
  const porUsuario = new Map<string, MiembroLink>();
  for (const miembro of miembros) {
    if (miembro?.usuarioId) porUsuario.set(miembro.usuarioId, miembro);
  }

  const mapa = new Map<string, FilaVentaPorLink>();

  for (const venta of ventas) {
    const ref = String(venta?.origen_ref ?? "").trim();
    if (!ref) continue;
    const estado = String(venta.estado ?? "").toLowerCase();
    if (estado === "cancelada" || estado === "devuelta") continue;

    const monto = Number(venta.total) - Number(venta.devuelto_total ?? 0);
    const total = Number.isFinite(monto) && monto > 0 ? monto : 0;
    const fecha = String(venta.fecha ?? "");
    const creadoPor = String(venta.creado_por ?? "").trim() || null;
    const actual = mapa.get(ref);
    const miembro = porUsuario.get(ref);

    if (!actual) {
      mapa.set(ref, {
        ref,
        nombre: miembro?.nombre?.trim() || null,
        rol: miembro && ROLES.includes(miembro.rol) ? miembro.rol : null,
        cantidad: 1,
        total,
        ultimaFecha: fecha,
        cargadoPor: creadoPor,
        cargadoPorNombre: creadoPor
          ? porUsuario.get(creadoPor)?.nombre?.trim() || null
          : null,
      });
      continue;
    }

    actual.cantidad += 1;
    actual.total += total;
    if (fecha > actual.ultimaFecha) {
      actual.ultimaFecha = fecha;
      actual.cargadoPor = creadoPor;
      actual.cargadoPorNombre = creadoPor
        ? porUsuario.get(creadoPor)?.nombre?.trim() || null
        : null;
    }
  }

  return [...mapa.values()]
    .map((fila) => ({ ...fila, total: Math.round(fila.total * 100) / 100 }))
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.cantidad - a.cantidad ||
        (a.nombre ?? "").localeCompare(b.nombre ?? "", "es"),
    );
}

/** Totales del reporte (para las tarjetas de arriba). */
export function resumenVentasPorLink(filas: readonly FilaVentaPorLink[]): {
  cantidad: number;
  total: number;
  miembros: number;
} {
  return {
    cantidad: filas.reduce((suma, fila) => suma + fila.cantidad, 0),
    total:
      Math.round(
        filas.reduce((suma, fila) => suma + fila.total, 0) * 100,
      ) / 100,
    miembros: filas.length,
  };
}
