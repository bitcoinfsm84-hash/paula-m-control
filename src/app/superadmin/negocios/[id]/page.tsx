import type { Metadata } from "next";

import { DetalleNegocio } from "./detalle-negocio";

export const metadata: Metadata = {
  title: "Negocio · Superadmin",
  robots: { index: false, follow: false },
};

/**
 * Detalle administrativo de un negocio puntual.
 *
 * El layout de `/superadmin` ya exige superadmin; esta página sólo recibe el
 * id y delega en el cliente para leer los dos RPC existentes.
 */
export default async function NegocioDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DetalleNegocio negocioId={id} />;
}
