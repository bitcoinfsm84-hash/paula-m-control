"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, MessageCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  etiquetaRolInvitacion,
  linkWhatsAppInvitacion,
} from "@/lib/invitaciones";
import { copiarAlPortapapeles } from "./portapapeles";
import type { DatosInvitacionCreada } from "./invitacionesUi";

/**
 * Modal de "Invitación creada" (Fase 6).
 *
 * Se abre cuando el correo invitado todavía no tiene cuenta: la persona se une
 * entrando con Google desde el link. Desde acá se copia o se comparte por
 * WhatsApp. El link se muestra en texto para poder copiarlo a mano si el
 * portapapeles está bloqueado.
 */

export interface InvitacionCreadaSheetProps {
  invitacion: DatosInvitacionCreada | null;
  onClose: () => void;
}

export function InvitacionCreadaSheet({
  invitacion,
  onClose,
}: InvitacionCreadaSheetProps) {
  const { toast } = useToast();
  const [copiado, setCopiado] = useState(false);

  // Cada invitación nueva arranca sin el estado "Copiado".
  useEffect(() => {
    setCopiado(false);
  }, [invitacion?.link]);

  const copiar = async () => {
    if (!invitacion) return;

    const ok = await copiarAlPortapapeles(invitacion.link);
    if (!ok) {
      toast({
        title: "No pudimos copiar el link",
        description: "Seleccioná el texto del recuadro y copialo a mano.",
        tone: "error",
      });
      return;
    }

    setCopiado(true);
    toast({
      title: "Link copiado",
      description: "Ya podés pegarlo en WhatsApp.",
      tone: "success",
    });
    window.setTimeout(() => setCopiado(false), 2600);
  };

  const whatsapp = invitacion
    ? linkWhatsAppInvitacion(invitacion.nombreNegocio, invitacion.link)
    : null;

  return (
    <Sheet
      open={Boolean(invitacion)}
      onClose={onClose}
      size="sm"
      title="Invitación creada"
      description="Enviá este link a tu empleada (o revendedora) para que se una al equipo. Cuando entre con Google queda vinculada automáticamente."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="outline"
            onClick={() => void copiar()}
            iconLeft={
              copiado ? (
                <Check className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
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
              className={buttonVariants({ variant: "primary" })}
            >
              <MessageCircle
                className="h-4 w-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              Compartir por WhatsApp
            </a>
          ) : null}
        </>
      }
    >
      {invitacion ? (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-md border border-line bg-surface-2/50 p-3 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-3">
                Invitada
              </p>
              <p className="mt-0.5 break-all font-medium text-ink">
                {invitacion.email || "Sin correo"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-3">
                Rol
              </p>
              <div className="mt-1">
                <Badge tone="neutral">
                  {etiquetaRolInvitacion(invitacion.rol)}
                </Badge>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-ink-2">
              <Link2
                className="h-4 w-4 text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Link para unirse
            </p>
            <div className="rounded-md border border-line bg-surface px-3 py-2">
              <code className="block select-all break-all font-mono text-sm text-ink-2">
                {invitacion.link}
              </code>
            </div>
            <p className="text-xs text-ink-3">
              El link es personal: no lo reenvíes a otras personas.
            </p>
          </div>

          <p className="rounded-md border border-line bg-surface-2/50 px-3 py-2 text-sm text-ink-2">
            Cuando la persona inicie sesión con Google, la invitación se acepta
            sola y aparece en la lista de miembros.
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}
