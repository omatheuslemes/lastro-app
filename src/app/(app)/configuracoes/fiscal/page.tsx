import { redirect } from "next/navigation";

import { FiscalReportView } from "@/components/settings/fiscal-report-view";
import { getAnnualFiscalData } from "@/lib/fiscal/fiscal-service";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export default async function FiscalPage({
  searchParams,
}: {
  searchParams: Promise<{ ano?: string | string[] }>;
}) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const resolvedParams = await searchParams;
  const rawAno = Array.isArray(resolvedParams.ano)
    ? resolvedParams.ano[0]
    : resolvedParams.ano;
  const parsedAno = rawAno ? Number.parseInt(rawAno, 10) : Number.NaN;
  const requestedYear =
    Number.isInteger(parsedAno) && parsedAno >= 1990 && parsedAno <= 2200
      ? parsedAno
      : undefined;

  const { report, availableYears } = await getAnnualFiscalData(user.id, requestedYear);

  return <FiscalReportView report={report} availableYears={availableYears} />;
}
