"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import type { MagicNumberRow } from "@/lib/dividends/magic-number";
import { formatPercent, formatQuantity } from "@/lib/format";
import { ASSET_CLASS_META } from "@/lib/portfolio/types";

const INITIAL_VISIBLE_COUNT = 8;

const SELF_BUYING_FORMATTER = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

function formatSelfBuyingMultiplier(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "1,0";
  return SELF_BUYING_FORMATTER.format(value);
}

export function MagicNumberCard({
  items,
}: {
  items: readonly MagicNumberRow[];
}) {
  const [showAll, setShowAll] = useState(false);

  const hasMore = items.length > INITIAL_VISIBLE_COUNT;
  const visibleRows =
    showAll || !hasMore ? items : items.slice(0, INITIAL_VISIBLE_COUNT);
  const achievedCount = items.filter((r) => r.achieved).length;

  return (
    <section className="w-full min-w-0 space-y-3">
      <div className="min-w-0">
        <h2 className="truncate text-sm font-semibold tracking-tight">
          Número Mágico · Bola de Neve
        </h2>
        <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
          {items.length > 0
            ? `${achievedCount} de ${items.length} ${
                items.length === 1 ? "ativo comprando" : "ativos comprando"
              } nova cota sozinho`
            : "Cotas necessárias para o provento comprar 1 nova cota"}
        </p>
      </div>

      {items.length === 0 ? (
        <Card className="px-4 py-6 text-center text-xs text-muted-foreground">
          Confirme ao menos 1 provento de FII ou Ação para calcular quantas cotas
          faltam para a bola de neve.
        </Card>
      ) : (
        <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
          {/* Desktop: tabela 100% numérica/tabular */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Ativo</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Cotação Atual
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Custódia / Mágico
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Progresso
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Bola de Neve
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleRows.map((row) => {
                  const classLabel =
                    ASSET_CLASS_META[row.assetClass]?.singularLabel ??
                    row.assetClass;

                  return (
                    <tr key={row.ticker} className="hover:bg-muted/20">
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
                        <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
                          Base: último pag.{" "}
                          <Money value={row.lastDividendPerUnitBrl} />
                          /cota
                        </p>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <Money value={row.currentPriceBrl} />
                      </td>

                      <td className="px-4 py-3 text-right font-numeric">
                        <span className="font-medium text-foreground">
                          {formatQuantity(row.currentQty)}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          / {formatQuantity(row.magicNumber)} cotas
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right font-medium font-numeric">
                        {formatPercent(row.progressPct, { digits: 1 })}
                      </td>

                      <td className="px-4 py-3 text-right font-numeric">
                        {row.achieved ? (
                          <Badge
                            variant="outline"
                            className="h-5 border-gain/35 bg-gain/10 px-2 text-[11px] font-medium text-gain font-numeric"
                          >
                            Bola de Neve ✓ (
                            ~{formatSelfBuyingMultiplier(row.selfBuyingUnits)}
                            x/pag.)
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Faltam {formatQuantity(row.missingQty)} ·{" "}
                            <Money
                              value={row.estimatedCostBrl}
                              className="font-semibold text-foreground"
                            />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile: lista densa e contida em 375px */}
          <div className="divide-y md:hidden">
            {visibleRows.map((row) => (
              <div
                key={row.ticker}
                className="flex w-full min-w-0 items-center justify-between gap-2.5 overflow-hidden px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-mono text-sm font-semibold tracking-tight">
                      {row.ticker}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
                    Base: último pag.{" "}
                    <Money value={row.lastDividendPerUnitBrl} />
                    /cota
                  </p>
                </div>

                <div className="shrink-0 text-right font-numeric">
                  <p className="text-xs">
                    <span className="font-medium text-foreground">
                      {formatQuantity(row.currentQty)} /{" "}
                      {formatQuantity(row.magicNumber)} cotas
                    </span>{" "}
                    <span className="text-muted-foreground">
                      · {formatPercent(row.progressPct, { digits: 1 })}
                    </span>
                  </p>

                  <div className="mt-1">
                    {row.achieved ? (
                      <Badge
                        variant="outline"
                        className="h-5 border-gain/35 bg-gain/10 px-1.5 text-[10px] font-medium text-gain font-numeric"
                      >
                        Bola de Neve ✓ (
                        ~{formatSelfBuyingMultiplier(row.selfBuyingUnits)}
                        x/pag.)
                      </Badge>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Faltam {formatQuantity(row.missingQty)} ·{" "}
                        <Money
                          value={row.estimatedCostBrl}
                          className="font-semibold text-foreground"
                        />
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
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
                {showAll ? "Mostrar menos" : `Ver todos (${items.length})`}
              </Button>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
