"use server";

import { revalidatePath } from "next/cache";

import { syncMacroRates } from "@/lib/market/macro-service";
import { lookupQuote, refreshQuotes } from "@/lib/market/quote-service";
import { FX_USDBRL_SYMBOL, normalizeAssetSymbol } from "@/lib/market/symbols";
import { reconstructPositionTimeline } from "@/lib/portfolio/corporate-events";
import { getTodayIsoSaoPaulo, inferFixedIncomeType } from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type {
  AssetClass,
  CorporateEvent,
  CorporateEventType,
  FixedIncomeIndexer,
  FixedIncomeType,
  Transaction,
  TransactionType,
} from "@/types/database";

export interface ActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
  warning?: string;
}

const VALID_ASSET_CLASSES = new Set<AssetClass>([
  "acao_br",
  "fii",
  "etf_br",
  "bdr",
  "stock_us",
  "etf_us",
  "cripto",
]);

const VALID_TX_TYPES = new Set<TransactionType>(["buy", "sell"]);
const VALID_CORPORATE_EVENT_TYPES = new Set<CorporateEventType>(["split", "inplit"]);
const VALID_INDEXERS = new Set<FixedIncomeIndexer>(["cdi", "ipca", "prefixado", "selic"]);
const VALID_FI_TYPES = new Set<FixedIncomeType>([
  "cdb",
  "lci",
  "lca",
  "tesouro_selic",
  "tesouro_ipca",
  "tesouro_prefixado",
  "debenture",
  "outro",
]);

const SELL_QUANTITY_EPSILON = 1e-8;
const QUOTE_FRESH_WINDOW_MS = 30_000;
const POST_SAVE_QUOTE_TIMEOUT_MS = 5_000;

interface PostgrestErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

/**
 * Registra o erro completo no log do servidor (code/message/details/hint) e devolve
 * uma mensagem objetiva para o cliente, sem vazar segredos (nunca inclui chaves/URLs).
 */
function reportDbError(
  scope: string,
  error: PostgrestErrorLike | null | undefined,
  userMessage: string,
): string {
  console.error(`[portfolio:${scope}]`, {
    code: error?.code ?? null,
    message: error?.message ?? null,
    details: error?.details ?? null,
    hint: error?.hint ?? null,
  });

  const code = error?.code ?? "";
  const rawMessage = (error?.message ?? "").replace(/\s+/g, " ").trim().slice(0, 160);

  let reason: string;
  switch (code) {
    case "42501":
      reason =
        "permissão negada no banco (RLS/GRANT). Aplique supabase/migrations/20261211_fix_grants.sql no SQL Editor do Supabase";
      break;
    case "42703":
    case "PGRST204":
    case "PGRST205":
    case "42P01":
      reason = "coluna/tabela inexistente no banco (schema divergente do app)";
      break;
    case "23502":
      reason = "campo obrigatório ausente no banco";
      break;
    case "23503":
      reason = "referência inválida (chave estrangeira)";
      break;
    case "23505":
      reason = "registro duplicado (constraint de unicidade)";
      break;
    case "23514":
      reason = "valor recusado por uma constraint do banco";
      break;
    case "22P02":
      reason = "valor inválido para o tipo da coluna";
      break;
    case "PGRST116":
      reason = "mais de um registro encontrado para a mesma chave";
      break;
    default:
      reason = rawMessage || "erro desconhecido do banco";
  }

  return `${userMessage} Motivo: ${reason}${code ? ` [${code}]` : ""}.`;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function normalizeIsoDateOnly(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function resolveTradedAtTimestamp(executedAt: string | null | undefined): string {
  const todaySp = getTodayIsoSaoPaulo();
  const dateOnly = normalizeIsoDateOnly(executedAt);
  if (!dateOnly || dateOnly === todaySp) {
    return new Date().toISOString();
  }
  return `${dateOnly}T12:00:00.000Z`;
}

function revalidatePortfolioPages() {
  revalidatePath("/carteira");
  revalidatePath("/proventos");
  revalidatePath("/configuracoes");
  revalidatePath("/configuracoes/fiscal");
  revalidatePath("/");
}

async function recalculateVariableAssetWithEvents(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  assetId: string,
): Promise<{ ok: boolean; error?: string; warning?: string }> {
  const { data: asset, error: assetErr } = await supabase
    .from("variable_assets")
    .select("id, ticker, asset_class")
    .eq("id", assetId)
    .eq("user_id", userId)
    .maybeSingle();

  if (assetErr || !asset) {
    return {
      ok: false,
      error: reportDbError(
        "recalc-find-asset",
        assetErr,
        "Não foi possível localizar o ativo para recálculo.",
      ),
    };
  }

  const [txRes, evRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, type, quantity, unit_price, fees, executed_at, created_at")
      .eq("asset_id", asset.id)
      .eq("user_id", userId),
    supabase
      .from("corporate_events")
      .select("id, event_type, ratio_from, ratio_to, event_date, created_at, notes")
      .eq("user_id", userId)
      .eq("ticker", asset.ticker)
      .eq("asset_class", asset.asset_class),
  ]);

  if (txRes.error) {
    return {
      ok: false,
      error: reportDbError(
        "recalc-txs",
        txRes.error,
        "Não foi possível ler as movimentações para recálculo.",
      ),
    };
  }

  if (evRes.error) {
    return {
      ok: false,
      error: reportDbError(
        "recalc-events",
        evRes.error,
        "Não foi possível ler os eventos corporativos para recálculo.",
      ),
    };
  }

  const timeline = reconstructPositionTimeline(
    (txRes.data ?? []) as Array<{
      id: string;
      type: TransactionType;
      quantity: number;
      unit_price: number;
      fees: number;
      executed_at: string;
      created_at: string;
    }>,
    (evRes.data ?? []) as Array<{
      id: string;
      event_type: CorporateEventType;
      ratio_from: number;
      ratio_to: number;
      event_date: string;
      created_at: string;
      notes: string | null;
    }>,
    { assetClass: asset.asset_class },
  );

  const { error: updateErr } = await supabase
    .from("variable_assets")
    .update({
      quantity: timeline.quantity,
      average_price: timeline.averagePrice,
      total_invested: timeline.totalInvested,
    })
    .eq("id", asset.id)
    .eq("user_id", userId);

  if (updateErr) {
    return {
      ok: false,
      error: reportDbError(
        "recalc-update-asset",
        updateErr,
        "Não foi possível atualizar a posição recalculada.",
      ),
    };
  }

  return {
    ok: true,
    ...(timeline.fractionalWarning ? { warning: timeline.fractionalWarning } : {}),
  };
}

// ---------------------------------------------------------------------------
// Renda Variável
// ---------------------------------------------------------------------------

export interface RecordVariableTransactionInput {
  assetClass: AssetClass;
  ticker: string;
  name?: string | null;
  type: TransactionType;
  quantity: number;
  unitPrice: number;
  fees?: number;
  executedAt?: string | null;
  notes?: string | null;
}

export async function recordVariableTransaction(
  input: RecordVariableTransactionInput,
): Promise<ActionResult<{ assetId: string; transactionId: string }>> {
  try {
    if (!VALID_ASSET_CLASSES.has(input.assetClass)) {
      return { ok: false, error: "Classe de ativo inválida." };
    }
    if (!VALID_TX_TYPES.has(input.type)) {
      return { ok: false, error: "Tipo de movimentação inválido." };
    }
    if (!isPositiveFinite(input.quantity)) {
      return { ok: false, error: "Informe uma quantidade maior que zero." };
    }
    if (!isPositiveFinite(input.unitPrice)) {
      return { ok: false, error: "Informe um preço unitário maior que zero." };
    }

    const fees = input.fees ?? 0;
    if (!isNonNegativeFinite(fees)) {
      return { ok: false, error: "As taxas não podem ser negativas." };
    }

    let normalized: ReturnType<typeof normalizeAssetSymbol>;
    try {
      normalized = normalizeAssetSymbol(input.ticker, input.assetClass);
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : "Informe um código de ativo válido.",
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { ticker, quoteSymbol, currency } = normalized;
    const trimmedName = input.name?.trim() ? input.name.trim() : null;
    const trimmedNotes = input.notes?.trim() ? input.notes.trim() : null;
    const executedAt = resolveTradedAtTimestamp(input.executedAt);

    // `.limit(1)` (em vez de `.maybeSingle()`) evita o erro PGRST116 caso existam
    // linhas duplicadas para o mesmo ticker/classe (o banco não garante unicidade).
    const { data: foundAssets, error: findError } = await supabase
      .from("variable_assets")
      .select("id, name, quantity")
      .eq("user_id", user.id)
      .eq("ticker", ticker)
      .eq("asset_class", input.assetClass)
      .order("created_at", { ascending: true })
      .limit(1);

    if (findError) {
      return {
        ok: false,
        error: reportDbError(
          "find-asset",
          findError,
          "Não foi possível consultar o ativo na carteira.",
        ),
      };
    }

    const existingAsset = foundAssets?.[0] ?? null;

    let assetId: string;
    let createdNow = false;
    let effectiveQuantity = input.quantity;
    let currentAssetName = existingAsset?.name ?? null;

    if (input.type === "sell") {
      const heldQuantity = Number(existingAsset?.quantity ?? 0);
      if (!existingAsset || heldQuantity <= 0) {
        return { ok: false, error: "Quantidade de venda maior que a posição em custódia." };
      }
      if (input.quantity > heldQuantity + SELL_QUANTITY_EPSILON) {
        return { ok: false, error: "Quantidade de venda maior que a posição em custódia." };
      }
      if (input.quantity > heldQuantity) {
        effectiveQuantity = heldQuantity;
      }
      assetId = existingAsset.id;
    } else if (existingAsset) {
      assetId = existingAsset.id;
      if (!existingAsset.name && trimmedName) {
        const { error: nameError } = await supabase
          .from("variable_assets")
          .update({ name: trimmedName })
          .eq("id", existingAsset.id)
          .eq("user_id", user.id);
        if (nameError) {
          console.error("[portfolio:update-asset-name]", {
            code: nameError.code,
            message: nameError.message,
          });
        } else {
          currentAssetName = trimmedName;
        }
      }
    } else {
      // Nunca escrevemos quantity/average_price/total_invested: o trigger do Postgres calcula.
      const { data: insertedAsset, error: insertAssetError } = await supabase
        .from("variable_assets")
        .insert({
          user_id: user.id,
          ticker,
          quote_symbol: quoteSymbol,
          name: trimmedName,
          asset_class: input.assetClass,
          currency,
        })
        .select("id, name")
        .single();

      if (insertAssetError || !insertedAsset) {
        if (insertAssetError?.code === "23505") {
          // Corrida ou unicidade (user_id, ticker): reaproveita o ativo existente.
          const { data: retryAssets } = await supabase
            .from("variable_assets")
            .select("id, name, asset_class")
            .eq("user_id", user.id)
            .eq("ticker", ticker)
            .limit(5);

          const sameClass = retryAssets?.find((a) => a.asset_class === input.assetClass);
          if (sameClass) {
            assetId = sameClass.id;
            currentAssetName = sameClass.name;
          } else if (retryAssets && retryAssets.length > 0) {
            return {
              ok: false,
              error: `O ticker ${ticker} já está cadastrado em outra classe na sua carteira.`,
            };
          } else {
            return {
              ok: false,
              error: reportDbError(
                "insert-asset",
                insertAssetError,
                "Não foi possível registrar o ativo na carteira.",
              ),
            };
          }
        } else {
          return {
            ok: false,
            error: reportDbError(
              "insert-asset",
              insertAssetError,
              "Não foi possível registrar o ativo na carteira.",
            ),
          };
        }
      } else {
        assetId = insertedAsset.id;
        currentAssetName = insertedAsset.name;
        createdNow = true;
      }
    }

    const { data: txRow, error: txError } = await supabase
      .from("transactions")
      .insert({
        user_id: user.id,
        asset_id: assetId,
        type: input.type,
        quantity: effectiveQuantity,
        unit_price: input.unitPrice,
        fees,
        executed_at: executedAt,
        notes: trimmedNotes,
      })
      .select("id")
      .single();

    if (txError || !txRow) {
      if (createdNow) {
        // Evita deixar um ativo "órfão" (sem lançamentos) quando a compra falha.
        await supabase
          .from("variable_assets")
          .delete()
          .eq("id", assetId)
          .eq("user_id", user.id);
      }

      const msg = txError?.message?.toLowerCase() ?? "";
      if (msg.includes("insuficiente") || msg.includes("maior") || msg.includes("negative")) {
        console.error("[portfolio:insert-transaction]", {
          code: txError?.code ?? null,
          message: txError?.message ?? null,
          details: txError?.details ?? null,
          hint: txError?.hint ?? null,
        });
        return { ok: false, error: "Quantidade de venda maior que a posição em custódia." };
      }
      return {
        ok: false,
        error: reportDbError(
          "insert-transaction",
          txError,
          "Não foi possível salvar a movimentação.",
        ),
      };
    }

    // Garante consistência caso existam eventos corporativos (split/inplit) cadastrados para o ticker.
    const recalcResult = await recalculateVariableAssetWithEvents(supabase, user.id, assetId);

    // Atualiza cotação (com teto de tempo) se não foi buscada nos últimos 30s.
    // Falha externa de cotação nunca invalida o lançamento já persistido.
    await withTimeout(
      (async () => {
        const { data: cachedQuote } = await supabase
          .from("quotes_cache")
          .select("updated_at")
          .eq("symbol", quoteSymbol)
          .maybeSingle();

        const updatedMs = cachedQuote?.updated_at
          ? Date.parse(cachedQuote.updated_at)
          : Number.NaN;
        const isRecentlyUpdated =
          Number.isFinite(updatedMs) && Date.now() - updatedMs < QUOTE_FRESH_WINDOW_MS;

        if (!isRecentlyUpdated) {
          const lookedUp = await lookupQuote({
            ticker,
            assetClass: input.assetClass,
            force: true,
          });

          if (!currentAssetName && lookedUp.name) {
            await supabase
              .from("variable_assets")
              .update({ name: lookedUp.name })
              .eq("id", assetId)
              .eq("user_id", user.id);
          }
        }

        if (currency === "USD") {
          await refreshQuotes({ symbols: [FX_USDBRL_SYMBOL], force: false });
        }
      })(),
      POST_SAVE_QUOTE_TIMEOUT_MS,
    );

    revalidatePortfolioPages();
    return {
      ok: true,
      data: { assetId, transactionId: txRow.id },
      ...(recalcResult.warning ? { warning: recalcResult.warning } : {}),
    };
  } catch (e) {
    console.error("[portfolio:record-variable-transaction:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao registrar movimentação." };
  }
}

export async function deleteVariableTransaction(
  transactionId: string,
): Promise<ActionResult> {
  try {
    if (!transactionId || !transactionId.trim()) {
      return { ok: false, error: "Identificador de lançamento inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data: existingTx } = await supabase
      .from("transactions")
      .select("id, asset_id")
      .eq("id", transactionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!existingTx) {
      return { ok: false, error: "Lançamento não encontrado." };
    }

    const { error: deleteError } = await supabase
      .from("transactions")
      .delete()
      .eq("id", transactionId)
      .eq("user_id", user.id);

    if (deleteError) {
      return {
        ok: false,
        error: reportDbError(
          "delete-transaction",
          deleteError,
          "Não foi possível excluir este lançamento (verifique se o saldo ficaria negativo).",
        ),
      };
    }

    const { count } = await supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("asset_id", existingTx.asset_id)
      .eq("user_id", user.id);

    if (count === 0) {
      // Remove o ativo órfão se não restar nenhuma transação (ignora se houver proventos ligados).
      await supabase
        .from("variable_assets")
        .delete()
        .eq("id", existingTx.asset_id)
        .eq("user_id", user.id);
    } else {
      await recalculateVariableAssetWithEvents(supabase, user.id, existingTx.asset_id);
    }

    revalidatePortfolioPages();
    return { ok: true };
  } catch {
    return { ok: false, error: "Erro inesperado ao excluir o lançamento." };
  }
}

export async function getAssetTransactions(
  assetId: string,
): Promise<ActionResult<Transaction[]>> {
  try {
    if (!assetId || !assetId.trim()) {
      return { ok: false, error: "Ativo inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data, error } = await supabase
      .from("transactions")
      .select("id, user_id, asset_id, type, quantity, unit_price, fees, executed_at, notes, created_at")
      .eq("asset_id", assetId)
      .eq("user_id", user.id)
      .order("executed_at", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      return {
        ok: false,
        error: reportDbError(
          "list-transactions",
          error,
          "Não foi possível carregar o histórico de lançamentos.",
        ),
      };
    }

    return { ok: true, data: (data ?? []) as Transaction[] };
  } catch {
    return { ok: false, error: "Erro ao buscar lançamentos do ativo." };
  }
}

// ---------------------------------------------------------------------------
// Eventos Corporativos (Desdobramento / Grupamento — Split e Inplit)
// ---------------------------------------------------------------------------

export interface ApplyCorporateEventInput {
  ticker: string;
  assetClass: AssetClass;
  eventType: CorporateEventType;
  ratioFrom: number;
  ratioTo: number;
  eventDate: string;
  notes?: string | null;
}

export async function getAssetCorporateEvents(
  ticker: string,
  assetClass: AssetClass,
): Promise<ActionResult<CorporateEvent[]>> {
  try {
    if (!VALID_ASSET_CLASSES.has(assetClass)) {
      return { ok: false, error: "Classe de ativo inválida." };
    }

    let normalizedTicker: string;
    try {
      normalizedTicker = normalizeAssetSymbol(ticker, assetClass).ticker;
    } catch {
      normalizedTicker = ticker.trim().toUpperCase();
    }

    if (!normalizedTicker) {
      return { ok: false, error: "Ticker inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data, error } = await supabase
      .from("corporate_events")
      .select("id, user_id, ticker, asset_class, event_type, ratio_from, ratio_to, event_date, notes, created_at")
      .eq("user_id", user.id)
      .eq("ticker", normalizedTicker)
      .eq("asset_class", assetClass)
      .order("event_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      return {
        ok: false,
        error: reportDbError(
          "list-corporate-events",
          error,
          "Não foi possível carregar os eventos corporativos.",
        ),
      };
    }

    return { ok: true, data: (data ?? []) as CorporateEvent[] };
  } catch {
    return { ok: false, error: "Erro ao buscar eventos corporativos." };
  }
}

export async function applyCorporateEvent(
  input: ApplyCorporateEventInput,
): Promise<ActionResult<CorporateEvent>> {
  try {
    if (!VALID_ASSET_CLASSES.has(input.assetClass)) {
      return { ok: false, error: "Classe de ativo inválida." };
    }
    if (!VALID_CORPORATE_EVENT_TYPES.has(input.eventType)) {
      return { ok: false, error: "Tipo de evento inválido." };
    }
    if (!isPositiveFinite(input.ratioFrom) || !isPositiveFinite(input.ratioTo)) {
      return { ok: false, error: "Informe uma proporção válida maior que zero." };
    }
    if (input.ratioFrom === input.ratioTo) {
      return { ok: false, error: "A proporção De e Para devem ser diferentes." };
    }
    if (input.eventType === "split" && input.ratioTo <= input.ratioFrom) {
      return {
        ok: false,
        error: "No desdobramento (split), o valor Para deve ser maior que De (ex.: 1 → 10).",
      };
    }
    if (input.eventType === "inplit" && input.ratioFrom <= input.ratioTo) {
      return {
        ok: false,
        error: "No grupamento (inplit), o valor De deve ser maior que Para (ex.: 10 → 1).",
      };
    }

    const eventDate = normalizeIsoDateOnly(input.eventDate);
    if (!eventDate) {
      return { ok: false, error: "Informe uma data válida para o evento." };
    }

    let normalizedTicker: string;
    try {
      normalizedTicker = normalizeAssetSymbol(input.ticker, input.assetClass).ticker;
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : "Ticker inválido.",
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const trimmedNotes = input.notes?.trim() ? input.notes.trim() : null;

    const { data: inserted, error: insertError } = await supabase
      .from("corporate_events")
      .insert({
        user_id: user.id,
        ticker: normalizedTicker,
        asset_class: input.assetClass,
        event_type: input.eventType,
        ratio_from: input.ratioFrom,
        ratio_to: input.ratioTo,
        event_date: eventDate,
        notes: trimmedNotes,
      })
      .select("id, user_id, ticker, asset_class, event_type, ratio_from, ratio_to, event_date, notes, created_at")
      .single();

    if (insertError || !inserted) {
      return {
        ok: false,
        error: reportDbError(
          "insert-corporate-event",
          insertError,
          "Não foi possível registrar o evento corporativo.",
        ),
      };
    }

    const { data: matchedAssets } = await supabase
      .from("variable_assets")
      .select("id")
      .eq("user_id", user.id)
      .eq("ticker", normalizedTicker)
      .eq("asset_class", input.assetClass)
      .limit(5);

    let warning: string | undefined;
    for (const row of matchedAssets ?? []) {
      const recalc = await recalculateVariableAssetWithEvents(supabase, user.id, row.id);
      if (!recalc.ok) {
        return { ok: false, error: recalc.error };
      }
      if (recalc.warning) {
        warning = recalc.warning;
      }
    }

    revalidatePortfolioPages();
    return {
      ok: true,
      data: inserted as CorporateEvent,
      ...(warning ? { warning } : {}),
    };
  } catch (e) {
    console.error("[portfolio:apply-corporate-event:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao aplicar evento corporativo." };
  }
}

export async function deleteCorporateEvent(id: string): Promise<ActionResult> {
  try {
    const trimmedId = typeof id === "string" ? id.trim() : "";
    if (!trimmedId) {
      return { ok: false, error: "Identificador de evento inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data: existingEvent, error: findErr } = await supabase
      .from("corporate_events")
      .select("id, ticker, asset_class")
      .eq("id", trimmedId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (findErr || !existingEvent) {
      return { ok: false, error: "Evento corporativo não encontrado." };
    }

    const { error: deleteErr } = await supabase
      .from("corporate_events")
      .delete()
      .eq("id", trimmedId)
      .eq("user_id", user.id);

    if (deleteErr) {
      return {
        ok: false,
        error: reportDbError(
          "delete-corporate-event",
          deleteErr,
          "Não foi possível excluir o evento corporativo.",
        ),
      };
    }

    const { data: matchedAssets } = await supabase
      .from("variable_assets")
      .select("id")
      .eq("user_id", user.id)
      .eq("ticker", existingEvent.ticker)
      .eq("asset_class", existingEvent.asset_class)
      .limit(5);

    for (const row of matchedAssets ?? []) {
      const recalc = await recalculateVariableAssetWithEvents(supabase, user.id, row.id);
      if (!recalc.ok) {
        return { ok: false, error: recalc.error };
      }
    }

    revalidatePortfolioPages();
    return { ok: true };
  } catch (e) {
    console.error("[portfolio:delete-corporate-event:unexpected]", e);
    return { ok: false, error: "Erro inesperado ao excluir evento corporativo." };
  }
}

// ---------------------------------------------------------------------------
// Renda Fixa
// ---------------------------------------------------------------------------

export interface FixedIncomeInput {
  name: string;
  issuer?: string | null;
  type?: FixedIncomeType;
  indexer: FixedIncomeIndexer;
  rate: number;
  investedAmount: number;
  appliedAt: string;
  maturityAt?: string | null;
  isTaxExempt?: boolean;
  isEmergencyFund?: boolean;
  notes?: string | null;
}

function validateFixedIncomeInput(input: FixedIncomeInput): {
  error?: string;
  name: string;
  issuer: string | null;
  type: FixedIncomeType;
  indexer: FixedIncomeIndexer;
  rate: number;
  investedAmount: number;
  appliedAt: string;
  maturityDate: string | null;
  isTaxExempt: boolean;
  isEmergencyFund: boolean;
  notes: string | null;
} {
  const isTaxExempt = Boolean(input.isTaxExempt);
  const isEmergencyFund = Boolean(input.isEmergencyFund);
  const name = input.name?.trim() ?? "";
  if (!name) {
    return {
      error: "Informe o nome do título de Renda Fixa.",
      name: "",
      issuer: null,
      type: "cdb",
      indexer: "cdi",
      rate: 0,
      investedAmount: 0,
      appliedAt: "",
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  if (!VALID_INDEXERS.has(input.indexer)) {
    return {
      error: "Indexador inválido.",
      name,
      issuer: null,
      type: "cdb",
      indexer: "cdi",
      rate: 0,
      investedAmount: 0,
      appliedAt: "",
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  if (!isPositiveFinite(input.investedAmount)) {
    return {
      error: "Informe um valor aplicado maior que zero.",
      name,
      issuer: null,
      type: "cdb",
      indexer: input.indexer,
      rate: 0,
      investedAmount: 0,
      appliedAt: "",
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  if (!isNonNegativeFinite(input.rate) || (input.indexer !== "ipca" && input.rate <= 0)) {
    return {
      error: "Informe uma taxa válida para o título.",
      name,
      issuer: null,
      type: "cdb",
      indexer: input.indexer,
      rate: 0,
      investedAmount: 0,
      appliedAt: "",
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  const appliedAt = normalizeIsoDateOnly(input.appliedAt);
  if (!appliedAt) {
    return {
      error: "Informe uma data de aplicação válida.",
      name,
      issuer: null,
      type: "cdb",
      indexer: input.indexer,
      rate: 0,
      investedAmount: 0,
      appliedAt: "",
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  const maturityDate = normalizeIsoDateOnly(input.maturityAt);
  if (input.maturityAt && input.maturityAt.trim() && !maturityDate) {
    return {
      error: "Data de vencimento inválida.",
      name,
      issuer: null,
      type: "cdb",
      indexer: input.indexer,
      rate: 0,
      investedAmount: 0,
      appliedAt,
      maturityDate: null,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  if (maturityDate && maturityDate < appliedAt) {
    return {
      error: "O vencimento deve ser igual ou posterior à data da aplicação.",
      name,
      issuer: null,
      type: "cdb",
      indexer: input.indexer,
      rate: 0,
      investedAmount: 0,
      appliedAt,
      maturityDate,
      isTaxExempt,
      isEmergencyFund,
      notes: null,
    };
  }

  const resolvedType =
    input.type && VALID_FI_TYPES.has(input.type)
      ? input.type
      : inferFixedIncomeType(name, input.indexer);

  return {
    name,
    issuer: input.issuer?.trim() ? input.issuer.trim() : null,
    type: resolvedType,
    indexer: input.indexer,
    rate: input.rate,
    investedAmount: input.investedAmount,
    appliedAt,
    maturityDate,
    isTaxExempt,
    isEmergencyFund,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
}

async function safeSyncMacro(appliedAt: string): Promise<string | undefined> {
  try {
    const syncRes = await syncMacroRates({ force: false, startDate: appliedAt });
    if (syncRes.stale || syncRes.error) {
      return "Título salvo! As taxas do Banco Central estão temporariamente indisponíveis e serão atualizadas depois.";
    }
  } catch {
    return "Título salvo! Não foi possível consultar as taxas do Banco Central no momento.";
  }
  return undefined;
}

export async function createFixedIncomeAsset(
  input: FixedIncomeInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = validateFixedIncomeInput(input);
    if (parsed.error) {
      return { ok: false, error: parsed.error };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { data: inserted, error: insertError } = await supabase
      .from("fixed_income_assets")
      .insert({
        user_id: user.id,
        name: parsed.name,
        issuer: parsed.issuer ?? "",
        indexer: parsed.indexer,
        rate: parsed.rate,
        invested_amount: parsed.investedAmount,
        applied_at: parsed.appliedAt,
        maturity_at: parsed.maturityDate,
        is_tax_exempt: parsed.isTaxExempt,
        is_emergency_fund: parsed.isEmergencyFund,
        notes: parsed.notes,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      return {
        ok: false,
        error: reportDbError(
          "insert-fixed-income",
          insertError,
          "Não foi possível salvar o título de Renda Fixa.",
        ),
      };
    }

    const warning = await safeSyncMacro(parsed.appliedAt);
    revalidatePortfolioPages();
    return { ok: true, data: { id: inserted.id }, ...(warning ? { warning } : {}) };
  } catch {
    return { ok: false, error: "Erro inesperado ao cadastrar Renda Fixa." };
  }
}

export async function updateFixedIncomeAsset(
  id: string,
  input: FixedIncomeInput,
): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Título inválido." };
    }

    const parsed = validateFixedIncomeInput(input);
    if (parsed.error) {
      return { ok: false, error: parsed.error };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: updateError } = await supabase
      .from("fixed_income_assets")
      .update({
        name: parsed.name,
        issuer: parsed.issuer ?? "",
        indexer: parsed.indexer,
        rate: parsed.rate,
        invested_amount: parsed.investedAmount,
        applied_at: parsed.appliedAt,
        maturity_at: parsed.maturityDate,
        is_tax_exempt: parsed.isTaxExempt,
        is_emergency_fund: parsed.isEmergencyFund,
        notes: parsed.notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      return {
        ok: false,
        error: reportDbError(
          "update-fixed-income",
          updateError,
          "Não foi possível atualizar o título de Renda Fixa.",
        ),
      };
    }

    const warning = await safeSyncMacro(parsed.appliedAt);
    revalidatePortfolioPages();
    return { ok: true, ...(warning ? { warning } : {}) };
  } catch {
    return { ok: false, error: "Erro inesperado ao atualizar Renda Fixa." };
  }
}

export async function redeemFixedIncomeAsset(
  id: string,
  input: { redeemedAmount: number; redeemedAt: string },
): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Título inválido." };
    }
    if (!isPositiveFinite(input.redeemedAmount)) {
      return { ok: false, error: "Informe um valor de resgate maior que zero." };
    }
    const redeemedAt = normalizeIsoDateOnly(input.redeemedAt);
    if (!redeemedAt) {
      return { ok: false, error: "Informe uma data de resgate válida." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: updateError } = await supabase
      .from("fixed_income_assets")
      .update({
        status: "redeemed",
        redeemed_amount: input.redeemedAmount,
        redeemed_at: redeemedAt,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      return {
        ok: false,
        error: reportDbError("redeem-fixed-income", updateError, "Não foi possível registrar o resgate."),
      };
    }

    revalidatePortfolioPages();
    return { ok: true };
  } catch {
    return { ok: false, error: "Erro inesperado ao resgatar o título." };
  }
}

export async function deleteFixedIncomeAsset(id: string): Promise<ActionResult> {
  try {
    if (!id || !id.trim()) {
      return { ok: false, error: "Título inválido." };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Sessão expirada. Faça login novamente." };
    }

    const { error: deleteError } = await supabase
      .from("fixed_income_assets")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) {
      return {
        ok: false,
        error: reportDbError(
          "delete-fixed-income",
          deleteError,
          "Não foi possível excluir o título de Renda Fixa.",
        ),
      };
    }

    revalidatePortfolioPages();
    return { ok: true };
  } catch {
    return { ok: false, error: "Erro inesperado ao excluir Renda Fixa." };
  }
}
