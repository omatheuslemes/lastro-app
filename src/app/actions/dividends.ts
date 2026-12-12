"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/actions/portfolio";
import { round2, stripDividendMetaEnvelope } from "@/lib/dividends/dividend-meta";
import type { DividendDisplayType } from "@/lib/dividends/types";
import { createClient } from "@/lib/supabase/server";
import type { Currency, Dividend, DividendType } from "@/types/database";

const VALID_DIVIDEND_TYPES = new Set<DividendDisplayType>([
  "dividendo",
  "rendimento_fii",
  "jcp",
  "bonificacao",
  "outro",
]);

const VALID_CURRENCIES = new Set<Currency>(["BRL", "USD"]);

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function normalizeIsoDateOnly(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function logDividendDbError(
  scope: string,
  error: {
    code?: string | null;
    message?: string | null;
    details?: string | null;
    hint?: string | null;
  } | null,
) {
  console.error(`[dividends:${scope}]`, {
    code: error?.code ?? null,
    message: error?.message ?? null,
    details: error?.details ?? null,
    hint: error?.hint ?? null,
  });
}

function revalidateDividendPages() {
  revalidatePath("/proventos");
  revalidatePath("/");
}

export interface CreateManualDividendInput {
  ticker: string;
  assetId?: string | null;
  dividendType: DividendDisplayType;
  paymentDate: string;
  totalNetAmount: number;
  currency: Currency;
  notes?: string | null;
}

export async function createManualDividend(
  input: CreateManualDividendInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    if (!VALID_DIVIDEND_TYPES.has(input.dividendType)) {
      return { ok: false, error: "Tipo de provento inválido." };
    }
    if (!VALID_CURRENCIES.has(input.currency)) {
      return { ok: false, error: "Moeda inválida." };
    }
    if (!isPositiveFinite(input.totalNetAmount)) {
      return { ok: false, error: "Informe um valor líquido maior que zero." };
    }

    const totalNetAmount = round2(input.totalNetAmount);
    if (totalNetAmount <= 0) {
      return { ok: false, error: "Informe um valor líquido maior que zero." };
    }

    const paymentDate = normalizeIsoDateOnly(input.paymentDate);
    if (!paymentDate) {
      return { ok: false, error: "Informe uma data de pagamento válida." };
    }

    const rawTicker = input.ticker?.trim().toUpperCase().replace(/\s+/g, "") ?? "";
    if (!rawTicker && !input.assetId) {
      return { ok: false, error: "Informe o ativo ou ticker do provento." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    let resolvedAssetId: string | null = null;
    let resolvedHeldQuantity = 0;
    let resolvedTicker = rawTicker.endsWith(".SA")
      ? rawTicker.slice(0, -3)
      : rawTicker;

    if (input.assetId && input.assetId.trim()) {
      const { data: assetById } = await supabase
        .from("variable_assets")
        .select("id, ticker, quantity")
        .eq("id", input.assetId.trim())
        .eq("user_id", user.id)
        .limit(1);

      if (assetById && assetById.length > 0) {
        resolvedAssetId = assetById[0].id;
        resolvedTicker = assetById[0].ticker;
        resolvedHeldQuantity = Number(assetById[0].quantity ?? 0);
      }
    }

    if (!resolvedAssetId && resolvedTicker) {
      const { data: existingAssets } = await supabase
        .from("variable_assets")
        .select("id, ticker, quantity")
        .eq("user_id", user.id)
        .eq("ticker", resolvedTicker)
        .limit(1);

      if (existingAssets && existingAssets.length > 0) {
        resolvedAssetId = existingAssets[0].id;
        resolvedTicker = existingAssets[0].ticker;
        resolvedHeldQuantity = Number(existingAssets[0].quantity ?? 0);
      }
    }

    if (!resolvedTicker || resolvedTicker.length > 20) {
      return { ok: false, error: "Informe um ticker válido." };
    }

    const cleanNotes = stripDividendMetaEnvelope(input.notes);
    const hasValidHeldQty =
      Number.isFinite(resolvedHeldQuantity) && resolvedHeldQuantity > 0;
    const derivedQuantityAtEx = hasValidHeldQty ? resolvedHeldQuantity : null;
    const derivedAmountPerUnit = hasValidHeldQty
      ? Number((totalNetAmount / resolvedHeldQuantity).toFixed(6))
      : null;

    const { data: inserted, error: insertError } = await supabase
      .from("dividends")
      .insert({
        user_id: user.id,
        asset_id: resolvedAssetId,
        ticker: resolvedTicker,
        dividend_type: input.dividendType as DividendType,
        status: "confirmed",
        ex_date: null,
        payment_date: paymentDate,
        quantity_at_ex: derivedQuantityAtEx,
        amount_per_unit:
          derivedAmountPerUnit && derivedAmountPerUnit > 0
            ? derivedAmountPerUnit
            : null,
        total_net_amount: totalNetAmount,
        currency: input.currency,
        source: "manual",
        external_key: null,
        notes: cleanNotes,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      logDividendDbError("create-manual", insertError);
      return { ok: false, error: "Não foi possível registrar o provento." };
    }

    revalidateDividendPages();
    return { ok: true, data: { id: inserted.id } };
  } catch (e) {
    console.error("[dividends:create-manual:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao registrar provento." };
  }
}

export interface ConfirmPendingDividendOverrides {
  totalNetAmount?: number;
  paymentDate?: string;
  dividendType?: DividendDisplayType;
  notes?: string | null;
}

export async function confirmPendingDividend(
  id: string,
  overrides?: ConfirmPendingDividendOverrides,
): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Provento inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data: existingRows, error: fetchError } = await supabase
      .from("dividends")
      .select("id, dividend_type, payment_date, total_net_amount, notes")
      .eq("id", id)
      .eq("user_id", user.id)
      .limit(1);

    const row = existingRows?.[0] as
      | Pick<
          Dividend,
          "id" | "dividend_type" | "payment_date" | "total_net_amount" | "notes"
        >
      | undefined;

    if (fetchError || !row) {
      return { ok: false, error: "Provento não encontrado." };
    }

    let nextAmount = Number(row.total_net_amount);
    if (overrides?.totalNetAmount !== undefined) {
      if (!isPositiveFinite(overrides.totalNetAmount)) {
        return { ok: false, error: "Informe um valor líquido maior que zero." };
      }
      nextAmount = round2(overrides.totalNetAmount);
      if (nextAmount <= 0) {
        return { ok: false, error: "Informe um valor líquido maior que zero." };
      }
    }

    let nextPaymentDate = row.payment_date;
    if (overrides?.paymentDate !== undefined) {
      const normalizedDate = normalizeIsoDateOnly(overrides.paymentDate);
      if (!normalizedDate) {
        return { ok: false, error: "Informe uma data de pagamento válida." };
      }
      nextPaymentDate = normalizedDate;
    }

    let nextDividendType: DividendType = row.dividend_type;
    if (overrides?.dividendType !== undefined) {
      if (!VALID_DIVIDEND_TYPES.has(overrides.dividendType)) {
        return { ok: false, error: "Tipo de provento inválido." };
      }
      nextDividendType = overrides.dividendType as DividendType;
    }

    const nextNotes =
      overrides?.notes !== undefined
        ? stripDividendMetaEnvelope(overrides.notes)
        : stripDividendMetaEnvelope(row.notes);

    const { error: updateError } = await supabase
      .from("dividends")
      .update({
        status: "confirmed",
        dividend_type: nextDividendType,
        total_net_amount: nextAmount,
        payment_date: nextPaymentDate,
        notes: nextNotes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      logDividendDbError("confirm", updateError);
      return { ok: false, error: "Não foi possível confirmar o provento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch (e) {
    console.error("[dividends:confirm:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao confirmar provento." };
  }
}

export async function dismissPendingDividend(id: string): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Provento inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: updateError } = await supabase
      .from("dividends")
      .update({
        status: "dismissed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      logDividendDbError("dismiss", updateError);
      return { ok: false, error: "Não foi possível descartar o evento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch (e) {
    console.error("[dividends:dismiss:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao descartar evento." };
  }
}

export async function deleteDividend(id: string): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Provento inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: deleteError } = await supabase
      .from("dividends")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) {
      logDividendDbError("delete", deleteError);
      return { ok: false, error: "Não foi possível excluir o provento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch (e) {
    console.error("[dividends:delete:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao excluir provento." };
  }
}

export async function saveMonthlyIncomeGoal(
  goalBrl: number | null,
): Promise<ActionResult<{ monthlyIncomeGoal: number | null }>> {
  try {
    if (
      goalBrl !== null &&
      (typeof goalBrl !== "number" || !Number.isFinite(goalBrl) || goalBrl <= 0)
    ) {
      return {
        ok: false,
        error: "Informe uma meta de renda mensal maior que zero.",
      };
    }

    const normalizedGoal = goalBrl === null ? null : round2(goalBrl);
    if (normalizedGoal !== null && normalizedGoal <= 0) {
      return {
        ok: false,
        error: "Informe uma meta de renda mensal maior que zero.",
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: upsertError } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          monthly_income_goal: normalizedGoal,
        },
        { onConflict: "user_id" },
      );

    if (upsertError) {
      logDividendDbError("save-monthly-goal", upsertError);
      return {
        ok: false,
        error: "Não foi possível salvar sua meta de renda mensal.",
      };
    }

    revalidatePath("/proventos");
    return { ok: true, data: { monthlyIncomeGoal: normalizedGoal } };
  } catch (e) {
    console.error("[dividends:save-monthly-goal:unexpected]", e);
    return {
      ok: false,
      error: "Erro inesperado ao salvar meta de renda mensal.",
    };
  }
}
