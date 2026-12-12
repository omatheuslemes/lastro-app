import { redirect } from "next/navigation";

import { DividendsView } from "@/components/dividends/dividends-view";
import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import { getDividendsOverview } from "@/lib/dividends/dividend-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export default async function ProventosPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const overview = await getDividendsOverview(user.id);

  return (
    <>
      <PortfolioAutoRefresh
        enabled={overview.missingFxRate || overview.missingAssetQuotes}
      />
      <DividendsView overview={overview} />
    </>
  );
}
