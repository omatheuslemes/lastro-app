import { redirect } from "next/navigation";

import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import {
  type PortfolioSectionTab,
  PortfolioView,
} from "@/components/portfolio/portfolio-view";
import {
  getCurrentMonthBrazilStockSalesBrl,
  getCurrentMonthConfirmedDividendsBrl,
  getPortfolioPlanData,
  getPortfolioSnapshot,
  getUserAllocationSettings,
} from "@/lib/portfolio/portfolio-service";
import {
  getTodayIsoSaoPaulo,
  PORTFOLIO_CLASS_ORDER,
  type PortfolioClassKey,
} from "@/lib/portfolio/types";
import { getAuthenticatedUser } from "@/lib/supabase/server";

const VALID_CLASS_KEYS = new Set<string>(PORTFOLIO_CLASS_ORDER);

export default async function CarteiraPage({
  searchParams,
}: {
  searchParams: Promise<{
    classe?: string | string[];
    aba?: string | string[];
  }>;
}) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const [
    snapshot,
    allocationSettings,
    assetPlanData,
    monthConfirmedDividendsBrl,
    currentMonthBrazilStockSalesBrl,
    resolvedParams,
  ] = await Promise.all([
    getPortfolioSnapshot(user.id),
    getUserAllocationSettings(user.id),
    getPortfolioPlanData(user.id),
    getCurrentMonthConfirmedDividendsBrl(user.id),
    getCurrentMonthBrazilStockSalesBrl(user.id),
    searchParams,
  ]);
  const todayIso = getTodayIsoSaoPaulo();

  const rawClass = Array.isArray(resolvedParams.classe)
    ? resolvedParams.classe[0]
    : resolvedParams.classe;
  const initialFilter: "all" | PortfolioClassKey =
    rawClass && VALID_CLASS_KEYS.has(rawClass)
      ? (rawClass as PortfolioClassKey)
      : "all";

  const rawAba = Array.isArray(resolvedParams.aba)
    ? resolvedParams.aba[0]
    : resolvedParams.aba;
  const initialTab: PortfolioSectionTab =
    rawAba === "metas" ? "metas" : "posicoes";

  return (
    <>
      <PortfolioAutoRefresh
        enabled={snapshot.hasVariableAssets || assetPlanData.hasPlanItems}
      />
      <PortfolioView
        snapshot={snapshot}
        initialFilter={initialFilter}
        initialTab={initialTab}
        initialAllocationPreset={allocationSettings.preset}
        initialAllocationTargets={allocationSettings.targets}
        initialStrategyMode={allocationSettings.strategyMode}
        assetPlanItems={assetPlanData.items}
        planQuotesByTicker={assetPlanData.quotesByTicker}
        patrimonyGoalBrl={allocationSettings.patrimonyGoalBrl}
        monthlyContributionBrl={allocationSettings.monthlyContributionBrl}
        cashCarryoverBrl={allocationSettings.cashCarryoverBrl}
        monthConfirmedDividendsBrl={monthConfirmedDividendsBrl}
        lastPlanQuoteUpdateAt={assetPlanData.lastPlanQuoteUpdateAt}
        initialChecklistState={allocationSettings.checklistState}
        currentMonthBrazilStockSalesBrl={currentMonthBrazilStockSalesBrl}
        todayIso={todayIso}
      />
    </>
  );
}
