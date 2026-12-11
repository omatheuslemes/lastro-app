"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import type { MonthlyDividendPoint } from "@/lib/dividends/types";
import { cn } from "@/lib/utils";

const DEFAULT_VISIBLE_MONTHS = 6;

function formatMonthYear(point: MonthlyDividendPoint): string {
  const year = point.monthKey.slice(0, 4);
  if (/^\d{4}$/.test(year) && point.label) {
    return `${point.label}/${year}`;
  }
  return point.fullLabel;
}

export function DividendsMonthlyTable({
  series,
  total12mBrl,
}: {
  series: MonthlyDividendPoint[];
  total12mBrl?: number;
}) {
  const [showAll, setShowAll] = useState(false);

  const sortedSeries = useMemo(
    () => [...series].sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
    [series],
  );

  const computedTotal12m = useMemo(() => {
    if (typeof total12mBrl === "number" && Number.isFinite(total12mBrl)) {
      return total12mBrl;
    }
    return sortedSeries.reduce((sum, item) => sum + item.totalBrl, 0);
  }, [sortedSeries, total12mBrl]);

  const hasMore = sortedSeries.length > DEFAULT_VISIBLE_MONTHS;
  const visibleRows =
    showAll || !hasMore
      ? sortedSeries
      : sortedSeries.slice(0, DEFAULT_VISIBLE_MONTHS);

  return (
    <Card className="w-full min-w-0 max-w-full gap-0 overflow-hidden py-0">
      {/* Cabeçalho */}
      <div className="flex min-w-0 items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
        <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight">
          Resumo Mensal
        </h2>
        <div className="flex shrink-0 items-baseline gap-1.5 text-xs font-numeric">
          <span className="text-muted-foreground">12m:</span>
          <span className="font-semibold text-foreground">
            <Money value={computedTotal12m} />
          </span>
        </div>
      </div>

      {/* Linhas mensais 100% tabulares e contidas em 375px */}
      <div className="w-full min-w-0 divide-y">
        {visibleRows.map((point, index) => {
          const isCurrentMonth = index === 0;
          const hasValue = point.totalBrl > 0;

          return (
            <div
              key={point.monthKey}
              className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,auto)] items-center gap-2 px-4 py-2.5 text-xs sm:gap-4 md:px-5 md:text-sm"
            >
              {/* Mês/Ano + badge Atual */}
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={cn(
                    "truncate font-numeric",
                    isCurrentMonth
                      ? "font-semibold text-foreground"
                      : "font-medium text-foreground",
                  )}
                >
                  {formatMonthYear(point)}
                </span>
                {isCurrentMonth && (
                  <Badge
                    variant="outline"
                    className="h-4 shrink-0 px-1.5 text-[10px] font-medium"
                  >
                    Atual
                  </Badge>
                )}
              </div>

              {/* Qtd de pagamentos */}
              <span className="shrink-0 text-right text-xs text-muted-foreground font-numeric">
                {point.count > 0 ? `${point.count} pag.` : "—"}
              </span>

              {/* Total recebido */}
              <span
                className={cn(
                  "min-w-[88px] shrink-0 text-right font-numeric sm:min-w-[104px]",
                  hasValue
                    ? "font-semibold text-emerald-600 dark:text-emerald-400"
                    : "text-muted-foreground/70",
                )}
              >
                <Money value={point.totalBrl} />
              </span>
            </div>
          );
        })}
      </div>

      {hasMore && (
        <div className="border-t px-4 py-2.5 text-center">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setShowAll((prev) => !prev)}
            className="font-numeric text-muted-foreground hover:text-foreground"
          >
            {showAll ? "Mostrar 6 meses" : "Ver todos os 12 meses"}
          </Button>
        </div>
      )}
    </Card>
  );
}
