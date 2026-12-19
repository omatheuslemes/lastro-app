"use client";

import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Loader2,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  applyCorporateEvent,
  deleteCorporateEvent,
  deleteVariableTransaction,
  getAssetCorporateEvents,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Money, Percent } from "@/components/ui-lastro/money";
import { formatQuantity } from "@/lib/format";
import { previewCorporateEvent } from "@/lib/portfolio/corporate-events";
import {
  ASSET_CLASS_META,
  formatIsoDateBR,
  getTodayIsoSaoPaulo,
  parseLocaleDecimal,
  type VariableAssetPosition,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type {
  CorporateEvent,
  CorporateEventType,
  Transaction,
  TransactionType,
} from "@/types/database";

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

  // Eventos corporativos (split / inplit)
  const [events, setEvents] = useState<CorporateEvent[]>([]);
  const [isEventFormOpen, setIsEventFormOpen] = useState(false);
  const [eventType, setEventType] = useState<CorporateEventType>("split");
  const [ratioFromRaw, setRatioFromRaw] = useState("1");
  const [ratioToRaw, setRatioToRaw] = useState("10");
  const [eventDate, setEventDate] = useState(() => getTodayIsoSaoPaulo());
  const [eventNotes, setEventNotes] = useState("");
  const [eventError, setEventError] = useState<string | null>(null);
  const [isApplyingEvent, setIsApplyingEvent] = useState(false);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      getAssetTransactions(asset.id),
      getAssetCorporateEvents(asset.ticker, asset.assetClass),
    ])
      .then(([txRes, evRes]) => {
        if (cancelled) return;
        if (!txRes.ok) {
          setTxError(txRes.error ?? "Não foi possível carregar os lançamentos.");
          setTransactions([]);
        } else {
          setTxError(null);
          setTransactions(txRes.data ?? []);
        }

        if (evRes.ok) {
          setEvents(evRes.data ?? []);
        } else {
          setEvents([]);
        }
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
  }, [asset.id, asset.ticker, asset.assetClass]);

  const parsedRatioFrom = parseLocaleDecimal(ratioFromRaw);
  const parsedRatioTo = parseLocaleDecimal(ratioToRaw);

  const eventPreview = useMemo(
    () =>
      previewCorporateEvent({
        currentQuantity: asset.quantity,
        currentAveragePrice: asset.averagePrice,
        ratioFrom: Number.isFinite(parsedRatioFrom) ? parsedRatioFrom : 0,
        ratioTo: Number.isFinite(parsedRatioTo) ? parsedRatioTo : 0,
        assetClass: asset.assetClass,
      }),
    [asset.quantity, asset.averagePrice, asset.assetClass, parsedRatioFrom, parsedRatioTo],
  );

  function handleEventTypeChange(nextType: CorporateEventType) {
    setEventType(nextType);
    setEventError(null);
    if (nextType === "split") {
      setRatioFromRaw("1");
      setRatioToRaw("10");
    } else {
      setRatioFromRaw("10");
      setRatioToRaw("1");
    }
  }

  async function handleApplyCorporateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (isApplyingEvent) return;
    setEventError(null);

    if (!Number.isFinite(parsedRatioFrom) || parsedRatioFrom <= 0) {
      setEventError("Informe um valor De maior que zero.");
      return;
    }
    if (!Number.isFinite(parsedRatioTo) || parsedRatioTo <= 0) {
      setEventError("Informe um valor Para maior que zero.");
      return;
    }
    if (parsedRatioFrom === parsedRatioTo) {
      setEventError("Os valores De e Para devem ser diferentes.");
      return;
    }
    if (eventType === "split" && parsedRatioTo <= parsedRatioFrom) {
      setEventError("No desdobramento, Para deve ser maior que De (ex.: 1 → 10).");
      return;
    }
    if (eventType === "inplit" && parsedRatioFrom <= parsedRatioTo) {
      setEventError("No grupamento, De deve ser maior que Para (ex.: 10 → 1).");
      return;
    }
    if (!eventDate.trim()) {
      setEventError("Informe a data do evento.");
      return;
    }

    setIsApplyingEvent(true);
    try {
      const res = await applyCorporateEvent({
        ticker: asset.ticker,
        assetClass: asset.assetClass,
        eventType,
        ratioFrom: parsedRatioFrom,
        ratioTo: parsedRatioTo,
        eventDate,
        notes: eventNotes.trim() || null,
      });

      if (!res.ok || !res.data) {
        setEventError(res.error ?? "Não foi possível aplicar o evento.");
        return;
      }

      setEvents((prev) =>
        [res.data!, ...prev].sort((a, b) =>
          b.event_date.localeCompare(a.event_date),
        ),
      );
      setIsEventFormOpen(false);
      setEventNotes("");
      toast.success(
        eventType === "split"
          ? "Desdobramento aplicado. Posição recalculada."
          : "Grupamento aplicado. Posição recalculada.",
      );
      if (res.warning) {
        toast.warning(res.warning);
      }
      router.refresh();
    } catch {
      setEventError("Erro inesperado ao aplicar o evento.");
    } finally {
      setIsApplyingEvent(false);
    }
  }

  async function handleDeleteCorporateEvent(eventId: string) {
    if (deletingEventId) return;
    setDeletingEventId(eventId);
    try {
      const res = await deleteCorporateEvent(eventId);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível excluir o evento.");
        return;
      }
      setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
      setConfirmDeleteEventId(null);
      toast.success("Evento removido. Posição e PM recalculados.");
      router.refresh();
    } catch {
      toast.error("Erro inesperado ao excluir evento.");
    } finally {
      setDeletingEventId(null);
    }
  }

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
      <div className="space-y-2">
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

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setIsEventFormOpen((prev) => !prev);
            setEventError(null);
          }}
          className="h-8 w-full justify-center gap-1.5 border border-dashed text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftRight className="size-3.5 shrink-0" />
          Desdobramento / Grupamento
        </Button>

        {isEventFormOpen && (
          <form
            onSubmit={handleApplyCorporateEvent}
            className="w-full min-w-0 space-y-3 overflow-hidden rounded-lg border bg-muted/20 p-3 text-xs"
          >
            <div className="grid w-full min-w-0 grid-cols-2 rounded-md border bg-muted p-0.5">
              {(
                [
                  { key: "split", label: "Desdobramento" },
                  { key: "inplit", label: "Grupamento" },
                ] as const
              ).map((option) => {
                const selected = eventType === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => handleEventTypeChange(option.key)}
                    className={cn(
                      "h-8 min-w-0 truncate rounded px-2 text-xs font-medium transition-colors",
                      selected
                        ? "border border-border bg-card text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="grid w-full min-w-0 grid-cols-3 gap-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="corp-ev-from" className="text-[11px] text-muted-foreground">
                  De
                </Label>
                <Input
                  id="corp-ev-from"
                  type="text"
                  inputMode="decimal"
                  value={ratioFromRaw}
                  onChange={(e) => setRatioFromRaw(e.target.value)}
                  placeholder={eventType === "split" ? "1" : "10"}
                  className="h-9 text-base font-numeric sm:text-sm"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <Label htmlFor="corp-ev-to" className="text-[11px] text-muted-foreground">
                  Para
                </Label>
                <Input
                  id="corp-ev-to"
                  type="text"
                  inputMode="decimal"
                  value={ratioToRaw}
                  onChange={(e) => setRatioToRaw(e.target.value)}
                  placeholder={eventType === "split" ? "10" : "1"}
                  className="h-9 text-base font-numeric sm:text-sm"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <Label htmlFor="corp-ev-date" className="text-[11px] text-muted-foreground">
                  Data
                </Label>
                <Input
                  id="corp-ev-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="h-9 px-2 text-base font-numeric sm:text-sm"
                />
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <Label htmlFor="corp-ev-notes" className="text-[11px] text-muted-foreground">
                Observação (opcional)
              </Label>
              <Input
                id="corp-ev-notes"
                value={eventNotes}
                onChange={(e) => setEventNotes(e.target.value)}
                placeholder={
                  eventType === "split"
                    ? "Ex.: Split 1:10 aprovado em AGE"
                    : "Ex.: Grupamento 10:1"
                }
                className="h-9 text-base sm:text-sm"
              />
            </div>

            {/* Prévia instantânea */}
            {eventPreview.valid && (
              <div className="space-y-1.5 rounded-md border bg-card px-2.5 py-2 text-[11px]">
                <p className="font-medium text-foreground">
                  Prévia ({eventType === "split" ? "Desdobramento" : "Grupamento"}{" "}
                  <span className="font-numeric">
                    {formatQuantity(parsedRatioFrom)} → {formatQuantity(parsedRatioTo)}
                  </span>
                  )
                </p>
                <div className="grid grid-cols-1 gap-1 text-muted-foreground sm:grid-cols-2 font-numeric">
                  <p className="truncate">
                    Qtd:{" "}
                    <span className="text-foreground">
                      {formatQuantity(eventPreview.quantityBefore)}
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold text-foreground">
                      {formatQuantity(eventPreview.quantityAfter)}
                    </span>
                  </p>
                  <p className="truncate">
                    PM:{" "}
                    <Money value={eventPreview.averagePriceBefore} currency={asset.currency} />{" "}
                    →{" "}
                    <Money
                      value={eventPreview.averagePriceAfter}
                      currency={asset.currency}
                      className="font-semibold text-foreground"
                    />
                  </p>
                </div>
                <p className="text-muted-foreground">
                  Custo total:{" "}
                  <Money
                    value={eventPreview.totalInvested}
                    currency={asset.currency}
                    className="font-medium text-foreground"
                  />{" "}
                  (inalterado)
                </p>

                {eventPreview.fractionalWarning && (
                  <p className="flex items-start gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    <span className="min-w-0 break-words">
                      {eventPreview.fractionalWarning}
                    </span>
                  </p>
                )}
              </div>
            )}

            {eventError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
                {eventError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={isApplyingEvent}
                onClick={() => {
                  setIsEventFormOpen(false);
                  setEventError(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="xs"
                disabled={isApplyingEvent}
              >
                {isApplyingEvent && <Loader2 className="size-3 animate-spin" />}
                Aplicar evento
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Lista compacta de eventos corporativos aplicados */}
      {events.length > 0 && (
        <>
          <Separator />
          <div className="w-full min-w-0 space-y-2">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-tight uppercase text-muted-foreground">
                Eventos Corporativos
              </h3>
              <span className="text-xs text-muted-foreground font-numeric">
                {events.length}
              </span>
            </div>

            <div className="w-full min-w-0 divide-y rounded-lg border">
              {events.map((ev) => {
                const isSplit = ev.event_type === "split";
                const isConfirming = confirmDeleteEventId === ev.id;
                const isDeleting = deletingEventId === ev.id;

                return (
                  <div key={ev.id} className="min-w-0 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {isSplit ? "Desdobramento" : "Grupamento"} ·{" "}
                          <span className="font-numeric">
                            {formatQuantity(Number(ev.ratio_from))} →{" "}
                            {formatQuantity(Number(ev.ratio_to))}
                          </span>
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground font-numeric">
                          {formatIsoDateBR(ev.event_date)}
                          {ev.notes ? ` · ${ev.notes}` : ""}
                        </p>
                      </div>

                      {!isConfirming && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Excluir evento corporativo"
                          onClick={() => setConfirmDeleteEventId(ev.id)}
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>

                    {isConfirming && (
                      <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5">
                        <span className="text-[11px] text-destructive">
                          Reverter evento e recalcular PM?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteEventId(null)}
                          >
                            Cancelar
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteCorporateEvent(ev.id)}
                          >
                            {isDeleting && <Loader2 className="size-3 animate-spin" />}
                            Confirmar
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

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
