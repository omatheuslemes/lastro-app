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
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-4 top-0 h-[2px] transition-opacity",
          active ? "bg-foreground opacity-100" : "opacity-0",
          pending && "bg-[#10B981] opacity-100",
        )}
      />
      {pending ? (
        <Loader2 className="size-[20px] animate-spin text-[#10B981]" />
      ) : (
        <Icon className="size-[20px]" strokeWidth={active ? 2.25 : 1.75} />
      )}
      <span className="max-w-full truncate px-1">{item.short}</span>
    </>
  );
}

/** Navegação inferior fixa (< 768px), respeitando a safe-area do iPhone. */
export function BottomNav() {
  const { effectivePathname, handleNavClick } = useNavigationFeedback();

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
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
                  "relative flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:bg-secondary/60",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <BottomNavLinkContent item={item} active={active} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
