import { db, openDatabase } from "@/db/dexie";
import { USER_ID_LOCAL } from "@/lib/constants";
import { hayUsuarioActivo } from "@/lib/session";
import { parseISODate, toISODate, todayISO } from "@/lib/format";
import { getSupabaseSession, isSupabaseConfigured } from "@/lib/supabase/client";
import type {
  Cliente,
  Cuota,
  Pago,
  Producto,
  Venta,
  VentaItem,
} from "@/types/models";

/**
 * Semilla de demostración.
 *
 * - Solo corre si la base está VACÍA (clientes + ventas + cuotas = 0) y no hay
 *   sesión de Supabase: nunca pisa datos reales ni mezcla cuentas.
 * - Las fechas son relativas a hoy (una cuota vence hoy, una está vencida y hay
 *   futuras), para que el Radar se vea vivo el día que se abre la app.
 * - Los pagos son coherentes con las cuotas: cada cuota pagada tiene su fila en
 *   `pagos` por el monto completo, y la cuota parcial tiene su pago parcial.
 * - `clearLocalData()` borra todo lo cargado (Admin → "borrar datos demo"),
 *   manteniendo ajustes y perfil.
 */

const id = (): string => crypto.randomUUID();

/**
 * La demo solo se siembra si se habilita explícitamente con
 * `NEXT_PUBLIC_DEMO_MODE=true`. En producción real debe quedar en `false`
 * (o sin definir) para que una instalación nueva arranque con 0 datos.
 */
const MODO_DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

let semillaEnCurso: Promise<boolean> | null = null;

function fechaISO(base: Date, dias: number): string {
  const fecha = new Date(base);
  fecha.setDate(fecha.getDate() + dias);
  return toISODate(fecha);
}

function instanteISO(base: Date, dias: number, hora = 15, minutos = 0): string {
  const fecha = new Date(base);
  fecha.setDate(fecha.getDate() + dias);
  fecha.setHours(hora, minutos, 0, 0);
  return fecha.toISOString();
}

async function baseVacia(): Promise<boolean> {
  const [clientes, ventas, cuotas] = await Promise.all([
    db.clientes.count(),
    db.ventas.count(),
    db.cuotas.count(),
  ]);
  return clientes === 0 && ventas === 0 && cuotas === 0;
}

async function haySesionSupabase(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const session = await getSupabaseSession();
  return Boolean(session?.user);
}

async function sembrar(): Promise<boolean> {
  // La demo es solo para el modo invitado/local: nunca dentro de la cuenta de
  // una persona real (evita mezclar datos de prueba con su libreta).
  if (hayUsuarioActivo()) return false;
  await openDatabase();
  if (!(await baseVacia())) return false;
  if (await haySesionSupabase()) return false;

  const ahora = new Date().toISOString();
  const hoy = parseISODate(todayISO());
  const userId = USER_ID_LOCAL;

  // ------------------------------------------------------------------ clientes
  const martaId = id();
  const luciaId = id();
  const carlaId = id();
  const sofiaId = id();

  const clientes: Cliente[] = [
    {
      id: martaId,
      user_id: userId,
      nombre: "Marta Gómez",
      telefono: "5491122334455",
      direccion: "Av. San Martín 1240, B° Centro",
      notas: "Paga los martes por la tarde.",
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: luciaId,
      user_id: userId,
      nombre: "Lucía Fernández",
      telefono: "5491133445566",
      direccion: "Calle Las Heras 450",
      notas: "Avisar un día antes por WhatsApp.",
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: carlaId,
      user_id: userId,
      nombre: "Carla Benítez",
      telefono: "5491144556677",
      direccion: "Barrio Los Pinos, Casa 12",
      notas: "Paga por transferencia o efectivo.",
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: sofiaId,
      user_id: userId,
      nombre: "Sofía Ramírez",
      telefono: "5491155667788",
      direccion: "Pasaje San Juan 89",
      notas: "Cliente nuevo de la feria.",
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
  ];

  // ------------------------------------------------------------------ productos
  const camperaId = id();
  const zapatillasId = id();
  const perfumeId = id();
  const conjuntoId = id();
  const carteraId = id();
  const setTeId = id();

  const productos: Producto[] = [
    {
      id: camperaId,
      user_id: userId,
      nombre: "Campera de Cuero Negra",
      categoria: "Ropa",
      precio_costo: 35000,
      precio_venta: 60000,
      stock_actual: 4,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: zapatillasId,
      user_id: userId,
      nombre: "Zapatillas Urbanas Blancas",
      categoria: "Calzado",
      precio_costo: 40000,
      precio_venta: 72000,
      stock_actual: 2,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: perfumeId,
      user_id: userId,
      nombre: "Perfume Floral 100 ml",
      categoria: "Perfumería & Cosméticos",
      precio_costo: 18000,
      precio_venta: 32000,
      stock_actual: 5,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: conjuntoId,
      user_id: userId,
      nombre: "Conjunto de Encaje y Satén",
      categoria: "Lencería",
      precio_costo: 12000,
      precio_venta: 22000,
      stock_actual: 6,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: carteraId,
      user_id: userId,
      nombre: "Cartera Bandolera Cuero Suave",
      categoria: "Accesorios & Carteras",
      precio_costo: 22000,
      precio_venta: 39000,
      stock_actual: 3,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: setTeId,
      user_id: userId,
      nombre: "Set Té y Café Cerámica x 4",
      categoria: "Bazar & Hogar",
      precio_costo: 14000,
      precio_venta: 25000,
      stock_actual: 4,
      imagen_url: null,
      activo: true,
      created_at: ahora,
      updated_at: ahora,
    },
  ];

  // --------------------------------------------------------------------- ventas
  const ventaMartaId = id();
  const ventaLuciaId = id();
  const ventaCarlaId = id();
  const ventaSofiaId = id();
  const ventaSofiaFuturaId = id();

  const ventas: Venta[] = [
    {
      id: ventaMartaId,
      user_id: userId,
      cliente_id: martaId,
      fecha: instanteISO(hoy, -21, 11),
      total: 60000,
      tipo_pago: "credito",
      frecuencia_cuotas: "semanal",
      cantidad_cuotas: 4,
      estado: "activa",
      notas: "Campera de Cuero Negra",
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: ventaLuciaId,
      user_id: userId,
      cliente_id: luciaId,
      fecha: instanteISO(hoy, -35, 16),
      total: 104000,
      tipo_pago: "credito",
      frecuencia_cuotas: "quincenal",
      cantidad_cuotas: 4,
      estado: "activa",
      notas: "Zapatillas Urbanas Blancas y Perfume Floral",
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: ventaCarlaId,
      user_id: userId,
      cliente_id: carlaId,
      fecha: instanteISO(hoy, -30, 12),
      total: 39000,
      tipo_pago: "credito",
      frecuencia_cuotas: "mensual",
      cantidad_cuotas: 2,
      estado: "activa",
      notas: "Cartera Bandolera Cuero Suave",
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: ventaSofiaId,
      user_id: userId,
      cliente_id: sofiaId,
      fecha: instanteISO(hoy, -60, 10),
      total: 25000,
      tipo_pago: "credito",
      frecuencia_cuotas: "quincenal",
      cantidad_cuotas: 2,
      estado: "completada",
      notas: "Set Té y Café Cerámica x 4",
      created_at: ahora,
      updated_at: ahora,
    },
    {
      // Venta chica con vencimientos dentro de la previsión de 7 días del Balance.
      id: ventaSofiaFuturaId,
      user_id: userId,
      cliente_id: sofiaId,
      fecha: instanteISO(hoy, -12, 17),
      total: 32000,
      tipo_pago: "credito",
      frecuencia_cuotas: "quincenal",
      cantidad_cuotas: 2,
      estado: "activa",
      notas: "Perfume Floral 100 ml",
      created_at: ahora,
      updated_at: ahora,
    },
  ];

  const items: VentaItem[] = [
    {
      id: id(),
      user_id: userId,
      venta_id: ventaMartaId,
      producto_id: camperaId,
      nombre_producto: "Campera de Cuero Negra",
      cantidad: 1,
      precio_unitario: 60000,
      subtotal: 60000,
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      producto_id: zapatillasId,
      nombre_producto: "Zapatillas Urbanas Blancas",
      cantidad: 1,
      precio_unitario: 72000,
      subtotal: 72000,
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      producto_id: perfumeId,
      nombre_producto: "Perfume Floral 100 ml",
      cantidad: 1,
      precio_unitario: 32000,
      subtotal: 32000,
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaCarlaId,
      producto_id: carteraId,
      nombre_producto: "Cartera Bandolera Cuero Suave",
      cantidad: 1,
      precio_unitario: 39000,
      subtotal: 39000,
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaId,
      producto_id: setTeId,
      nombre_producto: "Set Té y Café Cerámica x 4",
      cantidad: 1,
      precio_unitario: 25000,
      subtotal: 25000,
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaFuturaId,
      producto_id: perfumeId,
      nombre_producto: "Perfume Floral 100 ml",
      cantidad: 1,
      precio_unitario: 32000,
      subtotal: 32000,
      created_at: ahora,
    },
  ];

  // Cuotas: una vence hoy, una vencida, una parcial y varias futuras/pagadas.
  const cuotas: Cuota[] = [
    // Marta: cuotas 1 y 2 pagadas, cuota 3 vence HOY, cuota 4 la semana que viene.
    {
      id: id(),
      user_id: userId,
      venta_id: ventaMartaId,
      numero_cuota: 1,
      monto: 15000,
      monto_pagado: 15000,
      fecha_vencimiento: fechaISO(hoy, -14),
      estado: "pagada",
      fecha_pago: instanteISO(hoy, -14, 15),
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaMartaId,
      numero_cuota: 2,
      monto: 15000,
      monto_pagado: 15000,
      fecha_vencimiento: fechaISO(hoy, -7),
      estado: "pagada",
      fecha_pago: instanteISO(hoy, -7, 16, 30),
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaMartaId,
      numero_cuota: 3,
      monto: 15000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 0),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaMartaId,
      numero_cuota: 4,
      monto: 15000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 7),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },

    // Lucía: cuota 1 pagada, cuota 2 vencida hace 5 días, cuotas 3 y 4 futuras.
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      numero_cuota: 1,
      monto: 26000,
      monto_pagado: 26000,
      fecha_vencimiento: fechaISO(hoy, -20),
      estado: "pagada",
      fecha_pago: instanteISO(hoy, -20, 14),
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      numero_cuota: 2,
      monto: 26000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, -5),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      numero_cuota: 3,
      monto: 26000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 10),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaLuciaId,
      numero_cuota: 4,
      monto: 26000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 25),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },

    // Carla: cuota 1 vence hoy con pago PARCIAL, cuota 2 el mes que viene.
    {
      id: id(),
      user_id: userId,
      venta_id: ventaCarlaId,
      numero_cuota: 1,
      monto: 19500,
      monto_pagado: 10000,
      fecha_vencimiento: fechaISO(hoy, 0),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaCarlaId,
      numero_cuota: 2,
      monto: 19500,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 30),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },

    // Sofía: venta completada (las dos cuotas pagadas).
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaId,
      numero_cuota: 1,
      monto: 12500,
      monto_pagado: 12500,
      fecha_vencimiento: fechaISO(hoy, -45),
      estado: "pagada",
      fecha_pago: instanteISO(hoy, -45, 12),
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaId,
      numero_cuota: 2,
      monto: 12500,
      monto_pagado: 12500,
      fecha_vencimiento: fechaISO(hoy, -30),
      estado: "pagada",
      fecha_pago: instanteISO(hoy, -30, 12, 15),
      created_at: ahora,
      updated_at: ahora,
    },

    // Sofía: venta nueva, con cuotas futuras dentro de la previsión semanal.
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaFuturaId,
      numero_cuota: 1,
      monto: 16000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 3),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      venta_id: ventaSofiaFuturaId,
      numero_cuota: 2,
      monto: 16000,
      monto_pagado: 0,
      fecha_vencimiento: fechaISO(hoy, 18),
      estado: "pendiente",
      fecha_pago: null,
      created_at: ahora,
      updated_at: ahora,
    },
  ];

  // ------------------------------------------------------------ pagos coherentes
  const pagos: Pago[] = [
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[0].id,
      venta_id: ventaMartaId,
      monto: 15000,
      fecha_pago: cuotas[0].fecha_pago ?? instanteISO(hoy, -14, 15),
      metodo_pago: "efectivo",
      comprobante_numero: "REC-DEMO-0001",
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[1].id,
      venta_id: ventaMartaId,
      monto: 15000,
      fecha_pago: cuotas[1].fecha_pago ?? instanteISO(hoy, -7, 16, 30),
      metodo_pago: "transferencia",
      comprobante_numero: "REC-DEMO-0002",
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[4].id,
      venta_id: ventaLuciaId,
      monto: 26000,
      fecha_pago: cuotas[4].fecha_pago ?? instanteISO(hoy, -20, 14),
      metodo_pago: "efectivo",
      comprobante_numero: "REC-DEMO-0003",
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[8].id,
      venta_id: ventaCarlaId,
      monto: 10000,
      fecha_pago: instanteISO(hoy, -1, 18),
      metodo_pago: "transferencia",
      comprobante_numero: "REC-DEMO-0004",
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[10].id,
      venta_id: ventaSofiaId,
      monto: 12500,
      fecha_pago: cuotas[10].fecha_pago ?? instanteISO(hoy, -45, 12),
      metodo_pago: "efectivo",
      comprobante_numero: "REC-DEMO-0005",
      created_at: ahora,
    },
    {
      id: id(),
      user_id: userId,
      cuota_id: cuotas[11].id,
      venta_id: ventaSofiaId,
      monto: 12500,
      fecha_pago: cuotas[11].fecha_pago ?? instanteISO(hoy, -30, 12, 15),
      metodo_pago: "efectivo",
      comprobante_numero: "REC-DEMO-0006",
      created_at: ahora,
    },
  ];

  const sembradas = await db.transaction(
    "rw",
    [
      db.clientes,
      db.productos,
      db.ventas,
      db.venta_items,
      db.cuotas,
      db.pagos,
    ],
    async () => {
      // Se vuelve a chequear dentro de la transacción: si otra pestaña sembró
      // mientras tanto, esta no pisa ni duplica la demo.
      const [clientesActuales, ventasActuales, cuotasActuales] =
        await Promise.all([
          db.clientes.count(),
          db.ventas.count(),
          db.cuotas.count(),
        ]);
      if (
        clientesActuales > 0 ||
        ventasActuales > 0 ||
        cuotasActuales > 0
      ) {
        return false;
      }

      await db.clientes.bulkPut(clientes);
      await db.productos.bulkPut(productos);
      await db.ventas.bulkPut(ventas);
      await db.venta_items.bulkPut(items);
      await db.cuotas.bulkPut(cuotas);
      await db.pagos.bulkPut(pagos);
      return true;
    },
  );

  return sembradas;
}

/**
 * Carga la demo solo si la base está vacía y no hay sesión de Supabase.
 * Idempotente y segura de llamar varias veces (por ejemplo, en un efecto de
 * React en modo estricto): las llamadas concurrentes comparten la misma promesa.
 */
export function seedDemoDataIfEmpty(): Promise<boolean> {
  if (!MODO_DEMO) return Promise.resolve(false);
  if (!semillaEnCurso) {
    semillaEnCurso = sembrar().finally(() => {
      semillaEnCurso = null;
    });
  }
  return semillaEnCurso;
}

/** @deprecated Usá `seedDemoDataIfEmpty`. Se mantiene por compatibilidad. */
export async function seedInitialDataIfNeeded(): Promise<void> {
  await seedDemoDataIfEmpty();
}

/**
 * Borra los datos cargados en el dispositivo (clientes, catálogo, ventas,
 * cuotas, pagos y cola de sync). Conserva ajustes y perfil.
 */
export async function clearLocalData(): Promise<void> {
  await openDatabase();
  await db.transaction(
    "rw",
    [
      db.clientes,
      db.productos,
      db.ventas,
      db.venta_items,
      db.cuotas,
      db.pagos,
      db.sync_queue,
    ],
    async () => {
      await Promise.all([
        db.clientes.clear(),
        db.productos.clear(),
        db.ventas.clear(),
        db.venta_items.clear(),
        db.cuotas.clear(),
        db.pagos.clear(),
        db.sync_queue.clear(),
      ]);
    },
  );
  semillaEnCurso = null;
}
