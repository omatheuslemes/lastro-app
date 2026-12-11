"use client";

import {
  AlertCircle,
  ArrowRight,
  LayoutDashboard,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AllocationCard } from "@/components/overview/allocation-card";
import { TopPositionsCard } from "@/components/overview/top-positions-card";
import { AddAssetDialog } from "@/components/portfolio/add-asset-dialog";
import { QuoteStatusInline } from "@/components/portfolio/quote-status-inline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui-lastro/empty-state";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatBRL } from "@/lib/format";
import type { AllocationTargetsMap } from "@/lib/portfolio/allocation-targets";
import type { PortfolioSnapshot } from "@/lib/portfolio/types";

export function OverviewView({
  snapshot,
  monthDividendsBrl,
  pendingDividendsCount,
  allocationTargets = null,
}: {
  snapshot: PortfolioSnapshot;
  monthDividendsBrl: number;
  pendingDividendsCount: number;
  allocationTargets?: AllocationTargetsMap | null;
}) {
  const [isAddOpen, setIsAddOpen] = useState(false);

  let variableCount = 0;
  let fixedCount = 0;
  for (const group of snapshot.groups) {
    if (group.kind === "variable") {
      variableCount += group.items.length;
    } else {
      fixedCount += group.items.length;
    }
  }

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
            {snapshot.hasVariableAssets ? (
              <QuoteStatusInline
                lastQuoteUpdateAt={snapshot.lastQuoteUpdateAt}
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
            onClick={() => setIsAddOpen(true)}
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

      {isPortfolioEmpty ? (
        <Card>
          <EmptyState
            icon={LayoutDashboard}
            title="Seu patrimônio começa aqui"
            description="Cadastre seu primeiro ativo de Renda Variável ou Renda Fixa para acompanhar alocação, rentabilidade e proventos."
          >
            <Button
              type="button"
              onClick={() => setIsAddOpen(true)}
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

          {/* Grid de KPIs Secundários (3 cards) */}
          <section
            aria-label="Indicadores secundários"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4"
          >
            <Card className="gap-1.5 px-4 py-4 md:px-5 md:py-5">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Total Investido
              </p>
              <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
                <Money value={snapshot.totalInvestedBrl} />
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Custo base em BRL
              </p>
            </Card>

            <Card className="gap-1.5 px-4 py-4 md:px-5 md:py-5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-medium text-muted-foreground">
                  Proventos no Mês
                </p>
                {pendingDividendsCount > 0 && (
                  <Link href="/proventos" prefetch={true}>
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
              <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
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
                <ArrowRight className="size-3" />
              </Link>
            </Card>

            <Card className="col-span-2 gap-1.5 px-4 py-4 sm:col-span-1 md:px-5 md:py-5">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Ativos em Custódia
              </p>
              <p className="truncate text-xl font-semibold tracking-tight md:text-2xl font-numeric">
                {snapshot.totalAssetsCount}
              </p>
              <p className="truncate text-xs text-muted-foreground font-numeric">
                {variableCount} RV · {fixedCount} RF
              </p>
            </Card>
          </section>

          {/* Alocação + Maiores Posições */}
          <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              <AllocationCard
                groups={snapshot.groups}
                allocationTargets={allocationTargets}
              />
            </div>
            <div className="min-w-0">
              <TopPositionsCard snapshot={snapshot} />
            </div>
          </div>
        </>
      )}

      <AddAssetDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
    </div>
  );
}
