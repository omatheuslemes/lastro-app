import { ArrowUpRight, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatPercent } from "@/lib/format";
import type { AllocationTargetsMap } from "@/lib/portfolio/allocation-targets";
import type { PortfolioClassKey, PortfolioGroup } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

const CLASS_BAR_COLORS: Record<PortfolioClassKey, string> = {
  acao_br: "bg-slate-900 dark:bg-zinc-100",
  fii: "bg-emerald-600 dark:bg-emerald-500",
  renda_fixa: "bg-indigo-600 dark:bg-indigo-400",
  stock_us: "bg-sky-600 dark:bg-sky-400",
  etf_us: "bg-cyan-600 dark:bg-cyan-400",
  etf_br: "bg-slate-500 dark:bg-zinc-400",
  bdr: "bg-amber-600 dark:bg-amber-400",
  cripto: "bg-violet-600 dark:bg-violet-400",
};

export function AllocationCard({
  groups,
  allocationTargets = null,
}: {
  groups: PortfolioGroup[];
  allocationTargets?: AllocationTargetsMap | null;
}) {
  const sortedGroups = [...groups].sort(
    (a, b) => b.allocationPercent - a.allocationPercent,
  );
  const hasTargets = allocationTargets !== null;

  return (
    <Card className="w-full min-w-0 max-w-full gap-4 overflow-hidden p-4 md:p-5">
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight">
            Alocação por Classe
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Toque em uma classe para filtrar na carteira
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 text-xs">
          <span className="text-muted-foreground font-numeric">
            {sortedGroups.length}{" "}
            {sortedGroups.length === 1 ? "classe" : "classes"}
          </span>
          {hasTargets && (
            <Link
              href="/carteira?aba=metas"
              prefetch={true}
              className="inline-flex items-center gap-0.5 font-medium text-foreground transition-colors hover:text-gain"
            >
              Aporte
              <ArrowUpRight className="size-3" />
            </Link>
          )}
        </div>
      </div>

      {/* Barra horizontal segmentada pura */}
      <div
        role="img"
        aria-label="Distribuição percentual por classe de ativo"
        className="flex h-2.5 w-full max-w-full gap-px overflow-hidden rounded-sm bg-muted"
      >
        {sortedGroups.map((group) => {
          const width = Math.min(100, Math.max(0, group.allocationPercent));
          if (width <= 0) return null;
          return (
            <div
              key={group.assetClass}
              style={{ width: `${width}%` }}
              title={`${group.label}: ${group.allocationPercent.toFixed(1)}%`}
              className={cn(
                "h-full min-w-0 transition-all",
                CLASS_BAR_COLORS[group.assetClass],
              )}
            />
          );
        })}
      </div>

      {/* Lista alinhada */}
      <div className="w-full min-w-0 max-w-full divide-y overflow-hidden rounded-lg border">
        {sortedGroups.map((group) => {
          const targetPct = hasTargets
            ? (allocationTargets[group.assetClass] ?? 0)
            : null;

          return (
            <Link
              key={group.assetClass}
              href={`/carteira?classe=${group.assetClass}`}
              prefetch={true}
              className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors hover:bg-muted/40 sm:gap-3"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2.5 shrink-0 rounded-xs",
                    CLASS_BAR_COLORS[group.assetClass],
                  )}
                />
                <span className="truncate font-medium text-foreground">
                  {group.label}
                </span>
                <span className="shrink-0 text-muted-foreground font-numeric">
                  ({group.items.length})
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2 text-right sm:gap-2.5">
                {targetPct !== null ? (
                  <div className="flex flex-col items-end sm:flex-row sm:items-center sm:gap-2.5">
                    <span className="font-medium text-foreground">
                      <Money value={group.totalValueBrl} />
                    </span>
                    <span className="text-[11px] text-muted-foreground font-numeric sm:text-xs">
                      {formatPercent(group.allocationPercent, { digits: 1 })} ·
                      meta {targetPct}%
                    </span>
                  </div>
                ) : (
                  <>
                    <span className="font-medium text-foreground">
                      <Money value={group.totalValueBrl} />
                    </span>
                    <span className="w-12 text-right text-muted-foreground font-numeric sm:w-14">
                      <Percent value={group.allocationPercent} />
                    </span>
                  </>
                )}
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
