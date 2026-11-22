import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  Check,
  MessageCircle,
  Sparkles,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Paula M control — El sistema operativo de las boutiques",
  description:
    "Catálogo público, cuotas, clientes, equipo y cierre de caja en una sola libreta. Vendé a crédito con orden y probá 45 días gratis.",
  alternates: { canonical: "/inicio" },
  openGraph: {
    title: "Paula M control — El sistema operativo de las boutiques",
    description:
      "Catálogo público, cuotas, clientes, equipo y cierre de caja en una sola libreta. Probá 45 días gratis.",
    type: "website",
    siteName: "Paula M control",
    locale: "es_AR",
  },
  twitter: {
    card: "summary",
    title: "Paula M control — El sistema operativo de las boutiques",
    description:
      "Catálogo público, cuotas, clientes, equipo y cierre de caja en una sola libreta. Probá 45 días gratis.",
  },
};

interface Feature {
  icon: LucideIcon;
  titulo: string;
  texto: string;
}

const FEATURES: readonly Feature[] = [
  {
    icon: Store,
    titulo: "Catálogo público",
    texto:
      "Tu vidriera en un link. Fotos, precios, SKU y consulta directo por WhatsApp, sin que la clienta cree una cuenta.",
  },
  {
    icon: CalendarClock,
    titulo: "Gestión de cuotas",
    texto:
      "Cobros del día, vencidas y próximas en una sola pantalla. Registrás el pago y el recibo queda listo.",
  },
  {
    icon: Users,
    titulo: "Roles de empleados",
    texto:
      "Dueña, empleada y revendedora con permisos claros. Cada una ve lo que necesita para trabajar.",
  },
  {
    icon: Banknote,
    titulo: "Cierre de caja",
    texto:
      "Arqueo diario, historial y balance. Sabés cuánto entró, cuánto falta cobrar y cómo viene el mes.",
  },
];

interface Plan {
  nombre: string;
  para: string;
  precio: string;
  bullets: readonly string[];
  destacado?: boolean;
}

const PLANES: readonly Plan[] = [
  {
    nombre: "Emprendedor",
    para: "Para arrancar sola",
    precio: "$ 7.000",
    bullets: [
      "1 local con tu catálogo público",
      "Hasta 1 empleada",
      "Cuotas, cobros y cierre de caja",
      "Recordatorios por WhatsApp",
    ],
  },
  {
    nombre: "Equipo",
    para: "Para el local con equipo",
    precio: "$ 15.000",
    bullets: [
      "Hasta 3 empleadas",
      "Hasta 2 revendedoras",
      "Roles y permisos por persona",
      "Todo lo del plan Emprendedor",
    ],
    destacado: true,
  },
  {
    nombre: "Mayorista",
    para: "Para vender al por mayor",
    precio: "$ 30.000",
    bullets: [
      "Hasta 8 empleadas",
      "Hasta 5 revendedoras",
      "Todo lo del plan Equipo",
      "Acompañamiento prioritario",
    ],
  },
];

function BotonPrincipal({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        buttonVariants({ variant: "primary", size: "lg" }),
        "w-full gap-2 sm:w-auto",
      )}
    >
      {children}
      <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.9} />
    </Link>
  );
}

export default function InicioPage() {
  return (
    <div className="relative pb-2">
      {/* Textura de libreta muy sutil, solo decorativa. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[620px] paper-lines opacity-40"
      />

      <div className="relative">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <Link
            href="/"
            className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-md px-1"
          >
            <BrandMark className="h-6 w-6 shrink-0 text-ink" />
            <span className="font-display text-[1.0625rem] font-semibold tracking-tight text-ink">
              Paula M control
            </span>
          </Link>

          <nav aria-label="Acceso" className="flex items-center gap-1.5">
            <Link
              href="/login"
              className="focus-ring inline-flex min-h-[44px] items-center rounded-md px-3 text-sm font-semibold text-ink-2 hover:text-ink"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/registro"
              className="focus-ring hidden min-h-[44px] items-center rounded-md bg-accent px-3 text-sm font-semibold text-surface hover:bg-accent-ink sm:inline-flex"
            >
              Crear cuenta
            </Link>
          </nav>
        </header>

        <section
          aria-labelledby="hero-titulo"
          className="grid gap-10 pt-10 sm:pt-14 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center lg:gap-14 lg:pt-20"
        >
          <div className="motion-safe:animate-rise">
            <p className="eyebrow flex items-center gap-2">
              <Sparkles
                aria-hidden="true"
                className="h-3.5 w-3.5 text-accent"
                strokeWidth={1.75}
              />
              Software para boutiques
            </p>
            <h1
              id="hero-titulo"
              className="mt-4 max-w-3xl font-display text-display-sm text-ink text-balance sm:text-display"
            >
              El sistema operativo de las boutiques
            </h1>
            <p className="mt-5 max-w-prose text-body text-ink-2">
              Catálogo, cuotas, clientes, equipo y caja en una sola libreta.
              Vendé a crédito con orden, compartí tu vidriera por WhatsApp y
              cerrá el día sin planillas.
            </p>
            <div className="mt-7 flex flex-col gap-2 sm:flex-row">
              <BotonPrincipal href="/registro">
                Crear mi cuenta gratis
              </BotonPrincipal>
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full gap-2 sm:w-auto",
                )}
              >
                Ver demo interactiva
              </Link>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <Check
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-accent"
                  strokeWidth={2}
                />
                45 días gratis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-accent"
                  strokeWidth={2}
                />
                Sin tarjeta
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-accent"
                  strokeWidth={2}
                />
                Tus datos, tuyos
              </span>
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-sm motion-safe:animate-rise motion-safe:[animation-delay:120ms]">
            <div
              aria-hidden="true"
              className="absolute inset-0 translate-x-3 translate-y-3 rounded-lg border border-line bg-accent-soft/50"
            />
            <div className="relative rounded-lg border border-line bg-surface p-5 shadow-paper sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Hoy</p>
                  <p className="mt-1 text-xs text-ink-3">Vista de ejemplo</p>
                </div>
                <Badge stamp tone="accent">
                  Al día
                </Badge>
              </div>

              <p className="amount mt-5 text-[2.4rem] text-ink">
                $ 42.500
              </p>
              <p className="text-sm text-ink-3">a cobrar en 6 cuotas</p>

              <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
                {[
                  ["Marta G.", "$ 9.800"],
                  ["Lucía P.", "$ 12.300"],
                  ["Sofía R.", "$ 20.400"],
                ].map(([nombre, monto]) => (
                  <li
                    key={nombre}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="text-ink-2">{nombre}</span>
                    <span className="tabular font-semibold text-ink">
                      {monto}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-center gap-2 border-t border-line pt-3 text-xs text-ink-3">
                <MessageCircle
                  aria-hidden="true"
                  className="h-4 w-4 text-accent"
                  strokeWidth={1.75}
                />
                3 recordatorios listos para mandar
              </div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="features-titulo"
          className="mt-16 border-t border-line pt-10 sm:mt-20 lg:mt-24 lg:pt-14"
        >
          <p className="eyebrow">Todo en una libreta</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <h2
              id="features-titulo"
              className="max-w-2xl font-display text-title text-ink sm:text-[2.1rem]"
            >
              Menos planillas, más tiempo para vender.
            </h2>
            <p className="max-w-sm text-sm text-ink-2">
              La dueña, la empleada y la revendedora trabajan con la misma
              información, cada una con su rol.
            </p>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icono, titulo, texto }) => (
              <Card
                key={titulo}
                className="group h-full transition-transform duration-200 ease-paper hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div className="flex h-full flex-col p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-accent-soft/60 text-accent">
                    <Icono
                      aria-hidden="true"
                      className="h-5 w-5"
                      strokeWidth={1.75}
                    />
                  </span>
                  <h3 className="mt-4 text-h2 text-ink">{titulo}</h3>
                  <p className="mt-1.5 text-sm text-ink-2">{texto}</p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="planes-titulo"
          className="mt-16 border-t border-line pt-10 sm:mt-20 lg:mt-24 lg:pt-14"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Planes</p>
              <h2
                id="planes-titulo"
                className="mt-2 font-display text-title text-ink"
              >
                Un plan para cada etapa
              </h2>
            </div>
            <p className="max-w-sm text-sm text-ink-2">
              45 días gratis en todos. Después pagás mes a mes, sin
              permanencia.
            </p>
          </div>

          <div className="mt-7 grid gap-3 lg:grid-cols-3">
            {PLANES.map((plan) => (
              <div
                key={plan.nombre}
                className={cn(
                  "relative flex h-full flex-col rounded-lg border p-5 sm:p-6",
                  plan.destacado
                    ? "border-accent/40 bg-accent-soft/30"
                    : "border-line bg-surface",
                )}
              >
                {plan.destacado ? (
                  <Badge stamp tone="accent" tilt className="self-start">
                    Recomendado
                  </Badge>
                ) : (
                  <span aria-hidden="true" className="h-[19px]" />
                )}

                <p className="eyebrow mt-3">{plan.para}</p>
                <h3 className="mt-1 font-display text-title text-ink">
                  {plan.nombre}
                </h3>
                <p className="mt-4 flex items-end gap-1.5">
                  <span className="amount text-[2.25rem] text-ink">
                    {plan.precio}
                  </span>
                  <span className="pb-1 text-sm text-ink-3">/mes</span>
                </p>

                <ul className="mt-4 flex-1 space-y-2 border-t border-line pt-4 text-sm">
                  {plan.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2">
                      <Check
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                        strokeWidth={2}
                      />
                      <span className="text-ink-2">{bullet}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href="/registro"
                  className={cn(
                    buttonVariants({
                      variant: plan.destacado ? "primary" : "outline",
                      size: "md",
                    }),
                    "mt-6 w-full gap-2",
                  )}
                >
                  Probar 45 días gratis
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="demo-titulo"
          className="mt-16 overflow-hidden rounded-lg border border-accent/30 bg-accent p-6 text-surface sm:mt-20 sm:p-10 lg:mt-24"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="eyebrow text-accent-soft/80">Demo</p>
              <h2
                id="demo-titulo"
                className="mt-2 font-display text-title text-surface sm:text-[2.1rem]"
              >
                Probalo vos misma, sin crear cuenta.
              </h2>
              <p className="mt-2 max-w-prose text-sm text-accent-soft/90">
                Un recorrido corto por la libreta de una boutique: cobros del
                día, clientes, catálogo y cierre de caja.
              </p>
            </div>
            <Link
              href="/demo"
              className={cn(
                buttonVariants({ variant: "secondary", size: "lg" }),
                "w-full shrink-0 gap-2 bg-surface text-accent hover:bg-surface-2 sm:w-auto",
              )}
            >
              Ver demo interactiva
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.9}
              />
            </Link>
          </div>
        </section>

        <footer className="mt-14 border-t border-line pt-6 sm:mt-20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-ink-3">
              <BrandMark className="h-5 w-5" />
              <span className="text-xs font-semibold">
                Paula M control
              </span>
            </div>

            <nav
              aria-label="Enlaces del sitio"
              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
            >
              <Link
                href="/terminos"
                className="focus-ring inline-flex min-h-[44px] items-center rounded-md text-ink-2 hover:text-ink"
              >
                Términos
              </Link>
              <Link
                href="/privacidad"
                className="focus-ring inline-flex min-h-[44px] items-center rounded-md text-ink-2 hover:text-ink"
              >
                Privacidad
              </Link>
              <Link
                href="/cookies"
                className="focus-ring inline-flex min-h-[44px] items-center rounded-md text-ink-2 hover:text-ink"
              >
                Cookies
              </Link>
              <Link
                href="/aviso-legal"
                className="focus-ring inline-flex min-h-[44px] items-center rounded-md text-ink-2 hover:text-ink"
              >
                Aviso legal
              </Link>
              <Link
                href="/login"
                className="focus-ring inline-flex min-h-[44px] items-center rounded-md font-semibold text-accent hover:underline"
              >
                Iniciar sesión
              </Link>
            </nav>
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
            <Wallet aria-hidden="true" className="h-3.5 w-3.5" />
            © {new Date().getFullYear()} Paula M control. Hecho para boutiques
            de verdad.
          </p>
        </footer>
      </div>
    </div>
  );
}
