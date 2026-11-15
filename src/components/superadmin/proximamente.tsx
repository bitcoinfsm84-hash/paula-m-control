import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Clock3 } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Proximamente({
  eyebrow,
  title,
  description,
  icon: Icon,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="mx-auto max-w-2xl py-12 text-center sm:py-20">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-paper/15 bg-paper/[0.06] text-accent-soft shadow-sm">
        <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.7} />
      </span>
      <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.18em] text-paper/50">
        {eyebrow}
      </p>
      <h1 className="mt-1 font-display text-4xl text-paper">{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-paper/60">
        {description}
      </p>
      <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-paper/50">
        <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
        En preparación para la próxima iteración
      </p>
      <div className="mt-6 flex justify-center">
        <Link
          href="/superadmin/configuracion"
          className={cn(buttonVariants({ variant: "primary", size: "md" }), "gap-2")}
        >
          Ir a Configuración
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
