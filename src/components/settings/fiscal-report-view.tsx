"use client";

import { AlertTriangle, ArrowLeft, Check, Copy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Money } from "@/components/ui-lastro/money";
import { formatQuantity } from "@/lib/format";
import type { AnnualTaxReport } from "@/lib/fiscal/irpf-engine";
import { ASSET_CLASS_META, formatIsoDateBR } from "@/lib/portfolio/types";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

export function FiscalReportView({
  report,
  availableYears,
}: {
  report: AnnualTaxReport;
  availableYears: number[];
}) {
  const router = useRouter();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const hasAnyPosition =
    report.variablePositions.length > 0 || report.fixedIncomePositions.length > 0;
  const hasAnySale =
    report.fiiMonthlySales.length > 0 ||
    report.stockBrMonthlySales.length > 0 ||
    report.otherClassSales.length > 0;
  const hasAnyDividend =
    report.exemptDividendsByTicker.length > 0 ||
    report.jcpDividendsByTicker.length > 0;

  function handleYearChange(yearStr: string) {
    router.push(`/configuracoes/fiscal?ano=${yearStr}`);
  }

  async function handleCopySingle(key: string, text: string, label: string) {
    const ok = await copyText(text);
    if (!ok) {
      toast.error("Não foi possível copiar o texto.");
      return;
    }
    setCopiedKey(key);
    toast.success(`Discriminação de ${label} copiada.`);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  }

  async function handleCopyAll() {
    const lines: string[] = [
      `LASTRO — POSIÇÃO EM 31/12/${report.year} (BENS E DIREITOS)`,
      "",
    ];

    if (report.variablePositions.length > 0) {
      lines.push("RENDA VARIÁVEL:");
      for (const pos of report.variablePositions) {
        lines.push(`- ${pos.discriminationText}`);
      }
      lines.push("");
    }

    if (report.fixedIncomePositions.length > 0) {
      lines.push("RENDA FIXA:");
      for (const fi of report.fixedIncomePositions) {
        lines.push(`- ${fi.discriminationText}`);
      }
    }

    const ok = await copyText(lines.join("\n"));
    if (!ok) {
      toast.error("Não foi possível copiar a lista.");
      return;
    }
    setCopiedKey("all");
    toast.success("Todas as discriminações copiadas.");
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === "all" ? null : prev));
    }, 1800);
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Navegação superior + seletor de ano */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <Link
            href="/configuracoes"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 shrink-0" />
            Configurações
          </Link>
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
            Resumo Fiscal & IRPF
          </h1>
          <p className="text-xs text-muted-foreground font-numeric">
            Posição em 31/12/{report.year} · Vendas & DARF · Proventos do ano
          </p>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <span className="shrink-0 text-xs text-muted-foreground">Ano-calendário</span>
          <Select value={String(report.year)} onValueChange={handleYearChange}>
            <SelectTrigger className="h-9 w-full font-numeric sm:w-28" aria-label="Selecionar ano">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map((y) => (
                <SelectItem key={y} value={String(y)} className="font-numeric">
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Banner de aviso obrigatório */}
      <div className="flex items-start gap-2.5 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="min-w-0 break-words leading-relaxed">
          Ferramenta de apoio para conferência baseada nos seus lançamentos. Sempre valide com
          os informes oficiais da corretora/B3 e seu contador.
        </p>
      </div>

      {report.missingFxForUsd && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          Cotação USD/BRL indisponível no cache. Valores em USD podem aparecer como R$ 0,00 nos
          totais consolidados em BRL.
        </div>
      )}

      {/* Resumo numérico compacto */}
      <section
        aria-label="Resumo anual"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <Card className="min-w-0 gap-1 px-4 py-3.5">
          <p className="truncate text-xs text-muted-foreground">
            Custo em 31/12/{report.year}
          </p>
          <p className="truncate text-lg font-semibold tracking-tight sm:text-xl">
            <Money value={report.totalCostBrl} />
          </p>
          <p className="truncate text-[11px] text-muted-foreground font-numeric">
            RV <Money value={report.totalVariableCostBrl} /> · RF{" "}
            <Money value={report.totalFixedIncomeCostBrl} />
          </p>
        </Card>

        <Card className="min-w-0 gap-1 px-4 py-3.5">
          <p className="truncate text-xs text-muted-foreground">
            DARF Estimado ({report.year})
          </p>
          <p className="truncate text-lg font-semibold tracking-tight sm:text-xl">
            <Money value={report.totalEstimatedDarfBrl} />
          </p>
          <p className="truncate text-[11px] text-muted-foreground font-numeric">
            FIIs <Money value={report.totalFiiDarfBrl} /> · Ações{" "}
            <Money value={report.totalStockDarfBrl} />
          </p>
        </Card>

        <Card className="min-w-0 gap-1 px-4 py-3.5">
          <p className="truncate text-xs text-muted-foreground">
            Proventos Confirmados ({report.year})
          </p>
          <p className="truncate text-lg font-semibold tracking-tight sm:text-xl">
            <Money value={report.totalDividendsBrl} />
          </p>
          <p className="truncate text-[11px] text-muted-foreground font-numeric">
            Isentos <Money value={report.totalExemptDividendsBrl} /> · JCP{" "}
            <Money value={report.totalJcpDividendsBrl} />
          </p>
        </Card>
      </section>

      {/* 1) Posição em 31/12 (Bens e Direitos) */}
      <section className="w-full min-w-0 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight">
              1. Posição em 31/12/{report.year} (Bens e Direitos)
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Custo histórico recalculado até 31/12/{report.year}, imune a splits posteriores.
            </p>
          </div>
          {hasAnyPosition && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyAll()}
              className="w-full shrink-0 sm:w-auto"
            >
              {copiedKey === "all" ? (
                <Check className="size-3.5 text-gain" />
              ) : (
                <Copy className="size-3.5" />
              )}
              Copiar tudo
            </Button>
          )}
        </div>

        {!hasAnyPosition ? (
          <Card className="px-4 py-6 text-center text-xs text-muted-foreground">
            Nenhuma posição em custódia em 31/12/{report.year}.
          </Card>
        ) : (
          <div className="space-y-3">
            {/* Renda Variável */}
            {report.variablePositions.length > 0 && (
              <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
                <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2 text-xs">
                  <span className="font-semibold">Renda Variável</span>
                  <span className="font-numeric font-medium">
                    <Money value={report.totalVariableCostBrl} />
                  </span>
                </div>

                {/* Desktop */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/20 text-left text-[11px] text-muted-foreground">
                        <th className="px-4 py-2 font-medium">Ativo</th>
                        <th className="px-4 py-2 text-right font-medium">Qtd</th>
                        <th className="px-4 py-2 text-right font-medium">PM</th>
                        <th className="px-4 py-2 text-right font-medium">Custo Total</th>
                        <th className="px-4 py-2 font-medium">Discriminação</th>
                        <th className="px-4 py-2 text-right font-medium">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.variablePositions.map((pos) => {
                        const rowKey = `rv-${pos.assetClass}-${pos.ticker}`;
                        return (
                          <tr key={rowKey} className="align-top">
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span className="font-mono font-semibold">{pos.ticker}</span>
                              <p className="text-[11px] text-muted-foreground">
                                {ASSET_CLASS_META[pos.assetClass].singularLabel}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-numeric">
                              {formatQuantity(pos.quantity)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Money value={pos.averagePrice} currency={pos.currency} />
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium">
                              <Money value={pos.totalCost} currency={pos.currency} />
                            </td>
                            <td className="max-w-[340px] px-4 py-2.5 font-mono text-[11px] break-words text-muted-foreground">
                              {pos.discriminationText}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() =>
                                  void handleCopySingle(
                                    rowKey,
                                    pos.discriminationText,
                                    pos.ticker,
                                  )
                                }
                              >
                                {copiedKey === rowKey ? (
                                  <Check className="size-3 text-gain" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                                Copiar
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile 375px */}
                <div className="divide-y md:hidden">
                  {report.variablePositions.map((pos) => {
                    const rowKey = `rv-m-${pos.assetClass}-${pos.ticker}`;
                    return (
                      <div key={rowKey} className="min-w-0 space-y-2 px-3.5 py-3 text-xs">
                        <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-semibold">
                                {pos.ticker}
                              </span>
                              <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                                {ASSET_CLASS_META[pos.assetClass].singularLabel}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground font-numeric">
                              {formatQuantity(pos.quantity)} · PM{" "}
                              <Money value={pos.averagePrice} currency={pos.currency} />
                            </p>
                          </div>
                          <p className="shrink-0 font-semibold">
                            <Money value={pos.totalCost} currency={pos.currency} />
                          </p>
                        </div>

                        <p className="rounded border bg-muted/20 px-2.5 py-1.5 font-mono text-[10px] break-words text-muted-foreground">
                          {pos.discriminationText}
                        </p>

                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            void handleCopySingle(
                              rowKey,
                              pos.discriminationText,
                              pos.ticker,
                            )
                          }
                          className="w-full"
                        >
                          {copiedKey === rowKey ? (
                            <Check className="size-3 text-gain" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          Copiar discriminação
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Renda Fixa */}
            {report.fixedIncomePositions.length > 0 && (
              <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
                <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2 text-xs">
                  <span className="font-semibold">Renda Fixa</span>
                  <span className="font-numeric font-medium">
                    <Money value={report.totalFixedIncomeCostBrl} />
                  </span>
                </div>

                <div className="divide-y">
                  {report.fixedIncomePositions.map((fi) => {
                    const rowKey = `fi-${fi.id}`;
                    return (
                      <div key={rowKey} className="min-w-0 space-y-1.5 px-3.5 py-3 text-xs md:px-4">
                        <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-medium">{fi.name}</span>
                              {fi.isTaxExempt && (
                                <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                                  Isento IR
                                </Badge>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
                              {fi.issuer ? `${fi.issuer} · ` : ""}Aplicado em{" "}
                              {formatIsoDateBR(fi.appliedAt)}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold">
                            <Money value={fi.investedAmount} />
                          </span>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="min-w-0 flex-1 font-mono text-[10px] break-words text-muted-foreground">
                            {fi.discriminationText}
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              void handleCopySingle(rowKey, fi.discriminationText, fi.name)
                            }
                            className="w-full shrink-0 sm:w-auto"
                          >
                            {copiedKey === rowKey ? (
                              <Check className="size-3 text-gain" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                            Copiar discriminação
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>
        )}
      </section>

      {/* 2) Vendas & Radar DARF */}
      <section className="w-full min-w-0 space-y-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">
            2. Vendas & Radar DARF ({report.year})
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Apenas meses com vendas realizadas. Prejuízos acumulados são compensados automaticamente.
          </p>
        </div>

        {!hasAnySale ? (
          <Card className="px-4 py-6 text-center text-xs text-muted-foreground">
            Nenhuma venda registrada em {report.year}.
          </Card>
        ) : (
          <div className="space-y-3">
            {/* FIIs (20%, cód. 6015) */}
            {report.fiiMonthlySales.length > 0 && (
              <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
                  <span className="font-semibold">FIIs (20% · Cód. 6015 · Sem isenção)</span>
                  <span className="text-[11px] text-muted-foreground font-numeric">
                    Prejuízo a compensar:{" "}
                    <Money
                      value={report.endingAccumulatedFiiLossBrl}
                      className="font-medium text-foreground"
                    />
                  </span>
                </div>

                {/* Desktop */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/20 text-left text-[11px] text-muted-foreground">
                        <th className="px-4 py-2 font-medium">Mês</th>
                        <th className="px-4 py-2 text-right font-medium">Vendas</th>
                        <th className="px-4 py-2 text-right font-medium">Resultado</th>
                        <th className="px-4 py-2 text-right font-medium">Prej. Compensado</th>
                        <th className="px-4 py-2 text-right font-medium">Base Tributável</th>
                        <th className="px-4 py-2 text-right font-medium">DARF Est. (20%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.fiiMonthlySales.map((row) => (
                        <tr key={row.monthKey}>
                          <td className="px-4 py-2.5 font-medium font-numeric">
                            {row.monthLabel}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.totalSoldBrl} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.netResultBrl} signed tone />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.lossCompensatedBrl} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.taxableBaseBrl} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            <Money value={row.estimatedDarfBrl} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile 375px */}
                <div className="divide-y md:hidden">
                  {report.fiiMonthlySales.map((row) => (
                    <div key={row.monthKey} className="space-y-1.5 px-3.5 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold font-numeric">{row.monthLabel}</span>
                        <span className="font-semibold">
                          DARF <Money value={row.estimatedDarfBrl} />
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[11px] text-muted-foreground font-numeric">
                        <p>
                          Vendas: <Money value={row.totalSoldBrl} className="text-foreground" />
                        </p>
                        <p className="text-right">
                          Result.: <Money value={row.netResultBrl} signed tone />
                        </p>
                        <p>
                          Compens.: <Money value={row.lossCompensatedBrl} />
                        </p>
                        <p className="text-right">
                          Base: <Money value={row.taxableBaseBrl} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Ações BR (regra R$ 20k) */}
            {report.stockBrMonthlySales.length > 0 && (
              <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
                  <span className="font-semibold">Ações BR (15% · Regra R$ 20k)</span>
                  <span className="text-[11px] text-muted-foreground font-numeric">
                    Prejuízo a compensar:{" "}
                    <Money
                      value={report.endingAccumulatedStockLossBrl}
                      className="font-medium text-foreground"
                    />
                  </span>
                </div>

                {/* Desktop */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/20 text-left text-[11px] text-muted-foreground">
                        <th className="px-4 py-2 font-medium">Mês</th>
                        <th className="px-4 py-2 text-right font-medium">Vendas</th>
                        <th className="px-4 py-2 text-right font-medium">Resultado</th>
                        <th className="px-4 py-2 font-medium">Status</th>
                        <th className="px-4 py-2 text-right font-medium">Base Tributável</th>
                        <th className="px-4 py-2 text-right font-medium">DARF Est. (15%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.stockBrMonthlySales.map((row) => (
                        <tr key={row.monthKey}>
                          <td className="px-4 py-2.5 font-medium font-numeric">
                            {row.monthLabel}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.totalSoldBrl} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.netResultBrl} signed tone />
                          </td>
                          <td className="px-4 py-2.5">
                            {row.aboveExemptionLimit ? (
                              <Badge
                                variant="outline"
                                className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                              >
                                Acima de R$ 20k
                              </Badge>
                            ) : row.isExempt ? (
                              <Badge
                                variant="outline"
                                className="h-4 border-gain/40 bg-gain/10 px-1.5 text-[10px] text-gain"
                              >
                                Isento (≤ R$ 20k)
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                                ≤ R$ 20k
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Money value={row.taxableBaseBrl} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            <Money value={row.estimatedDarfBrl} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile 375px */}
                <div className="divide-y md:hidden">
                  {report.stockBrMonthlySales.map((row) => (
                    <div key={row.monthKey} className="space-y-1.5 px-3.5 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold font-numeric">{row.monthLabel}</span>
                          {row.aboveExemptionLimit ? (
                            <Badge
                              variant="outline"
                              className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                            >
                              Acima de R$ 20k
                            </Badge>
                          ) : row.isExempt ? (
                            <Badge
                              variant="outline"
                              className="h-4 border-gain/40 bg-gain/10 px-1.5 text-[10px] text-gain"
                            >
                              Isento (≤ R$ 20k)
                            </Badge>
                          ) : null}
                        </div>
                        <span className="font-semibold">
                          DARF <Money value={row.estimatedDarfBrl} />
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[11px] text-muted-foreground font-numeric">
                        <p>
                          Vendas: <Money value={row.totalSoldBrl} className="text-foreground" />
                        </p>
                        <p className="text-right">
                          Result.: <Money value={row.netResultBrl} signed tone />
                        </p>
                        <p>
                          Compens.: <Money value={row.lossCompensatedBrl} />
                        </p>
                        <p className="text-right">
                          Base: <Money value={row.taxableBaseBrl} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Outras classes com vendas no ano */}
            {report.otherClassSales.length > 0 && (
              <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
                <div className="border-b bg-muted/30 px-4 py-2 text-xs font-semibold">
                  Outras Classes (Conferência)
                </div>
                <div className="divide-y">
                  {report.otherClassSales.map((row) => (
                    <div
                      key={`${row.monthKey}-${row.assetClass}`}
                      className="flex min-w-0 items-center justify-between gap-2 px-3.5 py-2.5 text-xs md:px-4"
                    >
                      <div className="min-w-0">
                        <p className="font-medium font-numeric">
                          {row.monthLabel} · {ASSET_CLASS_META[row.assetClass].label}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Vendas: <Money value={row.totalSoldBrl} />
                        </p>
                      </div>
                      <span className="shrink-0 font-medium">
                        <Money value={row.netResultBrl} signed tone />
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}
      </section>

      {/* 3) Proventos Confirmados no Ano (Isentos vs. JCP) */}
      <section className="w-full min-w-0 space-y-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">
            3. Proventos Confirmados em {report.year}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Separados entre Rendimentos Isentos e Tributação Exclusiva (JCP).
          </p>
        </div>

        {!hasAnyDividend ? (
          <Card className="px-4 py-6 text-center text-xs text-muted-foreground">
            Nenhum provento confirmado com pagamento em {report.year}.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Isentos */}
            <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
              <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2 text-xs">
                <span className="font-semibold">Isentos (Dividendos / FIIs)</span>
                <span className="font-semibold">
                  <Money value={report.totalExemptDividendsBrl} />
                </span>
              </div>
              {report.exemptDividendsByTicker.length === 0 ? (
                <p className="px-4 py-4 text-center text-xs text-muted-foreground">
                  Nenhum rendimento isento no ano.
                </p>
              ) : (
                <div className="divide-y">
                  {report.exemptDividendsByTicker.map((row) => (
                    <div
                      key={`ex-${row.ticker}`}
                      className="flex min-w-0 items-center justify-between gap-2 px-4 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold">{row.ticker}</span>
                        <span className="ml-2 text-[11px] text-muted-foreground font-numeric">
                          {row.paymentsCount}x
                        </span>
                      </div>
                      <span className="shrink-0 font-medium">
                        <Money value={row.totalBrl} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* JCP */}
            <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
              <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2 text-xs">
                <span className="font-semibold">Tributação Exclusiva (JCP)</span>
                <span className="font-semibold">
                  <Money value={report.totalJcpDividendsBrl} />
                </span>
              </div>
              {report.jcpDividendsByTicker.length === 0 ? (
                <p className="px-4 py-4 text-center text-xs text-muted-foreground">
                  Nenhum JCP recebido no ano.
                </p>
              ) : (
                <div className="divide-y">
                  {report.jcpDividendsByTicker.map((row) => (
                    <div
                      key={`jcp-${row.ticker}`}
                      className="flex min-w-0 items-center justify-between gap-2 px-4 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold">{row.ticker}</span>
                        <span className="ml-2 text-[11px] text-muted-foreground font-numeric">
                          {row.paymentsCount}x
                        </span>
                      </div>
                      <span className="shrink-0 font-medium">
                        <Money value={row.totalBrl} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </section>
    </div>
  );
}
