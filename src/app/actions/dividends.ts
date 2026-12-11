"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/actions/portfolio";
import {
  mapDisplayTypeToDbType,
  parseDividendNotes,
  round2,
  serializeDividendNotes,
} from "@/lib/dividends/dividend-meta";
import type { DividendDisplayType } from "@/lib/dividends/types";
import { normalizeAssetSymbol } from "@/lib/market/symbols";
import { createClient } from "@/lib/supabase/server";
import type { AssetClass, Currency, Dividend, VariableAsset } from "@/types/database";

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

function inferAssetClassFromManualTicker(
  ticker: string,
  currency: Currency,
): AssetClass {
  if (currency === "USD") {
    return "stock_us";
  }
  if (/^[A-Z]{4}11$/.test(ticker)) {
    return "fii";
  }
  if (/^[A-Z]{4}(31|32|33|34|35|39)$/.test(ticker)) {
    return "bdr";
  }
  return "acao_br";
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

    if (input.assetId && input.assetId.trim()) {
      const { data: assetById } = await supabase
        .from("variable_assets")
        .select("id")
        .eq("id", input.assetId.trim())
        .eq("user_id", user.id)
        .maybeSingle();

      if (assetById) {
        resolvedAssetId = assetById.id;
      }
    }

    if (!resolvedAssetId) {
      const cleanTicker = rawTicker.endsWith(".SA")
        ? rawTicker.slice(0, -3)
        : rawTicker;

      if (!cleanTicker || cleanTicker.length > 20) {
        return { ok: false, error: "Informe um ticker válido." };
      }

      const { data: existingAssets } = await supabase
        .from("variable_assets")
        .select("id")
        .eq("user_id", user.id)
        .eq("ticker", cleanTicker)
        .limit(1);

      if (existingAssets && existingAssets.length > 0) {
        resolvedAssetId = existingAssets[0].id;
      } else {
        const inferredClass = inferAssetClassFromManualTicker(
          cleanTicker,
          input.currency,
        );
        const normalized = normalizeAssetSymbol(cleanTicker, inferredClass);

        const { data: createdAsset, error: createAssetError } = await supabase
          .from("variable_assets")
          .insert({
            user_id: user.id,
            ticker: normalized.ticker,
            quote_symbol: normalized.quoteSymbol,
            asset_class: inferredClass,
            currency: input.currency,
          })
          .select("id")
          .single();

        if (createAssetError || !createdAsset) {
          if (createAssetError?.code === "23505") {
            const { data: retryAssets } = await supabase
              .from("variable_assets")
              .select("id")
              .eq("user_id", user.id)
              .eq("ticker", normalized.ticker)
              .limit(1);

            resolvedAssetId = retryAssets?.[0]?.id ?? null;
          }
          if (!resolvedAssetId) {
            return {
              ok: false,
              error: "Não foi possível vincular o ativo ao provento.",
            };
          }
        } else {
          resolvedAssetId = createdAsset.id;
        }
      }
    }

    const dbType = mapDisplayTypeToDbType(input.dividendType);
    const encodedNotes = serializeDividendNotes(
      {
        status: "confirmed",
        source: "manual",
        currency: input.currency,
        displayType: input.dividendType,
      },
      input.notes,
    );

    const { data: inserted, error: insertError } = await supabase
      .from("dividends")
      .insert({
        user_id: user.id,
        asset_id: resolvedAssetId,
        type: dbType,
        amount: totalNetAmount,
        quantity: null,
        ex_date: null,
        paid_at: paymentDate,
        notes: encodedNotes,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      return { ok: false, error: "Não foi possível registrar o provento." };
    }

    revalidateDividendPages();
    return { ok: true, data: { id: inserted.id } };
  } catch {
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

    const { data: existingRow, error: fetchError } = await supabase
      .from("dividends")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError || !existingRow) {
      return { ok: false, error: "Provento não encontrado." };
    }

    const row = existingRow as Dividend;

    const { data: assetRow } = await supabase
      .from("variable_assets")
      .select("currency, asset_class")
      .eq("id", row.asset_id)
      .eq("user_id", user.id)
      .maybeSingle();

    const assetInfo = assetRow as Pick<
      VariableAsset,
      "currency" | "asset_class"
    > | null;

    const currentMeta = parseDividendNotes(
      row.notes,
      row.type,
      assetInfo?.currency ?? "BRL",
      assetInfo?.asset_class,
    );

    let nextAmount = Number(row.amount);
    if (overrides?.totalNetAmount !== undefined) {
      if (!isPositiveFinite(overrides.totalNetAmount)) {
        return { ok: false, error: "Informe um valor líquido maior que zero." };
      }
      nextAmount = round2(overrides.totalNetAmount);
      if (nextAmount <= 0) {
        return { ok: false, error: "Informe um valor líquido maior que zero." };
      }
    }

    let nextPaymentDate = row.paid_at;
    if (overrides?.paymentDate !== undefined) {
      const normalizedDate = normalizeIsoDateOnly(overrides.paymentDate);
      if (!normalizedDate) {
        return { ok: false, error: "Informe uma data de pagamento válida." };
      }
      nextPaymentDate = normalizedDate;
    }

    let nextDisplayType = currentMeta.displayType;
    if (overrides?.dividendType !== undefined) {
      if (!VALID_DIVIDEND_TYPES.has(overrides.dividendType)) {
        return { ok: false, error: "Tipo de provento inválido." };
      }
      nextDisplayType = overrides.dividendType;
    }

    const nextUserNotes =
      overrides?.notes !== undefined ? overrides.notes : currentMeta.userNotes;

    const updatedNotes = serializeDividendNotes(
      {
        status: "confirmed",
        source: currentMeta.source,
        externalKey: currentMeta.externalKey,
        amountPerUnit: currentMeta.amountPerUnit,
        currency: currentMeta.currency,
        displayType: nextDisplayType,
      },
      nextUserNotes,
    );

    const { error: updateError } = await supabase
      .from("dividends")
      .update({
        type: mapDisplayTypeToDbType(nextDisplayType),
        amount: nextAmount,
        paid_at: nextPaymentDate,
        notes: updatedNotes,
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      return { ok: false, error: "Não foi possível confirmar o provento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch {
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

    const { data: existingRow, error: fetchError } = await supabase
      .from("dividends")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError || !existingRow) {
      return { ok: false, error: "Provento não encontrado." };
    }

    const row = existingRow as Dividend;
    const currentMeta = parseDividendNotes(row.notes, row.type, "BRL");

    const updatedNotes = serializeDividendNotes(
      {
        status: "dismissed",
        source: currentMeta.source,
        externalKey: currentMeta.externalKey,
        amountPerUnit: currentMeta.amountPerUnit,
        currency: currentMeta.currency,
        displayType: currentMeta.displayType,
      },
      currentMeta.userNotes,
    );

    const { error: updateError } = await supabase
      .from("dividends")
      .update({ notes: updatedNotes })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      return { ok: false, error: "Não foi possível descartar o evento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch {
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
      return { ok: false, error: "Não foi possível excluir o provento." };
    }

    revalidateDividendPages();
    return { ok: true };
  } catch {
    return { ok: false, error: "Erro inesperado ao excluir provento." };
  }
}
