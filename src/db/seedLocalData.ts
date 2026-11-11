import { db } from "@/db/dexie";
import type { Cliente, Producto, Venta, VentaItem, Cuota } from "@/types/models";

/**
 * Inicializa datos de prueba en IndexedDB la primera vez que la app se abre en el teléfono
 */
export async function seedInitialDataIfNeeded(userId: string = "local-user") {
  const clientesCount = await db.clientes.count();
  if (clientesCount > 0) return; // Ya contiene datos

  const hoy = new Date();
  const hoyStr = hoy.toISOString().split("T")[0];

  // 1. Clientes iniciales
  const c1Id = crypto.randomUUID();
  const c2Id = crypto.randomUUID();
  const c3Id = crypto.randomUUID();

  const clientesDemo: Cliente[] = [
    {
      id: c1Id,
      user_id: userId,
      nombre: "Marta Gómez",
      telefono: "5491122334455",
      direccion: "Av. San Martín 1240, B° Centro",
      notas: "Paga los martes por la tarde.",
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: c2Id,
      user_id: userId,
      nombre: "Lucía Fernández",
      telefono: "5491133445566",
      direccion: "Calle Las Heras 450",
      notas: "Avisar un día antes por WhatsApp.",
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: c3Id,
      user_id: userId,
      nombre: "Carla Benítez",
      telefono: "5491144556677",
      direccion: "Barrio Los Pinos, Casa 12",
      notas: "Paga por transferencia o efectivo.",
      activo: true,
      created_at: new Date().toISOString(),
    },
  ];

  await db.clientes.bulkPut(clientesDemo);

  // 2. Productos iniciales representativos de los 5 rubros
  const p1Id = crypto.randomUUID();
  const p2Id = crypto.randomUUID();
  const p3Id = crypto.randomUUID();
  const p4Id = crypto.randomUUID();
  const p5Id = crypto.randomUUID();
  const p6Id = crypto.randomUUID();

  const productosDemo: Producto[] = [
    {
      id: p1Id,
      user_id: userId,
      nombre: "Campera de Cuero Negra",
      categoria: "Ropa",
      precio_costo: 35000,
      precio_venta: 60000,
      stock_actual: 4,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: p2Id,
      user_id: userId,
      nombre: "Zapatillas Urbanas Blancas",
      categoria: "Calzado",
      precio_costo: 40000,
      precio_venta: 72000,
      stock_actual: 2,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: p3Id,
      user_id: userId,
      nombre: "Perfume Floral 100ml",
      categoria: "Perfumería & Cosméticos",
      precio_costo: 18000,
      precio_venta: 32000,
      stock_actual: 5,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: p4Id,
      user_id: userId,
      nombre: "Conjunto de Encaje & Satén",
      categoria: "Lencería",
      precio_costo: 12000,
      precio_venta: 22000,
      stock_actual: 6,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: p5Id,
      user_id: userId,
      nombre: "Cartera Bandolera Cuero Suave",
      categoria: "Accesorios & Carteras",
      precio_costo: 22000,
      precio_venta: 39000,
      stock_actual: 3,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
    {
      id: p6Id,
      user_id: userId,
      nombre: "Set Té y Café Cerámica x 4",
      categoria: "Bazar & Hogar",
      precio_costo: 14000,
      precio_venta: 25000,
      stock_actual: 4,
      imagen_url: null,
      activo: true,
      created_at: new Date().toISOString(),
    },
  ];

  await db.productos.bulkPut(productosDemo);

  // 3. Venta inicial para Marta Gómez (Vence hoy la cuota 3)
  const v1Id = crypto.randomUUID();
  const venta1: Venta = {
    id: v1Id,
    user_id: userId,
    cliente_id: c1Id,
    fecha: new Date().toISOString(),
    total: 60000,
    tipo_pago: "credito",
    frecuencia_cuotas: "semanal",
    cantidad_cuotas: 4,
    estado: "activa",
    notas: "Campera de Cuero Negra",
    created_at: new Date().toISOString(),
  };
  await db.ventas.put(venta1);

  // Cuotas: Cuota 1 pagada, Cuota 2 pagada, Cuota 3 vence HOY, Cuota 4 la semana que viene
  const cuotasDemo: Cuota[] = [
    {
      id: crypto.randomUUID(),
      user_id: userId,
      venta_id: v1Id,
      numero_cuota: 1,
      monto: 15000,
      monto_pagado: 15000,
      fecha_vencimiento: "2026-10-28",
      estado: "pagada",
      fecha_pago: "2026-10-28T15:00:00.000Z",
      created_at: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      user_id: userId,
      venta_id: v1Id,
      numero_cuota: 2,
      monto: 15000,
      monto_pagado: 15000,
      fecha_vencimiento: "2026-11-04",
      estado: "pagada",
      fecha_pago: "2026-11-04T16:30:00.000Z",
      created_at: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      user_id: userId,
      venta_id: v1Id,
      numero_cuota: 3,
      monto: 15000,
      monto_pagado: 0,
      fecha_vencimiento: hoyStr, // ¡VENCE HOY!
      estado: "pendiente",
      fecha_pago: null,
      created_at: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      user_id: userId,
      venta_id: v1Id,
      numero_cuota: 4,
      monto: 15000,
      monto_pagado: 0,
      fecha_vencimiento: "2026-11-18",
      estado: "pendiente",
      fecha_pago: null,
      created_at: new Date().toISOString(),
    },
  ];

  await db.cuotas.bulkPut(cuotasDemo);
}
