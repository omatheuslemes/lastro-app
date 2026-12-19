import type {
  AssetClass,
  CorporateEventType,
  TransactionType,
} from "@/types/database";

const EPSILON = 1e-8;
const INT_SNAP_EPSILON = 1e-7;
const FRACTION_WARN_EPSILON = 1e-6;

export interface TimelineTransactionInput {
  id?: string;
  type: TransactionType;
  quantity: number;
  unit_price: number;
  fees?: number | null;
  executed_at: string;
  created_at?: string | null;
}

export interface TimelineCorporateEventInput {
  id?: string;
  event_type: CorporateEventType;
  ratio_from: number;
  ratio_to: number;
  event_date: string;
  created_at?: string | null;
  notes?: string | null;
}

export interface RealizedSaleEvent {
  id: string;
  date: string;
  monthKey: string;
  quantity: number;
  unitPrice: number;
  fees: number;
  averagePriceAtSale: number;
  grossProceeds: number;
  costBasis: number;
  realizedGain: number;
}

export interface AppliedCorporateEventDetail {
  id: string;
  eventType: CorporateEventType;
  eventDate: string;
  ratioFrom: number;
  ratioTo: number;
  factor: number;
  quantityBefore: number;
  quantityAfter: number;
  averagePriceBefore: number;
  averagePriceAfter: number;
  totalInvestedUnchanged: number;
  fractionalRemainder: number;
  fractionalWarning: string | null;
}

export interface PositionTimelineResult {
  quantity: number;
  averagePrice: number;
  totalInvested: number;
  realizedSales: RealizedSaleEvent[];
  appliedEvents: AppliedCorporateEventDetail[];
  fractionalRemainder: number;
  fractionalWarning: string | null;
}

export interface TimelineOptions {
  cutoffDate?: string | null;
  assetClass?: AssetClass;
}

export interface CorporateEventPreview {
  valid: boolean;
  factor: number;
  quantityBefore: number;
  quantityAfter: number;
  averagePriceBefore: number;
  averagePriceAfter: number;
  totalInvested: number;
  fractionalRemainder: number;
  fractionalWarning: string | null;
}

function normalizeZero(value: number): number {
  if (!Number.isFinite(value) || Object.is(value, -0) || value === 0) {
    return 0;
  }
  return value;
}

function round8(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return normalizeZero(Math.round(value * 1e8) / 1e8);
}

function safePositive(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function safeNonNegative(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Extrai a parte `YYYY-MM-DD` de uma string ISO date ou ISO timestamp.
 * Retorna `""` caso a data seja inválida.
 */
export function extractIsoDateOnly(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function isWholeShareClass(assetClass: AssetClass | undefined): boolean {
  return assetClass === "fii" || assetClass === "acao_br";
}

function formatFractionForWarning(value: number): string {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 6,
  });
}

function snapQuantity(rawQty: number): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  const rounded = Math.round(rawQty);
  if (Math.abs(rawQty - rounded) < INT_SNAP_EPSILON) {
    return normalizeZero(rounded);
  }
  return round8(rawQty);
}

function resolveOptions(
  cutoffDateOrOptions?: string | TimelineOptions | null,
): { cutoffDate: string | null; assetClass?: AssetClass } {
  if (!cutoffDateOrOptions) {
    return { cutoffDate: null };
  }
  if (typeof cutoffDateOrOptions === "string") {
    const clean = extractIsoDateOnly(cutoffDateOrOptions);
    return { cutoffDate: clean || null };
  }
  const clean = extractIsoDateOnly(cutoffDateOrOptions.cutoffDate);
  return {
    cutoffDate: clean || null,
    assetClass: cutoffDateOrOptions.assetClass,
  };
}

function buildFractionalWarning(
  remainder: number,
  assetClass: AssetClass | undefined,
): string | null {
  if (remainder <= FRACTION_WARN_EPSILON) return null;
  if (isWholeShareClass(assetClass)) {
    const label = assetClass === "fii" ? "FII" : "Ação BR";
    return `O grupamento gerou fração residual de ${formatFractionForWarning(remainder)} cota/ação (${label}). Na B3, frações costumam ser agrupadas e leiloadas em dinheiro.`;
  }
  return null;
}

/**
 * Reconstrói cronologicamente a posição de um ativo considerando compras (`buy`),
 * vendas (`sell`) e eventos corporativos (`split` / `inplit`) até `cutoffDate`.
 *
 * Ordenação determinística em caso de mesma data (`YYYY-MM-DD`):
 *   0 = compra (`buy`)
 *   1 = evento corporativo (`split` / `inplit`)
 *   2 = venda (`sell`)
 * Em empate na mesma prioridade, ordena por timestamp (`executed_at`/`created_at`) e `id`.
 *
 * Regra exata de Split / Inplit (`factor = ratio_to / ratio_from`):
 *  - Multiplica `quantity` por `factor`.
 *  - Mantém `totalInvested` **exatamente inalterado** (zero ganho/perda artificial).
 *  - Recalcula `averagePrice = totalInvested / newQuantity`.
 */
export function reconstructPositionTimeline(
  transactions: readonly TimelineTransactionInput[],
  corporateEvents: readonly TimelineCorporateEventInput[],
  cutoffDateOrOptions?: string | TimelineOptions | null,
): PositionTimelineResult {
  const { cutoffDate, assetClass } = resolveOptions(cutoffDateOrOptions);

  type TimelineEntry =
    | {
        kind: "buy" | "sell";
        dateOnly: string;
        priority: 0 | 2;
        timestamp: string;
        id: string;
        tx: TimelineTransactionInput;
      }
    | {
        kind: "corporate_event";
        dateOnly: string;
        priority: 1;
        timestamp: string;
        id: string;
        event: TimelineCorporateEventInput;
      };

  const entries: TimelineEntry[] = [];

  transactions.forEach((tx, index) => {
    const dateOnly = extractIsoDateOnly(tx.executed_at);
    if (!dateOnly) return;
    if (cutoffDate && dateOnly > cutoffDate) return;
    if (tx.type !== "buy" && tx.type !== "sell") return;
    const qty = safePositive(tx.quantity);
    const price = safePositive(tx.unit_price);
    if (qty <= 0 || price <= 0) return;

    entries.push({
      kind: tx.type,
      dateOnly,
      priority: tx.type === "buy" ? 0 : 2,
      timestamp: tx.executed_at || tx.created_at || dateOnly,
      id: tx.id ?? `tx-${index}`,
      tx,
    });
  });

  corporateEvents.forEach((event, index) => {
    const dateOnly = extractIsoDateOnly(event.event_date);
    if (!dateOnly) return;
    if (cutoffDate && dateOnly > cutoffDate) return;
    if (event.event_type !== "split" && event.event_type !== "inplit") return;
    const ratioFrom = safePositive(event.ratio_from);
    const ratioTo = safePositive(event.ratio_to);
    if (ratioFrom <= 0 || ratioTo <= 0) return;

    entries.push({
      kind: "corporate_event",
      dateOnly,
      priority: 1,
      timestamp: event.created_at || `${dateOnly}T12:00:00.000Z`,
      id: event.id ?? `ev-${index}`,
      event,
    });
  });

  entries.sort((a, b) => {
    if (a.dateOnly !== b.dateOnly) {
      return a.dateOnly.localeCompare(b.dateOnly);
    }
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    if (a.timestamp !== b.timestamp) {
      return a.timestamp.localeCompare(b.timestamp);
    }
    return a.id.localeCompare(b.id);
  });

  let quantity = 0;
  let totalInvested = 0;
  let averagePrice = 0;
  let lastFractionalRemainder = 0;
  let lastFractionalWarning: string | null = null;

  const realizedSales: RealizedSaleEvent[] = [];
  const appliedEvents: AppliedCorporateEventDetail[] = [];

  for (const entry of entries) {
    if (entry.kind === "buy") {
      const qty = safePositive(entry.tx.quantity);
      const unitPrice = safePositive(entry.tx.unit_price);
      const fees = safeNonNegative(entry.tx.fees ?? 0);

      totalInvested = normalizeZero(totalInvested + qty * unitPrice + fees);
      quantity = normalizeZero(quantity + qty);
      averagePrice = quantity > EPSILON ? normalizeZero(totalInvested / quantity) : 0;
      continue;
    }

    if (entry.kind === "sell") {
      const requestedQty = safePositive(entry.tx.quantity);
      const unitPrice = safePositive(entry.tx.unit_price);
      const fees = safeNonNegative(entry.tx.fees ?? 0);

      const effectiveQty = Math.min(requestedQty, quantity);
      if (effectiveQty <= EPSILON) continue;

      const avgAtSale = quantity > EPSILON ? totalInvested / quantity : 0;
      const costBasis = normalizeZero(effectiveQty * avgAtSale);
      const grossProceeds = normalizeZero(effectiveQty * unitPrice);
      const realizedGain = normalizeZero((unitPrice - avgAtSale) * effectiveQty - fees);

      realizedSales.push({
        id: entry.id,
        date: entry.dateOnly,
        monthKey: entry.dateOnly.slice(0, 7),
        quantity: round8(effectiveQty),
        unitPrice: normalizeZero(unitPrice),
        fees: normalizeZero(fees),
        averagePriceAtSale: normalizeZero(avgAtSale),
        grossProceeds,
        costBasis,
        realizedGain,
      });

      quantity = normalizeZero(Math.max(0, quantity - effectiveQty));
      totalInvested = normalizeZero(Math.max(0, totalInvested - costBasis));

      if (quantity <= EPSILON) {
        quantity = 0;
        totalInvested = 0;
        averagePrice = 0;
        lastFractionalRemainder = 0;
        lastFractionalWarning = null;
      } else {
        averagePrice = normalizeZero(totalInvested / quantity);
      }
      continue;
    }

    // Evento corporativo: split ou inplit
    if (entry.kind !== "corporate_event") continue;
    const ratioFrom = safePositive(entry.event.ratio_from);
    const ratioTo = safePositive(entry.event.ratio_to);
    const factor = ratioTo / ratioFrom;
    if (!Number.isFinite(factor) || factor <= 0) continue;

    const quantityBefore = quantity;
    const averagePriceBefore = averagePrice;
    const investedUnchanged = totalInvested;

    if (quantity <= EPSILON) {
      appliedEvents.push({
        id: entry.id,
        eventType: entry.event.event_type,
        eventDate: entry.dateOnly,
        ratioFrom,
        ratioTo,
        factor: round8(factor),
        quantityBefore: 0,
        quantityAfter: 0,
        averagePriceBefore: 0,
        averagePriceAfter: 0,
        totalInvestedUnchanged: 0,
        fractionalRemainder: 0,
        fractionalWarning: null,
      });
      continue;
    }

    const newQuantity = snapQuantity(quantity * factor);
    const newAveragePrice =
      newQuantity > EPSILON ? normalizeZero(investedUnchanged / newQuantity) : 0;

    let fractionalRemainder = 0;
    let fractionalWarning: string | null = null;
    if (entry.event.event_type === "inplit" || factor < 1) {
      const rem = round8(newQuantity - Math.floor(newQuantity));
      if (rem > FRACTION_WARN_EPSILON) {
        fractionalRemainder = rem;
        fractionalWarning = buildFractionalWarning(rem, assetClass);
      }
    }

    quantity = newQuantity;
    totalInvested = investedUnchanged;
    averagePrice = newAveragePrice;
    lastFractionalRemainder = fractionalRemainder;
    lastFractionalWarning = fractionalWarning;

    appliedEvents.push({
      id: entry.id,
      eventType: entry.event.event_type,
      eventDate: entry.dateOnly,
      ratioFrom,
      ratioTo,
      factor: round8(factor),
      quantityBefore: round8(quantityBefore),
      quantityAfter: round8(newQuantity),
      averagePriceBefore: normalizeZero(averagePriceBefore),
      averagePriceAfter: normalizeZero(newAveragePrice),
      totalInvestedUnchanged: investedUnchanged,
      fractionalRemainder,
      fractionalWarning,
    });
  }

  return {
    quantity: round8(quantity),
    averagePrice: normalizeZero(averagePrice),
    totalInvested: normalizeZero(totalInvested),
    realizedSales,
    appliedEvents,
    fractionalRemainder: lastFractionalRemainder,
    fractionalWarning: lastFractionalWarning,
  };
}

/**
 * Calcula uma prévia instantânea do impacto de um desdobramento/grupamento
 * sobre a posição atual sem alterar nenhum dado persistido.
 */
export function previewCorporateEvent(input: {
  currentQuantity: number;
  currentAveragePrice: number;
  ratioFrom: number;
  ratioTo: number;
  assetClass?: AssetClass;
}): CorporateEventPreview {
  const qty = safeNonNegative(input.currentQuantity);
  const avg = safeNonNegative(input.currentAveragePrice);
  const ratioFrom = safePositive(input.ratioFrom);
  const ratioTo = safePositive(input.ratioTo);
  const totalInvested = normalizeZero(qty * avg);

  if (ratioFrom <= 0 || ratioTo <= 0 || ratioFrom === ratioTo) {
    return {
      valid: false,
      factor: 1,
      quantityBefore: round8(qty),
      quantityAfter: round8(qty),
      averagePriceBefore: normalizeZero(avg),
      averagePriceAfter: normalizeZero(avg),
      totalInvested,
      fractionalRemainder: 0,
      fractionalWarning: null,
    };
  }

  const factor = ratioTo / ratioFrom;
  if (!Number.isFinite(factor) || factor <= 0) {
    return {
      valid: false,
      factor: 1,
      quantityBefore: round8(qty),
      quantityAfter: round8(qty),
      averagePriceBefore: normalizeZero(avg),
      averagePriceAfter: normalizeZero(avg),
      totalInvested,
      fractionalRemainder: 0,
      fractionalWarning: null,
    };
  }

  const quantityAfter = snapQuantity(qty * factor);
  const averagePriceAfter =
    quantityAfter > EPSILON ? normalizeZero(totalInvested / quantityAfter) : 0;

  let fractionalRemainder = 0;
  let fractionalWarning: string | null = null;
  if (factor < 1 && quantityAfter > 0) {
    const rem = round8(quantityAfter - Math.floor(quantityAfter));
    if (rem > FRACTION_WARN_EPSILON) {
      fractionalRemainder = rem;
      fractionalWarning = buildFractionalWarning(rem, input.assetClass);
    }
  }

  return {
    valid: true,
    factor: round8(factor),
    quantityBefore: round8(qty),
    quantityAfter: round8(quantityAfter),
    averagePriceBefore: normalizeZero(avg),
    averagePriceAfter: normalizeZero(averagePriceAfter),
    totalInvested,
    fractionalRemainder,
    fractionalWarning,
  };
}
