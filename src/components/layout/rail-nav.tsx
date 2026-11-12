"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { isNavActive, NAV_ITEMS } from "./nav-items";
import { SyncBadge } from "./sync-badge";
import { useOverdueCount } from "./use-overdue-count";

export interface RailNavProps {
  /** Si se pasa, pisa el conteo reactivo de cuotas vencidas. */
  overdueCount?: number;
}

/**
 * Riel de escritorio (≥1024px): marca, acción primaria, navegación y cuenta.
 * Fijo a la izquierda, 248px, con barra de tinta en el destino activo.
 */
export function RailNav({ overdueCount }: RailNavProps) {
  const pathname = usePathname() ?? "/";
  const liveOverdue = useOverdueCount();
  const overdue = overdueCount ?? liveOverdue;

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col overflow-y-auto border-r border-line bg-paper px-4 py-6 lg:flex">
      <Link
        href="/"
        aria-label="Paula M control, ir al inicio"
        className="focus-ring flex items-center gap-2.5 rounded-md px-2"
      >
        <BrandMark className="h-7 w-7 shrink-0 text-ink" />
        <span className="min-w-0">
          <span className="block truncate font-display text-[1.0625rem] font-semibold leading-none tracking-tight text-ink">
            Paula M control
          </span>
          <span className="eyebrow mt-1.5 block text-ink-2">Libreta de cobros</span>
        </span>
      </Link>

      <Link
        href="/ventas/nueva"
        className={cn(
          buttonVariants({ variant: "primary", size: "md" }),
          "mt-6 w-full",
        )}
      >
        <Plus aria-hidden="true" className="h-4 w-4" />
        Nueva venta
      </Link>

      <nav
        aria-label="Navegación principal"
        className="mt-6 flex flex-col gap-0.5"
      >
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;
          const showBadge = item.href === "/" && overdue > 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "focus-ring relative flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-[var(--dur)] ease-paper",
                active
                  ? "bg-accent-soft/60 text-accent"
                  : "text-ink-2 hover:bg-surface-2/70 hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-accent transition-opacity duration-[var(--dur)] ease-paper",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <Icon
                aria-hidden="true"
                className="h-[18px] w-[18px] shrink-0"
                strokeWidth={active ? 2 : 1.75}
              />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {showBadge ? (
                <>
                  <span
                    aria-hidden="true"
                    className="tabular rounded-xs bg-danger px-1.5 py-0.5 text-[10px] font-bold leading-none text-surface"
                  >
                    {overdue > 99 ? "99+" : overdue}
                  </span>
                  <span className="sr-only">
                    {overdue === 1
                      ? "1 cuota vencida"
                      : `${overdue} cuotas vencidas`}
                  </span>
                </>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 border-t border-line pt-4">
        <Link
          href="/admin"
          className="focus-ring flex items-center gap-2.5 rounded-md px-1.5 py-1.5 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2/70"
        >
          <Avatar name="Tu cuenta" size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">
              Tu cuenta
            </span>
            <span className="block truncate text-sm text-ink-2">
              Negocio y respaldo
            </span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-ink-3"
          />
        </Link>

        <div className="flex items-center justify-between gap-2 px-1">
          <SyncBadge />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
