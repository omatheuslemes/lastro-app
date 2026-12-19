"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Lock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  deletePlanItem,
  loadFii100kPreset,
  saveChecklistState,
  togglePlanItemStatus,
  updateStrategyPlanSettings,
  upsertPlanItem,
} from "@/app/actions/asset-plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { Money } from "@/components/ui-lastro/money";
import { formatPercent, formatQuantity } from "@/lib/format";
import {
  buildOwnedByTickerFromSnapshot,
  calculateDay10Orders,
  calculatePlanPatrimonyBrl,
  type EvaluatedPlanItem,
  evaluateAssetPlan,
  FII_100K_DEFAULTS,
  FII_100K_PRESET,
} from "@/lib/portfolio/asset-plan";
import type { PlanQuoteEntry } from "@/lib/portfolio/portfolio-service";
import {
  isVpStale90Days,
  MONTHLY_RITUAL_ITEMS,
  normalizeChecklistState,
  type NormalizedChecklistState,
  QUARTERLY_RITUAL_ITEMS,
} from "@/lib/portfolio/ritual-checklist";
import {
  ASSET_CLASS_META,
  parseLocaleDecimal,
  type PortfolioSnapshot,
  VARIABLE_ASSET_CLASSES,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import type {
  AssetClass,
  PlanItemStatus,
  PlanMacroGroup,
  PortfolioPlanItem,
} from "@/types/database";

const FUNDOS_NET_URL =
  "https://fnet.bmfbovespa.com.br/fnet/publico/abrirGerenciadorDocumentosCVM";

function formatNumberForInput(
  value: number | null | undefined,
  decimals = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "";
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(decimals).replace(".", ",");
}

function getInvestidor10Url(ticker: string, assetClass: AssetClass): string {
  const clean = ticker.trim().toLowerCase();
  if (assetClass === "fii") {
    return `https://investidor10.com.br/fiis/${clean}/`;
  }
  if (assetClass === "acao_br") {
    return `https://investidor10.com.br/acoes/${clean}/`;
  }
  return `https://investidor10.com.br/`;
}

export interface LaunchDay10OrderPayload {
  assetClass: AssetClass;
  ticker: string;
  quantity: number;
  unitPrice: number;
}

export interface AssetPlanViewProps {
  snapshot: PortfolioSnapshot;
  items: PortfolioPlanItem[];
  quotesByTicker: Record<string, PlanQuoteEntry>;
  patrimonyGoalBrl: number | null;
  monthlyContributionBrl: number | null;
  cashCarryoverBrl: number;
  monthConfirmedDividendsBrl: number;
  initialChecklistState?: NormalizedChecklistState;
  todayIso?: string;
  onLaunchOrder: (order: LaunchDay10OrderPayload) => void;
}

export function AssetPlanView({
  snapshot,
  items,
  quotesByTicker,
  patrimonyGoalBrl,
  monthlyContributionBrl,
  cashCarryoverBrl,
  monthConfirmedDividendsBrl,
  initialChecklistState,
  todayIso,
  onLaunchOrder,
}: AssetPlanViewProps) {
  const router = useRouter();

  const [isLoadingPreset, setIsLoadingPreset] = useState(false);
  const [isRefreshingQuotes, setIsRefreshingQuotes] = useState(false);
  const [isSavingCarryover, setIsSavingCarryover] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Ritual da Etapa 6 (colapsado por padrão para manter o layout limpo)
  const [ritualExpanded, setRitualExpanded] = useState(false);
  const [isSavingChecklist, setIsSavingChecklist] = useState(false);
  const [checklistState, setChecklistState] = useState<NormalizedChecklistState>(() =>
    normalizeChecklistState(initialChecklistState, todayIso),
  );

  async function handleToggleChecklistItem(
    periodKind: "monthly" | "quarterly",
    itemId: string,
  ) {
    if (isSavingChecklist) return;

    const prevState = checklistState;
    const base = normalizeChecklistState(prevState, todayIso);
    const currentList =
      periodKind === "monthly" ? base.monthlyCompleted : base.quarterlyCompleted;
    const alreadyDone = currentList.includes(itemId);
    const updatedList = alreadyDone
      ? currentList.filter((id) => id !== itemId)
      : [...currentList, itemId];

    const nextState: NormalizedChecklistState =
      periodKind === "monthly"
        ? { ...base, monthlyCompleted: updatedList }
        : { ...base, quarterlyCompleted: updatedList };

    setChecklistState(nextState);
    setIsSavingChecklist(true);
    try {
      const res = await saveChecklistState(nextState);
      if (!res.ok) {
        setChecklistState(prevState);
        toast.error(res.error ?? "Não foi possível salvar o checklist.");
        return;
      }
      if (res.data) {
        setChecklistState(normalizeChecklistState(res.data, todayIso));
      }
    } catch {
      setChecklistState(prevState);
      toast.error("Erro de conexão ao salvar checklist.");
    } finally {
      setIsSavingChecklist(false);
    }
  }

  // Inputs do Piloto do Dia 10
  const [monthlyInputRaw, setMonthlyInputRaw] = useState(() =>
    formatNumberForInput(
      monthlyContributionBrl ?? FII_100K_DEFAULTS.monthlyContributionBrl,
    ),
  );
  const [dividendsInputRaw, setDividendsInputRaw] = useState(() =>
    monthConfirmedDividendsBrl > 0
      ? formatNumberForInput(monthConfirmedDividendsBrl)
      : "0",
  );
  const [carryoverInputRaw, setCarryoverInputRaw] = useState(() =>
    cashCarryoverBrl > 0 ? formatNumberForInput(cashCarryoverBrl) : "0",
  );

  // Inputs dos Ajustes da Trilha
  const [goalSettingRaw, setGoalSettingRaw] = useState(() =>
    formatNumberForInput(patrimonyGoalBrl ?? FII_100K_DEFAULTS.patrimonyGoalBrl),
  );
  const [monthlySettingRaw, setMonthlySettingRaw] = useState(() =>
    formatNumberForInput(
      monthlyContributionBrl ?? FII_100K_DEFAULTS.monthlyContributionBrl,
    ),
  );

  // Controle de fases colapsadas (fases travadas iniciam colapsadas)
  const [expandedLockedPhases, setExpandedLockedPhases] = useState<
    Record<number, boolean>
  >({});

  // Modal de edição/criação de item
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PortfolioPlanItem | null>(
    null,
  );

  const ownedByTicker = useMemo(
    () => buildOwnedByTickerFromSnapshot(snapshot),
    [snapshot],
  );

  const planPatrimonyBrl = useMemo(
    () => calculatePlanPatrimonyBrl(items, ownedByTicker),
    [items, ownedByTicker],
  );

  const effectiveGoalBrl =
    patrimonyGoalBrl && patrimonyGoalBrl > 0
      ? patrimonyGoalBrl
      : FII_100K_DEFAULTS.patrimonyGoalBrl;

  const evaluation = useMemo(
    () =>
      evaluateAssetPlan(
        items,
        ownedByTicker,
        quotesByTicker,
        planPatrimonyBrl,
        effectiveGoalBrl,
      ),
    [items, ownedByTicker, quotesByTicker, planPatrimonyBrl, effectiveGoalBrl],
  );

  const parsedMonthly = useMemo(() => {
    const val = parseLocaleDecimal(monthlyInputRaw);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [monthlyInputRaw]);

  const parsedDividends = useMemo(() => {
    const val = parseLocaleDecimal(dividendsInputRaw);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [dividendsInputRaw]);

  const parsedCarryover = useMemo(() => {
    const val = parseLocaleDecimal(carryoverInputRaw);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [carryoverInputRaw]);

  const totalAvailableBrl = useMemo(
    () =>
      Math.round((parsedMonthly + parsedDividends + parsedCarryover) * 100) /
      100,
    [parsedMonthly, parsedDividends, parsedCarryover],
  );

  const day10Result = useMemo(
    () => calculateDay10Orders(evaluation, totalAvailableBrl),
    [evaluation, totalAvailableBrl],
  );

  const phaseGroups = useMemo(() => {
    const map = new Map<number, EvaluatedPlanItem[]>();
    for (const item of evaluation.items) {
      const list = map.get(item.phase_number);
      if (list) {
        list.push(item);
      } else {
        map.set(item.phase_number, [item]);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([phaseNumber, phaseItems]) => {
        const minUnlock = Math.min(
          ...phaseItems.map((item) => item.unlock_patrimony_brl),
        );
        const anyUnlocked = phaseItems.some((item) => item.unlocked);
        const unlockedInPhase = phaseItems.filter((item) => item.unlocked).length;
        return {
          phaseNumber,
          items: phaseItems,
          minUnlock,
          anyUnlocked,
          unlockedInPhase,
        };
      });
  }, [evaluation.items]);

  async function handleLoadPreset() {
    if (isLoadingPreset) return;
    setIsLoadingPreset(true);
    try {
      const res = await loadFii100kPreset();
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível carregar a trilha.");
        return;
      }

      // Dispara atualização silenciosa de cotações imediatamente para o Mês 1
      await fetch("/api/quotes/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      }).catch(() => null);

      toast.success("Trilha FIIs R$ 100k carregada com sucesso.");
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao carregar o preset.");
    } finally {
      setIsLoadingPreset(false);
    }
  }

  async function handleRefreshPlanQuotes() {
    if (isRefreshingQuotes) return;
    setIsRefreshingQuotes(true);
    try {
      const res = await fetch("/api/quotes/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        updatedCount?: number;
        cooldownRemainingSeconds?: number;
        error?: string;
      };
      if (res.status === 429) {
        const sec = data.cooldownRemainingSeconds ?? 60;
        toast.warning(`Aguarde ${sec}s antes de atualizar novamente.`);
        return;
      }
      if (!res.ok) {
        toast.error(data.error ?? "Não foi possível atualizar as cotações.");
        return;
      }
      toast.success(
        data.updatedCount && data.updatedCount > 0
          ? `${data.updatedCount} cotações atualizadas.`
          : "Cotações verificadas.",
      );
      router.refresh();
    } catch {
      toast.error("Falha de conexão ao atualizar cotações.");
    } finally {
      setIsRefreshingQuotes(false);
    }
  }

  async function handleSaveCarryover() {
    if (isSavingCarryover) return;
    setIsSavingCarryover(true);
    try {
      const res = await updateStrategyPlanSettings({
        cashCarryoverBrl: day10Result.cashCarryoverBrl,
      });
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível salvar a sobra.");
        return;
      }
      setCarryoverInputRaw(
        day10Result.cashCarryoverBrl > 0
          ? formatNumberForInput(day10Result.cashCarryoverBrl)
          : "0",
      );
      toast.success("Sobra salva para o próximo mês.");
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao salvar a sobra.");
    } finally {
      setIsSavingCarryover(false);
    }
  }

  async function handleToggleFrozen(item: EvaluatedPlanItem) {
    if (togglingId) return;
    const nextStatus: PlanItemStatus =
      item.status === "frozen" ? "active" : "frozen";
    setTogglingId(item.id);
    try {
      const res = await togglePlanItemStatus(item.id, nextStatus);
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível alterar o status.");
        return;
      }
      toast.success(
        nextStatus === "frozen"
          ? `${item.ticker} congelado na Trava 1.`
          : `${item.ticker} reativado na trilha.`,
      );
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao atualizar status.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSavePlanSettings(e: React.FormEvent) {
    e.preventDefault();
    if (isSavingSettings) return;

    const goalVal = parseLocaleDecimal(goalSettingRaw);
    const monthlyVal = parseLocaleDecimal(monthlySettingRaw);

    if (!Number.isFinite(goalVal) || goalVal <= 0) {
      toast.error("Informe uma meta patrimonial maior que zero.");
      return;
    }
    if (!Number.isFinite(monthlyVal) || monthlyVal <= 0) {
      toast.error("Informe um aporte mensal padrão maior que zero.");
      return;
    }

    setIsSavingSettings(true);
    try {
      const res = await updateStrategyPlanSettings({
        patrimonyGoalBrl: goalVal,
        monthlyContributionBrl: monthlyVal,
      });
      if (!res.ok) {
        toast.error(res.error ?? "Não foi possível salvar os ajustes.");
        return;
      }
      setMonthlyInputRaw(formatNumberForInput(monthlyVal));
      toast.success("Ajustes da trilha atualizados.");
      router.refresh();
    } catch {
      toast.error("Erro de conexão ao salvar ajustes.");
    } finally {
      setIsSavingSettings(false);
    }
  }

  function openNewItemDialog() {
    setEditingItem(null);
    setItemDialogOpen(true);
  }

  function openEditItemDialog(item: EvaluatedPlanItem) {
    const raw = items.find((entry) => entry.id === item.id) ?? {
      id: item.id,
      user_id: "",
      ticker: item.ticker,
      asset_class: item.asset_class,
      macro_group: item.macro_group,
      subsegment: item.subsegment,
      target_weight: item.target_weight,
      unlock_patrimony_brl: item.unlock_patrimony_brl,
      phase_number: item.phase_number,
      vp_per_share: item.vp_per_share,
      max_pvp: item.max_pvp,
      status: item.status,
      notes: item.notes,
      created_at: "",
      updated_at: "",
    };
    setEditingItem(raw);
    setItemDialogOpen(true);
  }

  // ---------------------------------------------------------------------------
  // Estado vazio: boas-vindas com carregamento em 1 clique do Preset Oficial
  // ---------------------------------------------------------------------------
  if (items.length === 0) {
    return (
      <div className="w-full min-w-0 max-w-full space-y-4">
        <Card className="w-full min-w-0 gap-4 p-4 md:p-5">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight">
                Trilha FIIs R$ 100k
              </h2>
              <Badge variant="outline" className="h-5 px-2 text-[11px] font-numeric">
                11 FIIs · 4 Fases
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Carteira-alvo progressiva com{" "}
              <span className="font-medium text-foreground">40% Papel / 60% Tijolo</span>,
              liberação automática por patrimônio e{" "}
              <span className="font-medium text-foreground">
                Piloto do Dia 10 em cotas inteiras
              </span>{" "}
              (aporte padrão R$ 1.250/mês → meta R$ 100.000).
            </p>
          </div>

          {/* Resumo tabular das 4 fases */}
          <div className="divide-y overflow-hidden rounded-lg border bg-muted/20 text-xs">
            {[1, 2, 3, 4].map((phase) => {
              const phaseItems = FII_100K_PRESET.filter(
                (entry) => entry.phase_number === phase,
              );
              const minUnlock = Math.min(
                ...phaseItems.map((entry) => entry.unlock_patrimony_brl),
              );
              return (
                <div
                  key={phase}
                  className="flex min-w-0 flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-semibold text-foreground font-numeric">
                      Fase {phase}
                    </span>
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      {phaseItems.map((p) => p.ticker).join(" · ")}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground font-numeric">
                    {minUnlock === 0
                      ? "Liberada no Mês 1"
                      : `A partir de R$ ${minUnlock.toLocaleString("pt-BR")}`}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              disabled={isLoadingPreset}
              onClick={() => void handleLoadPreset()}
              className="w-full sm:w-auto"
            >
              {isLoadingPreset ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              Carregar Trilha FIIs R$ 100k (11 FIIs)
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isLoadingPreset}
              onClick={openNewItemDialog}
              className="w-full sm:w-auto"
            >
              <Plus className="size-4" />
              Adicionar ativo manualmente
            </Button>
          </div>
        </Card>

        <PlanItemDialog
          open={itemDialogOpen}
          onOpenChange={setItemDialogOpen}
          editingItem={editingItem}
          onSaved={() => router.refresh()}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Plano ativo: 3 blocos limpos e compactos
  // ---------------------------------------------------------------------------
  const isPhase1Only = evaluation.unlockedCount > 0 && evaluation.currentPhase === 1;
  const totalPlanWeight = evaluation.items.reduce(
    (sum, item) => sum + item.target_weight,
    0,
  );

  return (
    <div className="w-full min-w-0 max-w-full space-y-5">
      {/* ===================================================================== */}
      {/* BLOCO 1 — Piloto do Dia 10 (Cotas Inteiras)                           */}
      {/* ===================================================================== */}
      <Card className="w-full min-w-0 gap-4 overflow-hidden p-4 md:p-5">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight">
                Piloto do Dia 10
              </h2>
              <Badge variant="outline" className="h-5 px-2 text-[11px] font-numeric">
                Fase {evaluation.currentPhase} · {evaluation.unlockedCount}/
                {evaluation.totalCount} liberados
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Regra das 4 Travas em cotas inteiras · Patrimônio na trilha:{" "}
              <Money
                value={evaluation.planPatrimonyBrl}
                className="font-medium text-foreground"
              />
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRefreshingQuotes}
            onClick={() => void handleRefreshPlanQuotes()}
            className="w-full shrink-0 sm:w-auto"
          >
            {isRefreshingQuotes ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            Atualizar cotações
          </Button>
        </div>

        {/* 3 inputs numéricos compactos */}
        <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="day10-monthly" className="text-xs text-muted-foreground">
              Aporte do mês (R$)
            </Label>
            <Input
              id="day10-monthly"
              type="text"
              inputMode="decimal"
              value={monthlyInputRaw}
              onChange={(e) => setMonthlyInputRaw(e.target.value)}
              placeholder="1250"
              className="h-10 text-base font-semibold font-numeric sm:h-9 sm:text-sm"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="day10-dividends" className="text-xs text-muted-foreground">
              Dividendos disponíveis (R$)
            </Label>
            <Input
              id="day10-dividends"
              type="text"
              inputMode="decimal"
              value={dividendsInputRaw}
              onChange={(e) => setDividendsInputRaw(e.target.value)}
              placeholder="0"
              className="h-10 text-base font-semibold font-numeric sm:h-9 sm:text-sm"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="day10-carryover" className="text-xs text-muted-foreground">
              Sobra anterior (R$)
            </Label>
            <Input
              id="day10-carryover"
              type="text"
              inputMode="decimal"
              value={carryoverInputRaw}
              onChange={(e) => setCarryoverInputRaw(e.target.value)}
              placeholder="0"
              className="h-10 text-base font-semibold font-numeric sm:h-9 sm:text-sm"
            />
          </div>
        </div>

        {/* Total disponível em destaque */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-2.5 text-xs">
          <span className="text-muted-foreground">Total disponível para ordem limitada</span>
          <span className="text-sm font-semibold text-foreground font-numeric">
            <Money value={totalAvailableBrl} />
          </span>
        </div>

        {/* Avisos transparentes de travas (P/VP, congelado, sem cotação) */}
        {(day10Result.skippedByPvp.length > 0 ||
          day10Result.frozenItems.length > 0 ||
          day10Result.missingQuoteTickers.length > 0) && (
          <div className="space-y-1.5 text-xs">
            {day10Result.skippedByPvp.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0 break-words">
                  Pulado pelo teto P/VP:{" "}
                  <span className="font-mono font-semibold">
                    {day10Result.skippedByPvp
                      .map(
                        (s) =>
                          `${s.ticker} (${s.currentPvp.toFixed(2).replace(".", ",")} > ${s.maxPvp.toFixed(2).replace(".", ",")})`,
                      )
                      .join(", ")}
                  </span>
                </span>
              </div>
            )}

            {day10Result.frozenItems.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2 text-muted-foreground">
                <PauseCircle className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0 break-words">
                  Congelados (Trava 1):{" "}
                  <span className="font-mono font-medium text-foreground">
                    {day10Result.frozenItems.map((f) => f.ticker).join(", ")}
                  </span>
                </span>
              </div>
            )}

            {day10Result.missingQuoteTickers.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-muted-foreground">
                <span className="min-w-0 break-words">
                  Sem cotação ao vivo:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {day10Result.missingQuoteTickers.join(", ")}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={isRefreshingQuotes}
                  onClick={() => void handleRefreshPlanQuotes()}
                  className="shrink-0 font-medium text-foreground underline underline-offset-2 hover:text-gain disabled:opacity-50"
                >
                  Atualizar cotações
                </button>
              </div>
            )}
          </div>
        )}

        {/* Lista de Compras Sugerida (Ordem Limitada) */}
        {day10Result.orders.length > 0 ? (
          <div className="w-full min-w-0 divide-y overflow-hidden rounded-lg border">
            {day10Result.orders.map((order) => (
              <div
                key={order.ticker}
                className="flex w-full min-w-0 items-center justify-between gap-2.5 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="font-mono text-sm font-semibold text-foreground font-numeric">
                      {order.quantity} × {order.ticker}
                    </span>
                    <Badge
                      variant="outline"
                      className="h-4 shrink-0 px-1.5 text-[10px] font-normal"
                    >
                      {order.reason}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground font-numeric">
                    <Money value={order.unitPriceBrl} /> / cota
                    {order.currentPvp !== null && (
                      <> · P/VP {order.currentPvp.toFixed(2).replace(".", ",")}</>
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    <p className="text-xs font-semibold text-foreground sm:text-sm">
                      <Money value={order.totalBrl} />
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      onLaunchOrder({
                        assetClass: order.assetClass,
                        ticker: order.ticker,
                        quantity: order.quantity,
                        unitPrice: order.unitPriceBrl,
                      })
                    }
                    className="shrink-0"
                  >
                    <Plus className="size-3" />
                    Lançar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            {totalAvailableBrl <= 0
              ? "Informe um valor de aporte, dividendos ou sobra maior que zero para gerar a ordem do Dia 10."
              : day10Result.missingQuoteTickers.length > 0
                ? "Atualize as cotações para calcular as quantidades em cotas inteiras."
                : "Nenhum ativo elegível dentro dos tetos de P/VP para o valor disponível."}
          </div>
        )}

        {/* Rodapé do Piloto: Total alocado + Sobra + Salvar sobra */}
        <div className="flex min-w-0 flex-col gap-2.5 border-t pt-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Alocado:{" "}
              <Money
                value={day10Result.totalAllocatedBrl}
                className="font-semibold text-gain"
              />
            </span>
            <span>
              Sobra p/ próximo mês:{" "}
              <Money
                value={day10Result.cashCarryoverBrl}
                className="font-semibold text-foreground"
              />
            </span>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={isSavingCarryover}
            onClick={() => void handleSaveCarryover()}
            className="w-fit shrink-0"
          >
            {isSavingCarryover ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Save className="size-3" />
            )}
            Salvar sobra
          </Button>
        </div>
      </Card>

      {/* ===================================================================== */}
      {/* BLOCO 2 — Mapa das Fases & Ativos (Editável)                          */}
      {/* ===================================================================== */}
      <section className="w-full min-w-0 space-y-3">
        <div className="flex min-w-0 flex-col gap-1.5 px-0.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold tracking-tight">
              Mapa das Fases & Ativos ({evaluation.totalCount})
            </h2>
            <p className="truncate text-xs text-muted-foreground font-numeric">
              Papel {formatPercent(evaluation.macroSummary.papel.currentPct, { digits: 1 })} /{" "}
              {evaluation.macroSummary.papel.targetPct}% · Tijolo{" "}
              {formatPercent(evaluation.macroSummary.tijolo.currentPct, { digits: 1 })} /{" "}
              {evaluation.macroSummary.tijolo.targetPct}% · Soma plano:{" "}
              {formatPercent(totalPlanWeight, { digits: 0 })}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openNewItemDialog}
            className="w-full shrink-0 sm:w-auto"
          >
            <Plus className="size-3.5" />
            Adicionar ativo
          </Button>
        </div>

        {/* Células numéricas da Meta (sem barra gráfica) */}
        {evaluation.goalProgress.goalBrl > 0 && (
          <div className="grid w-full min-w-0 grid-cols-2 gap-2.5">
            <Card className="min-w-0 gap-0.5 px-3 py-2.5">
              <span className="truncate text-[11px] text-muted-foreground">
                Meta da trilha
              </span>
              <span className="truncate text-sm font-semibold text-foreground font-numeric">
                <Money value={evaluation.goalProgress.goalBrl} /> (
                {formatPercent(evaluation.goalProgress.progressPct, { digits: 1 })})
              </span>
            </Card>
            <Card className="min-w-0 gap-0.5 px-3 py-2.5">
              <span className="truncate text-[11px] text-muted-foreground">
                Faltam para a meta
              </span>
              <span className="truncate text-sm font-semibold text-foreground font-numeric">
                <Money value={evaluation.goalProgress.missingBrl} />
              </span>
            </Card>
          </div>
        )}

        <div className="w-full min-w-0 space-y-3">
          {phaseGroups.map((group) => {
            const isExpanded =
              group.anyUnlocked || Boolean(expandedLockedPhases[group.phaseNumber]);

            return (
              <Card
                key={group.phaseNumber}
                className="w-full min-w-0 gap-0 overflow-hidden py-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (group.anyUnlocked) return;
                    setExpandedLockedPhases((prev) => ({
                      ...prev,
                      [group.phaseNumber]: !prev[group.phaseNumber],
                    }));
                  }}
                  className={cn(
                    "flex w-full min-w-0 items-center justify-between gap-2 bg-muted/30 px-3.5 py-2.5 text-left text-xs",
                    !group.anyUnlocked && "cursor-pointer hover:bg-muted/50",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {!group.anyUnlocked && (
                      <Lock className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate font-semibold text-foreground font-numeric">
                      Fase {group.phaseNumber} ·{" "}
                      {group.anyUnlocked ? "Liberada" : "A partir de "}
                      {!group.anyUnlocked && <Money value={group.minUnlock} />}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 text-muted-foreground font-numeric">
                    <span>
                      {group.unlockedInPhase}/{group.items.length}
                    </span>
                    {!group.anyUnlocked && (
                      <ChevronDown
                        className={cn(
                          "size-3.5 transition-transform",
                          isExpanded && "rotate-180",
                        )}
                      />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="divide-y border-t">
                    {group.items.map((item) => {
                      const isFrozen = item.status === "frozen";
                      const isAlert = item.status === "alert";
                      const pvpText =
                        item.currentPvp !== null
                          ? item.currentPvp.toFixed(2).replace(".", ",")
                          : "—";
                      const maxPvpText =
                        item.max_pvp !== null
                          ? item.max_pvp.toFixed(2).replace(".", ",")
                          : null;

                      return (
                        <div
                          key={item.id}
                          className={cn(
                            "w-full min-w-0 space-y-2 px-3.5 py-3",
                            isFrozen && "opacity-75",
                          )}
                        >
                          <div className="flex min-w-0 items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className="font-mono text-sm font-semibold text-foreground">
                                  {item.ticker}
                                </span>
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1.5 text-[10px] font-normal capitalize"
                                >
                                  {item.macro_group}
                                </Badge>
                                {isFrozen && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 border-border bg-muted px-1.5 text-[10px] text-muted-foreground"
                                  >
                                    Congelado
                                  </Badge>
                                )}
                                {isAlert && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                                  >
                                    Alerta
                                  </Badge>
                                )}
                                {item.isOverPvpCap && !isFrozen && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                                  >
                                    Acima teto P/VP
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                {item.subsegment ?? ASSET_CLASS_META[item.asset_class].singularLabel}
                                {" · "}
                                {item.currentQty > 0 ? (
                                  <>
                                    {formatQuantity(item.currentQty)} cotas (
                                    <Money value={item.currentValueBrl} />)
                                  </>
                                ) : (
                                  "0 cotas"
                                )}
                              </p>
                            </div>

                            <div className="shrink-0 text-right font-numeric">
                              <p className="text-xs font-semibold text-foreground">
                                {item.livePriceBrl !== null ? (
                                  <Money value={item.livePriceBrl} />
                                ) : (
                                  <span className="text-muted-foreground">Sem cotação</span>
                                )}
                              </p>
                               <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                                 <span>
                                   P/VP {pvpText}
                                   {maxPvpText ? ` / ${maxPvpText}` : ""}
                                 </span>
                                 {item.unlocked &&
                                   item.vp_per_share !== null &&
                                   isVpStale90Days(item.updated_at, todayIso) && (
                                     <Badge
                                       variant="outline"
                                       className="h-4 border-amber-500/40 bg-amber-500/10 px-1 text-[9px] font-medium text-amber-700 dark:text-amber-400"
                                     >
                                       VP &gt;90d
                                     </Badge>
                                   )}
                               </p>
                            </div>
                          </div>

                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground font-numeric">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span>
                                Meta final:{" "}
                                <span className="font-medium text-foreground">
                                  {formatPercent(item.target_weight, { digits: 0 })}
                                </span>
                              </span>
                              {item.unlocked && (
                                <span>
                                  {isPhase1Only ? "Fase 1:" : "Fase atual:"}{" "}
                                  <span className="font-medium text-foreground">
                                    {formatPercent(item.effectiveTargetPct, { digits: 1 })}
                                  </span>
                                </span>
                              )}
                              {item.unlock_patrimony_brl > 0 && (
                                <span>
                                  Gatilho: <Money value={item.unlock_patrimony_brl} />
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <a
                                href={getInvestidor10Url(item.ticker, item.asset_class)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                I10
                                <ExternalLink className="size-2.5" />
                              </a>
                              <a
                                href={FUNDOS_NET_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                FNet
                                <ExternalLink className="size-2.5" />
                              </a>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={togglingId === item.id}
                                onClick={() => void handleToggleFrozen(item)}
                              >
                                {togglingId === item.id ? (
                                  <Loader2 className="size-3 animate-spin" />
                                ) : isFrozen ? (
                                  <PlayCircle className="size-3" />
                                ) : (
                                  <PauseCircle className="size-3" />
                                )}
                                {isFrozen ? "Reativar" : "Congelar"}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() => openEditItemDialog(item)}
                              >
                                <Pencil className="size-3" />
                                Editar
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* RITUAL DA ETAPA 6 — Checklist Mensal & Trimestral (colapsável)        */}
      {/* ===================================================================== */}
      <Card className="w-full min-w-0 gap-0 overflow-hidden py-0">
        <button
          type="button"
          aria-expanded={ritualExpanded}
          onClick={() => setRitualExpanded((prev) => !prev)}
          className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 bg-muted/20 px-4 py-3 text-left transition-colors hover:bg-muted/40 md:px-5"
        >
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold tracking-tight">
              Ritual do Dia 10 &amp; Trimestral
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground font-numeric">
              {checklistState.monthlyPeriod} · {checklistState.quarterlyPeriod}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground font-numeric">
              Mensal {checklistState.monthlyCompleted.length}/
              {MONTHLY_RITUAL_ITEMS.length} · Trim.{" "}
              {checklistState.quarterlyCompleted.length}/
              {QUARTERLY_RITUAL_ITEMS.length}
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                ritualExpanded && "rotate-180",
              )}
            />
          </div>
        </button>

        {ritualExpanded && (
          <div className="divide-y border-t text-xs">
            <div className="space-y-2 px-4 py-3.5 md:px-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold tracking-tight text-foreground">
                  Checklist Mensal ({checklistState.monthlyPeriod})
                </p>
                <span className="text-[11px] text-muted-foreground font-numeric">
                  {checklistState.monthlyCompleted.length}/
                  {MONTHLY_RITUAL_ITEMS.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {MONTHLY_RITUAL_ITEMS.map((step) => {
                  const checked = checklistState.monthlyCompleted.includes(step.id);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={isSavingChecklist}
                      onClick={() => void handleToggleChecklistItem("monthly", step.id)}
                      className="flex w-full min-w-0 items-start gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors hover:bg-muted/30 disabled:opacity-60"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border",
                          checked
                            ? "border-gain bg-gain text-background"
                            : "border-muted-foreground/40 bg-background",
                        )}
                      >
                        {checked && <Check className="size-3" strokeWidth={2.5} />}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 break-words leading-snug",
                          checked
                            ? "text-muted-foreground line-through"
                            : "text-foreground",
                        )}
                      >
                        {step.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 px-4 py-3.5 md:px-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold tracking-tight text-foreground">
                  Checklist Trimestral ({checklistState.quarterlyPeriod})
                </p>
                <span className="text-[11px] text-muted-foreground font-numeric">
                  {checklistState.quarterlyCompleted.length}/
                  {QUARTERLY_RITUAL_ITEMS.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {QUARTERLY_RITUAL_ITEMS.map((step) => {
                  const checked = checklistState.quarterlyCompleted.includes(step.id);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={isSavingChecklist}
                      onClick={() => void handleToggleChecklistItem("quarterly", step.id)}
                      className="flex w-full min-w-0 items-start gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors hover:bg-muted/30 disabled:opacity-60"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border",
                          checked
                            ? "border-gain bg-gain text-background"
                            : "border-muted-foreground/40 bg-background",
                        )}
                      >
                        {checked && <Check className="size-3" strokeWidth={2.5} />}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 break-words leading-snug",
                          checked
                            ? "text-muted-foreground line-through"
                            : "text-foreground",
                        )}
                      >
                        {step.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* ===================================================================== */}
      {/* BLOCO 3 — Ajustes da Trilha (discreto)                                */}
      {/* ===================================================================== */}
      <Card className="w-full min-w-0 gap-3 p-4 md:p-5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight">
            Ajustes da Trilha
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Defina sua meta patrimonial e o aporte mensal padrão pré-carregado no Dia 10.
          </p>
        </div>

        <form
          onSubmit={handleSavePlanSettings}
          className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end"
        >
          <div className="min-w-0 space-y-1">
            <Label htmlFor="plan-goal-input" className="text-xs text-muted-foreground">
              Meta patrimonial (R$)
            </Label>
            <Input
              id="plan-goal-input"
              type="text"
              inputMode="decimal"
              value={goalSettingRaw}
              onChange={(e) => setGoalSettingRaw(e.target.value)}
              className="h-10 text-base font-numeric sm:h-9 sm:text-sm"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="plan-monthly-input" className="text-xs text-muted-foreground">
              Aporte mensal padrão (R$)
            </Label>
            <Input
              id="plan-monthly-input"
              type="text"
              inputMode="decimal"
              value={monthlySettingRaw}
              onChange={(e) => setMonthlySettingRaw(e.target.value)}
              className="h-10 text-base font-numeric sm:h-9 sm:text-sm"
            />
          </div>

          <Button
            type="submit"
            variant="outline"
            disabled={isSavingSettings}
            className="h-10 w-full sm:h-9 sm:w-auto"
          >
            {isSavingSettings ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            Salvar ajustes
          </Button>
        </form>
      </Card>

      <PlanItemDialog
        open={itemDialogOpen}
        onOpenChange={setItemDialogOpen}
        editingItem={editingItem}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Modal de Edição / Adição de Ativo no Plano (React 19 key-reset pattern)
// -----------------------------------------------------------------------------

function PlanItemDialog({
  open,
  onOpenChange,
  editingItem,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: PortfolioPlanItem | null;
  onSaved: () => void;
}) {
  const formKey = editingItem?.id ?? "new-plan-item";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && (
          <PlanItemDialogBody
            key={formKey}
            editingItem={editingItem}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlanItemDialogBody({
  editingItem,
  onClose,
  onSaved,
}: {
  editingItem: PortfolioPlanItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEditing = editingItem !== null;

  const [ticker, setTicker] = useState(editingItem?.ticker ?? "");
  const [assetClass, setAssetClass] = useState<AssetClass>(
    editingItem?.asset_class ?? "fii",
  );
  const [macroGroup, setMacroGroup] = useState<PlanMacroGroup>(
    editingItem?.macro_group ?? "tijolo",
  );
  const [subsegment, setSubsegment] = useState(editingItem?.subsegment ?? "");
  const [targetWeightRaw, setTargetWeightRaw] = useState(() =>
    editingItem ? formatNumberForInput(editingItem.target_weight, 2) : "10",
  );
  const [phaseRaw, setPhaseRaw] = useState(() =>
    editingItem ? String(editingItem.phase_number) : "1",
  );
  const [unlockRaw, setUnlockRaw] = useState(() =>
    editingItem ? formatNumberForInput(editingItem.unlock_patrimony_brl, 0) : "0",
  );
  const [vpRaw, setVpRaw] = useState(() =>
    editingItem?.vp_per_share ? formatNumberForInput(editingItem.vp_per_share, 2) : "",
  );
  const [maxPvpRaw, setMaxPvpRaw] = useState(() =>
    editingItem?.max_pvp ? formatNumberForInput(editingItem.max_pvp, 2) : "1,05",
  );
  const [status, setStatus] = useState<PlanItemStatus>(
    editingItem?.status ?? "active",
  );
  const [notes, setNotes] = useState(editingItem?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving || isDeleting) return;
    setError(null);

    const cleanedTicker = ticker.trim().toUpperCase();
    if (!cleanedTicker) {
      setError("Informe o ticker do ativo.");
      return;
    }

    const weight = parseLocaleDecimal(targetWeightRaw);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      setError("Peso-alvo inválido (0 a 100%).");
      return;
    }

    const phase = Number.parseInt(phaseRaw.trim(), 10);
    if (!Number.isFinite(phase) || phase < 1) {
      setError("Fase deve ser um número inteiro >= 1.");
      return;
    }

    const unlock = parseLocaleDecimal(unlockRaw || "0");
    if (!Number.isFinite(unlock) || unlock < 0) {
      setError("Gatilho patrimonial não pode ser negativo.");
      return;
    }

    const vp = vpRaw.trim() ? parseLocaleDecimal(vpRaw) : null;
    if (vp !== null && (!Number.isFinite(vp) || vp <= 0)) {
      setError("VP por cota deve ser maior que zero.");
      return;
    }

    const maxPvp = maxPvpRaw.trim() ? parseLocaleDecimal(maxPvpRaw) : null;
    if (maxPvp !== null && (!Number.isFinite(maxPvp) || maxPvp <= 0)) {
      setError("Teto P/VP deve ser maior que zero.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await upsertPlanItem({
        id: editingItem?.id,
        ticker: cleanedTicker,
        assetClass,
        macroGroup,
        subsegment: subsegment.trim() || null,
        targetWeight: weight,
        unlockPatrimonyBrl: unlock,
        phaseNumber: phase,
        vpPerShare: vp,
        maxPvp,
        status,
        notes: notes.trim() || null,
      });

      if (!res.ok) {
        setError(res.error ?? "Não foi possível salvar o ativo.");
        return;
      }

      toast.success(
        isEditing
          ? `${cleanedTicker} atualizado na trilha.`
          : `${cleanedTicker} adicionado à trilha.`,
      );
      onClose();
      onSaved();
    } catch {
      setError("Erro de conexão ao salvar o ativo.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingItem || isDeleting || isSaving) return;
    setIsDeleting(true);
    try {
      const res = await deletePlanItem(editingItem.id);
      if (!res.ok) {
        setError(res.error ?? "Não foi possível remover o ativo.");
        return;
      }
      toast.success(`${editingItem.ticker} removido da trilha.`);
      onClose();
      onSaved();
    } catch {
      setError("Erro de conexão ao remover ativo.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="truncate">
          {isEditing ? `Editar ${editingItem.ticker}` : "Adicionar ativo na trilha"}
        </DialogTitle>
        <DialogDescription>
          Ajuste VP trimestral, teto de P/VP, peso-alvo, fase ou status do ativo.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="w-full min-w-0 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="plan-item-ticker">Ticker</Label>
            <Input
              id="plan-item-ticker"
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              placeholder="KNSC11"
              className="h-9 font-mono uppercase"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-class">Classe</Label>
            <Select
              value={assetClass}
              onValueChange={(v) => setAssetClass(v as AssetClass)}
            >
              <SelectTrigger id="plan-item-class" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VARIABLE_ASSET_CLASSES.map((cls) => (
                  <SelectItem key={cls} value={cls}>
                    {ASSET_CLASS_META[cls].singularLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="plan-item-macro">Grupo Macro</Label>
            <Select
              value={macroGroup}
              onValueChange={(v) => setMacroGroup(v as PlanMacroGroup)}
            >
              <SelectTrigger id="plan-item-macro" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="papel">Papel</SelectItem>
                <SelectItem value="tijolo">Tijolo</SelectItem>
                <SelectItem value="outros">Outros</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-subsegment">Subsegmento</Label>
            <Input
              id="plan-item-subsegment"
              value={subsegment}
              onChange={(e) => setSubsegment(e.target.value)}
              placeholder="Logística"
              className="h-9"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="plan-item-weight">Peso (%)</Label>
            <Input
              id="plan-item-weight"
              type="text"
              inputMode="decimal"
              value={targetWeightRaw}
              onChange={(e) => setTargetWeightRaw(e.target.value)}
              className="h-9 text-base font-numeric sm:text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-phase">Fase</Label>
            <Input
              id="plan-item-phase"
              type="text"
              inputMode="numeric"
              value={phaseRaw}
              onChange={(e) => setPhaseRaw(e.target.value.replace(/[^\d]/g, ""))}
              className="h-9 text-base font-numeric sm:text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-unlock">Gatilho (R$)</Label>
            <Input
              id="plan-item-unlock"
              type="text"
              inputMode="decimal"
              value={unlockRaw}
              onChange={(e) => setUnlockRaw(e.target.value)}
              className="h-9 text-base font-numeric sm:text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="plan-item-vp">VP/cota (R$)</Label>
            <Input
              id="plan-item-vp"
              type="text"
              inputMode="decimal"
              value={vpRaw}
              onChange={(e) => setVpRaw(e.target.value)}
              placeholder="8,78"
              className="h-9 text-base font-numeric sm:text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-maxpvp">Teto P/VP</Label>
            <Input
              id="plan-item-maxpvp"
              type="text"
              inputMode="decimal"
              value={maxPvpRaw}
              onChange={(e) => setMaxPvpRaw(e.target.value)}
              placeholder="1,05"
              className="h-9 text-base font-numeric sm:text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="plan-item-status">Status</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as PlanItemStatus)}
            >
              <SelectTrigger id="plan-item-status" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Ativo</SelectItem>
                <SelectItem value="frozen">Congelado</SelectItem>
                <SelectItem value="alert">Alerta</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="plan-item-notes">Notas (opcional)</Label>
          <Input
            id="plan-item-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: VP atualizado dez/2026"
            className="h-9"
          />
        </div>

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="sm:justify-between">
          {isEditing ? (
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting || isSaving}
              onClick={() => void handleDelete()}
              className="text-destructive hover:text-destructive"
            >
              {isDeleting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              Remover
            </Button>
          ) : (
            <span className="hidden sm:inline" />
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSaving || isDeleting}
              onClick={onClose}
              className="flex-1 sm:flex-initial"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isSaving || isDeleting}
              className="flex-1 sm:flex-initial"
            >
              {isSaving && <Loader2 className="size-3.5 animate-spin" />}
              Salvar
            </Button>
          </div>
        </DialogFooter>
      </form>
    </>
  );
}
