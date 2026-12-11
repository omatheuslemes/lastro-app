"use client";

import { CheckCircle2, Loader2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  deleteFixedIncomeAsset,
  redeemFixedIncomeAsset,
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
import { Money, Percent } from "@/components/ui-lastro/money";
import {
  FIXED_INCOME_TYPE_LABELS,
  formatFixedIncomeRate,
  formatIsoDateBR,
  getTodayIsoSaoPaulo,
  parseLocaleDecimal,
  type FixedIncomePosition,
} from "@/lib/portfolio/types";

export function FixedIncomeActionsDialog({
  asset,
  open,
  onOpenChange,
  onEdit,
}: {
  asset: FixedIncomePosition | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (asset: FixedIncomePosition) => void;
}) {
  return (
    <Dialog open={open && asset !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        {open && asset && (
          <FixedIncomeActionsBody
            key={asset.id}
            asset={asset}
            onClose={() => onOpenChange(false)}
            onEdit={onEdit}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FixedIncomeActionsBody({
  asset,
  onClose,
  onEdit,
}: {
  asset: FixedIncomePosition;
  onClose: () => void;
  onEdit: (asset: FixedIncomePosition) => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"overview" | "redeem" | "delete">("overview");
  const [redeemedAmountRaw, setRedeemedAmountRaw] = useState(() =>
    asset.grossBalance.toFixed(2).replace(".", ","),
  );
  const [redeemedAt, setRedeemedAt] = useState(() => getTodayIsoSaoPaulo());
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRedeem(e: React.FormEvent) {
    e.preventDefault();
    if (isProcessing) return;
    setErrorMsg(null);

    const amount = parseLocaleDecimal(redeemedAmountRaw);
    if (!Number.isFinite(amount) || amount <= 0) {
      setErrorMsg("Informe um valor de resgate válido.");
      return;
    }
    if (!redeemedAt) {
      setErrorMsg("Informe a data do resgate.");
      return;
    }

    setIsProcessing(true);
    try {
      const res = await redeemFixedIncomeAsset(asset.id, {
        redeemedAmount: amount,
        redeemedAt,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Não foi possível registrar o resgate.");
        return;
      }
      toast.success(`Resgate de "${asset.name}" registrado.`);
      onClose();
      router.refresh();
    } catch {
      setErrorMsg("Erro de conexão ao registrar resgate.");
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleDelete() {
    if (isProcessing) return;
    setErrorMsg(null);
    setIsProcessing(true);
    try {
      const res = await deleteFixedIncomeAsset(asset.id);
      if (!res.ok) {
        setErrorMsg(res.error ?? "Não foi possível excluir o título.");
        return;
      }
      toast.success(`"${asset.name}" excluído.`);
      onClose();
      router.refresh();
    } catch {
      setErrorMsg("Erro de conexão ao excluir o título.");
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <DialogTitle className="truncate">{asset.name}</DialogTitle>
          <Badge variant="outline">{FIXED_INCOME_TYPE_LABELS[asset.type]}</Badge>
        </div>
        <DialogDescription>
          {asset.issuer ? `${asset.issuer} · ` : ""}
          {formatFixedIncomeRate(asset.indexer, asset.rate)}
        </DialogDescription>
      </DialogHeader>

      {/* Resumo financeiro */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">Saldo bruto atual</p>
          <p className="mt-1 text-base font-semibold tracking-tight">
            <Money value={asset.grossBalance} />
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground font-numeric">
            Aplicado: <Money value={asset.investedAmount} />
          </p>
        </div>

        <div className="rounded-lg border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">Rendimento bruto</p>
          <p className="mt-1 text-base font-semibold tracking-tight">
            <Money value={asset.totalGain} signed tone />
          </p>
          <p className="mt-0.5 text-xs">
            <Percent value={asset.totalGainPercent} signed tone />
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-lg border p-3 text-xs">
        <div>
          <p className="text-muted-foreground">Data da aplicação</p>
          <p className="mt-0.5 font-medium font-numeric">
            {formatIsoDateBR(asset.appliedAt)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Vencimento</p>
          <p className="mt-0.5 font-medium font-numeric">
            {asset.maturityDate ? formatIsoDateBR(asset.maturityDate) : "Sem vencimento"}
          </p>
        </div>
        {asset.usedRatesUntil && (
          <div className="col-span-2 border-t pt-2 text-[11px] text-muted-foreground font-numeric">
            Rentabilidade calculada com séries BCB até{" "}
            {formatIsoDateBR(asset.usedRatesUntil)}.
          </div>
        )}
      </div>

      {asset.notes && (
        <p className="rounded-md border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          {asset.notes}
        </p>
      )}

      <Separator />

      {mode === "overview" && (
        <div className="grid grid-cols-3 gap-2">
          <Button type="button" variant="outline" onClick={() => onEdit(asset)}>
            <Pencil className="size-3.5" /> Editar
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setErrorMsg(null);
              setMode("redeem");
            }}
          >
            <CheckCircle2 className="size-3.5" /> Resgatar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setErrorMsg(null);
              setMode("delete");
            }}
          >
            <Trash2 className="size-3.5" /> Excluir
          </Button>
        </div>
      )}

      {mode === "redeem" && (
        <form onSubmit={handleRedeem} className="space-y-3 rounded-lg border p-3">
          <p className="text-xs font-medium">Registrar resgate do título</p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="redeem-amount" className="text-xs">
                Valor resgatado (R$)
              </Label>
              <Input
                id="redeem-amount"
                inputMode="decimal"
                value={redeemedAmountRaw}
                onChange={(e) => setRedeemedAmountRaw(e.target.value)}
                className="h-9 text-base sm:text-sm font-numeric"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="redeem-date" className="text-xs">
                Data do resgate
              </Label>
              <Input
                id="redeem-date"
                type="date"
                value={redeemedAt}
                onChange={(e) => setRedeemedAt(e.target.value)}
                className="h-9 text-base sm:text-sm font-numeric"
              />
            </div>
          </div>
          {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isProcessing}
              onClick={() => setMode("overview")}
            >
              Voltar
            </Button>
            <Button type="submit" size="sm" disabled={isProcessing}>
              {isProcessing && <Loader2 className="size-3.5 animate-spin" />}
              Confirmar resgate
            </Button>
          </div>
        </form>
      )}

      {mode === "delete" && (
        <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
          <p className="text-xs text-destructive">
            Tem certeza que deseja excluir este título permanentemente?
          </p>
          {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isProcessing}
              onClick={() => setMode("overview")}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isProcessing}
              onClick={() => void handleDelete()}
            >
              {isProcessing && <Loader2 className="size-3.5 animate-spin" />}
              Excluir título
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
