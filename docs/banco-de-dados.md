# Banco de Dados e RLS

[← Índice da Documentação](./index.md) · [← README](../README.md)

O Lastro utiliza o **PostgreSQL** gerenciado pelo **Supabase**. Toda a tipagem TypeScript das tabelas, colunas opcionais em `INSERT` e domínios está centralizada em [`src/types/database.ts`](../src/types/database.ts).

> [!NOTE]
> O DDL oficial (extensão `pgcrypto`, 9 tipos `ENUM` nativos, tabelas, índices, trigger de preço médio e `total_invested`, triggers de `updated_at`, `on_auth_user_created`, políticas RLS e privilégios `GRANT`/`REVOKE`) está versionado em [`supabase/schema.sql`](../supabase/schema.sql) e é **idempotente** — pode ser reexecutado no SQL Editor do Supabase sem erro nem perda de dados. Para ambientes criados antes do schema consolidado, há também a migração de privilégios em [`supabase/migrations/20261211_fix_grants.sql`](../supabase/migrations/20261211_fix_grants.sql).

---

## Diagrama Entidade-Relacionamento (ER)

```mermaid
erDiagram
    user_settings {
        uuid user_id PK
        theme_preference theme
        boolean hide_balances
        timestamptz last_manual_sync
        text allocation_preset
        jsonb allocation_targets
        numeric monthly_income_goal
        text strategy_mode
        numeric patrimony_goal_brl
        numeric monthly_contribution_brl
        numeric cash_carryover_brl
        jsonb checklist_state
        timestamptz created_at
        timestamptz updated_at
    }

    portfolio_plan_items {
        uuid id PK
        uuid user_id
        text ticker
        asset_class asset_class
        text macro_group
        text subsegment
        numeric target_weight
        numeric unlock_patrimony_brl
        integer phase_number
        numeric vp_per_share
        numeric max_pvp
        text status
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    variable_assets {
        uuid id PK
        uuid user_id
        text ticker
        text quote_symbol
        text name
        asset_class asset_class
        currency_code currency
        numeric quantity
        numeric average_price
        numeric total_invested
        timestamptz created_at
        timestamptz updated_at
    }

    transactions {
        uuid id PK
        uuid user_id
        uuid asset_id FK
        transaction_type type
        numeric quantity
        numeric unit_price
        numeric fees
        timestamptz executed_at
        text notes
        timestamptz created_at
    }

    corporate_events {
        uuid id PK
        uuid user_id
        text ticker
        asset_class asset_class
        text event_type
        numeric ratio_from
        numeric ratio_to
        date event_date
        text notes
        timestamptz created_at
    }

    fixed_income_assets {
        uuid id PK
        uuid user_id
        text name
        text issuer
        fixed_income_indexer indexer
        numeric rate
        numeric invested_amount
        date applied_at
        date maturity_at
        boolean is_tax_exempt
        boolean is_emergency_fund
        fixed_income_status status
        numeric redeemed_amount
        date redeemed_at
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    dividends {
        uuid id PK
        uuid user_id
        uuid asset_id FK
        text ticker
        dividend_type dividend_type
        dividend_status status
        date ex_date
        date payment_date
        numeric quantity_at_ex
        numeric amount_per_unit
        numeric total_net_amount
        currency_code currency
        dividend_source source
        text external_key
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    quotes_cache {
        text symbol PK
        text provider
        currency_code currency
        numeric price
        numeric previous_close
        numeric change_amount
        numeric change_percent
        text market_state
        timestamptz updated_at
    }

    macro_rates_cache {
        integer series_code PK
        date ref_date PK
        numeric rate_value
        timestamptz updated_at
    }

    variable_assets ||--o{ transactions : "possui lancamentos"
    variable_assets |o--o{ dividends : "gera proventos"
    quotes_cache ||--o{ variable_assets : "referenciado por quote_symbol"
```

---

## Enums e Domínios (`supabase/schema.sql` e `src/types/database.ts`)

O schema cria **9 tipos `ENUM` nativos** no PostgreSQL (de forma idempotente) além de restrições `CHECK` e tipos auxiliares em TypeScript:

| Tipo PostgreSQL / TypeScript | Valores Permitidos | Observações |
| :--- | :--- | :--- |
| `public.theme_preference` / `ThemePreference` | `"system" \| "light" \| "dark"` | Preferência de tema em `user_settings` |
| `public.asset_class` / `AssetClass` | `"acao_br" \| "fii" \| "etf_br" \| "bdr" \| "stock_us" \| "etf_us" \| "cripto"` | Classes de Renda Variável |
| `public.currency_code` / `Currency` | `"BRL" \| "USD"` | Moeda de negociação/pagamento |
| `public.transaction_type` / `TransactionType` | `"buy" \| "sell"` | Operação em `transactions` |
| `public.fixed_income_indexer` / `FixedIncomeIndexer` | `"cdi" \| "ipca" \| "prefixado" \| "selic"` | Indexador de `fixed_income_assets` |
| `public.fixed_income_status` / `FixedIncomeStatus` | `"active" \| "redeemed"` | Situação do título de Renda Fixa |
| `public.dividend_type` / `DividendType` | `"dividendo" \| "jcp" \| "rendimento_fii" \| "bonificacao" \| "outro"` | Tipo nativo em `dividends.dividend_type` |
| `public.dividend_status` / `DividendStatusDb` | `"pending_confirmation" \| "confirmed" \| "dismissed"` | Fluxo de confirmação em `dividends.status` |
| `public.dividend_source` / `DividendSourceDb` | `"auto" \| "manual"` | Origem do provento em `dividends.source` |
| `AllocationPresetId` *(TS + `CHECK`)* | `"all_weather" \| "renda_br" \| "crescimento_global" \| "custom"` | Validado via `CHECK` em `user_settings.allocation_preset` |
| `StrategyMode` *(TS + `CHECK`)* | `"classes" \| "assets"` | Modo de estratégia em `user_settings.strategy_mode` |
| `CorporateEventType` *(TS + `CHECK`)* | `"split" \| "inplit"` | Tipo de evento corporativo em `corporate_events.event_type` |
| `PlanMacroGroup` *(TS + `CHECK`)* | `"papel" \| "tijolo" \| "outros"` | Grupo macro em `portfolio_plan_items.macro_group` |
| `PlanItemStatus` *(TS + `CHECK`)* | `"active" \| "frozen" \| "alert"` | Situação do ativo na trilha em `portfolio_plan_items.status` |
| `QuoteProvider` *(TS)* | `"yahoo" \| "binance" \| "coingecko" \| "awesomeapi"` | Gravado em `quotes_cache.provider` (`text`) |
| `FixedIncomeType` *(TS apenas)* | `"cdb" \| "lci" \| "lca" \| "tesouro_selic" \| "tesouro_ipca" \| "tesouro_prefixado" \| "debenture" \| "outro"` | **Não existe coluna física `type` no banco** — inferido na leitura por `inferFixedIncomeType(name, indexer)` |
| `BcbSeriesCode` *(TS)* | `12` (CDI diário % a.d.), `11` (Selic diária % a.d.), `433` (IPCA mensal % a.m.), `432` (Meta Selic % a.a.) | `macro_rates_cache.series_code` (`integer`) |

---

## Tabelas do Sistema

### 1. Caches Globais (Compartilhados entre Usuários)

#### `quotes_cache`
Armazena a última cotação obtida para cada `symbol` normalizado (ex.: `PETR4.SA`, `AAPL`, `BTCUSDT`, `USDBRL=X`).
- **Colunas:**
  - `symbol` (`text`, `PRIMARY KEY`)
  - `provider` (`text`, `NOT NULL`)
  - `currency` (`public.currency_code`, `NOT NULL`, default `'BRL'`)
  - `price` (`numeric`, `NOT NULL`)
  - `previous_close` (`numeric`, anulável)
  - `change_amount` (`numeric`, default `0`, anulável)
  - `change_percent` (`numeric`, default `0`, anulável)
  - `market_state` (`text`, anulável)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Upsert:** conflito por `symbol`.

#### `macro_rates_cache`
Armazena séries históricas do Sistema Gerenciador de Séries Temporais (SGS) do Banco Central.
- **Colunas:**
  - `series_code` (`integer`, `NOT NULL`)
  - `ref_date` (`date`, `NOT NULL`)
  - `rate_value` (`numeric`, `NOT NULL`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Chave primária composta:** `PRIMARY KEY (series_code, ref_date)`.

---

### 2. Tabelas por Usuário (Protegidas por RLS)

Todas as tabelas por usuário referenciam `auth.users(id) ON DELETE CASCADE` via `user_id`.

#### `user_settings`
Uma linha por usuário para preferências de interface, controle de cooldown de sincronização, estratégia de alocação e meta de renda passiva.
- **Colunas:**
  - `user_id` (`uuid`, `PRIMARY KEY`, FK → `auth.users(id) ON DELETE CASCADE`)
  - `theme` (`public.theme_preference`, `NOT NULL`, default `'system'`)
  - `hide_balances` (`boolean`, `NOT NULL`, default `false`)
  - `last_manual_sync` (`timestamptz`, anulável)
  - `allocation_preset` (`text`, anulável, `CHECK (allocation_preset IS NULL OR allocation_preset IN ('all_weather', 'renda_br', 'crescimento_global', 'custom'))`)
  - `allocation_targets` (`jsonb`, anulável — mapa com os percentuais inteiros das 8 classes do portfólio somando `100`)
  - `monthly_income_goal` (`numeric`, anulável, `CHECK (monthly_income_goal IS NULL OR monthly_income_goal > 0)` — meta mensal de renda passiva em `BRL`)
  - `strategy_mode` (`text`, `NOT NULL`, default `'classes'`, `CHECK (strategy_mode IN ('classes', 'assets'))` — alterna entre alocação **Por Classe** e **Trilha por Ativo**)
  - `patrimony_goal_brl` (`numeric`, anulável, `CHECK (patrimony_goal_brl IS NULL OR patrimony_goal_brl > 0)` — meta patrimonial da Trilha em `BRL`)
  - `monthly_contribution_brl` (`numeric`, anulável, `CHECK (monthly_contribution_brl IS NULL OR monthly_contribution_brl > 0)` — aporte mensal padrão do Piloto do Dia 10 em `BRL`)
  - `cash_carryover_brl` (`numeric`, `NOT NULL`, default `0`, `CHECK (cash_carryover_brl >= 0)` — sobra de caixa acumulada entre aportes em `BRL`)
  - `checklist_state` (`jsonb`, `NOT NULL`, default `'{}'::jsonb` — estado do Ritual da Etapa 6 com `monthlyPeriod`, `monthlyCompleted`, `quarterlyPeriod`, `quarterlyCompleted` e `updatedAt`)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Migração idempotente incluída:** `supabase/schema.sql` executa `ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS ...` para adicionar `allocation_preset`, `allocation_targets`, `monthly_income_goal`, `strategy_mode`, `patrimony_goal_brl`, `monthly_contribution_brl`, `cash_carryover_brl` e `checklist_state` em bancos criados anteriormente.

#### `portfolio_plan_items`
Itens da carteira-alvo na **Trilha por Ativo** (com fases de desbloqueio patrimonial, VP por cota e trava de P/VP).
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`, FK → `auth.users(id) ON DELETE CASCADE`)
  - `ticker` (`text`, `NOT NULL`)
  - `asset_class` (`public.asset_class`, `NOT NULL`, default `'fii'`)
  - `macro_group` (`text`, `NOT NULL`, default `'outros'`, `CHECK (macro_group IN ('papel', 'tijolo', 'outros'))`)
  - `subsegment` (`text`, anulável)
  - `target_weight` (`numeric`, `NOT NULL`, `CHECK (target_weight >= 0 AND target_weight <= 100)`)
  - `unlock_patrimony_brl` (`numeric`, `NOT NULL`, default `0`, `CHECK (unlock_patrimony_brl >= 0)`)
  - `phase_number` (`integer`, `NOT NULL`, default `1`, `CHECK (phase_number >= 1)`)
  - `vp_per_share` (`numeric`, anulável, `CHECK (vp_per_share IS NULL OR vp_per_share > 0)`)
  - `max_pvp` (`numeric`, anulável, `CHECK (max_pvp IS NULL OR max_pvp > 0)`)
  - `status` (`text`, `NOT NULL`, default `'active'`, `CHECK (status IN ('active', 'frozen', 'alert'))`)
  - `notes` (`text`, anulável)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Restrição única e índices:**
  - `CONSTRAINT portfolio_plan_items_user_ticker_key UNIQUE (user_id, ticker)`
  - `portfolio_plan_items_user_id_idx` em `(user_id)`
  - `portfolio_plan_items_user_phase_idx` em `(user_id, phase_number, unlock_patrimony_brl)`

#### `variable_assets`
Cadastro consolidado dos ativos de Renda Variável do usuário. **Não possui coluna `notes`** (observações ficam por lançamento em `transactions.notes`).
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`)
  - `ticker` (`text`, `NOT NULL`)
  - `quote_symbol` (`text`, `NOT NULL`)
  - `name` (`text`, anulável)
  - `asset_class` (`public.asset_class`, `NOT NULL`)
  - `currency` (`public.currency_code`, `NOT NULL`, default `'BRL'`)
  - `quantity` (`numeric`, `NOT NULL`, default `0`, `CHECK (quantity >= 0)`)
  - `average_price` (`numeric`, `NOT NULL`, default `0`, `CHECK (average_price >= 0)`)
  - `total_invested` (`numeric`, `NOT NULL`, default `0`, `CHECK (total_invested >= 0)`)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Restrição única e índices:**
  - `CONSTRAINT variable_assets_user_ticker_key UNIQUE (user_id, ticker)` — violação (`23505`) tratada em [`src/app/actions/portfolio.ts`](../src/app/actions/portfolio.ts) e [`src/app/actions/dividends.ts`](../src/app/actions/dividends.ts)
  - `variable_assets_user_id_idx` em `(user_id)`
  - `variable_assets_quote_symbol_idx` em `(quote_symbol)`

#### `transactions`
Histórico de compras e vendas em Renda Variável vinculadas a `variable_assets`.
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`)
  - `asset_id` (`uuid`, `NOT NULL`, FK → `public.variable_assets(id) ON DELETE CASCADE`)
  - `type` (`public.transaction_type`, `NOT NULL` — `'buy'` ou `'sell'`)
  - `quantity` (`numeric`, `NOT NULL`, `CHECK (quantity > 0)`)
  - `unit_price` (`numeric`, `NOT NULL`, `CHECK (unit_price > 0)`)
  - `fees` (`numeric`, `NOT NULL`, default `0`, `CHECK (fees >= 0)`)
  - `executed_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `notes` (`text`, anulável)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Índices:** `transactions_user_id_idx` em `(user_id)` e `transactions_asset_executed_idx` em `(asset_id, executed_at, created_at)`.

#### `corporate_events`
Eventos corporativos de Renda Variável (desdobramento `split` e grupamento `inplit`), armazenados por `(user_id, ticker, asset_class)` para manter a linha do tempo histórica intacta.
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`, FK → `auth.users(id) ON DELETE CASCADE`)
  - `ticker` (`text`, `NOT NULL`)
  - `asset_class` (`public.asset_class`, `NOT NULL`)
  - `event_type` (`text`, `NOT NULL`, `CHECK (event_type IN ('split', 'inplit'))`)
  - `ratio_from` (`numeric`, `NOT NULL`, `CHECK (ratio_from > 0)`)
  - `ratio_to` (`numeric`, `NOT NULL`, `CHECK (ratio_to > 0)`)
  - `event_date` (`date`, `NOT NULL`)
  - `notes` (`text`, anulável)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Índices:** `corporate_events_user_id_idx` em `(user_id)` e `corporate_events_user_ticker_date_idx` em `(user_id, ticker, event_date)`.

#### `fixed_income_assets`
Títulos de Renda Fixa em BRL. A tabela **não possui coluna física `type`**: o tipo de exibição (`cdb`, `lci`, `lca`, `tesouro_selic`, `tesouro_ipca`, `tesouro_prefixado`, `debenture`, `outro`) é inferido em tempo de leitura a partir de `name` e `indexer` por `inferFixedIncomeType()` em [`src/lib/portfolio/types.ts`](../src/lib/portfolio/types.ts).
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`)
  - `name` (`text`, `NOT NULL`)
  - `issuer` (`text`, `NOT NULL`, default `''`)
  - `indexer` (`public.fixed_income_indexer`, `NOT NULL`)
  - `rate` (`numeric`, `NOT NULL`, `CHECK (rate >= 0)` — ex.: `12.5` = `12,5% a.a.` ou `110` = `110% do CDI`)
  - `invested_amount` (`numeric`, `NOT NULL`, `CHECK (invested_amount > 0)`)
  - `applied_at` (`date`, `NOT NULL`)
  - `maturity_at` (`date`, anulável)
  - `is_tax_exempt` (`boolean`, `NOT NULL`, default `false` — isenção de IOF e IR, pré-marcada automaticamente na UI para LCI/LCA/CRI/CRA)
  - `is_emergency_fund` (`boolean`, `NOT NULL`, default `false` — separa o título como Reserva de Emergência, excluindo-o da base das metas/rebalanceamento)
  - `status` (`public.fixed_income_status`, `NOT NULL`, default `'active'`)
  - `redeemed_amount` (`numeric`, anulável, `CHECK (redeemed_amount IS NULL OR redeemed_amount >= 0)`)
  - `redeemed_at` (`date`, anulável)
  - `notes` (`text`, anulável)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Migração idempotente incluída:** `supabase/schema.sql` executa `ALTER TABLE public.fixed_income_assets ADD COLUMN IF NOT EXISTS is_tax_exempt boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS is_emergency_fund boolean NOT NULL DEFAULT false;`.
- **Índices:** `fixed_income_assets_user_id_idx` em `(user_id)` e `fixed_income_assets_user_status_idx` em `(user_id, status)`.

#### `dividends`
Proventos recebidos ou aguardando confirmação, armazenados em colunas nativas estruturadas (com `notes` reservado exclusivamente para observações livres do usuário).
- **Colunas:**
  - `id` (`uuid`, `PRIMARY KEY`, default `gen_random_uuid()`)
  - `user_id` (`uuid`, `NOT NULL`)
  - `asset_id` (`uuid`, anulável, FK → `public.variable_assets(id) ON DELETE SET NULL`)
  - `ticker` (`text`, `NOT NULL`)
  - `dividend_type` (`public.dividend_type`, `NOT NULL`, default `'dividendo'`)
  - `status` (`public.dividend_status`, `NOT NULL`, default `'confirmed'`)
  - `ex_date` (`date`, anulável)
  - `payment_date` (`date`, `NOT NULL`)
  - `quantity_at_ex` (`numeric`, anulável, `CHECK (quantity_at_ex IS NULL OR quantity_at_ex >= 0)`)
  - `amount_per_unit` (`numeric`, anulável, `CHECK (amount_per_unit IS NULL OR amount_per_unit >= 0)`)
  - `total_net_amount` (`numeric`, `NOT NULL`, `CHECK (total_net_amount >= 0)`)
  - `currency` (`public.currency_code`, `NOT NULL`, default `'BRL'`)
  - `source` (`public.dividend_source`, `NOT NULL`, default `'manual'`)
  - `external_key` (`text`, anulável — chave `"<QUOTE_SYMBOL>:<EX_DATE>:<AMOUNT_6_DECIMALS>"` usada para deduplicação idempotente em `/api/dividends/sync`)
  - `notes` (`text`, anulável)
  - `created_at` (`timestamptz`, `NOT NULL`, default `now()`)
  - `updated_at` (`timestamptz`, `NOT NULL`, default `now()`)
- **Índices:** `dividends_user_id_idx` em `(user_id)` e `dividends_user_payment_idx` em `(user_id, payment_date DESC)`.

---

## Triggers e Funções no PostgreSQL

### 1. Recálculo de Preço Médio, Custódia e `total_invested`
Conforme explicitado em [`src/app/actions/portfolio.ts`](../src/app/actions/portfolio.ts):
- A aplicação **nunca** escreve `quantity`, `average_price` ou `total_invested` diretamente em `variable_assets`.
- Ao inserir, atualizar ou excluir um registro em `transactions`, o trigger `transactions_recalculate` (`AFTER INSERT OR UPDATE OR DELETE`) chama `transactions_recalculate_trigger()` → `recalculate_variable_asset(asset_id)` (`SECURITY DEFINER`, `SET search_path = public`), enquanto mutações em `corporate_events` acionam o recálculo na aplicação via `recalculateVariableAssetWithEvents` (em `src/app/actions/portfolio.ts`).
- A função `public.recalculate_variable_asset` intercala `transactions` e `corporate_events` (filtrados por `user_id`, `ticker` e `asset_class`) em ordem cronológica determinística: no mesmo dia (`YYYY-MM-DD`), executa `buy` (prioridade `0`) → evento corporativo `split`/`inplit` (prioridade `1`) → `sell` (prioridade `2`), desempatando por timestamp e `id`:
  - **Compra (`buy`):** soma taxas ao custo (`v_invested := v_invested + qty * unit_price + fees`), incrementa `v_qty` e recalcula `v_avg := v_invested / v_qty`.
  - **Evento corporativo (`split` / `inplit`):** quando `v_qty > 0.00000001`, aplica `v_factor := ratio_to / ratio_from`, multiplica `v_qty` (com snap para inteiros próximos de `1e-7`), **mantém `v_invested` inalterado** e recalcula `v_avg := v_invested / v_qty`.
  - **Venda (`sell`):** verifica se `tx.quantity > v_qty + 0.00000001`; em caso positivo, lança exceção `Saldo insuficiente: a venda de % excede a quantidade em custódia (%).` com `ERRCODE = '23514'`. Vendas parciais reduzem `v_invested` proporcionalmente mantendo `v_avg`; liquidação total (`v_qty <= 0.00000001`) zera `v_qty`, `v_avg` e `v_invested`.
  - **Atualização final:** grava `quantity = v_qty`, `average_price = v_avg` e `total_invested = v_invested` em `variable_assets`.

### 2. Triggers de `updated_at` e Criação de Perfil
- `set_updated_at()` atualiza `NEW.updated_at := now()` (`BEFORE UPDATE`) nas 7 tabelas com `updated_at`: `user_settings`, `variable_assets`, `fixed_income_assets`, `dividends`, `portfolio_plan_items`, `quotes_cache` e `macro_rates_cache` (via `portfolio_plan_items_set_updated_at` e demais triggers equivalentes).
- `handle_new_user()` (`AFTER INSERT ON auth.users`, trigger `on_auth_user_created`) cria automaticamente o registro inicial em `user_settings` (`ON CONFLICT (user_id) DO NOTHING`), além de executar um backfill para usuários já existentes em `auth.users`.

---

## Políticas RLS e Privilégios (`GRANT` / `REVOKE`)

O acesso aos dados combina **Row Level Security (RLS)** e **privilégios explícitos de schema/tabela para o PostgREST**:

1. **Tabelas por usuário (`user_settings`, `portfolio_plan_items`, `variable_assets`, `transactions`, `corporate_events`, `fixed_income_assets`, `dividends`):**
   - Acessadas via `createClient()` (`NEXT_PUBLIC_SUPABASE_ANON_KEY` + cookie de sessão JWT do usuário).
   - Todas as consultas e mutações filtram por `user_id` e possuem política `FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)` (incluindo `portfolio_plan_items_owner` e `corporate_events_owner`).
2. **Caches globais (`quotes_cache`, `macro_rates_cache`):**
   - Leitura (`SELECT`) liberada para `authenticated` (`USING (true)`).
   - Escrita (`upsert`) feita **exclusivamente no servidor** por meio de `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`), usando `service_role` que ignora RLS.
3. **Privilégios `GRANT` / `REVOKE` (`supabase/schema.sql`):**
   - `GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;`
   - `REVOKE ALL ON public.quotes_cache, public.macro_rates_cache FROM anon, authenticated;` seguido de `GRANT SELECT ... TO authenticated` e `GRANT ALL ... TO service_role`.
   - `GRANT SELECT, INSERT, UPDATE, DELETE` nas 7 tabelas por usuário (incluindo `portfolio_plan_items` e `corporate_events`) para `authenticated`, e `GRANT ALL` para `service_role`.
   - `ALTER DEFAULT PRIVILEGES IN SCHEMA public` garantindo que tabelas futuras mantenham os mesmos privilégios para `authenticated` e `service_role`.
   - `NOTIFY pgrst, 'reload schema';` ao final do script para atualizar imediatamente o cache do PostgREST.

> [!IMPORTANT]
> Se o projeto Supabase foi criado antes da versão consolidada do schema e retornar erro `42501: permission denied for table variable_assets` (ou similar), execute o script idempotente [`supabase/migrations/20261211_fix_grants.sql`](../supabase/migrations/20261211_fix_grants.sql) no SQL Editor — veja também [Solução de Problemas](./solucao-de-problemas.md).
