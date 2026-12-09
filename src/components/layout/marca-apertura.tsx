import { MARCA } from "@/lib/marca";
import { cn } from "@/lib/utils";
import { LogoGadu } from "./logo-gadu";

export interface MarcaAperturaProps {
  className?: string;
}

/**
 * Bloque de apertura: logo del tema activo + nombre de la marca.
 *
 * Lo comparten las tres pantallas que ve la persona al abrir la app —
 * verificación de sesión (`AuthGate`), intro de marca (`IntroSplash`) y carga
 * de rutas (`app/loading.tsx`)— para que pasar de una a otra no cambie la
 * composición ni provoque un salto visible.
 *
 * Día/Noche lo resuelve `LogoGadu` por CSS con la clase `.dark` de `<html>`
 * (la aplica el script anti-flash): sin estado, sin parpadeo y sin desajuste
 * de hidratación. El texto usa `--ink`, así que también sigue la paleta activa.
 */
export function MarcaApertura({ className }: MarcaAperturaProps) {
  return (
    <div
      className={cn(
        "flex w-full max-w-[min(22rem,88vw)] flex-col items-center justify-center gap-3 px-4 text-center",
        className,
      )}
    >
      <LogoGadu alt="" className="h-16 w-auto sm:h-20" />
      <p className="font-display text-lg font-semibold leading-tight tracking-tight text-ink text-balance sm:text-xl">
        {MARCA.nombre}
      </p>
    </div>
  );
}
