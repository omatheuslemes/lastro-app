"use client";

import { Check, Loader2, Pencil, Percent as PercentIcon, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  confirmPendingDividend,
  dismissPendingDividend,
} from "@/app/actions/dividends";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Money } from "@/components/ui-lastro/money";
import {
  DIVIDEND_DISPLAY_TYPES,
  DIVIDEND_TYPE_LABELS,
  DIVIDEND_TYPE_SHORT_LABELS,
  type DividendDisplayType,
  type DividendItem,
} from "@/lib/dividends/types";
import { formatQuantity } from "@/lib/format";
import { formatIsoDateBR, parseLocaleDecimal } from "@/lib/portfolio/types";

function formatDecimalForInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return value.toFixed(2).replace(".", ",");
}

export function PendingDividendsQueue({ items }: { items: DividendItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Estado do editor inline
  const [editAmountRaw, setEditAmountRaw] = useState("");
  const [editPaymentDate, setEditPaymentDate] = useState("");
  const [editType, setEditType] = useState<DividendDisplayType>("dividendo");
  const [editError, setEditError] = useState<string | null>(null);

  if (items.length === 0) {
    return null;
  }

  function startEditing(item: DividendItem) {
    setEditingId(item.id);
    setEditAmountRaw(formatDecimalForInput(item.totalNetAmount));
    setEditPaymentDate(item.paymentDate);
    setEditType(item.dividendType);
    setEditError(null);
  }

  function applyJcpTax() {
    const parsed = parseLocaleDecimal(editAmountRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError("Informe um valor bruto válido antes de aplicar -15% IR.");
      return;
    }
    const net = Math.round((parsed * 0.85 + Number.EPSILON) * 100) / 100;
    setEditAmountRaw(formatDecimalForInput(net));
    setEditType("jcp");
    setEditError(null);
  }

  async function handleQuickConfirm(item: DividendItem) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await confirmPendingDividend(item.id);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível confirmar o provento.");
        return;
      }
      toast.success(`${item.ticker} confirmado nos proventos.`);
      if (editingId === item.id) setEditingId(null);
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao confirmar provento.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveAdjusted(item: DividendItem) {
    if (busyId) return;
    setEditError(null);

    const parsedAmount = parseLocaleDecimal(editAmountRaw);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEditError("Informe um valor líquido válido maior que zero.");
      return;
    }
    if (!editPaymentDate) {
      setEditError("Informe a data de pagamento.");
      return;
    }

    setBusyId(item.id);
    try {
      const res = await confirmPendingDividend(item.id, {
        totalNetAmount: parsedAmount,
        paymentDate: editPaymentDate,
        dividendType: editType,
      });
      if (!res.ok) {
        setEditError(res.error ?? "Não foi possível salvar os ajustes.");
        return;
      }
      toast.success(`${item.ticker} ajustado e confirmado.`);
      setEditingId(null);
      router.refresh();
    } catch {
      setEditError("Erro de conexão ao confirmar provento.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(item: DividendItem) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await dismissPendingDividend(item.id);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível descartar o evento.");
        return;
      }
      toast.success(`Evento de ${item.ticker} descartado.`);
      if (editingId === item.id) setEditingId(null);
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao descartar evento.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="gap-3 border p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight">
              Fila de Confirmação Rápida
            </h2>
            <Badge
              variant="outline"
              className="h-5 border-gain/40 px-2 text-[11px] text-gain font-numeric"
            >
              {items.length} {items.length === 1 ? "pendente" : "pendentes"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Eventos detectados automaticamente pela sua posição na data-com.
            Confirme em 1 toque ou ajuste o valor líquido (ex.: JCP com -15% IR).
          </p>
        </div>
      </div>

      <div className="w-full min-w-0 max-w-full divide-y overflow-hidden rounded-lg border">
        {items.map((item) => {
          const isBusy = busyId === item.id;
          const isEditing = editingId === item.id;

          return (
            <div key={item.id} className="px-3.5 py-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold tracking-tight">
                      {item.ticker}
                    </span>
                    <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                      {DIVIDEND_TYPE_SHORT_LABELS[item.dividendType]}
                    </Badge>
                    {item.currency === "USD" && (
                      <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                        USD
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground font-numeric">
                    {item.exDate && <>Data-ex {formatIsoDateBR(item.exDate)} · </>}
                    Pgto est. {formatIsoDateBR(item.paymentDate)}
                    {item.quantityAtEx !== null && item.amountPerUnit !== null && (
                      <>
                        {" "}
                        · {formatQuantity(item.quantityAtEx)} ×{" "}
                        {item.currency === "USD" ? "US$" : "R$"}{" "}
                        {item.amountPerUnit.toFixed(4).replace(".", ",")}
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-semibold text-gain">
                      <Money value={item.totalNetAmount} currency={item.currency} />
                    </p>
                    {item.currency === "USD" && item.totalNetAmountBrl > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        ≈ <Money value={item.totalNetAmountBrl} />
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleQuickConfirm(item)}
                      className="h-8 bg-gain text-white hover:bg-gain/90"
                    >
                      {isBusy && !isEditing ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      Confirmar
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        isEditing ? setEditingId(null) : startEditing(item)
                      }
                      className="h-8"
                    >
                      <Pencil className="size-3.5" />
                      Ajustar
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={isBusy}
                      aria-label={`Descartar evento de ${item.ticker}`}
                      onClick={() => void handleDismiss(item)}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Editor inline para ajuste rápido */}
              {isEditing && (
                <div className="mt-3 space-y-3 rounded-lg border bg-muted/30 p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`adj-amount-${item.id}`} className="text-xs">
                          Valor líquido ({item.currency === "USD" ? "US$" : "R$"})
                        </Label>
                        <button
                          type="button"
                          onClick={applyJcpTax}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground underline underline-offset-2 hover:opacity-80"
                        >
                          <PercentIcon className="size-2.5" />
                          Aplicar -15% IR
                        </button>
                      </div>
                      <Input
                        id={`adj-amount-${item.id}`}
                        inputMode="decimal"
                        value={editAmountRaw}
                        onChange={(e) => setEditAmountRaw(e.target.value)}
                        className="h-9 bg-background text-base sm:text-sm font-numeric"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={`adj-date-${item.id}`} className="text-xs">
                        Data de pagamento
                      </Label>
                      <Input
                        id={`adj-date-${item.id}`}
                        type="date"
                        value={editPaymentDate}
                        onChange={(e) => setEditPaymentDate(e.target.value)}
                        className="h-9 bg-background text-base sm:text-sm font-numeric"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={`adj-type-${item.id}`} className="text-xs">
                        Tipo
                      </Label>
                      <Select
                        value={editType}
                        onValueChange={(val) => setEditType(val as DividendDisplayType)}
                      >
                        <SelectTrigger
                          id={`adj-type-${item.id}`}
                          className="h-9 w-full bg-background"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DIVIDEND_DISPLAY_TYPES.map((typeKey) => (
                            <SelectItem key={typeKey} value={typeKey}>
                              {DIVIDEND_TYPE_LABELS[typeKey]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {editError && (
                    <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                      {editError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setEditingId(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleSaveAdjusted(item)}
                    >
                      {isBusy && <Loader2 className="size-3.5 animate-spin" />}
                      Salvar e confirmar
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
