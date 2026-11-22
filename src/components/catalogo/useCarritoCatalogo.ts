"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ProductoCatalogo } from "@/lib/catalogo";
import {
  agregarAlCarrito,
  ajustarCantidad,
  hayPlanEnCarrito,
  quitarDelCarrito,
  restarUnaUnidad,
  resumenCarrito,
  type ItemCarrito,
  type ModalidadCarrito,
} from "./carrito";
import {
  guardarRefsCarrito,
  hidratarCarrito,
  leerRefsCarrito,
  limpiarRefsCarrito,
  refsDeCarrito,
} from "./carritoStorage";

/**
 * Carrito del catálogo compartido entre la vidriera y la ficha (Fase 57 / P2).
 *
 * - En memoria para la sesión; `sessionStorage` guarda sólo `{id, cantidad}`.
 * - Se rehidrata contra el catálogo fresco (`productos`) para no mostrar precios
 *   viejos y recortar cantidades al stock real.
 * - La modalidad (contado / cuotas) es por carrito.
 */
export function useCarritoCatalogo(
  negocioId: string | null | undefined,
  productos: readonly ProductoCatalogo[],
) {
  const [items, setItems] = useState<ItemCarrito[]>([]);
  const [modalidad, setModalidad] = useState<ModalidadCarrito>("contado");
  const [abierto, setAbierto] = useState(false);
  const hidratado = useRef(false);
  const sinProductos = productos.length === 0;

  // Hidratación inicial (sólo en el cliente, después del montaje).
  // Si el catálogo todavía no llegó, esperamos: hidratar contra [] borraría
  // el carrito guardado y la consulta se perdería al recargar.
  useEffect(() => {
    if (sinProductos) {
      hidratado.current = false;
      return;
    }
    hidratado.current = false;
    const refs = leerRefsCarrito(negocioId);
    setItems(hidratarCarrito(refs, productos));
    hidratado.current = true;
    // `productos` cambia de identidad al navegar; sólo hidratamos al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocioId, sinProductos]);

  // Cuando llega/actualiza el catálogo, rehidratamos cantidades y precios.
  useEffect(() => {
    if (!hidratado.current || sinProductos) return;
    setItems((actual) => {
      const refs =
        actual.length > 0 ? refsDeCarrito(actual) : leerRefsCarrito(negocioId);
      if (refs.length === 0) return actual;
      return hidratarCarrito(refs, productos);
    });
  }, [productos, negocioId, sinProductos]);

  // Persistimos sólo ids y cantidades.
  useEffect(() => {
    if (!hidratado.current || sinProductos) return;
    guardarRefsCarrito(negocioId, items);
  }, [items, negocioId, sinProductos]);

  const conPlan = useMemo(() => hayPlanEnCarrito(items), [items]);

  // Sin plan en el carrito, "En cuotas" no tiene sentido.
  useEffect(() => {
    if (!conPlan) setModalidad("contado");
  }, [conPlan]);

  const agregar = useCallback((producto: ProductoCatalogo) => {
    setItems((actual) => agregarAlCarrito(actual, producto));
  }, []);

  const cambiarCantidad = useCallback((productoId: string, cantidad: number) => {
    setItems((actual) => ajustarCantidad(actual, productoId, cantidad));
  }, []);

  const quitar = useCallback((productoId: string) => {
    setItems((actual) => quitarDelCarrito(actual, productoId));
  }, []);

  const restar = useCallback((productoId: string) => {
    setItems((actual) => restarUnaUnidad(actual, productoId));
  }, []);

  const vaciar = useCallback(() => {
    setItems([]);
    limpiarRefsCarrito(negocioId);
  }, [negocioId]);

  const resumen = useMemo(
    () => resumenCarrito(items, modalidad),
    [items, modalidad],
  );

  return {
    items,
    resumen,
    modalidad,
    setModalidad,
    conPlan,
    abierto,
    abrir: () => setAbierto(true),
    cerrar: () => setAbierto(false),
    agregar,
    restar,
    cambiarCantidad,
    quitar,
    vaciar,
  };
}
