import {
  CalendarDays,
  ChartNoAxesCombined,
  Globe2,
  Package,
  ReceiptText,
  Scale,
  ShieldCheck,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { RolEfectivo } from "@/types/models";
import { DESTINOS_NAV, navPermitida } from "@/lib/navAcceso";

export interface NavItem {
  label: string;
  /** Etiqueta compacta para la barra inferior móvil. */
  shortLabel?: string;
  href: string;
  icon: LucideIcon;
  /** Roles efectivos que ven este destino. */
  roles: RolEfectivo[];
}

/** Icono de cada destino. La lista de destinos vive en `navAcceso`. */
const ICONOS: Record<string, LucideIcon> = {
  "/": CalendarDays,
  "/clientes": Users,
  "/ventas": ReceiptText,
  "/productos": Package,
  "/mi-pagina": Globe2,
  "/rendimiento": ChartNoAxesCombined,
  "/admin": Scale,
  "/superadmin": ShieldCheck,
};

/**
 * Destinos de la libreta (y del panel de soporte). El orden es el de la barra
 * inferior y del riel; "Hoy" concentra la acción primaria (cobrar) y por eso
 * lleva el badge de vencidas.
 *
 * Los roles se derivan de `navAcceso` para que la navegación y los guards no
 * puedan contradecirse.
 */
export const NAV_ITEMS: NavItem[] = DESTINOS_NAV.map((destino) => ({
  label: destino.etiqueta,
  shortLabel: destino.etiquetaCorta,
  href: destino.href,
  icon: ICONOS[destino.href] ?? ShieldCheck,
  roles: [...destino.roles],
}));

/** Acceso directo al perfil en la barra inferior (el riel ya tiene su bloque). */
export const PERFIL_ITEM: NavItem = {
  label: "Mi perfil",
  href: "/perfil",
  icon: UserRound,
  roles: ["admin", "empleado", "revendedor", "superadmin"],
};

/** Navegación visible para un rol. Sin rol resuelto no se muestra nada. */
export function navItemsVisibles(rol: RolEfectivo | null): NavItem[] {
  const permitidas = new Set(navPermitida(rol));
  return NAV_ITEMS.filter((item) => permitidas.has(item.href));
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
