"use client";

import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  ChevronRight,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { updateStrategyPlanSettings } from "@/app/actions/asset-plan";
import {
  AddAssetDialog,
  type VariableTransactionPreset,
} from "@/components/portfolio/add-asset-dialog";
import { AllocationPlanView } from "@/components/portfolio/allocation-plan-view";
import {
  AssetPlanView,
  type LaunchDay10OrderPayload,
} from "@/components/portfolio/asset-plan-view";
import { AssetDetailDialog } from "@/components/portfolio/asset-detail-dialog";
import { FixedIncomeActionsDialog } from "@/components/portfolio/fixed-income-actions-dialog";
import { QuoteStatusInline } from "@/components/portfolio/quote-status-inline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui-lastro/empty-state";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatBRL, formatPercent, formatQuantity } from "@/lib/format";
import type { AllocationTargetsMap } from "@/lib/portfolio/allocation-targets";
import type { PlanQuoteEntry } from "@/lib/portfolio/portfolio-service";
import type { NormalizedChecklistState } from "@/lib/portfolio/ritual-checklist";
import type {
  FixedIncomePosition,
  PortfolioClassKey,
  PortfolioSnapshot,
  VariableAssetPosition,
} from "@/lib/portfolio/types";
import { formatFixedIncomeRate } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type {
  AllocationPresetId,
  PortfolioPlanItem,
  StrategyMode,
  TransactionType,
} from "@/types/database";

export type PortfolioSectionTab = "posicoes" | "metas";

export function PortfolioView({
  snapshot,
  initialFilter = "all",
  initialTab = "posicoes",
  initialAllocationPreset = null,
  initialAllocationTargets = null,
  initialStrategyMode = "classes",
  assetPlanItems = [],
  planQuotesByTicker = {},
  patrimonyGoalBrl = null,
  monthlyContributionBrl = null,
  cashCarryoverBrl = 0,
  monthConfirmedDividendsBrl = 0,
  lastPlanQuoteUpdateAt = null,
  initialChecklistState,
  currentMonthBrazilStockSalesBrl = 0,
  todayIso,
}: {
  snapshot: PortfolioSnapshot;
  initialFilter?: "all" | PortfolioClassKey;
  initialTab?: PortfolioSectionTab;
  initialAllocationPreset?: AllocationPresetId | null;
  initialAllocationTargets?: AllocationTargetsMap | null;
  initialStrategyMode?: StrategyMode;
  assetPlanItems?: PortfolioPlanItem[];
  planQuotesByTicker?: Record<string, PlanQuoteEntry>;
  patrimonyGoalBrl?: number | null;
  monthlyContributionBrl?: number | null;
  cashCarryoverBrl?: number;
  monthConfirmedDividendsBrl?: number;
  lastPlanQuoteUpdateAt?: string | null;
  initialChecklistState?: NormalizedChecklistState;
  currentMonthBrazilStockSalesBrl?: number;
  todayIso?: string;
}) {
  const [activeTab, setActiveTab] = useState<PortfolioSectionTab>(initialTab);
  const [strategyMode, setStrategyMode] =
    useState<StrategyMode>(initialStrategyMode);
  const [selectedFilter, setSelectedFilter] = useState<"all" | PortfolioClassKey>(
    initialFilter,
  );

  // Controle de modais
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addDefaultTab, setAddDefaultTab] = useState<"rv" | "rf">("rv");
  const [variablePreset, setVariablePreset] =
    useState<VariableTransactionPreset | null>(null);
  const [editingFixedIncome, setEditingFixedIncome] =
    useState<FixedIncomePosition | null>(null);

  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [selectedFixedId, setSelectedFixedId] = useState<string | null>(null);

  // Busca sempre a versão mais recente do snapshot após router.refresh().
  const detailAsset = useMemo<VariableAssetPosition | null>(() => {
    if (!detailAssetId) return null;
    for (const group of snapshot.groups) {
      if (group.kind !== "variable") continue;
      const found = group.items.find((item) => item.id === detailAssetId);
      if (found) return found;
    }
    return null;
  }, [detailAssetId, snapshot.groups]);

  const selectedFixedAsset = useMemo<FixedIncomePosition | null>(() => {
    if (!selectedFixedId) return null;
    for (const group of snapshot.groups) {
      if (group.kind !== "fixed_income") continue;
      const found = group.items.find((item) => item.id === selectedFixedId);
      if (found) return found;
    }
    return null;
  }, [selectedFixedId, snapshot.groups]);

  const filterOptions = useMemo(() => {
    return snapshot.groups.map((group) => ({
      key: group.assetClass,
      label: group.label,
      count: group.items.length,
    }));
  }, [snapshot.groups]);

  const activeFilter =
    selectedFilter === "all" ||
    snapshot.groups.some((g) => g.assetClass === selectedFilter)
      ? selectedFilter
      : "all";

  const visibleGroups = useMemo(() => {
    if (activeFilter === "all") return snapshot.groups;
    return snapshot.groups.filter((g) => g.assetClass === activeFilter);
  }, [activeFilter, snapshot.groups]);

  function openNewLaunch(tab: "rv" | "rf" = "rv") {
    setEditingFixedIncome(null);
    setVariablePreset(null);
    setAddDefaultTab(tab);
    setIsAddOpen(true);
  }

  function handleLaunchForClass(classKey: PortfolioClassKey) {
    setDetailAssetId(null);
    setSelectedFixedId(null);
    setEditingFixedIncome(null);
    if (classKey === "renda_fixa") {
      setVariablePreset(null);
      setAddDefaultTab("rf");
    } else {
      setAddDefaultTab("rv");
      setVariablePreset({
        assetClass: classKey,
        type: "buy",
      });
    }
    setIsAddOpen(true);
  }

  function handleLaunchOrder(order: LaunchDay10OrderPayload) {
    setDetailAssetId(null);
    setSelectedFixedId(null);
    setEditingFixedIncome(null);
    setAddDefaultTab("rv");
    setVariablePreset({
      assetClass: order.assetClass,
      ticker: order.ticker,
      type: "buy",
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      currency: "BRL",
    });
    setIsAddOpen(true);
  }

  async function handleStrategyModeChange(nextMode: StrategyMode) {
    if (nextMode === strategyMode) return;
    setStrategyMode(nextMode);
    try {
      const res = await updateStrategyPlanSettings({ strategyMode: nextMode });
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível alterar o modo.");
      }
    } catch {
      toast.error("Erro de conexão ao salvar modo da estratégia.");
    }
  }

  const effectiveLastQuoteUpdateAt = useMemo(() => {
    if (!snapshot.lastQuoteUpdateAt) return lastPlanQuoteUpdateAt;
    if (!lastPlanQuoteUpdateAt) return snapshot.lastQuoteUpdateAt;
    return Date.parse(lastPlanQuoteUpdateAt) >
      Date.parse(snapshot.lastQuoteUpdateAt)
      ? lastPlanQuoteUpdateAt
      : snapshot.lastQuoteUpdateAt;
  }, [lastPlanQuoteUpdateAt, snapshot.lastQuoteUpdateAt]);

  function handleSectionChange(nextTab: PortfolioSectionTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "metas") {
        url.searchParams.set("aba", "metas");
      } else {
        url.searchParams.delete("aba");
      }
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    }
  }

  function handleQuickTrade(asset: VariableAssetPosition, type: TransactionType) {
    setDetailAssetId(null);
    setEditingFixedIncome(null);
    setAddDefaultTab("rv");
    setVariablePreset({
      assetClass: asset.assetClass,
      ticker: asset.ticker,
      name: asset.name,
      type,
      unitPrice: asset.currentPrice,
      heldQuantity: asset.quantity,
      currency: asset.currency,
      lockAsset: true,
    });
    setIsAddOpen(true);
  }

  function handleEditFixedIncome(asset: FixedIncomePosition) {
    setSelectedFixedId(null);
    setVariablePreset(null);
    setEditingFixedIncome(asset);
    setAddDefaultTab("rf");
    setIsAddOpen(true);
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Cabeçalho da página */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="hidden text-xl font-semibold tracking-tight md:block">
            Carteira
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:mt-1">
            {snapshot.hasVariableAssets || assetPlanItems.length > 0 ? (
              <QuoteStatusInline
                lastQuoteUpdateAt={effectiveLastQuoteUpdateAt}
                isAnyMarketOpen={snapshot.isAnyMarketOpen}
              />
            ) : (
              <span>Renda variável e renda fixa em um só lugar.</span>
            )}
            {snapshot.usdBrlRate !== null && (
              <span className="font-numeric">
                · USD {formatBRL(snapshot.usdBrlRate)}
              </span>
            )}
          </div>
        </div>

        <Button
          type="button"
          onClick={() => openNewLaunch("rv")}
          className="w-full shrink-0 sm:w-auto"
        >
          <Plus className="size-4" />
          Novo lançamento
        </Button>
      </div>

      {/* Alerta discreto caso falte taxa USD/BRL */}
      {snapshot.missingFxRate && (
        <div className="flex items-start gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>
            Cotação do dólar indisponível no momento. Ativos em USD aparecem na
            moeda original sem conversão para BRL.
          </span>
        </div>
      )}

      {/* Aviso preventivo da faixa de isenção de R$ 20k em Ações BR */}
      {currentMonthBrazilStockSalesBrl > 15_000 && (
        <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:text-amber-300">
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">
              Vendas de Ações BR neste mês:{" "}
              <Money
                value={currentMonthBrazilStockSalesBrl}
                className="font-semibold text-foreground"
              />
              .{" "}
              {currentMonthBrazilStockSalesBrl > 20_000
                ? "Acima do limite mensal de isenção de R$ 20.000 (alíquota de 15% sobre lucro líquido)."
                : "Atenção ao limite mensal de isenção de R$ 20.000."}
            </span>
          </div>
          <Link
            href="/configuracoes/fiscal"
            className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
          >
            Ver Radar DARF
          </Link>
        </div>
      )}

      {/* Seletor segmentado interno: Posições | Metas & Aporte */}
      <div
        role="tablist"
        aria-label="Visualização da carteira"
        className="grid w-full min-w-0 grid-cols-2 rounded-lg border bg-muted p-0.5 sm:inline-grid sm:w-auto sm:min-w-[280px]"
      >
        {(
          [
            { key: "posicoes", label: "Posições" },
            { key: "metas", label: "Metas & Aporte" },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSectionChange(tab.key)}
              className={cn(
                "h-8 min-w-0 truncate rounded-md px-3 text-xs font-medium transition-colors sm:text-sm",
                isSelected
                  ? "border border-border bg-card text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "metas" ? (
        <div className="w-full min-w-0 max-w-full space-y-4">
          {/* Seletor limpo de modo da estratégia: Por Classe | Por Ativo (Trilha) */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Modo da estratégia"
              className="grid w-full min-w-0 grid-cols-2 rounded-lg border bg-muted p-0.5 sm:inline-grid sm:w-auto sm:min-w-[300px]"
            >
              {(
                [
                  { key: "classes", label: "Por Classe" },
                  { key: "assets", label: "Por Ativo (Trilha)" },
                ] as const
              ).map((modeOption) => {
                const isSelected = strategyMode === modeOption.key;
                return (
                  <button
                    key={modeOption.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => void handleStrategyModeChange(modeOption.key)}
                    className={cn(
                      "h-8 min-w-0 truncate rounded-md px-3 text-xs font-medium transition-colors sm:text-sm",
                      isSelected
                        ? "border border-border bg-card text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {modeOption.label}
                  </button>
                );
              })}
            </div>
          </div>

          {strategyMode === "assets" ? (
            <AssetPlanView
              snapshot={snapshot}
              items={assetPlanItems}
              quotesByTicker={planQuotesByTicker}
              patrimonyGoalBrl={patrimonyGoalBrl}
              monthlyContributionBrl={monthlyContributionBrl}
              cashCarryoverBrl={cashCarryoverBrl}
              monthConfirmedDividendsBrl={monthConfirmedDividendsBrl}
              initialChecklistState={initialChecklistState}
              todayIso={todayIso}
              onLaunchOrder={handleLaunchOrder}
            />
          ) : (
            <AllocationPlanView
              snapshot={snapshot}
              initialPreset={initialAllocationPreset}
              initialTargets={initialAllocationTargets}
              onLaunchClass={handleLaunchForClass}
            />
          )}
        </div>
      ) : snapshot.totalAssetsCount === 0 ? (
        <Card>
          <EmptyState
            icon={Briefcase}
            title="Sua carteira ainda está vazia"
            description="Cadastre seu primeiro ativo de Renda Variável ou Renda Fixa em segundos."
          >
            <Button
              type="button"
              onClick={() => openNewLaunch("rv")}
              className="mt-5"
            >
              <Plus className="size-4" />
              Novo lançamento
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <>
          {/* Resumo compacto no topo (3 métricas em font-numeric) */}
          <section
            aria-label="Resumo da carteira"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4"
          >
            <Card className="col-span-2 gap-1 px-4 py-3.5 sm:col-span-1 md:px-5 md:py-4">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Patrimônio na Carteira
              </p>
              <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
                <Money value={snapshot.totalPatrimonyBrl} />
              </p>
              {snapshot.totalDayChangeBrl !== 0 && (
                <p className="truncate text-xs text-muted-foreground">
                  Dia:{" "}
                  <Money value={snapshot.totalDayChangeBrl} signed tone />{" "}
                  (<Percent value={snapshot.totalDayChangePercent} signed tone />)
                </p>
              )}
            </Card>

            <Card className="gap-1 px-4 py-3.5 md:px-5 md:py-4">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Custo Total
              </p>
              <p className="truncate text-lg font-semibold tracking-tight md:text-2xl">
                <Money value={snapshot.totalInvestedBrl} />
              </p>
              <p className="truncate text-xs text-muted-foreground font-numeric">
                {snapshot.totalAssetsCount}{" "}
                {snapshot.totalAssetsCount === 1 ? "ativo" : "ativos"}
              </p>
            </Card>

            <Card className="gap-1 px-4 py-3.5 md:px-5 md:py-4">
              <p className="truncate text-xs font-medium text-muted-foreground">
                Resultado Total
              </p>
              <p className="truncate text-lg font-semibold tracking-tight md:text-2xl">
                <Money value={snapshot.totalGainBrl} signed tone />
              </p>
              <p className="truncate text-xs">
                <Percent value={snapshot.totalGainPercent} signed tone />
              </p>
            </Card>
          </section>

          {/* Filtro rápido por classe */}
          {filterOptions.length > 1 && (
            <div
              role="tablist"
              aria-label="Filtrar por classe de ativo"
              className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeFilter === "all"}
                onClick={() => setSelectedFilter("all")}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                  activeFilter === "all"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                <span>Todos</span>
                <span className="font-numeric opacity-75">
                  {snapshot.totalAssetsCount}
                </span>
              </button>

              {filterOptions.map((opt) => {
                const active = activeFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedFilter(opt.key)}
                    className={cn(
                      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className="font-numeric opacity-75">{opt.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Lista agrupada por classe */}
          <div className="min-w-0 space-y-6">
            {visibleGroups.map((group) => (
              <section key={group.assetClass} className="min-w-0 space-y-2.5">
                {/* Cabeçalho do grupo */}
                <div className="flex min-w-0 items-baseline justify-between gap-3 px-0.5">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <h2 className="truncate text-sm font-semibold tracking-tight">
                      {group.label}
                    </h2>
                    <span className="shrink-0 text-xs text-muted-foreground font-numeric">
                      {group.items.length}{" "}
                      {group.items.length === 1 ? "posição" : "posições"}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-baseline gap-2 text-xs">
                    <span className="font-semibold text-foreground">
                      <Money value={group.totalValueBrl} />
                    </span>
                    <span className="text-muted-foreground font-numeric">
                      <Percent value={group.allocationPercent} />
                    </span>
                  </div>
                </div>

                {group.kind === "variable" ? (
                  <Card className="gap-0 overflow-hidden py-0">
                    {/* Desktop: tabela alinhada */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                            <th className="px-4 py-2.5 font-medium">Ativo</th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Qtd
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Preço Médio
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Cotação
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Total
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Resultado
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {group.items.map((item) => {
                            const isUsd = item.currency === "USD";
                            return (
                              <tr
                                key={item.id}
                                onClick={() => setDetailAssetId(item.id)}
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setDetailAssetId(item.id);
                                  }
                                }}
                                className="cursor-pointer transition-colors hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none"
                              >
                                <td className="max-w-[230px] px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-semibold tracking-tight">
                                      {item.ticker}
                                    </span>
                                    {isUsd && (
                                      <Badge
                                        variant="outline"
                                        className="h-4 px-1.5 text-[10px]"
                                      >
                                        USD
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                    {item.name ?? "—"}
                                  </p>
                                </td>

                                <td className="px-4 py-3 text-right font-numeric">
                                  {formatQuantity(item.quantity)}
                                </td>

                                <td className="px-4 py-3 text-right">
                                  <Money
                                    value={item.averagePrice}
                                    currency={item.currency}
                                  />
                                </td>

                                <td className="px-4 py-3 text-right">
                                  {item.isQuoteMissing ? (
                                    <span className="text-xs text-muted-foreground">
                                      Sem cotação
                                    </span>
                                  ) : (
                                    <div>
                                      <p>
                                        <Money
                                          value={item.currentPrice}
                                          currency={item.currency}
                                        />
                                      </p>
                                      {item.changePercent !== null && (
                                        <p className="text-xs">
                                          <Percent
                                            value={item.changePercent}
                                            signed
                                            tone
                                          />
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="px-4 py-3 text-right">
                                  <p className="font-medium">
                                    {isUsd && snapshot.missingFxRate ? (
                                      <Money
                                        value={item.currentValueNative}
                                        currency="USD"
                                      />
                                    ) : (
                                      <Money value={item.currentValueBrl} />
                                    )}
                                  </p>
                                  {isUsd && !snapshot.missingFxRate && (
                                    <p className="text-xs text-muted-foreground">
                                      <Money
                                        value={item.currentValueNative}
                                        currency="USD"
                                      />
                                    </p>
                                  )}
                                </td>

                                <td className="px-4 py-3 text-right">
                                  <p className="font-medium">
                                    {isUsd && snapshot.missingFxRate ? (
                                      <Money
                                        value={item.gainNative}
                                        currency="USD"
                                        signed
                                        tone
                                      />
                                    ) : (
                                      <Money
                                        value={item.gainBrl}
                                        signed
                                        tone
                                      />
                                    )}
                                  </p>
                                  <p className="text-xs">
                                    <Percent
                                      value={item.gainPercent}
                                      signed
                                      tone
                                    />
                                  </p>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile: cards/linhas densas */}
                    <div className="divide-y md:hidden">
                      {group.items.map((item) => {
                        const isUsd = item.currency === "USD";
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setDetailAssetId(item.id)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-sm font-semibold tracking-tight">
                                  {item.ticker}
                                </span>
                                {isUsd && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 px-1 text-[10px]"
                                  >
                                    USD
                                  </Badge>
                                )}
                              </div>
                              {item.name && (
                                <p className="truncate text-xs text-muted-foreground">
                                  {item.name}
                                </p>
                              )}
                              <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
                                {formatQuantity(item.quantity)} · PM{" "}
                                <Money
                                  value={item.averagePrice}
                                  currency={item.currency}
                                />
                              </p>
                            </div>

                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold">
                                {isUsd && snapshot.missingFxRate ? (
                                  <Money
                                    value={item.currentValueNative}
                                    currency="USD"
                                  />
                                ) : (
                                  <Money value={item.currentValueBrl} />
                                )}
                              </p>
                              <p className="mt-0.5 text-xs">
                                {item.isQuoteMissing ? (
                                  <span className="text-muted-foreground">
                                    Sem cotação
                                  </span>
                                ) : (
                                  <>
                                    <Money
                                      value={item.currentPrice}
                                      currency={item.currency}
                                      className="text-muted-foreground"
                                    />{" "}
                                    {item.changePercent !== null && (
                                      <Percent
                                        value={item.changePercent}
                                        signed
                                        tone
                                      />
                                    )}
                                  </>
                                )}
                              </p>
                              <p className="mt-0.5 text-xs">
                                {isUsd && snapshot.missingFxRate ? (
                                  <Money
                                    value={item.gainNative}
                                    currency="USD"
                                    signed
                                    tone
                                  />
                                ) : (
                                  <Money value={item.gainBrl} signed tone />
                                )}{" "}
                                <span className="text-muted-foreground">·</span>{" "}
                                <Percent
                                  value={item.gainPercent}
                                  signed
                                  tone
                                />
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                ) : (
                  <Card className="gap-0 overflow-hidden py-0">
                    {/* Desktop: Renda Fixa tabular */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                            <th className="px-4 py-2.5 font-medium">Título</th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Taxa
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Valor Investido
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Saldo Bruto
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Impostos Est.
                            </th>
                            <th className="px-4 py-2.5 text-right font-medium">
                              Líquido Estimado
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {group.items.map((item) => {
                            const irLabel = formatPercent(item.irRate * 100, {
                              digits: 1,
                            });
                            const taxLabel = item.isTaxExempt
                              ? "Isento"
                              : item.iofRate > 0
                                ? `IOF+IR ${irLabel}`
                                : `IR ${irLabel}`;

                            return (
                              <tr
                                key={item.id}
                                onClick={() => setSelectedFixedId(item.id)}
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setSelectedFixedId(item.id);
                                  }
                                }}
                                className="cursor-pointer transition-colors hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none"
                              >
                                <td className="max-w-[270px] px-4 py-3">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="truncate font-medium">
                                      {item.name}
                                    </span>
                                    {item.isEmergencyFund && (
                                      <Badge
                                        variant="outline"
                                        className="h-4 shrink-0 px-1.5 text-[10px] font-normal"
                                      >
                                        Reserva
                                      </Badge>
                                    )}
                                    {item.isTaxExempt && (
                                      <Badge
                                        variant="outline"
                                        className="h-4 shrink-0 px-1.5 text-[10px] font-normal"
                                      >
                                        Isento IR
                                      </Badge>
                                    )}
                                    {item.maturityStatus === "soon" && (
                                      <Badge
                                        variant="outline"
                                        className="h-4 shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-normal text-amber-700 dark:text-amber-400 font-numeric"
                                      >
                                        Vence em {item.daysToMaturity ?? 0}d
                                      </Badge>
                                    )}
                                    {item.maturityStatus === "expired" && (
                                      <Badge
                                        variant="outline"
                                        className="h-4 shrink-0 border-loss/40 bg-loss/10 px-1.5 text-[10px] font-normal text-loss"
                                      >
                                        Vencido
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                    {item.issuer ?? "Emissor não informado"}
                                  </p>
                                </td>
                                <td className="px-4 py-3 text-right text-xs font-medium font-numeric">
                                  {formatFixedIncomeRate(item.indexer, item.rate)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <Money value={item.investedAmount} />
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <Money value={item.grossAmount} />
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {item.isTaxExempt ? (
                                    <span className="text-xs font-medium text-gain">
                                      Isento
                                    </span>
                                  ) : (
                                    <div>
                                      <p className="text-xs font-medium">
                                        <Money
                                          value={
                                            item.totalTaxAmount > 0
                                              ? -item.totalTaxAmount
                                              : 0
                                          }
                                        />
                                      </p>
                                      <p className="text-[11px] text-muted-foreground font-numeric">
                                        {taxLabel}
                                      </p>
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <p className="font-semibold font-numeric">
                                    <Money
                                      value={item.netAmount}
                                      className="font-semibold"
                                    />
                                  </p>
                                  <p className="text-xs">
                                    <Money
                                      value={item.netYield}
                                      signed
                                      tone
                                    />{" "}
                                    <span className="text-muted-foreground">
                                      ·
                                    </span>{" "}
                                    <Percent
                                      value={item.netGainPercent}
                                      signed
                                      tone
                                    />
                                  </p>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile: Renda Fixa */}
                    <div className="divide-y md:hidden">
                      {group.items.map((item) => {
                        const irLabel = formatPercent(item.irRate * 100, {
                          digits: 1,
                        });
                        const taxLabel = item.isTaxExempt
                          ? "Isento"
                          : item.iofRate > 0
                            ? `IOF+IR ${irLabel}`
                            : `IR ${irLabel}`;
                        const hasBadges =
                          item.isEmergencyFund ||
                          item.isTaxExempt ||
                          item.maturityStatus === "soon" ||
                          item.maturityStatus === "expired";

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedFixedId(item.id)}
                            className="flex w-full min-w-0 items-center justify-between gap-2.5 px-4 py-3 text-left transition-colors active:bg-muted/40"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">
                                {item.name}
                              </p>
                              {hasBadges && (
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {item.isEmergencyFund && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal"
                                    >
                                      Reserva
                                    </Badge>
                                  )}
                                  {item.isTaxExempt && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal"
                                    >
                                      Isento IR
                                    </Badge>
                                  )}
                                  {item.maturityStatus === "soon" && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-normal text-amber-700 dark:text-amber-400 font-numeric"
                                    >
                                      Vence em {item.daysToMaturity ?? 0}d
                                    </Badge>
                                  )}
                                  {item.maturityStatus === "expired" && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 border-loss/40 bg-loss/10 px-1.5 text-[10px] font-normal text-loss"
                                    >
                                      Vencido
                                    </Badge>
                                  )}
                                </div>
                              )}
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                {item.issuer ? `${item.issuer} · ` : ""}
                                <span className="font-numeric">
                                  {formatFixedIncomeRate(item.indexer, item.rate)}
                                </span>
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
                                Inv. <Money value={item.investedAmount} /> ·
                                Bruto <Money value={item.grossAmount} />
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5 text-right">
                              <div>
                                <p className="text-sm font-semibold font-numeric">
                                  <Money
                                    value={item.netAmount}
                                    className="font-semibold"
                                  />
                                </p>
                                <p className="mt-0.5 text-xs">
                                  <Money value={item.netYield} signed tone />{" "}
                                  <span className="text-muted-foreground">·</span>{" "}
                                  <Percent
                                    value={item.netGainPercent}
                                    signed
                                    tone
                                  />
                                </p>
                                <p className="mt-0.5 text-[11px] text-muted-foreground font-numeric">
                                  {item.isTaxExempt ? (
                                    "Isento"
                                  ) : (
                                    <>
                                      {taxLabel} ·{" "}
                                      <Money
                                        value={
                                          item.totalTaxAmount > 0
                                            ? -item.totalTaxAmount
                                            : 0
                                        }
                                      />
                                    </>
                                  )}
                                </p>
                              </div>
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                )}
              </section>
            ))}
          </div>
        </>
      )}

      {/* Modais */}
      <AddAssetDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        defaultTab={addDefaultTab}
        variablePreset={variablePreset}
        editingFixedIncome={editingFixedIncome}
      />

      <AssetDetailDialog
        asset={detailAsset}
        open={detailAsset !== null}
        onOpenChange={(open) => {
          if (!open) setDetailAssetId(null);
        }}
        onQuickTrade={handleQuickTrade}
      />

      <FixedIncomeActionsDialog
        asset={selectedFixedAsset}
        open={selectedFixedAsset !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedFixedId(null);
        }}
        onEdit={handleEditFixedIncome}
      />
    </div>
  );
}
