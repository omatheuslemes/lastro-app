import "server-only";

import YahooFinance from "yahoo-finance2";

import type { Currency, QuoteProvider } from "@/types/database";

import { FX_USDBRL_SYMBOL } from "../symbols";

export interface FetchedQuote {
  symbol: string;
  provider: QuoteProvider;
  currency: Currency;
  price: number;
  previous_close: number | null;
  change_amount: number | null;
  change_percent: number | null;
  market_state: string | null;
  name: string | null;
  updated_at: string;
}

const REQUEST_TIMEOUT_MS = 8_000;
const FALLBACK_CONCURRENCY = 5;

const yahooFinance = new YahooFinance({
  suppressNotices: ["yahooSurvey"],
  versionCheck: false,
  validation: {
    logErrors: false,
    logOptionsErrors: false,
  },
  fetch: (input, init) =>
    fetch(input, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }),
});

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resolveCurrency(rawCurrency: unknown, symbol: string): Currency {
  if (typeof rawCurrency === "string" && rawCurrency.toUpperCase() === "BRL") {
    return "BRL";
  }
  if (symbol.endsWith(".SA") || symbol === FX_USDBRL_SYMBOL) {
    return "BRL";
  }
  return "USD";
}

function mapRawYahooQuote(raw: unknown, nowIso: string): FetchedQuote | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const rawSymbol = typeof record.symbol === "string" ? record.symbol.trim().toUpperCase() : "";
  const price = finiteNumberOrNull(record.regularMarketPrice);

  if (!rawSymbol || price === null || price <= 0) {
    return null;
  }

  const previousClose = finiteNumberOrNull(record.regularMarketPreviousClose);
  let changeAmount = finiteNumberOrNull(record.regularMarketChange);
  let changePercent = finiteNumberOrNull(record.regularMarketChangePercent);

  if (changeAmount === null && previousClose !== null) {
    changeAmount = price - previousClose;
  }
  if (changePercent === null && previousClose !== null && previousClose > 0 && changeAmount !== null) {
    changePercent = (changeAmount / previousClose) * 100;
  }

  const longName = typeof record.longName === "string" ? record.longName.trim() : "";
  const shortName = typeof record.shortName === "string" ? record.shortName.trim() : "";
  const marketState =
    typeof record.marketState === "string" && record.marketState.trim()
      ? record.marketState.trim().toUpperCase()
      : null;

  return {
    symbol: rawSymbol,
    provider: "yahoo",
    currency: resolveCurrency(record.currency, rawSymbol),
    price,
    previous_close: previousClose,
    change_amount: changeAmount,
    change_percent: changePercent,
    market_state: marketState,
    name: longName || shortName || null,
    updated_at: nowIso,
  };
}

async function fetchSingleYahooSymbol(symbol: string, nowIso: string): Promise<FetchedQuote | null> {
  try {
    const raw: unknown = await yahooFinance.quote(
      symbol,
      {},
      {
        validateResult: false,
        fetchOptions: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      },
    );
    return mapRawYahooQuote(raw, nowIso);
  } catch {
    return null;
  }
}

/**
 * Busca cotações em lote único no Yahoo Finance (`quote(symbols)`).
 * Se a chamada em lote falhar por causa de algum símbolo inválido, executa fallback
 * individual controlado para preservar os símbolos válidos.
 */
export async function fetchYahooQuotes(symbols: string[]): Promise<Map<string, FetchedQuote>> {
  const uniqueSymbols = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );
  const results = new Map<string, FetchedQuote>();

  if (uniqueSymbols.length === 0) {
    return results;
  }

  const nowIso = new Date().toISOString();

  try {
    const rawBatch: unknown = await yahooFinance.quote(
      uniqueSymbols,
      { return: "array" },
      {
        validateResult: false,
        fetchOptions: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      },
    );

    if (Array.isArray(rawBatch)) {
      for (const item of rawBatch) {
        const mapped = mapRawYahooQuote(item, nowIso);
        if (mapped) {
          results.set(mapped.symbol, mapped);
        }
      }
      return results;
    }
  } catch {
    // Se falhar em lote com apenas 1 símbolo, não há necessidade de repetir.
    if (uniqueSymbols.length <= 1) {
      return results;
    }
  }

  // Fallback controlado em pequenos blocos concorrentes quando o lote falha.
  for (let i = 0; i < uniqueSymbols.length; i += FALLBACK_CONCURRENCY) {
    const chunk = uniqueSymbols.slice(i, i + FALLBACK_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((sym) => fetchSingleYahooSymbol(sym, nowIso)),
    );
    for (const outcome of settled) {
      if (outcome.status === "fulfilled" && outcome.value) {
        results.set(outcome.value.symbol, outcome.value);
      }
    }
  }

  return results;
}

export interface YahooDividendEvent {
  exDate: string;
  amount: number;
}

function parseYahooEventDate(rawDate: unknown): Date | null {
  if (rawDate instanceof Date) {
    return Number.isNaN(rawDate.getTime()) ? null : rawDate;
  }
  if (typeof rawDate === "number" && Number.isFinite(rawDate)) {
    const ms = rawDate < 1e12 ? rawDate * 1000 : rawDate;
    const parsed = new Date(ms);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof rawDate === "string" && rawDate.trim()) {
    const parsed = new Date(rawDate);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function toChartDate(input: Date | string): Date {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? new Date() : input;
  }
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Consulta eventos de dividendos no Yahoo Finance via `chart(..., { events: "div" })`.
 * Nunca lança erro em falhas de rede/símbolo: retorna `{ ok: false, events: [] }`
 * para não interromper o lote de sincronização.
 */
export async function fetchYahooDividendEvents(
  symbol: string,
  period1: Date | string,
  period2: Date | string = new Date(),
): Promise<{ ok: boolean; events: YahooDividendEvent[] }> {
  const normalizedSymbol = symbol.trim().toUpperCase();
  if (!normalizedSymbol) {
    return { ok: false, events: [] };
  }

  const period2Date = toChartDate(period2);
  let period1Date = toChartDate(period1);
  if (period1Date.getTime() >= period2Date.getTime()) {
    period1Date = new Date(period2Date.getTime() - 86_400_000);
  }

  try {
    const rawChart: unknown = await yahooFinance.chart(
      normalizedSymbol,
      {
        period1: period1Date,
        period2: period2Date,
        events: "div",
      },
      {
        validateResult: false,
        fetchOptions: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      },
    );

    if (!rawChart || typeof rawChart !== "object") {
      return { ok: true, events: [] };
    }

    const eventsObj = (rawChart as { events?: { dividends?: unknown } }).events;
    const rawDividends = eventsObj?.dividends;
    if (!rawDividends) {
      return { ok: true, events: [] };
    }

    const dividendList: unknown[] = Array.isArray(rawDividends)
      ? rawDividends
      : typeof rawDividends === "object"
        ? Object.values(rawDividends as Record<string, unknown>)
        : [];

    const dedup = new Map<string, YahooDividendEvent>();

    for (const item of dividendList) {
      if (!item || typeof item !== "object") continue;
      const record = item as { date?: unknown; amount?: unknown };
      const parsedDate = parseYahooEventDate(record.date);
      const amount =
        typeof record.amount === "number" ? record.amount : Number(record.amount);

      if (!parsedDate || !Number.isFinite(amount) || amount <= 0) {
        continue;
      }

      const exDate = parsedDate.toISOString().slice(0, 10);
      const key = `${exDate}:${amount.toFixed(6)}`;
      if (!dedup.has(key)) {
        dedup.set(key, { exDate, amount });
      }
    }

    const events = Array.from(dedup.values()).sort((a, b) =>
      a.exDate.localeCompare(b.exDate),
    );

    return { ok: true, events };
  } catch {
    return { ok: false, events: [] };
  }
}
