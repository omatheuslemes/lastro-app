import { NextResponse, type NextRequest } from "next/server";

import {
  parseDividendNotes,
  stripDividendMetaEnvelope,
} from "@/lib/dividends/dividend-meta";
import { DIVIDEND_TYPE_LABELS } from "@/lib/dividends/types";
import { buildCsv, csvDate, csvNumber, type CsvCell } from "@/lib/export/csv";
import { getPortfolioSnapshot } from "@/lib/portfolio/portfolio-service";
import {
  ASSET_CLASS_META,
  FIXED_INCOME_TYPE_LABELS,
  formatFixedIncomeRate,
  getTodayIsoSaoPaulo,
} from "@/lib/portfolio/types";
import { createClient } from "@/lib/supabase/server";
import type {
  Dividend,
  FixedIncomeAsset,
  Transaction,
  VariableAsset,
} from "@/types/database";

export const runtime = "nodejs";

export type ExportDataset = "portfolio" | "transactions" | "dividends";

const VALID_DATASETS = new Set<string>(["portfolio", "transactions", "dividends"]);

function safeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

async function buildPortfolioCsv(userId: string): Promise<string> {
  const snapshot = await getPortfolioSnapshot(userId);

  const headers = [
    "Tipo",
    "Classe",
    "Ticker/Nome",
    "Emissor/Moeda",
    "Quantidade",
    "Preco_Medio_ou_Aplicado",
    "Cotacao_ou_Taxa",
    "Valor_Atual_BRL",
    "Resultado_BRL",
    "Resultado_Pct",
  ] as const;

  const rows: CsvCell[][] = [];

  for (const group of snapshot.groups) {
    if (group.kind === "variable") {
      for (const item of group.items) {
        const omitBrlConversion = item.currency === "USD" && snapshot.missingFxRate;

        rows.push([
          "Renda Variável",
          ASSET_CLASS_META[item.assetClass].label,
          item.ticker,
          item.currency,
          csvNumber(item.quantity, { minDecimals: 0, maxDecimals: 8 }),
          csvNumber(item.averagePrice, { minDecimals: 2, maxDecimals: 6 }),
          item.currentPrice !== null
            ? csvNumber(item.currentPrice, { minDecimals: 2, maxDecimals: 6 })
            : "",
          omitBrlConversion
            ? ""
            : csvNumber(item.currentValueBrl, { minDecimals: 2, maxDecimals: 2 }),
          omitBrlConversion
            ? ""
            : csvNumber(item.gainBrl, { minDecimals: 2, maxDecimals: 2 }),
          csvNumber(item.gainPercent, { minDecimals: 2, maxDecimals: 2 }),
        ]);
      }
    } else {
      for (const item of group.items) {
        rows.push([
          "Renda Fixa",
          FIXED_INCOME_TYPE_LABELS[item.type],
          item.name,
          item.issuer ? `${item.issuer} (BRL)` : "BRL",
          "",
          csvNumber(item.investedAmount, { minDecimals: 2, maxDecimals: 2 }),
          formatFixedIncomeRate(item.indexer, item.rate),
          csvNumber(item.grossBalance, { minDecimals: 2, maxDecimals: 2 }),
          csvNumber(item.totalGain, { minDecimals: 2, maxDecimals: 2 }),
          csvNumber(item.totalGainPercent, { minDecimals: 2, maxDecimals: 2 }),
        ]);
      }
    }
  }

  return buildCsv(headers, rows);
}

async function buildTransactionsCsv(userId: string): Promise<string> {
  const supabase = await createClient();

  const [txRes, variableAssetsRes, fixedAssetsRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, asset_id, type, quantity, price, fees, traded_at, notes, created_at")
      .eq("user_id", userId)
      .order("traded_at", { ascending: false }),
    supabase
      .from("variable_assets")
      .select("id, ticker, name, asset_class, currency")
      .eq("user_id", userId),
    supabase
      .from("fixed_income_assets")
      .select(
        "id, name, issuer, type, indexer, rate, invested_amount, applied_at, status, redeemed_at, redeemed_amount, notes, created_at, updated_at",
      )
      .eq("user_id", userId)
      .order("applied_at", { ascending: false }),
  ]);

  if (txRes.error || variableAssetsRes.error || fixedAssetsRes.error) {
    throw new Error("Falha ao consultar histórico de movimentações.");
  }

  const transactions = (txRes.data ?? []) as Pick<
    Transaction,
    | "id"
    | "asset_id"
    | "type"
    | "quantity"
    | "price"
    | "fees"
    | "traded_at"
    | "notes"
    | "created_at"
  >[];

  const variableAssets = (variableAssetsRes.data ?? []) as Pick<
    VariableAsset,
    "id" | "ticker" | "name" | "asset_class" | "currency"
  >[];

  const fixedAssets = (fixedAssetsRes.data ?? []) as Pick<
    FixedIncomeAsset,
    | "id"
    | "name"
    | "issuer"
    | "type"
    | "indexer"
    | "rate"
    | "invested_amount"
    | "applied_at"
    | "status"
    | "redeemed_at"
    | "redeemed_amount"
    | "notes"
    | "created_at"
    | "updated_at"
  >[];

  const assetsById = new Map<string, (typeof variableAssets)[number]>();
  for (const asset of variableAssets) {
    assetsById.set(asset.id, asset);
  }

  const headers = [
    "Data",
    "Tipo",
    "Operacao",
    "Classe",
    "Ticker/Nome",
    "Emissor",
    "Moeda",
    "Quantidade",
    "Preco_Unitario",
    "Taxas",
    "Valor_Total",
    "Observacoes",
  ] as const;

  interface SortableMovement {
    date: string;
    priority: number;
    sortTimestamp: string;
    row: CsvCell[];
  }

  const movements: SortableMovement[] = [];

  for (const tx of transactions) {
    const asset = assetsById.get(tx.asset_id);
    const date = csvDate(tx.traded_at) || csvDate(tx.created_at);
    const quantity = Math.max(0, safeFinite(tx.quantity, 0));
    const price = Math.max(0, safeFinite(tx.price, 0));
    const fees = Math.max(0, safeFinite(tx.fees, 0));
    const subtotal = quantity * price;
    const totalValue =
      tx.type === "buy" ? subtotal + fees : Math.max(0, subtotal - fees);

    movements.push({
      date,
      priority: 1,
      sortTimestamp: tx.traded_at || tx.created_at,
      row: [
        date,
        "Renda Variável",
        tx.type === "buy" ? "Compra" : "Venda",
        asset ? ASSET_CLASS_META[asset.asset_class].label : "Renda Variável",
        asset?.ticker ?? "ATIVO",
        "",
        asset?.currency ?? "BRL",
        csvNumber(quantity, { minDecimals: 0, maxDecimals: 8 }),
        csvNumber(price, { minDecimals: 2, maxDecimals: 6 }),
        csvNumber(fees, { minDecimals: 2, maxDecimals: 2 }),
        csvNumber(totalValue, { minDecimals: 2, maxDecimals: 2 }),
        tx.notes?.trim() ?? "",
      ],
    });
  }

  for (const fi of fixedAssets) {
    const appliedDate = csvDate(fi.applied_at) || csvDate(fi.created_at);
    const investedAmount = Math.max(0, safeFinite(fi.invested_amount, 0));
    const rate = safeFinite(fi.rate, 0);
    const rateLabel = formatFixedIncomeRate(fi.indexer, rate);
    const cleanNotes = fi.notes?.trim() ?? "";
    const combinedNotes = cleanNotes ? `${rateLabel} · ${cleanNotes}` : rateLabel;
    const classLabel = FIXED_INCOME_TYPE_LABELS[fi.type];

    movements.push({
      date: appliedDate,
      priority: 0,
      sortTimestamp: fi.created_at,
      row: [
        appliedDate,
        "Renda Fixa",
        "Aporte",
        classLabel,
        fi.name,
        fi.issuer?.trim() ?? "",
        "BRL",
        "",
        "",
        csvNumber(0, { minDecimals: 2, maxDecimals: 2 }),
        csvNumber(investedAmount, { minDecimals: 2, maxDecimals: 2 }),
        combinedNotes,
      ],
    });

    if (
      fi.status === "redeemed" ||
      fi.redeemed_at !== null ||
      fi.redeemed_amount !== null
    ) {
      const redeemedDate =
        csvDate(fi.redeemed_at) || csvDate(fi.updated_at) || appliedDate;
      const redeemedAmount =
        fi.redeemed_amount !== null && fi.redeemed_amount !== undefined
          ? Math.max(0, safeFinite(fi.redeemed_amount, investedAmount))
          : investedAmount;

      movements.push({
        date: redeemedDate,
        priority: 2,
        sortTimestamp: fi.updated_at || fi.created_at,
        row: [
          redeemedDate,
          "Renda Fixa",
          "Resgate",
          classLabel,
          fi.name,
          fi.issuer?.trim() ?? "",
          "BRL",
          "",
          "",
          csvNumber(0, { minDecimals: 2, maxDecimals: 2 }),
          csvNumber(redeemedAmount, { minDecimals: 2, maxDecimals: 2 }),
          combinedNotes,
        ],
      });
    }
  }

  movements.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.sortTimestamp.localeCompare(a.sortTimestamp);
  });

  return buildCsv(
    headers,
    movements.map((item) => item.row),
  );
}

async function buildDividendsCsv(userId: string): Promise<string> {
  const supabase = await createClient();

  const [dividendsRes, assetsRes] = await Promise.all([
    supabase
      .from("dividends")
      .select("id, asset_id, type, amount, quantity, ex_date, paid_at, notes, created_at")
      .eq("user_id", userId)
      .order("paid_at", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("variable_assets")
      .select("id, ticker, asset_class, currency")
      .eq("user_id", userId),
  ]);

  if (dividendsRes.error || assetsRes.error) {
    throw new Error("Falha ao consultar histórico de proventos.");
  }

  const rawDividends = (dividendsRes.data ?? []) as Pick<
    Dividend,
    | "id"
    | "asset_id"
    | "type"
    | "amount"
    | "quantity"
    | "ex_date"
    | "paid_at"
    | "notes"
    | "created_at"
  >[];

  const assets = (assetsRes.data ?? []) as Pick<
    VariableAsset,
    "id" | "ticker" | "asset_class" | "currency"
  >[];

  const assetsById = new Map<string, (typeof assets)[number]>();
  for (const asset of assets) {
    assetsById.set(asset.id, asset);
  }

  const headers = [
    "Data_Pagamento",
    "Data_Ex",
    "Ticker",
    "Tipo",
    "Origem",
    "Moeda",
    "Quantidade_Data_Ex",
    "Valor_Por_Cota",
    "Valor_Liquido_Total",
    "Observacoes",
  ] as const;

  interface ConfirmedDividendRow {
    paymentDate: string;
    createdAt: string;
    row: CsvCell[];
  }

  const confirmedRows: ConfirmedDividendRow[] = [];

  for (const row of rawDividends) {
    const asset = assetsById.get(row.asset_id);
    const fallbackCurrency = asset?.currency ?? "BRL";
    const meta = parseDividendNotes(
      row.notes,
      row.type,
      fallbackCurrency,
      asset?.asset_class,
    );

    if (meta.status !== "confirmed") {
      continue;
    }

    const paymentDate = csvDate(row.paid_at) || csvDate(row.created_at);
    const exDate = csvDate(row.ex_date);
    const quantityAtEx =
      row.quantity !== null && row.quantity !== undefined
        ? safeFinite(row.quantity, 0)
        : 0;
    const totalNetAmount = Math.max(0, safeFinite(row.amount, 0));
    const cleanObservacoes = stripDividendMetaEnvelope(meta.userNotes) ?? "";

    confirmedRows.push({
      paymentDate,
      createdAt: row.created_at,
      row: [
        paymentDate,
        exDate,
        asset?.ticker ?? "ATIVO",
        DIVIDEND_TYPE_LABELS[meta.displayType],
        meta.source === "auto" ? "Automático" : "Manual",
        meta.currency,
        quantityAtEx > 0
          ? csvNumber(quantityAtEx, { minDecimals: 0, maxDecimals: 8 })
          : "",
        meta.amountPerUnit !== null && meta.amountPerUnit > 0
          ? csvNumber(meta.amountPerUnit, { minDecimals: 2, maxDecimals: 6 })
          : "",
        csvNumber(totalNetAmount, { minDecimals: 2, maxDecimals: 2 }),
        cleanObservacoes,
      ],
    });
  }

  confirmedRows.sort((a, b) => {
    const dateCmp = b.paymentDate.localeCompare(a.paymentDate);
    return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
  });

  return buildCsv(
    headers,
    confirmedRows.map((item) => item.row),
  );
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Não autenticado." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const rawDataset = request.nextUrl.searchParams.get("dataset")?.trim() ?? "";
    if (!VALID_DATASETS.has(rawDataset)) {
      return NextResponse.json(
        {
          error:
            "Parâmetro 'dataset' inválido. Use 'portfolio', 'transactions' ou 'dividends'.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const dataset = rawDataset as ExportDataset;
    let csvContent: string;

    switch (dataset) {
      case "portfolio":
        csvContent = await buildPortfolioCsv(user.id);
        break;
      case "transactions":
        csvContent = await buildTransactionsCsv(user.id);
        break;
      case "dividends":
        csvContent = await buildDividendsCsv(user.id);
        break;
    }

    const todayIso = getTodayIsoSaoPaulo();
    const filename = `lastro-${dataset}-${todayIso}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível gerar o arquivo CSV no momento." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
