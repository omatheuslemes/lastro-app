"use client";

import { usePathname } from "next/navigation";

import { HideValuesButton } from "@/components/layout/hide-values-button";
import { getNavItem } from "@/components/layout/nav-items";

/** Header compacto (< 768px): título da página + botão de ocultar valores. */
export function MobileHeader() {
  const pathname = usePathname();
  const { label } = getNavItem(pathname);

  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
      <div className="flex h-12 items-center justify-between pl-4 pr-2">
        <h1 className="text-[15px] font-semibold tracking-tight">{label}</h1>
        <HideValuesButton />
      </div>
    </header>
  );
}
