"use client";

import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";

import { isActivePath } from "@/components/layout/nav-items";

// Store externo ultraleve para agregar `useLinkStatus().pending` de qualquer <Link> do menu
// sem disparar setState síncrono durante renderização.
let activePendingLinks = 0;
const pendingListeners = new Set<() => void>();

function subscribePendingLinks(listener: () => void) {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}

function getPendingLinksSnapshot() {
  return activePendingLinks;
}

function getPendingLinksServerSnapshot() {
  return 0;
}

function adjustPendingLinks(delta: number) {
  activePendingLinks = Math.max(0, activePendingLinks + delta);
  for (const listener of pendingListeners) {
    listener();
  }
}

interface NavigationFeedbackContextValue {
  pathname: string;
  effectivePathname: string;
  pendingTargetHref: string | null;
  isNavigating: boolean;
  handleNavClick: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
}

const NavigationFeedbackContext = createContext<NavigationFeedbackContextValue | null>(
  null,
);

export function NavigationFeedbackProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [optimistic, setOptimistic] = useState<{
    targetHref: string;
    fromPathname: string;
  } | null>(null);

  const linkPendingCount = useSyncExternalStore(
    subscribePendingLinks,
    getPendingLinksSnapshot,
    getPendingLinksServerSnapshot,
  );

  const pendingTargetHref =
    optimistic &&
    optimistic.fromPathname === pathname &&
    !isActivePath(pathname, optimistic.targetHref)
      ? optimistic.targetHref
      : null;

  const effectivePathname = pendingTargetHref ?? pathname;
  const isNavigating = pendingTargetHref !== null || linkPendingCount > 0;

  const handleNavClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, href: string) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      if (!isActivePath(pathname, href)) {
        setOptimistic({ targetHref: href, fromPathname: pathname });
      }
    },
    [pathname],
  );

  const value = useMemo<NavigationFeedbackContextValue>(
    () => ({
      pathname,
      effectivePathname,
      pendingTargetHref,
      isNavigating,
      handleNavClick,
    }),
    [effectivePathname, handleNavClick, isNavigating, pathname, pendingTargetHref],
  );

  return (
    <NavigationFeedbackContext.Provider value={value}>
      <NavigationProgressBar active={isNavigating} />
      {children}
    </NavigationFeedbackContext.Provider>
  );
}

export function useNavigationFeedback(): NavigationFeedbackContextValue {
  const ctx = useContext(NavigationFeedbackContext);
  if (!ctx) {
    throw new Error(
      "useNavigationFeedback deve ser usado dentro de NavigationFeedbackProvider.",
    );
  }
  return ctx;
}

/**
 * Hook usado dentro de um componente filho direto de `<Link>` para combinar
 * `useLinkStatus()` nativo do Next.js 16 com o estado otimista imediato (0ms).
 */
export function useNavLinkPending(href: string): boolean {
  const { pending } = useLinkStatus();
  const { pathname, pendingTargetHref } = useNavigationFeedback();

  useEffect(() => {
    if (!pending) return;
    adjustPendingLinks(1);
    return () => {
      adjustPendingLinks(-1);
    };
  }, [pending]);

  const isOptimisticPending =
    pendingTargetHref !== null &&
    isActivePath(pendingTargetHref, href) &&
    !isActivePath(pathname, href);

  return pending || isOptimisticPending;
}

/**
 * Barra de progresso ultra-fina (2px, esmeralda #10B981, estilo Linear/Vercel)
 * fixa no topo da viewport durante transições de rota.
 */
function NavigationProgressBar({ active }: { active: boolean }) {
  if (!active) return null;

  return (
    <div
      role="progressbar"
      aria-label="Carregando página"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] overflow-hidden bg-[#10B981]/20"
    >
      <div className="h-full w-full origin-left bg-[#10B981] animate-[nav-progress-indeterminate_0.9s_ease-in-out_infinite]" />
    </div>
  );
}
