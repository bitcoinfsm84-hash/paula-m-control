/**
 * Helpers para eventos promocionales.
 * 
 * Maneja la lectura de eventos activos con caché y fallback, y convierte
 * datos de eventos a formato de catálogo para la vidriera pública.
 */

import type { ProductoCatalogo } from "./catalogo";

export type TipoEvento = "black-friday" | "cyber-monday" | "liquidacion" | "personalizado";

export interface EventoPromocional {
  evento_id: string;
  nombre: string;
  tipo: TipoEvento;
  fecha_inicio: string; // ISO date
  fecha_fin: string; // ISO date
  porcentaje_descuento: number | null;
  mensaje: string | null;
  productos: EventoProducto[] | null;
  slug: string | null;
}

export interface EventoProducto {
  producto_id: string;
  precio_promocional: number | null;
}

export interface ProductoCatalogoConEvento extends ProductoCatalogo {
  evento_id?: string | null;
}

// Preset de fechas típicos para eventos
export const PRESETS_EVENTOS: Record<TipoEvento, { nombre: string; meses: number[] }> = {
  "black-friday": {
    nombre: "Black Friday",
    meses: [11], // Noviembre
  },
  "cyber-monday": {
    nombre: "Cyber Monday",
    meses: [11], // Noviembre
  },
  "liquidacion": {
    nombre: "Liquidación",
    meses: [12, 1, 2, 3, 4, 5], // Verano/otoño
  },
  "personalizado": {
    nombre: "Personalizado",
    meses: [],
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

// Exportar ProductoCatalogo para uso en components
export type { ProductoCatalogo };