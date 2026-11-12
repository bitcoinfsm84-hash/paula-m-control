import { test } from "node:test";
import assert from "node:assert/strict";

import {
  aplicarPago,
  calcularRadar,
  estadoEfectivoCuota,
  resumenVenta,
  saldoCuota,
  TOLERANCIA_MONTO,
} from "../src/lib/domain.ts";
import type {
  Cliente,
  Cuota,
  Pago,
  Venta,
  VentaItem,
} from "../src/types/models.ts";

const HOY = "2026-11-11";

let contador = 0;
function nuevoId(prefijo: string): string {
  contador += 1;
  return `${prefijo}-${contador}`;
}

function crearCliente(
  id: string,
  nombre: string,
  telefono: string | null = null,
): Cliente {
  return {
    id,
    user_id: "u",
    nombre,
    telefono,
    direccion: null,
    notas: null,
    activo: true,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function crearVenta(
  id: string,
  cliente_id: string,
  cantidad_cuotas = 4,
  estado: Venta["estado"] = "activa",
): Venta {
  return {
    id,
    user_id: "u",
    cliente_id,
    fecha: "2026-10-01T12:00:00.000Z",
    total: 0,
    tipo_pago: "credito",
    frecuencia_cuotas: "semanal",
    cantidad_cuotas,
    estado,
    notas: null,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function crearCuota(datos: {
  monto: number;
  fecha_vencimiento: string;
  monto_pagado?: number;
  estado?: Cuota["estado"];
  venta_id?: string;
  numero_cuota?: number;
}): Cuota {
  return {
    id: nuevoId("cuota"),
    user_id: "u",
    venta_id: datos.venta_id ?? "venta-1",
    numero_cuota: datos.numero_cuota ?? 1,
    monto: datos.monto,
    monto_pagado: datos.monto_pagado ?? 0,
    fecha_vencimiento: datos.fecha_vencimiento,
    estado: datos.estado ?? "pendiente",
    fecha_pago: null,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function crearPago(id: string, monto: number, fecha_pago: string): Pago {
  return {
    id,
    user_id: "u",
    cuota_id: "cuota-1",
    venta_id: "venta-1",
    monto,
    fecha_pago,
    metodo_pago: "efectivo",
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function crearItem(venta_id: string, nombre_producto: string): VentaItem {
  return {
    id: nuevoId("item"),
    user_id: "u",
    venta_id,
    producto_id: "producto-1",
    nombre_producto,
    cantidad: 1,
    precio_unitario: 1000,
    subtotal: 1000,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

/** Timestamp local (hora de Argentina) convertido a ISO, como lo guarda la app. */
function timestampLocal(
  anio: number,
  mes: number,
  dia: number,
  hora = 12,
  minutos = 0,
): string {
  return new Date(anio, mes - 1, dia, hora, minutos).toISOString();
}

test("saldoCuota: descuenta lo pagado y nunca es negativo", () => {
  assert.equal(saldoCuota({ monto: 15000, monto_pagado: 5000 }), 10000);
  assert.equal(saldoCuota({ monto: 15000, monto_pagado: 15000 }), 0);
  assert.equal(saldoCuota({ monto: 15000, monto_pagado: 20000 }), 0);
  assert.equal(saldoCuota({ monto: 0.3, monto_pagado: 0.1 }), 0.2);
});

test("estadoEfectivoCuota: combina pagos y fecha con hoy inyectable", () => {
  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: "2026-12-01", monto_pagado: 1000, estado: "pagada" }),
      HOY,
    ),
    "pagada",
  );

  // Aunque el estado guardado sea viejo, el saldo manda.
  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: "2026-12-01", monto_pagado: 1000 }),
      HOY,
    ),
    "pagada",
  );

  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: "2026-11-10" }),
      HOY,
    ),
    "vencida",
  );

  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: HOY }),
      HOY,
    ),
    "hoy",
  );

  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: "2026-11-12" }),
      HOY,
    ),
    "futura",
  );

  // Pago adelantado parcial de una cuota futura.
  assert.equal(
    estadoEfectivoCuota(
      crearCuota({
        monto: 1000,
        fecha_vencimiento: "2026-11-12",
        monto_pagado: 500,
      }),
      HOY,
    ),
    "parcial",
  );

  // La mora manda: parcial y vencida se muestra vencida.
  assert.equal(
    estadoEfectivoCuota(
      crearCuota({
        monto: 1000,
        fecha_vencimiento: "2026-11-10",
        monto_pagado: 500,
      }),
      HOY,
    ),
    "vencida",
  );

  assert.equal(
    estadoEfectivoCuota(
      crearCuota({ monto: 1000, fecha_vencimiento: "sin-fecha" }),
      HOY,
    ),
    "pendiente",
  );
});

test("aplicarPago: pago parcial acumula sin cerrar la cuota", () => {
  const cuota = crearCuota({
    monto: 10000,
    monto_pagado: 2000,
    fecha_vencimiento: "2026-11-20",
  });

  const resultado = aplicarPago(cuota, 3000);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.nuevoMontoPagado, 5000);
  assert.equal(resultado.estado, "pendiente");
  assert.equal(resultado.saldoRestante, 5000);
});

test("aplicarPago: el saldo exacto deja la cuota pagada", () => {
  const cuota = crearCuota({ monto: 10000, fecha_vencimiento: "2026-11-20" });
  const resultado = aplicarPago(cuota, 10000);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.nuevoMontoPagado, 10000);
  assert.equal(resultado.estado, "pagada");
  assert.equal(resultado.saldoRestante, 0);
});

test("aplicarPago: no permite sobrepago ni cuotas ya pagadas", () => {
  const cuota = crearCuota({ monto: 10000, fecha_vencimiento: "2026-11-20" });

  const sobrepago = aplicarPago(cuota, 10001);
  assert.equal(sobrepago.ok, false);
  assert.match(sobrepago.error ?? "", /supera el saldo/i);
  assert.equal(sobrepago.nuevoMontoPagado, 0);
  assert.equal(sobrepago.saldoRestante, 10000);

  const pagada = aplicarPago(
    crearCuota({
      monto: 10000,
      monto_pagado: 10000,
      estado: "pagada",
      fecha_vencimiento: "2026-11-20",
    }),
    1000,
  );
  assert.equal(pagada.ok, false);
  assert.match(pagada.error ?? "", /ya está paga/i);

  const cero = aplicarPago(cuota, 0);
  assert.equal(cero.ok, false);
  assert.match(cero.error ?? "", /mayor a cero/i);
});

test("resumenVenta: total, pagado, saldo y progreso", () => {
  const cuotas = [
    crearCuota({ monto: 15000, monto_pagado: 15000, fecha_vencimiento: "2026-11-01" }),
    crearCuota({ monto: 15000, monto_pagado: 15000, fecha_vencimiento: "2026-11-08" }),
    crearCuota({ monto: 15000, monto_pagado: 5000, fecha_vencimiento: "2026-11-15" }),
    crearCuota({ monto: 15000, fecha_vencimiento: "2026-11-22" }),
  ];

  const resumen = resumenVenta(cuotas);
  assert.equal(resumen.total, 60000);
  assert.equal(resumen.pagado, 35000);
  assert.equal(resumen.saldo, 25000);
  assert.equal(resumen.pagadas, 2);
  assert.equal(resumen.totalCuotas, 4);
  assert.equal(resumen.estado, "parcial");
  assert.ok(Math.abs(resumen.pct - 35000 / 60000) < 1e-9);

  const vacia = resumenVenta([]);
  assert.deepEqual(vacia, {
    total: 0,
    pagado: 0,
    saldo: 0,
    pagadas: 0,
    totalCuotas: 0,
    pct: 0,
    estado: "pendiente",
  });

  const completa = resumenVenta([
    crearCuota({
      monto: 1000,
      monto_pagado: 1000,
      estado: "pagada",
      fecha_vencimiento: "2026-11-01",
    }),
  ]);
  assert.equal(completa.estado, "pagada");
  assert.equal(completa.saldo, 0);
  assert.equal(completa.pct, 1);
});

test("calcularRadar: arma hoy, vencidas, próximas y caja", () => {
  const clienteA = crearCliente("cliente-a", "Ana Pérez", "5491111111111");
  const clienteB = crearCliente("cliente-b", "Beto Díaz", "5491122222222");

  const ventaA = crearVenta("venta-a", clienteA.id, 4);
  const ventaB = crearVenta("venta-b", clienteB.id, 2);
  const ventaCancelada = crearVenta("venta-cancelada", clienteA.id, 1, "cancelada");

  const cuotas: Cuota[] = [
    crearCuota({ monto: 15000, fecha_vencimiento: HOY, venta_id: "venta-a", numero_cuota: 1 }),
    crearCuota({
      monto: 10000,
      monto_pagado: 3000,
      fecha_vencimiento: "2026-11-08",
      venta_id: "venta-a",
      numero_cuota: 2,
    }),
    crearCuota({ monto: 5000, fecha_vencimiento: "2026-11-20", venta_id: "venta-a", numero_cuota: 3 }),
    crearCuota({
      monto: 15000,
      monto_pagado: 15000,
      estado: "pagada",
      fecha_vencimiento: "2026-11-01",
      venta_id: "venta-a",
      numero_cuota: 4,
    }),
    crearCuota({ monto: 20000, fecha_vencimiento: HOY, venta_id: "venta-b", numero_cuota: 1 }),
    // Venta cancelada: no debe contar en la cartera ni en las listas.
    crearCuota({ monto: 9999, fecha_vencimiento: HOY, venta_id: "venta-cancelada" }),
  ];

  const items = [
    crearItem("venta-a", "Campera de Cuero Negra"),
    crearItem("venta-b", "Cartera Bandolera"),
  ];

  const pagos: Pago[] = [
    crearPago("pago-1", 5000, timestampLocal(2026, 11, 10, 15)),
    crearPago("pago-2", 3000, timestampLocal(2026, 11, 11, 10)),
    crearPago("pago-3", 9999, timestampLocal(2026, 10, 1, 12)),
  ];

  const radar = calcularRadar({
    cuotas,
    ventas: [ventaA, ventaB, ventaCancelada],
    clientes: [clienteA, clienteB],
    pagos,
    items,
    hoy: HOY,
  });

  assert.equal(radar.aCobrarHoy, 35000);
  assert.equal(radar.cobradoHoy, 3000);
  assert.equal(radar.cobradoSemana, 8000);
  assert.equal(radar.carteraTotal, 47000);
  assert.equal(radar.vencidoTotal, 7000);
  assert.equal(radar.vencidasCount, 1);
  assert.equal(radar.clientesConAtraso, 1);
  assert.ok(Math.abs(radar.progresoHoy - 3000 / 38000) < 1e-9);

  assert.equal(radar.hoy.length, 2);
  assert.equal(radar.hoy[0].clienteId, "cliente-a");
  assert.equal(radar.hoy[0].clienteNombre, "Ana Pérez");
  assert.equal(radar.hoy[0].clienteTelefono, "5491111111111");
  assert.equal(radar.hoy[0].productoNombre, "Campera de Cuero Negra");
  assert.equal(radar.hoy[0].totalCuotas, 4);
  assert.equal(radar.hoy[0].numero_cuota, 1);
  assert.equal(radar.hoy[1].clienteId, "cliente-b");

  assert.equal(radar.vencidas.length, 1);
  assert.equal(radar.vencidas[0].monto, 10000);
  assert.equal(radar.vencidas[0].monto_pagado, 3000);
  assert.equal(saldoCuota(radar.vencidas[0]), 7000);

  assert.equal(radar.proximas.length, 1);
  assert.equal(radar.proximas[0].fecha_vencimiento, "2026-11-20");
  assert.equal(radar.proximas[0].clienteId, "cliente-a");

  const idsEnListas = [...radar.hoy, ...radar.vencidas, ...radar.proximas].map(
    (cuota) => cuota.id,
  );
  assert.ok(!idsEnListas.includes(cuotas[3].id), "la cuota pagada no va en listas");
  assert.ok(
    !idsEnListas.includes(cuotas[5].id),
    "la cuota de una venta cancelada no va en listas",
  );
});

test("calcularRadar: sin datos devuelve ceros y listas vacías", () => {
  const radar = calcularRadar({
    cuotas: [],
    ventas: [],
    clientes: [],
    pagos: [],
    hoy: HOY,
  });

  assert.equal(radar.aCobrarHoy, 0);
  assert.equal(radar.cobradoHoy, 0);
  assert.equal(radar.cobradoSemana, 0);
  assert.equal(radar.carteraTotal, 0);
  assert.equal(radar.vencidoTotal, 0);
  assert.equal(radar.vencidasCount, 0);
  assert.equal(radar.clientesConAtraso, 0);
  assert.equal(radar.progresoHoy, 0);
  assert.deepEqual(radar.hoy, []);
  assert.deepEqual(radar.vencidas, []);
  assert.deepEqual(radar.proximas, []);
});

test("TOLERANCIA_MONTO es un centavo", () => {
  assert.equal(TOLERANCIA_MONTO, 0.01);
});
