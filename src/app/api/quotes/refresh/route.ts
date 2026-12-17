import { NextResponse, type NextRequest } from "next/server";

import { refreshQuotes } from "@/lib/market/quote-service";
import { FX_USDBRL_SYMBOL, normalizeAssetSymbol } from "@/lib/market/symbols";
import { createClient } from "@/lib/supabase/server";
import type { AssetClass } from "@/types/database";

export const runtime = "nodejs";

const MANUAL_SYNC_COOLDOWN_MS = 60_000;
const MAX_SYMBOLS_PER_REQUEST = 100;
const QUOTE_SYMBOL_PATTERN = /^[A-Za-z0-9.=_-]{1,24}$/;

interface RefreshRequestBody {
  symbols?: unknown;
  force?: unknown;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    let body: RefreshRequestBody = {};
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        const parsed: unknown = JSON.parse(rawText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
        }
        body = parsed as RefreshRequestBody;
      } catch {
        return NextResponse.json({ error: "JSON malformado." }, { status: 400 });
      }
    }

    if (body.force !== undefined && typeof body.force !== "boolean") {
      return NextResponse.json(
        { error: "O campo 'force' deve ser booleano." },
        { status: 400 },
      );
    }
    const force = body.force === true;

    let explicitSymbols: string[] | null = null;
    if (body.symbols !== undefined) {
      if (!Array.isArray(body.symbols) || body.symbols.length > MAX_SYMBOLS_PER_REQUEST) {
        return NextResponse.json(
          { error: `'symbols' deve ser uma lista com até ${MAX_SYMBOLS_PER_REQUEST} ativos.` },
          { status: 400 },
        );
      }

      const validated: string[] = [];
      for (const item of body.symbols) {
        if (typeof item !== "string") {
          return NextResponse.json({ error: "Todos os itens de 'symbols' devem ser texto." }, { status: 400 });
        }
        const trimmed = item.trim().toUpperCase();
        if (!QUOTE_SYMBOL_PATTERN.test(trimmed)) {
          return NextResponse.json({ error: `Símbolo inválido: '${trimmed}'.` }, { status: 400 });
        }
        validated.push(trimmed);
      }
      explicitSymbols = Array.from(new Set(validated));
    }

    // Cooldown de 60 segundos para atualizações manuais forçadas.
    if (force) {
      const { data: settings } = await supabase
        .from("user_settings")
        .select("last_manual_sync")
        .eq("user_id", user.id)
        .maybeSingle();

      if (settings?.last_manual_sync) {
        const lastSyncMs = Date.parse(settings.last_manual_sync);
        const elapsedMs = Date.now() - lastSyncMs;
        if (!Number.isNaN(lastSyncMs) && elapsedMs < MANUAL_SYNC_COOLDOWN_MS) {
          const cooldownRemainingSeconds = Math.max(
            1,
            Math.ceil((MANUAL_SYNC_COOLDOWN_MS - elapsedMs) / 1000),
          );
          return NextResponse.json(
            {
              error: "Aguarde alguns segundos antes de atualizar novamente.",
              cooldownRemainingSeconds,
            },
            {
              status: 429,
              headers: { "Retry-After": String(cooldownRemainingSeconds) },
            },
          );
        }
      }
    }

    let targetSymbols: string[];
    if (explicitSymbols !== null) {
      targetSymbols = explicitSymbols;
    } else {
      const [assetsRes, planItemsRes] = await Promise.all([
        supabase
          .from("variable_assets")
          .select("quote_symbol, currency, quantity")
          .eq("user_id", user.id)
          .gt("quantity", 0),
        supabase
          .from("portfolio_plan_items")
          .select("ticker, asset_class")
          .eq("user_id", user.id),
      ]);

      if (assetsRes.error) {
        return NextResponse.json(
          { error: "Não foi possível carregar os ativos da carteira." },
          { status: 500 },
        );
      }

      const symbolSet = new Set<string>();
      let hasUsdAsset = false;

      for (const asset of assetsRes.data ?? []) {
        if (asset.quote_symbol) {
          symbolSet.add(asset.quote_symbol.trim().toUpperCase());
        }
        if (asset.currency === "USD") {
          hasUsdAsset = true;
        }
      }

      for (const planItem of planItemsRes.data ?? []) {
        if (!planItem.ticker || !planItem.asset_class) continue;
        try {
          const normalized = normalizeAssetSymbol(
            planItem.ticker,
            planItem.asset_class as AssetClass,
          );
          symbolSet.add(normalized.quoteSymbol);
          if (normalized.currency === "USD") {
            hasUsdAsset = true;
          }
        } catch {
          // Ignora ticker malformado no plano para não bloquear os demais.
        }
      }

      if (hasUsdAsset) {
        symbolSet.add(FX_USDBRL_SYMBOL);
      }

      targetSymbols = Array.from(symbolSet);
    }

    const result = await refreshQuotes({
      symbols: targetSymbols,
      force,
    });

    let lastManualSync: string | null = null;
    if (force) {
      lastManualSync = new Date().toISOString();
      await supabase
        .from("user_settings")
        .upsert(
          {
            user_id: user.id,
            last_manual_sync: lastManualSync,
            updated_at: lastManualSync,
          },
          { onConflict: "user_id" },
        );
    }

    return NextResponse.json(
      {
        ...result,
        ...(lastManualSync ? { lastManualSync } : {}),
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Não foi possível atualizar as cotações no momento." },
      { status: 500 },
    );
  }
}
