"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db, type LocalUserProfile } from "@/db/dexie";
import { queueSyncOperation } from "@/db/syncEngine";
import type { 
  Cliente, 
  Producto, 
  Venta, 
  VentaItem, 
  Cuota, 
  Pago,
  MetodoPago,
  ClienteConDeuda,
  CuotaConRelaciones
} from "@/types/models";
import type { CuotaCalculada } from "@/lib/cuotasCalculator";

/**
 * Hook reactivo para el perfil y datos del negocio (nombre de la tienda, teléfono)
 */
export function useBusinessProfile() {
  const profile = useLiveQuery(async () => {
    return await db.user_profile.get("local-profile");
  }, []);

  const updateProfile = async (data: Partial<LocalUserProfile>) => {
    const current = await db.user_profile.get("local-profile");
    const updated: LocalUserProfile = {
      id: "local-profile",
      email: current?.email || "",
      nombre: data.nombre ?? current?.nombre ?? "Dueña",
      negocio_nombre: data.negocio_nombre ?? current?.negocio_nombre ?? "Mi Negocio",
      telefono: data.telefono ?? current?.telefono ?? "",
      ...data,
    };
    await db.user_profile.put(updated);
    return updated;
  };

  return {
    profile: profile || {
      id: "local-profile",
      email: "",
      nombre: "Dueña",
      negocio_nombre: "Mi Negocio",
      telefono: "",
    },
    updateProfile,
    isLoading: profile === undefined,
  };
}

/**
 * Hook para obtener la lista reactiva de clientas con sus deudas calculadas
 */
export function useClientes() {
  const clientes = useLiveQuery(async () => {
    const allClientes = await db.clientes.filter((c) => c.activo === true).toArray();
    const cuotasPendientes = await db.cuotas
      .filter((c) => c.estado === "pendiente" || c.estado === "atrasada")
      .toArray();
    const todasVentas = await db.ventas.toArray();
    const ventaToCliente = new Map(todasVentas.map((v) => [v.id, v.cliente_id]));

    const hoyStr = new Date().toISOString().split("T")[0];

    const result: ClienteConDeuda[] = allClientes.map((cliente) => {
      let totalDeuda = 0;
      let atrasadas = 0;

      for (const c of cuotasPendientes) {
        const clienteIdDeVenta = ventaToCliente.get(c.venta_id);
        if (clienteIdDeVenta === cliente.id) {
          totalDeuda += (c.monto - (c.monto_pagado || 0));
          if (c.fecha_vencimiento < hoyStr) {
            atrasadas++;
          }
        }
      }

      return {
        ...cliente,
        total_deuda: totalDeuda,
        cuotas_atrasadas: atrasadas,
      };
    });

    return result;
  }, []);

  return {
    clientes: clientes || [],
    isLoading: clientes === undefined,
  };
}

/**
 * Hook para obtener el catálogo reactivo de productos
 */
export function useProductos() {
  const productos = useLiveQuery(async () => {
    return await db.productos.filter((p) => p.activo === true).toArray();
  }, []);

  return {
    productos: productos || [],
    isLoading: productos === undefined,
  };
}

/**
 * Hook para obtener los datos del "Radar del Día"
 */
export function useRadarDelDia() {
  const radarData = useLiveQuery(async () => {
    const hoyStr = new Date().toISOString().split("T")[0];

    const todasCuotas = await db.cuotas.toArray();
    const todosPagos = await db.pagos.toArray();
    const todosClientes = await db.clientes.toArray();
    const todasVentas = await db.ventas.toArray();

    // Mapas para joins rápidos en memoria
    const clienteMap = new Map(todosClientes.map((c) => [c.id, c]));
    const ventaMap = new Map(todasVentas.map((v) => [v.id, v]));

    let aCobrarHoy = 0;
    let carteraTotal = 0;
    let cuotasAtrasadasMonto = 0;
    let atrasadasCount = 0;

    const cuotasHoyList: CuotaConRelaciones[] = [];

    for (const c of todasCuotas) {
      const venta = ventaMap.get(c.venta_id);
      const cliente = venta ? clienteMap.get(venta.cliente_id) : undefined;
      const pendiente = c.monto - (c.monto_pagado || 0);

      // Cartera total
      if (c.estado !== "pagada") {
        carteraTotal += pendiente;
      }

      // Cuotas que vencen hoy
      if (c.fecha_vencimiento === hoyStr) {
        if (c.estado !== "pagada") {
          aCobrarHoy += pendiente;
        }

        cuotasHoyList.push({
          ...c,
          clienteNombre: cliente?.nombre || "Clienta no especificada",
          clienteTelefono: cliente?.telefono || "",
          productoNombre: venta?.notas || "Venta a crédito",
        });
      }

      // Cuotas atrasadas (vencidas antes de hoy y no pagadas)
      if (c.fecha_vencimiento < hoyStr && c.estado !== "pagada") {
        cuotasAtrasadasMonto += pendiente;
        atrasadasCount++;
      }
    }

    // Pagos registrados hoy
    let cobradoHoy = 0;
    for (const p of todosPagos) {
      if (p.fecha_pago.startsWith(hoyStr)) {
        cobradoHoy += p.monto;
      }
    }

    return {
      aCobrarHoy,
      cobradoHoy,
      carteraTotal,
      cuotasAtrasadasMonto,
      atrasadasCount,
      cuotasHoyList,
    };
  }, []);

  return {
    radar: radarData || {
      aCobrarHoy: 0,
      cobradoHoy: 0,
      carteraTotal: 0,
      cuotasAtrasadasMonto: 0,
      atrasadasCount: 0,
      cuotasHoyList: [],
    },
    isLoading: radarData === undefined,
  };
}

/**
 * Operación atómica: Crear nueva clienta
 */
export async function crearClienteLocal(
  clienteData: Omit<Cliente, "id" | "user_id" | "activo" | "created_at">, 
  userId: string = "local-user"
) {
  const id = crypto.randomUUID();
  const nuevoCliente: Cliente = {
    ...clienteData,
    id,
    user_id: userId,
    activo: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  await db.clientes.put(nuevoCliente);
  await queueSyncOperation("clientes", "INSERT", id, nuevoCliente);
  return nuevoCliente;
}

/**
 * Operación atómica: Crear nuevo producto
 */
export async function crearProductoLocal(
  productoData: Omit<Producto, "id" | "user_id" | "activo" | "created_at">, 
  userId: string = "local-user"
) {
  const id = crypto.randomUUID();
  const nuevoProducto: Producto = {
    ...productoData,
    id,
    user_id: userId,
    activo: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  await db.productos.put(nuevoProducto);
  await queueSyncOperation("productos", "INSERT", id, nuevoProducto);
  return nuevoProducto;
}

/**
 * Operación atómica: Crear Venta a Crédito
 * - Registra la venta
 * - Descuenta stock del producto en el acto
 * - Genera todas las cuotas calendarizadas
 * - Encola las operaciones de sincronización
 */
export async function crearVentaACreditoLocal({
  clienteId,
  productoId,
  productoNombre,
  cantidad = 1,
  precioUnitario,
  frecuencia,
  cuotas,
  notas,
  userId = "local-user",
}: {
  clienteId: string;
  productoId: string;
  productoNombre: string;
  cantidad?: number;
  precioUnitario: number;
  frecuencia: Venta["frecuencia_cuotas"];
  cuotas: CuotaCalculada[];
  notas?: string;
  userId?: string;
}) {
  const total = precioUnitario * cantidad;
  const ventaId = crypto.randomUUID();

  const nuevaVenta: Venta = {
    id: ventaId,
    user_id: userId,
    cliente_id: clienteId,
    fecha: new Date().toISOString(),
    total,
    tipo_pago: "credito",
    frecuencia_cuotas: frecuencia,
    cantidad_cuotas: cuotas.length,
    estado: "activa",
    notas: notas || productoNombre,
    created_at: new Date().toISOString(),
  };

  const ventaItem: VentaItem = {
    id: crypto.randomUUID(),
    user_id: userId,
    venta_id: ventaId,
    producto_id: productoId,
    nombre_producto: productoNombre,
    cantidad,
    precio_unitario: precioUnitario,
    subtotal: total,
    created_at: new Date().toISOString(),
  };

  // Preparamos cuotas para la base de datos
  const cuotasRows: Cuota[] = cuotas.map((c) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    venta_id: ventaId,
    numero_cuota: c.numeroCuota,
    monto: c.monto,
    monto_pagado: 0,
    fecha_vencimiento: c.fechaVencimiento,
    estado: "pendiente",
    fecha_pago: null,
    created_at: new Date().toISOString(),
  }));

  // Transacción local en Dexie
  await db.transaction("rw", [db.ventas, db.venta_items, db.cuotas, db.productos, db.sync_queue], async () => {
    // 1. Guardar cabecera de venta
    await db.ventas.put(nuevaVenta);
    await queueSyncOperation("ventas", "INSERT", ventaId, nuevaVenta);

    // 2. Guardar item de venta
    await db.venta_items.put(ventaItem);
    await queueSyncOperation("venta_items", "INSERT", ventaItem.id, ventaItem);

    // 3. Descontar stock del producto
    const prod = await db.productos.get(productoId);
    if (prod) {
      const nuevoStock = Math.max(0, prod.stock_actual - cantidad);
      await db.productos.update(productoId, { stock_actual: nuevoStock });
      await queueSyncOperation("productos", "UPDATE", productoId, { ...prod, stock_actual: nuevoStock });
    }

    // 4. Guardar todas las cuotas
    for (const cuotaRow of cuotasRows) {
      await db.cuotas.put(cuotaRow);
      await queueSyncOperation("cuotas", "INSERT", cuotaRow.id, cuotaRow);
    }
  });

  return { venta: nuevaVenta, cuotas: cuotasRows };
}

/**
 * Operación atómica: Registrar Pago de Cuota
 * - Marca cuota como pagada
 * - Crea fila en tabla pagos
 * - Si todas las cuotas de la venta están pagadas, marca la venta como "completada"
 * - Encola las operaciones de sincronización
 */
export async function registrarPagoCuotaLocal({
  cuotaId,
  monto,
  metodoPago = "efectivo",
  userId = "local-user",
}: {
  cuotaId: string;
  monto: number;
  metodoPago?: MetodoPago;
  userId?: string;
}) {
  const cuota = await db.cuotas.get(cuotaId);
  if (!cuota) throw new Error("Cuota no encontrada");

  const pagoId = crypto.randomUUID();
  const fechaPago = new Date().toISOString();

  const nuevoPago: Pago = {
    id: pagoId,
    user_id: userId,
    cuota_id: cuotaId,
    venta_id: cuota.venta_id,
    monto,
    fecha_pago: fechaPago,
    metodo_pago: metodoPago,
    comprobante_numero: `REC-${Date.now().toString().slice(-6)}`,
    created_at: fechaPago,
  };

  const updatedCuota: Partial<Cuota> = {
    estado: "pagada",
    monto_pagado: monto,
    fecha_pago: fechaPago,
    updated_at: fechaPago,
  };

  await db.transaction("rw", [db.cuotas, db.pagos, db.ventas, db.sync_queue], async () => {
    // 1. Actualizar cuota
    await db.cuotas.update(cuotaId, updatedCuota);
    await queueSyncOperation("cuotas", "UPDATE", cuotaId, { ...cuota, ...updatedCuota });

    // 2. Registrar pago
    await db.pagos.put(nuevoPago);
    await queueSyncOperation("pagos", "INSERT", pagoId, nuevoPago);

    // 3. Verificar si se completó la venta
    const cuotasDeLaVenta = await db.cuotas.where("venta_id").equals(cuota.venta_id).toArray();
    const pendientes = cuotasDeLaVenta.filter((c) => c.id !== cuotaId && c.estado !== "pagada");

    if (pendientes.length === 0) {
      await db.ventas.update(cuota.venta_id, { estado: "completada" });
      const v = await db.ventas.get(cuota.venta_id);
      if (v) {
        await queueSyncOperation("ventas", "UPDATE", cuota.venta_id, { ...v, estado: "completada" });
      }
    }
  });

  return { pago: nuevoPago, cuota: { ...cuota, ...updatedCuota } };
}

/**
 * Hook para el Panel de Administración: Métricas globales de rentabilidad, caja y previsión
 */
export function useAdminMetrics() {
  const metrics = useLiveQuery(async () => {
    const ahora = new Date();
    const hoyStr = ahora.toISOString().split("T")[0];
    const anioActual = ahora.getFullYear();
    const mesActual = ahora.getMonth() + 1;
    const mesActualPrefix = `${anioActual}-${String(mesActual).padStart(2, "0")}`;

    const mesAnteriorDate = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
    const mesAnteriorPrefix = `${mesAnteriorDate.getFullYear()}-${String(mesAnteriorDate.getMonth() + 1).padStart(2, "0")}`;

    const todosPagos = await db.pagos.toArray();
    const todasCuotas = await db.cuotas.toArray();
    const todosClientes = await db.clientes.toArray();
    const todosProductos = await db.productos.toArray();
    const todasVentas = await db.ventas.toArray();

    // 1. Cobrado este mes y mes anterior
    let cobradoMesActual = 0;
    let cobradoMesAnterior = 0;
    for (const p of todosPagos) {
      if (p.fecha_pago.startsWith(mesActualPrefix)) {
        cobradoMesActual += p.monto;
      } else if (p.fecha_pago.startsWith(mesAnteriorPrefix)) {
        cobradoMesAnterior += p.monto;
      }
    }

    // 2. Capital en la calle y atrasado
    let capitalEnLaCalle = 0;
    let capitalAtrasado = 0;
    for (const c of todasCuotas) {
      if (c.estado !== "pagada") {
        const saldo = c.monto - (c.monto_pagado || 0);
        capitalEnLaCalle += saldo;
        if (c.fecha_vencimiento < hoyStr) {
          capitalAtrasado += saldo;
        }
      }
    }

    // 3. Inventario en stock
    let valorCostoInventario = 0;
    let valorVentaInventario = 0;
    let unidadesEnStock = 0;
    for (const prod of todosProductos) {
      valorCostoInventario += prod.precio_costo * prod.stock_actual;
      valorVentaInventario += prod.precio_venta * prod.stock_actual;
      unidadesEnStock += prod.stock_actual;
    }

    // 4. Morosidad
    const ventaToCliente = new Map(todasVentas.map((v) => [v.id, v.cliente_id]));
    const clientesAtrasadosSet = new Set<string>();

    for (const c of todasCuotas) {
      if (c.estado !== "pagada" && c.fecha_vencimiento < hoyStr) {
        const cId = ventaToCliente.get(c.venta_id);
        if (cId) clientesAtrasadosSet.add(cId);
      }
    }

    const totalClientes = todosClientes.length;
    const clientesConAtraso = clientesAtrasadosSet.size;
    const tasaMorosidad = totalClientes > 0 
      ? Math.round((clientesConAtraso / totalClientes) * 100) 
      : 0;

    // 5. Previsión semanal (Próximos 7 días a partir de hoy)
    const DIAS_SEMANA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const previsionSemanal: Array<{
      fecha: string;
      diaNombre: string;
      diaNumero: number;
      montoEsperado: number;
      cuotasCount: number;
      esHoy: boolean;
    }> = [];

    for (let i = 0; i < 7; i++) {
      const fechaDia = new Date();
      fechaDia.setDate(ahora.getDate() + i);
      const fechaStr = fechaDia.toISOString().split("T")[0];

      let montoDia = 0;
      let countDia = 0;

      for (const c of todasCuotas) {
        if (c.fecha_vencimiento === fechaStr && c.estado !== "pagada") {
          montoDia += (c.monto - (c.monto_pagado || 0));
          countDia++;
        }
      }

      previsionSemanal.push({
        fecha: fechaStr,
        diaNombre: DIAS_SEMANA[fechaDia.getDay()],
        diaNumero: fechaDia.getDate(),
        montoEsperado: montoDia,
        cuotasCount: countDia,
        esHoy: i === 0,
      });
    }

    return {
      cobradoMesActual,
      cobradoMesAnterior,
      capitalEnLaCalle,
      capitalAtrasado,
      valorCostoInventario,
      valorVentaInventario,
      gananciaProyectadaInventario: valorVentaInventario - valorCostoInventario,
      unidadesEnStock,
      totalClientes,
      clientesConAtraso,
      tasaMorosidad,
      previsionSemanal,
    };
  }, []);

  return {
    metrics: metrics || {
      cobradoMesActual: 0,
      cobradoMesAnterior: 0,
      capitalEnLaCalle: 0,
      capitalAtrasado: 0,
      valorCostoInventario: 0,
      valorVentaInventario: 0,
      gananciaProyectadaInventario: 0,
      unidadesEnStock: 0,
      totalClientes: 0,
      clientesConAtraso: 0,
      tasaMorosidad: 0,
      previsionSemanal: [],
    },
    isLoading: metrics === undefined,
  };
}
