"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CreditCard } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { CampanaNotificaciones } from "@/components/notificaciones/campana";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { cn } from "@/lib/utils";
import { NegocioAvatar } from "./negocio-avatar";
import { BotonSincronizar } from "./boton-sincronizar";
import { ProfileButton } from "./profile-link";
import { RolBadge } from "./rol-badge";
import { SyncBadge } from "./sync-badge";

export interface AppHeaderProps {
  /** Sin título renderiza la cabecera de marca + estado de sync (móvil). */
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  backHref?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Cabecera compacta del shell en móvil: marca, estado de sincronización y tema.
 * También sirve como cabecera de página (título + volver + acción) cuando se
 * necesita una barra fija; para títulos editoriales usar `PageHeader`.
 */
export function AppHeader({
  title,
  subtitle,
  eyebrow,
  backHref,
  action,
  className,
}: AppHeaderProps) {
  const { negocio, rol } = useAcceso();
  const marca =
    negocio.nombre?.trim() ||
    (rol === "superadmin" ? "Panel de soporte" : "Paula M control");

  return (
    <header
      className={cn(
        "safe-pt relative z-50 sticky top-0 border-b border-line bg-paper",
        className,
      )}
    >
      <div className="mx-auto flex min-h-[52px] w-full max-w-content items-center gap-2 px-3 sm:px-4">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Volver"
            className="focus-ring -ml-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2 hover:text-ink"
          >
            <ArrowLeft aria-hidden="true" className="h-[18px] w-[18px]" />
          </Link>
        ) : null}

        {title ? (
          <div className="min-w-0 flex-1">
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <p className="truncate font-display text-[1.0625rem] font-semibold leading-tight text-ink">
              {title}
            </p>
            {subtitle ? (
              <p className="truncate text-sm text-ink-2">{subtitle}</p>
            ) : null}
          </div>
        ) : (
          <Link
            href="/"
            aria-label={`${marca}, ir al inicio`}
            className="focus-ring -ml-1 flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-md pr-1.5"
          >
            <NegocioAvatar size={24} />
            <span className="truncate font-display text-[1.0625rem] font-semibold tracking-tight text-ink">
              {marca}
            </span>
            <RolBadge />
          </Link>
        )}

        <div className="relative z-50 ml-auto flex shrink-0 items-center gap-2">
          {title ? null : <SyncBadge className="mr-1 hidden sm:inline-flex" />}
          {action}
          {title ? null : <BotonSincronizar />}
          {negocio && rol !== "superadmin" ? (
            <Link
              href="/suscripcion"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "gap-1.5 hidden sm:inline-flex",
              )}
            >
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              Mi suscripción
            </Link>
          ) : null}
          {title ? null : <BotonSincronizar />}
          <CampanaNotificaciones />
          <ProfileButton />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
