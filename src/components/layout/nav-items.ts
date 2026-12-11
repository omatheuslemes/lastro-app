import { LayoutDashboard, Settings, WalletCards, Coins, type LucideIcon } from "lucide-react";

export type NavItem = {
  href: string;
  /** Título completo (header / sidebar). */
  label: string;
  /** Rótulo curto (bottom navigation). */
  short: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Visão Geral", short: "Geral", icon: LayoutDashboard },
  { href: "/carteira", label: "Carteira", short: "Carteira", icon: WalletCards },
  { href: "/proventos", label: "Proventos", short: "Proventos", icon: Coins },
  { href: "/configuracoes", label: "Configurações", short: "Ajustes", icon: Settings },
];

export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function getNavItem(pathname: string): NavItem {
  return NAV_ITEMS.find((item) => isActivePath(pathname, item.href)) ?? NAV_ITEMS[0];
}
