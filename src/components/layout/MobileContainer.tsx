import React from "react";
import { cn } from "@/lib/utils";

interface MobileContainerProps {
  children: React.ReactNode;
  className?: string;
  withBottomNav?: boolean;
}

export function MobileContainer({
  children,
  className,
  withBottomNav = true,
}: MobileContainerProps) {
  return (
    <div className="min-h-screen bg-slate-100/60 dark:bg-slate-950 flex justify-center selection:bg-emerald-500/20">
      <main
        className={cn(
          "w-full max-w-md min-h-screen bg-background border-x border-slate-200/60 dark:border-slate-800/60 shadow-xl flex flex-col relative",
          withBottomNav && "pb-24",
          className
        )}
      >
        {children}
      </main>
    </div>
  );
}
