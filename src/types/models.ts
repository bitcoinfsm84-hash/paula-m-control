export type TipoPago = 'credito' | 'contado';
export type FrecuenciaCuota = 'diario' | 'semanal' | 'quincenal' | 'mensual' | 'personalizado';
export type EstadoCuota = 'pendiente' | 'pagada' | 'atrasada';
export type EstadoVenta = 'activa' | 'completada' | 'cancelada';
export type MetodoPago = 'efectivo' | 'transferencia' | 'otro';

export interface Profile {
  id: string;
  email: string | null;
  nombre: string | null;
  negocio_nombre?: string;
  telefono?: string;
  created_at: string;
  updated_at: string;
}

export interface Cliente {
  id: string;
  user_id: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  notas: string | null;
  activo: boolean;
  created_at: string;
  updated_at?: string;
}

export interface Producto {
  id: string;
  user_id: string;
  nombre: string;
  categoria: string;
  precio_costo: number;
  precio_venta: number;
  stock_actual: number;
  imagen_url: string | null;
  activo: boolean;
  created_at: string;
  updated_at?: string;
}

export interface Venta {
  id: string;
  user_id: string;
  cliente_id: string;
  fecha: string;
  total: number;
  tipo_pago: TipoPago;
  frecuencia_cuotas: FrecuenciaCuota;
  cantidad_cuotas: number;
  estado: EstadoVenta;
  notas: string | null;
  created_at: string;
  updated_at?: string;
}

export interface VentaItem {
  id: string;
  user_id: string;
  venta_id: string;
  producto_id: string | null;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  created_at: string;
}

export interface Cuota {
  id: string;
  user_id: string;
  venta_id: string;
  numero_cuota: number;
  monto: number;
  monto_pagado: number;
  fecha_vencimiento: string; // YYYY-MM-DD
  estado: EstadoCuota;
  fecha_pago: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Pago {
  id: string;
  user_id: string;
  cuota_id: string;
  venta_id: string;
  monto: number;
  fecha_pago: string;
  metodo_pago: MetodoPago;
  comprobante_numero?: string;
  notas?: string;
  created_at: string;
}

// Tipos compuestos para la UI (después de joins)
export interface ClienteConDeuda extends Cliente {
  total_deuda?: number;
  cuotas_atrasadas?: number;
}

export interface VentaConRelaciones extends Venta {
  cliente?: Cliente;
  items?: VentaItem[];
  cuotas?: Cuota[];
}

export interface CuotaConRelaciones extends Cuota {
  clienteNombre?: string;
  clienteTelefono?: string;
  productoNombre?: string;
  totalCuotas?: number;
}
