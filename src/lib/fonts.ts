import localFont from "next/font/local";

/**
 * Fraunces (variable) — display serif para títulos y cifras héroe.
 * Instrument Sans (variable) — tipografía de interfaz.
 * Auto-hospedadas para que el build no dependa de la red y no haya FOIT.
 */
export const displayFont = localFont({
  src: "../fonts/Fraunces-Variable.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "400 700",
  style: "normal",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

export const sansFont = localFont({
  src: "../fonts/InstrumentSans-Variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "400 700",
  style: "normal",
  fallback: ["ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
});
