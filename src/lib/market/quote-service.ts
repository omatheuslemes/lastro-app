import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { AssetClass, Currency, QuoteCacheRow } from "@/types/database";

import { shouldRefreshQuote } from "./market-hours";
import { fetchCryptoQuotes } from "./providers/binance";
import { fetchAwesomeApiUsdBrl, fetchUsdBrlQuote } from "./providers/fx";
import { fetchYahooQuotes, type FetchedQuote } from "./providers/yahoo";
import {
  classifyQuoteSymbol,
  FX_USDBRL_SYMBOL,
  normalizeAssetSymbol,
} from "./symbols";

export interface QuoteWithMeta extends QuoteCacheRow {
  isStale: boolean;
}

export interface LookupQuoteResult {
  ticker: string;
  quoteSymbol: string;
  name: string | null;
  assetClass: AssetClass;
  currency: Currency;
  quote: QuoteCacheRow | null;
  isStale: boolean;
}

export interface RefreshQuotesResult {
  quotes: Record<string, QuoteWithMeta>;
  updatedCount: number;
  fromCacheCount: number;
  staleSymbols: string[];
}

function toQuoteCacheRow(fetched: FetchedQuote): QuoteCacheRow {
  return {
    symbol: fetched.symbol,
    provider: fetched.provider,
    currency: fetched.currency,
    price: fetched.price,
    previous_close: fetched.previous_close,
    change_amount: fetched.change_amount,
    change_percent: fetched.change_percent,
    market_state: fetched.market_state,
    updated_at: fetched.updated_at,
  };
}

/**
 * Normaliza e consulta um único ativo (ideal para busca/validação ao cadastrar ativo).
 * Faz upsert imediato em `quotes_cache` usando `createAdminClient()`.
 */
export async function lookupQuote(params: {
  ticker: string;
  assetClass: AssetClass;
  force?: boolean;
}): Promise<LookupQuoteResult> {
  const { ticker: rawTicker, assetClass, force = true } = params;
  const normalized = normalizeAssetSymbol(rawTicker, assetClass);
  const { ticker, quoteSymbol, currency } = normalized;

  const supabaseAdmin = createAdminClient();
  const { data: cachedRow } = await supabaseAdmin
    .from("quotes_cache")
    .select("*")
    .eq("symbol", quoteSymbol)
    .maybeSingle();

  const cached = (cachedRow as QuoteCacheRow | null) ?? null;

  if (!force && cached && !shouldRefreshQuote(quoteSymbol, cached, false)) {
    return {
      ticker,
      quoteSymbol,
      name: null,
      assetClass,
      currency: cached.currency,
      quote: cached,
      isStale: false,
    };
  }

  const segment = classifyQuoteSymbol(quoteSymbol);
  let fetched: FetchedQuote | null = null;

  if (segment === "crypto") {
    const map = await fetchCryptoQuotes([quoteSymbol]);
    fetched = map.get(quoteSymbol) ?? null;
  } else if (segment === "fx") {
    fetched = await fetchUsdBrlQuote();
  } else {
    const map = await fetchYahooQuotes([quoteSymbol]);
    fetched = map.get(quoteSymbol) ?? null;
  }

  if (fetched) {
    const cacheRow = toQuoteCacheRow(fetched);
    await supabaseAdmin
      .from("quotes_cache")
      .upsert(cacheRow, { onConflict: "symbol" });

    return {
      ticker,
      quoteSymbol,
      name: fetched.name,
      assetClass,
      currency: cacheRow.currency,
      quote: cacheRow,
      isStale: false,
    };
  }

  if (cached) {
    return {
      ticker,
      quoteSymbol,
      name: null,
      assetClass,
      currency: cached.currency,
      quote: cached,
      isStale: true,
    };
  }

  return {
    ticker,
    quoteSymbol,
    name: null,
    assetClass,
    currency,
    quote: null,
    isStale: false,
  };
}

/**
 * Atualiza um conjunto de `quoteSymbol` respeitando janelas de pregão e TTL de 15 minutos.
 * Agrupa chamadas em lote por provedor (Yahoo para B3/US/FX, Binance/CoinGecko para Cripto)
 * e faz fallback seguro para o cache anterior (`isStale: true`) caso algum provedor falhe.
 */
export async function refreshQuotes(params: {
  symbols: string[];
  force?: boolean;
  now?: Date;
}): Promise<RefreshQuotesResult> {
  const { symbols, force = false, now = new Date() } = params;
  const uniqueSymbols = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );

  if (uniqueSymbols.length === 0) {
    return {
      quotes: {},
      updatedCount: 0,
      fromCacheCount: 0,
      staleSymbols: [],
    };
  }

  const supabaseAdmin = createAdminClient();
  const { data: existingRows } = await supabaseAdmin
    .from("quotes_cache")
    .select("*")
    .in("symbol", uniqueSymbols);

  const cachedBySymbol = new Map<string, QuoteCacheRow>();
  if (Array.isArray(existingRows)) {
    for (const row of existingRows as QuoteCacheRow[]) {
      cachedBySymbol.set(row.symbol.toUpperCase(), row);
    }
  }

  const quotes: Record<string, QuoteWithMeta> = {};
  const yahooBatch: string[] = [];
  const cryptoBatch: string[] = [];
  let updatedCount = 0;
  let fromCacheCount = 0;
  const staleSymbols: string[] = [];

  for (const symbol of uniqueSymbols) {
    const cached = cachedBySymbol.get(symbol) ?? null;
    if (!shouldRefreshQuote(symbol, cached, force, now) && cached) {
      quotes[symbol] = { ...cached, isStale: false };
      fromCacheCount += 1;
      continue;
    }

    const segment = classifyQuoteSymbol(symbol);
    if (segment === "crypto") {
      cryptoBatch.push(symbol);
    } else {
      yahooBatch.push(symbol);
    }
  }

  const [yahooResults, cryptoResults] = await Promise.all([
    yahooBatch.length > 0 ? fetchYahooQuotes(yahooBatch) : Promise.resolve(new Map<string, FetchedQuote>()),
    cryptoBatch.length > 0 ? fetchCryptoQuotes(cryptoBatch) : Promise.resolve(new Map<string, FetchedQuote>()),
  ]);

  // Fallback dedicado via AwesomeAPI caso USDBRL=X estivesse no lote do Yahoo e tenha falhado.
  if (yahooBatch.includes(FX_USDBRL_SYMBOL) && !yahooResults.has(FX_USDBRL_SYMBOL)) {
    const fxFallback = await fetchAwesomeApiUsdBrl();
    if (fxFallback) {
      yahooResults.set(FX_USDBRL_SYMBOL, fxFallback);
    }
  }

  const fetchedBySymbol = new Map<string, FetchedQuote>([
    ...yahooResults.entries(),
    ...cryptoResults.entries(),
  ]);

  const rowsToUpsert: QuoteCacheRow[] = [];
  for (const fetched of fetchedBySymbol.values()) {
    rowsToUpsert.push(toQuoteCacheRow(fetched));
  }

  if (rowsToUpsert.length > 0) {
    await supabaseAdmin
      .from("quotes_cache")
      .upsert(rowsToUpsert, { onConflict: "symbol" });
  }

  const refreshedTargets = [...yahooBatch, ...cryptoBatch];
  for (const symbol of refreshedTargets) {
    const fetched = fetchedBySymbol.get(symbol);
    if (fetched) {
      const row = toQuoteCacheRow(fetched);
      quotes[symbol] = { ...row, isStale: false };
      updatedCount += 1;
      continue;
    }

    const fallbackCached = cachedBySymbol.get(symbol);
    staleSymbols.push(symbol);
    if (fallbackCached) {
      quotes[symbol] = { ...fallbackCached, isStale: true };
      fromCacheCount += 1;
    }
  }

  return {
    quotes,
    updatedCount,
    fromCacheCount,
    staleSymbols,
  };
}
