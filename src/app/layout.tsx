import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BottomNav } from "@/components/layout/BottomNav";
import { PwaRegistration } from "@/components/common/PwaRegistration";

export const metadata: Metadata = {
  title: "CrediControl - Cobros y Ventas a Crédito",
  description: "PWA Mobile-First para control de cobranzas, cartera e inventario.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CrediControl",
  },
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/icon-192x192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#059669",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full">
      <body className="h-full bg-slate-100/60 dark:bg-slate-950 antialiased">
        <PwaRegistration />
        {children}
        <BottomNav />
      </body>
    </html>
  );
}
