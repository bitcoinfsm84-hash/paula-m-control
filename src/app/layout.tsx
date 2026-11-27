import type { Metadata, Viewport } from "next";
import "./globals.css";
import { displayFont, sansFont } from "@/lib/fonts";
import { scriptArranqueTema } from "@/lib/temaArranque";
import { AppShell } from "@/components/layout/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { PwaRegistration } from "@/components/common/PwaRegistration";
import { DbBlockedNotice } from "@/components/common/DbBlockedNotice";
import { LoadingProvider, GlobalLoadingIndicator } from "@/components/layout/GlobalLoading";

/**
 * Script anti-flash: se ejecuta antes del primer paint.
 *
 * Resuelve modo (`cc-tema`: light | dark | system, default claro), paleta
 * (`cc-tema-color`, migrando alias viejos) y los aplica en <html>. Se genera
 * desde `src/lib/paletas.ts` (vía `scriptArranqueTema`), así agregar una paleta
 * no exige tocar este archivo.
 *
 * No toca `data-neu`: el relieve queda apagado por defecto y sólo el piloto lo
 * enciende. Debe mantenerse en sintonía con `useTheme` (theme-toggle.tsx).
 */
const themeScript = scriptArranqueTema();

export const metadata: Metadata = {
  title: "Paula M control — Cobros y ventas a crédito",
  description:
    "Libreta de cobros para vender a crédito: cuotas del día, clientes, catálogo y balance. Funciona sin conexión.",
  applicationName: "Paula M control",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Paula M control",
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
    date: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0C5C46",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es-AR"
      suppressHydrationWarning
      data-tema="libreta"
      data-neu="off"
      className={`${displayFont.variable} ${sansFont.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-paper text-ink antialiased">
        <LoadingProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
          <PwaRegistration />
          <DbBlockedNotice />
          <GlobalLoadingIndicator />
        </LoadingProvider>
      </body>
    </html>
  );
}
