"use client";

import { ArrowDownLeft, ArrowUpRight, Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  deleteVariableTransaction,
  getAssetTransactions,
} from "@/app/actions/portfolio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatQuantity } from "@/lib/format";
import {
  ASSET_CLASS_META,
  formatIsoDateBR,
  type VariableAssetPosition,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type { Transaction, TransactionType } from "@/types/database";

export function AssetDetailDialog({
  asset,
  open,
  onOpenChange,
  onQuickTrade,
}: {
  asset: VariableAssetPosition | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onQuickTrade: (asset: VariableAssetPosition, type: TransactionType) => void;
}) {
  return (
    <Dialog open={open && asset !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && asset && (
          <AssetDetailDialogBody
            key={asset.id}
            asset={asset}
            onClose={() => onOpenChange(false)}
            onQuickTrade={onQuickTrade}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssetDetailDialogBody({
  asset,
  onClose,
  onQuickTrade,
}: {
  asset: VariableAssetPosition;
  onClose: () => void;
  onQuickTrade: (asset: VariableAssetPosition, type: TransactionType) => void;
}) {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoadingTx, setIsLoadingTx] = useState(true);
  const [txError, setTxError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAssetTransactions(asset.id)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setTxError(res.error ?? "Não foi possível carregar os lançamentos.");
          setTransactions([]);
          return;
        }
        setTxError(null);
        setTransactions(res.data ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setTxError("Erro ao carregar histórico.");
        setTransactions([]);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingTx(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [asset.id]);

  async function handleDeleteTransaction(txId: string) {
    if (deletingId) return;
    setDeletingId(txId);
    try {
      const res = await deleteVariableTransaction(txId);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível excluir o lançamento.");
        return;
      }

      toast.success("Lançamento excluído. Posição recalculada.");
      setConfirmDeleteId(null);

      const remaining = transactions.filter((t) => t.id !== txId);
      setTransactions(remaining);
      router.refresh();

      if (remaining.length === 0) {
        onClose();
      }
    } catch {
      toast.error("Erro inesperado ao excluir lançamento.");
    } finally {
      setDeletingId(null);
    }
  }

  const isUsd = asset.currency === "USD";
  const classMeta = ASSET_CLASS_META[asset.assetClass];

  return (
    <>
      <DialogHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <DialogTitle className="font-mono text-lg font-semibold tracking-tight">
            {asset.ticker}
          </DialogTitle>
          <Badge variant="outline">{classMeta.singularLabel}</Badge>
          {isUsd && <Badge variant="secondary">USD</Badge>}
        </div>
        <DialogDescription className="truncate">
          {asset.name ?? "Ativo em custódia"}
        </DialogDescription>
      </DialogHeader>

      {/* Resumo da posição */}
      <div className="grid w-full min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="min-w-0 rounded-lg border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">Posição atual</p>
          <p className="mt-1 truncate text-base font-semibold tracking-tight">
            <Money value={asset.currentValueBrl} />
          </p>
          {isUsd && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              <Money value={asset.currentValueNative} currency="USD" />
            </p>
          )}
        </div>

        <div className="min-w-0 rounded-lg border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">Resultado acumulado</p>
          <p className="mt-1 truncate text-base font-semibold tracking-tight">
            <Money value={asset.gainBrl} signed tone />
          </p>
          <p className="mt-0.5 truncate text-xs">
            <Percent value={asset.gainPercent} signed tone />
            {isUsd && (
              <span className="ml-1.5 text-muted-foreground">
                (<Money value={asset.gainNative} currency="USD" signed />)
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Métricas detalhadas */}
      <div className="grid w-full min-w-0 grid-cols-2 gap-2.5 rounded-lg border p-3 text-xs sm:grid-cols-3">
        <div className="min-w-0">
          <p className="text-muted-foreground">Quantidade</p>
          <p className="mt-0.5 truncate font-medium font-numeric">
            {formatQuantity(asset.quantity)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-muted-foreground">Preço médio</p>
          <p className="mt-0.5 truncate font-medium">
            <Money value={asset.averagePrice} currency={asset.currency} />
          </p>
        </div>
        <div className="col-span-2 min-w-0 border-t pt-2 sm:col-span-1 sm:border-t-0 sm:pt-0">
          <p className="text-muted-foreground">Cotação atual</p>
          {asset.isQuoteMissing ? (
            <p className="mt-0.5 text-muted-foreground">Sem cotação</p>
          ) : (
            <p className="mt-0.5 truncate font-medium">
              <Money value={asset.currentPrice} currency={asset.currency} />{" "}
              {asset.changePercent !== null && (
                <Percent
                  value={asset.changePercent}
                  signed
                  tone
                  className="text-[11px]"
                />
              )}
            </p>
          )}
        </div>
      </div>

      {/* Ações rápidas */}
      <div className="grid w-full min-w-0 grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-w-0"
          onClick={() => onQuickTrade(asset, "buy")}
        >
          <Plus className="size-4 shrink-0" /> Comprar
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-w-0"
          onClick={() => onQuickTrade(asset, "sell")}
        >
          <Minus className="size-4 shrink-0" /> Vender
        </Button>
      </div>

      <Separator />

      {/* Histórico de lançamentos */}
      <div className="w-full min-w-0 space-y-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-tight uppercase text-muted-foreground">
            Lançamentos
          </h3>
          {!isLoadingTx && (
            <span className="text-xs text-muted-foreground font-numeric">
              {transactions.length}
            </span>
          )}
        </div>

        {isLoadingTx ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ) : txError ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs break-words text-destructive">
            {txError}
          </p>
        ) : transactions.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            Nenhum lançamento encontrado para este ativo.
          </p>
        ) : (
          <div className="w-full min-w-0 divide-y rounded-lg border">
            {transactions.map((tx) => {
              const isBuy = tx.type === "buy";
              const unitPrice = Number(tx.unit_price);
              const totalNative = Number(tx.quantity) * unitPrice;
              const isConfirming = confirmDeleteId === tx.id;
              const isDeleting = deletingId === tx.id;

              return (
                <div key={tx.id} className="min-w-0 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-md border",
                          isBuy ? "text-gain" : "text-loss",
                        )}
                      >
                        {isBuy ? (
                          <ArrowDownLeft className="size-3.5" />
                        ) : (
                          <ArrowUpRight className="size-3.5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {isBuy ? "Compra" : "Venda"} ·{" "}
                          <span className="font-numeric">
                            {formatQuantity(Number(tx.quantity))}
                          </span>{" "}
                          a{" "}
                          <Money
                            value={unitPrice}
                            currency={asset.currency}
                          />
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground font-numeric">
                          {formatIsoDateBR(tx.executed_at)}
                          {Number(tx.fees) > 0 && (
                            <>
                              {" "}
                              · Taxas:{" "}
                              <Money
                                value={Number(tx.fees)}
                                currency={asset.currency}
                              />
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-medium">
                        <Money value={totalNative} currency={asset.currency} />
                      </span>
                      {!isConfirming && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Excluir lançamento"
                          onClick={() => setConfirmDeleteId(tx.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5">
                      <span className="text-[11px] text-destructive">
                        Excluir e recalcular PM?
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
                          onClick={() => void handleDeleteTransaction(tx.id)}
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
        )}
      </div>
    </>
  );
}
