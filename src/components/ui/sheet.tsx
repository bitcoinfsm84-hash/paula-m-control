"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((element) => {
    if (element.getAttribute("aria-hidden") === "true") return false;
    return element.getClientRects().length > 0;
  });
}

/* Bloqueo de scroll con contador: dos hojas abiertas no se pisan el overflow. */
let scrollLockCount = 0;
let previousOverflow = "";
let previousPaddingRight = "";

/* Pila de hojas abiertas: solo la superior responde Escape y atrapa el foco. */
const openSheets: symbol[] = [];

function lockScroll(): () => void {
  if (typeof document === "undefined") return () => undefined;

  if (scrollLockCount === 0) {
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;
    previousOverflow = document.body.style.overflow;
    previousPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }
  scrollLockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    }
  };
}

export type SheetSize = "sm" | "md" | "lg";

const sizeClasses: Record<SheetSize, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
};

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  size?: SheetSize;
  children?: React.ReactNode;
  className?: string;
  closeLabel?: string;
  hideClose?: boolean;
}

/**
 * Hoja accesible: en móvil sube desde el borde inferior; desde sm se centra.
 * role="dialog" + aria-modal, foco atrapado, Escape para cerrar, scroll del
 * body bloqueado y pie fijo mientras el contenido scrollea.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  footer,
  size = "md",
  children,
  className,
  closeLabel = "Cerrar",
  hideClose = false,
}: SheetProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  const titleId = React.useId();
  const descriptionId = React.useId();
  const [render, setRender] = React.useState(open);
  const [closing, setClosing] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setRender(true);
      setClosing(false);
      return;
    }
    if (!render) return;

    setClosing(true);
    const timer = window.setTimeout(() => {
      setRender(false);
      setClosing(false);
    }, 160);

    return () => window.clearTimeout(timer);
  }, [open, render]);

  React.useEffect(() => {
    if (!open) return;

    const sheetId = Symbol("sheet");
    openSheets.push(sheetId);

    const panel = panelRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const releaseScroll = lockScroll();

    const focusTimer = window.setTimeout(() => {
      const autofocusTarget =
        panel?.querySelector<HTMLElement>("[data-sheet-autofocus]") ?? panel;
      autofocusTarget?.focus();
    }, 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      // Solo la hoja superior maneja teclado (puede haber un ConfirmDialog
      // abierto encima de otra hoja).
      if (openSheets[openSheets.length - 1] !== sheetId) return;

      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const currentPanel = panelRef.current;
      if (!currentPanel) return;

      const focusables = getFocusable(currentPanel);
      if (focusables.length === 0) {
        event.preventDefault();
        currentPanel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const activeIndex = focusables.indexOf(active as HTMLElement);

      if (event.shiftKey && (activeIndex <= 0 || active === currentPanel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeIndex === -1) {
        event.preventDefault();
        first.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      const stackIndex = openSheets.indexOf(sheetId);
      if (stackIndex >= 0) openSheets.splice(stackIndex, 1);
      releaseScroll();
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!render) return null;

  return (
    <div className={cn("fixed inset-0 z-50", closing && "pointer-events-none")}>
      <div
        className={cn(
          "absolute inset-0 bg-ink/40",
          closing ? "animate-fade-out" : "animate-fade",
        )}
        aria-hidden="true"
      />

      <div
        className="absolute inset-0 flex items-end justify-center sm:items-center sm:p-6"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          aria-describedby={description ? descriptionId : undefined}
          aria-label={title ? undefined : "Diálogo"}
          tabIndex={-1}
          className={cn(
            "glass-panel relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-line shadow-sheet outline-none sm:max-h-[86dvh] sm:rounded-xl",
            closing ? "animate-sheet-out" : "animate-sheet",
            sizeClasses[size],
            className,
          )}
        >
          {title || description || !hideClose ? (
            <div className="shrink-0 border-b border-line px-5 pb-4 pt-2 sm:pt-5">
              <div
                aria-hidden="true"
                className="mx-auto mb-2 h-1 w-9 rounded-full bg-line-strong sm:hidden"
              />
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {title ? (
                    <h2
                      id={titleId}
                      className="font-display text-title text-ink"
                    >
                      {title}
                    </h2>
                  ) : null}
                  {description ? (
                    <p id={descriptionId} className="mt-1 text-sm text-ink-2">
                      {description}
                    </p>
                  ) : null}
                </div>
                {hideClose ? null : (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={closeLabel}
                    className="focus-ring -mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2 hover:text-ink"
                  >
                    <X aria-hidden="true" className="h-5 w-5" />
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {children ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              {children}
            </div>
          ) : null}

          {footer ? (
            <div className="shrink-0 border-t border-line bg-surface/85 px-5 pt-4 pb-[calc(1rem_+_env(safe-area-inset-bottom))] sm:pb-4">
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
                {footer}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
