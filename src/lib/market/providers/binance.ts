import "server-only";

import type { FetchedQuote } from "./yahoo";

const BINANCE_TICKER_24HR_URL = "https://data-api.binance.vision/api/v3/ticker/24hr";
const COINGECKO_SIMPLE_PRICE_URL = "https://api.coingecko.com/api/v3/simple/price";
const REQUEST_TIMEOUT_MS = 8_000;

const COINGECKO_ID_MAP: Record<string, { id: string; name: string }> = {
  BTC: { id: "bitcoin", name: "Bitcoin" },
  ETH: { id: "ethereum", name: "Ethereum" },
  SOL: { id: "solana", name: "Solana" },
  BNB: { id: "binancecoin", name: "BNB" },
  XRP: { id: "ripple", name: "XRP" },
  ADA: { id: "cardano", name: "Cardano" },
  DOGE: { id: "dogecoin", name: "Dogecoin" },
  AVAX: { id: "avalanche-2", name: "Avalanche" },
  LINK: { id: "chainlink", name: "Chainlink" },
  USDT: { id: "tether", name: "Tether" },
  USDC: { id: "usd-coin", name: "USD Coin" },
  LTC: { id: "litecoin", name: "Litecoin" },
  DOT: { id: "polkadot", name: "Polkadot" },
  MATIC: { id: "polygon-ecosystem-token", name: "Polygon" },
  POL: { id: "polygon-ecosystem-token", name: "Polygon" },
};

interface Binance24hrItem {
  symbol?: string;
  lastPrice?: string;
  prevClosePrice?: string;
  priceChange?: string;
  priceChangePercent?: string;
}

function parseFinite(raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function extractBaseFromUsdtSymbol(symbol: string): string {
  if (symbol.length > 4 && symbol.endsWith("USDT")) {
    return symbol.slice(0, -4);
  }
  return symbol;
}

function mapBinanceItem(item: Binance24hrItem, nowIso: string): FetchedQuote | null {
  const symbol = typeof item.symbol === "string" ? item.symbol.trim().toUpperCase() : "";
  const price = parseFinite(item.lastPrice);

  if (!symbol || price === null || price <= 0) {
    return null;
  }

  const base = extractBaseFromUsdtSymbol(symbol);
  const previousClose = parseFinite(item.prevClosePrice);
  const changeAmount = parseFinite(item.priceChange);
  const changePercent = parseFinite(item.priceChangePercent);

  return {
    symbol,
    provider: "binance",
    currency: "USD",
    price,
    previous_close: previousClose && previousClose > 0 ? previousClose : null,
    change_amount: changeAmount,
    change_percent: changePercent,
    market_state: "REGULAR",
    name: COINGECKO_ID_MAP[base]?.name ?? base,
    updated_at: nowIso,
  };
}

async function fetchSingleBinancePair(symbol: string, nowIso: string): Promise<FetchedQuote | null> {
  try {
    const url = `${BINANCE_TICKER_24HR_URL}?symbol=${encodeURIComponent(symbol)}`;
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) return null;
    const json = (await response.json()) as Binance24hrItem;
    return mapBinanceItem(json, nowIso);
  } catch {
    return null;
  }
}

async function fetchCoinGeckoFallback(
  missingSymbols: string[],
  nowIso: string,
): Promise<Map<string, FetchedQuote>> {
  const fallbackMap = new Map<string, FetchedQuote>();
  if (missingSymbols.length === 0) {
    return fallbackMap;
  }

  const symbolToGecko = new Map<string, { id: string; name: string }>();
  const uniqueIds = new Set<string>();

  for (const sym of missingSymbols) {
    const base = extractBaseFromUsdtSymbol(sym);
    const entry = COINGECKO_ID_MAP[base];
    if (entry) {
      symbolToGecko.set(sym, entry);
      uniqueIds.add(entry.id);
    }
  }

  if (uniqueIds.size === 0) {
    return fallbackMap;
  }

  try {
    const idsParam = Array.from(uniqueIds).join(",");
    const url = `${COINGECKO_SIMPLE_PRICE_URL}?ids=${encodeURIComponent(idsParam)}&vs_currencies=usd&include_24hr_change=true`;
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return fallbackMap;
    }

    const payload = (await response.json()) as Record<
      string,
      { usd?: number; usd_24h_change?: number | null } | undefined
    >;

    for (const [symbol, meta] of symbolToGecko.entries()) {
      const coinData = payload[meta.id];
      const price = typeof coinData?.usd === "number" && Number.isFinite(coinData.usd) ? coinData.usd : null;
      if (price === null || price <= 0) continue;

      const changePercent =
        typeof coinData?.usd_24h_change === "number" && Number.isFinite(coinData.usd_24h_change)
          ? coinData.usd_24h_change
          : null;

      let previousClose: number | null = null;
      let changeAmount: number | null = null;
      if (changePercent !== null && 1 + changePercent / 100 > 0) {
        previousClose = price / (1 + changePercent / 100);
        changeAmount = price - previousClose;
      }

      fallbackMap.set(symbol, {
        symbol,
        provider: "coingecko",
        currency: "USD",
        price,
        previous_close: previousClose,
        change_amount: changeAmount,
        change_percent: changePercent,
        market_state: "REGULAR",
        name: meta.name,
        updated_at: nowIso,
      });
    }
  } catch {
    // Silencia falha do fallback externo; o orquestrador preservará cache stale se existir.
  }

  return fallbackMap;
}

/**
 * Consulta cotações cripto em lote na Binance (`data-api.binance.vision`),
 * com fallback automático para a API gratuita da CoinGecko.
 */
export async function fetchCryptoQuotes(symbols: string[]): Promise<Map<string, FetchedQuote>> {
  const uniqueSymbols = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );
  const results = new Map<string, FetchedQuote>();

  if (uniqueSymbols.length === 0) {
    return results;
  }

  const nowIso = new Date().toISOString();
  // "USDTUSDT" não existe como par na Binance; vai direto para o fallback CoinGecko (tether).
  const binanceCandidates = uniqueSymbols.filter((s) => s !== "USDTUSDT");

  if (binanceCandidates.length > 0) {
    try {
      const symbolsParam = JSON.stringify(binanceCandidates);
      const url = `${BINANCE_TICKER_24HR_URL}?symbols=${encodeURIComponent(symbolsParam)}`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        cache: "no-store",
      });

      if (response.ok) {
        const json = (await response.json()) as unknown;
        if (Array.isArray(json)) {
          for (const rawItem of json) {
            const mapped = mapBinanceItem(rawItem as Binance24hrItem, nowIso);
            if (mapped) {
              results.set(mapped.symbol, mapped);
            }
          }
        }
      } else if (binanceCandidates.length > 1) {
        // Caso 1 par inválido tenha causado HTTP 400 no lote da Binance, consulta individualmente.
        const settled = await Promise.allSettled(
          binanceCandidates.map((sym) => fetchSingleBinancePair(sym, nowIso)),
        );
        for (const outcome of settled) {
          if (outcome.status === "fulfilled" && outcome.value) {
            results.set(outcome.value.symbol, outcome.value);
          }
        }
      }
    } catch {
      // Falha de rede/timeout na Binance: segue para fallback CoinGecko.
    }
  }

  const missingSymbols = uniqueSymbols.filter((sym) => !results.has(sym));
  if (missingSymbols.length > 0) {
    const fallbackResults = await fetchCoinGeckoFallback(missingSymbols, nowIso);
    for (const [sym, quote] of fallbackResults.entries()) {
      results.set(sym, quote);
    }
  }

  return results;
}
