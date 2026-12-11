"use client";

import { Clock, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";

const subscribeNoop = () => () => {};
const COOLDOWN_MS = 60_000;

interface RefreshQuotesResponse {
  updatedCount?: number;
  fromCacheCount?: number;
  staleSymbols?: string[];
  lastManualSync?: string;
  cooldownRemainingSeconds?: number;
  error?: string;
}

function formatQuoteStatusLabel(
  lastQuoteUpdateAt: string | null,
  isAnyMarketOpen: boolean,
  mounted: boolean,
): string {
  if (!lastQuoteUpdateAt) {
    return isAnyMarketOpen ? "Aguardando cotações" : "Mercado fechado · cache";
  }

  if (!mounted) {
    return isAnyMarketOpen ? "Cotações sincronizadas" : "Mercado fechado · cache";
  }

  if (!isAnyMarketOpen) {
    return "Mercado fechado · cache";
  }

  const updatedMs = Date.parse(lastQuoteUpdateAt);
  if (Number.isNaN(updatedMs)) {
    return "Cotações em cache";
  }

  const diffMin = Math.max(0, Math.floor((Date.now() - updatedMs) / 60_000));
  if (diffMin < 1) return "Atualizado agora";
  if (diffMin < 60) return `Atualizado há ${diffMin} min`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Atualizado há ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  return `Atualizado há ${diffDays} d`;
}

export function QuoteStatusInline({
  lastQuoteUpdateAt,
  isAnyMarketOpen,
}: {
  lastQuoteUpdateAt: string | null;
  isAnyMarketOpen: boolean;
}) {
  const router = useRouter();
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [isRefreshing, setIsRefreshing] = useState(false);
  const cooldownUntilRef = useRef<number>(0);

  const statusLabel = formatQuoteStatusLabel(
    lastQuoteUpdateAt,
    isAnyMarketOpen,
    mounted,
  );

  async function handleManualRefresh() {
    if (isRefreshing) return;

    const nowMs = Date.now();
    if (cooldownUntilRef.current > nowMs) {
      const remaining = Math.max(
        1,
        Math.ceil((cooldownUntilRef.current - nowMs) / 1000),
      );
      toast.warning(`Aguarde ${remaining}s antes de atualizar novamente.`);
      return;
    }

    setIsRefreshing(true);
    try {
      const res = await fetch("/api/quotes/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });

      const data = (await res.json().catch(() => ({}))) as RefreshQuotesResponse;

      if (res.status === 429) {
        const seconds = data.cooldownRemainingSeconds ?? 60;
        cooldownUntilRef.current = Date.now() + seconds * 1000;
        toast.warning(`Aguarde ${seconds}s antes de atualizar novamente.`);
        return;
      }

      if (!res.ok) {
        toast.error(data.error ?? "Não foi possível atualizar as cotações.");
        return;
      }

      cooldownUntilRef.current = Date.now() + COOLDOWN_MS;
      router.refresh();

      const updatedCount = data.updatedCount ?? 0;
      const fromCacheCount = data.fromCacheCount ?? 0;
      const staleCount = data.staleSymbols?.length ?? 0;

      if (updatedCount > 0) {
        const label =
          updatedCount === 1
            ? "1 cotação atualizada"
            : `${updatedCount} cotações atualizadas`;
        if (staleCount > 0) {
          toast.warning(
            `${label} (${staleCount} ${staleCount === 1 ? "mantida" : "mantidas"} do cache).`,
          );
        } else {
          toast.success(`${label}.`);
        }
        return;
      }

      if (fromCacheCount > 0) {
        toast.info(
          staleCount > 0
            ? "Provedor indisponível: cotações mantidas do cache."
            : "Cotações já estão atualizadas.",
        );
        return;
      }

      toast.info("Cotações verificadas.");
    } catch {
      toast.error("Falha de conexão ao atualizar cotações.");
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Clock className="size-3.5 shrink-0" />
      <span>{statusLabel}</span>
      <button
        type="button"
        onClick={() => void handleManualRefresh()}
        disabled={isRefreshing}
        aria-label="Atualizar cotações"
        title="Atualizar cotações"
        className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60"
      >
        <RefreshCw className={cn("size-3.5", isRefreshing && "animate-spin")} />
      </button>
    </span>
  );
}
