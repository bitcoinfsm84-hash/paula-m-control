import { notFound } from "next/navigation";

/**
 * `/catalogo` sin slug no es un catálogo válido.
 *
 * En vez de dejar el 404 por defecto de Next, lo mandamos al mismo 404
 * elegante de la sección: la clienta que perdió el link no ve una pantalla
 * técnica ni un CTA al área privada.
 */
export default function CatalogoRaizPage() {
  notFound();
}
