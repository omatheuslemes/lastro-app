-- =============================================================================
-- Lastro — Schema oficial do banco de dados (Supabase / PostgreSQL)
-- =============================================================================
-- Execute este script inteiro no SQL Editor do Supabase. Ele é IDEMPOTENTE:
-- pode ser reexecutado sem erro nem perda de dados.
--
-- Fidelidade: nomes de tabelas, colunas, nullability e domínios espelham
-- `src/types/database.ts` e o uso nas Server Actions (`portfolio`, `dividends`,
-- `auth`). O banco real não usa tipos ENUM do Postgres (o `Database.Enums` do
-- código é vazio): os domínios são `text` + `CHECK`, o que torna a criação
-- idempotente e evita `ALTER TYPE`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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
  currency        text NOT NULL CHECK (currency IN ('BRL', 'USD')),
  price           numeric NOT NULL,
  previous_close  numeric,
  change_amount   numeric,
  change_percent  numeric,
  market_state    text,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_rates_cache (
  series_code  smallint NOT NULL,
  ref_date     date NOT NULL,
  rate_value   numeric NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_code, ref_date)
);

-- -----------------------------------------------------------------------------
-- 2. Configurações do usuário (1 linha por usuário)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id           uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  theme             text NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  hide_balances     boolean NOT NULL DEFAULT false,
  last_manual_sync  timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Renda variável
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.variable_assets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  ticker         text NOT NULL,
  quote_symbol   text NOT NULL,
  name           text,
  asset_class    text NOT NULL CHECK (asset_class IN
                   ('acao_br', 'fii', 'etf_br', 'bdr', 'stock_us', 'etf_us', 'cripto')),
  currency       text NOT NULL DEFAULT 'BRL' CHECK (currency IN ('BRL', 'USD')),
  quantity       numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  average_price  numeric NOT NULL DEFAULT 0 CHECK (average_price >= 0),
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Um ticker por usuário (a action rejeita o mesmo ticker em outra classe; erro 23505).
  CONSTRAINT variable_assets_user_ticker_key UNIQUE (user_id, ticker)
);

CREATE INDEX IF NOT EXISTS variable_assets_user_id_idx ON public.variable_assets (user_id);
CREATE INDEX IF NOT EXISTS variable_assets_quote_symbol_idx ON public.variable_assets (quote_symbol);

CREATE TABLE IF NOT EXISTS public.transactions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  asset_id    uuid NOT NULL REFERENCES public.variable_assets (id) ON DELETE CASCADE,
  type        text NOT NULL CHECK (type IN ('buy', 'sell')),
  quantity    numeric NOT NULL CHECK (quantity > 0),
  price       numeric NOT NULL CHECK (price > 0),
  fees        numeric NOT NULL DEFAULT 0 CHECK (fees >= 0),
  traded_at   timestamptz NOT NULL,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transactions_user_id_idx ON public.transactions (user_id);
CREATE INDEX IF NOT EXISTS transactions_asset_traded_idx
  ON public.transactions (asset_id, traded_at, created_at);

-- -----------------------------------------------------------------------------
-- 4. Renda fixa
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fixed_income_assets (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name             text NOT NULL,
  issuer           text,
  type             text NOT NULL CHECK (type IN
                     ('cdb', 'lci', 'lca', 'tesouro_selic', 'tesouro_ipca',
                      'tesouro_prefixado', 'debenture', 'outro')),
  indexer          text NOT NULL CHECK (indexer IN ('prefixado', 'cdi', 'ipca', 'selic')),
  rate             numeric NOT NULL CHECK (rate >= 0),
  invested_amount  numeric NOT NULL CHECK (invested_amount > 0),
  applied_at       date NOT NULL,
  maturity_date    date,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed')),
  redeemed_at      date,
  redeemed_amount  numeric CHECK (redeemed_amount IS NULL OR redeemed_amount >= 0),
  notes            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fixed_income_assets_user_id_idx ON public.fixed_income_assets (user_id);
CREATE INDEX IF NOT EXISTS fixed_income_assets_user_status_idx
  ON public.fixed_income_assets (user_id, status);

-- -----------------------------------------------------------------------------
-- 5. Proventos
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dividends (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  asset_id    uuid NOT NULL REFERENCES public.variable_assets (id) ON DELETE CASCADE,
  type        text NOT NULL CHECK (type IN ('dividendo', 'jcp', 'rendimento')),
  amount      numeric NOT NULL CHECK (amount >= 0),
  quantity    numeric CHECK (quantity IS NULL OR quantity >= 0),
  ex_date     date,
  paid_at     date NOT NULL,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dividends_user_id_idx ON public.dividends (user_id);
CREATE INDEX IF NOT EXISTS dividends_asset_paid_idx ON public.dividends (asset_id, paid_at);

-- -----------------------------------------------------------------------------
-- 6. Recálculo cronológico de quantity / average_price
-- -----------------------------------------------------------------------------
-- Regras:
--   * Compra: novo PM = (qtd * PM + compra.qtd * price + fees) / (qtd + compra.qtd).
--   * Venda parcial: reduz a quantidade e MANTÉM o preço médio.
--   * Venda total (saldo zerado): quantity = 0 e average_price = 0.
--   * Saldo negativo em qualquer ponto da linha do tempo => erro ("insuficiente").
-- A ordem é traded_at, created_at, id. O recálculo é total (idempotente).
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
    SELECT type, quantity, price, fees
      FROM public.transactions
     WHERE asset_id = p_asset_id
     ORDER BY traded_at, created_at, id
  LOOP
    IF tx.type = 'buy' THEN
      v_avg := (v_qty * v_avg + tx.quantity * tx.price + tx.fees) / (v_qty + tx.quantity);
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
         average_price = v_avg
   WHERE id = p_asset_id;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_variable_asset(uuid) FROM PUBLIC;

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
    -- Se o ativo foi removido em cascata, não há o que recalcular.
    IF EXISTS (SELECT 1 FROM public.variable_assets WHERE id = OLD.asset_id) THEN
      PERFORM public.recalculate_variable_asset(OLD.asset_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.transactions_recalculate_trigger() FROM PUBLIC;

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

DROP TRIGGER IF EXISTS quotes_cache_set_updated_at ON public.quotes_cache;
CREATE TRIGGER quotes_cache_set_updated_at
  BEFORE UPDATE ON public.quotes_cache
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS macro_rates_cache_set_updated_at ON public.macro_rates_cache;
CREATE TRIGGER macro_rates_cache_set_updated_at
  BEFORE UPDATE ON public.macro_rates_cache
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

-- Backfill: usuários já existentes sem configurações.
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

-- Caches globais: apenas SELECT para authenticated (escrita via service_role, que ignora RLS).
DROP POLICY IF EXISTS quotes_cache_select_authenticated ON public.quotes_cache;
CREATE POLICY quotes_cache_select_authenticated ON public.quotes_cache
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS macro_rates_cache_select_authenticated ON public.macro_rates_cache;
CREATE POLICY macro_rates_cache_select_authenticated ON public.macro_rates_cache
  FOR SELECT TO authenticated USING (true);

-- Tabelas por usuário: isolamento por auth.uid() = user_id.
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

-- -----------------------------------------------------------------------------
-- 10. Privilégios
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.quotes_cache, public.macro_rates_cache FROM anon, authenticated;
GRANT SELECT ON public.quotes_cache, public.macro_rates_cache TO authenticated;
GRANT ALL ON public.quotes_cache, public.macro_rates_cache TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_settings, public.variable_assets, public.transactions,
  public.fixed_income_assets, public.dividends
  TO authenticated;
GRANT ALL ON
  public.user_settings, public.variable_assets, public.transactions,
  public.fixed_income_assets, public.dividends
  TO service_role;
