"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  LayoutDashboard,
  LoaderCircle,
  ScrollText,
  Settings,
  ShieldAlert,
  Store,
  Wallet,
} from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/superadmin/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/superadmin/negocios", label: "Negocios", icon: Store },
  { href: "/superadmin/ingresos", label: "Ingresos", icon: Wallet },
  { href: "/superadmin/auditoria", label: "Auditoría", icon: ScrollText },
  { href: "/superadmin/configuracion", label: "Configuración", icon: Settings },
] as const;

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/superadmin/overview";
  const { acceso } = useAcceso();
  const panelOscuro =
    pathname.startsWith("/superadmin/configuracion") ||
    pathname.startsWith("/superadmin/negocios") ||
    pathname.startsWith("/superadmin/ingresos") ||
    pathname.startsWith("/superadmin/auditoria");

  return (
    <div className="min-h-dvh bg-paper text-ink">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-ink text-paper lg:flex">
        <div className="flex items-center gap-3 px-5 pb-8 pt-6">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-paper/10 text-paper">
            <BrandMark className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-lg leading-tight">Paula M Control</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-paper/45">
              Command Center
            </p>
          </div>
        </div>

        <nav aria-label="Panel de superadmin" className="flex-1 space-y-1 px-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const activo = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm transition",
                  activo
                    ? "bg-paper/[0.12] font-semibold text-paper"
                    : "text-paper/55 hover:bg-paper/[0.06] hover:text-paper/90",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-paper/10 p-4">
          <div className="rounded-md bg-paper/[0.06] px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-[0.14em] text-paper/40">Sesión</p>
            <p className="mt-1 truncate text-sm text-paper/80">
              {acceso?.email ?? "Superadmin"}
            </p>
          </div>
          <Link
            href="/"
            className="flex min-h-[40px] items-center gap-2 rounded-md px-2 text-xs text-paper/45 transition hover:bg-paper/[0.06] hover:text-paper/80"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Volver a la app
          </Link>
        </div>
      </aside>

      {/* Header móvil */}
      <header
        className={cn(
          "sticky top-0 z-30 border-b backdrop-blur-md lg:hidden",
          panelOscuro
            ? "border-paper/10 bg-ink/95 text-paper"
            : "border-line bg-paper/95",
        )}
      >
        <div className="flex items-center gap-2 px-4 py-3">
          <span
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-md",
              panelOscuro ? "bg-paper/10 text-paper" : "bg-ink text-paper",
            )}
          >
            <BrandMark className="h-4 w-4" />
          </span>
          <p className="min-w-0 flex-1 truncate font-display text-base">
            {panelOscuro ? "Configuración" : "Command Center"}
          </p>
          <Badge tone="neutral">Superadmin</Badge>
        </div>
        <nav
          aria-label="Panel de superadmin"
          className="-mx-1 flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {NAV.map(({ href, label, icon: Icon }) => {
            const activo = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs transition",
                  activo
                    ? "bg-paper text-ink"
                    : panelOscuro
                      ? "text-paper/55 hover:bg-paper/10 hover:text-paper"
                      : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>
      </header>

      <div className={cn("lg:pl-64", panelOscuro && "min-h-dvh bg-ink")}>
        <main className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-10 lg:pt-8">
          {panelOscuro && pathname.startsWith("/superadmin/configuracion") ? (
            <div className="rounded-2xl bg-paper px-4 py-5 text-ink shadow-sheet sm:px-6">
              {children}
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

export default function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const { cargando, esSuperadmin } = useAcceso();

  if (cargando) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper">
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin text-accent" />
          Verificando acceso de superadmin…
        </p>
      </div>
    );
  }

  if (!esSuperadmin) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper px-4">
        <div className="max-w-sm text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-soft text-amber">
            <ShieldAlert aria-hidden="true" className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-display text-2xl">Acceso restringido</h1>
          <p className="mt-2 text-sm text-ink-2">
            Esta sección es sólo para la cuenta superadmin de la plataforma.
          </p>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "primary", size: "md" }), "mt-5")}
          >
            Volver a mi cuenta
          </Link>
        </div>
      </div>
    );
  }

  return <Shell>{children}</Shell>;
}
