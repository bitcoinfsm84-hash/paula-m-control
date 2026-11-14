import { db, openDatabase } from "@/db/dexie";
import { SETTINGS_KEY } from "@/lib/constants";
import { generarImagenRecibo, type ReciboData } from "@/lib/receiptGenerator";

/**
 * Verificación funcional de la app (se usa desde el panel de superadmin).
 *
 * Cada chequeo es independiente: si uno falla, el resto sigue y el panel muestra
 * exactamente qué módulo quedó roto. No modifica datos: solo cuenta/lee, salvo el
 * chequeo de comprobante, que genera una imagen en memoria y la descarta.
 */

export interface ResultadoChequeo {
  nombre: string;
  modulo: string;
  ok: boolean;
  detalle: string;
}

function ok(nombre: string, modulo: string, detalle: string): ResultadoChequeo {
  return { nombre, modulo, ok: true, detalle };
}

function fallo(nombre: string, modulo: string, detalle: string): ResultadoChequeo {
  return { nombre, modulo, ok: false, detalle };
}

function mensajeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Error desconocido";
}

async function contar(
  nombre: string,
  modulo: string,
  fn: () => Promise<number>,
): Promise<ResultadoChequeo> {
  try {
    const total = await fn();
    return ok(nombre, modulo, `${total} registro${total === 1 ? "" : "s"}`);
  } catch (error) {
    return fallo(nombre, modulo, mensajeError(error));
  }
}

const DATOS_RECIBO_PRUEBA: ReciboData = {
  nombreNegocio: "Paula M control",
  clienteNombre: "Cliente de prueba",
  numeroCuota: 1,
  totalCuotas: 6,
  montoPagado: 12500,
  fechaPago: new Date().toISOString(),
  metodoPago: "efectivo",
  saldoRestante: 62500,
  comprobanteId: "verificacion-0001",
  producto: "Producto de prueba",
  totalVenta: 75000,
};

/** Corre todos los chequeos y devuelve el detalle de cada uno. */
export async function verificarFunciones(): Promise<ResultadoChequeo[]> {
  const resultados: ResultadoChequeo[] = [];

  // 1. Base local (IndexedDB) disponible.
  try {
    await openDatabase();
    resultados.push(ok("Base local", "IndexedDB", "abierta y lista"));
  } catch (error) {
    resultados.push(fallo("Base local", "IndexedDB", mensajeError(error)));
    // Sin base no tiene sentido seguir contando tablas.
    return resultados;
  }

  // 2. Lecturas por tabla.
  resultados.push(
    await contar("Clientes", "Clientes", () => db.clientes.count()),
    await contar("Productos", "Catálogo", () => db.productos.count()),
    await contar("Ventas", "Ventas", () => db.ventas.count()),
    await contar("Cuotas", "Cuotas", () => db.cuotas.count()),
    await contar("Pagos", "Cobros", () => db.pagos.count()),
    await contar("Cierres de caja", "Cierre de caja", () => db.cash_closures.count()),
    await contar("Usuarios", "Superadmin", () => db.usuarios.count()),
  );

  // 3. Ajustes (lectura de la fila única).
  try {
    const fila = await db.settings.get(SETTINGS_KEY);
    resultados.push(
      ok(
        "Ajustes",
        "Configuración",
        fila ? "configuración guardada" : "valores por defecto",
      ),
    );
  } catch (error) {
    resultados.push(fallo("Ajustes", "Configuración", mensajeError(error)));
  }

  // 4. Comprobante de pago (solo navegador: usa DOM + html2canvas).
  if (typeof document === "undefined") {
    resultados.push(fallo("Comprobante", "Recibos", "requiere navegador"));
  } else {
    try {
      const blob = await generarImagenRecibo({
        ...DATOS_RECIBO_PRUEBA,
        tipo: "pago",
      });
      resultados.push(
        ok("Comprobante", "Recibos", `PNG de ${Math.round(blob.size / 1024)} KB`),
      );
    } catch (error) {
      resultados.push(fallo("Comprobante", "Recibos", mensajeError(error)));
    }
  }

  return resultados;
}

/** Resumen legible de una corrida de verificación. */
export function resumirVerificacion(resultados: ResultadoChequeo[]): {
  total: number;
  ok: number;
  fallos: number;
} {
  const total = resultados.length;
  const exitosos = resultados.filter((r) => r.ok).length;
  return { total, ok: exitosos, fallos: total - exitosos };
}
