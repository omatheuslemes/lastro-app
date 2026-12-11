"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";

import {
  NAV_ITEMS,
  isActivePath,
  type NavItem,
} from "@/components/layout/nav-items";
import {
  useNavigationFeedback,
  useNavLinkPending,
} from "@/components/layout/navigation-feedback";
import { cn } from "@/lib/utils";

function BottomNavLinkContent({
  item,
  active,
}: {
  item: NavItem;
  active: boolean;
}) {
  const pending = useNavLinkPending(item.href);
  const Icon = item.icon;

  return (
    <>
      {pending ? (
        <Loader2 className="size-[18px] shrink-0 animate-spin text-[#10B981]" />
      ) : (
        <Icon
          className="size-[18px] shrink-0"
          strokeWidth={active ? 2.25 : 1.75}
        />
      )}
      <span className="whitespace-nowrap text-[10px] font-medium leading-none tracking-tight">
        {item.short}
      </span>
    </>
  );
}

/** Ilha flutuante de navegação inferior (< 768px), respeitando a safe-area do iPhone. */
export function BottomNav() {
  const { effectivePathname, handleNavClick } = useNavigationFeedback();

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 md:hidden">
      {/* Gradiente sutil para transição suave do conteúdo atrás da ilha */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/80 to-transparent"
      />

      <nav
        aria-label="Principal"
        className={cn(
          "relative pointer-events-auto w-full max-w-[380px] rounded-full p-1.5",
          "border border-zinc-200/80 bg-white/80 shadow-[0_8px_28px_rgba(9,9,11,0.08)] ring-1 ring-inset ring-white/60 backdrop-blur-xl backdrop-saturate-150",
          "dark:border-zinc-800/90 dark:bg-[#111113]/82 dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)] dark:ring-white/[0.06]",
        )}
      >
        <ul className="grid grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActivePath(effectivePathname, item.href);
            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  prefetch={true}
                  onClick={(e) => handleNavClick(e, item.href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-full px-1.5 py-1.5 transition-all duration-150 active:scale-95",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    active
                      ? "bg-zinc-950 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                  )}
                >
                  <BottomNavLinkContent item={item} active={active} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
