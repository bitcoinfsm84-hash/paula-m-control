"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDateShort } from "@/lib/format";
import {
  etiquetaRolInvitacion,
  linkWhatsAppInvitacion,
} from "@/lib/invitaciones";
import type { InvitacionPendiente } from "@/lib/negocioNube";
import { copiarAlPortapapeles } from "./portapapeles";
import { resolverLinkPendiente } from "./invitacionesUi";

/**
 * Lista de invitaciones por link que todavía no se usaron.
 *
 * Solo se muestra si el RPC de la Fase 6 respondió y hay pendientes: si el SQL
 * no está aplicado (o falla), el panel no muestra la sección y sigue funcionando
 * como antes. La lista no expone nada más que email, rol, fecha y link.
 */

export interface InvitacionesPendientesCardProps {
  invitaciones: InvitacionPendiente[];
  nombreNegocio: string | null;
  cargando?: boolean;
}

export function InvitacionesPendientesCard({
  invitaciones,
  nombreNegocio,
  cargando = false,
}: InvitacionesPendientesCardProps) {
  const { toast } = useToast();
  const [origen, setOrigen] = useState("");
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  // `window` no existe en el render del servidor: el origen se resuelve después.
  useEffect(() => {
    setOrigen(window.location.origin);
  }, []);

  const copiar = async (invitacion: InvitacionPendiente) => {
    const link = resolverLinkPendiente(invitacion, origen);
    if (!link) {
      toast({
        title: "No pudimos armar el link",
        description: "Recargá la página y probá de nuevo.",
        tone: "error",
      });
      return;
    }

    const ok = await copiarAlPortapapeles(link);
    if (!ok) {
      toast({
        title: "No pudimos copiar el link",
        description: "Probá de nuevo o compartilo por WhatsApp.",
        tone: "error",
      });
      return;
    }

    setCopiadoId(invitacion.id);
    toast({
      title: "Link copiado",
      description: `Invitación de ${invitacion.email || "tu equipo"}.`,
      tone: "success",
    });
    window.setTimeout(() => setCopiadoId(null), 2600);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-line p-4 md:p-5">
        <div className="min-w-0">
          <h2 className="text-h2 text-ink">Invitaciones por link sin usar</h2>
          <p className="mt-0.5 text-sm text-ink-3">
            Se vinculan solas cuando la persona entra con Google.
          </p>
        </div>
        {cargando ? (
          <p role="status" className="text-xs text-ink-3">
            Actualizando…
          </p>
        ) : null}
      </div>

      <ul className="divide-y divide-line">
        {invitaciones.map((invitacion) => {
          const link = resolverLinkPendiente(invitacion, origen);
          const whatsapp = link
            ? linkWhatsAppInvitacion(nombreNegocio, link)
            : null;
          const copiado = copiadoId === invitacion.id;

          return (
            <li
              key={invitacion.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">
                  {invitacion.email || "Sin correo"}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
                  <Badge
                    tone={invitacion.rol === "revendedor" ? "outline" : "neutral"}
                  >
                    {etiquetaRolInvitacion(invitacion.rol)}
                  </Badge>
                  {invitacion.creadoEn ? (
                    <span>
                      Creada el {formatDateShort(invitacion.creadoEn)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void copiar(invitacion)}
                  disabled={!link}
                  aria-label={`Copiar el link de la invitación de ${invitacion.email || "tu equipo"}`}
                  iconLeft={
                    copiado ? (
                      <Check
                        className="h-4 w-4"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy
                        className="h-4 w-4"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )
                  }
                >
                  {copiado ? "¡Copiado!" : "Copiar link"}
                </Button>
                {whatsapp ? (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                    aria-label={`Compartir por WhatsApp la invitación de ${invitacion.email || "tu equipo"}`}
                  >
                    <MessageCircle
                      className="h-4 w-4"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    WhatsApp
                  </a>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled
                    title="No pudimos armar el link de esta invitación"
                  >
                    <MessageCircle
                      className="h-4 w-4"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    WhatsApp
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
