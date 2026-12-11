"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import type {
  DividendAssetRankingByPeriod,
  DividendRankingPeriod,
} from "@/lib/dividends/types";
import { formatPercent } from "@/lib/format";
import { ASSET_CLASS_META } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

const INITIAL_VISIBLE_COUNT = 8;

const PERIOD_OPTIONS: readonly {
  key: DividendRankingPeriod;
  label: string;
}[] = [
  { key: "12m", label: "12 meses" },
  { key: "year", label: "Este ano" },
  { key: "all", label: "Tudo" },
] as const;

export function DividendsRankingCard({
  ranking,
}: {
  ranking: DividendAssetRankingByPeriod;
}) {
  const [period, setPeriod] = useState<DividendRankingPeriod>("12m");
  const [showAll, setShowAll] = useState(false);

  const rows = ranking[period] ?? [];
  const hasMore = rows.length > INITIAL_VISIBLE_COUNT;
  const visibleRows =
    showAll || !hasMore ? rows : rows.slice(0, INITIAL_VISIBLE_COUNT);

  const hasAnyConfirmedEver = ranking.all.length > 0;

  return (
    <section className="w-full min-w-0 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight">
            Ranking por Ativo
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
            {rows.length} {rows.length === 1 ? "pagador" : "pagadores"} · Yield
            on Cost acumulado em 12m
          </p>
        </div>

        {/* Seletor discreto de período */}
        <div
          role="tablist"
          aria-label="Período do ranking por ativo"
          className="inline-flex w-fit max-w-full items-center gap-1 rounded-lg border bg-card p-1"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setPeriod(opt.key);
                  setShowAll(false);
                }}
                className={cn(
                  "h-7 shrink-0 rounded-md px-2.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="px-4 py-6 text-center text-xs text-muted-foreground">
          {hasAnyConfirmedEver
            ? "Nenhum provento confirmado neste período."
            : "Confirme ou registre proventos para acompanhar o ranking de pagadores e o Yield on Cost por ativo."}
        </Card>
      ) : (
        <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
          {/* Desktop: tabela 100% numérica/tabular */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                  <th className="w-12 px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium">Ativo</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Pagamentos
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Total Recebido
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    % do Total
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    YoC 12m
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleRows.map((row, idx) => {
                  const rankLabel = String(idx + 1).padStart(2, "0");
                  const classLabel =
                    ASSET_CLASS_META[row.assetClass]?.singularLabel ??
                    row.assetClass;

                  return (
                    <tr key={row.ticker} className="hover:bg-muted/20">
                      <td className="px-4 py-3 text-xs text-muted-foreground font-numeric">
                        {rankLabel}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold tracking-tight">
                            {row.ticker}
                          </span>
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 text-[10px]"
                          >
                            {classLabel}
                          </Badge>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right text-xs text-muted-foreground font-numeric">
                        {row.paymentsCount}x
                      </td>

                      <td className="px-4 py-3 text-right font-semibold text-gain">
                        <Money value={row.totalBrl} />
                      </td>

                      <td className="px-4 py-3 text-right text-xs text-muted-foreground font-numeric">
                        {formatPercent(row.sharePercent, { digits: 1 })}
                      </td>

                      <td
                        className={cn(
                          "px-4 py-3 text-right font-numeric",
                          row.yoc12m !== null && row.yoc12m > 0
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {row.yoc12m !== null ? formatPercent(row.yoc12m) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile: lista densa e contida em 375px */}
          <div className="divide-y md:hidden">
            {visibleRows.map((row, idx) => {
              const rankLabel = String(idx + 1).padStart(2, "0");
              const classLabel =
                ASSET_CLASS_META[row.assetClass]?.singularLabel ??
                row.assetClass;

              return (
                <div
                  key={row.ticker}
                  className="flex w-full min-w-0 items-center justify-between gap-2.5 px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="w-5 shrink-0 text-xs text-muted-foreground font-numeric">
                      {rankLabel}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-mono text-sm font-semibold tracking-tight">
                          {row.ticker}
                        </span>
                        <Badge
                          variant="outline"
                          className="h-4 shrink-0 px-1.5 text-[10px]"
                        >
                          {classLabel}
                        </Badge>
                        <span className="shrink-0 text-[11px] text-muted-foreground font-numeric">
                          {row.paymentsCount}x
                        </span>
                      </div>

                      <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
                        YoC 12m:{" "}
                        <span
                          className={cn(
                            row.yoc12m !== null && row.yoc12m > 0
                              ? "font-medium text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {row.yoc12m !== null
                            ? formatPercent(row.yoc12m)
                            : "—"}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-gain">
                      <Money value={row.totalBrl} />
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
                      {formatPercent(row.sharePercent, { digits: 1 })}
                    </p>
                  </div>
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
                {showAll ? "Mostrar menos" : `Ver todos (${rows.length})`}
              </Button>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
