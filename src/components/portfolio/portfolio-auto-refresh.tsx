"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

interface RefreshResponse {
  updatedCount?: number;
}

/**
 * Dispara uma atualização silenciosa das cotações ao montar `/carteira`
 * quando há ativos de renda variável em custódia, respeitando o TTL de 15 min
 * e janelas de pregão no backend (`force: false`).
 */
export function PortfolioAutoRefresh({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const hasTriggeredRef = useRef(false);

  useEffect(() => {
    if (!enabled || hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;

    let cancelled = false;

    async function run() {
      try {
        const res = await fetch("/api/quotes/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: false }),
        });

        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => null)) as RefreshResponse | null;
        if (!cancelled && data && typeof data.updatedCount === "number" && data.updatedCount > 0) {
          router.refresh();
        }
      } catch {
        // Silencioso: nunca bloqueia nem exibe erro na montagem.
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [enabled, router]);

  return null;
}
