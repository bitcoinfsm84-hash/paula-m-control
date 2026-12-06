import { MARCA } from "@/lib/marca";
import { cn } from "@/lib/utils";

export interface LogoGaduProps {
  /** Clases de tamaño (alto). El ancho se calcula por la proporción 2:1. */
  className?: string;
  /** Texto accesible. Vacío = decorativo. */
  alt?: string;
  /**
   * Variante del logo. `auto` (default) sigue el tema activo con `.dark`;
   * `dia` y `noche` la fuerzan para fondos propios (ej. sidebar oscuro).
   */
  variant?: "auto" | "dia" | "noche";
}

/**
 * Logo de GADU Control con variante automática día/noche.
 *
 * No usa estado ni JS: renderiza las dos imágenes y deja que la clase `.dark`
 * de `<html>` (la aplica el script anti-flash del tema) muestre la correcta.
 * Así no hay parpadeo ni desajuste de hidratación entre servidor y cliente.
 */
export function LogoGadu({
  className,
  alt = MARCA.nombre,
  variant = "auto",
}: LogoGaduProps) {
  const verDia = variant !== "noche";
  const verNoche = variant !== "dia";

  return (
    <span
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={cn("inline-flex items-center", className)}
    >
      {verDia ? (
        <img
          src={MARCA.logoDia}
          alt=""
          aria-hidden="true"
          decoding="async"
          className={cn(
            "h-full w-auto max-w-none object-contain",
            variant === "auto" && "dark:hidden",
          )}
        />
      ) : null}
      {verNoche ? (
        <img
          src={MARCA.logoNoche}
          alt=""
          aria-hidden="true"
          decoding="async"
          className={cn(
            "h-full w-auto max-w-none object-contain",
            variant === "auto" && "hidden dark:block",
          )}
        />
      ) : null}
    </span>
  );
}
