"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Heart, Search, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { borrarAprendizaje } from "@/lib/aprendizajeLocal";
import {
  INTENCIONES_RAPIDAS,
  MAX_CATEGORIAS,
  MAX_TEXTO_INTERES,
  PERFILES_RAPIDOS,
  borrarIntereses,
  guardarIntereses,
  interesesVacios,
  interesesVaciosDe,
  leerIntereses,
  normalizarIntereses,
  type InteresesComprador as Intereses,
} from "./intereses";
import {
  OCASIONES_RAPIDAS,
  combinarCategorias,
  expandirIntencion,
  type ProductoIntencion,
} from "@/lib/interesesCatalogo";

export interface SeleccionIntereses {
  categorias: string[];
  intenciones: string[];
  palabrasClave: string[];
  etiqueta: string | null;
}

/**
 * Formulario opcional de intereses del comprador (Fase 58 / P4).
 *
 * Sólo guarda categorías y un texto libre en `localStorage`: no se piden datos
 * personales ni se envía nada a la nube. Sirve para que la persona encuentre
 * rápido lo que le interesa y para ofrecerle "Ver todo el catálogo".
 */
export function InteresesComprador({
  categorias,
  productos = [],
  onVerInteres,
  onVerTodo,
  abiertoInicial = false,
  onCerrar,
}: {
  /** Categorías disponibles en la vidriera. */
  categorias: string[];
  /** Productos visibles, para el fallback de intención por nombre. */
  productos?: ProductoIntencion[];
  /** Aplica categorías + palabras clave inferidas. */
  onVerInteres: (seleccion: SeleccionIntereses) => void;
  /** Quita el filtro y muestra todo el catálogo. */
  onVerTodo: () => void;
  /** En una hoja/modal conviene arrancar con el formulario visible. */
  abiertoInicial?: boolean;
  /** Si se abre en una hoja, cerrarla después de guardar. */
  onCerrar?: () => void;
}) {
  const { toast } = useToast();
  const [intereses, setIntereses] = useState<Intereses>(interesesVacios());
  const [texto, setTexto] = useState("");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [intenciones, setIntenciones] = useState<string[]>([]);
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [excluidas, setExcluidas] = useState<string[]>([]);

  const expansion = useMemo(
    () => expandirIntencion(texto, categorias, productos),
    [texto, categorias, productos],
  );

  useEffect(() => {
    setExcluidas([]);
  }, [texto]);

  const inferidas = expansion.categorias.filter(
    (categoria) => !excluidas.includes(categoria),
  );
  const categoriasFinales = combinarCategorias(elegidas, inferidas);

  useEffect(() => {
    const guardados = leerIntereses();
    setIntereses(guardados);
    setElegidas(guardados.categorias);
    setIntenciones(guardados.intenciones);
    setTexto(guardados.texto);
  }, []);

  const alternarCategoria = (categoria: string) => {
    setElegidas((actual) => {
      if (actual.includes(categoria)) {
        return actual.filter((valor) => valor !== categoria);
      }
      if (actual.length >= MAX_CATEGORIAS) return actual;
      return [...actual, categoria];
    });
  };

  const guardar = () => {
    const limpios = normalizarIntereses({
      categorias: elegidas,
      intenciones,
      texto,
    });
    const siguiente = guardarIntereses(limpios);
    setIntereses(siguiente);
    setElegidas(siguiente.categorias);
    setIntenciones(siguiente.intenciones);
    setTexto(siguiente.texto);
    toast({
      title: "Intereses guardados",
      description: "Quedan sólo en este dispositivo. No pedimos email ni teléfono.",
      tone: "success",
    });
    if (onCerrar) onCerrar();
    else setAbierto(false);
  };

  const limpiar = () => {
    borrarIntereses();
    borrarAprendizaje();
    setIntereses(interesesVacios());
    setElegidas([]);
    setIntenciones([]);
    setTexto("");
    onVerTodo();
    setAbierto(false);
  };

  const hayAlgo =
    elegidas.length > 0 || intenciones.length > 0 || texto.trim().length > 0;

  if (!abierto) {
    return (
      <section
        aria-labelledby="intereses"
        className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-1.5"
      >
        <div className="min-w-0">
          <h2 id="intereses" className="truncate text-sm font-semibold text-ink">
            ¿Qué estás buscando?
          </h2>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => setAbierto(true)}
        >
          Elegir
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="intereses"
      className="mt-4 rounded-lg border border-line bg-surface px-3 py-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Heart aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div className="min-w-0">
            <h2 id="intereses" className="text-sm font-semibold text-ink">
              ¿Qué estás buscando?
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Se guarda sólo en este dispositivo.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cerrar intereses"
          onClick={() => setAbierto(false)}
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>

      {categorias.length > 0 ? (
        <details className="mt-3 rounded-lg border border-line bg-surface-2/30">
          <summary className="focus-ring flex min-h-[40px] cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">
            <span>Categorías</span>
            <span className="rounded-full bg-surface px-1.5 py-0.5 text-[10px] text-ink-3">
              {elegidas.length > 0
                ? `${elegidas.length} elegida${elegidas.length === 1 ? "" : "s"}`
                : "Elegir"}
            </span>
            <ChevronDown aria-hidden="true" className="ml-auto h-3.5 w-3.5" />
          </summary>
          <div
            className="flex flex-wrap gap-2 border-t border-line px-3 py-2"
            role="group"
            aria-label="Categorías de interés"
          >
            {categorias.map((categoria) => {
              const activa = elegidas.includes(categoria);
              const tope = !activa && elegidas.length >= MAX_CATEGORIAS;
              return (
                <button
                  key={categoria}
                  type="button"
                  aria-pressed={activa}
                  disabled={tope}
                  onClick={() => alternarCategoria(categoria)}
                  title={tope ? `Máximo ${MAX_CATEGORIAS} categorías` : undefined}
                  className={
                    activa
                      ? "focus-ring rounded-full border border-accent bg-accent px-2.5 py-1 text-xs font-semibold text-surface"
                      : tope
                        ? "cursor-not-allowed rounded-full border border-line bg-surface-2/60 px-2.5 py-1 text-xs font-medium text-ink-3"
                        : "focus-ring rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-line-strong"
                  }
                >
                  {categoria}
                </button>
              );
            })}
          </div>
        </details>
      ) : null}

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-2">Ocasiones rápidas</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {OCASIONES_RAPIDAS.map((ocasion) => (
            <button
              key={ocasion.etiqueta}
              type="button"
              onClick={() => setTexto(ocasion.texto)}
              className="focus-ring rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-line-strong hover:text-ink"
            >
              {ocasion.etiqueta}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-2">
          ¿Para quién es? <span className="font-normal text-ink-3">(opcional)</span>
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {[...INTENCIONES_RAPIDAS, ...PERFILES_RAPIDOS].map((intencion) => {
            const activa = intenciones.includes(intencion.id);
            return (
              <button
                key={intencion.id}
                type="button"
                aria-pressed={activa}
                onClick={() =>
                  setIntenciones((actual) =>
                    activa
                      ? actual.filter((valor) => valor !== intencion.id)
                      : [...actual, intencion.id],
                  )
                }
                className={
                  activa
                    ? "focus-ring rounded-full border border-accent bg-accent px-2.5 py-1 text-xs font-semibold text-surface"
                    : "focus-ring rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-line-strong"
                }
              >
                {intencion.etiqueta}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[11px] text-ink-3">
          Se guarda sólo en este dispositivo y sólo ajusta el orden de las ideas.
        </p>
      </div>

      <div className="mt-3">
        <label htmlFor="intereses-texto" className="sr-only">
          Contanos qué estás buscando
        </label>
        <Input
          id="intereses-texto"
          value={texto}
          onChange={(evento) => setTexto(evento.target.value.slice(0, MAX_TEXTO_INTERES))}
          maxLength={MAX_TEXTO_INTERES}
          placeholder="Ej. un regalo para cumpleaños, talle M, colores claros…"
        />
        <p className="mt-1 text-right text-xs text-ink-3 tabular">
          {texto.length}/{MAX_TEXTO_INTERES}
        </p>
      </div>

      {texto.trim() ? (
        <div className="mt-3 rounded-lg border border-accent/30 bg-accent-soft/35 px-3 py-2">
          <p className="text-xs font-semibold text-ink">
            {expansion.etiqueta
              ? `Detectamos: ${expansion.etiqueta}`
              : "Interpretamos tu búsqueda"}
          </p>
          {expansion.categorias.length > 0 ? (
            <>
              <p className="mt-0.5 text-[11px] text-ink-2">
                Ideas disponibles en este catálogo. Podés sumar o quitar:
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {expansion.categorias.map((categoria) => {
                  const excluida = excluidas.includes(categoria);
                  return (
                    <button
                      key={categoria}
                      type="button"
                      aria-pressed={!excluida}
                      onClick={() =>
                        setExcluidas((actual) =>
                          actual.includes(categoria)
                            ? actual.filter((valor) => valor !== categoria)
                            : [...actual, categoria],
                        )
                      }
                      className={
                        excluida
                          ? "focus-ring rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-3 line-through"
                          : "focus-ring rounded-full border border-accent bg-accent px-2.5 py-1 text-xs font-semibold text-surface"
                      }
                    >
                      {categoria}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-0.5 text-[11px] text-ink-2">
              No encontramos una categoría exacta. Probá con una frase más
              simple o elegí una categoría de la lista.
            </p>
          )}
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full px-2 text-[13px]"
          onClick={guardar}
          disabled={!hayAlgo}
        >
          Guardar intereses
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          className="w-full px-2 text-[13px]"
          onClick={() => {
            setAbierto(false);
            onVerInteres({
              categorias: categoriasFinales,
              intenciones,
              palabrasClave: expansion.palabrasClave,
              etiqueta: expansion.etiqueta,
            });
          }}
          disabled={!hayAlgo}
          iconLeft={<Search aria-hidden="true" className="h-4 w-4" />}
        >
          Ver lo que me interesa
        </Button>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setAbierto(false);
            onVerTodo();
          }}
        >
          Ver todo el catálogo
        </Button>
        {!interesesVaciosDe(intereses) || hayAlgo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={limpiar}
            className="gap-1.5 text-danger"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Borrar
          </Button>
        ) : null}
      </div>
    </section>
  );
}
