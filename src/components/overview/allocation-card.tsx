"use client";

import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatPercent } from "@/lib/format";
import {
  type AllocationTargetsMap,
  type StrategyGapRow,
  calculateStrategyGap,
  getAllocationPresetLabel,
  resolveMatchingPresetId,
} from "@/lib/portfolio/allocation-targets";
import type {
  PortfolioClassKey,
  PortfolioSnapshot,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type { AllocationPresetId } from "@/types/database";

const ppFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

function formatDeviationPp(value: number): string {
  if (!Number.isFinite(value)) return "0,0 p.p.";
  return `${ppFormatter.format(value)} p.p.`;
}

function StrategyGapStatusLine({ row }: { row: StrategyGapRow }) {
  if (row.status === "underweight" && row.missingBrl > 0) {
    return (
      <span className="text-emerald-600 dark:text-emerald-400">
        Falta <Money value={row.missingBrl} />
      </span>
    );
  }

  if (row.status === "empty") {
    return <span className="text-muted-foreground">Meta {row.targetPct}%</span>;
  }

  if (row.status === "overweight") {
    return (
      <span className="text-muted-foreground">
        Acima ({formatDeviationPp(row.deviationPct)})
      </span>
    );
  }

  if (row.status === "outside") {
    return (
      <span className="text-amber-600 dark:text-amber-400">Fora da meta</span>
    );
  }

  return <span className="text-muted-foreground">Na meta</span>;
}

export function AllocationCard({
  snapshot,
  allocationTargets = null,
  allocationPreset = null,
  onQuickAddClass,
}: {
  snapshot: PortfolioSnapshot;
  allocationTargets?: AllocationTargetsMap | null;
  allocationPreset?: AllocationPresetId | null;
  onQuickAddClass?: (assetClass: PortfolioClassKey) => void;
}) {
  if (allocationTargets !== null) {
    const gap = calculateStrategyGap(snapshot, allocationTargets);
    const resolvedPreset =
      allocationPreset ?? resolveMatchingPresetId(allocationTargets);
    const strategyName = getAllocationPresetLabel(resolvedPreset);

    return (
      <Card className="w-full min-w-0 max-w-full gap-4 overflow-hidden p-4 md:p-5">
        {/* Cabeçalho */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight">
            Estratégia · {strategyName}
          </h2>

          <Link
            href="/carteira?aba=metas"
            prefetch={true}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-foreground transition-colors hover:text-emerald-600 dark:hover:text-emerald-400"
          >
            Simular aporte
            <ArrowRight className="size-3.5 shrink-0" />
          </Link>
        </div>

        {/* Lista 100% numérica de todas as classes da estratégia */}
        <div className="w-full min-w-0 max-w-full divide-y overflow-hidden rounded-lg border">
          {gap.rows.map((row) => {
            const hasBalance = row.currentValueBrl > 0;

            const rowContent = (
              <>
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "truncate text-xs font-medium sm:text-sm",
                      hasBalance ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {row.label}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 truncate text-xs",
                      hasBalance
                        ? "text-muted-foreground"
                        : "text-muted-foreground/70",
                    )}
                  >
                    <Money value={row.currentValueBrl} />
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 text-right">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground font-numeric">
                      {formatPercent(row.currentPct, { digits: 1 })} /{" "}
                      {row.targetPct}%
                    </p>
                    <p className="mt-0.5 text-xs font-numeric">
                      <StrategyGapStatusLine row={row} />
                    </p>
                  </div>

                  {hasBalance ? (
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <Plus className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                </div>
              </>
            );

            if (hasBalance) {
              return (
                <Link
                  key={row.assetClass}
                  href={`/carteira?classe=${row.assetClass}`}
                  prefetch={true}
                  className="flex w-full min-w-0 items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
                >
                  {rowContent}
                </Link>
              );
            }

            return (
              <button
                key={row.assetClass}
                type="button"
                onClick={() => onQuickAddClass?.(row.assetClass)}
                className="flex w-full min-w-0 items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
              >
                {rowContent}
              </button>
            );
          })}
        </div>

        {/* Rodapé compacto quando há valor faltante ou Reserva de Emergência excluída */}
        {(gap.totalMissingBrl > 0 || snapshot.emergencyFundBrl > 0) && (
          <div className="min-w-0 space-y-1.5 border-t pt-3 text-xs">
            {gap.totalMissingBrl > 0 && (
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="truncate text-muted-foreground">
                  Para equilibrar sem vender
                </span>
                <span className="shrink-0 font-semibold text-foreground font-numeric">
                  <Money value={gap.totalMissingBrl} />
                </span>
              </div>
            )}
            {snapshot.emergencyFundBrl > 0 && (
              <p className="truncate text-[11px] text-muted-foreground">
                Reserva de Emergência (
                <Money value={snapshot.emergencyFundBrl} />) excluída das metas
              </p>
            )}
          </div>
        )}
      </Card>
    );
  }

  // Sem estratégia definida: 100% numérico + CTA discreto para escolher estratégia
  const sortedGroups = [...snapshot.groups].sort(
    (a, b) => b.allocationPercent - a.allocationPercent,
  );

  return (
    <Card className="w-full min-w-0 max-w-full gap-4 overflow-hidden p-4 md:p-5">
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight">
            Alocação por Classe
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            Toque em uma classe para filtrar na carteira
          </p>
        </div>

        <span className="shrink-0 text-xs text-muted-foreground font-numeric">
          {sortedGroups.length}{" "}
          {sortedGroups.length === 1 ? "classe" : "classes"}
        </span>
      </div>

      <div className="w-full min-w-0 max-w-full divide-y overflow-hidden rounded-lg border">
        {sortedGroups.map((group) => (
          <Link
            key={group.assetClass}
            href={`/carteira?classe=${group.assetClass}`}
            prefetch={true}
            className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors hover:bg-muted/40 sm:gap-3"
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="truncate font-medium text-foreground">
                {group.label}
              </span>
              <span className="shrink-0 text-muted-foreground font-numeric">
                ({group.items.length})
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2 text-right sm:gap-2.5">
              <span className="font-medium text-foreground">
                <Money value={group.totalValueBrl} />
              </span>
              <span className="w-12 text-right text-muted-foreground font-numeric sm:w-14">
                <Percent value={group.allocationPercent} />
              </span>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
            </div>
          </Link>
        ))}
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="truncate text-muted-foreground">
          Defina metas para acompanhar desvios e aportes
        </span>
        <Link
          href="/carteira?aba=metas"
          prefetch={true}
          className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground transition-colors hover:text-emerald-600 dark:hover:text-emerald-400"
        >
          Escolher estratégia
          <ArrowRight className="size-3.5 shrink-0" />
        </Link>
      </div>
    </Card>
  );
}
