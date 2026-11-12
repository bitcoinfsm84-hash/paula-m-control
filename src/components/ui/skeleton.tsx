import * as React from "react";
import { cn } from "@/lib/utils";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {}

/** Bloque de carga con el shimmer de papel. Decorativo: no se anuncia. */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("skeleton", className)} {...props} />;
}

export interface ListSkeletonProps {
  rows?: number;
  className?: string;
}

/** Renglones de libreta en carga: se anuncia una sola vez, no fila por fila. */
export function ListSkeleton({ rows = 4, className }: ListSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Cargando datos"
      className={cn(
        "divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface",
        className,
      )}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 p-4" aria-hidden="true">
          <Skeleton className="h-10 w-10 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <Skeleton className="h-5 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** Cifra héroe en carga (radar, balance, cuenta). */
export function StatSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Cargando cifras"
      className={cn("space-y-2.5", className)}
    >
      <Skeleton className="h-2.5 w-20" aria-hidden="true" />
      <Skeleton className="h-8 w-32" aria-hidden="true" />
      <Skeleton className="h-3 w-24" aria-hidden="true" />
    </div>
  );
}
