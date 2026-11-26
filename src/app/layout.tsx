import type { Metadata, Viewport } from "next";
import "./globals.css";
import { displayFont, sansFont } from "@/lib/fonts";
import { AppShell } from "@/components/layout/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { PwaRegistration } from "@/components/common/PwaRegistration";
import { DbBlockedNotice } from "@/components/common/DbBlockedNotice";
import { LoadingProvider, GlobalLoadingIndicator } from "@/components/layout/GlobalLoading";

/**
 * Script anti-flash: se ejecuta antes de pintar. Lee la preferencia guardada
 * ("cc-tema": light | dark | system), default claro, y aplica `.dark` en <html>.
 * Debe mantenerse en sintonía con `useTheme` (components/ui/theme-toggle).
 *
 * `data-neu` queda en "off": la Fase 0 sólo deja los tokens y las clases
 * `.neu-*` listas. El piloto (/demo, /inicio#precios) lo activa a "on".
 */
const themeScript = `(function(){try{var t=localStorage.getItem("cc-tema");var c=localStorage.getItem("cc-tema-color");var map={libreta:"libreta",noir:"noir",tinta:"tinta",rose:"rose",bosque:"bosque",cielo:"tinta",ambar:"noir",grafito:"noir"};var color=map[c]||"libreta";if(c&&map[c]&&c!==color){localStorage.setItem("cc-tema-color",color);}document.documentElement.setAttribute("data-tema",color);var s=window.matchMedia("(prefers-color-scheme: dark)").matches;var dark=t==="dark"||(t==="system"&&s);if(dark){document.documentElement.classList.add("dark");}}catch(e){}})();`;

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
