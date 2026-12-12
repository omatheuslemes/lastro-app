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
import { formatPercent } from "@/lib/format";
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
      <DialogContent className="sm:max-w-md">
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
    asset.netAmount.toFixed(2).replace(".", ","),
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

  const irRatePctLabel = formatPercent(asset.irRate * 100, { digits: 1 });
  const iofRatePctLabel = formatPercent(asset.iofRate * 100, { digits: 0 });
  const taxBracketLabel = asset.isTaxExempt
    ? "Isento"
    : asset.iofRate > 0
      ? `IOF ${iofRatePctLabel} + IR ${irRatePctLabel}`
      : `IR ${irRatePctLabel}`;

  return (
    <>
      <DialogHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <DialogTitle className="min-w-0 truncate">{asset.name}</DialogTitle>
          <Badge variant="outline" className="h-5 shrink-0 px-1.5 text-[10px]">
            {FIXED_INCOME_TYPE_LABELS[asset.type]}
          </Badge>
          {asset.isEmergencyFund && (
            <Badge
              variant="outline"
              className="h-5 shrink-0 px-1.5 text-[10px] font-normal"
            >
              Reserva
            </Badge>
          )}
          {asset.isTaxExempt && (
            <Badge
              variant="outline"
              className="h-5 shrink-0 px-1.5 text-[10px] font-normal"
            >
              Isento IR
            </Badge>
          )}
          {asset.maturityStatus === "soon" && (
            <Badge
              variant="outline"
              className="h-5 shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-normal text-amber-700 dark:text-amber-400 font-numeric"
            >
              Vence em {asset.daysToMaturity ?? 0}d
            </Badge>
          )}
          {asset.maturityStatus === "expired" && (
            <Badge
              variant="outline"
              className="h-5 shrink-0 border-loss/40 bg-loss/10 px-1.5 text-[10px] font-normal text-loss"
            >
              Vencido
            </Badge>
          )}
        </div>
        <DialogDescription className="truncate">
          {asset.issuer ? `${asset.issuer} · ` : ""}
          {formatFixedIncomeRate(asset.indexer, asset.rate)}
        </DialogDescription>
      </DialogHeader>

      {/* Tabela numérica limpa: Investido, Bruto, Impostos e Líquido Estimado */}
      <div className="w-full min-w-0 divide-y overflow-hidden rounded-lg border text-xs">
        <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5">
          <span className="truncate text-muted-foreground">Valor Investido</span>
          <span className="shrink-0 font-medium text-foreground">
            <Money value={asset.investedAmount} />
          </span>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-muted-foreground">Saldo Bruto</p>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
              Bruto: <Money value={asset.grossYield} signed tone /> (
              <Percent value={asset.totalGainPercent} signed tone />)
            </p>
          </div>
          <span className="shrink-0 font-medium text-foreground">
            <Money value={asset.grossAmount} />
          </span>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-muted-foreground">Impostos Estimados</p>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
              {taxBracketLabel}
              {!asset.isTaxExempt ? ` · ${asset.elapsedDays}d corridos` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right font-numeric">
            {asset.isTaxExempt ? (
              <span className="font-medium text-gain">Isento</span>
            ) : (
              <>
                <p className="font-medium text-foreground">
                  <Money
                    value={
                      asset.totalTaxAmount > 0 ? -asset.totalTaxAmount : 0
                    }
                  />
                </p>
                {asset.iofAmount > 0 && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    IOF <Money value={asset.iofAmount} /> · IR{" "}
                    <Money value={asset.irAmount} />
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2 bg-muted/25 px-3 py-3">
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">
              Líquido Estimado
            </p>
            <p className="mt-0.5 truncate text-[11px]">
              <Money value={asset.netYield} signed tone /> (
              <Percent value={asset.netGainPercent} signed tone />)
            </p>
          </div>
          <span className="shrink-0 text-base font-semibold tracking-tight text-foreground font-numeric">
            <Money value={asset.netAmount} className="font-semibold" />
          </span>
        </div>
      </div>

      <div className="grid w-full min-w-0 grid-cols-2 gap-2 rounded-lg border p-3 text-xs">
        <div className="min-w-0">
          <p className="text-muted-foreground">Data da aplicação</p>
          <p className="mt-0.5 truncate font-medium font-numeric">
            {formatIsoDateBR(asset.appliedAt)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-muted-foreground">Vencimento</p>
          <p className="mt-0.5 truncate font-medium font-numeric">
            {asset.maturityDate ? formatIsoDateBR(asset.maturityDate) : "Sem vencimento"}
          </p>
        </div>
        {asset.usedRatesUntil && (
          <div className="col-span-2 min-w-0 border-t pt-2 text-[11px] text-muted-foreground font-numeric">
            Rentabilidade calculada com séries BCB até{" "}
            {formatIsoDateBR(asset.usedRatesUntil)}.
          </div>
        )}
      </div>

      {asset.notes && (
        <p className="rounded-md border bg-muted/20 px-3 py-2 text-xs break-words text-muted-foreground">
          {asset.notes}
        </p>
      )}

      <Separator />

      {mode === "overview" && (
        <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
          <Button
            type="button"
            variant="outline"
            className="min-w-0"
            onClick={() => onEdit(asset)}
          >
            <Pencil className="size-3.5 shrink-0" /> Editar
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-w-0"
            onClick={() => {
              setErrorMsg(null);
              setMode("redeem");
            }}
          >
            <CheckCircle2 className="size-3.5 shrink-0" /> Resgatar
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="col-span-2 min-w-0 sm:col-span-1"
            onClick={() => {
              setErrorMsg(null);
              setMode("delete");
            }}
          >
            <Trash2 className="size-3.5 shrink-0" /> Excluir
          </Button>
        </div>
      )}

      {mode === "redeem" && (
        <form
          onSubmit={handleRedeem}
          className="w-full min-w-0 space-y-3 rounded-lg border p-3"
        >
          <p className="text-xs font-medium">Registrar resgate do título</p>
          <div className="grid w-full min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="w-full min-w-0 space-y-1">
              <Label htmlFor="redeem-amount" className="text-xs">
                Valor resgatado (R$)
              </Label>
              <Input
                id="redeem-amount"
                inputMode="decimal"
                value={redeemedAmountRaw}
                onChange={(e) => setRedeemedAmountRaw(e.target.value)}
                className="h-9 w-full min-w-0 text-base sm:text-sm font-numeric"
              />
            </div>
            <div className="w-full min-w-0 space-y-1">
              <Label htmlFor="redeem-date" className="text-xs">
                Data do resgate
              </Label>
              <Input
                id="redeem-date"
                type="date"
                value={redeemedAt}
                onChange={(e) => setRedeemedAt(e.target.value)}
                className="h-9 w-full max-w-full min-w-0 appearance-none text-base sm:text-sm font-numeric"
              />
            </div>
          </div>
          {errorMsg && (
            <p className="text-xs break-words text-destructive">{errorMsg}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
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
        <div className="w-full min-w-0 space-y-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
          <p className="text-xs break-words text-destructive">
            Tem certeza que deseja excluir este título permanentemente?
          </p>
          {errorMsg && (
            <p className="text-xs break-words text-destructive">{errorMsg}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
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
