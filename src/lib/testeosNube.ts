import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { guardarCacheRpc, leerCacheRpc } from "@/lib/cacheRpcPublica";
import {
  itemTesteoDesde,
  parseTesteo,
  type ItemTesteo,
  type MensajeTesteoAdmin,
  type TesteoAdmin,
  type TesteoPublico,
  type TipoReaccionTesteo,
} from "./testeos";

export type {
  ItemTesteo,
  MensajeTesteoAdmin,
  TesteoAdmin,
  TesteoPublico,
  TipoReaccionTesteo,
} from "./testeos";

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}
export type EstadoTesteo =
  | { estado: "ok"; testeo: TesteoPublico | null }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

function esFuncionInexistente(error: { message?: string; code?: string }): boolean {
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

export async function consultarTesteoActivo(
  slug: string,
): Promise<EstadoTesteo> {
  const clave = `testeo:${slug}`;
  const cache = leerCacheRpc<EstadoTesteo>(clave);
  if (cache) return cache;
  const estado = await consultarTesteoActivoSinCache(slug);
  if (estado.estado !== "error") guardarCacheRpc(clave, estado);
  return estado;
}

async function consultarTesteoActivoSinCache(
  slug: string,
): Promise<EstadoTesteo> {
  const cliente = getSupabasePublico();
  if (!cliente) return { estado: "no_sql" };
  try {
    const { data, error } = await cliente.rpc("catalogo_testeo_activo", {
      p_slug: slug,
    });
    if (error) {
      return esFuncionInexistente(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }
    return { estado: "ok", testeo: parseTesteo(data) };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

const CLAVE_TESTEO = "pm:testeo:dispositivo";

export function claveTesteo(): string {
  if (typeof window === "undefined") return "servidor";
  try {
    const guardada = window.localStorage.getItem(CLAVE_TESTEO);
    if (guardada) return guardada;
    const nueva =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(CLAVE_TESTEO, nueva);
    return nueva;
  } catch {
    return "sin-storage";
  }
}

export async function reaccionarTesteo(
  testeoId: string,
  productoId: string,
  tipo: TipoReaccionTesteo,
): Promise<{
  ok: boolean;
  corazones?: number;
  fuegos?: number;
  compartidos?: number;
  error?: string;
}> {
  const cliente = getSupabasePublico();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("reaccionar_testeo", {
      p_testeo_id: testeoId,
      p_producto_id: productoId,
      p_tipo: tipo,
      p_clave: claveTesteo(),
    });
    if (error) return { ok: false, error: error.message };
    const fila = objeto(data);
    return {
      ok: true,
      corazones: fila ? numero(fila.corazones) : undefined,
      fuegos: fila ? numero(fila.fuegos) : undefined,
      compartidos: fila ? numero(fila.compartidos) : undefined,
    };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function enviarMensajeTesteo(
  testeoId: string,
  productoId: string,
  mensaje: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabasePublico();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  const validado = validarMensajeTesteo(mensaje);
  if (!validado.ok) return { ok: false, error: validado.error };
  const limpio = validado.texto;
  try {
    const { error } = await cliente.rpc("enviar_mensaje_testeo", {
      p_testeo_id: testeoId,
      p_producto_id: productoId,
      p_mensaje: limpio,
      p_clave: claveTesteo(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/** Texto plano, sin etiquetas, controles ni espacios repetidos. */
export function sanitizarMensajeTesteo(mensaje: string): string {
  return mensaje
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function validarMensajeTesteo(
  mensaje: string,
): { ok: true; texto: string } | { ok: false; error: string } {
  const texto = sanitizarMensajeTesteo(mensaje);
  if (!texto) return { ok: false, error: "Escribí un mensaje." };
  if (texto.length > 140) {
    return { ok: false, error: "El mensaje no puede superar 140 caracteres." };
  }
  return { ok: true, texto };
}

export async function consultarTesteoAdmin(): Promise<{
  ok: boolean;
  testeos: TesteoAdmin[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, testeos: [], error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("testeo_metricas_admin");
    if (error) {
      return {
        ok: false,
        testeos: [],
        error: esFuncionInexistente(error)
          ? "Falta aplicar la Fase 69 en Supabase."
          : error.message,
      };
    }
    if (!Array.isArray(data)) return { ok: true, testeos: [] };
    const testeos: TesteoAdmin[] = [];
    for (const crudo of data) {
      const fila = objeto(crudo);
      if (!fila) continue;
      const id = texto(fila.id);
      const pregunta = texto(fila.pregunta);
      if (!id || !pregunta) continue;
      const items = Array.isArray(fila.items)
        ? fila.items.map(itemTesteoDesde).filter((item): item is ItemTesteo => item !== null)
        : [];
      const mensajes = Array.isArray(fila.mensajes)
        ? fila.mensajes
            .map((crudoMensaje): MensajeTesteoAdmin | null => {
              const m = objeto(crudoMensaje);
              const mensaje = m ? texto(m.mensaje) : null;
              const productoId = m ? texto(m.producto_id ?? m.productoId) : null;
              if (!mensaje || !productoId) return null;
              return {
                productoId,
                mensaje,
                creadoEn: texto(m?.creado_en ?? m?.creadoEn) ?? "",
              };
            })
            .filter((m): m is MensajeTesteoAdmin => m !== null)
        : [];
      testeos.push({
        id,
        negocioId: texto(fila.negocio_id ?? fila.negocioId) ?? "",
        pregunta,
        activo: fila.activo !== false,
        creadoEn: texto(fila.creado_en ?? fila.creadoEn) ?? "",
        items,
        mensajes,
      });
    }
    return { ok: true, testeos };
  } catch (fallo) {
    return {
      ok: false,
      testeos: [],
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function guardarTesteo(datos: {
  id?: string | null;
  negocioId: string;
  pregunta: string;
  productos: string[];
  activo?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("guardar_testeo", {
      p_id: datos.id?.trim() || null,
      p_negocio_id: datos.negocioId,
      p_pregunta: datos.pregunta,
      p_productos: datos.productos,
      p_activo: datos.activo ?? true,
    });
    if (error) return { ok: false, error: error.message };
    const fila = objeto(data);
    return { ok: true, id: fila ? texto(fila.id) ?? undefined : undefined };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function cerrarTesteo(
  id: string,
  negocioId: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { error } = await cliente.rpc("cerrar_testeo", {
      p_id: id,
      p_negocio_id: negocioId,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
