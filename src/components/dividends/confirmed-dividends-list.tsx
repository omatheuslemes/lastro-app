"use client";

import { Loader2, ReceiptText, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { deleteDividend } from "@/app/actions/dividends";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui-lastro/empty-state";
import { Money } from "@/components/ui-lastro/money";
import {
  DIVIDEND_TYPE_SHORT_LABELS,
  type DividendItem,
} from "@/lib/dividends/types";
import { formatIsoDateBR, getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

type PeriodFilter = "all" | "month" | "year";

export function ConfirmedDividendsList({
  items,
  onAddManual,
}: {
  items: DividendItem[];
  onAddManual: () => void;
}) {
  const router = useRouter();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayIso = getTodayIsoSaoPaulo();
  const currentMonthKey = todayIso.slice(0, 7);
  const currentYear = todayIso.slice(0, 4);

  const filteredItems = useMemo(() => {
    if (periodFilter === "month") {
      return items.filter((item) =>
        item.paymentDate.startsWith(currentMonthKey),
      );
    }
    if (periodFilter === "year") {
      return items.filter((item) => item.paymentDate.startsWith(currentYear));
    }
    return items;
  }, [currentMonthKey, currentYear, items, periodFilter]);

  async function handleDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await deleteDividend(id);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível excluir o provento.");
        return;
      }
      toast.success("Provento excluído.");
      setConfirmDeleteId(null);
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao excluir provento.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">
            Histórico de Proventos Confirmados
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
            {filteredItems.length}{" "}
            {filteredItems.length === 1 ? "lançamento" : "lançamentos"}
          </p>
        </div>

        {/* Filtro simples por período */}
        <div
          role="tablist"
          aria-label="Filtrar histórico por período"
          className="inline-flex w-fit items-center gap-1 rounded-lg border bg-card p-1"
        >
          {(
            [
              { key: "month", label: "Este mês" },
              { key: "year", label: "Este ano" },
              { key: "all", label: "Todos" },
            ] as const
          ).map((opt) => {
            const active = periodFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriodFilter(opt.key)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-xs font-medium transition-colors",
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

      {filteredItems.length === 0 ? (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title={
              items.length === 0
                ? "Nenhum provento confirmado"
                : "Sem recebimentos neste período"
            }
            description={
              items.length === 0
                ? "Busque eventos automáticos ou registre manualmente seus dividendos, JCP e rendimentos."
                : "Tente selecionar outro período acima para visualizar lançamentos anteriores."
            }
          >
            {items.length === 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={onAddManual}
                className="mt-4"
              >
                Registrar provento
              </Button>
            )}
          </EmptyState>
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Desktop: tabela alinhada */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-4 py-2.5 font-medium">Ativo</th>
                  <th className="px-4 py-2.5 font-medium">Tipo</th>
                  <th className="px-4 py-2.5 font-medium">Origem</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Valor Líquido
                  </th>
                  <th className="w-24 px-4 py-2.5 text-right font-medium">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredItems.map((item) => {
                  const isConfirming = confirmDeleteId === item.id;
                  const isDeleting = deletingId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 text-xs text-muted-foreground font-numeric">
                        {formatIsoDateBR(item.paymentDate)}
                      </td>

                      <td className="max-w-[220px] px-4 py-3">
                        <span className="font-mono font-semibold tracking-tight">
                          {item.ticker}
                        </span>
                        {item.notes && (
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {item.notes}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[11px]">
                          {DIVIDEND_TYPE_SHORT_LABELS[item.dividendType]}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {item.source === "auto" ? "Auto" : "Manual"}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <p className="font-semibold text-gain">
                          <Money
                            value={item.totalNetAmount}
                            currency={item.currency}
                          />
                        </p>
                        {item.currency === "USD" && item.totalNetAmountBrl > 0 && (
                          <p className="text-[11px] text-muted-foreground">
                            ≈ <Money value={item.totalNetAmountBrl} />
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Não
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="xs"
                              disabled={isDeleting}
                              onClick={() => void handleDelete(item.id)}
                            >
                              {isDeleting && (
                                <Loader2 className="size-3 animate-spin" />
                              )}
                              Sim
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Excluir provento de ${item.ticker}`}
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile: lista densa */}
          <div className="divide-y md:hidden">
            {filteredItems.map((item) => {
              const isConfirming = confirmDeleteId === item.id;
              const isDeleting = deletingId === item.id;

              return (
                <div key={item.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm font-semibold tracking-tight">
                          {item.ticker}
                        </span>
                        <Badge
                          variant="outline"
                          className="h-4 px-1.5 text-[10px]"
                        >
                          {DIVIDEND_TYPE_SHORT_LABELS[item.dividendType]}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground font-numeric">
                        {formatIsoDateBR(item.paymentDate)} ·{" "}
                        {item.source === "auto" ? "Auto" : "Manual"}
                      </p>
                      {item.notes && (
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <p className="text-sm font-semibold text-gain">
                          <Money
                            value={item.totalNetAmount}
                            currency={item.currency}
                          />
                        </p>
                        {item.currency === "USD" && item.totalNetAmountBrl > 0 && (
                          <p className="text-[11px] text-muted-foreground">
                            ≈ <Money value={item.totalNetAmountBrl} />
                          </p>
                        )}
                      </div>

                      {!isConfirming && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Excluir provento de ${item.ticker}`}
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5">
                      <span className="text-[11px] text-destructive">
                        Excluir este provento?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="xs"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(item.id)}
                        >
                          {isDeleting && (
                            <Loader2 className="size-3 animate-spin" />
                          )}
                          Confirmar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </section>
  );
}
