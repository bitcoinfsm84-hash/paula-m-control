import { BrandMark } from "@/components/layout/brand-mark";
import { BotonVolver } from "@/components/catalogo/boton-volver";

/**
 * 404 del catálogo público.
 *
 * La clienta llega acá desde un link de WhatsApp que ya no existe. El tono es
 * sobrio y humano; no hay stack traces, ni botón a la libreta privada, ni
 * formularios. La marca de la app queda discreta y el único camino es volver.
 */
export default function CatalogoNoEncontrado() {
  return (
    <div className="flex min-h-[62vh] flex-col items-center justify-center py-10 text-center sm:py-14">
      <div className="flex items-center gap-2 text-ink-3">
        <BrandMark className="h-5 w-5 text-ink-3" />
        <span className="font-display text-sm font-semibold tracking-tight text-ink-2">
          Paula M control
        </span>
      </div>

      <p className="eyebrow mt-8">Catálogo</p>
      <h1 className="mt-3 max-w-xl font-display text-display-sm text-ink">
        Este catálogo no existe o ya no está disponible
      </h1>
      <p className="mt-3 max-w-md text-sm text-ink-2">
        Puede que el link esté incompleto o que la vidriera haya cambiado de
        dirección. Pedile a quien te lo compartió que te lo mande de nuevo.
      </p>

      <div className="mt-7">
        <BotonVolver />
      </div>
    </div>
  );
}
