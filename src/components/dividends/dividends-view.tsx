"use client";

import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AddDividendDialog } from "@/components/dividends/add-dividend-dialog";
import { ConfirmedDividendsList } from "@/components/dividends/confirmed-dividends-list";
import { DividendsMonthlyTable } from "@/components/dividends/dividends-monthly-table";
import { DividendsRankingCard } from "@/components/dividends/dividends-ranking-card";
import { PendingDividendsQueue } from "@/components/dividends/pending-dividends-queue";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui-lastro/money";
import type {
  DividendSyncSummary,
  DividendsOverview,
} from "@/lib/dividends/types";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export function DividendsView({ overview }: { overview: DividendsOverview }) {
  const router = useRouter();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);

  async function handleSyncDividends() {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await fetch("/api/dividends/sync", { method: "POST" });
      const data = (await res.json().catch(() => null)) as
        | (DividendSyncSummary & { error?: string })
        | null;

      if (!res.ok || !data) {
        toast.error(
          data?.error ?? "Não foi possível buscar novos proventos agora.",
        );
        return;
      }

      if (data.checkedAssets === 0) {
        toast.info("Cadastre ativos de renda variável para buscar proventos.");
      } else if (data.newPendingCount > 0) {
        toast.success(
          `${data.newPendingCount} ${
            data.newPendingCount === 1
              ? "novo provento entrou"
              : "novos proventos entraram"
          } na fila de confirmação.`,
        );
      } else {
        toast.info("Nenhum provento novo encontrado nos últimos 90 dias.");
      }

      if (data.failedSymbols.length > 0) {
        toast.warning(
          `Não foi possível consultar: ${data.failedSymbols.join(", ")}.`,
        );
      }

      router.refresh();
    } catch {
      toast.error("Erro de conexão ao buscar novos proventos.");
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="hidden text-xl font-semibold tracking-tight md:block">
            Proventos
          </h1>
          <p className="text-xs text-muted-foreground md:mt-1">
            Dividendos, JCP e rendimentos confirmados com detecção automática.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSyncing}
            onClick={() => void handleSyncDividends()}
            className="flex-1 sm:flex-initial"
          >
            <RefreshCw
              className={cn("size-4", isSyncing && "animate-spin")}
            />
            Buscar novos
          </Button>

          <Button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="flex-1 sm:flex-initial"
          >
            <Plus className="size-4" />
            Provento
          </Button>
        </div>
      </div>

      {/* Alerta discreto caso falte USD/BRL */}
      {overview.missingFxRate && (
        <div className="flex items-start gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>
            Cotação USD/BRL indisponível no momento. Proventos em dólar não
            estão convertidos nos totalizadores em reais.
          </span>
        </div>
      )}

      {/* 4 KPIs no topo */}
      <section
        aria-label="Resumo de proventos"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4"
      >
        <Card className="min-w-0 gap-1.5 px-4 py-4 md:px-5 md:py-5">
          <p className="truncate text-xs font-medium text-muted-foreground">
            Recebido no Mês
          </p>
          <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
            <Money
              value={overview.monthTotalBrl}
              className={overview.monthTotalBrl > 0 ? "text-gain" : undefined}
            />
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Mês calendário atual
          </p>
        </Card>

        <Card className="min-w-0 gap-1.5 px-4 py-4 md:px-5 md:py-5">
          <p className="truncate text-xs font-medium text-muted-foreground">
            Recebido no Ano
          </p>
          <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
            <Money
              value={overview.yearTotalBrl}
              className={overview.yearTotalBrl > 0 ? "text-gain" : undefined}
            />
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Acumulado no ano
          </p>
        </Card>

        <Card className="min-w-0 gap-1.5 px-4 py-4 md:px-5 md:py-5">
          <p className="truncate text-xs font-medium text-muted-foreground">
            Média Mensal (12m)
          </p>
          <p className="truncate text-xl font-semibold tracking-tight md:text-2xl">
            <Money value={overview.monthlyAverage12mBrl} />
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Total 12m: <Money value={overview.last12MonthsTotalBrl} />
          </p>
        </Card>

        <Card className="min-w-0 gap-1.5 px-4 py-4 md:px-5 md:py-5">
          <p className="truncate text-xs font-medium text-muted-foreground">
            Yield on Cost (12m)
          </p>
          <p
            className={cn(
              "truncate text-xl font-semibold tracking-tight font-numeric md:text-2xl",
              overview.portfolioYoC12m !== null && overview.portfolioYoC12m > 0
                ? "text-gain"
                : undefined,
            )}
          >
            {overview.portfolioYoC12m !== null
              ? formatPercent(overview.portfolioYoC12m)
              : "—"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            sobre <Money value={overview.eligibleInvestedBrl} /> em RV
          </p>
        </Card>
      </section>

      {/* Fila de confirmação rápida (sempre no topo quando houver pendentes) */}
      <PendingDividendsQueue items={overview.pendingQueue} />

      {/* Resumo mensal tabular (últimos 12 meses) */}
      <DividendsMonthlyTable
        series={overview.monthlySeries}
        total12mBrl={overview.last12MonthsTotalBrl}
      />

      {/* Ranking tabular de pagadores por ativo */}
      <DividendsRankingCard ranking={overview.assetRanking} />

      {/* Histórico de proventos confirmados */}
      <ConfirmedDividendsList
        items={overview.confirmedList}
        onAddManual={() => setIsAddOpen(true)}
      />

      {/* Modal de lançamento manual rápido */}
      <AddDividendDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        assetOptions={overview.assetOptions}
      />
    </div>
  );
}
