// Import relativo con extensión `.ts` para que `node --test` también pueda
// cargar este módulo (no resuelve el alias `@/`).
import { linkWhatsapp } from "./catalogo.ts";
import {
  mensajeCobro,
  type DatosMensajeCobro,
} from "./cobroMensaje.ts";

/**
 * Datos de cobro de la plataforma (Fase 4).
 *
 * Se configuran por variables de entorno públicas para no hardcodear datos
 * bancarios en el código. Si faltan, la pantalla "Mi suscripción" muestra una
 * guía de configuración en vez de un alias vacío.
 *
 *   NEXT_PUBLIC_ALIAS_COBRO     (alias CBU/CVU, ej. paula.boutique)
 *   NEXT_PUBLIC_CBU_COBRO       (CBU/CVU de 22 dígitos)
 *   NEXT_PUBLIC_WHATSAPP_COBRO  (WhatsApp de la plataforma, con código país)
 */

export interface DatosCobro {
  alias: string | null;
  cbu: string | null;
  whatsapp: string | null;
  configurado: boolean;
}

type Entorno = Record<string, string | undefined>;

function limpiar(valor: string | undefined): string | null {
  const texto = (valor ?? "").trim();
  return texto.length > 0 ? texto : null;
}

/** Lee los datos de cobro del entorno (se puede inyectar un env en tests). */
export function datosDeCobro(env: Entorno = process.env): DatosCobro {
  const alias = limpiar(env.NEXT_PUBLIC_ALIAS_COBRO);
  const cbu = limpiar(env.NEXT_PUBLIC_CBU_COBRO);
  const whatsapp = limpiar(env.NEXT_PUBLIC_WHATSAPP_COBRO);

  return {
    alias,
    cbu,
    whatsapp,
    configurado: Boolean(alias || cbu || whatsapp),
  };
}

/** Texto pre-armado para mandar el comprobante de la transferencia. */
export type ContextoMensajeCobro = Omit<
  DatosMensajeCobro,
  "comercio" | "plan"
>;

export function mensajeComprobante(
  negocioNombre: string | null | undefined,
  planNombre?: string | null,
  contexto?: ContextoMensajeCobro | null,
): string {
  // Fase 2: si la pantalla trae cupo/tramo/alias/referencia, usa el mensaje
  // unificado. Sin contexto se conserva el texto histórico (retrocompatible).
  if (contexto) {
    return mensajeCobro({
      ...contexto,
      comercio: negocioNombre,
      plan: planNombre,
    });
  }

  const negocio = (negocioNombre ?? "").trim() || "mi negocio";
  const plan = (planNombre ?? "").trim();
  return plan
    ? `¡Hola! Te envío el comprobante del pago de ${negocio} (plan ${plan}).`
    : `¡Hola! Te envío el comprobante del pago de ${negocio}.`;
}

/** Link de WhatsApp de la plataforma con el mensaje de comprobante. */
export function linkComprobante(
  cobro: DatosCobro,
  negocioNombre: string | null | undefined,
  planNombre?: string | null,
  contexto?: ContextoMensajeCobro | null,
): string | null {
  return linkWhatsapp(
    cobro.whatsapp,
    mensajeComprobante(negocioNombre, planNombre, contexto),
  );
}

/** "Alias: x · CBU: y" (sólo lo que esté configurado). */
export function textoDatosCobro(cobro: DatosCobro): string {
  const partes: string[] = [];
  if (cobro.alias) partes.push(`Alias: ${cobro.alias}`);
  if (cobro.cbu) partes.push(`CBU/CVU: ${cobro.cbu}`);
  return partes.join(" · ");
}
