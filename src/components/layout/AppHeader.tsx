"use client";

import React, { useState, useEffect } from "react";
import { Wifi, WifiOff, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface AppHeaderProps {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function AppHeader({
  title = "CrediControl",
  subtitle,
  action,
}: AppHeaderProps) {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border/80 px-4 py-3 safe-pt">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-lg text-foreground tracking-tight">
              {title}
            </h1>
            {isOnline ? (
              <Badge
                variant="outline"
                className="gap-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border-emerald-200 text-[10px] py-0 px-1.5 h-5 font-medium"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Online
              </Badge>
            ) : (
              <Badge
                variant="destructive"
                className="gap-1 text-[10px] py-0 px-1.5 h-5 font-medium"
              >
                <WifiOff className="w-2.5 h-2.5" />
                Offline
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {action}
        </div>
      </div>
    </header>
  );
}
