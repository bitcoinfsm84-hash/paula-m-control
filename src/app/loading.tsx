import { LogoGadu } from "@/components/layout/logo-gadu";

/**
 * Pantalla de carga global: sólo el logo del tema activo, sin textos.
 * El logo día/noche se resuelve por CSS con la clase `.dark` del `<html>`.
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Cargando"
      className="grid min-h-dvh place-items-center bg-paper"
    >
      <LogoGadu alt="" className="h-16 w-auto px-4 sm:h-20 animate-pulse-subtle" />
    </div>
  );
}
