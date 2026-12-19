"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/actions/portfolio";
import { normalizeAssetSymbol } from "@/lib/market/symbols";
import {
  FII_100K_DEFAULTS,
  FII_100K_PRESET,
} from "@/lib/portfolio/asset-plan";
import { normalizeChecklistState } from "@/lib/portfolio/ritual-checklist";
import { getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type {
  AssetClass,
  ChecklistState,
  PlanItemStatus,
  PlanMacroGroup,
  PortfolioPlanItem,
  StrategyMode,
} from "@/types/database";

const VALID_STRATEGY_MODES = new Set<StrategyMode>(["classes", "assets"]);
const VALID_MACRO_GROUPS = new Set<PlanMacroGroup>([
  "papel",
  "tijolo",
  "outros",
]);
const VALID_PLAN_STATUSES = new Set<PlanItemStatus>([
  "active",
  "frozen",
  "alert",
]);
const VALID_ASSET_CLASSES = new Set<AssetClass>([
  "acao_br",
  "fii",
  "etf_br",
  "bdr",
  "stock_us",
  "etf_us",
  "cripto",
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function revalidatePlanPaths() {
  revalidatePath("/");
  revalidatePath("/carteira");
}

export async function loadFii100kPreset(): Promise<
  ActionResult<{
    itemsCount: number;
    strategyMode: StrategyMode;
    patrimonyGoalBrl: number;
    monthlyContributionBrl: number;
  }>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const rows = FII_100K_PRESET.map((item) => ({
      user_id: user.id,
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
      notes: item.notes ?? null,
    }));

    const { error: itemsError } = await supabase
      .from("portfolio_plan_items")
      .upsert(rows, { onConflict: "user_id,ticker" });

    if (itemsError) {
      console.error("[asset-plan:load-preset:items]", {
        code: itemsError.code ?? null,
        message: itemsError.message ?? null,
        details: itemsError.details ?? null,
      });
      return {
        ok: false,
        error: "Não foi possível carregar os ativos da Trilha FIIs R$ 100k.",
      };
    }

    const { error: settingsError } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          strategy_mode: FII_100K_DEFAULTS.strategyMode,
          patrimony_goal_brl: FII_100K_DEFAULTS.patrimonyGoalBrl,
          monthly_contribution_brl: FII_100K_DEFAULTS.monthlyContributionBrl,
        },
        { onConflict: "user_id" },
      );

    if (settingsError) {
      console.error("[asset-plan:load-preset:settings]", {
        code: settingsError.code ?? null,
        message: settingsError.message ?? null,
      });
      return {
        ok: false,
        error: "Os ativos foram carregados, mas falhou ao ativar o modo Trilha.",
      };
    }

    revalidatePlanPaths();

    return {
      ok: true,
      data: {
        itemsCount: rows.length,
        strategyMode: FII_100K_DEFAULTS.strategyMode,
        patrimonyGoalBrl: FII_100K_DEFAULTS.patrimonyGoalBrl,
        monthlyContributionBrl: FII_100K_DEFAULTS.monthlyContributionBrl,
      },
    };
  } catch (err) {
    console.error("[asset-plan:load-preset:unexpected]", err);
    return {
      ok: false,
      error: "Erro inesperado ao carregar o preset da Trilha.",
    };
  }
}

export interface UpdateStrategyPlanSettingsInput {
  strategyMode?: StrategyMode;
  patrimonyGoalBrl?: number | null;
  monthlyContributionBrl?: number | null;
  cashCarryoverBrl?: number;
}

export async function updateStrategyPlanSettings(
  input: UpdateStrategyPlanSettingsInput,
): Promise<ActionResult<UpdateStrategyPlanSettingsInput>> {
  try {
    if (!input || typeof input !== "object") {
      return { ok: false, error: "Parâmetros inválidos." };
    }

    const payload: {
      user_id: string;
      strategy_mode?: StrategyMode;
      patrimony_goal_brl?: number | null;
      monthly_contribution_brl?: number | null;
      cash_carryover_brl?: number;
    } = { user_id: "" };

    if (input.strategyMode !== undefined) {
      if (!VALID_STRATEGY_MODES.has(input.strategyMode)) {
        return { ok: false, error: "Modo de estratégia inválido." };
      }
      payload.strategy_mode = input.strategyMode;
    }

    if (input.patrimonyGoalBrl !== undefined) {
      if (input.patrimonyGoalBrl === null) {
        payload.patrimony_goal_brl = null;
      } else if (
        typeof input.patrimonyGoalBrl !== "number" ||
        !Number.isFinite(input.patrimonyGoalBrl) ||
        input.patrimonyGoalBrl <= 0
      ) {
        return {
          ok: false,
          error: "A meta patrimonial deve ser maior que zero.",
        };
      } else {
        payload.patrimony_goal_brl = round2(input.patrimonyGoalBrl);
      }
    }

    if (input.monthlyContributionBrl !== undefined) {
      if (input.monthlyContributionBrl === null) {
        payload.monthly_contribution_brl = null;
      } else if (
        typeof input.monthlyContributionBrl !== "number" ||
        !Number.isFinite(input.monthlyContributionBrl) ||
        input.monthlyContributionBrl <= 0
      ) {
        return {
          ok: false,
          error: "O aporte mensal padrão deve ser maior que zero.",
        };
      } else {
        payload.monthly_contribution_brl = round2(input.monthlyContributionBrl);
      }
    }

    if (input.cashCarryoverBrl !== undefined) {
      if (
        typeof input.cashCarryoverBrl !== "number" ||
        !Number.isFinite(input.cashCarryoverBrl) ||
        input.cashCarryoverBrl < 0
      ) {
        return {
          ok: false,
          error: "A sobra acumulada não pode ser negativa.",
        };
      }
      payload.cash_carryover_brl = round2(input.cashCarryoverBrl);
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    payload.user_id = user.id;

    const { error } = await supabase
      .from("user_settings")
      .upsert(payload, { onConflict: "user_id" });

    if (error) {
      console.error("[asset-plan:update-settings]", {
        code: error.code ?? null,
        message: error.message ?? null,
      });
      return {
        ok: false,
        error: "Não foi possível salvar as configurações da trilha.",
      };
    }

    revalidatePlanPaths();

    return {
      ok: true,
      data: {
        strategyMode: payload.strategy_mode,
        patrimonyGoalBrl: payload.patrimony_goal_brl,
        monthlyContributionBrl: payload.monthly_contribution_brl,
        cashCarryoverBrl: payload.cash_carryover_brl,
      },
    };
  } catch (err) {
    console.error("[asset-plan:update-settings:unexpected]", err);
    return {
      ok: false,
      error: "Erro inesperado ao atualizar configurações da trilha.",
    };
  }
}

export interface UpsertPlanItemInput {
  id?: string;
  ticker: string;
  assetClass: AssetClass;
  macroGroup: PlanMacroGroup;
  subsegment?: string | null;
  targetWeight: number;
  unlockPatrimonyBrl: number;
  phaseNumber: number;
  vpPerShare?: number | null;
  maxPvp?: number | null;
  status: PlanItemStatus;
  notes?: string | null;
}

export async function upsertPlanItem(
  input: UpsertPlanItemInput,
): Promise<ActionResult<PortfolioPlanItem>> {
  try {
    if (!input || typeof input !== "object") {
      return { ok: false, error: "Dados inválidos para o item do plano." };
    }

    if (!VALID_ASSET_CLASSES.has(input.assetClass)) {
      return { ok: false, error: "Classe de ativo inválida." };
    }

    if (!VALID_MACRO_GROUPS.has(input.macroGroup)) {
      return { ok: false, error: "Grupo macro inválido (use papel, tijolo ou outros)." };
    }

    if (!VALID_PLAN_STATUSES.has(input.status)) {
      return { ok: false, error: "Status inválido." };
    }

    let normalizedTicker: string;
    try {
      normalizedTicker = normalizeAssetSymbol(
        input.ticker,
        input.assetClass,
      ).ticker;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Ticker inválido.",
      };
    }

    if (
      typeof input.targetWeight !== "number" ||
      !Number.isFinite(input.targetWeight) ||
      input.targetWeight < 0 ||
      input.targetWeight > 100
    ) {
      return { ok: false, error: "Peso-alvo deve ficar entre 0% e 100%." };
    }

    if (
      typeof input.unlockPatrimonyBrl !== "number" ||
      !Number.isFinite(input.unlockPatrimonyBrl) ||
      input.unlockPatrimonyBrl < 0
    ) {
      return { ok: false, error: "Gatilho patrimonial não pode ser negativo." };
    }

    if (
      typeof input.phaseNumber !== "number" ||
      !Number.isFinite(input.phaseNumber) ||
      !Number.isInteger(input.phaseNumber) ||
      input.phaseNumber < 1
    ) {
      return { ok: false, error: "Fase deve ser um número inteiro >= 1." };
    }

    if (
      input.vpPerShare !== undefined &&
      input.vpPerShare !== null &&
      (typeof input.vpPerShare !== "number" ||
        !Number.isFinite(input.vpPerShare) ||
        input.vpPerShare <= 0)
    ) {
      return { ok: false, error: "VP por cota deve ser maior que zero." };
    }

    if (
      input.maxPvp !== undefined &&
      input.maxPvp !== null &&
      (typeof input.maxPvp !== "number" ||
        !Number.isFinite(input.maxPvp) ||
        input.maxPvp <= 0)
    ) {
      return { ok: false, error: "Teto de P/VP deve ser maior que zero." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const rowPayload = {
      ticker: normalizedTicker,
      asset_class: input.assetClass,
      macro_group: input.macroGroup,
      subsegment: input.subsegment?.trim() || null,
      target_weight: round2(input.targetWeight),
      unlock_patrimony_brl: round2(input.unlockPatrimonyBrl),
      phase_number: input.phaseNumber,
      vp_per_share:
        input.vpPerShare !== undefined && input.vpPerShare !== null
          ? round2(input.vpPerShare)
          : null,
      max_pvp:
        input.maxPvp !== undefined && input.maxPvp !== null
          ? round2(input.maxPvp)
          : null,
      status: input.status,
      notes: input.notes?.trim() || null,
    };

    const trimmedId = input.id?.trim();

    const queryResult = trimmedId
      ? await supabase
          .from("portfolio_plan_items")
          .update(rowPayload)
          .eq("id", trimmedId)
          .eq("user_id", user.id)
          .select()
          .single()
      : await supabase
          .from("portfolio_plan_items")
          .upsert(
            {
              user_id: user.id,
              ...rowPayload,
            },
            { onConflict: "user_id,ticker" },
          )
          .select()
          .single();

    if (queryResult.error || !queryResult.data) {
      console.error("[asset-plan:upsert-item]", {
        code: queryResult.error?.code ?? null,
        message: queryResult.error?.message ?? null,
      });
      return {
        ok: false,
        error:
          queryResult.error?.code === "23505"
            ? `Já existe um item com o ticker ${normalizedTicker} na sua trilha.`
            : "Não foi possível salvar o ativo na trilha.",
      };
    }

    revalidatePlanPaths();

    return {
      ok: true,
      data: queryResult.data as PortfolioPlanItem,
    };
  } catch (err) {
    console.error("[asset-plan:upsert-item:unexpected]", err);
    return { ok: false, error: "Erro inesperado ao salvar ativo da trilha." };
  }
}

export async function deletePlanItem(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const trimmedId = typeof id === "string" ? id.trim() : "";
    if (!trimmedId) {
      return { ok: false, error: "Identificador do item inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error } = await supabase
      .from("portfolio_plan_items")
      .delete()
      .eq("id", trimmedId)
      .eq("user_id", user.id);

    if (error) {
      console.error("[asset-plan:delete-item]", {
        code: error.code ?? null,
        message: error.message ?? null,
      });
      return { ok: false, error: "Não foi possível remover o ativo da trilha." };
    }

    revalidatePlanPaths();

    return { ok: true, data: { id: trimmedId } };
  } catch (err) {
    console.error("[asset-plan:delete-item:unexpected]", err);
    return { ok: false, error: "Erro inesperado ao remover ativo da trilha." };
  }
}

export async function togglePlanItemStatus(
  id: string,
  status: PlanItemStatus,
): Promise<ActionResult<{ id: string; status: PlanItemStatus }>> {
  try {
    const trimmedId = typeof id === "string" ? id.trim() : "";
    if (!trimmedId) {
      return { ok: false, error: "Identificador do item inválido." };
    }

    if (!VALID_PLAN_STATUSES.has(status)) {
      return { ok: false, error: "Status inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error } = await supabase
      .from("portfolio_plan_items")
      .update({ status })
      .eq("id", trimmedId)
      .eq("user_id", user.id);

    if (error) {
      console.error("[asset-plan:toggle-status]", {
        code: error.code ?? null,
        message: error.message ?? null,
      });
      return { ok: false, error: "Não foi possível atualizar o status do ativo." };
    }

    revalidatePlanPaths();

    return { ok: true, data: { id: trimmedId, status } };
  } catch (err) {
    console.error("[asset-plan:toggle-status:unexpected]", err);
    return { ok: false, error: "Erro inesperado ao atualizar status do ativo." };
  }
}

export async function saveChecklistState(
  state: ChecklistState,
): Promise<ActionResult<ChecklistState>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const todayIso = getTodayIsoSaoPaulo();
    const normalized = normalizeChecklistState(state, todayIso);
    const persisted: ChecklistState = {
      ...normalized,
      updatedAt: new Date().toISOString(),
    };

    const { error } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          checklist_state: persisted,
        },
        { onConflict: "user_id" },
      );

    if (error) {
      console.error("[asset-plan:save-checklist]", {
        code: error.code ?? null,
        message: error.message ?? null,
      });
      return {
        ok: false,
        error: "Não foi possível salvar o progresso do ritual.",
      };
    }

    revalidatePath("/carteira");
    return { ok: true, data: persisted };
  } catch (err) {
    console.error("[asset-plan:save-checklist:unexpected]", err);
    return { ok: false, error: "Erro inesperado ao salvar checklist." };
  }
}
