-- =============================================================================
-- Lastro — Correção de privilégios (GRANT) e políticas RLS
-- =============================================================================
-- SINTOMA: ao cadastrar um ativo o app exibia
--   "Não foi possível consultar o ativo na carteira."
-- CAUSA RAIZ: as tabelas do schema `public` foram criadas sem GRANT para os
-- papéis da API (`authenticated` e `service_role`). O PostgREST responde
--   42501 "permission denied for table variable_assets"
-- já na primeira consulta (SELECT em variable_assets) — antes de qualquer INSERT.
--
-- Este script é IDEMPOTENTE (pode ser reexecutado). Rode-o uma vez no
-- SQL Editor do Supabase (projeto de produção). Não altera nem apaga dados.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Tabelas por usuário (leitura/escrita via sessão do usuário, protegidas por RLS).
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_settings,
  public.variable_assets,
  public.transactions,
  public.fixed_income_assets,
  public.dividends
  TO authenticated;

-- Caches globais: somente leitura para usuários logados.
GRANT SELECT ON public.quotes_cache, public.macro_rates_cache TO authenticated;

-- service_role (cron/admin do app: cotações, macro BCB).
GRANT ALL ON
  public.user_settings,
  public.variable_assets,
  public.transactions,
  public.fixed_income_assets,
  public.dividends,
  public.quotes_cache,
  public.macro_rates_cache
  TO service_role;

-- Garante RLS ligado em todas as tabelas.
ALTER TABLE public.user_settings       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variable_assets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fixed_income_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dividends           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes_cache        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.macro_rates_cache   ENABLE ROW LEVEL SECURITY;

-- Cria a política "dono" apenas nas tabelas por usuário que ainda não têm nenhuma.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_settings', 'variable_assets', 'transactions', 'fixed_income_assets', 'dividends'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
           USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)',
        t || '_owner', t
      );
    END IF;
  END LOOP;

  FOREACH t IN ARRAY ARRAY['quotes_cache', 'macro_rates_cache']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
        t || '_select_authenticated', t
      );
    END IF;
  END LOOP;
END
$$;

-- Tabelas futuras criadas pelo mesmo papel já nascem com os privilégios corretos.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;

-- Recarrega o cache de schema do PostgREST.
NOTIFY pgrst, 'reload schema';
