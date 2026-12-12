"use client";

import { Check, Loader2, Pencil, Target, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { saveMonthlyIncomeGoal } from "@/app/actions/dividends";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui-lastro/money";
import { formatPercent } from "@/lib/format";
import { parseLocaleDecimal } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

const QUICK_GOAL_CHIPS = [
  { label: "R$ 300", raw: "300" },
  { label: "R$ 500", raw: "500" },
  { label: "R$ 1.000", raw: "1000" },
  { label: "R$ 2.000", raw: "2000" },
] as const;

export function IncomeGoalCard({
  monthlyIncomeGoal,
  monthlyAverage12mBrl,
}: {
  monthlyIncomeGoal: number | null;
  monthlyAverage12mBrl: number;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [goalRaw, setGoalRaw] = useState(() =>
    monthlyIncomeGoal && monthlyIncomeGoal > 0
      ? String(monthlyIncomeGoal).replace(".", ",")
      : "",
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openEditor() {
    setGoalRaw(
      monthlyIncomeGoal && monthlyIncomeGoal > 0
        ? String(monthlyIncomeGoal).replace(".", ",")
        : "",
    );
    setError(null);
    setIsEditing(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    setError(null);

    const parsed = parseLocaleDecimal(goalRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Informe um valor mensal maior que zero.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveMonthlyIncomeGoal(parsed);
      if (!res.ok) {
        setError(res.error ?? "Não foi possível salvar a meta.");
        return;
      }
      toast.success("Meta de renda mensal atualizada.");
      setIsEditing(false);
      router.refresh();
    } catch {
      setError("Erro de conexão ao salvar meta.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleClear() {
    if (isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      const res = await saveMonthlyIncomeGoal(null);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível limpar a meta.");
        return;
      }
      toast.success("Meta de renda mensal removida.");
      setIsEditing(false);
      setGoalRaw("");
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao remover meta.");
    } finally {
      setIsSaving(false);
    }
  }

  if (isEditing) {
    return (
      <Card className="w-full min-w-0 gap-3 px-4 py-3.5 md:px-5 md:py-4">
        <form onSubmit={handleSave} className="w-full min-w-0 space-y-3">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Meta de Renda Mensal
            </span>
            {monthlyIncomeGoal !== null && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleClear()}
                className="shrink-0 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
              >
                Limpar meta
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex w-full min-w-0 items-center sm:max-w-[220px]">
              <span className="pointer-events-none absolute left-3 text-xs font-medium text-muted-foreground font-numeric">
                R$
              </span>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="1.000,00"
                value={goalRaw}
                onChange={(e) => setGoalRaw(e.target.value)}
                autoFocus
                className="h-9 w-full min-w-0 pl-9 text-base font-semibold font-numeric sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_GOAL_CHIPS.map((chip) => {
                const selected = goalRaw.trim() === chip.raw;
                return (
                  <button
                    key={chip.raw}
                    type="button"
                    onClick={() => {
                      setGoalRaw(chip.raw);
                      setError(null);
                    }}
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center rounded-md border px-2 text-xs font-medium transition-colors font-numeric",
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="text-xs break-words text-destructive">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isSaving}
              onClick={() => {
                setIsEditing(false);
                setError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" size="xs" disabled={isSaving}>
              {isSaving ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Check className="size-3" />
              )}
              Salvar meta
            </Button>
          </div>
        </form>
      </Card>
    );
  }

  if (monthlyIncomeGoal === null || monthlyIncomeGoal <= 0) {
    return (
      <Card className="w-full min-w-0 px-4 py-3 md:px-5">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <Target className="size-3.5 shrink-0 text-foreground" />
            <span className="truncate font-medium text-foreground">
              Defina sua meta de renda mensal
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={openEditor}
            className="shrink-0"
          >
            Definir meta
          </Button>
        </div>
      </Card>
    );
  }

  const safeAvg = Number.isFinite(monthlyAverage12mBrl)
    ? Math.max(0, monthlyAverage12mBrl)
    : 0;
  const achievedPct =
    monthlyIncomeGoal > 0 ? (safeAvg / monthlyIncomeGoal) * 100 : 0;
  const isGoalReached = achievedPct >= 100 || safeAvg >= monthlyIncomeGoal;
  const missingMonthlyBrl = Math.max(0, monthlyIncomeGoal - safeAvg);

  return (
    <Card className="w-full min-w-0 gap-3 px-4 py-3.5 md:px-5 md:py-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Meta de Renda Mensal
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={openEditor}
            disabled={isSaving}
            aria-label="Editar meta de renda mensal"
            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <Pencil className="size-3" />
            <span>Editar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={isSaving}
            aria-label="Limpar meta de renda mensal"
            className="inline-flex h-6 items-center gap-0.5 rounded px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-destructive disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <X className="size-3" />
            )}
            <span>Limpar</span>
          </button>
        </div>
      </div>

      <div className="grid w-full min-w-0 grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">
            Meta Mensal
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
            <Money value={monthlyIncomeGoal} />
          </p>
        </div>

        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">
            Média Atual (12m)
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
            <Money value={safeAvg} />
          </p>
        </div>

        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">Atingido</p>
          <p
            className={cn(
              "mt-0.5 truncate text-sm font-semibold font-numeric",
              isGoalReached ? "text-gain" : "text-foreground",
            )}
          >
            {formatPercent(achievedPct, { digits: 1 })}
          </p>
        </div>

        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">
            Falta gerar
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold font-numeric">
            {isGoalReached ? (
              <span className="text-gain">Meta batida ✓</span>
            ) : (
              <>
                <Money value={missingMonthlyBrl} />
                <span className="text-xs font-normal text-muted-foreground">
                  /mês
                </span>
              </>
            )}
          </p>
        </div>
      </div>
    </Card>
  );
}
