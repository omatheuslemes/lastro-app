import "server-only";

import YahooFinance from "yahoo-finance2";

import type { AssetClass, Currency, QuoteProvider } from "@/types/database";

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

export interface YahooSearchTickerItem {
  ticker: string;
  name: string;
  assetClass: AssetClass;
}

const SEARCH_TIMEOUT_MS = 4_000;
const BDR_TICKER_RE = /^[A-Z0-9]{4}(31|32|33|34|35|39)$/;
const FII_TICKER_RE = /^[A-Z0-9]{4}11B?$/;
const B3_STOCK_RE = /^[A-Z0-9]{4}(3|4|5|6|11)$/;
const B3_ETF_HINT_RE = /\b(etf|indice|índice|ishares|trend|it now|hashdex|investo)\b/i;
const US_TICKER_RE = /^[A-Z]{1,6}(-[A-Z])?$/;

/**
 * Busca ativos por nome ou código no Yahoo Finance (`search`) com timeout curto (4s),
 * normalizando e filtrando apenas resultados coerentes com `assetClass`.
 * Em caso de lentidão ou erro externo, retorna lista vazia silenciosamente.
 */
export async function searchYahooTickers(
  query: string,
  assetClass: Exclude<AssetClass, "cripto">,
  timeoutMs = SEARCH_TIMEOUT_MS,
): Promise<YahooSearchTickerItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  try {
    const rawResult: unknown = await yahooFinance.search(
      trimmed,
      { quotesCount: 12, newsCount: 0 },
      {
        validateResult: false,
        fetchOptions: { signal: AbortSignal.timeout(timeoutMs) },
      },
    );

    if (!rawResult || typeof rawResult !== "object") {
      return [];
    }

    const rawQuotes = (rawResult as { quotes?: unknown }).quotes;
    if (!Array.isArray(rawQuotes)) {
      return [];
    }

    const isBrClass =
      assetClass === "acao_br" ||
      assetClass === "fii" ||
      assetClass === "etf_br" ||
      assetClass === "bdr";

    const items: YahooSearchTickerItem[] = [];
    const seen = new Set<string>();

    for (const entry of rawQuotes) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      const rawSymbol =
        typeof rec.symbol === "string" ? rec.symbol.trim().toUpperCase() : "";
      if (!rawSymbol) continue;

      const quoteType =
        typeof rec.quoteType === "string" ? rec.quoteType.trim().toUpperCase() : "";
      const shortName =
        typeof rec.shortname === "string"
          ? rec.shortname.trim()
          : typeof rec.shortName === "string"
            ? rec.shortName.trim()
            : "";
      const longName =
        typeof rec.longname === "string"
          ? rec.longname.trim()
          : typeof rec.longName === "string"
            ? rec.longName.trim()
            : "";
      const displayName = shortName || longName;

      if (isBrClass) {
        if (!rawSymbol.endsWith(".SA")) continue;
        const baseTicker = rawSymbol.slice(0, -3);
        if (!/^[A-Z0-9]{4,7}$/.test(baseTicker)) continue;

        if (assetClass === "bdr" && !BDR_TICKER_RE.test(baseTicker)) continue;
        if (assetClass === "fii") {
          if (!FII_TICKER_RE.test(baseTicker) || quoteType === "ETF") continue;
        }
        if (assetClass === "etf_br") {
          const looksLikeEtf =
            quoteType === "ETF" ||
            (/^[A-Z0-9]{4,5}11$/.test(baseTicker) && B3_ETF_HINT_RE.test(displayName));
          if (!looksLikeEtf) continue;
        }
        if (assetClass === "acao_br") {
          if (
            BDR_TICKER_RE.test(baseTicker) ||
            quoteType === "ETF" ||
            !B3_STOCK_RE.test(baseTicker)
          ) {
            continue;
          }
        }

        if (seen.has(baseTicker)) continue;
        seen.add(baseTicker);
        items.push({
          ticker: baseTicker,
          name: displayName || baseTicker,
          assetClass,
        });
      } else {
        if (
          rawSymbol.includes(".") ||
          rawSymbol.includes("=") ||
          rawSymbol.includes("^") ||
          !US_TICKER_RE.test(rawSymbol)
        ) {
          continue;
        }

        if (
          quoteType === "CRYPTOCURRENCY" ||
          quoteType === "CURRENCY" ||
          quoteType === "INDEX" ||
          quoteType === "FUTURE" ||
          quoteType === "OPTION"
        ) {
          continue;
        }

        if (
          assetClass === "etf_us" &&
          quoteType !== "ETF" &&
          quoteType !== "MUTUALFUND"
        ) {
          continue;
        }

        if (assetClass === "stock_us" && quoteType && quoteType !== "EQUITY") {
          continue;
        }

        if (seen.has(rawSymbol)) continue;
        seen.add(rawSymbol);
        items.push({
          ticker: rawSymbol,
          name: displayName || rawSymbol,
          assetClass,
        });
      }
    }

    return items;
  } catch {
    return [];
  }
}
