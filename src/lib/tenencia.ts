import type { Acceso } from "@/lib/accesoActual";

/**
 * Reglas de pertenencia (tenant) para la capa de datos local-first.
 *
 * Este módulo es PURO a propósito: no importa Dexie ni Supabase, así lo puede
 * usar `useData.ts`, el motor de sync y los tests de `node:test` sin arrastrar
 * IndexedDB (que en Node no existe).
 *
 * Hay dos ejes de visibilidad:
 *
 * 1. **Negocio** (`negocio_id`): filas con un `negocio_id` distinto al activo
 *    nunca se muestran. Las filas viejas (sin `negocio_id`) se toleran como
 *    legado para no perder datos de antes de la migración multi-tenant.
 * 2. **Autoría** (`creado_por`): la revendedora solo ve los clientes que cargó
 *    ella. Admin y empleada ven todo el negocio.
 *
 * Regla de oro: sin acceso resuelto no se muestra nada. Preferimos una lista
 * vacía un instante antes que filtrar mal y mostrar clientes ajenos.
 */

/** Campos de pertenencia que comparten casi todas las filas sincronizadas. */
export interface FilaTenencia {
  negocio_id?: string | null;
  user_id?: string | null;
  creado_por?: string | null;
}

/** Fila que cuelga de un cliente (venta) o de una venta (cuota / pago). */
export interface FilaConCliente {
  negocio_id?: string | null;
  cliente_id?: string | null;
  venta_id?: string | null;
}

const esRevendedor = (acceso: Acceso | null | undefined): boolean =>
  acceso?.rol === "revendedor";

/**
 * ¿La fila pertenece al negocio activo?
 *
 * - Sin acceso no hay negocio: `false` (nunca mostrar "por las dudas").
 * - El superadmin no tiene negocio y no ve datos de clientes: `false`.
 * - Modo legado (`negocioId` null): no hay tenant, se acepta todo.
 * - Filas sin `negocio_id` (viejas) se aceptan; con `negocio_id` distinto, se
 *   descartan.
 */
export function esDelNegocio(
  fila: { negocio_id?: string | null } | null | undefined,
  acceso: Acceso | null | undefined,
): boolean {
  if (!acceso) return false;
  // El soporte de la plataforma ve negocios y miembros, nunca la libreta.
  if (acceso.rol === "superadmin") return false;
  // Modo legado: sin multi-tenant no hay negocio contra el que comparar.
  if (!acceso.negocioId) return true;

  const negocioFila = fila?.negocio_id;
  if (negocioFila === null || negocioFila === undefined || negocioFila === "") {
    return true;
  }
  return negocioFila === acceso.negocioId;
}

/** Filtra cualquier tabla sincronizada por el negocio activo. */
export function filtrarPorNegocio<T extends { negocio_id?: string | null }>(
  filas: readonly T[],
  acceso: Acceso | null | undefined,
): T[] {
  return filas.filter((fila) => esDelNegocio(fila, acceso));
}

/** Contexto mínimo para decidir pertenencia en el motor de sincronización. */
export interface EquipoSync {
  /** uid de la sesión que está sincronizando. */
  userId: string;
  /** Negocio resuelto; `null` en modo legado (sin multi-tenant). */
  negocioId: string | null;
}

/**
 * ¿La fila es del equipo que está sincronizando?
 *
 * Es la regla del motor de sync (distinta de la de la UI): con negocio, manda
 * `negocio_id` y las filas sin negocio se aceptan como legado; sin negocio
 * (modo legado) se sigue validando el autor para no mezclar cuentas.
 *
 * Esta es la regla que impide que el pull borre las ventas de la empleada en
 * el equipo de la dueña: mismo negocio, otro `user_id`, misma libreta.
 */
export function perteneceAlEquipo(
  fila:
    | { user_id?: string | null; negocio_id?: string | null }
    | null
    | undefined,
  equipo: EquipoSync,
): boolean {
  if (!fila) return false;

  if (equipo.negocioId) {
    const negocioFila = fila.negocio_id;
    if (negocioFila === null || negocioFila === undefined || negocioFila === "") {
      return true;
    }
    return negocioFila === equipo.negocioId;
  }

  return fila.user_id === equipo.userId;
}

/**
 * ¿Esta revendedora puede ver este cliente?
 *
 * Admin y empleada ven todo el negocio; la revendedora solo lo que cargó ella
 * (`creado_por === acceso.userId`). Las filas viejas sin autor no son de nadie:
 * la revendedora no las ve (para no mostrarle clientes de otras).
 */
export function esClienteVisible(
  cliente: FilaTenencia | null | undefined,
  acceso: Acceso | null | undefined,
): boolean {
  if (!cliente) return false;
  if (!esDelNegocio(cliente, acceso)) return false;
  if (!esRevendedor(acceso)) return true;

  return Boolean(cliente.creado_por) && cliente.creado_por === acceso?.userId;
}

/**
 * Clientes que puede ver el acceso actual.
 *
 * Sin acceso devuelve lista vacía: la UI muestra "cargando" en vez de exponer
 * datos que después tendría que esconder.
 */
export function clientesVisibles<T extends FilaTenencia>(
  clientes: readonly T[],
  acceso: Acceso | null | undefined,
): T[] {
  if (!acceso) return [];
  return clientes.filter((cliente) => esClienteVisible(cliente, acceso));
}

/** ids de los clientes visibles, para filtrar ventas/cuotas/pagos. */
export function idsVisibles(
  clientes: readonly (FilaTenencia & { id: string })[],
  acceso: Acceso | null | undefined,
): Set<string> {
  return new Set(clientesVisibles(clientes, acceso).map((cliente) => cliente.id));
}

/**
 * Filtra filas que cuelgan de un cliente.
 *
 * - Ventas: se comparan por `cliente_id`.
 * - Cuotas y pagos: no guardan el cliente, así que se resuelven con el mapa
 *   `venta_id → cliente_id` de las ventas (obligatorio para esas tablas).
 *
 * Una fila que no se puede atribuir a ningún cliente visible se descarta: ante
 * la duda, se oculta (nunca se muestra de más).
 */
export function filtrarPorClientes<T extends FilaConCliente>(
  filas: readonly T[],
  idsClientes: ReadonlySet<string>,
  ventaACliente: ReadonlyMap<string, string> | null = null,
): T[] {
  return filas.filter((fila) => {
    if (fila.cliente_id) return idsClientes.has(fila.cliente_id);
    if (fila.venta_id) {
      const clienteId = ventaACliente?.get(fila.venta_id);
      return clienteId ? idsClientes.has(clienteId) : false;
    }
    return false;
  });
}

/**
 * Negocio con el que hay que escribir una fila.
 *
 * Las filas hijas heredan el negocio del padre (venta/cuota/cliente); si el
 * padre no lo tiene (fila vieja), se usa el del acceso. `null` significa "sin
 * multi-tenant" (modo legado / app local sin Supabase).
 */
export function negocioParaEscritura(
  acceso: Acceso | null | undefined,
  padre?: { negocio_id?: string | null } | null,
): string | null {
  const delPadre = padre?.negocio_id;
  if (delPadre) return delPadre;
  return acceso?.negocioId ?? null;
}

/* -------------------------------------------------------------------------- */
/* Plan 2.5 — dependencias de sync                                            */
/* -------------------------------------------------------------------------- */

export type MotivoClienteNoApto = "no_existe" | "otro_negocio";

export interface ResultadoClienteVenta {
  ok: boolean;
  motivo?: MotivoClienteNoApto;
  mensaje: string;
}

/**
 * ¿El cliente puede usarse para crear/vender?
 *
 * Bloquea ventas que después no podrán subir a la nube por el trigger
 * multi-tenant: cliente inexistente o de otro negocio.
 */
export function clienteAptoParaVenta(
  cliente: { negocio_id?: string | null } | null | undefined,
  acceso: Acceso | null | undefined,
): ResultadoClienteVenta {
  if (!cliente) {
    return {
      ok: false,
      motivo: "no_existe",
      mensaje: "El cliente no existe en este dispositivo.",
    };
  }

  const negocioCliente = String(cliente.negocio_id ?? "").trim();
  const negocioAcceso = String(acceso?.negocioId ?? "").trim();

  if (negocioCliente && negocioAcceso && negocioCliente !== negocioAcceso) {
    return {
      ok: false,
      motivo: "otro_negocio",
      mensaje: "El cliente pertenece a otro negocio.",
    };
  }

  return { ok: true, mensaje: "" };
}

export type DecisionDependencia = "subir" | "esperar" | "fallar";

/**
 * Decide qué hacer con una fila hija antes de subirla (Plan 2.5).
 *
 * - `subir`: el padre ya está en la nube.
 * - `esperar`: el padre existe localmente o está en la cola → no gastar
 *   reintentos y reintentar en la próxima pasada.
 * - `fallar`: no hay padre por ningún lado → error accionable.
 */
export function evaluarDependenciaHija(estado: {
  padreEnNube: boolean;
  padreLocal: boolean;
  padreEnCola: boolean;
}): DecisionDependencia {
  if (estado.padreEnNube) return "subir";
  if (estado.padreLocal || estado.padreEnCola) return "esperar";
  return "fallar";
}

/**
 * Estampa la pertenencia en una fila antes de guardarla.
 *
 * - `user_id`: siempre el del acceso (autoría de la escritura).
 * - `negocio_id`: el del acceso; si no hay, el del padre (`extra`), y si no,
 *   el que ya tuviera la fila.
 * - `creado_por` (solo clientes): el del acceso, salvo que la fila ya tenga
 *   autor. Así la dueña puede editar un cliente de la revendedora sin
 *   robarle la autoría (y sin que el cliente se le "escape" a la revendedora).
 *
 * El campo `creado_por` se detecta por la forma del registro: `clientes` es la
 * única tabla sincronizada con `telefono`.
 */
export function estamparTenencia<T extends object>(
  registro: T,
  acceso: Acceso,
  extra: { negocio_id?: string | null } = {},
): T & {
  negocio_id: string | null;
  user_id: string;
  creado_por?: string | null;
} {
  const campos = registro as FilaTenencia;
  const negocioId =
    acceso.negocioId ?? extra.negocio_id ?? campos.negocio_id ?? null;
  const esFilaCliente = "telefono" in (registro as Record<string, unknown>);

  const estampado: Record<string, unknown> = {
    ...registro,
    negocio_id: negocioId,
    user_id: acceso.userId,
  };

  if (esFilaCliente) {
    // No pisamos la autoría de una fila ajena ya existente.
    estampado.creado_por = campos.creado_por ?? acceso.userId;
  }

  return estampado as unknown as T & {
    negocio_id: string | null;
    user_id: string;
    creado_por?: string | null;
  };
}

/* -------------------------------------------------------------------------- */
/* Cola de sincronización: orden y tenencia de hijas (Fase 49)                */
/* -------------------------------------------------------------------------- */

/**
 * Tablas que pueden aparecer en la cola (mismo conjunto que `SyncTable`).
 *
 * Se declara acá (y no se importa de Dexie) para que este módulo siga siendo
 * puro y testeable con `node --test`.
 */
export type TablaColaSync =
  | "clientes"
  | "productos"
  | "ventas"
  | "venta_items"
  | "cuotas"
  | "pagos"
  | "cash_closures"
  | "gastos"
  | "usuarios";

/**
 * Nivel de dependencia para subir a Supabase.
 *
 * Los padres van antes que los hijos: si una cuota sube antes que su venta, el
 * trigger `mt_controlar_tenant` no encuentra la venta y lanza 23514 ("La fila
 * y su venta deben pertenecer al mismo negocio").
 */
const NIVEL_PUSH: Record<TablaColaSync, number> = {
  clientes: 0,
  productos: 0,
  gastos: 0,
  cash_closures: 0,
  usuarios: 0,
  ventas: 1,
  venta_items: 2,
  cuotas: 2,
  pagos: 3,
};

export function nivelDePush(tabla: string): number {
  return NIVEL_PUSH[tabla as TablaColaSync] ?? 0;
}

/** Filas que necesitan que su venta exista (y con el mismo negocio). */
const HIJAS_DE_VENTA: ReadonlySet<string> = new Set([
  "venta_items",
  "cuotas",
  "pagos",
]);

/** ¿La tabla cuelga de una venta? (`venta_items`, `cuotas`, `pagos`) */
export function esHijaDeVenta(tabla: string): boolean {
  return HIJAS_DE_VENTA.has(tabla);
}

/**
 * Negocio que debe llevar una fila hija: el de su venta.
 *
 * `null` = no hay padre (o no tiene negocio): el llamador decide qué hacer,
 * nunca se inventa uno.
 */
export function negocioDeLaHija(
  padre?: { negocio_id?: string | null } | null,
): string | null {
  const negocio = String(padre?.negocio_id ?? "").trim();
  return negocio || null;
}

/**
 * Ordena la cola para subir: padres antes que hijos y, dentro del mismo nivel,
 * el orden de encolado (`created_at`) y el id como desempate estable.
 *
 * No muta la lista original. Es la pieza que hace determinista el push: la
 * cola se lee de IndexedDB por clave primaria (UUID), así que sin esto el
 * orden era aleatorio.
 */
export function ordenarColaParaPush<
  T extends { table: string; created_at: string; id: string },
>(items: readonly T[]): T[] {
  return items
    .map((item, indice) => ({ item, indice, nivel: nivelDePush(item.table) }))
    .sort((a, b) => {
      if (a.nivel !== b.nivel) return a.nivel - b.nivel;
      const porFecha = String(a.item.created_at).localeCompare(
        String(b.item.created_at),
      );
      if (porFecha !== 0) return porFecha;
      const porId = String(a.item.id).localeCompare(String(b.item.id));
      if (porId !== 0) return porId;
      return a.indice - b.indice;
    })
    .map(({ item }) => item);
}
