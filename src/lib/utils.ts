import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Utilidad de clases de Tailwind (la usa toda la UI).
 *
 * Los formatos de dinero y fecha viven en `@/lib/format` por contrato: no
 * agregues acá `formatCurrency`/`formatDate` sueltos.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
