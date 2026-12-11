"use client";

import { Loader2, LogOut } from "lucide-react";
import Link from "next/link";

import { signOut } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { HideValuesButton } from "@/components/layout/hide-values-button";
import {
  NAV_ITEMS,
  isActivePath,
  type NavItem,
} from "@/components/layout/nav-items";
import {
  useNavigationFeedback,
  useNavLinkPending,
} from "@/components/layout/navigation-feedback";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

function SidebarNavLinkContent({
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
        <Loader2 className="size-4 shrink-0 animate-spin text-[#10B981]" />
      ) : (
        <Icon
          className="size-4 shrink-0"
          strokeWidth={active ? 2.25 : 1.75}
        />
      )}
      <span className="truncate">{item.label}</span>
    </>
  );
}

/** Sidebar fixa (>= 768px): 240px, borda direita 1px. */
export function Sidebar({ email }: { email: string }) {
  const { effectivePathname, handleNavClick } = useNavigationFeedback();

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r bg-card md:flex">
      <div className="flex h-14 items-center justify-between px-5">
        <Link
          href="/"
          prefetch={true}
          onClick={(e) => handleNavClick(e, "/")}
          aria-label="Lastro — Visão Geral"
        >
          <Logo />
        </Link>
        <HideValuesButton />
      </div>
      <Separator />

      <nav aria-label="Principal" className="flex-1 space-y-0.5 p-3">
        {NAV_ITEMS.map((item) => {
          const active = isActivePath(effectivePathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={(e) => handleNavClick(e, item.href)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                active
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
              )}
            >
              <SidebarNavLinkContent item={item} active={active} />
            </Link>
          );
        })}
      </nav>

      <Separator />
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Tema</span>
          <ThemeToggle />
        </div>
        <Separator />
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={email}>
            {email}
          </p>
          <form action={signOut}>
            <Button
              type="submit"
              variant="ghost"
              size="icon-sm"
              aria-label="Sair"
              title="Sair"
              className="text-muted-foreground hover:text-foreground"
            >
              <LogOut className="size-4" />
            </Button>
          </form>
        </div>
      </div>
    </aside>
  );
}
