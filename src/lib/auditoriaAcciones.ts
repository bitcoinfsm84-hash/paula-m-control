/**
 * Catálogo de acciones de auditoría (Fase 88).
 *
 * Módulo puro (sin Supabase ni React) para que la UI y los tests compartan
 * etiquetas y tonos, incluyendo los eventos nuevos de usuarios, equipo,
 * negocios y leads.
 */

export type TonoAccion = "danger" | "amber" | "accent" | "neutral";

export const ACCIONES_AUDITORIA: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: "", label: "Todas" },
  { value: "usuario_alta", label: "Alta de usuario" },
  { value: "negocio_alta", label: "Alta de negocio" },
  { value: "negocio_moneda", label: "Cambio de moneda" },
  { value: "negocio_renombrado", label: "Negocio renombrado" },
  { value: "miembro_alta", label: "Alta de miembro" },
  { value: "miembro_rol", label: "Cambio de rol de miembro" },
  { value: "miembro_baja", label: "Baja de miembro" },
  { value: "miembro_reactivado", label: "Miembro reactivado" },
  { value: "lead_alta", label: "Lead de la landing" },
  { value: "lead_estado", label: "Cambio de estado de lead" },
  { value: "lead_convertido", label: "Lead convertido" },
  { value: "venta_devuelta", label: "Venta devuelta" },
  { value: "venta_devuelta_parcial", label: "Devolución parcial de venta" },
  { value: "tenencia_entrega", label: "Entrega de tenencia" },
  { value: "tenencia_devolucion", label: "Devolución de tenencia" },
  { value: "cuenta_rol", label: "Cambio de rol" },
  { value: "cuenta_app", label: "Cambio de app" },
  { value: "cuenta_alta", label: "Alta de cuenta" },
  { value: "cuenta_baja", label: "Baja de cuenta" },
  { value: "app_alta", label: "Alta de app" },
  { value: "app_pausada", label: "App pausada" },
  { value: "app_activada", label: "App activada" },
  { value: "app_renombrada", label: "App renombrada" },
  { value: "soporte_ver_cuenta", label: "Soporte: ver cuenta" },
  { value: "sesiones_cerradas", label: "Sesiones cerradas" },
];

export function etiquetaAccion(accion: string): string {
  return (
    ACCIONES_AUDITORIA.find((opcion) => opcion.value === accion)?.label ?? accion
  );
}

/** Tono visual de la acción (el Badge lo consume como string). */
export function tonoAccion(accion: string): TonoAccion {
  if (accion.includes("baja") || accion.includes("pausada")) return "danger";
  if (accion === "lead_convertido" || accion.startsWith("soporte")) {
    return "accent";
  }
  if (
    accion.startsWith("cuenta_rol") ||
    accion.startsWith("cuenta_app") ||
    accion.startsWith("miembro_") ||
    accion.startsWith("venta_devuelta") ||
    accion.startsWith("tenencia_") ||
    accion === "negocio_moneda"
  ) {
    return "amber";
  }
  return "neutral";
}
