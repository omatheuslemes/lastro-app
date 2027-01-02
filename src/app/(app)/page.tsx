import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OverviewBootSkeleton } from "@/components/overview/overview-boot-skeleton";
import { OverviewView } from "@/components/overview/overview-view";
import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import { getHomeOverviewData } from "@/lib/portfolio/portfolio-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";

async function OverviewContent({ userId }: { userId: string }) {
  const {
    snapshot,
    monthDividendsBrl,
    pendingDividendsCount,
    missingDividendsFxRate,
    allocationSettings,
    assetPlanData,
  } = await getHomeOverviewData(userId);

  return (
    <>
      <PortfolioAutoRefresh
        enabled={
          snapshot.hasVariableAssets ||
          missingDividendsFxRate ||
          assetPlanData.hasPlanItems
        }
      />
      <OverviewView
        snapshot={snapshot}
        monthDividendsBrl={monthDividendsBrl}
        pendingDividendsCount={pendingDividendsCount}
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

export default async function VisaoGeralPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  return (
    <Suspense fallback={<OverviewBootSkeleton />}>
      <OverviewContent userId={user.id} />
    </Suspense>
  );
}
