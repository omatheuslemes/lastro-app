"use client";

import { Loader2, Plus } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import {
  NAV_ITEMS,
  getNavItem,
  isActivePath,
  type NavItem,
} from "@/components/layout/nav-items";
import {
  useNavigationFeedback,
  useNavLinkPending,
} from "@/components/layout/navigation-feedback";
import { AddAssetDialog } from "@/components/portfolio/add-asset-dialog";
import { cn } from "@/lib/utils";

function BottomNavLinkContent({
  item,
  active,
}: {
  item: NavItem;
  active: boolean;
}) {
  const pending = useNavLinkPending(item.href);
  const Icon = item.mobileIcon ?? item.icon;

  return (
    <>
      {pending ? (
        <Loader2 className="size-[18px] shrink-0 animate-spin text-[#10B981]" />
      ) : (
        <Icon
          className="size-[18px] shrink-0"
          strokeWidth={active ? 2.2 : 1.8}
        />
      )}
      <span className="whitespace-nowrap text-[10px] font-medium leading-none tracking-tight">
        {item.short}
      </span>
    </>
  );
}

/**
 * Dock flutuante Liquid Glass (< 768px), estilo Apple Music:
 * pílula colapsável (4 abas ↔ orbe único da aba ativa) + botão circular `+`.
 */
export function BottomNav() {
  const { pathname, effectivePathname, isNavigating, handleNavClick } =
    useNavigationFeedback();
  const activeItem = getNavItem(effectivePathname);
  const ActiveIcon = activeItem.mobileIcon ?? activeItem.icon;

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [collapseState, setCollapseState] = useState<{
    collapsed: boolean;
    pathname: string;
  }>({ collapsed: false, pathname });

  const isCollapsed =
    collapseState.collapsed && collapseState.pathname === pathname;

  const pathnameRef = useRef(pathname);
  const isAddOpenRef = useRef(isAddOpen);
  const lastYRef = useRef(0);
  const directionRef = useRef<"up" | "down" | null>(null);
  const accumulatedDeltaRef = useRef(0);
  const manualExpandCooldownUntilRef = useRef(0);

  useEffect(() => {
    pathnameRef.current = pathname;
    lastYRef.current = Math.max(0, window.scrollY);
    directionRef.current = null;
    accumulatedDeltaRef.current = 0;
  }, [pathname]);

  useEffect(() => {
    isAddOpenRef.current = isAddOpen;
  }, [isAddOpen]);

  useEffect(() => {
    lastYRef.current = Math.max(0, window.scrollY);
    let rafId: number | null = null;

    const updateFromScroll = () => {
      rafId = null;
      if (
        isAddOpenRef.current ||
        Date.now() < manualExpandCooldownUntilRef.current
      ) {
        lastYRef.current = Math.max(0, window.scrollY);
        return;
      }

      const y = Math.max(0, window.scrollY);
      const currentPath = pathnameRef.current;

      if (y <= 24) {
        directionRef.current = null;
        accumulatedDeltaRef.current = 0;
        lastYRef.current = y;
        setCollapseState((prev) =>
          prev.collapsed && prev.pathname === currentPath
            ? { collapsed: false, pathname: currentPath }
            : prev,
        );
        return;
      }

      const diff = y - lastYRef.current;
      if (Math.abs(diff) < 1) return;
      lastYRef.current = y;

      const dir: "up" | "down" = diff > 0 ? "down" : "up";
      if (directionRef.current !== dir) {
        directionRef.current = dir;
        accumulatedDeltaRef.current = Math.abs(diff);
      } else {
        accumulatedDeltaRef.current += Math.abs(diff);
      }

      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );

      if (dir === "down" && y > 72 && accumulatedDeltaRef.current > 24) {
        accumulatedDeltaRef.current = 0;
        setCollapseState((prev) =>
          prev.collapsed && prev.pathname === currentPath
            ? prev
            : { collapsed: true, pathname: currentPath },
        );
      } else if (
        dir === "up" &&
        accumulatedDeltaRef.current > 28 &&
        y < maxScroll - 8
      ) {
        accumulatedDeltaRef.current = 0;
        setCollapseState((prev) =>
          prev.collapsed && prev.pathname === currentPath
            ? { collapsed: false, pathname: currentPath }
            : prev,
        );
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const handleExpandFromOrb = useCallback(() => {
    setCollapseState({ collapsed: false, pathname });
    lastYRef.current = Math.max(0, window.scrollY);
    accumulatedDeltaRef.current = 0;
    directionRef.current = null;
    manualExpandCooldownUntilRef.current = Date.now() + 350;
  }, [pathname]);

  const dockStyle = {
    "--dock-expanded-w": "calc(min(100vw - 24px, 396px) - 66px)",
  } as CSSProperties;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 md:hidden">
        <div
          aria-hidden="true"
          className="liquid-dock-scrim pointer-events-none absolute inset-x-0 bottom-0 h-20"
        />

        <div
          style={dockStyle}
          className="relative flex w-full max-w-[min(calc(100vw-24px),396px)] items-center justify-between gap-3"
        >
          {/* Módulo 1: Pílula de navegação Liquid Glass colapsável */}
          <nav
            aria-label="Principal"
            className={cn(
              "liquid-glass-pill liquid-dock-transition pointer-events-auto relative h-[54px] shrink-0 overflow-hidden rounded-full transition-[width] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
              isCollapsed ? "w-[54px]" : "w-[var(--dock-expanded-w)]",
            )}
          >
            <ul
              aria-hidden={isCollapsed}
              className={cn(
                "liquid-dock-transition grid h-full w-[var(--dock-expanded-w)] grid-cols-4 gap-0.5 p-1 transition-[opacity,transform] ease-[cubic-bezier(0.32,0.72,0,1)]",
                isCollapsed
                  ? "pointer-events-none scale-90 opacity-0 duration-150"
                  : "scale-100 opacity-100 delay-75 duration-200",
              )}
            >
              {NAV_ITEMS.map((item) => {
                const active = isActivePath(effectivePathname, item.href);
                return (
                  <li key={item.href} className="min-w-0">
                    <Link
                      href={item.href}
                      prefetch={true}
                      tabIndex={isCollapsed ? -1 : undefined}
                      onClick={(e) => handleNavClick(e, item.href)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex h-full min-h-[46px] flex-col items-center justify-center gap-1 rounded-full px-1 py-1 transition-all duration-150 active:scale-95",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        active
                          ? "liquid-glass-active"
                          : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white",
                      )}
                    >
                      <BottomNavLinkContent item={item} active={active} />
                    </Link>
                  </li>
                );
              })}
            </ul>

            <button
              type="button"
              onClick={handleExpandFromOrb}
              aria-label={`Expandir menu de navegação (tela atual: ${activeItem.mobileTitle})`}
              aria-expanded={!isCollapsed}
              tabIndex={isCollapsed ? 0 : -1}
              className={cn(
                "liquid-dock-transition absolute inset-0 flex items-center justify-center rounded-full text-foreground transition-[opacity,transform] ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                isCollapsed
                  ? "pointer-events-auto scale-100 opacity-100 delay-75 duration-200"
                  : "pointer-events-none scale-75 opacity-0 duration-150",
              )}
            >
              {isNavigating ? (
                <Loader2 className="size-5 shrink-0 animate-spin text-[#10B981]" />
              ) : (
                <ActiveIcon className="size-5 shrink-0" strokeWidth={2.15} />
              )}
            </button>
          </nav>

          {/* Módulo 2: Botão circular `+` flutuante em Liquid Glass */}
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            aria-label="Novo lançamento"
            title="Novo lançamento"
            className="liquid-glass-orb pointer-events-auto flex size-[54px] shrink-0 items-center justify-center rounded-full text-foreground transition-transform duration-150 active:scale-92 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <Plus className="size-[22px]" strokeWidth={2.25} />
          </button>
        </div>
      </div>

      <AddAssetDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        defaultTab="rv"
      />
    </>
  );
}

export { BottomNav as FloatingNav };
