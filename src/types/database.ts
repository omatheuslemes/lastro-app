/**
 * Tipos do banco de dados do Lastro (Supabase / PostgreSQL).
 *
 * Convenções:
 *  - `numeric` do Postgres chega como `number` via PostgREST (JSON).
 *  - `timestamptz` => string ISO 8601; `date` => string `YYYY-MM-DD`.
 *  - `uuid` => string.
 */

// ---------------------------------------------------------------------------
// Enums / uniões de domínio
// ---------------------------------------------------------------------------

export type ThemePreference = "system" | "light" | "dark";

export type AssetClass =
  | "acao_br"
  | "fii"
  | "etf_br"
  | "bdr"
  | "stock_us"
  | "etf_us"
  | "cripto";

export type Currency = "BRL" | "USD";

export type QuoteProvider = "yahoo" | "binance" | "coingecko" | "awesomeapi";

export type TransactionType = "buy" | "sell";

export type FixedIncomeType =
  | "cdb"
  | "lci"
  | "lca"
  | "tesouro_selic"
  | "tesouro_ipca"
  | "tesouro_prefixado"
  | "debenture"
  | "outro";

export type FixedIncomeIndexer = "prefixado" | "cdi" | "ipca" | "selic";

export type FixedIncomeStatus = "active" | "redeemed";

export type DividendType = "dividendo" | "jcp" | "rendimento";

/**
 * Códigos oficiais das séries SGS do Banco Central:
 * - 12: CDI diário (% a.d.)
 * - 11: Selic diária (% a.d.)
 * - 433: IPCA mensal (% a.m.)
 * - 432: Meta Selic (% a.a.)
 */
export type BcbSeriesCode = 12 | 11 | 433 | 432;

// ---------------------------------------------------------------------------
// Tabelas
// ---------------------------------------------------------------------------

/** Cache global de cotações de mercado (compartilhado entre usuários). */
export interface QuotesCache {
  symbol: string;
  provider: QuoteProvider | (string & {});
  currency: Currency;
  price: number;
  previous_close: number | null;
  change_amount: number | null;
  change_percent: number | null;
  market_state: string | null;
  updated_at: string;
}

export type QuoteCacheRow = QuotesCache;

/** Cache global de séries macroeconômicas do BCB (SGS). */
export interface MacroRatesCache {
  series_code: BcbSeriesCode | number | string;
  ref_date: string;
  rate_value: number;
  updated_at: string;
}

export type MacroRateCacheRow = MacroRatesCache;

/** Preferências e controle por usuário (1 linha por usuário). */
export interface UserSettings {
  user_id: string;
  theme: ThemePreference;
  hide_balances: boolean;
  last_manual_sync: string | null;
  created_at: string;
  updated_at: string;
}

/** Ativo de renda variável (ações, FIIs, ETFs, BDRs, stocks, cripto). */
export interface VariableAsset {
  id: string;
  user_id: string;
  ticker: string;
  quote_symbol: string;
  name: string | null;
  asset_class: AssetClass;
  currency: Currency;
  quantity: number;
  average_price: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Lançamentos de compra/venda de ativos variáveis. */
export interface Transaction {
  id: string;
  user_id: string;
  asset_id: string;
  type: TransactionType;
  quantity: number;
  price: number;
  fees: number;
  traded_at: string;
  notes: string | null;
  created_at: string;
}

/** Ativo de renda fixa. */
export interface FixedIncomeAsset {
  id: string;
  user_id: string;
  name: string;
  issuer: string | null;
  type: FixedIncomeType;
  indexer: FixedIncomeIndexer;
  /** Taxa contratada (ex.: 12.5 = 12,5% a.a. ou 110 = 110% do CDI). */
  rate: number;
  invested_amount: number;
  applied_at: string;
  maturity_date: string | null;
  status: FixedIncomeStatus;
  redeemed_at: string | null;
  redeemed_amount: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Proventos recebidos (dividendos, JCP, rendimentos de FII). */
export interface Dividend {
  id: string;
  user_id: string;
  asset_id: string;
  type: DividendType;
  amount: number;
  quantity: number | null;
  ex_date: string | null;
  paid_at: string;
  notes: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Helpers de Insert/Update + mapa `Database` (compatível com supabase-js)
// ---------------------------------------------------------------------------

type GeneratedKeys = "id" | "created_at" | "updated_at";

type NullableKeys<T> = { [K in keyof T]: null extends T[K] ? K : never }[keyof T];

type Optionalize<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/**
 * Payload de INSERT: colunas geradas pelo banco (id, timestamps), colunas
 * anuláveis e colunas com DEFAULT (`Opt`) são opcionais.
 */
export type Insert<T, Opt extends keyof T = never> = Optionalize<
  T,
  Extract<keyof T, GeneratedKeys> | NullableKeys<T> | Opt
>;

export type Update<T> = Partial<T>;

// `Simplify` converte interfaces em tipos "anônimos": o supabase-js exige que
// Row seja atribuível a Record<string, unknown>, o que interfaces não são.
type Simplify<T> = { [K in keyof T]: T[K] };

type TableDef<Row, Opt extends keyof Row = never> = {
  Row: Simplify<Row>;
  Insert: Simplify<Insert<Row, Opt>>;
  Update: Simplify<Update<Row>>;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      quotes_cache: TableDef<QuotesCache>;
      macro_rates_cache: TableDef<MacroRatesCache>;
      user_settings: TableDef<UserSettings, "theme" | "hide_balances">;
      variable_assets: TableDef<VariableAsset, "currency" | "quantity" | "average_price">;
      transactions: TableDef<Transaction, "fees">;
      fixed_income_assets: TableDef<FixedIncomeAsset, "status">;
      dividends: TableDef<Dividend>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
