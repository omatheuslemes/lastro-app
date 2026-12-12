"use client";

import { Check, Loader2, Plus, SlidersHorizontal, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { saveAllocationPlan } from "@/app/actions/allocation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui-lastro/money";
import { formatPercent } from "@/lib/format";
import {
  ALLOCATION_PRESET_LIST,
  ALLOCATION_PRESETS_DISCLAIMER,
  type AllocationPresetDefinition,
  type AllocationTargetsMap,
  calculateRebalancePlan,
  getAllocationPresetLabel,
  type OfficialAllocationPresetId,
  resolveMatchingPresetId,
} from "@/lib/portfolio/allocation-targets";
import {
  ASSET_CLASS_META,
  parseLocaleDecimal,
  PORTFOLIO_CLASS_ORDER,
  type PortfolioClassKey,
  type PortfolioSnapshot,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type { AllocationPresetId } from "@/types/database";

const QUICK_CONTRIBUTION_CHIPS = [
  { label: "R$ 500", raw: "500" },
  { label: "R$ 1.000", raw: "1000" },
  { label: "R$ 2.000", raw: "2000" },
] as const;

const PP_FORMATTER = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

function formatDeviationPp(deviationPct: number): string {
  if (!Number.isFinite(deviationPct) || Math.abs(deviationPct) < 0.05) {
    return "0,0 p.p.";
  }
  return `${PP_FORMATTER.format(deviationPct)} p.p.`;
}

function buildEmptyTargetsDraft(): Record<PortfolioClassKey, string> {
  return {
    acao_br: "0",
    fii: "0",
    etf_br: "0",
    bdr: "0",
    stock_us: "0",
    etf_us: "0",
    cripto: "0",
    renda_fixa: "0",
  };
}

function buildTargetsDraftFromMap(
  targets: AllocationTargetsMap | null,
): Record<PortfolioClassKey, string> {
  if (!targets) return buildEmptyTargetsDraft();
  const next = {} as Record<PortfolioClassKey, string>;
  for (const cls of PORTFOLIO_CLASS_ORDER) {
    next[cls] = String(targets[cls] ?? 0);
  }
  return next;
}

export interface AllocationPlanViewProps {
  snapshot: PortfolioSnapshot;
  initialPreset: AllocationPresetId | null;
  initialTargets: AllocationTargetsMap | null;
  onLaunchClass: (classKey: PortfolioClassKey) => void;
}

export function AllocationPlanView({
  snapshot,
  initialPreset,
  initialTargets,
  onLaunchClass,
}: AllocationPlanViewProps) {
  const router = useRouter();

  const [activePreset, setActivePreset] = useState<AllocationPresetId | null>(
    initialPreset,
  );
  const [activeTargets, setActiveTargets] =
    useState<AllocationTargetsMap | null>(initialTargets);

  const [isPickingPreset, setIsPickingPreset] = useState(false);
  const [isEditingPercentages, setIsEditingPercentages] = useState(false);
  const [savingPresetId, setSavingPresetId] =
    useState<OfficialAllocationPresetId | null>(null);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  const [draftInputs, setDraftInputs] = useState<
    Record<PortfolioClassKey, string>
  >(() => buildTargetsDraftFromMap(initialTargets));
  const [customError, setCustomError] = useState<string | null>(null);

  const [contributionRaw, setContributionRaw] = useState("");

  const parsedContribution = useMemo(() => {
    if (!contributionRaw.trim()) return 0;
    const val = parseLocaleDecimal(contributionRaw);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [contributionRaw]);

  const currentPctByClass = useMemo(() => {
    const map = new Map<PortfolioClassKey, number>();
    const basePatrimony = snapshot.strategyPatrimonyBrl;
    for (const cls of PORTFOLIO_CLASS_ORDER) {
      const clsValue = snapshot.strategyClassTotals[cls] ?? 0;
      const pct = basePatrimony > 0 ? (clsValue / basePatrimony) * 100 : 0;
      map.set(cls, pct);
    }
    return map;
  }, [snapshot.strategyClassTotals, snapshot.strategyPatrimonyBrl]);

  const parsedDraft = useMemo(() => {
    const values = {} as AllocationTargetsMap;
    let sum = 0;
    let hasInvalid = false;

    for (const cls of PORTFOLIO_CLASS_ORDER) {
      const raw = (draftInputs[cls] ?? "").trim();
      if (raw === "") {
        values[cls] = 0;
        continue;
      }
      if (!/^\d+$/.test(raw)) {
        hasInvalid = true;
        values[cls] = 0;
        continue;
      }
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        hasInvalid = true;
        values[cls] = 0;
        continue;
      }
      values[cls] = parsed;
      sum += parsed;
    }

    return {
      values,
      sum,
      hasInvalid,
      canSave: !hasInvalid && sum === 100,
    };
  }, [draftInputs]);

  const rebalancePlan = useMemo(() => {
    if (!activeTargets) return null;
    return calculateRebalancePlan(snapshot, activeTargets, parsedContribution);
  }, [activeTargets, parsedContribution, snapshot]);

  async function handleSelectPreset(preset: AllocationPresetDefinition) {
    if (savingPresetId || isSavingCustom) return;
    setSavingPresetId(preset.id);
    try {
      const res = await saveAllocationPlan({
        preset: preset.id,
        targets: preset.targets,
      });
      if (!res.ok || !res.data) {
        toast.error(res.error ?? "Não foi possível salvar a estratégia.");
        return;
      }
      setActivePreset(res.data.preset);
      setActiveTargets(res.data.targets);
      setDraftInputs(buildTargetsDraftFromMap(res.data.targets));
      setIsPickingPreset(false);
      setIsEditingPercentages(false);
      toast.success(`Estratégia "${preset.title}" ativada.`);
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao salvar estratégia.");
    } finally {
      setSavingPresetId(null);
    }
  }

  function openCustomEditor() {
    setDraftInputs(buildTargetsDraftFromMap(activeTargets));
    setCustomError(null);
    setIsPickingPreset(false);
    setIsEditingPercentages(true);
  }

  async function handleSaveCustomTargets(e: React.FormEvent) {
    e.preventDefault();
    if (!parsedDraft.canSave || isSavingCustom || savingPresetId) return;

    setCustomError(null);
    setIsSavingCustom(true);
    try {
      const resolvedPreset = resolveMatchingPresetId(parsedDraft.values);
      const res = await saveAllocationPlan({
        preset: resolvedPreset,
        targets: parsedDraft.values,
      });
      if (!res.ok || !res.data) {
        setCustomError(res.error ?? "Não foi possível salvar os percentuais.");
        return;
      }
      setActivePreset(res.data.preset);
      setActiveTargets(res.data.targets);
      setIsEditingPercentages(false);
      setIsPickingPreset(false);
      toast.success("Metas de alocação atualizadas.");
      router.refresh();
    } catch {
      setCustomError("Erro de conexão ao salvar as metas.");
    } finally {
      setIsSavingCustom(false);
    }
  }

  const showPresetGrid = activeTargets === null || isPickingPreset;

  // ---------------------------------------------------------------------------
  // 1. Editor de Percentuais (8 classes somando 100%)
  // ---------------------------------------------------------------------------
  if (isEditingPercentages) {
    const remaining = 100 - parsedDraft.sum;

    return (
      <div className="w-full min-w-0 max-w-full space-y-4">
        <Card className="w-full min-w-0 gap-4 p-4 md:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight">
                Ajustar Metas por Classe
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Defina percentuais inteiros de 0 a 100% somando exatamente 100%.
              </p>
            </div>

            <div
              aria-live="polite"
              className={cn(
                "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold font-numeric",
                parsedDraft.canSave
                  ? "border-gain/30 bg-gain/10 text-gain"
                  : "border-border bg-muted/50 text-foreground",
              )}
            >
              <span>Total: {parsedDraft.sum}%</span>
              {remaining !== 0 && (
                <span className="font-normal text-muted-foreground">
                  ({remaining > 0 ? `faltam ${remaining}%` : `excede ${Math.abs(remaining)}%`})
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveCustomTargets} className="space-y-4">
            <div className="divide-y overflow-hidden rounded-lg border">
              {PORTFOLIO_CLASS_ORDER.map((cls) => {
                const currentPct = currentPctByClass.get(cls) ?? 0;
                const inputId = `target-pct-${cls}`;
                return (
                  <div
                    key={cls}
                    className="flex min-w-0 items-center justify-between gap-3 px-3 py-2.5 sm:px-4"
                  >
                    <div className="min-w-0 flex-1">
                      <Label
                        htmlFor={inputId}
                        className="block truncate text-xs font-medium sm:text-sm"
                      >
                        {ASSET_CLASS_META[cls].label}
                      </Label>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
                        Atual: {formatPercent(currentPct, { digits: 1 })}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Input
                        id={inputId}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={3}
                        value={draftInputs[cls]}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/[^\d]/g, "");
                          setDraftInputs((prev) => ({
                            ...prev,
                            [cls]: digitsOnly,
                          }));
                        }}
                        className="h-9 w-20 min-w-0 text-right text-base font-numeric sm:text-sm"
                      />
                      <span className="w-4 text-xs text-muted-foreground font-numeric">
                        %
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {customError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {customError}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isSavingCustom}
                onClick={() =>
                  setDraftInputs(buildEmptyTargetsDraft())
                }
                className="w-full sm:w-auto"
              >
                Zerar campos
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingCustom}
                  onClick={() => {
                    setIsEditingPercentages(false);
                    setCustomError(null);
                  }}
                  className="flex-1 sm:flex-initial"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={!parsedDraft.canSave || isSavingCustom}
                  className="flex-1 sm:flex-initial"
                >
                  {isSavingCustom && (
                    <Loader2 className="size-3.5 animate-spin" />
                  )}
                  Salvar metas
                </Button>
              </div>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Seleção dos 3 Presets Famosos
  // ---------------------------------------------------------------------------
  if (showPresetGrid) {
    return (
      <div className="w-full min-w-0 max-w-full space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight">
              Escolha uma Estratégia de Alocação
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Ative um modelo em 1 toque para liberar a calculadora de aporte
              sem vendas.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openCustomEditor}
            >
              <SlidersHorizontal className="size-3.5" />
              Personalizar %
            </Button>
            {activeTargets !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsPickingPreset(false)}
              >
                Voltar
              </Button>
            )}
          </div>
        </div>

        <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
          {ALLOCATION_PRESET_LIST.map((preset) => {
            const isCurrent =
              activeTargets !== null && activePreset === preset.id;
            const isSavingThis = savingPresetId === preset.id;

            const distribution = PORTFOLIO_CLASS_ORDER.map((cls) => ({
              classKey: cls,
              label: ASSET_CLASS_META[cls].label,
              pct: preset.targets[cls],
            }))
              .filter((item) => item.pct > 0)
              .sort((a, b) => b.pct - a.pct);

            return (
              <Card
                key={preset.id}
                className={cn(
                  "flex min-w-0 flex-col justify-between gap-4 p-4 md:p-5",
                  isCurrent && "border-foreground/50",
                )}
              >
                <div className="min-w-0 space-y-3">
                  <div className="space-y-1">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold tracking-tight">
                        {preset.title}
                      </h3>
                      {isCurrent && (
                        <Badge
                          variant="outline"
                          className="h-5 shrink-0 px-1.5 text-[10px]"
                        >
                          Ativa
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {preset.subtitle}
                    </p>
                  </div>

                  {/* Resumo numérico limpo (100% tabular, sem gráficos) */}
                  <div className="divide-y overflow-hidden rounded-md border bg-muted/20">
                    {distribution.map((entry) => (
                      <div
                        key={entry.classKey}
                        className="flex min-w-0 items-center justify-between gap-2 px-3 py-1.5 text-xs"
                      >
                        <span className="truncate text-foreground">
                          {entry.label}
                        </span>
                        <span className="shrink-0 font-semibold text-foreground font-numeric">
                          {entry.pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <Button
                  type="button"
                  variant={isCurrent ? "outline" : "default"}
                  disabled={savingPresetId !== null}
                  onClick={() => void handleSelectPreset(preset)}
                  className="w-full"
                >
                  {isSavingThis ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : isCurrent ? (
                    <Check className="size-3.5" />
                  ) : null}
                  Seguir esta carteira
                </Button>
              </Card>
            );
          })}
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          {ALLOCATION_PRESETS_DISCLAIMER}
        </p>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Meta Ativa + Calculadora de Aporte + Tabela de Rebalanceamento
  // ---------------------------------------------------------------------------
  const presetLabel = getAllocationPresetLabel(activePreset);
  const activePresetMeta =
    activePreset && activePreset !== "custom"
      ? ALLOCATION_PRESET_LIST.find((p) => p.id === activePreset) ?? null
      : null;

  return (
    <div className="w-full min-w-0 max-w-full space-y-4">
      {/* Cabeçalho da Meta Ativa */}
      <Card className="w-full min-w-0 gap-3 p-4 md:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Estratégia ativa
              </span>
              <Badge variant="outline" className="h-5 px-2 text-[11px]">
                {presetLabel}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {activePresetMeta
                ? activePresetMeta.subtitle
                : "Distribuição personalizada definida por você · Soma 100%"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPickingPreset(true)}
              className="flex-1 sm:flex-initial"
            >
              <Sparkles className="size-3.5" />
              Trocar estratégia
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openCustomEditor}
              className="flex-1 sm:flex-initial"
            >
              <SlidersHorizontal className="size-3.5" />
              Ajustar %
            </Button>
          </div>
        </div>

        {snapshot.emergencyFundBrl > 0 && (
          <p className="truncate border-t pt-2.5 text-xs text-muted-foreground">
            Reserva de Emergência (<Money value={snapshot.emergencyFundBrl} />)
            {" "}excluída das metas
          </p>
        )}
      </Card>

      {/* Card da Calculadora de Aporte */}
      <Card className="w-full min-w-0 gap-3.5 p-4 md:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="w-full min-w-0 flex-1 space-y-1.5 md:max-w-sm">
            <Label
              htmlFor="contribution-input"
              className="text-xs font-medium text-foreground sm:text-sm"
            >
              Quanto você vai aportar agora? (R$)
            </Label>
            <div className="relative flex min-w-0 items-center">
              <span className="pointer-events-none absolute left-3 text-xs font-medium text-muted-foreground font-numeric">
                R$
              </span>
              <Input
                id="contribution-input"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={contributionRaw}
                onChange={(e) => setContributionRaw(e.target.value)}
                className="h-10 w-full min-w-0 pl-9 text-base font-semibold font-numeric sm:h-9 sm:text-sm"
              />
            </div>
          </div>

          {/* Chips rápidos para simulação em 1 toque */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_CONTRIBUTION_CHIPS.map((chip) => {
              const isSelected = contributionRaw.trim() === chip.raw;
              return (
                <button
                  key={chip.raw}
                  type="button"
                  onClick={() => setContributionRaw(chip.raw)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center rounded-md border px-2.5 text-xs font-medium transition-colors font-numeric",
                    isSelected
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={!contributionRaw.trim()}
              onClick={() => setContributionRaw("")}
              className="inline-flex h-8 shrink-0 items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              Limpar
            </button>
          </div>
        </div>

        {rebalancePlan && rebalancePlan.contributionBrl > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>
              Rebalanceamento somente por compra · Total distribuído:{" "}
              <Money
                value={rebalancePlan.totalSuggestedBrl}
                className="font-semibold text-gain"
              />
            </span>
            <span>
              Patrimônio pós-aporte:{" "}
              <Money
                value={rebalancePlan.projectedTotal}
                className="font-medium text-foreground"
              />
            </span>
          </div>
        )}
      </Card>

      {/* Tabela / Lista de Rebalanceamento (100% tabular, zero gráficos) */}
      {rebalancePlan && (
        <section className="w-full min-w-0 space-y-2.5">
          <div className="flex min-w-0 items-baseline justify-between gap-2 px-0.5">
            <h2 className="truncate text-sm font-semibold tracking-tight">
              Prioridade por Classe
            </h2>
            <span className="shrink-0 text-xs text-muted-foreground font-numeric">
              {rebalancePlan.rows.length}{" "}
              {rebalancePlan.rows.length === 1 ? "classe" : "classes"}
            </span>
          </div>

          <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
            {/* Desktop: tabela alinhada */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-muted/30 text-left text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">Classe</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Posição Atual
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Atual / Meta
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Desvio
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Sugestão de Aporte
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Ação
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rebalancePlan.rows.map((row) => {
                    const isBelowTarget = row.deviationPct < -0.05;
                    const isAboveTarget = row.deviationPct > 0.05;
                    const hasSuggestion = row.suggestedBrl > 0;

                    return (
                      <tr
                        key={row.assetClass}
                        className="transition-colors hover:bg-muted/20"
                      >
                        <td className="px-4 py-3 font-medium text-foreground">
                          {row.label}
                        </td>

                        <td className="px-4 py-3 text-right">
                          <Money value={row.currentValueBrl} />
                        </td>

                        <td className="px-4 py-3 text-right font-numeric">
                          <span className="font-medium text-foreground">
                            {formatPercent(row.currentPct, { digits: 1 })}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            / {row.targetPct}%
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-numeric text-[11px]",
                              isBelowTarget
                                ? "border-gain/35 bg-gain/10 text-gain"
                                : isAboveTarget
                                  ? "border-border bg-muted/50 text-muted-foreground"
                                  : "border-border text-muted-foreground",
                            )}
                          >
                            {formatDeviationPp(row.deviationPct)}
                          </Badge>
                        </td>

                        <td className="px-4 py-3 text-right">
                          {hasSuggestion ? (
                            <div>
                              <p className="font-semibold text-gain">
                                <Money value={row.suggestedBrl} />
                              </p>
                              <p className="text-xs text-muted-foreground font-numeric">
                                Novo peso:{" "}
                                {formatPercent(row.projectedPctAfter, {
                                  digits: 1,
                                })}
                              </p>
                            </div>
                          ) : rebalancePlan.contributionBrl > 0 ? (
                            <div>
                              <p className="text-xs text-muted-foreground">
                                Sem aporte
                              </p>
                              <p className="text-xs text-muted-foreground font-numeric">
                                Novo peso:{" "}
                                {formatPercent(row.projectedPctAfter, {
                                  digits: 1,
                                })}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground font-numeric">
                              —
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right">
                          {(hasSuggestion ||
                            (rebalancePlan.contributionBrl === 0 &&
                              row.targetPct > 0)) && (
                            <Button
                              type="button"
                              variant={hasSuggestion ? "outline" : "ghost"}
                              size="xs"
                              onClick={() => onLaunchClass(row.assetClass)}
                            >
                              <Plus className="size-3" />
                              Lançar
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile: lista tabular compacta e contida em 375px */}
            <div className="divide-y md:hidden">
              {rebalancePlan.rows.map((row) => {
                const isBelowTarget = row.deviationPct < -0.05;
                const isAboveTarget = row.deviationPct > 0.05;
                const hasSuggestion = row.suggestedBrl > 0;

                return (
                  <div
                    key={row.assetClass}
                    className="w-full min-w-0 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                        {row.label}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "h-5 shrink-0 px-1.5 text-[10px] font-numeric",
                          isBelowTarget
                            ? "border-gain/35 bg-gain/10 text-gain"
                            : isAboveTarget
                              ? "border-border bg-muted/50 text-muted-foreground"
                              : "border-border text-muted-foreground",
                        )}
                      >
                        {formatDeviationPp(row.deviationPct)}
                      </Badge>
                    </div>

                    <div className="mt-1 flex min-w-0 items-baseline justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-muted-foreground">
                        <Money value={row.currentValueBrl} />
                      </span>
                      <span className="shrink-0 font-numeric">
                        <span className="font-medium text-foreground">
                          {formatPercent(row.currentPct, { digits: 1 })}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          / {row.targetPct}%
                        </span>
                      </span>
                    </div>

                    {hasSuggestion ? (
                      <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 rounded-md border border-gain/25 bg-gain/5 px-2.5 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-gain">
                            Aportar <Money value={row.suggestedBrl} />
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground font-numeric">
                            Novo peso:{" "}
                            {formatPercent(row.projectedPctAfter, {
                              digits: 1,
                            })}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onLaunchClass(row.assetClass)}
                          className="shrink-0 bg-card"
                        >
                          <Plus className="size-3" />
                          Lançar
                        </Button>
                      </div>
                    ) : rebalancePlan.contributionBrl > 0 ? (
                      <p className="mt-1.5 truncate text-[11px] text-muted-foreground font-numeric">
                        Sem aporte sugerido · Novo peso:{" "}
                        {formatPercent(row.projectedPctAfter, { digits: 1 })}
                      </p>
                    ) : (
                      row.targetPct > 0 && (
                        <div className="mt-2 flex justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onLaunchClass(row.assetClass)}
                          >
                            <Plus className="size-3" />
                            Lançar
                          </Button>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </section>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        {ALLOCATION_PRESETS_DISCLAIMER}
      </p>
    </div>
  );
}
