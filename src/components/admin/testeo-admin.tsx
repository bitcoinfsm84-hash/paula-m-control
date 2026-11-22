"use client";

import { useEffect, useState } from "react";
import { Flame, Heart, MessageCircle, Share2 } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useProductos } from "@/hooks/useData";
import { formatDateShort, formatMoney } from "@/lib/format";
import {
  cerrarTesteo,
  consultarTesteoAdmin,
  guardarTesteo,
  type TesteoAdmin,
} from "@/lib/testeosNube";

/**
 * Configuración y métricas del testeo orgánico (Fase 69).
 *
 * Sólo la dueña. Los mensajes son privados; no se muestran en el catálogo.
 */
export function TesteoAdminCard() {
  const { negocio } = useAcceso();
  const { productos } = useProductos();
  const { toast } = useToast();
  const [testeos, setTesteos] = useState<TesteoAdmin[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const activo = testeos.find((testeo) => testeo.activo) ?? null;

  const cargar = async () => {
    const resultado = await consultarTesteoAdmin();
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos cargar el testeo.");
      setTesteos([]);
    } else {
      setTesteos(resultado.testeos);
      const actual = resultado.testeos.find((testeo) => testeo.activo);
      if (actual) {
        setPregunta(actual.pregunta);
        setSeleccion(actual.items.map((item) => item.productoId));
      }
    }
    setCargando(false);
  };

  useEffect(() => {
    void cargar();
  }, []);

  const alternarProducto = (id: string) => {
    setSeleccion((actual) => {
      if (actual.includes(id)) return actual.filter((valor) => valor !== id);
      if (actual.length >= 5) return actual;
      return [...actual, id];
    });
  };

  const publicar = async () => {
    if (!negocio?.id) return;
    if (pregunta.trim().length < 5) {
      setError("Escribí una consigna de al menos 5 caracteres.");
      return;
    }
    if (seleccion.length < 1 || seleccion.length > 5) {
      setError("Elegí entre 1 y 5 productos.");
      return;
    }
    setGuardando(true);
    setError("");
    const resultado = await guardarTesteo({
      id: activo?.id ?? null,
      negocioId: negocio.id,
      pregunta: pregunta.trim(),
      productos: seleccion,
      activo: true,
    });
    setGuardando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos publicar el testeo.");
      return;
    }
    toast({
      title: "Testeo publicado",
      description: "Ya se ve en el catálogo público y suma métricas privadas.",
      tone: "success",
    });
    await cargar();
  };

  const cerrar = async () => {
    if (!negocio?.id || !activo) return;
    setGuardando(true);
    setError("");
    const resultado = await cerrarTesteo(activo.id, negocio.id);
    setGuardando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos cerrar el testeo.");
      return;
    }
    toast({ title: "Testeo cerrado", tone: "success" });
    setPregunta("");
    setSeleccion([]);
    await cargar();
  };

  return (
    <Card>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-h3 text-ink">Testeo de productos</h3>
            <p className="mt-1 text-sm text-ink-2">
              Activá hasta 5 productos con una consigna. El público reacciona
              con corazón, fueguito o compartir y puede dejar un mensaje privado
              de hasta 140 caracteres.
            </p>
          </div>
          <Badge tone={activo ? "accent" : "neutral"}>{activo ? "Activo" : "Sin testeo"}</Badge>
        </div>

        <Field label="Consigna para el público" htmlFor="testeo-pregunta">
          <Input
            id="testeo-pregunta"
            value={pregunta}
            onChange={(evento) => setPregunta(evento.target.value)}
            placeholder="Ej. ¿Cuál te gustaría ver en el próximo ingreso?"
            maxLength={140}
          />
        </Field>

        <div>
          <p className="text-sm font-medium text-ink">
            Productos ({seleccion.length}/5)
          </p>
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-line">
            {productos.length === 0 ? (
              <p className="px-3 py-4 text-sm text-ink-3">
                Todavía no hay productos cargados.
              </p>
            ) : (
              <ul className="divide-y divide-line/60">
                {productos.map((producto) => {
                  const marcado = seleccion.includes(producto.id);
                  return (
                    <li key={producto.id}>
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-surface-2">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => alternarProducto(producto.id)}
                          className="h-4 w-4 accent-accent"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {producto.nombre}
                        </span>
                        <span className="text-xs text-ink-3 tabular">
                          {formatMoney(producto.precio_venta)}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void publicar()} loading={guardando}>
            {activo ? "Reemplazar testeo" : "Publicar testeo"}
          </Button>
          {activo ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void cerrar()}
              disabled={guardando}
            >
              Cerrar testeo
            </Button>
          ) : null}
        </div>

        {cargando ? (
          <p className="text-sm text-ink-3">Cargando métricas…</p>
        ) : activo ? (
          <div className="space-y-3 border-t border-line pt-3">
            <p className="text-sm font-semibold text-ink">Métricas del testeo</p>
            <ul className="space-y-2">
              {activo.items.map((item) => (
                <li
                  key={item.productoId}
                  className="rounded-md border border-line px-3 py-2"
                >
                  <p className="truncate text-sm font-medium text-ink">
                    {item.nombre}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-ink-2">
                    <span className="inline-flex items-center gap-1">
                      <Heart className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                      {item.corazones}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
                      {item.fuegos}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.compartidos}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.mensajes}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            {activo.mensajes.length > 0 ? (
              <div>
                <p className="text-sm font-semibold text-ink">
                  Mensajes privados
                </p>
                <ul className="mt-1 space-y-1">
                  {activo.mensajes.map((mensaje, indice) => (
                    <li
                      key={`${mensaje.creadoEn}-${indice}`}
                      className="rounded-md bg-surface-2 px-2.5 py-2 text-xs text-ink-2"
                    >
                      <span className="line-clamp-2">{mensaje.mensaje}</span>
                      {mensaje.creadoEn ? (
                        <span className="mt-0.5 block text-[10px] text-ink-3">
                          {formatDateShort(mensaje.creadoEn)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
