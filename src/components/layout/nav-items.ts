import { Coins, Home, LayoutDashboard, Settings, WalletCards, type LucideIcon } from "lucide-react";

export type NavItem = {
  href: string;
  /** Título completo (header / sidebar). */
  label: string;
  /** Título exibido na cápsula superior mobile. */
  mobileTitle: string;
  /** Rótulo curto (bottom navigation). */
  short: string;
  icon: LucideIcon;
  /** Ícone opcional específico para a dock mobile. */
  mobileIcon?: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Visão Geral", mobileTitle: "Visão Geral", short: "Geral", icon: LayoutDashboard, mobileIcon: Home },
  { href: "/carteira", label: "Carteira", mobileTitle: "Carteira", short: "Carteira", icon: WalletCards },
  { href: "/proventos", label: "Proventos", mobileTitle: "Proventos", short: "Proventos", icon: Coins },
  { href: "/configuracoes", label: "Configurações", mobileTitle: "Ajustes", short: "Ajustes", icon: Settings },
];

export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function getNavItem(pathname: string): NavItem {
  return NAV_ITEMS.find((item) => isActivePath(pathname, item.href)) ?? NAV_ITEMS[0];
}
