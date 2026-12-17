"use client";

import {
  AlertCircle,
  ArrowRight,
  LayoutDashboard,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import {
  AllocationCard,
  type QuickAddTickerPayload,
} from "@/components/overview/allocation-card";
import { TopPositionsCard } from "@/components/overview/top-positions-card";
import {
  AddAssetDialog,
  type VariableTransactionPreset,
} from "@/components/portfolio/add-asset-dialog";
import { QuoteStatusInline } from "@/components/portfolio/quote-status-inline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui-lastro/empty-state";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatBRL, formatPercent } from "@/lib/format";
import type { AllocationTargetsMap } from "@/lib/portfolio/allocation-targets";
import {
  buildOwnedByTickerFromSnapshot,
  calculatePlanPatrimonyBrl,
  evaluateAssetPlan,
  FII_100K_DEFAULTS,
} from "@/lib/portfolio/asset-plan";
import type { PlanQuoteEntry } from "@/lib/portfolio/portfolio-service";
import type {
  PortfolioClassKey,
  PortfolioSnapshot,
} from "@/lib/portfolio/types";
import type {
  AllocationPresetId,
  PortfolioPlanItem,
  StrategyMode,
} from "@/types/database";

export function OverviewView({
  snapshot,
  monthDividendsBrl,
  pendingDividendsCount,
  allocationTargets = null,
  allocationPreset = null,
  strategyMode = "classes",
  patrimonyGoalBrl = null,
  assetPlanItems = [],
  planQuotesByTicker = {},
  lastPlanQuoteUpdateAt = null,
}: {
  snapshot: PortfolioSnapshot;
  monthDividendsBrl: number;
  pendingDividendsCount: number;
  allocationTargets?: AllocationTargetsMap | null;
  allocationPreset?: AllocationPresetId | null;
  strategyMode?: StrategyMode;
  patrimonyGoalBrl?: number | null;
  assetPlanItems?: PortfolioPlanItem[];
  planQuotesByTicker?: Record<string, PlanQuoteEntry>;
  lastPlanQuoteUpdateAt?: string | null;
}) {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addDefaultTab, setAddDefaultTab] = useState<"rv" | "rf">("rv");
  const [addVariablePreset, setAddVariablePreset] =
    useState<VariableTransactionPreset | null>(null);

  const assetPlanEvaluation = useMemo(() => {
    if (strategyMode !== "assets" || assetPlanItems.length === 0) {
      return null;
    }
    const ownedByTicker = buildOwnedByTickerFromSnapshot(snapshot);
    const planPatrimonyBrl = calculatePlanPatrimonyBrl(
      assetPlanItems,
      ownedByTicker,
    );
    const effectiveGoal =
      patrimonyGoalBrl && patrimonyGoalBrl > 0
        ? patrimonyGoalBrl
        : FII_100K_DEFAULTS.patrimonyGoalBrl;
    return evaluateAssetPlan(
      assetPlanItems,
      ownedByTicker,
      planQuotesByTicker,
      planPatrimonyBrl,
      effectiveGoal,
    );
  }, [
    assetPlanItems,
    patrimonyGoalBrl,
    planQuotesByTicker,
    snapshot,
    strategyMode,
  ]);

  const effectiveLastQuoteUpdateAt = useMemo(() => {
    if (!snapshot.lastQuoteUpdateAt) return lastPlanQuoteUpdateAt;
    if (!lastPlanQuoteUpdateAt) return snapshot.lastQuoteUpdateAt;
    return Date.parse(lastPlanQuoteUpdateAt) >
      Date.parse(snapshot.lastQuoteUpdateAt)
      ? lastPlanQuoteUpdateAt
      : snapshot.lastQuoteUpdateAt;
  }, [lastPlanQuoteUpdateAt, snapshot.lastQuoteUpdateAt]);

  function openDefaultAddDialog() {
    setAddDefaultTab("rv");
    setAddVariablePreset(null);
    setIsAddOpen(true);
  }

  function handleQuickAddClass(assetClass: PortfolioClassKey) {
    if (assetClass === "renda_fixa") {
      setAddDefaultTab("rf");
      setAddVariablePreset(null);
    } else {
      setAddDefaultTab("rv");
      setAddVariablePreset({ assetClass });
    }
    setIsAddOpen(true);
  }

  function handleQuickAddTicker(payload: QuickAddTickerPayload) {
    setAddDefaultTab("rv");
    setAddVariablePreset({
      assetClass: payload.assetClass,
      ticker: payload.ticker,
      type: "buy",
      unitPrice: payload.unitPrice ?? null,
    });
    setIsAddOpen(true);
  }

  const hasActiveAssetPlan =
    strategyMode === "assets" &&
    assetPlanEvaluation !== null &&
    assetPlanEvaluation.totalCount > 0;

  const isPortfolioEmpty =
    snapshot.totalPatrimonyBrl === 0 && snapshot.totalAssetsCount === 0;

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="hidden text-xl font-semibold tracking-tight md:block">
            Visão Geral
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:mt-1">
            {snapshot.hasVariableAssets || assetPlanItems.length > 0 ? (
              <QuoteStatusInline
                lastQuoteUpdateAt={effectiveLastQuoteUpdateAt}
                isAnyMarketOpen={snapshot.isAnyMarketOpen}
              />
            ) : (
              <span>O retrato consolidado do seu patrimônio.</span>
            )}
            {snapshot.usdBrlRate !== null && (
              <span className="font-numeric">
                · USD/BRL {formatBRL(snapshot.usdBrlRate)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            asChild
            className="flex-1 sm:flex-initial"
          >
            <Link href="/carteira" prefetch={true}>
              Carteira
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
          <Button
            type="button"
            onClick={openDefaultAddDialog}
            className="flex-1 sm:flex-initial"
          >
            <Plus className="size-4" />
            Lançar
          </Button>
        </div>
      </div>

      {/* Alerta discreto caso falte USD/BRL */}
      {snapshot.missingFxRate && (
        <div className="flex items-start gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>
            Cotação do dólar indisponível no momento. Posições em USD aguardam
            atualização cambial para conversão em BRL.
          </span>
        </div>
      )}

      {isPortfolioEmpty && !hasActiveAssetPlan ? (
        <Card>
          <EmptyState
            icon={LayoutDashboard}
            title="Seu patrimônio começa aqui"
            description="Cadastre seu primeiro ativo de Renda Variável ou Renda Fixa para acompanhar alocação, rentabilidade e proventos."
          >
            <Button
              type="button"
              onClick={openDefaultAddDialog}
              className="mt-5"
            >
              <Plus className="size-4" />
              Cadastrar primeiro ativo
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <>
          {/* Bloco Hero de Patrimônio */}
          <Card className="gap-3 p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Patrimônio Total
              </p>
              {snapshot.usdBrlRate !== null && (
                <span className="text-xs text-muted-foreground font-numeric">
                  USD/BRL {formatBRL(snapshot.usdBrlRate)}
                </span>
              )}
            </div>

            <p className="text-3xl font-semibold tracking-tight md:text-4xl">
              <Money value={snapshot.totalPatrimonyBrl} />
            </p>

            {hasActiveAssetPlan && assetPlanEvaluation && (
              <div className="min-w-0 space-y-0.5 text-xs text-muted-foreground font-numeric">
                {assetPlanEvaluation.goalProgress.goalBrl > 0 && (
                  <p className="truncate">
                    Meta{" "}
                    <Money
                      value={assetPlanEvaluation.goalProgress.goalBrl}
                      className="font-medium text-foreground"
                    />
                    {" · "}
                    <span className="font-medium text-foreground">
                      {formatPercent(assetPlanEvaluation.goalProgress.progressPct, {
                        digits: 1,
                      })}
                    </span>
                    {" · Faltam "}
                    <Money
                      value={assetPlanEvaluation.goalProgress.missingBrl}
                      className="font-medium text-foreground"
                    />
                  </p>
                )}
                <p className="truncate">
                  Fase {assetPlanEvaluation.currentPhase} ·{" "}
                  {assetPlanEvaluation.unlockedCount}/
                  {assetPlanEvaluation.totalCount} FIIs liberados
                  {assetPlanEvaluation.nextMilestone && (
                    <>
                      {" · Próx: "}
                      <span className="font-mono font-medium text-foreground">
                        {assetPlanEvaluation.nextMilestone.ticker}
                      </span>
                      {" em "}
                      <Money
                        value={
                          assetPlanEvaluation.nextMilestone.unlockPatrimonyBrl
                        }
                        className="font-medium text-foreground"
                      />
                    </>
                  )}
                </p>
              </div>
            )}

            {snapshot.emergencyFundBrl > 0 && (
              <p className="truncate text-xs text-muted-foreground">
                Reserva:{" "}
                <Money
                  value={snapshot.emergencyFundBrl}
                  className="font-medium text-foreground"
                />
                {" · "}
                Carteira:{" "}
                <Money
                  value={snapshot.strategyPatrimonyBrl}
                  className="font-medium text-foreground"
                />
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Variação do dia:</span>
                <span className="font-medium">
                  <Money value={snapshot.totalDayChangeBrl} signed tone />
                </span>
                <span>
                  (<Percent value={snapshot.totalDayChangePercent} signed tone />)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Ganho acumulado:</span>
                <span className="font-medium">
                  <Money value={snapshot.totalGainBrl} signed tone />
                </span>
                <span>
                  (<Percent value={snapshot.totalGainPercent} signed tone />)
                </span>
              </div>
            </div>
          </Card>

          {/* Grid de KPIs Secundários (2 cards lado a lado) */}
          <section
            aria-label="Indicadores secundários"
            className="grid grid-cols-2 gap-3 sm:gap-4"
          >
            <Card className="min-w-0 gap-1 px-3.5 py-3.5 sm:gap-1.5 sm:px-4 sm:py-4 md:px-5 md:py-5">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Total Investido
              </p>
              <p className="truncate text-lg font-semibold tracking-tight sm:text-xl md:text-2xl">
                <Money value={snapshot.totalInvestedBrl} />
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Custo base em BRL
              </p>
            </Card>

            <Card className="min-w-0 gap-1 px-3.5 py-3.5 sm:gap-1.5 sm:px-4 sm:py-4 md:px-5 md:py-5">
              <div className="flex min-w-0 items-center justify-between gap-1.5">
                <p className="truncate text-xs font-medium text-muted-foreground">
                  Proventos no Mês
                </p>
                {pendingDividendsCount > 0 && (
                  <Link href="/proventos" prefetch={true} className="shrink-0">
                    <Badge
                      variant="outline"
                      className="h-4 border-gain/40 px-1.5 text-[10px] text-gain hover:bg-gain/10 font-numeric"
                    >
                      {pendingDividendsCount}{" "}
                      {pendingDividendsCount === 1 ? "pendente" : "pendentes"}
                    </Badge>
                  </Link>
                )}
              </div>
              <p className="truncate text-lg font-semibold tracking-tight sm:text-xl md:text-2xl">
                <Money
                  value={monthDividendsBrl}
                  className={monthDividendsBrl > 0 ? "text-gain" : undefined}
                />
              </p>
              <Link
                href="/proventos"
                prefetch={true}
                className="inline-flex items-center gap-1 truncate text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                Ver proventos
                <ArrowRight className="size-3 shrink-0" />
              </Link>
            </Card>
          </section>

          {/* Estratégia Ativa / Alocação + Maiores Posições */}
          <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              <AllocationCard
                snapshot={snapshot}
                allocationTargets={allocationTargets}
                allocationPreset={allocationPreset}
                strategyMode={strategyMode}
                assetPlanEvaluation={assetPlanEvaluation}
                onQuickAddClass={handleQuickAddClass}
                onQuickAddTicker={handleQuickAddTicker}
              />
            </div>
            {snapshot.totalAssetsCount > 0 && (
              <div className="min-w-0">
                <TopPositionsCard snapshot={snapshot} />
              </div>
            )}
          </div>
        </>
      )}

      <AddAssetDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        defaultTab={addDefaultTab}
        variablePreset={addVariablePreset}
      />
    </div>
  );
}
