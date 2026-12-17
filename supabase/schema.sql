-- =============================================================================
-- Lastro — Schema oficial do banco de dados (Supabase / PostgreSQL)
-- =============================================================================
-- Execute este script inteiro no SQL Editor do Supabase. Ele é IDEMPOTENTE:
-- pode ser reexecutado sem erro nem perda de dados.
--
-- Fidelidade: nomes de tabelas, colunas, nullability, tipos ENUM, triggers e
-- privilégios (GRANT + RLS) espelham 100% o schema real do banco e
-- `src/types/database.ts`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 0. Tipos ENUM de domínio (idempotentes)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'theme_preference') THEN
    CREATE TYPE public.theme_preference AS ENUM ('system', 'light', 'dark');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'asset_class') THEN
    CREATE TYPE public.asset_class AS ENUM ('acao_br', 'fii', 'etf_br', 'bdr', 'stock_us', 'etf_us', 'cripto');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'currency_code') THEN
    CREATE TYPE public.currency_code AS ENUM ('BRL', 'USD');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'transaction_type') THEN
    CREATE TYPE public.transaction_type AS ENUM ('buy', 'sell');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'fixed_income_indexer') THEN
    CREATE TYPE public.fixed_income_indexer AS ENUM ('cdi', 'ipca', 'prefixado', 'selic');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'fixed_income_status') THEN
    CREATE TYPE public.fixed_income_status AS ENUM ('active', 'redeemed');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'dividend_type') THEN
    CREATE TYPE public.dividend_type AS ENUM ('dividendo', 'jcp', 'rendimento_fii', 'bonificacao', 'outro');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'dividend_status') THEN
    CREATE TYPE public.dividend_status AS ENUM ('pending_confirmation', 'confirmed', 'dismissed');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'dividend_source') THEN
    CREATE TYPE public.dividend_source AS ENUM ('auto', 'manual');
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- Função utilitária: updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. Caches globais (somente leitura para usuários; escrita via service_role)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quotes_cache (
  symbol          text PRIMARY KEY,
  provider        text NOT NULL,
  currency        public.currency_code NOT NULL DEFAULT 'BRL',
  price           numeric NOT NULL,
  previous_close  numeric,
  change_amount   numeric DEFAULT 0,
  change_percent  numeric DEFAULT 0,
  market_state    text,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_rates_cache (
  series_code  integer NOT NULL,
  ref_date     date NOT NULL,
  rate_value   numeric NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_code, ref_date)
);

-- -----------------------------------------------------------------------------
-- 2. Configurações do usuário (1 linha por usuário)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id                  uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  theme                    public.theme_preference NOT NULL DEFAULT 'system',
  hide_balances            boolean NOT NULL DEFAULT false,
  last_manual_sync         timestamptz,
  allocation_preset        text CHECK (
    allocation_preset IS NULL
    OR allocation_preset IN ('all_weather', 'renda_br', 'crescimento_global', 'custom')
  ),
  allocation_targets       jsonb,
  monthly_income_goal      numeric CHECK (monthly_income_goal IS NULL OR monthly_income_goal > 0),
  strategy_mode            text NOT NULL DEFAULT 'classes' CHECK (strategy_mode IN ('classes', 'assets')),
  patrimony_goal_brl       numeric CHECK (patrimony_goal_brl IS NULL OR patrimony_goal_brl > 0),
  monthly_contribution_brl numeric CHECK (monthly_contribution_brl IS NULL OR monthly_contribution_brl > 0),
  cash_carryover_brl       numeric NOT NULL DEFAULT 0 CHECK (cash_carryover_brl >= 0),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS allocation_preset text,
  ADD COLUMN IF NOT EXISTS allocation_targets jsonb,
  ADD COLUMN IF NOT EXISTS monthly_income_goal numeric CHECK (monthly_income_goal IS NULL OR monthly_income_goal > 0),
  ADD COLUMN IF NOT EXISTS strategy_mode text NOT NULL DEFAULT 'classes' CHECK (strategy_mode IN ('classes', 'assets')),
  ADD COLUMN IF NOT EXISTS patrimony_goal_brl numeric CHECK (patrimony_goal_brl IS NULL OR patrimony_goal_brl > 0),
  ADD COLUMN IF NOT EXISTS monthly_contribution_brl numeric CHECK (monthly_contribution_brl IS NULL OR monthly_contribution_brl > 0),
  ADD COLUMN IF NOT EXISTS cash_carryover_brl numeric NOT NULL DEFAULT 0 CHECK (cash_carryover_brl >= 0);

-- -----------------------------------------------------------------------------
-- 3. Renda variável
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.variable_assets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  ticker          text NOT NULL,
  quote_symbol    text NOT NULL,
  name            text,
  asset_class     public.asset_class NOT NULL,
  currency        public.currency_code NOT NULL DEFAULT 'BRL',
  quantity        numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  average_price   numeric NOT NULL DEFAULT 0 CHECK (average_price >= 0),
  total_invested  numeric NOT NULL DEFAULT 0 CHECK (total_invested >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT variable_assets_user_ticker_key UNIQUE (user_id, ticker)
);

CREATE INDEX IF NOT EXISTS variable_assets_user_id_idx ON public.variable_assets (user_id);
CREATE INDEX IF NOT EXISTS variable_assets_quote_symbol_idx ON public.variable_assets (quote_symbol);

CREATE TABLE IF NOT EXISTS public.transactions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  asset_id     uuid NOT NULL REFERENCES public.variable_assets (id) ON DELETE CASCADE,
  type         public.transaction_type NOT NULL,
  quantity     numeric NOT NULL CHECK (quantity > 0),
  unit_price   numeric NOT NULL CHECK (unit_price > 0),
  fees         numeric NOT NULL DEFAULT 0 CHECK (fees >= 0),
  executed_at  timestamptz NOT NULL DEFAULT now(),
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transactions_user_id_idx ON public.transactions (user_id);
CREATE INDEX IF NOT EXISTS transactions_asset_executed_idx
  ON public.transactions (asset_id, executed_at, created_at);

-- -----------------------------------------------------------------------------
-- 4. Renda fixa
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fixed_income_assets (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name             text NOT NULL,
  issuer           text NOT NULL DEFAULT '',
  indexer          public.fixed_income_indexer NOT NULL,
  rate             numeric NOT NULL CHECK (rate >= 0),
  invested_amount  numeric NOT NULL CHECK (invested_amount > 0),
  applied_at         date NOT NULL,
  maturity_at        date,
  is_tax_exempt      boolean NOT NULL DEFAULT false,
  is_emergency_fund  boolean NOT NULL DEFAULT false,
  status             public.fixed_income_status NOT NULL DEFAULT 'active',
  redeemed_amount    numeric CHECK (redeemed_amount IS NULL OR redeemed_amount >= 0),
  redeemed_at        date,
  notes              text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fixed_income_assets
  ADD COLUMN IF NOT EXISTS is_tax_exempt boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_emergency_fund boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS fixed_income_assets_user_id_idx ON public.fixed_income_assets (user_id);
CREATE INDEX IF NOT EXISTS fixed_income_assets_user_status_idx
  ON public.fixed_income_assets (user_id, status);

-- -----------------------------------------------------------------------------
-- 5. Proventos
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dividends (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  asset_id          uuid REFERENCES public.variable_assets (id) ON DELETE SET NULL,
  ticker            text NOT NULL,
  dividend_type     public.dividend_type NOT NULL DEFAULT 'dividendo',
  status            public.dividend_status NOT NULL DEFAULT 'confirmed',
  ex_date           date,
  payment_date      date NOT NULL,
  quantity_at_ex    numeric CHECK (quantity_at_ex IS NULL OR quantity_at_ex >= 0),
  amount_per_unit   numeric CHECK (amount_per_unit IS NULL OR amount_per_unit >= 0),
  total_net_amount  numeric NOT NULL CHECK (total_net_amount >= 0),
  currency          public.currency_code NOT NULL DEFAULT 'BRL',
  source            public.dividend_source NOT NULL DEFAULT 'manual',
  external_key      text,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dividends_user_id_idx ON public.dividends (user_id);
CREATE INDEX IF NOT EXISTS dividends_user_payment_idx ON public.dividends (user_id, payment_date DESC);

-- -----------------------------------------------------------------------------
-- 5b. Trilha por Ativo (Carteira-Alvo com Fases)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.portfolio_plan_items (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  ticker                text NOT NULL,
  asset_class           public.asset_class NOT NULL DEFAULT 'fii',
  macro_group           text NOT NULL DEFAULT 'outros' CHECK (macro_group IN ('papel', 'tijolo', 'outros')),
  subsegment            text,
  target_weight         numeric NOT NULL CHECK (target_weight >= 0 AND target_weight <= 100),
  unlock_patrimony_brl  numeric NOT NULL DEFAULT 0 CHECK (unlock_patrimony_brl >= 0),
  phase_number          integer NOT NULL DEFAULT 1 CHECK (phase_number >= 1),
  vp_per_share          numeric CHECK (vp_per_share IS NULL OR vp_per_share > 0),
  max_pvp               numeric CHECK (max_pvp IS NULL OR max_pvp > 0),
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'alert')),
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_plan_items_user_ticker_key UNIQUE (user_id, ticker)
);

CREATE INDEX IF NOT EXISTS portfolio_plan_items_user_id_idx
  ON public.portfolio_plan_items (user_id);
CREATE INDEX IF NOT EXISTS portfolio_plan_items_user_phase_idx
  ON public.portfolio_plan_items (user_id, phase_number, unlock_patrimony_brl);

-- -----------------------------------------------------------------------------
-- 6. Recálculo cronológico de quantity / average_price / total_invested
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalculate_variable_asset(p_asset_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tx         record;
  v_qty      numeric := 0;
  v_avg      numeric := 0;
  v_epsilon  constant numeric := 0.00000001;
BEGIN
  FOR tx IN
    SELECT type, quantity, unit_price, fees
      FROM public.transactions
     WHERE asset_id = p_asset_id
     ORDER BY executed_at, created_at, id
  LOOP
    IF tx.type = 'buy' THEN
      v_avg := (v_qty * v_avg + tx.quantity * tx.unit_price + tx.fees) / (v_qty + tx.quantity);
      v_qty := v_qty + tx.quantity;
    ELSE
      IF tx.quantity > v_qty + v_epsilon THEN
        RAISE EXCEPTION 'Saldo insuficiente: a venda de % excede a quantidade em custódia (%).',
          tx.quantity, v_qty
          USING ERRCODE = '23514';
      END IF;
      v_qty := v_qty - tx.quantity;
      IF v_qty <= v_epsilon THEN
        v_qty := 0;
        v_avg := 0;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.variable_assets
     SET quantity = v_qty,
         average_price = v_avg,
         total_invested = v_qty * v_avg
   WHERE id = p_asset_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transactions_recalculate_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.recalculate_variable_asset(NEW.asset_id);
  END IF;
  IF TG_OP = 'DELETE'
     OR (TG_OP = 'UPDATE' AND OLD.asset_id IS DISTINCT FROM NEW.asset_id) THEN
    IF EXISTS (SELECT 1 FROM public.variable_assets WHERE id = OLD.asset_id) THEN
      PERFORM public.recalculate_variable_asset(OLD.asset_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS transactions_recalculate ON public.transactions;
CREATE TRIGGER transactions_recalculate
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.transactions_recalculate_trigger();

-- -----------------------------------------------------------------------------
-- 7. Triggers de updated_at
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS user_settings_set_updated_at ON public.user_settings;
CREATE TRIGGER user_settings_set_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS variable_assets_set_updated_at ON public.variable_assets;
CREATE TRIGGER variable_assets_set_updated_at
  BEFORE UPDATE ON public.variable_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS fixed_income_assets_set_updated_at ON public.fixed_income_assets;
CREATE TRIGGER fixed_income_assets_set_updated_at
  BEFORE UPDATE ON public.fixed_income_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS dividends_set_updated_at ON public.dividends;
CREATE TRIGGER dividends_set_updated_at
  BEFORE UPDATE ON public.dividends
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS quotes_cache_set_updated_at ON public.quotes_cache;
CREATE TRIGGER quotes_cache_set_updated_at
  BEFORE UPDATE ON public.quotes_cache
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS macro_rates_cache_set_updated_at ON public.macro_rates_cache;
CREATE TRIGGER macro_rates_cache_set_updated_at
  BEFORE UPDATE ON public.macro_rates_cache
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS portfolio_plan_items_set_updated_at ON public.portfolio_plan_items;
CREATE TRIGGER portfolio_plan_items_set_updated_at
  BEFORE UPDATE ON public.portfolio_plan_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Criação automática de user_settings no cadastro
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.user_settings (user_id)
SELECT u.id FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9. Row Level Security (RLS)
-- -----------------------------------------------------------------------------
ALTER TABLE public.quotes_cache        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.macro_rates_cache   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variable_assets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fixed_income_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dividends           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_plan_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quotes_cache_select_authenticated ON public.quotes_cache;
CREATE POLICY quotes_cache_select_authenticated ON public.quotes_cache
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS macro_rates_cache_select_authenticated ON public.macro_rates_cache;
CREATE POLICY macro_rates_cache_select_authenticated ON public.macro_rates_cache
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS user_settings_owner ON public.user_settings;
CREATE POLICY user_settings_owner ON public.user_settings
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS variable_assets_owner ON public.variable_assets;
CREATE POLICY variable_assets_owner ON public.variable_assets
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS transactions_owner ON public.transactions;
CREATE POLICY transactions_owner ON public.transactions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS fixed_income_assets_owner ON public.fixed_income_assets;
CREATE POLICY fixed_income_assets_owner ON public.fixed_income_assets
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS dividends_owner ON public.dividends;
CREATE POLICY dividends_owner ON public.dividends
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS portfolio_plan_items_owner ON public.portfolio_plan_items;
CREATE POLICY portfolio_plan_items_owner ON public.portfolio_plan_items
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 10. Privilégios (GRANTs para PostgREST: authenticated + service_role)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE ALL ON public.quotes_cache, public.macro_rates_cache FROM anon, authenticated;
GRANT SELECT ON public.quotes_cache, public.macro_rates_cache TO authenticated;
GRANT ALL ON public.quotes_cache, public.macro_rates_cache TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_settings,
  public.variable_assets,
  public.transactions,
  public.fixed_income_assets,
  public.dividends,
  public.portfolio_plan_items
  TO authenticated;

GRANT ALL ON
  public.user_settings,
  public.variable_assets,
  public.transactions,
  public.fixed_income_assets,
  public.dividends,
  public.portfolio_plan_items
  TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;

NOTIFY pgrst, 'reload schema';
