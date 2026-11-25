import type { ProductoCatalogo } from "./catalogo.ts";

/** Duraciones ofrecidas en el editor; también se valida del lado del SQL. */
export const PROMO_DURACIONES_DIAS = [1, 2, 3, 5, 7] as const;
export const PROMO_DURACION_DEFAULT = 3;
export const PROMO_MENSAJE_MAX = 180;

const DIA_MS = 24 * 60 * 60 * 1000;

export interface PromoPublica {
  producto: ProductoCatalogo;
  terminaEn: string;
  mensaje: string;
  precioPromocional: number | null;
  descuentoPorcentaje: number | null;
  cuotasCantidad: number | null;
  montoCuota: number | null;
}

export interface PromoAdmin {
  id: string;
  negocioId: string;
  productoId: string;
  /** Nombre del producto que trae la RPC (útil si el producto ya no está). */
  productoNombre?: string | null;
  iniciaEn: string;
  terminaEn: string;
  mensaje: string;
  activa: boolean;
  orden: number;
  precioPromocional: number | null;
  descuentoPorcentaje: number | null;
  cuotasCantidad: number | null;
  montoCuota: number | null;
  simultanea: boolean;
}

export interface DescuentoPromo {
  normal: number;
  promocional: number;
  porcentaje: number;
}

export function calcularDescuentoPromo(
  precioNormal: number,
  porcentaje?: number | null,
  precioPromocional?: number | null,
): DescuentoPromo | null {
  const normal = Number(precioNormal);
  if (!Number.isFinite(normal) || normal <= 0) return null;

  const precioDado = Number(precioPromocional);
  const tienePrecio = Number.isFinite(precioDado) && precioDado > 0;
  const pctDado = Number(porcentaje);
  const tienePct = Number.isFinite(pctDado) && pctDado > 0;

  let promocional = tienePrecio ? precioDado : normal;
  if (!tienePrecio && tienePct) {
    promocional = normal * (1 - Math.min(90, pctDado) / 100);
  }
  promocional = Math.min(normal, Math.max(0.01, Math.round(promocional * 100) / 100));
  if (!(promocional < normal)) return null;

  const porcentajeCalculado = Math.round((1 - promocional / normal) * 100);
  return {
    normal,
    promocional,
    porcentaje: tienePct ? Math.min(90, Math.round(pctDado)) : porcentajeCalculado,
  };
}

export function aplicarPromoAProducto(
  producto: ProductoCatalogo,
  promo: Pick<
    PromoPublica,
    "precioPromocional" | "descuentoPorcentaje" | "cuotasCantidad" | "montoCuota"
  >,
): ProductoCatalogo {
  const descuento = calcularDescuentoPromo(
    producto.precio_venta,
    promo.descuentoPorcentaje,
    promo.precioPromocional,
  );
  return descuento
    ? {
        ...producto,
        precio_oferta: descuento.promocional,
        promo_cuotas: promo.cuotasCantidad,
        promo_monto: promo.montoCuota,
      }
    : producto;
}

export interface CuentaRegresiva {
  vencida: boolean;
  dias: number;
  horas: number;
  minutos: number;
  segundos: number;
  /** `3d 04:12:09` o `04:12:09` si faltan menos de 24 horas. */
  texto: string;
}

export function puedeGestionarPromo(esAdmin: boolean): boolean {
  return esAdmin === true;
}

/** Con promo activa el destacado comparte fila; sin promo muestra dos. */
export function cantidadDestacadosVisibles(promoActiva: boolean): 1 | 2 {
  return promoActiva ? 1 : 2;
}

export function fechaFinPromo(
  dias: number,
  ahora: number = Date.now(),
): string {
  const duracion = Number.isFinite(dias)
    ? Math.min(7, Math.max(1, Math.trunc(dias)))
    : PROMO_DURACION_DEFAULT;
  return new Date(ahora + duracion * DIA_MS).toISOString();
}

export function fechaFinDesdeInicio(
  inicio: string | number | Date,
  dias: number,
): string {
  const base = new Date(inicio).getTime();
  const seguro = Number.isFinite(base) ? base : Date.now();
  return fechaFinPromo(dias, seguro);
}

/** Primera hora libre: después de la última promo activa de la cola. */
export function inicioColaSiguiente(
  promos: readonly Pick<PromoAdmin, "activa" | "terminaEn">[],
  ahora: number = Date.now(),
): string {
  const fines = promos
    .filter((promo) => promo.activa)
    .map((promo) => new Date(promo.terminaEn).getTime())
    .filter((valor) => Number.isFinite(valor) && valor > ahora);
  return new Date(Math.max(ahora, ...fines)).toISOString();
}

export function mensajePromoSugerido(dias: number): string {
  const cantidad = Math.min(7, Math.max(1, Math.trunc(dias) || 1));
  return `Promoción válida por ${cantidad} ${
    cantidad === 1 ? "día" : "días"
  } hasta agotar stock.`;
}

export function normalizarMensajePromo(
  mensaje: string | null | undefined,
  dias: number,
): string {
  const limpio = String(mensaje ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PROMO_MENSAJE_MAX);
  return limpio || mensajePromoSugerido(dias);
}

function dosDigitos(valor: number): string {
  return String(valor).padStart(2, "0");
}

export function cuentaRegresiva(
  terminaEn: string | number | Date | null | undefined,
  ahora: number = Date.now(),
): CuentaRegresiva {
  const fin = terminaEn == null ? Number.NaN : new Date(terminaEn).getTime();
  const restante = Number.isFinite(fin) ? Math.max(0, fin - ahora) : 0;
  const totalSegundos = Math.ceil(restante / 1000);
  const dias = Math.floor(totalSegundos / 86400);
  const horas = Math.floor((totalSegundos % 86400) / 3600);
  const minutos = Math.floor((totalSegundos % 3600) / 60);
  const segundos = totalSegundos % 60;
  const texto =
    dias > 0
      ? `${dias}d ${dosDigitos(horas)}:${dosDigitos(minutos)}:${dosDigitos(segundos)}`
      : `${dosDigitos(horas)}:${dosDigitos(minutos)}:${dosDigitos(segundos)}`;

  return {
    vencida: !Number.isFinite(fin) || restante <= 0,
    dias,
    horas,
    minutos,
    segundos,
    texto,
  };
}

export function promoVigente(
  promo: Pick<PromoPublica, "terminaEn" | "producto"> & {
    activa?: boolean;
  } | null | undefined,
  ahora: number = Date.now(),
): boolean {
  if (!promo?.activa) return false;
  if ((promo.producto.stock_actual ?? 0) <= 0) return false;
  return cuentaRegresiva(promo.terminaEn, ahora).vencida === false;
}
