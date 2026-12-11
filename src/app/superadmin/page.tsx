import { redirect } from "next/navigation";

import { normalizarOrigenGadu } from "@/lib/turnosContexto";

/** La raíz del superadmin es el Command Center. */
export default async function SuperadminPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = (await searchParams) ?? {};
  const origen = normalizarOrigenGadu(consulta.origen);
  // No se pierde el contexto al redirigir a Overview: solo viaja el origen
  // validado, nunca datos de sesión ni parámetros libres.
  redirect(origen ? `/superadmin/overview?origen=${origen}` : "/superadmin/overview");
}
