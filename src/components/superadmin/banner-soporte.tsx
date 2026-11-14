"use client";

import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  leerSesionSoporte,
  salirDeSoporte,
  soporteVigente,
  type SesionSoporte,
} from "@/lib/impersonacionNube";

/**
 * Aviso de "modo soporte".
 *
 * Aparece cuando un superadmin impersonó una cuenta: recuerda quién está
 * mirando y ofrece volver a la sesión propia. Es visible en toda la app para
 * que nadie se olvide de salir.
 */
export function BannerSoporte() {
  const { toast } = useToast();
  const [sesion, setSesion] = useState<SesionSoporte | null>(null);
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    // Solo en el cliente: localStorage no existe en el servidor.
    setSesion(leerSesionSoporte());
  }, []);

  const salir = useCallback(async () => {
    setSaliendo(true);
    try {
      const { ok, error } = await salirDeSoporte();

      if (!ok) {
        toast({
          title: "No pudimos volver a tu cuenta",
          description: error ?? "Volvé a entrar con Google.",
          tone: "error",
        });
        return;
      }

      window.location.replace("/superadmin");
    } finally {
      setSaliendo(false);
    }
  }, [toast]);

  if (!sesion) return null;

  const vigente = soporteVigente(sesion);

  return (
    <div
      role="status"
      className={`mb-4 flex flex-col gap-2 rounded-md border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between ${
        vigente
          ? "border-amber/40 bg-amber-soft/60"
          : "border-danger/40 bg-danger-soft/50"
      }`}
    >
      <p className="flex items-center gap-2 text-sm text-ink">
        <LifeBuoy aria-hidden="true" className="h-4 w-4 shrink-0 text-amber" />
        <span>
          <strong className="font-semibold">Modo soporte</strong>
          {sesion.targetEmail ? ` · viendo como ${sesion.targetEmail}` : ""}
          {vigente ? "" : " · la ventana de 15 minutos venció"}
        </span>
      </p>

      <Button
        size="sm"
        variant="outline"
        onClick={() => void salir()}
        loading={saliendo}
        iconLeft={<LogOut className="h-4 w-4" />}
      >
        Salir del modo soporte
      </Button>
    </div>
  );
}
