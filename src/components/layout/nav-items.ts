import {
  CalendarDays,
  Package,
  ReceiptText,
  Scale,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * Cinco destinos de la libreta. El orden es el de la barra inferior y del riel;
 * "Hoy" concentra la acción primaria (cobrar) y por eso lleva el badge de vencidas.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: "Hoy", href: "/", icon: CalendarDays },
  { label: "Clientas", href: "/clientes", icon: Users },
  { label: "Ventas", href: "/ventas", icon: ReceiptText },
  { label: "Catálogo", href: "/productos", icon: Package },
  { label: "Balance", href: "/admin", icon: Scale },
];

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
