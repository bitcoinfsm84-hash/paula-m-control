"use client";

import { useEffect, useState } from "react";
import { Heart, Search, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  MAX_CATEGORIAS,
  MAX_TEXTO_INTERES,
  borrarIntereses,
  guardarIntereses,
  interesesVacios,
  interesesVaciosDe,
  leerIntereses,
  normalizarIntereses,
  type InteresesComprador as Intereses,
} from "./intereses";

/**
 * Formulario opcional de intereses del comprador (Fase 58 / P4).
 *
 * Sólo guarda categorías y un texto libre en `localStorage`: no se piden datos
 * personales ni se envía nada a la nube. Sirve para que la persona encuentre
 * rápido lo que le interesa y para ofrecerle "Ver todo el catálogo".
 */
export function InteresesComprador({
  categorias,
  onVerInteres,
  onVerTodo,
}: {
  /** Categorías disponibles en la vidriera. */
  categorias: string[];
  /** Aplica el filtro con las categorías elegidas. */
  onVerInteres: (categorias: string[]) => void;
  /** Quita el filtro y muestra todo el catálogo. */
  onVerTodo: () => void;
}) {
  const { toast } = useToast();
  const [intereses, setIntereses] = useState<Intereses>(interesesVacios());
  const [texto, setTexto] = useState("");
  const [elegidas, setElegidas] = useState<string[]>([]);

  useEffect(() => {
    const guardados = leerIntereses();
    setIntereses(guardados);
    setElegidas(guardados.categorias);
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
    const limpios = normalizarIntereses({ categorias: elegidas, texto });
    const siguiente = guardarIntereses(limpios);
    setIntereses(siguiente);
    setElegidas(siguiente.categorias);
    setTexto(siguiente.texto);
    toast({
      title: "Intereses guardados",
      description: "Quedan sólo en este dispositivo. No pedimos email ni teléfono.",
      tone: "success",
    });
  };

  const limpiar = () => {
    borrarIntereses();
    setIntereses(interesesVacios());
    setElegidas([]);
    setTexto("");
    onVerTodo();
  };

  const hayAlgo = elegidas.length > 0 || texto.trim().length > 0;

  return (
    <section
      aria-labelledby="intereses"
      className="mt-8 rounded-xl border border-line bg-surface px-4 py-5 sm:px-5"
    >
      <div className="flex items-start gap-2">
        <Heart aria-hidden="true" className="mt-0.5 h-4 w-4 text-accent" />
        <div className="min-w-0">
          <h2 id="intereses" className="font-display text-lg text-ink">
            ¿Qué estás buscando?
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Elegí categorías y contanos qué necesitás. Se guarda sólo en este
            dispositivo, sin datos personales.
          </p>
        </div>
      </div>

      {categorias.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Categorías de interés">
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
                    ? "focus-ring rounded-full border border-accent bg-accent px-3 py-1.5 text-sm font-semibold text-surface"
                    : tope
                      ? "cursor-not-allowed rounded-full border border-line bg-surface-2/60 px-3 py-1.5 text-sm font-medium text-ink-3"
                      : "focus-ring rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink-2 hover:border-line-strong"
                }
              >
                {categoria}
              </button>
            );
          })}
        </div>
      ) : null}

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

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={guardar}
          disabled={!hayAlgo}
        >
          Guardar intereses
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => onVerInteres(elegidas)}
          disabled={elegidas.length === 0}
          iconLeft={<Search aria-hidden="true" className="h-4 w-4" />}
        >
          Ver lo que me interesa
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onVerTodo}>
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
