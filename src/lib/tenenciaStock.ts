/**
 * Tenencia / consignación por revendedora (Fase 92).
 *
 * Módulo puro (sin React ni Supabase): normaliza el informe de
 * `admin_tenencias()` y valida entregas/devoluciones antes de llamar a la RPC.
 *
 * Reglas:
 * - Entregar mercadería NO cambia el stock total: reparte entre disponible y
 *   “en mano” de la revendedora.
 * - La venta descuenta el stock total y la tenencia (lo hace el trigger).
 * - Devolver sin vender resta tenencia y vuelve a “disponible” sin tocar el
 *   stock total.
 */

export interface TenenciaRevendedora {
  revendedorId: string;
  nombre: string;
  cantidad: number;
}

export interface TenenciaProducto {
  id: string;
  nombre: string;
  stockTotal: number;
  enMano: number;
  /** Puede quedar negativo si se vendió sin asignación previa. */
  disponible: number;
  revendedoras: TenenciaRevendedora[];
}

export interface RevendedoraEquipo {
  id: string;
  nombre: string;
}

export interface InformeTenencia {
  negocioId: string | null;
  productos: TenenciaProducto[];
  revendedoras: RevendedoraEquipo[];
}

export function informeTenenciaVacio(): InformeTenencia {
  return { negocioId: null, productos: [], revendedoras: [] };
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function parseRevendedora(valor: unknown): TenenciaRevendedora | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  const id = texto(fila.revendedor_id);
  if (!id) return null;
  return {
    revendedorId: id,
    nombre: texto(fila.nombre) || "Revendedora",
    cantidad: numero(fila.cantidad),
  };
}

function parseProducto(valor: unknown): TenenciaProducto | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  const id = texto(fila.id);
  if (!id) return null;
  const revendedoras = Array.isArray(fila.revendedoras)
    ? fila.revendedoras
        .map(parseRevendedora)
        .filter((item): item is TenenciaRevendedora => item !== null)
    : [];
  return {
    id,
    nombre: texto(fila.nombre) || "Producto",
    stockTotal: numero(fila.stock_total),
    enMano: numero(fila.en_mano),
    disponible: numero(fila.disponible),
    revendedoras,
  };
}

/** `null` si la RPC falló o no es superadmin/admin. */
export function parseInformeTenencia(valor: unknown): InformeTenencia | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  if (fila.ok !== true) return null;

  const productos = Array.isArray(fila.productos)
    ? fila.productos
        .map(parseProducto)
        .filter((item): item is TenenciaProducto => item !== null)
    : [];

  const revendedoras = Array.isArray(fila.revendedoras)
    ? fila.revendedoras
        .map((item): RevendedoraEquipo | null => {
          if (typeof item !== "object" || item === null) return null;
          const registro = item as Record<string, unknown>;
          const id = texto(registro.id);
          if (!id) return null;
          return { id, nombre: texto(registro.nombre) || "Revendedora" };
        })
        .filter((item): item is RevendedoraEquipo => item !== null)
    : [];

  return {
    negocioId: texto(fila.negocio_id) || null,
    productos,
    revendedoras,
  };
}

export interface ResumenTenencia {
  productos: number;
  conTenencia: number;
  unidadesEnMano: number;
  unidadesDisponibles: number;
  conDisponibleNegativo: number;
  conSaldoNegativo: number;
}

export function resumenTenencia(informe: InformeTenencia): ResumenTenencia {
  return {
    productos: informe.productos.length,
    conTenencia: informe.productos.filter(
      (producto) =>
        producto.enMano !== 0 ||
        producto.revendedoras.some((revendedor) => revendedor.cantidad !== 0),
    ).length,
    unidadesEnMano: informe.productos.reduce(
      (total, producto) => total + producto.enMano,
      0,
    ),
    unidadesDisponibles: informe.productos.reduce(
      (total, producto) => total + producto.disponible,
      0,
    ),
    conDisponibleNegativo: informe.productos.filter(
      (producto) => producto.disponible < 0,
    ).length,
    conSaldoNegativo: informe.productos.filter((producto) =>
      producto.revendedoras.some((revendedor) => revendedor.cantidad < 0),
    ).length,
  };
}

/** Valida una entrega contra el disponible del producto. */
export function validarEntregaTenencia(
  cantidad: number,
  disponible: number,
): string | null {
  if (!Number.isFinite(cantidad) || Math.trunc(cantidad) <= 0) {
    return "La cantidad tiene que ser mayor a 0.";
  }
  if (Math.trunc(cantidad) > disponible) {
    return `Sólo hay ${Math.max(0, disponible)} unidades disponibles para entregar.`;
  }
  return null;
}

/** Valida una devolución contra lo que la revendedora tiene en mano. */
export function validarDevolucionTenencia(
  cantidad: number,
  enMano: number,
): string | null {
  if (!Number.isFinite(cantidad) || Math.trunc(cantidad) <= 0) {
    return "La cantidad tiene que ser mayor a 0.";
  }
  if (Math.trunc(cantidad) > Math.max(0, enMano)) {
    return `La revendedora sólo tiene ${Math.max(0, enMano)} en mano.`;
  }
  return null;
}

/** Unidades en mano de una revendedora para un producto. */
export function tenenciaDeRevendedora(
  producto: TenenciaProducto,
  revendedorId: string | null | undefined,
): number {
  if (!revendedorId) return 0;
  return (
    producto.revendedoras.find(
      (revendedor) => revendedor.revendedorId === revendedorId,
    )?.cantidad ?? 0
  );
}
