import { initials } from "@/lib/format";

interface MonogramaProps {
  nombre: string;
  size?: number;
  className?: string;
}

/**
 * Iniciales del producto en un marco hairline — reemplaza a la foto: la app no
 * inventa imágenes, y un monograma se lee igual de rápido en una lista.
 */
export function Monograma({ nombre, size = 44, className = "" }: MonogramaProps) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-md border border-line bg-surface-2 font-display font-semibold leading-none text-ink-2 ${className}`}
    >
      {initials(nombre) || "?"}
    </span>
  );
}
