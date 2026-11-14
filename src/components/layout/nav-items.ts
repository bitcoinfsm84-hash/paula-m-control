import {
  CalendarDays,
  Package,
  ReceiptText,
  Scale,
  UserRound,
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
  { label: "Clientes", href: "/clientes", icon: Users },
  { label: "Ventas", href: "/ventas", icon: ReceiptText },
  { label: "Catálogo", href: "/productos", icon: Package },
  { label: "Balance", href: "/admin", icon: Scale },
];

/** Acceso directo al perfil en la barra inferior (el riel ya tiene su bloque). */
export const PERFIL_ITEM: NavItem = {
  label: "Mi perfil",
  href: "/perfil",
  icon: UserRound,
};

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
