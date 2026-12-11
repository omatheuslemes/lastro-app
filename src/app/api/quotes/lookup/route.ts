import { NextResponse, type NextRequest } from "next/server";

import { lookupQuote } from "@/lib/market/quote-service";
import { createClient } from "@/lib/supabase/server";
import type { AssetClass } from "@/types/database";

export const runtime = "nodejs";

const VALID_ASSET_CLASSES = new Set<AssetClass>([
  "acao_br",
  "fii",
  "etf_br",
  "bdr",
  "stock_us",
  "etf_us",
  "cripto",
]);

const TICKER_PATTERN = /^[A-Za-z0-9._/-]{1,24}$/;

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = request.nextUrl;
    const rawTicker = (searchParams.get("ticker") ?? "").trim();
    const rawAssetClass = (searchParams.get("assetClass") ?? "").trim() as AssetClass;
    const rawForce = searchParams.get("force");

    if (!rawTicker || !TICKER_PATTERN.test(rawTicker)) {
      return NextResponse.json(
        { error: "Informe um 'ticker' válido." },
        { status: 400 },
      );
    }

    if (!VALID_ASSET_CLASSES.has(rawAssetClass)) {
      return NextResponse.json(
        { error: "Informe um 'assetClass' válido." },
        { status: 400 },
      );
    }

    if (rawForce !== null && rawForce !== "true" && rawForce !== "false" && rawForce !== "1" && rawForce !== "0") {
      return NextResponse.json(
        { error: "Parâmetro 'force' deve ser booleano ('true' ou 'false')." },
        { status: 400 },
      );
    }

    const force = rawForce === null ? true : rawForce === "true" || rawForce === "1";

    const result = await lookupQuote({
      ticker: rawTicker,
      assetClass: rawAssetClass,
      force,
    });

    if (!result.quote) {
      return NextResponse.json(
        {
          error: "Ativo não encontrado nos provedores de mercado.",
          ...result,
        },
        { status: 404 },
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível consultar a cotação no momento." },
      { status: 500 },
    );
  }
}
