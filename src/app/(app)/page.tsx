import { redirect } from "next/navigation";

import { OverviewView } from "@/components/overview/overview-view";
import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import { getDividendsOverview } from "@/lib/dividends/dividend-service";
import {
  getPortfolioPlanData,
  getPortfolioSnapshot,
  getUserAllocationSettings,
} from "@/lib/portfolio/portfolio-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export default async function VisaoGeralPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const [snapshot, dividendsOverview, allocationSettings, assetPlanData] =
    await Promise.all([
      getPortfolioSnapshot(user.id),
      getDividendsOverview(user.id),
      getUserAllocationSettings(user.id),
      getPortfolioPlanData(user.id),
    ]);

  return (
    <>
      <PortfolioAutoRefresh
        enabled={
          snapshot.hasVariableAssets ||
          dividendsOverview.missingFxRate ||
          assetPlanData.hasPlanItems
        }
      />
      <OverviewView
        snapshot={snapshot}
        monthDividendsBrl={dividendsOverview.monthTotalBrl}
        pendingDividendsCount={dividendsOverview.pendingQueue.length}
        allocationTargets={allocationSettings.targets}
        allocationPreset={allocationSettings.preset}
        strategyMode={allocationSettings.strategyMode}
        patrimonyGoalBrl={allocationSettings.patrimonyGoalBrl}
        assetPlanItems={assetPlanData.items}
        planQuotesByTicker={assetPlanData.quotesByTicker}
        lastPlanQuoteUpdateAt={assetPlanData.lastPlanQuoteUpdateAt}
      />
    </>
  );
}
