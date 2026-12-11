import { redirect } from "next/navigation";

import { DividendsView } from "@/components/dividends/dividends-view";
import { getDividendsOverview } from "@/lib/dividends/dividend-service";
import { createClient } from "@/lib/supabase/server";

export default async function ProventosPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const overview = await getDividendsOverview(user.id);

  return <DividendsView overview={overview} />;
}
