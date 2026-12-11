"use client";

import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import type { MonthlyDividendPoint } from "@/lib/dividends/types";
import { cn } from "@/lib/utils";

const CHART_VIEWBOX_WIDTH = 600;
const CHART_VIEWBOX_HEIGHT = 172;
const PLOT_TOP = 14;
const PLOT_BOTTOM = 142;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const SLOT_WIDTH = CHART_VIEWBOX_WIDTH / 12;
const BAR_WIDTH = 28;

export function DividendsBarChart({
  series,
}: {
  series: MonthlyDividendPoint[];
}) {
  const defaultIndex = Math.max(0, series.length - 1);
  const [selectedIndex, setSelectedIndex] = useState<number>(defaultIndex);

  const safeIndex =
    selectedIndex >= 0 && selectedIndex < series.length
      ? selectedIndex
      : defaultIndex;
  const activePoint = series[safeIndex] ?? null;

  const maxValue = series.reduce(
    (max, item) => (item.totalBrl > max ? item.totalBrl : max),
    0,
  );
  const hasAnyValue = maxValue > 0;

  return (
    <Card className="gap-4 p-4 md:p-5">
      {/* Cabeçalho com pill fixa (funciona sem tooltip flutuante no iPhone) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">
            Recebimentos nos Últimos 12 Meses
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Toque ou passe o cursor em um mês para inspecionar
          </p>
        </div>

        {activePoint && (
          <div className="inline-flex w-fit items-center gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
            <span className="font-medium text-muted-foreground font-numeric">
              {activePoint.fullLabel}
            </span>
            <span className="font-semibold text-gain">
              <Money value={activePoint.totalBrl} />
            </span>
            <span className="text-muted-foreground font-numeric">
              · {activePoint.count}{" "}
              {activePoint.count === 1 ? "pgto" : "pgtos"}
            </span>
          </div>
        )}
      </div>

      {/* Gráfico SVG puro */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${CHART_VIEWBOX_WIDTH} ${CHART_VIEWBOX_HEIGHT}`}
          className="h-44 w-full select-none md:h-48"
          role="img"
          aria-label="Gráfico mensal de proventos dos últimos 12 meses"
        >
          {/* Linhas de grade horizontais */}
          {[0, 0.33, 0.66, 1].map((ratio) => {
            const y = PLOT_BOTTOM - ratio * PLOT_HEIGHT;
            return (
              <line
                key={ratio}
                x1={0}
                x2={CHART_VIEWBOX_WIDTH}
                y1={y}
                y2={y}
                className="stroke-border opacity-50"
                strokeWidth={1}
              />
            );
          })}

          {series.map((point, index) => {
            const centerX = index * SLOT_WIDTH + SLOT_WIDTH / 2;
            const barX = centerX - BAR_WIDTH / 2;
            const isSelected = index === safeIndex;

            const normalizedHeight =
              hasAnyValue && point.totalBrl > 0
                ? Math.max(4, (point.totalBrl / maxValue) * PLOT_HEIGHT)
                : 2;
            const barY = PLOT_BOTTOM - normalizedHeight;

            return (
              <g
                key={point.monthKey}
                onMouseEnter={() => setSelectedIndex(index)}
                onFocus={() => setSelectedIndex(index)}
                onClick={() => setSelectedIndex(index)}
                tabIndex={0}
                role="button"
                aria-label={`${point.fullLabel}: R$ ${point.totalBrl.toFixed(2)}`}
                className="cursor-pointer outline-none"
              >
                {/* Área clicável confortável para toque no mobile */}
                <rect
                  x={index * SLOT_WIDTH}
                  y={0}
                  width={SLOT_WIDTH}
                  height={CHART_VIEWBOX_HEIGHT}
                  fill="transparent"
                />

                {/* Barra */}
                <rect
                  x={barX}
                  y={barY}
                  width={BAR_WIDTH}
                  height={normalizedHeight}
                  rx={3}
                  className={cn(
                    "transition-opacity duration-150",
                    point.totalBrl > 0
                      ? isSelected
                        ? "fill-gain opacity-100"
                        : "fill-gain opacity-45 hover:opacity-80"
                      : isSelected
                        ? "fill-muted-foreground/40"
                        : "fill-muted-foreground/20",
                  )}
                />

                {/* Rótulo do eixo X */}
                <text
                  x={centerX}
                  y={162}
                  textAnchor="middle"
                  className={cn(
                    "font-numeric text-[11px]",
                    isSelected
                      ? "fill-foreground font-semibold"
                      : "fill-muted-foreground font-normal",
                  )}
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}
