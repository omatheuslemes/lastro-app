import type { AssetClass, Currency, DividendType } from "@/types/database";

import type { DividendDisplayType, DividendSource, DividendStatus } from "./types";

const META_PREFIX = "__lastro_v1__:";

/**
 * Remove qualquer resquício do envelope interno `__lastro_v1__` de observações
 * para garantir que metadados internos nunca vazem na UI ou em exportações CSV.
 */
export function stripDividendMetaEnvelope(
  text: string | null | undefined,
): string | null {
  if (!text) return null;
  const cleaned = text
    .replace(/__lastro_v1__:[^\r\n]*/g, "")
    .replace(/__lastro_v1__/g, "")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

interface DividendEnvelopeMeta {
  s?: DividendStatus;
  src?: DividendSource;
  k?: string | null;
  u?: number | null;
  c?: Currency;
  dt?: DividendDisplayType;
}

export interface ParsedDividendNotes {
  status: DividendStatus;
  source: DividendSource;
  externalKey: string | null;
  amountPerUnit: number | null;
  currency: Currency;
  displayType: DividendDisplayType;
  userNotes: string | null;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function mapDisplayTypeToDbType(displayType: DividendDisplayType): DividendType {
  switch (displayType) {
    case "dividendo":
      return "dividendo";
    case "jcp":
      return "jcp";
    case "rendimento_fii":
    case "bonificacao":
    case "outro":
      return "rendimento";
  }
}

export function mapDbTypeToDisplayType(
  dbType: DividendType,
  assetClass?: AssetClass | null,
): DividendDisplayType {
  if (dbType === "dividendo") return "dividendo";
  if (dbType === "jcp") return "jcp";
  if (assetClass === "fii") return "rendimento_fii";
  return "rendimento_fii";
}

export function buildExternalKey(
  quoteSymbol: string,
  exDateIso: string,
  amountPerUnit: number,
): string {
  const normalizedSymbol = quoteSymbol.trim().toUpperCase();
  const safeAmount = Number.isFinite(amountPerUnit) ? amountPerUnit : 0;
  return `${normalizedSymbol}:${exDateIso}:${safeAmount.toFixed(6)}`;
}

function isValidStatus(value: unknown): value is DividendStatus {
  return (
    value === "pending_confirmation" ||
    value === "confirmed" ||
    value === "dismissed"
  );
}

function isValidSource(value: unknown): value is DividendSource {
  return value === "auto" || value === "manual";
}

function isValidCurrency(value: unknown): value is Currency {
  return value === "BRL" || value === "USD";
}

function isValidDisplayType(value: unknown): value is DividendDisplayType {
  return (
    value === "dividendo" ||
    value === "rendimento_fii" ||
    value === "jcp" ||
    value === "bonificacao" ||
    value === "outro"
  );
}

export function parseDividendNotes(
  rawNotes: string | null | undefined,
  dbType: DividendType,
  fallbackCurrency: Currency,
  assetClass?: AssetClass | null,
): ParsedDividendNotes {
  const defaultDisplayType = mapDbTypeToDisplayType(dbType, assetClass);
  const trimmedRaw = rawNotes?.trimStart() ?? "";
  const fallback: ParsedDividendNotes = {
    status: "confirmed",
    source: "manual",
    externalKey: null,
    amountPerUnit: null,
    currency: fallbackCurrency,
    displayType: defaultDisplayType,
    userNotes: stripDividendMetaEnvelope(rawNotes),
  };

  if (!trimmedRaw || !trimmedRaw.startsWith(META_PREFIX)) {
    return fallback;
  }

  const newlineIdx = trimmedRaw.indexOf("\n");
  const jsonPart =
    newlineIdx === -1
      ? trimmedRaw.slice(META_PREFIX.length)
      : trimmedRaw.slice(META_PREFIX.length, newlineIdx);
  const userPart =
    newlineIdx === -1 ? "" : trimmedRaw.slice(newlineIdx + 1).trim();
  const safeUserNotes = stripDividendMetaEnvelope(userPart);

  try {
    const parsed = JSON.parse(jsonPart) as DividendEnvelopeMeta;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...fallback, userNotes: safeUserNotes };
    }

    const status = isValidStatus(parsed.s) ? parsed.s : "confirmed";
    const source = isValidSource(parsed.src) ? parsed.src : "manual";
    const externalKey =
      typeof parsed.k === "string" && parsed.k.trim() ? parsed.k.trim() : null;
    const amountPerUnit =
      typeof parsed.u === "number" && Number.isFinite(parsed.u) && parsed.u > 0
        ? parsed.u
        : null;
    const currency = isValidCurrency(parsed.c) ? parsed.c : fallbackCurrency;
    const displayType = isValidDisplayType(parsed.dt)
      ? parsed.dt
      : defaultDisplayType;

    return {
      status,
      source,
      externalKey,
      amountPerUnit,
      currency,
      displayType,
      userNotes: safeUserNotes,
    };
  } catch {
    return { ...fallback, userNotes: safeUserNotes };
  }
}

export function serializeDividendNotes(
  meta: {
    status: DividendStatus;
    source: DividendSource;
    externalKey?: string | null;
    amountPerUnit?: number | null;
    currency: Currency;
    displayType?: DividendDisplayType;
  },
  userNotes?: string | null,
): string | null {
  const envelope: DividendEnvelopeMeta = {
    s: meta.status,
    src: meta.source,
    c: meta.currency,
  };

  if (meta.externalKey) {
    envelope.k = meta.externalKey;
  }
  if (
    typeof meta.amountPerUnit === "number" &&
    Number.isFinite(meta.amountPerUnit) &&
    meta.amountPerUnit > 0
  ) {
    envelope.u = meta.amountPerUnit;
  }
  if (meta.displayType === "bonificacao" || meta.displayType === "outro") {
    envelope.dt = meta.displayType;
  } else if (meta.displayType === "rendimento_fii") {
    envelope.dt = "rendimento_fii";
  }

  const header = `${META_PREFIX}${JSON.stringify(envelope)}`;
  const cleanUserNotes = userNotes?.trim() ? userNotes.trim() : "";

  return cleanUserNotes ? `${header}\n${cleanUserNotes}` : header;
}
