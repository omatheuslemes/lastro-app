# Banco de Dados e RLS

[← Índice da Documentação](./index.md) · [← README](../README.md)

O Lastro utiliza o **PostgreSQL** gerenciado pelo **Supabase**. Toda a tipagem TypeScript das tabelas, colunas opcionais em `INSERT` e domínios está centralizada em [`src/types/database.ts`](../src/types/database.ts).

> [!NOTE]
> O DDL oficial (tabelas, índices, trigger de preço médio, `updated_at`, `on_auth_user_created` e políticas RLS) está versionado em [`supabase/schema.sql`](../supabase/schema.sql) e é idempotente: pode ser reexecutado no SQL Editor do Supabase. Ele reflete os tipos em [`src/types/database.ts`](../src/types/database.ts) e o uso nas Server Actions e Route Handlers. Os domínios (enums) são `text` + `CHECK`, não tipos `ENUM` do Postgres.

---

## Diagrama Entidade-Relacionamento (ER)

```mermaid
erDiagram
    user_settings {
        uuid user_id PK
        text theme
        boolean hide_balances
        timestamptz last_manual_sync
        timestamptz created_at
        timestamptz updated_at
    }

    variable_assets {
        uuid id PK
        uuid user_id
        text ticker
        text quote_symbol
        text name
        text asset_class
        text currency
        numeric quantity
        numeric average_price
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    transactions {
        uuid id PK
        uuid user_id
        uuid asset_id FK
        text type
        numeric quantity
        numeric price
        numeric fees
        timestamptz traded_at
        text notes
        timestamptz created_at
    }

    fixed_income_assets {
        uuid id PK
        uuid user_id
        text name
        text issuer
        text type
        text indexer
        numeric rate
        numeric invested_amount
        date applied_at
        date maturity_date
        text status
        date redeemed_at
        numeric redeemed_amount
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    dividends {
        uuid id PK
        uuid user_id
        uuid asset_id FK
        text type
        numeric amount
        numeric quantity
        date ex_date
        date paid_at
        text notes
        timestamptz created_at
    }

    quotes_cache {
        text symbol PK
        text provider
        text currency
        numeric price
        numeric previous_close
        numeric change_amount
        numeric change_percent
        text market_state
        timestamptz updated_at
    }

    macro_rates_cache {
        smallint series_code PK
        date ref_date PK
        numeric rate_value
        timestamptz updated_at
    }

    variable_assets ||--o{ transactions : "possui lançamentos"
    variable_assets ||--o{ dividends : "gera proventos"
    quotes_cache ||--o{ variable_assets : "referenciado por quote_symbol"
```

---

## Enums e Domínios (`src/types/database.ts`)

| Tipo TypeScript | Valores Permitidos |
| :--- | :--- |
| `ThemePreference` | `"system" \| "light" \| "dark"` |
| `AssetClass` | `"acao_br" \| "fii" \| "etf_br" \| "bdr" \| "stock_us" \| "etf_us" \| "cripto"` |
| `Currency` | `"BRL" \| "USD"` |
| `QuoteProvider` | `"yahoo" \| "binance" \| "coingecko" \| "awesomeapi"` |
| `TransactionType` | `"buy" \| "sell"` |
| `FixedIncomeType` | `"cdb" \| "lci" \| "lca" \| "tesouro_selic" \| "tesouro_ipca" \| "tesouro_prefixado" \| "debenture" \| "outro"` |
| `FixedIncomeIndexer` | `"prefixado" \| "cdi" \| "ipca" \| "selic"` |
| `FixedIncomeStatus` | `"active" \| "redeemed"` |
| `DividendType` | `"dividendo" \| "jcp" \| "rendimento"` |
| `BcbSeriesCode` | `12` (CDI diário % a.d.), `11` (Selic diária % a.d.), `433` (IPCA mensal % a.m.), `432` (Meta Selic % a.a.) |

---

## Tabelas do Sistema

### 1. Caches Globais (Compartilhados entre Usuários)

#### `quotes_cache`
Armazena a última cotação obtida para cada `symbol` normalizado (ex.: `PETR4.SA`, `AAPL`, `BTCUSDT`, `USDBRL=X`).
- **Colunas:** `symbol`, `provider`, `currency`, `price`, `previous_close` (null), `change_amount` (null), `change_percent` (null), `market_state` (null), `updated_at`.
- **Upsert:** conflito por `symbol`.

#### `macro_rates_cache`
Armazena séries históricas do Sistema Gerenciador de Séries Temporais (SGS) do Banco Central.
- **Colunas:** `series_code`, `ref_date`, `rate_value`, `updated_at`.
- **Upsert:** conflito composto por `series_code,ref_date`.

---

### 2. Tabelas por Usuário (Protegidas por RLS)

#### `user_settings`
Uma linha por usuário para preferências de interface e controle de cooldown de sincronização.
- **Colunas:** `user_id`, `theme` (default `"system"`), `hide_balances` (default `false`), `last_manual_sync` (null), `created_at`, `updated_at`.

#### `variable_assets`
Cadastro consolidado dos ativos de Renda Variável do usuário.
- **Colunas:** `id`, `user_id`, `ticker`, `quote_symbol`, `name` (null), `asset_class`, `currency` (default no `Insert`), `quantity` (default), `average_price` (default), `notes` (null), `created_at`, `updated_at`.
- **Restrição única:** `variable_assets_user_ticker_key` — `UNIQUE (user_id, ticker)` em [`supabase/schema.sql`](../supabase/schema.sql). A violação (`23505`) é tratada em `src/app/actions/portfolio.ts` e `src/app/actions/dividends.ts`.

#### `transactions`
Histórico de compras e vendas em Renda Variável vinculadas a `variable_assets`.
- **Colunas:** `id`, `user_id`, `asset_id`, `type` (`buy` | `sell`), `quantity`, `price`, `fees` (default `0`), `traded_at`, `notes` (null), `created_at`.

#### `fixed_income_assets`
Títulos de Renda Fixa em BRL.
- **Colunas:** `id`, `user_id`, `name`, `issuer` (null), `type`, `indexer`, `rate` (ex.: `12.5` = `12,5% a.a.` ou `110` = `110% do CDI`), `invested_amount`, `applied_at`, `maturity_date` (null), `status` (default `"active"`), `redeemed_at` (null), `redeemed_amount` (null), `notes` (null), `created_at`, `updated_at`.

#### `dividends`
Proventos recebidos ou aguardando confirmação.
- **Colunas:** `id`, `user_id`, `asset_id`, `type` (`dividendo` | `jcp` | `rendimento`), `amount`, `quantity` (null), `ex_date` (null), `paid_at`, `notes` (null), `created_at`.

---

## Trigger de Preço Médio e Custódia

Conforme explicitado em [`src/app/actions/portfolio.ts`](../src/app/actions/portfolio.ts#L197):
- A aplicação **nunca** escreve `quantity` ou `average_price` diretamente na tabela `variable_assets`.
- Ao inserir ou excluir um registro em `transactions`, um **trigger no PostgreSQL** recalcula cronologicamente a quantidade em custódia e o preço médio ponderado em `variable_assets`, além de impedir que exclusões ou vendas deixem o saldo negativo (tratado na action quando o erro contém `"insuficiente"`, `"maior"` ou `"negative"`).
- Código SQL: função `recalculate_variable_asset` e trigger `transactions_recalculate` em [`supabase/schema.sql`](../supabase/schema.sql). Compras somam taxas ao custo e recalculam o preço médio; vendas parciais mantêm o preço médio; a liquidação total zera `quantity` e `average_price`; saldo negativo levanta erro `Saldo insuficiente…`.

---

## Envelope de Metadados em `dividends.notes`

Para suportar um fluxo híbrido (fila de confirmação automática + lançamento manual + 5 rótulos de exibição) sem alterar as colunas originais da tabela `dividends`, [`src/lib/dividends/dividend-meta.ts`](../src/lib/dividends/dividend-meta.ts) serializa um cabeçalho JSON na primeira linha de `dividends.notes`:

```text
__lastro_v1__:{"s":"pending_confirmation","src":"auto","c":"BRL","k":"PETR4.SA:2026-08-12:0.550000","u":0.55}
Observação livre digitada pelo usuário (opcional)
```

| Chave JSON | Significado | Valores |
| :--- | :--- | :--- |
| `s` | Status do provento | `"pending_confirmation"` \| `"confirmed"` \| `"dismissed"` |
| `src` | Origem do registro | `"auto"` \| `"manual"` |
| `c` | Moeda original | `"BRL"` \| `"USD"` |
| `k` | `externalKey` para idempotência do sync | `"<QUOTE_SYMBOL>:<EX_DATE>:<AMOUNT_6_DECIMALS>"` |
| `u` | Valor líquido por cota/ação (`amountPerUnit`) | Número positivo (opcional) |
| `dt` | Tipo de exibição estendido (`displayType`) | `"rendimento_fii"` \| `"bonificacao"` \| `"outro"` (opcional) |

- Registros legados sem o prefixo `__lastro_v1__:` são interpretados automaticamente com `status: "confirmed"` e `source: "manual"`.
- A função `stripDividendMetaEnvelope()` garante que esse envelope técnico **nunca** vaze na interface ou nas exportações CSV.

---

## Políticas RLS (Row Level Security)

O acesso aos dados segue dois modelos de autorização no código:

1. **Tabelas por usuário (`user_settings`, `variable_assets`, `transactions`, `fixed_income_assets`, `dividends`):**
   - Acessadas via `createClient()` (`NEXT_PUBLIC_SUPABASE_ANON_KEY` + cookie de sessão JWT do usuário).
   - Todas as consultas e mutações filtram por `user_id` e dependem de RLS habilitada no Supabase para garantir isolamento por `auth.uid() = user_id`.
2. **Caches globais (`quotes_cache`, `macro_rates_cache`):**
   - Leitura feita pelos usuários autenticados via `createClient()`.
   - Escrita (`upsert`) feita **exclusivamente no servidor** por meio de `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`), que ignora RLS.
3. As políticas (`CREATE POLICY ...`) estão em [`supabase/schema.sql`](../supabase/schema.sql): `SELECT` para `authenticated` nos caches e `auth.uid() = user_id` nas demais tabelas.
