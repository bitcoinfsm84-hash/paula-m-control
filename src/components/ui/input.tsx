import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Campos de formulario "Libreta": papel, borde hairline, altura táctil de 44px,
 * foco visible y estado de error con `aria-invalid`.
 */
const fieldBase = [
  "w-full rounded-md border border-line bg-surface text-body text-ink",
  "placeholder:text-ink-3",
  "transition-[border-color,background-color,color] duration-[var(--dur)] ease-paper",
  "hover:border-line-strong",
  "focus-ring",
  "disabled:cursor-not-allowed disabled:bg-surface-2/60 disabled:text-ink-3 disabled:opacity-80",
  "aria-[invalid=true]:border-danger aria-[invalid=true]:hover:border-danger",
].join(" ");

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(fieldBase, "h-11 px-3", className)}
      {...props}
    />
  );
});
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, rows = 3, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(fieldBase, "min-h-[104px] resize-y px-3 py-2.5", className)}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...props }, ref) {
  return (
    <div className="relative w-full">
      <select
        ref={ref}
        className={cn(
          fieldBase,
          "h-11 cursor-pointer appearance-none pl-3 pr-9",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
      />
    </div>
  );
});
Select.displayName = "Select";

export interface FieldProps {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Etiqueta + control + ayuda/error.
 * Si se pasa `htmlFor`, conecta `aria-describedby` y `aria-invalid` al control
 * (el control debe tener el mismo `id`).
 */
export function Field({
  label,
  hint,
  error,
  htmlFor,
  required = false,
  children,
  className,
}: FieldProps) {
  const hintId = hint && htmlFor ? `${htmlFor}-hint` : undefined;
  const errorId = error && htmlFor ? `${htmlFor}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  let control = children;
  if (React.isValidElement(children)) {
    const childProps = children.props as Record<string, unknown>;
    const extra: Record<string, unknown> = {};
    if (describedBy) {
      extra["aria-describedby"] = childProps["aria-describedby"] ?? describedBy;
    }
    if (error) extra["aria-invalid"] = childProps["aria-invalid"] ?? true;
    if (required) extra["aria-required"] = childProps["aria-required"] ?? true;
    if (Object.keys(extra).length > 0) {
      control = React.cloneElement(
        children as React.ReactElement<Record<string, unknown>>,
        extra,
      );
    }
  }

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={htmlFor}
          className="text-sm font-medium text-ink-2"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-danger">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      {control}
      {hint && !error ? (
        <p id={hintId} className="text-sm text-ink-2">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-sm font-medium text-danger"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
