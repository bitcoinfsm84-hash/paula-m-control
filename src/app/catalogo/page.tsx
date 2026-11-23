import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * `/catalogo` sin slug no es un catálogo válido.
 *
 * Se renderiza directamente en el servidor, sin `notFound()` y sin hooks de
 * cliente. Así un fallo de hidratación o un chunk viejo del boundary de 404 no
 * puede convertir esta ruta en "Application error".
 */
export default function CatalogoRaizPage() {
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

      <Link
        href="/inicio"
        className={cn(
          buttonVariants({ variant: "outline", size: "md" }),
          "mt-7 gap-2",
        )}
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
        Volver al inicio
      </Link>
    </div>
  );
}
