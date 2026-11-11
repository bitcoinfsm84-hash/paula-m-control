import { db } from "@/db/dexie";
import { formatCurrency, formatDate } from "@/lib/utils";

/**
 * Descarga un archivo CSV compatible con Excel (con BOM UTF-8)
 */
function descargarCSV(contenidoCSV: string, nombreArchivo: string) {
  // \uFEFF añade el Byte Order Mark para que Excel abra acentos y caracteres especiales correctamente
  const blob = new Blob(["\uFEFF" + contenidoCSV], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", nombreArchivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * 1. Exporta el reporte de clientas y sus saldos deudores
 */
export async function exportarClientesExcel() {
  const clientes = await db.clientes.toArray();
  const cuotas = await db.cuotas.filter((c) => c.estado !== "pagada").toArray();
  const ventas = await db.ventas.toArray();
  const ventaToCliente = new Map(ventas.map((v) => [v.id, v.cliente_id]));

  const hoyStr = new Date().toISOString().split("T")[0];

  let csv = "Nombre,Telefono,Direccion,Deuda_Pendiente,Cuotas_Atrasadas,Notas\n";

  for (const c of clientes) {
    let deuda = 0;
    let atrasadas = 0;

    for (const cuota of cuotas) {
      if (ventaToCliente.get(cuota.venta_id) === c.id) {
        deuda += cuota.monto - (cuota.monto_pagado || 0);
        if (cuota.fecha_vencimiento < hoyStr) {
          atrasadas++;
        }
      }
    }

    const safeNombre = `"${(c.nombre || "").replace(/"/g, '""')}"`;
    const safeTelefono = `"${(c.telefono || "").replace(/"/g, '""')}"`;
    const safeDireccion = `"${(c.direccion || "").replace(/"/g, '""')}"`;
    const safeNotas = `"${(c.notas || "").replace(/"/g, '""')}"`;

    csv += `${safeNombre},${safeTelefono},${safeDireccion},${deuda},${atrasadas},${safeNotas}\n`;
  }

  const fechaHoy = new Date().toISOString().split("T")[0];
  descargarCSV(csv, `reporte_clientas_deudas_${fechaHoy}.csv`);
}

/**
 * 2. Exporta el historial de cobranzas realizadas
 */
export async function exportarCobrosExcel() {
  const pagos = await db.pagos.reverse().sortBy("fecha_pago");
  const cuotas = await db.cuotas.toArray();
  const cuotaMap = new Map(cuotas.map((c) => [c.id, c]));
  const ventas = await db.ventas.toArray();
  const ventaMap = new Map(ventas.map((v) => [v.id, v]));
  const clientes = await db.clientes.toArray();
  const clienteMap = new Map(clientes.map((c) => [c.id, c]));

  let csv = "Fecha_Pago,Clienta,Detalle_Cuota,Monto_Abonado,Metodo_Pago,Comprobante\n";

  for (const p of pagos) {
    const cuota = cuotaMap.get(p.cuota_id);
    const venta = ventaMap.get(p.venta_id);
    const cliente = venta ? clienteMap.get(venta.cliente_id) : undefined;

    const fechaFormateada = new Date(p.fecha_pago).toLocaleDateString("es-AR");
    const clientaNombre = `"${(cliente?.nombre || "No especificada").replace(/"/g, '""')}"`;
    const detalleCuota = cuota ? `"Cuota ${cuota.numero_cuota}"` : `"Cobro"`;
    const monto = p.monto;
    const metodo = p.metodo_pago.toUpperCase();
    const comprobante = p.comprobante_numero || p.id.slice(0, 8);

    csv += `${fechaFormateada},${clientaNombre},${detalleCuota},${monto},${metodo},${comprobante}\n`;
  }

  const fechaHoy = new Date().toISOString().split("T")[0];
  descargarCSV(csv, `reporte_cobranzas_${fechaHoy}.csv`);
}

/**
 * 3. Exporta el inventario de productos y cálculo de rentabilidad
 */
export async function exportarInventarioExcel() {
  const productos = await db.productos.toArray();

  let csv = "Producto,Categoria,Precio_Costo,Precio_Venta,Stock_Actual,Ganancia_Unitaria,Margen_Porcentual,Capital_Invertido,Valor_Venta_Total\n";

  for (const p of productos) {
    const ganancia = p.precio_venta - p.precio_costo;
    const margenPct = p.precio_venta > 0 ? Math.round((ganancia / p.precio_venta) * 100) : 0;
    const capitalInvertido = p.precio_costo * p.stock_actual;
    const valorVentaTotal = p.precio_venta * p.stock_actual;

    const safeNombre = `"${(p.nombre || "").replace(/"/g, '""')}"`;
    const safeCategoria = `"${(p.categoria || "").replace(/"/g, '""')}"`;

    csv += `${safeNombre},${safeCategoria},${p.precio_costo},${p.precio_venta},${p.stock_actual},${ganancia},${margenPct}%,${capitalInvertido},${valorVentaTotal}\n`;
  }

  const fechaHoy = new Date().toISOString().split("T")[0];
  descargarCSV(csv, `reporte_inventario_stock_${fechaHoy}.csv`);
}
