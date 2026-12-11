import "server-only";

import { fetchYahooDividendEvents } from "@/lib/market/providers/yahoo";
import { getTodayIsoSaoPaulo } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type { Dividend, Insert, Transaction, VariableAsset } from "@/types/database";

import { buildExternalKey, round2 } from "./dividend-meta";
import type { DividendSyncSummary } from "./types";

const LOOKBACK_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const CONCURRENCY_LIMIT = 3;
const QTY_EPSILON = 1e-8;

const spDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function extractSaoPauloIsoDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Datas puras (`YYYY-MM-DD`) não devem sofrer deslocamento de fuso.
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const prefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return prefix ? prefix[1] : null;
  }

  const parts = spDateFormatter.formatToParts(parsed);
  let y = "1970";
  let m = "01";
  let d = "01";
  for (const part of parts) {
    if (part.type === "year") y = part.value;
    if (part.type === "month") m = part.value;
    if (part.type === "day") d = part.value;
  }
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00.000Z`);
  if (Number.isNaN(ms)) return isoDate;
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}

function computeQuantityAtEx(
  transactions: readonly { type: "buy" | "sell"; quantity: number; tradedDate: string }[],
  exDateIso: string,
): number {
  let qty = 0;
  for (const tx of transactions) {
    if (tx.tradedDate > exDateIso) {
      break;
    }
    const txQty = Number(tx.quantity);
    if (!Number.isFinite(txQty) || txQty <= 0) continue;
    qty += tx.type === "buy" ? txQty : -txQty;
  }
  return qty;
}

export async function syncDividendsForUser(
  userId: string,
): Promise<DividendSyncSummary> {
  const supabase = await createClient();

  const { data: assetsData, error: assetsError } = await supabase
    .from("variable_assets")
    .select("id, ticker, quote_symbol, asset_class, currency")
    .eq("user_id", userId)
    .neq("asset_class", "cripto");

  if (assetsError || !assetsData || assetsData.length === 0) {
    return {
      checkedAssets: 0,
      newPendingCount: 0,
      skippedCount: 0,
      failedSymbols: [],
    };
  }

  const eligibleAssets = assetsData as Pick<
    VariableAsset,
    "id" | "ticker" | "quote_symbol" | "asset_class" | "currency"
  >[];
  const assetIds = eligibleAssets.map((a) => a.id);

  const [txRes, existingDivsRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, asset_id, type, quantity, executed_at, created_at")
      .eq("user_id", userId)
      .in("asset_id", assetIds)
      .order("executed_at", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("dividends")
      .select("id, external_key")
      .eq("user_id", userId)
      .not("external_key", "is", null),
  ]);

  const transactionsByAsset = new Map<
    string,
    Array<{ type: "buy" | "sell"; quantity: number; tradedDate: string }>
  >();

  for (const tx of (txRes.data ?? []) as Pick<
    Transaction,
    "id" | "asset_id" | "type" | "quantity" | "executed_at" | "created_at"
  >[]) {
    const tradedDate = extractSaoPauloIsoDate(tx.executed_at);
    if (!tradedDate) continue;

    const list = transactionsByAsset.get(tx.asset_id);
    const entry = {
      type: tx.type,
      quantity: Number(tx.quantity),
      tradedDate,
    };
    if (list) {
      list.push(entry);
    } else {
      transactionsByAsset.set(tx.asset_id, [entry]);
    }
  }

  // Garante ordenação cronológica por data efetiva de negociação em SP.
  for (const list of transactionsByAsset.values()) {
    list.sort((a, b) => a.tradedDate.localeCompare(b.tradedDate));
  }

  const assetsWithTransactions = eligibleAssets.filter((asset) => {
    const txs = transactionsByAsset.get(asset.id);
    return Array.isArray(txs) && txs.length > 0 && Boolean(asset.quote_symbol?.trim());
  });

  if (assetsWithTransactions.length === 0) {
    return {
      checkedAssets: 0,
      newPendingCount: 0,
      skippedCount: 0,
      failedSymbols: [],
    };
  }

  // Coleta todas as external_keys já existentes (pending_confirmation, confirmed e dismissed).
  const existingExternalKeys = new Set<string>();
  for (const row of (existingDivsRes.data ?? []) as Pick<
    Dividend,
    "id" | "external_key"
  >[]) {
    if (row.external_key?.trim()) {
      existingExternalKeys.add(row.external_key.trim());
    }
  }

  const now = new Date();
  const todaySp = getTodayIsoSaoPaulo(now);
  const minWindowIso = addDaysIso(todaySp, -LOOKBACK_DAYS);

  const pendingInserts: Insert<Dividend, "status" | "source" | "currency">[] = [];
  const failedSymbols: string[] = [];
  let skippedCount = 0;

  for (let i = 0; i < assetsWithTransactions.length; i += CONCURRENCY_LIMIT) {
    const batch = assetsWithTransactions.slice(i, i + CONCURRENCY_LIMIT);

    const results = await Promise.allSettled(
      batch.map(async (asset) => {
        const txs = transactionsByAsset.get(asset.id) ?? [];
        const firstTxIso = txs[0]?.tradedDate ?? minWindowIso;
        const startIso = firstTxIso > minWindowIso ? firstTxIso : minWindowIso;
        const period1 = new Date(`${startIso}T00:00:00.000Z`);

        const yahooRes = await fetchYahooDividendEvents(
          asset.quote_symbol,
          period1,
          now,
        );

        return { asset, txs, yahooRes };
      }),
    );

    for (let idx = 0; idx < results.length; idx++) {
      const outcome = results[idx];
      const fallbackAsset = batch[idx];

      if (outcome.status !== "fulfilled") {
        failedSymbols.push(fallbackAsset.ticker);
        continue;
      }

      const { asset, txs, yahooRes } = outcome.value;
      if (!yahooRes.ok) {
        failedSymbols.push(asset.ticker);
        continue;
      }

      for (const event of yahooRes.events) {
        const quantityAtEx = computeQuantityAtEx(txs, event.exDate);
        if (!Number.isFinite(quantityAtEx) || quantityAtEx <= QTY_EPSILON) {
          continue;
        }

        const externalKey = buildExternalKey(
          asset.quote_symbol,
          event.exDate,
          event.amount,
        );

        if (existingExternalKeys.has(externalKey)) {
          skippedCount += 1;
          continue;
        }

        const totalNetAmount = round2(quantityAtEx * event.amount);
        if (!Number.isFinite(totalNetAmount) || totalNetAmount <= 0) {
          continue;
        }

        const dividendType =
          asset.asset_class === "fii" ? "rendimento_fii" : "dividendo";

        pendingInserts.push({
          user_id: userId,
          asset_id: asset.id,
          ticker: asset.ticker,
          dividend_type: dividendType,
          status: "pending_confirmation",
          ex_date: event.exDate,
          payment_date: event.exDate,
          quantity_at_ex: quantityAtEx,
          amount_per_unit: event.amount,
          total_net_amount: totalNetAmount,
          currency: asset.currency,
          source: "auto",
          external_key: externalKey,
          notes: null,
        });

        existingExternalKeys.add(externalKey);
      }
    }
  }

  let newPendingCount = 0;
  if (pendingInserts.length > 0) {
    const { data: insertedRows, error: insertError } = await supabase
      .from("dividends")
      .insert(pendingInserts)
      .select("id");

    if (insertError) {
      console.error("[dividends:sync-insert]", {
        code: insertError.code,
        message: insertError.message,
        details: insertError.details,
        hint: insertError.hint,
      });
      throw new Error("Não foi possível gravar os novos proventos detectados.");
    }
    newPendingCount = insertedRows?.length ?? pendingInserts.length;
  }

  return {
    checkedAssets: assetsWithTransactions.length,
    newPendingCount,
    skippedCount,
    failedSymbols,
  };
}
