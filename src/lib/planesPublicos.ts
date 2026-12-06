import type { PlanPublico } from "./planesComerciales";

/**
 * Normaliza la respuesta de `planes_publicos()`.
 *
 * Acepta `precio_ars` (nombre nuevo) o `precio_usd` (histórico) y un mapa
 * `precios_periodos` opcional. Descarta filas sin nombre o con precio <= 0.
 * Es puro para poder usarlo desde el servidor, el cliente y los tests.
 */
export function normalizarPlanesPublicos(data: unknown): PlanPublico[] {
  if (!Array.isArray(data)) return [];

  const planes: PlanPublico[] = [];
  for (const fila of data as Array<Record<string, unknown>>) {
    const nombre = String(fila.nombre ?? "").trim();
    const codigo =
      typeof fila.codigo === "string" && fila.codigo.trim()
        ? fila.codigo.trim().toLowerCase()
        : undefined;
    const precioArs = Number(fila.precio_ars ?? fila.precio_usd);
    const precioBaseUsdCrudo = Number(fila.precio_base_usd);
    const precioBaseUsd =
      Number.isFinite(precioBaseUsdCrudo) && precioBaseUsdCrudo > 0
        ? precioBaseUsdCrudo
        : null;
    const limiteEmpleados = Math.max(
      0,
      Math.trunc(Number(fila.limite_empleados ?? 0)),
    );
    const limiteRevendedores = Math.max(
      0,
      Math.trunc(Number(fila.limite_revendedores ?? 0)),
    );
    const limiteProductos = Math.max(
      0,
      Math.trunc(Number(fila.limite_productos ?? 30)),
    );
    const liberaLanding =
      fila.libera_landing === true || fila.libera_landing === "true";
    const temasLanding = Array.isArray(fila.temas_landing)
      ? (fila.temas_landing as string[])
      : [];
    const disenosLanding = Array.isArray(fila.disenos_landing)
      ? (fila.disenos_landing as string[])
      : [];
    const diasDuracion = Math.max(
      1,
      Math.trunc(Number(fila.dias_duracion ?? 30)),
    );

    const preciosCrudos =
      fila.precios_periodos && typeof fila.precios_periodos === "object"
        ? (fila.precios_periodos as Record<string, unknown>)
        : null;
    const preciosPeriodos: Record<string, number> = {};
    if (preciosCrudos) {
      for (const [clave, valor] of Object.entries(preciosCrudos)) {
        const numero = Number(valor);
        if (Number.isFinite(numero) && numero >= 0) {
          preciosPeriodos[clave] = numero;
        }
      }
    }

    const descuentosCrudos =
      fila.descuentos_periodos &&
      typeof fila.descuentos_periodos === "object"
        ? (fila.descuentos_periodos as Record<string, unknown>)
        : null;
    const descuentosPeriodos: Record<string, number> = {};
    if (descuentosCrudos) {
      for (const [clave, valor] of Object.entries(descuentosCrudos)) {
        const numero = Number(valor);
        if (Number.isFinite(numero) && numero >= 0 && numero <= 100) {
          descuentosPeriodos[clave] = numero;
        }
      }
    }

    const plazos: number[] = [];
    if (Array.isArray(fila.plazos)) {
      for (const crudo of fila.plazos) {
        const dias = Number(crudo);
        if (
          Number.isFinite(dias) &&
          dias >= 7 &&
          dias <= 730 &&
          !plazos.includes(Math.trunc(dias))
        ) {
          plazos.push(Math.trunc(dias));
        }
      }
    }

    if (!nombre) continue;
    if (!Number.isFinite(precioArs) || precioArs < 0) continue;

    planes.push({
      nombre,
      codigo,
      precioArs,
      precioBaseUsd,
      limiteEmpleados,
      limiteRevendedores,
      limiteProductos,
      liberaLanding,
      temasLanding,
      disenosLanding,
      diasDuracion,
      preciosPeriodos:
        Object.keys(preciosPeriodos).length > 0 ? preciosPeriodos : undefined,
      descuentosPeriodos:
        Object.keys(descuentosPeriodos).length > 0
          ? descuentosPeriodos
          : undefined,
      plazos: plazos.length > 0 ? plazos : undefined,
    });
  }

  return planes;
}
