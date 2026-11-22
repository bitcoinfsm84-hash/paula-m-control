import type { MotivoOcasion } from "@/lib/calendarioEstacional";

/**
 * Adorno festivo dibujado en SVG, nítido a cualquier tamaño.
 * No usa animaciones: acompaña al producto sin distraer.
 */
export function Adorno({
  motivo,
  className = "h-6 w-6 shrink-0",
}: {
  motivo: MotivoOcasion;
  className?: string;
}) {
  const clase = className;

  if (motivo === "madre") {
    return (
      <svg viewBox="0 0 32 32" className={clase} aria-hidden="true">
        <path
          d="M16 28C9 22 3 17 3 11.5 3 7 6.4 4 10.2 4c2.6 0 4.6 1.3 5.8 3.1C17.2 5.3 19.2 4 21.8 4 25.6 4 29 7 29 11.5 29 17 23 22 16 28Z"
          fill="#b54a42"
        />
        <path
          d="M10 11.5c0-1.5 1.2-2.7 2.7-2.7.9 0 1.7.4 2.1 1.1"
          stroke="#f8dfc3"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="23" cy="9" r="3.2" fill="#e3b956" />
        <circle cx="23" cy="9" r="1.2" fill="#fff8e8" />
      </svg>
    );
  }

  if (motivo === "padre") {
    return (
      <svg viewBox="0 0 32 32" className={clase} aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#2f6b4f" />
        <path
          d="m9 23 8.7-8.7m0 0-2-2 4.5-4.5 2.8 2.8-4.5 4.5-2-2m-.8 5.9c-2.5 2.5-6.4 2.5-8.9 0"
          stroke="#f0c75e"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cx="24" cy="24" r="2.2" fill="#b54a42" />
      </svg>
    );
  }

  if (motivo === "nino") {
    return (
      <svg viewBox="0 0 32 32" className={clase} aria-hidden="true">
        <path d="M16 3 26 23H6L16 3Z" fill="#b54a42" />
        <path d="M16 3 20 12H11L16 3Z" fill="#e3b956" />
        <path d="M6 23h20l-2 4H8l-2-4Z" fill="#2f6b4f" />
        <circle cx="16" cy="3" r="2.2" fill="#e3b956" />
        <path d="m25 6 1.2 2.8L29 10l-2.8 1.2L25 14l-1.2-2.8L21 10l2.8-1.2L25 6Z" fill="#f0c75e" />
      </svg>
    );
  }

  if (motivo === "generico") {
    return (
      <svg viewBox="0 0 32 32" className={clase} aria-hidden="true">
        <path
          d="M16 3 20 12l9.5.8-7.2 6.2 2.2 9.2L16 23l-8.5 5.2 2.2-9.2-7.2-6.2L12 12 16 3Z"
          fill="#c9a227"
        />
        <circle cx="16" cy="16" r="3" fill="#fff8e8" />
      </svg>
    );
  }

  // Navidad / Reyes: caja de regalo con moño, no un gorro.
  return (
    <svg
      viewBox="0 0 32 32"
      className={clase}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
    >
      <title>Caja de regalo con moño navideño</title>
      <ellipse
        cx="11.2"
        cy="7.6"
        rx="5.2"
        ry="3.1"
        transform="rotate(-24 11.2 7.6)"
        fill="#2f6b4f"
      />
      <ellipse
        cx="20.8"
        cy="7.6"
        rx="5.2"
        ry="3.1"
        transform="rotate(24 20.8 7.6)"
        fill="#2f6b4f"
      />
      <rect x="4" y="13" width="24" height="16" rx="2.5" fill="#b54a42" />
      <rect x="3" y="9" width="26" height="6" rx="2" fill="#8f3530" />
      <rect x="14" y="9" width="4" height="20" fill="#e3b956" />
      <rect x="4" y="18.5" width="24" height="2.2" fill="#e3b956" />
      <circle cx="16" cy="9" r="2.2" fill="#e3b956" />
      <path d="M25 4.2v3M23.5 5.7h3" stroke="#fff8e8" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** Insignia festiva compacta; no se mueve ni tapa la foto. */
export function InsigniaOcasion({
  etiqueta,
  motivo,
  className = "",
}: {
  etiqueta: string;
  motivo: MotivoOcasion;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-accent/40 bg-surface/95 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-ink shadow-sm ${className}`}
    >
      <Adorno motivo={motivo} />
      <span className="truncate">{etiqueta}</span>
    </span>
  );
}
