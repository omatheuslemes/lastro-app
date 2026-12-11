import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Money, Percent } from "@/components/ui-lastro/money";
import {
  ASSET_CLASS_META,
  formatFixedIncomeRate,
  type PortfolioSnapshot,
} from "@/lib/portfolio/types";

interface TopPositionRow {
  id: string;
  title: string;
  subtitle: string;
  badgeLabel: string;
  valueBrl: number;
  weightPercent: number;
  dayChangePercent: number | null;
  href: string;
}

export function TopPositionsCard({
  snapshot,
}: {
  snapshot: PortfolioSnapshot;
}) {
  const totalPatrimony = snapshot.totalPatrimonyBrl;
  const rows: TopPositionRow[] = [];

  for (const group of snapshot.groups) {
    if (group.kind === "variable") {
      for (const item of group.items) {
        const valueBrl = item.currentValueBrl;
        const weightPercent =
          totalPatrimony > 0 ? (valueBrl / totalPatrimony) * 100 : 0;

        rows.push({
          id: `rv-${item.id}`,
          title: item.ticker,
          subtitle: item.name ?? ASSET_CLASS_META[item.assetClass].singularLabel,
          badgeLabel: ASSET_CLASS_META[item.assetClass].singularLabel,
          valueBrl,
          weightPercent,
          dayChangePercent: item.isQuoteMissing ? null : item.changePercent,
          href: `/carteira?classe=${item.assetClass}`,
        });
      }
    } else {
      for (const item of group.items) {
        const valueBrl = item.grossBalance;
        const weightPercent =
          totalPatrimony > 0 ? (valueBrl / totalPatrimony) * 100 : 0;

        rows.push({
          id: `rf-${item.id}`,
          title: item.name,
          subtitle: item.issuer
            ? `${item.issuer} · ${formatFixedIncomeRate(item.indexer, item.rate)}`
            : formatFixedIncomeRate(item.indexer, item.rate),
          badgeLabel: "Renda Fixa",
          valueBrl,
          weightPercent,
          dayChangePercent: item.dailyGainPercent,
          href: "/carteira?classe=renda_fixa",
        });
      }
    }
  }

  const top5 = rows.sort((a, b) => b.valueBrl - a.valueBrl).slice(0, 5);

  return (
    <Card className="gap-4 p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">
            Maiores Posições
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Top 5 em peso no patrimônio
          </p>
        </div>

        <Link
          href="/carteira"
          prefetch={true}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Ver carteira completa
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      <div className="divide-y rounded-lg border">
        {top5.map((row) => (
          <Link
            key={row.id}
            href={row.href}
            prefetch={true}
            className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs transition-colors hover:bg-muted/40"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold text-foreground">
                  {row.title}
                </span>
                <Badge
                  variant="outline"
                  className="h-4 shrink-0 px-1.5 text-[10px] font-normal"
                >
                  <span className="font-numeric">
                    <Percent value={row.weightPercent} />
                  </span>
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {row.subtitle}
              </p>
            </div>

            <div className="shrink-0 text-right">
              <p className="font-semibold text-foreground">
                <Money value={row.valueBrl} />
              </p>
              <p className="mt-0.5 text-[11px]">
                {row.dayChangePercent !== null ? (
                  <Percent value={row.dayChangePercent} signed tone />
                ) : (
                  <span className="text-muted-foreground">Sem cotação</span>
                )}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </Card>
  );
}
