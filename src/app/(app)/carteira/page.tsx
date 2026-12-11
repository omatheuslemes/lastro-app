import { redirect } from "next/navigation";

import { PortfolioAutoRefresh } from "@/components/portfolio/portfolio-auto-refresh";
import { PortfolioView } from "@/components/portfolio/portfolio-view";
import { getPortfolioSnapshot } from "@/lib/portfolio/portfolio-service";
import { PORTFOLIO_CLASS_ORDER, type PortfolioClassKey } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";

const VALID_CLASS_KEYS = new Set<string>(PORTFOLIO_CLASS_ORDER);

export default async function CarteiraPage({
  searchParams,
}: {
  searchParams: Promise<{ classe?: string | string[] }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [snapshot, resolvedParams] = await Promise.all([
    getPortfolioSnapshot(user.id),
    searchParams,
  ]);

  const rawClass = Array.isArray(resolvedParams.classe)
    ? resolvedParams.classe[0]
    : resolvedParams.classe;
  const initialFilter: "all" | PortfolioClassKey =
    rawClass && VALID_CLASS_KEYS.has(rawClass)
      ? (rawClass as PortfolioClassKey)
      : "all";

  return (
    <>
      <PortfolioAutoRefresh enabled={snapshot.hasVariableAssets} />
      <PortfolioView snapshot={snapshot} initialFilter={initialFilter} />
    </>
  );
}
