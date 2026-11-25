/**
 * Helpers para eventos promocionales (Panel de Administración).
 * 
 * Tipos y utilidades para la gestión de eventos en el panel de la dueña/empleada.
 */

import type { ProductoCatalogo } from "./catalogo";

export type TipoEvento = "black-friday" | "cyber-monday" | "liquidacion" | "personalizado";

export interface EventoPromocionalAdmin {
  id: string;
  negocio_id: string;
  nombre: string;
  slug: string | null;
  tipo: TipoEvento;
  fecha_inicio: string; // ISO date
  fecha_fin: string; // ISO date
  porcentaje_descuento: number | null;
  mensaje: string | null;
  activo: boolean;
  aprobado: boolean;
  aprobado_por: string | null;
  aprobado_en: string | null;
  creado_por: string;
  creado_en: string;
  actualizado_en: string;
  /** Productos asociados (cuando se lee con join) */
  productos?: EventoProductoAdmin[];
}

export interface EventoProductoAdmin {
  id: string;
  evento_id: string;
  producto_id: string;
  precio_promocional: number | null;
  producto?: Pick<ProductoCatalogo, "id" | "nombre" | "categoria" | "precio_venta" | "imagen_url" | "stock_actual">;
}

export interface CrearEventoInput {
  nombre: string;
  tipo: TipoEvento;
  fecha_inicio: string;
  fecha_fin: string;
  porcentaje_descuento?: number | null;
  mensaje?: string | null;
  activo?: boolean;
  productos: Array<{
    producto_id: string;
    precio_promocional?: number | null;
  }>;
}

export interface ActualizarEventoInput {
  nombre?: string;
  tipo?: TipoEvento;
  fecha_inicio?: string;
  fecha_fin?: string;
  porcentaje_descuento?: number | null;
  mensaje?: string | null;
  activo?: boolean;
  aprobado?: boolean;
  productos?: Array<{
    producto_id: string;
    precio_promocional?: number | null;
  }>;
}

export interface ResultadoEvento {
  ok: boolean;
  evento?: EventoPromocionalAdmin;
  error?: string;
}

export interface ResultadoListaEventos {
  ok: boolean;
  eventos: EventoPromocionalAdmin[];
  error?: string;
}

// Presets para UI
export const PRESETS_EVENTOS_UI: Record<TipoEvento, { 
  nombre: string; 
  descripcion: string;
  icono: string;
  color: string;
  mesesSugeridos: number[];
}> = {
  "black-friday": {
    nombre: "Black Friday",
    descripcion: "Último viernes de noviembre",
    icono: "🏷️",
    color: "accent",
    mesesSugeridos: [11],
  },
  "cyber-monday": {
    nombre: "Cyber Monday",
    descripcion: "Lunes siguiente al Black Friday",
    icono: "💻",
    color: "accent",
    mesesSugeridos: [11],
  },
  "liquidacion": {
    nombre: "Liquidación",
    descripcion: "Fin de temporada / verano",
    icono: "🔥",
    color: "amber",
    mesesSugeridos: [12, 1, 2, 3, 4, 5],
  },
  "personalizado": {
    nombre: "Personalizado",
    descripcion: "Evento a medida con fechas libres",
    icono: "✨",
    color: "ink",
    mesesSugeridos: [],
  },
};

// Calcula la fecha límite para un evento dado
export function obtenerFechaLimiteEvento(fechaFin: string | null | undefined): number | null {
  if (!fechaFin) return null;
  const [año, mes, día] = fechaFin.split("-").map(Number);
  return new Date(año, mes - 1, día, 23, 59, 59).getTime();
}

// Verifica si un evento está activo (fecha actual dentro del rango)
export function eventoEstaActivo(fechaInicio: string, fechaFin: string): boolean {
  const hoy = new Date();
  const inicio = new Date(fechaInicio);
  const fin = new Date(fechaFin);
  return hoy >= inicio && hoy <= fin;
}

// Formatea el contador de cierre para mostrar en el frontend
export function formatearCierreEvento(fechaFin: string): string {
  const fin = new Date(fechaFin);
  const hoy = new Date();
  const diffDias = Math.ceil((fin.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
  
  if (diffDias <= 0) return "Finalizado";
  if (diffDias === 1) return "1 día restante";
  return `${diffDias} días restantes`;
}

// Formatea contador completo (días, horas, minutos, segundos)
export function formatearContadorCompleto(fechaFin: string): {
  dias: number;
  horas: number;
  minutos: number;
  segundos: number;
  texto: string;
  vencido: boolean;
} {
  const fin = new Date(fechaFin);
  const ahora = new Date();
  const diffMs = fin.getTime() - ahora.getTime();
  
  if (diffMs <= 0) {
    return { dias: 0, horas: 0, minutos: 0, segundos: 0, texto: "Finalizado", vencido: true };
  }
  
  const dias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const horas = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutos = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  const segundos = Math.floor((diffMs % (1000 * 60)) / 1000);
  
  let texto = "";
  if (dias > 0) texto += `${dias}d `;
  if (horas > 0 || dias > 0) texto += `${horas}h `;
  texto += `${minutos}m ${segundos}s`;
  
  return { dias, horas, minutos, segundos, texto: texto.trim(), vencido: false };
}

export type { ProductoCatalogo } from "./catalogo";