import type { QuoteCacheRow } from "@/types/database";

import { classifyQuoteSymbol, type MarketSegment } from "./symbols";

const TZ_SAO_PAULO = "America/Sao_Paulo";
const TZ_NEW_YORK = "America/New_York";

/** TTL do cache durante o pregão aberto: 15 minutos. */
export const OPEN_MARKET_CACHE_TTL_MS = 15 * 60 * 1000;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  weekday: number; // 0 (Dom) .. 6 (Sáb)
  hour: number;
  minute: number;
  second: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, fmt);
  }
  return fmt;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  let weekday = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;

  for (const part of parts) {
    switch (part.type) {
      case "year":
        year = Number(part.value);
        break;
      case "month":
        month = Number(part.value);
        break;
      case "day":
        day = Number(part.value);
        break;
      case "weekday":
        weekday = WEEKDAY_MAP[part.value] ?? 0;
        break;
      case "hour":
        hour = Number(part.value) % 24;
        break;
      case "minute":
        minute = Number(part.value);
        break;
      case "second":
        second = Number(part.value);
        break;
    }
  }

  return { year, month, day, weekday, hour, minute, second };
}

/**
 * Converte uma data/hora local de `timeZone` em timestamp UTC (ms),
 * respeitando transições de horário de verão (ex.: EDT <-> EST em Nova York).
 */
function zonedTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetAsUtc;

  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(new Date(guess), timeZone);
    const zonedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = zonedAsUtc - guess;
    guess = targetAsUtc - offset;
  }

  return guess;
}

function isWeekday(weekday: number): boolean {
  return weekday >= 1 && weekday <= 5;
}

interface SessionWindow {
  timeZone: string;
  openSeconds: number;
  closeHour: number;
  closeMinute: number;
  closeSecond: number;
}

function getSessionWindow(segment: Exclude<MarketSegment, "crypto">): SessionWindow {
  switch (segment) {
    case "b3":
      return {
        timeZone: TZ_SAO_PAULO,
        openSeconds: 9 * 3600 + 55 * 60, // 09:55
        closeHour: 18,
        closeMinute: 20, // 18:20
        closeSecond: 0,
      };
    case "us":
      return {
        timeZone: TZ_NEW_YORK,
        openSeconds: 9 * 3600 + 30 * 60, // 09:30
        closeHour: 16,
        closeMinute: 15, // 16:15
        closeSecond: 0,
      };
    case "fx":
      return {
        timeZone: TZ_SAO_PAULO,
        openSeconds: 0, // 00:00 seg–sex
        closeHour: 23,
        closeMinute: 59,
        closeSecond: 59,
      };
  }
}

/**
 * Indica se o mercado do segmento informado está em horário de negociação no instante `now`.
 */
export function isMarketOpen(segment: MarketSegment, now: Date = new Date()): boolean {
  if (segment === "crypto") {
    return true;
  }

  const win = getSessionWindow(segment);
  const parts = getZonedParts(now, win.timeZone);
  if (!isWeekday(parts.weekday)) {
    return false;
  }

  const secondsOfDay = parts.hour * 3600 + parts.minute * 60 + parts.second;
  const closeSeconds = win.closeHour * 3600 + win.closeMinute * 60 + win.closeSecond;

  return secondsOfDay >= win.openSeconds && secondsOfDay <= closeSeconds;
}

/**
 * Retorna o timestamp UTC (ms) do fechamento oficial mais recente anterior a `now`
 * para mercados com janela de pregão (`b3`, `us`, `fx`).
 */
export function getLastMarketCloseMs(
  segment: Exclude<MarketSegment, "crypto">,
  now: Date = new Date(),
): number {
  const win = getSessionWindow(segment);
  const parts = getZonedParts(now, win.timeZone);
  const secondsOfDay = parts.hour * 3600 + parts.minute * 60 + parts.second;
  const closeSeconds = win.closeHour * 3600 + win.closeMinute * 60 + win.closeSecond;

  // Se hoje é dia útil e já passamos do fechamento de hoje, o último fechamento foi hoje.
  if (isWeekday(parts.weekday) && secondsOfDay > closeSeconds) {
    return zonedTimeToUtcMs(
      parts.year,
      parts.month,
      parts.day,
      win.closeHour,
      win.closeMinute,
      win.closeSecond,
      win.timeZone,
    );
  }

  // Caso contrário (antes da abertura em dia útil, sábado ou domingo),
  // recua dia a dia até encontrar o dia útil imediatamente anterior.
  for (let offsetDays = 1; offsetDays <= 7; offsetDays++) {
    const prev = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - offsetDays, 12, 0, 0));
    const prevDow = prev.getUTCDay();
    if (isWeekday(prevDow)) {
      return zonedTimeToUtcMs(
        prev.getUTCFullYear(),
        prev.getUTCMonth() + 1,
        prev.getUTCDate(),
        win.closeHour,
        win.closeMinute,
        win.closeSecond,
        win.timeZone,
      );
    }
  }

  return now.getTime();
}

/**
 * Decide se a cotação de `symbol` precisa ser atualizada nos provedores externos:
 * 1. Sem cache ou `force === true` -> `true`.
 * 2. Mercado aberto agora -> `true` se `now - cached.updated_at >= 15 min`, senão `false`.
 * 3. Mercado fechado agora -> `false`, exceto se `cached.updated_at` for anterior ao
 *    horário de fechamento do pregão mais recente (captura o fechamento oficial uma vez).
 */
export function shouldRefreshQuote(
  symbol: string,
  cached: QuoteCacheRow | null,
  force: boolean,
  now: Date = new Date(),
): boolean {
  if (!cached || force) {
    return true;
  }

  const updatedAtMs = Date.parse(cached.updated_at);
  if (Number.isNaN(updatedAtMs)) {
    return true;
  }

  const segment = classifyQuoteSymbol(symbol);

  if (isMarketOpen(segment, now)) {
    return now.getTime() - updatedAtMs >= OPEN_MARKET_CACHE_TTL_MS;
  }

  // Mercado fechado (`b3`, `us` ou `fx`): só atualiza se o cache for anterior ao último fechamento.
  if (segment === "crypto") {
    return now.getTime() - updatedAtMs >= OPEN_MARKET_CACHE_TTL_MS;
  }

  const lastCloseMs = getLastMarketCloseMs(segment, now);
  return updatedAtMs < lastCloseMs;
}
