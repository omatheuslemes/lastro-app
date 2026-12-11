import { redirect } from "next/navigation";

import { DividendsView } from "@/components/dividends/dividends-view";
import { getDividendsOverview } from "@/lib/dividends/dividend-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export default async function ProventosPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const overview = await getDividendsOverview(user.id);

  return <DividendsView overview={overview} />;
}
