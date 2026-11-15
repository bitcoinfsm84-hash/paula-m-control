import type { ReactNode } from "react";

import { normalizarTemaCatalogo } from "@/lib/temaCatalogo";

/**
 * Fuerza el tema del negocio en la página pública.
 *
 * No usa ThemeProvider ni localStorage: el dato viene de Supabase. El
 * `data-catalogo-tema` activa las variables de `globals.css` en `body:has(...)`
 * para que también se pinten el shell y el footer públicos.
 */
export function TemaCatalogo({
  tema,
  children,
}: {
  tema: string | null | undefined;
  children: ReactNode;
}) {
  const normalizado = normalizarTemaCatalogo(tema);

  return (
    <div
      data-catalogo-tema={normalizado}
      data-theme={normalizado}
      className="catalogo-tema min-h-[calc(100dvh-4rem)] bg-paper text-ink"
    >
      {children}
    </div>
  );
}
