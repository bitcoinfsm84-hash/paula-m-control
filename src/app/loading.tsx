import { MarcaApertura } from "@/components/layout/marca-apertura";

/**
 * Pantalla de carga global: logo del tema activo + nombre de la app.
 * El logo día/noche se resuelve por CSS con la clase `.dark` del `<html>`.
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Cargando"
      className="grid min-h-dvh place-items-center bg-paper"
    >
      <MarcaApertura />
    </div>
  );
}
