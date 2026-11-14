import { redirect } from "next/navigation";

/**
 * El registro por teléfono quedó deshabilitado: todas las cuentas deben
 * autenticarse con Google. Conservamos la ruta para que los enlaces viejos
 * lleven a la pantalla de ingreso.
 */
export default function RegistroPage() {
  redirect("/login");
}
