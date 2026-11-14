export type TipoPago = 'credito' | 'contado';
export type FrecuenciaCuota = 'diario' | 'semanal' | 'quincenal' | 'mensual' | 'personalizado';
export type EstadoCuota = 'pendiente' | 'pagada' | 'atrasada';
export type EstadoVenta = 'activa' | 'completada' | 'cancelada';
export type MetodoPago = 'efectivo' | 'transferencia' | 'otro';
export type RolUsuario = 'superadmin' | 'admin' | 'user';

export interface Profile {
  id: string;
  user_id: string;
  email: string | null;
  nombre: string | null;
  negocio_nombre?: string;
  telefono?: string;
  /** Email de contacto personal (distinto del email de Google). */
  contacto_email?: string | null;
  /** Dirección que se imprime en los comprobantes. */
  perfil_direccion?: string | null;
  /** Foto de perfil (data URL JPEG). */
  foto_url?: string | null;
  rol: RolUsuario;
  creado_en: string;
  actualizado_en?: string;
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
  /**
   * Anulación (borrado lógico). Si tiene fecha, el pago NO cuenta en saldos,
   * totales ni cierre de caja, pero se conserva para auditoría.
   */
  anulado_en?: string | null;
  /** Quién anuló (uid). */
  anulado_por?: string | null;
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

/** Cierre de caja / arqueo diario (coincide con schema.sql cash_closures) */
export interface CashClosure {
  id: string;
  user_id: string;
  fecha: string; // YYYY-MM-DD (fecha del día que se cierra)
  // Montos del sistema
  total_cobrado: number;        // Total cobrado (efectivo + transferencia)
  efectivo_sistema: number;     // Total cobrado en efectivo según el sistema
  transferencia_sistema: number; // Total cobrado en transferencia según el sistema
  // Arqueo físico
  efectivo_real: number;        // Lo que la dueña cuenta en la mano
  // Diferencia
  diferencia: number;           // efectivo_real - efectivo_sistema (positivo = sobra, negativo = falta)
  // Estado y notas
  estado: "abierto" | "cerrado";
  notas?: string | null;
  // Auditoría
  creado_por: string;           // uid de creación
  creado_en: string;            // ISO timestamp
  cerrado_en?: string;          // ISO timestamp del cierre
  actualizado_en?: string;      // ISO timestamp
}

/** Tipo para el formulario de cierre */
export interface CashClosureInput {
  fecha: string;                // YYYY-MM-DD
  efectivo_real: number;
  notas?: string | null;
}

/** Resultado del cálculo de cierre del día */
export interface CashClosureCalculado {
  fecha: string;
  total_cobrado: number;
  efectivo_sistema: number;
  transferencia_sistema: number;
  // Para que la UI pueda mostrar el desglose antes de guardar
}

/** Alias para compatibilidad hacia atrás */
export type CierreCaja = CashClosure;
export type CierreCajaInput = CashClosureInput;
export type CierreCajaResultado = CashClosure;

/** Usuario con rol de superadmin, admin o user (para panel de superadmin) */
export interface Usuario {
  id: string;
  user_id: string;
  email: string | null;
  nombre: string | null;
  negocio_nombre?: string;
  telefono?: string;
  rol: RolUsuario;
  creado_en: string;
  actualizado_en?: string;
}

/** Tipo de aviso del centro de notificaciones. */
export type TipoNotificacion =
  | "deuda_vencida"
  | "vence_hoy"
  | "stock_bajo"
  | "sin_stock";

/**
 * Aviso local (campanita de la app).
 *
 * `clave` es estable por evento (cuota o producto) para no duplicar avisos en
 * cada barrido: si ya existe, se actualiza; si el evento desaparece (se cobró o
 * se repuso stock), se borra.
 */
export interface Notificacion {
  id: string;
  user_id: string;
  clave: string;
  tipo: TipoNotificacion;
  titulo: string;
  detalle: string;
  href: string;
  severidad: "alta" | "media";
  creada_en: string;
  leida_en: string | null;
}
