"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isNavActive, NAV_ITEMS, PERFIL_ITEM } from "./nav-items";
import { useOverdueCount } from "./use-overdue-count";

export interface BottomNavProps {
  /** Si se pasa, pisa el conteo reactivo de cuotas vencidas. */
  overdueCount?: number;
}

/**
 * Barra inferior móvil con 6 destinos (incluye Mi perfil). El activo se marca
 * con barra de tinta y color de acento. Zona táctil de 56px + safe area.
 */
export function BottomNav({ overdueCount }: BottomNavProps) {
  const pathname = usePathname() ?? "/";
  const liveOverdue = useOverdueCount();
  const overdue = overdueCount ?? liveOverdue;
  const items = [...NAV_ITEMS, PERFIL_ITEM];

  return (
    <nav
      aria-label="Navegación principal"
      className="safe-pb fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface lg:hidden"
    >
      <div className="mx-auto grid w-full max-w-content grid-cols-6 px-1">
        {items.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;
          const showBadge = item.href === "/" && overdue > 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-0.5 pb-2 pt-2.5 text-[10px] font-medium tracking-[0.01em] transition-colors duration-[var(--dur)] ease-paper focus-ring",
                active ? "text-accent" : "text-ink-2 hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-0 h-[2px] w-8 rounded-full bg-accent transition-opacity duration-[var(--dur)] ease-paper",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <span className="relative flex flex-col items-center gap-0.5">
                <Icon
                  aria-hidden="true"
                  className="h-5 w-5"
                  strokeWidth={active ? 2.25 : 2}
                />
                {showBadge ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="tabular absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-xs bg-danger px-1 text-[10px] font-bold leading-none text-surface"
                    >
                      {overdue > 9 ? "9+" : overdue}
                    </span>
                    <span className="sr-only">
                      {overdue === 1
                        ? "1 cuota vencida"
                        : `${overdue} cuotas vencidas`}
                    </span>
                  </>
                ) : null}
              </span>
              <span className="truncate text-[10px] leading-tight">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
