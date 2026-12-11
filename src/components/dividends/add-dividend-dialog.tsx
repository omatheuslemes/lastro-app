"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { createManualDividend } from "@/app/actions/dividends";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DIVIDEND_DISPLAY_TYPES,
  DIVIDEND_TYPE_LABELS,
  type DividendAssetOption,
  type DividendDisplayType,
} from "@/lib/dividends/types";
import { getTodayIsoSaoPaulo, parseLocaleDecimal } from "@/lib/portfolio/types";
import type { Currency } from "@/types/database";

const CUSTOM_OPTION = "__custom__";

export function AddDividendDialog({
  open,
  onOpenChange,
  assetOptions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetOptions: DividendAssetOption[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <AddDividendDialogBody
            key={assetOptions[0]?.id ?? "custom"}
            assetOptions={assetOptions}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function defaultTypeForAsset(asset?: DividendAssetOption): DividendDisplayType {
  return asset?.assetClass === "fii" ? "rendimento_fii" : "dividendo";
}

function AddDividendDialogBody({
  assetOptions,
  onClose,
}: {
  assetOptions: DividendAssetOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const initialAsset = assetOptions[0];

  const [selectedAssetId, setSelectedAssetId] = useState<string>(
    initialAsset ? initialAsset.id : CUSTOM_OPTION,
  );
  const [customTicker, setCustomTicker] = useState("");
  const [dividendType, setDividendType] = useState<DividendDisplayType>(
    defaultTypeForAsset(initialAsset),
  );
  const [amountRaw, setAmountRaw] = useState("");
  const [currency, setCurrency] = useState<Currency>(
    initialAsset?.currency ?? "BRL",
  );
  const [paymentDate, setPaymentDate] = useState(getTodayIsoSaoPaulo());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isCustomTicker = selectedAssetId === CUSTOM_OPTION;
  const selectedAsset = assetOptions.find((a) => a.id === selectedAssetId);

  function handleSelectAsset(nextValue: string) {
    setSelectedAssetId(nextValue);
    setError(null);
    if (nextValue === CUSTOM_OPTION) {
      return;
    }
    const found = assetOptions.find((a) => a.id === nextValue);
    if (found) {
      setCurrency(found.currency);
      setDividendType(defaultTypeForAsset(found));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const resolvedTicker = isCustomTicker
      ? customTicker.trim().toUpperCase()
      : (selectedAsset?.ticker ?? "");

    if (!resolvedTicker) {
      setError("Informe o ativo ou ticker do provento.");
      return;
    }

    const totalNetAmount = parseLocaleDecimal(amountRaw);
    if (!Number.isFinite(totalNetAmount) || totalNetAmount <= 0) {
      setError("Informe um valor líquido válido maior que zero.");
      return;
    }

    if (!paymentDate) {
      setError("Informe a data de pagamento.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await createManualDividend({
        ticker: resolvedTicker,
        assetId: isCustomTicker ? null : selectedAsset?.id,
        dividendType,
        paymentDate,
        totalNetAmount,
        currency,
        notes: notes.trim() || null,
      });

      if (!res.ok) {
        setError(res.error ?? "Não foi possível salvar o provento.");
        return;
      }

      toast.success(`Provento de ${resolvedTicker} registrado.`);
      onClose();
      router.refresh();
    } catch {
      setError("Erro de conexão ao registrar provento.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Novo provento</DialogTitle>
        <DialogDescription>
          Registre rapidamente dividendos, JCP ou rendimentos recebidos.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="w-full min-w-0 space-y-3.5">
        <div className="w-full min-w-0 space-y-1.5">
          <Label htmlFor="div-asset">Ativo / Ticker</Label>
          {assetOptions.length > 0 ? (
            <Select value={selectedAssetId} onValueChange={handleSelectAsset}>
              <SelectTrigger id="div-asset" className="h-9 w-full min-w-0 truncate">
                <SelectValue placeholder="Selecione um ativo" />
              </SelectTrigger>
              <SelectContent>
                {assetOptions.map((asset) => (
                  <SelectItem key={asset.id} value={asset.id}>
                    {asset.ticker}
                    {asset.name ? ` · ${asset.name}` : ""}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM_OPTION}>Outro ticker...</SelectItem>
              </SelectContent>
            </Select>
          ) : null}

          {(isCustomTicker || assetOptions.length === 0) && (
            <Input
              id="div-custom-ticker"
              value={customTicker}
              onChange={(e) => setCustomTicker(e.target.value.toUpperCase())}
              placeholder="Ex: PETR4, MXRF11, AAPL"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="mt-2 h-9 w-full min-w-0 font-mono uppercase"
            />
          )}
        </div>

        <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="w-full min-w-0 space-y-1.5">
            <Label htmlFor="div-type">Tipo</Label>
            <Select
              value={dividendType}
              onValueChange={(val) =>
                setDividendType(val as DividendDisplayType)
              }
            >
              <SelectTrigger id="div-type" className="h-9 w-full min-w-0 truncate">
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

          <div className="w-full min-w-0 space-y-1.5">
            <Label htmlFor="div-date">Data de pagamento</Label>
            <Input
              id="div-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="h-9 w-full max-w-full min-w-0 appearance-none font-numeric"
            />
          </div>
        </div>

        <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="w-full min-w-0 space-y-1.5 sm:col-span-2">
            <Label htmlFor="div-amount">
              Valor líquido ({currency === "USD" ? "US$" : "R$"})
            </Label>
            <Input
              id="div-amount"
              inputMode="decimal"
              placeholder="0,00"
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              className="h-9 w-full min-w-0 font-numeric"
            />
          </div>

          <div className="w-full min-w-0 space-y-1.5">
            <Label htmlFor="div-currency">Moeda</Label>
            <Select
              value={currency}
              onValueChange={(val) => setCurrency(val as Currency)}
            >
              <SelectTrigger id="div-currency" className="h-9 w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BRL">BRL</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="w-full min-w-0 space-y-1.5">
          <Label htmlFor="div-notes">Observação (opcional)</Label>
          <Input
            id="div-notes"
            placeholder="Ex: JCP referente ao 3T26"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={180}
            className="h-9 w-full min-w-0"
          />
        </div>

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs break-words text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Salvar provento
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
