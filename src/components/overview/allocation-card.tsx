"use client";

import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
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
import type { AssetPlanEvaluation } from "@/lib/portfolio/asset-plan";
import type {
  PortfolioClassKey,
  PortfolioSnapshot,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type {
  AllocationPresetId,
  AssetClass,
  StrategyMode,
} from "@/types/database";

export interface QuickAddTickerPayload {
  ticker: string;
  assetClass: AssetClass;
  unitPrice: number | null;
}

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
  strategyMode = "classes",
  patrimonyGoalBrl = null,
  assetPlanEvaluation = null,
  onQuickAddClass,
  onQuickAddTicker,
}: {
  snapshot: PortfolioSnapshot;
  allocationTargets?: AllocationTargetsMap | null;
  allocationPreset?: AllocationPresetId | null;
  strategyMode?: StrategyMode;
  patrimonyGoalBrl?: number | null;
  assetPlanEvaluation?: AssetPlanEvaluation | null;
  onQuickAddClass?: (assetClass: PortfolioClassKey) => void;
  onQuickAddTicker?: (payload: QuickAddTickerPayload) => void;
}) {
  const hasClassPatrimonyGoal =
    typeof patrimonyGoalBrl === "number" &&
    Number.isFinite(patrimonyGoalBrl) &&
    patrimonyGoalBrl > 0;
  const classGoalProgressPct = hasClassPatrimonyGoal
    ? Math.min(
        100,
        Math.max(0, (snapshot.strategyPatrimonyBrl / patrimonyGoalBrl) * 100),
      )
    : 0;
  if (
    strategyMode === "assets" &&
    assetPlanEvaluation !== null &&
    assetPlanEvaluation.totalCount > 0
  ) {
    const unlockedItems = assetPlanEvaluation.items.filter(
      (item) => item.unlocked,
    );

    return (
      <Card className="w-full min-w-0 max-w-full gap-4 overflow-hidden p-4 md:p-5">
        {/* Cabeçalho */}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight font-numeric">
              Trilha FIIs · Fase {assetPlanEvaluation.currentPhase} (
              {assetPlanEvaluation.unlockedCount}/
              {assetPlanEvaluation.totalCount})
            </h2>

            <Link
              href="/carteira?aba=metas"
              prefetch={true}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-foreground transition-colors hover:text-emerald-600 dark:hover:text-emerald-400"
            >
              Piloto Dia 10
              <ArrowRight className="size-3.5 shrink-0" />
            </Link>
          </div>

          {assetPlanEvaluation.goalProgress.goalBrl > 0 && (
            <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
              Meta{" "}
              <Money
                value={assetPlanEvaluation.goalProgress.goalBrl}
                compact
                className="font-medium text-foreground"
              />
              {" · "}
              <span className="font-medium text-foreground">
                {formatPercent(assetPlanEvaluation.goalProgress.progressPct, {
                  digits: 1,
                })}
              </span>
            </p>
          )}
        </div>

        {/* Resumo Macro (2 células numéricas lado a lado, sem barra) */}
        <div className="grid w-full min-w-0 grid-cols-2 gap-2">
          <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2">
            <p className="truncate text-[11px] text-muted-foreground">Papel</p>
            <p className="truncate text-xs font-semibold text-foreground font-numeric sm:text-sm">
              {formatPercent(assetPlanEvaluation.macroSummary.papel.currentPct, {
                digits: 1,
              })}{" "}
              <span className="font-normal text-muted-foreground">
                / {assetPlanEvaluation.macroSummary.papel.targetPct}%
              </span>
            </p>
          </div>
          <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2">
            <p className="truncate text-[11px] text-muted-foreground">Tijolo</p>
            <p className="truncate text-xs font-semibold text-foreground font-numeric sm:text-sm">
              {formatPercent(assetPlanEvaluation.macroSummary.tijolo.currentPct, {
                digits: 1,
              })}{" "}
              <span className="font-normal text-muted-foreground">
                / {assetPlanEvaluation.macroSummary.tijolo.targetPct}%
              </span>
            </p>
          </div>
        </div>

        {/* Lista dos FIIs liberados na Fase Atual (mesmo com 0 cotas no Mês 1) */}
        <div className="w-full min-w-0 max-w-full divide-y overflow-hidden rounded-lg border">
          {unlockedItems.map((item) => {
            const hasQty = item.currentQty > 0;
            const pvpLabel =
              item.currentPvp !== null
                ? `P/VP ${item.currentPvp.toFixed(2).replace(".", ",")}`
                : "P/VP —";

            const rowBody = (
              <>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-foreground sm:text-sm">
                      {item.ticker}
                    </span>
                    {item.status === "frozen" && (
                      <Badge
                        variant="outline"
                        className="h-4 shrink-0 px-1.5 text-[10px] text-muted-foreground"
                      >
                        Congelado
                      </Badge>
                    )}
                    {item.isOverPvpCap && item.status !== "frozen" && (
                      <Badge
                        variant="outline"
                        className="h-4 shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                      >
                        Teto
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {item.subsegment ?? "FII"} ·{" "}
                    {hasQty ? <Money value={item.currentValueBrl} /> : "0 cotas"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 text-right">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground font-numeric">
                      {formatPercent(item.currentPct, { digits: 1 })} /{" "}
                      {formatPercent(item.effectiveTargetPct, { digits: 0 })}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground font-numeric">
                      {pvpLabel}
                    </p>
                  </div>

                  {hasQty ? (
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <Plus className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                </div>
              </>
            );

            if (hasQty) {
              return (
                <Link
                  key={item.id}
                  href={`/carteira?classe=${item.asset_class}`}
                  prefetch={true}
                  className="flex w-full min-w-0 items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
                >
                  {rowBody}
                </Link>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onQuickAddTicker?.({
                    ticker: item.ticker,
                    assetClass: item.asset_class,
                    unitPrice: item.livePriceBrl,
                  })
                }
                className="flex w-full min-w-0 items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
              >
                {rowBody}
              </button>
            );
          })}
        </div>

        {/* Rodapé de próximo gatilho (sem truncamento de valores monetários) */}
        <div className="min-w-0 border-t pt-3 text-xs text-muted-foreground">
          {assetPlanEvaluation.nextMilestone ? (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span>
                Próx:{" "}
                <span className="font-mono font-semibold text-foreground">
                  {assetPlanEvaluation.nextMilestone.ticker}
                </span>
              </span>
              <span className="text-right font-numeric">
                aos{" "}
                <Money
                  value={assetPlanEvaluation.nextMilestone.unlockPatrimonyBrl}
                  compact
                  className="font-medium text-foreground"
                />
                {assetPlanEvaluation.planPatrimonyBrl > 0 && (
                  <>
                    {" · faltam "}
                    <Money
                      value={
                        assetPlanEvaluation.nextMilestone.missingToUnlockBrl
                      }
                      compact
                      className="font-medium text-foreground"
                    />
                  </>
                )}
              </span>
            </div>
          ) : (
            <p>
              Todos os {assetPlanEvaluation.totalCount} ativos da trilha estão
              liberados.
            </p>
          )}
        </div>
      </Card>
    );
  }

  if (allocationTargets !== null) {
    const gap = calculateStrategyGap(snapshot, allocationTargets);
    const resolvedPreset =
      allocationPreset ?? resolveMatchingPresetId(allocationTargets);
    const strategyName = getAllocationPresetLabel(resolvedPreset);

    return (
      <Card className="w-full min-w-0 max-w-full gap-4 overflow-hidden p-4 md:p-5">
        {/* Cabeçalho */}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight">
              Estratégia · {strategyName}
            </h2>

            <Link
              href="/carteira?aba=metas"
              prefetch={true}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-foreground transition-colors hover:text-emerald-600 dark:hover:text-emerald-400"
            >
              Simular aporte
              <ArrowRight className="size-3.5 shrink-0" />
            </Link>
          </div>

          {hasClassPatrimonyGoal && (
            <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
              Meta{" "}
              <Money
                value={patrimonyGoalBrl}
                compact
                className="font-medium text-foreground"
              />
              {" · "}
              <span className="font-medium text-foreground">
                {formatPercent(classGoalProgressPct, { digits: 1 })}
              </span>
            </p>
          )}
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
          {hasClassPatrimonyGoal ? (
            <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
              Meta{" "}
              <Money
                value={patrimonyGoalBrl}
                compact
                className="font-medium text-foreground"
              />
              {" · "}
              <span className="font-medium text-foreground">
                {formatPercent(classGoalProgressPct, { digits: 1 })}
              </span>
            </p>
          ) : (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              Toque em uma classe para filtrar na carteira
            </p>
          )}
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
