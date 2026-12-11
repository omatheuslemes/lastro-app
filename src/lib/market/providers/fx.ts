import "server-only";

import { FX_USDBRL_SYMBOL } from "../symbols";
import { fetchYahooQuotes, type FetchedQuote } from "./yahoo";

const AWESOME_API_USDBRL_URL = "https://economia.awesomeapi.com.br/json/last/USD-BRL";
const REQUEST_TIMEOUT_MS = 8_000;

interface AwesomeApiUsdBrlPayload {
  USDBRL?: {
    bid?: string;
    varBid?: string;
    pctChange?: string;
    name?: string;
  };
}

function parseFinite(raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export async function fetchAwesomeApiUsdBrl(): Promise<FetchedQuote | null> {
  try {
    const response = await fetch(AWESOME_API_USDBRL_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as AwesomeApiUsdBrlPayload;
    const item = payload.USDBRL;
    const price = parseFinite(item?.bid);

    if (price === null || price <= 0) {
      return null;
    }

    const changeAmount = parseFinite(item?.varBid);
    const changePercent = parseFinite(item?.pctChange);
    const previousClose =
      changeAmount !== null && price - changeAmount > 0 ? price - changeAmount : null;

    return {
      symbol: FX_USDBRL_SYMBOL,
      provider: "awesomeapi",
      currency: "BRL",
      price,
      previous_close: previousClose,
      change_amount: changeAmount,
      change_percent: changePercent,
      market_state: "REGULAR",
      name: item?.name?.trim() || "Dólar Comercial (USD/BRL)",
      updated_at: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Busca a cotação `USDBRL=X` via Yahoo Finance, com fallback automático para AwesomeAPI.
 */
export async function fetchUsdBrlQuote(): Promise<FetchedQuote | null> {
  const yahooMap = await fetchYahooQuotes([FX_USDBRL_SYMBOL]);
  const yahooQuote = yahooMap.get(FX_USDBRL_SYMBOL);
  if (yahooQuote) {
    return yahooQuote;
  }

  return fetchAwesomeApiUsdBrl();
}
