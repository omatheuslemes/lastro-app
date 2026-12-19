import "server-only";

import { FX_USDBRL_SYMBOL } from "@/lib/market/symbols";
import { extractIsoDateOnly } from "@/lib/portfolio/corporate-events";
import { getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type {
  CorporateEvent,
  Dividend,
  FixedIncomeAsset,
  Transaction,
  VariableAsset,
} from "@/types/database";

import {
  type AnnualTaxReport,
  calculateAnnualTaxReport,
  type FiscalTransactionInput,
} from "./irpf-engine";

export interface AnnualFiscalDataResult {
  report: AnnualTaxReport;
  availableYears: number[];
  currentYear: number;
  fxUsdBrl: number | null;
}

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export async function getAnnualFiscalData(
  userId: string,
  requestedYear?: number,
): Promise<AnnualFiscalDataResult> {
  const supabase = await createClient();
  const todayIso = getTodayIsoSaoPaulo();
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getUTCFullYear();

  const [assetsRes, txRes, eventsRes, fiRes, divRes, fxRes] = await Promise.all([
    supabase
      .from("variable_assets")
      .select("id, ticker, asset_class, currency")
      .eq("user_id", userId),
    supabase
      .from("transactions")
      .select("id, asset_id, type, quantity, unit_price, fees, executed_at, created_at")
      .eq("user_id", userId)
      .order("executed_at", { ascending: true }),
    supabase
      .from("corporate_events")
      .select("id, ticker, asset_class, event_type, ratio_from, ratio_to, event_date, created_at, notes")
      .eq("user_id", userId)
      .order("event_date", { ascending: true }),
    supabase
      .from("fixed_income_assets")
      .select("id, name, issuer, invested_amount, applied_at, maturity_at, is_tax_exempt, status, redeemed_at, redeemed_amount")
      .eq("user_id", userId)
      .order("applied_at", { ascending: true }),
    supabase
      .from("dividends")
      .select("id, ticker, dividend_type, status, payment_date, total_net_amount, currency")
      .eq("user_id", userId)
      .eq("status", "confirmed")
      .order("payment_date", { ascending: true }),
    supabase
      .from("quotes_cache")
      .select("price")
      .eq("symbol", FX_USDBRL_SYMBOL)
      .maybeSingle(),
  ]);

  const assets = (assetsRes.data ?? []) as Pick<
    VariableAsset,
    "id" | "ticker" | "asset_class" | "currency"
  >[];
  const rawTx = (txRes.data ?? []) as Pick<
    Transaction,
    "id" | "asset_id" | "type" | "quantity" | "unit_price" | "fees" | "executed_at" | "created_at"
  >[];
  const corporateEvents = (eventsRes.data ?? []) as Pick<
    CorporateEvent,
    "id" | "ticker" | "asset_class" | "event_type" | "ratio_from" | "ratio_to" | "event_date" | "created_at" | "notes"
  >[];
  const fixedIncomeAssets = (fiRes.data ?? []) as Pick<
    FixedIncomeAsset,
    "id" | "name" | "issuer" | "invested_amount" | "applied_at" | "maturity_at" | "is_tax_exempt" | "status" | "redeemed_at" | "redeemed_amount"
  >[];
  const dividends = (divRes.data ?? []) as Pick<
    Dividend,
    "id" | "ticker" | "dividend_type" | "status" | "payment_date" | "total_net_amount" | "currency"
  >[];

  const rawFx = fxRes.data ? safeFinite(fxRes.data.price, 0) : 0;
  const fxUsdBrl = rawFx > 0 ? rawFx : null;

  const assetById = new Map(assets.map((a) => [a.id, a]));
  const transactions: FiscalTransactionInput[] = [];
  const yearsSet = new Set<number>([currentYear]);

  const addYearFromIso = (raw: string | null | undefined) => {
    const d = extractIsoDateOnly(raw);
    if (!d) return;
    const y = Number(d.slice(0, 4));
    if (Number.isInteger(y) && y >= 1990 && y <= 2100) {
      yearsSet.add(y);
    }
  };

  for (const tx of rawTx) {
    const asset = assetById.get(tx.asset_id);
    if (!asset) continue;
    addYearFromIso(tx.executed_at);
    transactions.push({
      id: tx.id,
      ticker: asset.ticker,
      asset_class: asset.asset_class,
      currency: asset.currency,
      type: tx.type,
      quantity: safeFinite(tx.quantity, 0),
      unit_price: safeFinite(tx.unit_price, 0),
      fees: safeFinite(tx.fees, 0),
      executed_at: tx.executed_at,
      created_at: tx.created_at,
    });
  }

  for (const ev of corporateEvents) {
    addYearFromIso(ev.event_date);
  }
  for (const fi of fixedIncomeAssets) {
    addYearFromIso(fi.applied_at);
    addYearFromIso(fi.redeemed_at);
  }
  for (const div of dividends) {
    addYearFromIso(div.payment_date);
  }

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
  const selectedYear =
    requestedYear && availableYears.includes(requestedYear)
      ? requestedYear
      : currentYear;

  const report = calculateAnnualTaxReport({
    year: selectedYear,
    transactions,
    corporateEvents: corporateEvents.map((ev) => ({
      ...ev,
      ratio_from: safeFinite(ev.ratio_from, 0),
      ratio_to: safeFinite(ev.ratio_to, 0),
    })),
    fixedIncomeAssets: fixedIncomeAssets.map((fi) => ({
      ...fi,
      invested_amount: safeFinite(fi.invested_amount, 0),
    })),
    dividends: dividends.map((d) => ({
      ...d,
      total_net_amount: safeFinite(d.total_net_amount, 0),
    })),
    fxUsdBrl,
  });

  return {
    report,
    availableYears,
    currentYear,
    fxUsdBrl,
  };
}
