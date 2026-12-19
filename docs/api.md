# Referência da API

[← Índice da Documentação](./index.md) · [← README](../README.md)

Todos os Route Handlers ficam em `src/app/api/**/route.ts`, executam no runtime Node.js (`export const runtime = "nodejs"`) e exigem usuário autenticado via cookie de sessão do Supabase (`supabase.auth.getUser()`).

---

## Convenções Gerais

- **Autenticação:** requisições sem sessão válida retornam `401 Unauthorized` com `{"error": "Não autenticado."}`.
- **Formato:** requisições e respostas usam `application/json` (exceto `/api/export/csv`, que retorna `text/csv; charset=utf-8`).
- **Erro interno padrão:** `500 Internal Server Error` com mensagem amigável em português.

---

## 1. `GET /api/quotes/lookup`

Normaliza um ticker de acordo com a classe informada, consulta a cotação no provedor adequado (Yahoo Finance, Binance/CoinGecko ou AwesomeAPI) e grava imediatamente em `quotes_cache`.

### Parâmetros de Query

| Parâmetro | Obrigatório | Regra / Valores | Padrão |
| :--- | :---: | :--- | :--- |
| `ticker` | Sim | Regex `/^[A-Za-z0-9._/-]{1,24}$/` | — |
| `assetClass` | Sim | `acao_br`, `fii`, `etf_br`, `bdr`, `stock_us`, `etf_us`, `cripto` | — |
| `force` | Não | `"true"`, `"false"`, `"1"` ou `"0"` | `"true"` |

### Exemplo de Requisição

```bash
curl -s "http://localhost:3000/api/quotes/lookup?ticker=PETR4&assetClass=acao_br&force=true" \
  -H "Cookie: sb-...=..."
```

### Respostas

- **`200 OK`:** ativo encontrado (ou retornado do cache com `isStale: true` caso o provedor falhe mas exista cache prévio).
  ```json
  {
    "ticker": "PETR4",
    "quoteSymbol": "PETR4.SA",
    "name": "Petróleo Brasileiro S.A. - Petrobras",
    "assetClass": "acao_br",
    "currency": "BRL",
    "quote": {
      "symbol": "PETR4.SA",
      "provider": "yahoo",
      "currency": "BRL",
      "price": 38.45,
      "previous_close": 38.10,
      "change_amount": 0.35,
      "change_percent": 0.92,
      "market_state": "REGULAR",
      "updated_at": "2026-12-11T14:30:00.000Z"
    },
    "isStale": false
  }
  ```
- **`400 Bad Request`:** `ticker`, `assetClass` ou `force` inválido.
- **`404 Not Found`:** ativo não encontrado nos provedores externos e sem cache anterior (`quote: null`).

---

## 2. `POST /api/quotes/refresh`

Atualiza em lote as cotações da carteira do usuário (ou de uma lista explícita de símbolos), respeitando o TTL de 15 minutos e as janelas de pregão quando `force` for `false`.

### Corpo da Requisição (JSON opcional)

| Campo | Tipo | Regra | Padrão |
| :--- | :--- | :--- | :--- |
| `symbols` | `string[]` | Até **100** símbolos no padrão `/^[A-Za-z0-9.=_-]{1,24}$/` | Símbolos ativos (`quantity > 0`) de `variable_assets` + tickers cadastrados em `portfolio_plan_items` (mesmo antes da 1ª compra) + `USDBRL=X` se houver ativo `USD` |
| `force` | `boolean` | Se `true`, ignora cache e aplica cooldown de **60 segundos** | `false` |

### Cooldown (`force: true`)
Quando `force` é `true`, o endpoint verifica `user_settings.last_manual_sync`. Se a última sincronização manual ocorreu há menos de **60 segundos**, retorna **`429 Too Many Requests`** com header `Retry-After` e corpo:

```json
{
  "error": "Aguarde alguns segundos antes de atualizar novamente.",
  "cooldownRemainingSeconds": 42
}
```

### Resposta `200 OK`

```json
{
  "quotes": {
    "PETR4.SA": {
      "symbol": "PETR4.SA",
      "provider": "yahoo",
      "currency": "BRL",
      "price": 38.45,
      "previous_close": 38.10,
      "change_amount": 0.35,
      "change_percent": 0.92,
      "market_state": "REGULAR",
      "updated_at": "2026-12-11T14:30:00.000Z",
      "isStale": false
    }
  },
  "updatedCount": 1,
  "fromCacheCount": 0,
  "staleSymbols": [],
  "lastManualSync": "2026-12-11T14:30:00.000Z"
}
```
*(O campo `lastManualSync` só é incluído quando `force: true`.)*

---

## 3. `POST /api/macro/sync`

Sincroniza as séries oficiais do Banco Central do Brasil (SGS `12`, `11`, `433` e `432`) em `macro_rates_cache`, utilizando a data de aplicação (`applied_at`) mais antiga de `fixed_income_assets` do usuário para garantir histórico completo (backfill).

### Corpo da Requisição (JSON opcional)

| Campo | Tipo | Descrição | Padrão |
| :--- | :--- | :--- | :--- |
| `force` | `boolean` | Ignora o cache de 12 horas e consulta o BCB imediatamente | `false` |

### Resposta `200 OK`

```json
{
  "synced": true,
  "latestCdiDate": "2026-12-10",
  "latestIpcaDate": "2026-11-01",
  "stale": false
}
```
- Se o cache tiver menos de 12h e não precisar de backfill histórico (e `force` for `false`), retorna `synced: false` e `stale: false`.
- Se a API do BCB falhar parcialmente ou totalmente, retorna `stale: true` preservando os dados existentes no banco.

---

## 4. `POST /api/dividends/sync`

Busca eventos de dividendos nos últimos **90 dias** no Yahoo Finance para todos os ativos de Renda Variável do usuário que possuam transações (excluindo `cripto`), calcula a quantidade em custódia na `ex_date` e insere novos eventos na tabela `dividends` com status `pending_confirmation`.

- **Corpo da requisição:** nenhum.
- **Idempotência:** utiliza a coluna nativa `dividends.external_key` (`<QUOTE_SYMBOL>:<EX_DATE>:<AMOUNT_6_DECIMALS>`) para não duplicar eventos já pendentes, confirmados ou descartados.
- **Concorrência:** consulta o Yahoo em blocos de até **3** ativos por vez.
- **Revalidação:** quando `newPendingCount > 0`, executa `revalidatePath("/proventos")` e `revalidatePath("/")`.

### Resposta `200 OK`

```json
{
  "checkedAssets": 6,
  "newPendingCount": 2,
  "skippedCount": 4,
  "failedSymbols": []
}
```

---

## 5. `GET /api/export/csv`

Exporta dados da carteira do usuário autenticado em formato CSV padrão brasileiro.

### Parâmetros de Query

| Parâmetro | Obrigatório | Valores Aceitos |
| :--- | :---: | :--- |
| `dataset` | Sim | `portfolio` \| `transactions` \| `dividends` |

### Características do Arquivo Gerado (`src/lib/export/csv.ts`)
- **Encoding:** UTF-8 com BOM (`\uFEFF`) para acentuação correta no Microsoft Excel (Windows) e Apple Numbers (iOS/macOS).
- **Separador:** ponto e vírgula (`;`) e quebra de linha `CRLF` (`\r\n`).
- **Números:** vírgula decimal, sem separador de milhar e sem símbolo monetário (pronto para soma direta).
- **Segurança:** proteção contra *CSV/Formula Injection* (prefixa `'` em textos iniciados por `=`, `+`, `-`, `@`, `\t` ou `\r`).
- **Headers HTTP:** `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="lastro-<dataset>-<YYYY-MM-DD>.csv"` e `Cache-Control: no-store`.

### Colunas por `dataset`

- **`portfolio`:** `Tipo`, `Classe`, `Ticker/Nome`, `Emissor/Moeda`, `Quantidade`, `Preco_Medio_ou_Aplicado`, `Cotacao_ou_Taxa`, `Valor_Atual_BRL`, `Resultado_BRL`, `Resultado_Pct`
- **`transactions`:** `Data`, `Tipo`, `Operacao`, `Classe`, `Ticker/Nome`, `Emissor`, `Moeda`, `Quantidade`, `Preco_Unitario`, `Taxas`, `Valor_Total`, `Observacoes`
- **`dividends` (apenas confirmados):** `Data_Pagamento`, `Data_Ex`, `Ticker`, `Tipo`, `Origem`, `Moeda`, `Quantidade_Data_Ex`, `Valor_Por_Cota`, `Valor_Liquido_Total`, `Observacoes`

---

## 6. `GET /api/quotes/search`

Executa busca híbrida de tickers para o componente [`TickerCombobox`](../src/components/portfolio/ticker-combobox.tsx), combinando o catálogo local instantâneo (**228 ativos** BR/EUA/Cripto em [`src/lib/market/ticker-catalog.ts`](../src/lib/market/ticker-catalog.ts)) com resultados ao vivo do Yahoo Finance ou da Binance Vision, limitando a resposta a até **24** itens sem duplicatas.

### Parâmetros de Query

| Parâmetro | Obrigatório | Regra / Valores | Padrão |
| :--- | :---: | :--- | :--- |
| `assetClass` | Sim | `acao_br`, `fii`, `etf_br`, `bdr`, `stock_us`, `etf_us`, `cripto` | — |
| `q` | Não | Termo de busca (código ou nome, máximo de 48 caracteres). Se vazio, retorna apenas sugestões do catálogo local. | `""` |

### Estratégia de Busca Remota (quando `q` não é vazio)

- **Classes tradicionais (`acao_br`, `fii`, `etf_br`, `bdr`, `stock_us`, `etf_us`):** consulta `searchYahooTickers()` (`yahoo-finance2` `search` com `quotesCount: 12` e timeout de **4 segundos**), filtrando estritamente os símbolos coerentes com `assetClass`.
- **Criptoativos (`cripto`):** consulta `https://data-api.binance.vision/api/v3/ticker/price` (timeout de **4 segundos**) mantendo os pares `*USDT` em **cache de memória no servidor por 1 hora**, filtrando tokens alavancados (`UP`, `DOWN`, `BULL`, `BEAR`) e retornando até **16** matches remotos.
- **Fallback silencioso:** em caso de lentidão ou erro externo, retorna apenas as correspondências locais (ou `{"items": []}` com `200 OK`) para não interromper a digitação na UI.

### Exemplo de Requisição

```bash
curl -s "http://localhost:3000/api/quotes/search?q=petr&assetClass=acao_br" \
  -H "Cookie: sb-...=..."
```

### Respostas

- **`200 OK`:**
  ```json
  {
    "items": [
      {
        "ticker": "PETR4",
        "name": "Petrobras PN",
        "assetClass": "acao_br"
      },
      {
        "ticker": "PETR3",
        "name": "Petrobras ON",
        "assetClass": "acao_br"
      }
    ]
  }
  ```
- **`400 Bad Request`:** `assetClass` ausente ou inválido (`{"error": "Informe um 'assetClass' válido."}`).
- **`401 Unauthorized`:** usuário não autenticado.

---

## Server Actions (`src/app/actions/`)

Mutações disparadas diretamente por formulários e diálogos da interface utilizam Next.js Server Actions:

| Arquivo | Funções Exportadas |
| :--- | :--- |
| `src/app/actions/auth.ts` | `signIn`, `signUp`, `signOut`, `saveThemePreference`, `saveHideBalancesPreference` |
| `src/app/actions/portfolio.ts` | `recordVariableTransaction`, `deleteVariableTransaction`, `getAssetTransactions`, `getAssetCorporateEvents`, `applyCorporateEvent`, `deleteCorporateEvent` *(com recálculo cronológico via `recalculateVariableAssetWithEvents`)*, `createFixedIncomeAsset`, `updateFixedIncomeAsset`, `redeemFixedIncomeAsset`, `deleteFixedIncomeAsset` *(as actions de Renda Fixa aceitam `isTaxExempt` / `is_tax_exempt` e `isEmergencyFund` / `is_emergency_fund`)* |
| `src/app/actions/dividends.ts` | `createManualDividend`, `confirmPendingDividend`, `dismissPendingDividend`, `deleteDividend`, `saveMonthlyIncomeGoal` *(valida meta `> 0` ou `null`, grava `monthly_income_goal` em `user_settings` via upsert e revalida `/proventos`)* |
| `src/app/actions/allocation.ts` | `saveAllocationPlan` *(valida as 8 classes com inteiros somando 100%, define `strategy_mode = "classes"`, salva `allocation_preset` e `allocation_targets` em `user_settings` e revalida `/carteira` e `/`)* |
| `src/app/actions/asset-plan.ts` | `loadFii100kPreset` *(carrega os 11 FIIs de `FII_100K_PRESET` em `portfolio_plan_items` e ativa `strategy_mode = "assets"` com meta `R$ 100.000` e aporte padrão `R$ 1.250`)*, `updateStrategyPlanSettings` *(atualiza `strategy_mode`, `patrimony_goal_brl`, `monthly_contribution_brl` e `cash_carryover_brl`)*, `upsertPlanItem` *(cria ou atualiza item da trilha por `id` ou `(user_id, ticker)`)*, `deletePlanItem`, `togglePlanItemStatus` *(`active`, `frozen`, `alert`)* e `saveChecklistState` *(persiste `checklist_state` normalizado por período em `user_settings`)* |

---

## Rotas SSR Autenticadas Adicionais

- **`GET /configuracoes/fiscal` (`src/app/(app)/configuracoes/fiscal/page.tsx`):** página Server Component autenticada (redireciona para `/login` sem sessão via `getAuthenticatedUser()`). Aceita o parâmetro de query opcional `?ano=YYYY` (`1990..2200`) e carrega os dados anuais via `getAnnualFiscalData(user.id, requestedYear)` em [`src/lib/fiscal/fiscal-service.ts`](../src/lib/fiscal/fiscal-service.ts), consultando `variable_assets`, `transactions`, `corporate_events`, `fixed_income_assets`, `dividends` (`confirmed`) e `quotes_cache` (`USDBRL=X`) para renderizar [`FiscalReportView`](../src/components/settings/fiscal-report-view.tsx).
