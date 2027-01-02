"use client";

import { useSyncExternalStore } from "react";

import { LogoMark } from "@/components/brand/logo";
import { HideValuesButton } from "@/components/layout/hide-values-button";
import { getNavItem } from "@/components/layout/nav-items";
import { useNavigationFeedback } from "@/components/layout/navigation-feedback";
import { cn } from "@/lib/utils";

function subscribeScroll(listener: () => void) {
  window.addEventListener("scroll", listener, { passive: true });
  return () => {
    window.removeEventListener("scroll", listener);
  };
}

function getScrolledSnapshot() {
  return window.scrollY >= 8;
}

function getScrolledServerSnapshot() {
  return false;
}

/** Header flutuante Liquid Glass (< 768px), estilo WhatsApp iOS. */
export function MobileHeader() {
  const { effectivePathname } = useNavigationFeedback();
  const activeItem = getNavItem(effectivePathname);
  const isScrolled = useSyncExternalStore(
    subscribeScroll,
    getScrolledSnapshot,
    getScrolledServerSnapshot,
  );

  return (
    <header className="pointer-events-none sticky top-0 z-30 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] md:hidden">
      <div
        aria-hidden="true"
        className={cn(
          "liquid-header-scrim pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(100%+12px)] transition-opacity duration-300",
          isScrolled ? "opacity-100" : "opacity-0",
        )}
      />

      <div className="mx-auto flex h-[42px] w-full max-w-[calc(100vw-24px)] items-center justify-between gap-2">
        <div
          data-scrolled={isScrolled ? "true" : "false"}
          className="liquid-glass-pill pointer-events-auto inline-flex h-[42px] max-w-[calc(100%-54px)] items-center gap-2.5 rounded-full pl-2 pr-4 transition-[background,box-shadow,border-color] duration-300"
        >
          <LogoMark className="size-[26px] rounded-[7px]" />
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground">
            {activeItem.mobileTitle}
          </h1>
        </div>

        <HideValuesButton variant="liquid" scrolled={isScrolled} />
      </div>
    </header>
  );
}
