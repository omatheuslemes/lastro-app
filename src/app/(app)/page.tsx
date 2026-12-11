import { redirect } from "next/navigation";

import { OverviewView } from "@/components/overview/overview-view";
import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import { getDividendsOverview } from "@/lib/dividends/dividend-service";
import { getPortfolioSnapshot } from "@/lib/portfolio/portfolio-service";
import { createClient } from "@/lib/supabase/server";

export default async function VisaoGeralPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [snapshot, dividendsOverview] = await Promise.all([
    getPortfolioSnapshot(user.id),
    getDividendsOverview(user.id),
  ]);

  return (
    <>
      <PortfolioAutoRefresh enabled={snapshot.hasVariableAssets} />
      <OverviewView
        snapshot={snapshot}
        monthDividendsBrl={dividendsOverview.monthTotalBrl}
        pendingDividendsCount={dividendsOverview.pendingQueue.length}
      />
    </>
  );
}
