# Arquitetura e Fluxo de Dados

[← Índice da Documentação](./index.md) · [← README](../README.md)

O **Lastro** adota uma arquitetura **server-first** sobre Next.js 16.5 (App Router) com PWA instalável (`src/app/manifest.ts`), estética **Swiss Fintech 100% numérica/tabular** e persistência no Supabase (PostgreSQL + Auth + RLS). Toda comunicação com APIs de mercado externas ocorre exclusivamente no servidor (`import "server-only"`), evitando exposição de chaves e rate limits excessivos por usuário.

---

## Visão Geral dos Componentes

```mermaid
flowchart TD
    User["Navegador / PWA (iOS, Android, Desktop)"] --> Proxy["src/proxy.ts (Next.js 16) + updateSession()"]
    Proxy -->|"Sessao valida"| AppRoutes["App Router Server Components (/, /carteira, /proventos, /configuracoes) + loading.tsx"]
    Proxy -->|"Sem sessao"| Login["/login (Supabase Auth)"]

    AppRoutes -->|"Montagem silenciosa (force=false)"| AutoRefresh["PortfolioAutoRefresh -> POST /api/quotes/refresh"]
    AppRoutes -->|"Busca hibrida de tickers"| Combobox["TickerCombobox -> GET /api/quotes/search"]
    AppRoutes -->|"Mutacoes de UI"| Actions["Server Actions (auth.ts, portfolio.ts, dividends.ts, allocation.ts, asset-plan.ts)"]
    AppRoutes -->|"Sincronizacoes e Exportacao"| ApiRoutes["Route Handlers (runtime: nodejs)"]

    Actions --> SupabaseUser["Supabase Client (anon + cookie JWT / RLS)"]
    ApiRoutes --> SupabaseUser
    AppRoutes -->|"Leitura SSR 100% nao bloqueante"| PortfolioSvc["portfolio-service.ts, dividend-service.ts & fiscal-service.ts"]

    Combobox --> LocalCatalog["Catalogo Local (228 ativos, 0ms)"]
    Combobox -->|"Debounce 250ms"| SearchHandler["/api/quotes/search"]
    SearchHandler -->|"B3 / EUA (timeout 4s)"| Yahoo
    SearchHandler -->|"Cripto (cache 1h)"| Binance

    ApiRoutes --> QuoteSvc["quote-service.ts (TTL 15 min + market-hours.ts)"]
    ApiRoutes --> MacroSvc["macro-service.ts (TTL 12h + backfill)"]
    ApiRoutes --> DivSync["dividend-sync.ts (90 dias, concorrencia 3)"]

    QuoteSvc -->|"service_role (createAdminClient)"| QuotesCache[("quotes_cache")]
    MacroSvc -->|"service_role (createAdminClient)"| MacroCache[("macro_rates_cache")]
    SupabaseUser --> UserTables[("Tabelas RLS: user_settings, portfolio_plan_items, variable_assets, transactions, corporate_events, fixed_income_assets, dividends")]

    QuoteSvc -->|"B3 / EUA / FX"| Yahoo["yahoo-finance2 (lote + fallback individual)"]
    QuoteSvc -->|"Fallback FX USD/BRL"| Awesome["AwesomeAPI"]
    QuoteSvc -->|"Cripto primario"| Binance["Binance Vision (data-api.binance.vision)"]
    QuoteSvc -->|"Fallback Cripto"| CoinGecko["CoinGecko API"]
    MacroSvc -->|"Series 12, 11, 433, 432"| BCB["Banco Central do Brasil (API SGS)"]
    DivSync -->|"Eventos de dividendos"| Yahoo
```

---

## Camadas da Aplicação

### 1. Autenticação, Proxy e Defesa em Profundidade
- Em **Next.js 16.5**, o arquivo [`src/proxy.ts`](../src/proxy.ts) substitui o antigo `middleware.ts`, delegando para `updateSession()` em `src/lib/supabase/middleware.ts`.
- O *matcher* do proxy libera arquivos estáticos e artefatos de PWA (`manifest.webmanifest`, `icons/`, `sw.js`, imagens) para que o iOS consiga instalar o app sem redirecionamento de login.
- Dentro de `updateSession()`, a sessão é validada no servidor via `supabase.auth.getUser()` (nunca `getSession()`). Rotas de página sem usuário redirecionam para `/login`; rotas `/api/*` passam adiante para retornarem `401 Unauthorized` em JSON quando não autenticadas.
- Como segunda camada (*defesa em profundidade*), o layout autenticado `src/app/(app)/layout.tsx` e todas as páginas utilizam `getAuthenticatedUser()` (`React.cache`), enquanto Server Actions e Route Handlers validam novamente `supabase.auth.getUser()`.

### 2. Server Components, Server Actions e Route Handlers
- **Server Components (`src/app/(app)/**`):** renderizam o estado inicial diretamente no servidor via `getPortfolioSnapshot(user.id)`, `getPortfolioPlanData(user.id)`, `getUserAllocationSettings(user.id)`, `getDividendsOverview(user.id)` e `getAnnualFiscalData(user.id, requestedYear)` (`/configuracoes/fiscal`), sem expor lógica de cálculo ou chaves secretas ao cliente.
- **Server Actions (`src/app/actions/`):** concentram mutações de usuário:
  - `auth.ts`: `signIn`, `signUp`, `signOut`, preferências de tema e privacidade (`saveThemePreference`, `saveHideBalancesPreference`);
  - `portfolio.ts`: lançamento/exclusão de transações de Renda Variável, gestão de eventos corporativos (`getAssetCorporateEvents`, `applyCorporateEvent`, `deleteCorporateEvent` com recálculo via `recalculateVariableAssetWithEvents`) e CRUD/resgate de Renda Fixa;
  - `dividends.ts`: criação manual, confirmação, descarte, exclusão de proventos e persistência da meta de renda mensal (`saveMonthlyIncomeGoal`);
  - `allocation.ts`: persistência das metas de alocação por classe (`saveAllocationPlan`, definindo `strategy_mode = "classes"`);
  - `asset-plan.ts`: carga do preset oficial (`loadFii100kPreset`), configurações da trilha (`updateStrategyPlanSettings`), CRUD/status de `portfolio_plan_items` (`upsertPlanItem`, `deletePlanItem`, `togglePlanItemStatus`) e persistência do checklist (`saveChecklistState`).
- **Route Handlers (`src/app/api/**/route.ts`):** os **6 endpoints** utilizam `export const runtime = "nodejs"` por conta de `yahoo-finance2` (também declarado em `serverExternalPackages` no `next.config.ts`). Atendem consulta unitária (`/api/quotes/lookup`), busca híbrida (`/api/quotes/search`), refresh em lote (`/api/quotes/refresh`), sync do BCB (`/api/macro/sync`), sync de proventos (`/api/dividends/sync`) e download CSV (`/api/export/csv`).

---

## Otimizações de Performance e Experiência de Navegação

- **Deduplicação de autenticação via `React.cache` (`src/lib/supabase/server.ts`):** `getAuthenticatedUser()` envolve `supabase.auth.getUser()` com `cache(...)` do React, eliminando round-trips duplicados ao Supabase Auth dentro do mesmo ciclo de renderização RSC entre `(app)/layout.tsx` e a página ativa.
- **SSR 100% não bloqueante:** `getPortfolioSnapshot()` e `getPortfolioPlanData()` (`src/lib/portfolio/portfolio-service.ts`) nunca executam chamadas HTTP externas (`Yahoo`, `Binance`, `AwesomeAPI`, `BCB`) durante a renderização SSR de `/` e `/carteira`. O HTML inicial é entregue imediatamente usando apenas os dados persistidos em `quotes_cache` e `macro_rates_cache`, enquanto `<PortfolioAutoRefresh />` dispara `POST /api/quotes/refresh` (`force: false`) em segundo plano após a montagem — inclusive para tickers cadastrados em `portfolio_plan_items` que ainda possuam `0 cotas` em `variable_assets`.
- **Consulta condicional a `macro_rates_cache`:** quando o usuário não possui títulos ativos de Renda Fixa (`fixedAssets.length === 0`), `getPortfolioSnapshot()` ignora completamente a leitura de `macro_rates_cache`. Quando há Renda Fixa ativa, `resolveRequiredMacroSeries()` seleciona apenas os códigos SGS exigidos pelos indexadores presentes (`cdi`/`prefixado` → `12`; `selic` → `11`, `12`, `432`; `ipca` → `12`, `433`) e `resolveMacroStartDate()` filtra a partir do mês de aplicação mais antigo.
- **Skeletons nativos (`loading.tsx`) em todas as rotas:** todas as 4 rotas autenticadas (`src/app/(app)/loading.tsx`, `carteira/loading.tsx`, `proventos/loading.tsx` e `configuracoes/loading.tsx`) possuem boundaries dedicados de Suspense com skeletons alinhados ao layout real.
- **Feedback instantâneo de navegação (`useLinkStatus`):** `NavigationFeedbackProvider` e `useNavLinkPending` (`src/components/layout/navigation-feedback.tsx`) combinam estado otimista imediato (`0ms`) no clique com `useLinkStatus()` nativo do Next.js 16, exibindo uma barra superior esmeralda de `2px` (`#10B981`) e spinner discreto no item correspondente tanto na `Sidebar` quanto no **Floating Glass Pill Dock** (`BottomNav`) mobile.

---

## Estratégia de Cache e Janelas de Pregão

### Cotações (`quotes_cache` — `src/lib/market/market-hours.ts`)
O Lastro compartilha um cache global de cotações por símbolo (`quotes_cache`) atualizado via `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`). A função `shouldRefreshQuote(symbol, cached, force, now)` decide se um provedor externo deve ser consultado:

1. **Sem cache ou `force === true`:** atualiza imediatamente.
2. **Mercado aberto no segmento do ativo:** atualiza se `now - cached.updated_at >= 15 minutos` (`OPEN_MARKET_CACHE_TTL_MS`).
3. **Mercado fechado (`b3`, `us` ou `fx`):** retorna `false` (usa cache), **exceto** se `cached.updated_at` for anterior ao último fechamento oficial (`getLastMarketCloseMs`), garantindo a captura do preço de fechamento uma única vez após o término do pregão.

| Segmento | Padrão de `quoteSymbol` | Fuso Horário | Janela de Pregão | Dias |
| :--- | :--- | :--- | :--- | :--- |
| `b3` | `*.SA` (ex.: `PETR4.SA`) | `America/Sao_Paulo` | `09:55` às `18:20` | Seg–Sex |
| `us` | Demais sem sufixo (ex.: `AAPL`, `BRK-B`) | `America/New_York` *(c/ DST)* | `09:30` às `16:15` | Seg–Sex |
| `fx` | `USDBRL=X` (ou `*=X`) | `America/Sao_Paulo` | `00:00:00` às `23:59:59` | Seg–Sex |
| `crypto` | `*USDT` (ex.: `BTCUSDT`) | UTC / contínuo | 24 horas (TTL 15 min) | Todos os dias |

> [!TIP]
> Ao montar `/` ou `/carteira`, o componente cliente `PortfolioAutoRefresh` dispara uma chamada silenciosa `POST /api/quotes/refresh` com `force: false`. Se houver atualizações reais (`updatedCount > 0`), ele chama `router.refresh()` sem bloquear o carregamento inicial.

### Séries Macroeconômicas (`macro_rates_cache` — `src/lib/market/macro-service.ts`)
- Cache global com **TTL de 12 horas** (`MACRO_CACHE_TTL_MS`) para as 4 séries do SGS/BCB:
  - `12`: CDI diário (% a.d.)
  - `11`: Selic diária (% a.d.)
  - `433`: IPCA mensal (% a.m.)
  - `432`: Meta Selic (% a.a.)
- **Backfill histórico automático:** se o usuário possuir algum título de Renda Fixa com `applied_at` mais antigo que o início do cache (com margem de 7 dias), o serviço busca automaticamente a janela necessária (mínimo padrão de 3 anos).
- Séries diárias (`12`, `11`, `432`) são divididas em blocos de até **730 dias** (~2 anos) para respeitar os limites da API SGS do Banco Central.

---

## Provedores Gratuitos e Cadeia de Fallback

Todas as requisições externas de cotação/macro possuem timeout de **8 segundos** (`AbortSignal.timeout(8_000)`), enquanto a busca ao vivo em `/api/quotes/search` utiliza timeout curto de **4 segundos** para manter a UI responsiva. Falhas nunca quebram a renderização — quando há cache anterior disponível, o ativo é marcado como `isStale: true` / `stale: true`.

| Domínio | Provedor Primário | Fallback Automático | Observações do Código |
| :--- | :--- | :--- | :--- |
| **Busca de Tickers (`/api/quotes/search`)** | Catálogo local (`228` ativos, `0ms`) + Yahoo `search` (`4s`) / Binance Vision (`/ticker/price`, cache `1h`) | Retorna matches locais ou lista vazia (`200 OK`) | Permite informar código customizado no `TickerCombobox` mesmo offline |
| **Ações/FIIs/ETFs/BDRs (BR & EUA)** | `yahoo-finance2` em lote único (`quote(symbols)`) | Chamadas individuais concorrentes em blocos de 5 | Evita que 1 ticker inválido invalide o lote inteiro |
| **Câmbio (`USDBRL=X`)** | Yahoo Finance (`USDBRL=X`) | AwesomeAPI (`economia.awesomeapi.com.br/json/last/USD-BRL`) | Executado automaticamente quando `USDBRL=X` falha no lote do Yahoo |
| **Criptoativos (`*USDT`)** | Binance Vision (`data-api.binance.vision/api/v3/ticker/24hr`) | 1. Par individual na Binance (se lote der HTTP 400)<br>2. CoinGecko (`api.coingecko.com/api/v3/simple/price`) | `USDTUSDT` vai direto para CoinGecko (`tether`); mapa local com 15 moedas (`BTC`, `ETH`, `SOL`, `BNB`, `XRP`, `ADA`, `DOGE`, `AVAX`, `LINK`, `USDT`, `USDC`, `LTC`, `DOT`, `MATIC`/`POL`) |
| **Renda Fixa (Taxas)** | Banco Central do Brasil — API SGS | Preserva último cache em `macro_rates_cache` | Cálculo puro em `src/lib/market/fixed-income-calc.ts` (252 dias úteis) nunca produz `NaN`/`Infinity` |
| **Proventos** | Yahoo Finance `chart(..., { events: "div" })` | Símbolos com falha retornam em `failedSymbols` | Busca últimos 90 dias em blocos de concorrência 3 (exclui `cripto`) |

---

## Normalização de Símbolos (`src/lib/market/symbols.ts`)

| Classe (`AssetClass`) | Exemplo Digitado | `ticker` Salvo | `quoteSymbol` | Moeda Base |
| :--- | :--- | :--- | :--- | :---: |
| `acao_br`, `fii`, `etf_br`, `bdr` | `petr4` ou `HGLG11.SA` | `PETR4` / `HGLG11` | `PETR4.SA` / `HGLG11.SA` | `BRL` |
| `stock_us`, `etf_us` | `brk.b` / `voo` | `BRK.B` / `VOO` | `BRK-B` / `VOO` | `USD` |
| `cripto` | `btc`, `BTC-USD`, `BTC/USDT` | `BTC` | `BTCUSDT` | `USD` |

---

## Motor de Cálculo de Renda Fixa (`src/lib/market/fixed-income-calc.ts`)

- **Base anual:** `252` dias úteis (`BUSINESS_DAYS_PER_YEAR`).
- **Títulos resgatados (`status === "redeemed"`):** retornam `redeemed_amount` fixo com rendimento diário zerado.
- **Títulos vencidos:** o cálculo é limitado automaticamente à `maturity_at` caso ela seja anterior à data atual (`America/Sao_Paulo`).
- **Indexadores:**
  - `cdi`: acumulação diária da série `12` multiplicada por `rate / 100`.
  - `selic`: acumulação diária da série `11` multiplicada por `rate / 100`, com fallback para a série `432` (Meta Selic anual convertida para equivalente diário em base 252).
  - `prefixado`: fator diário `(1 + rate / 100)^(1/252)` aplicado sobre os dias úteis do período.
  - `ipca`: fator prefixado `(1 + rate / 100)^(1/252)` combinado com a variação pro-rata mensal da série `433` (IPCA).
- **Tributação líquida (`calculateFixedIncomeTaxes`):**
  - **IOF regressivo:** tabela oficial (Decreto nº 6.306/2007) para dias corridos `1..29` sobre o rendimento bruto (`96%` no dia 1 até `3%` no dia 29), zerado a partir do 30º dia corrido.
  - **IR regressivo:** aplicado sobre `grossYield - iofAmount` conforme o prazo corrido (`22,5%` até 180 dias; `20%` de 181 a 360 dias; `17,5%` de 361 a 720 dias; `15%` acima de 720 dias).
  - **Isenção (`is_tax_exempt`):** quando `true` (pré-marcado automaticamente na UI para LCI, LCA, CRI e CRA), zera IOF e IR (`netAmount = grossAmount`).
- **Status de vencimento (`calculateMaturityStatus`):** classifica títulos ativos com `maturity_at` em `"expired"` (`daysToMaturity < 0`), `"soon"` (`0 <= daysToMaturity <= 30`) ou `"ok"`.
- **Reserva de Emergência (`is_emergency_fund`):** compõe o Patrimônio Total (com indicação discreta de `Reserva` na Visão Geral), mas é excluída automaticamente de `strategyPatrimonyBrl` e `strategyClassTotals` nos cálculos de metas e rebalanceamento (`src/lib/portfolio/allocation-targets.ts`).

---

## Motor do Número Mágico (`src/lib/dividends/magic-number.ts`)

- A função pura `calculateMagicNumbers(activeVariableAssets, confirmedDividends, fxUsdBrl)` calcula o efeito **Bola de Neve** usando o **último provento unitário confirmado** (`amount_per_unit > 0`, desempate por `payment_date` e `created_at`).
- **Elegibilidade e moeda:** considera apenas posições ativas de Renda Variável (`quantity > 0`), exclui `cripto` e converte proventos em `USD` para `BRL` via `fxUsdBrl`.
- **Fórmula:** `magicNumber = Math.max(1, Math.ceil(currentPriceBrl / lastDividendPerUnitBrl))`, `missingQty` inteiro na B3 e com 2 casas decimais em `stock_us` / `etf_us`, além de `progressPct`, `estimatedCostBrl`, `selfBuyingUnits` e `achieved`.

---

## Motor da Trilha por Ativo e Piloto do Dia 10 (`src/lib/portfolio/asset-plan.ts`)

- **Avaliação da Trilha (`evaluateAssetPlan`):** função pura sem I/O que ordena os itens de `portfolio_plan_items` por `(phase_number, unlock_patrimony_brl, ticker)`, verifica o desbloqueio de cada ativo contra o patrimônio do plano (`calculatePlanPatrimonyBrl`), recalcula os pesos efetivos da fase atual preservando a proporção macro (**Papel vs. Tijolo**) do plano completo, calcula `currentPvp = livePriceBrl / vp_per_share` e `isOverPvpCap`, e apura `nextMilestone` e `goalProgress`.
- **Piloto do Dia 10 (`calculateDay10Orders`):** calcula ordens de compra **exclusivamente em cotas inteiras** sobre o saldo disponível (`Aporte + Dividendos + Sobra anterior`), aplicando a **Regra das 4 Travas**:
  1. **Trava 1 (Saúde):** ignora itens com `status === "frozen"` ou sem cotação válida (`missingQuoteTickers`).
  2. **Trava 2 (Fase & Atraso):** considera apenas itens desbloqueados e prioriza ativos recém-desbloqueados com `0 cotas` (quando já existe patrimônio), seguidos pelo maior déficit em `R$` e menor `P/VP`.
  3. **Trava 3 (Teto de P/VP):** bloqueia novas compras quando `currentPvp > max_pvp`, listando-os em `skippedByPvp`.
  4. **Trava 4 (Concentração & Troco):** limita a sugestão a até `maxAssetsPerMonth` (padrão `3`) ativos por mês e aplica a **Regra do Troco** (`minLeftoverToTopUp = 20`): enquanto a sobra for `> R$ 20`, adiciona `+1` cota inteira do ativo elegível mais acessível com déficit/menor `P/VP`.

---

## Motor Cronológico de Eventos Corporativos (`src/lib/portfolio/corporate-events.ts`)

- `reconstructPositionTimeline(transactions, corporateEvents, options)` reconstrói a posição histórica de um ativo até uma data de corte (`cutoffDate`), ordenando entradas no mesmo dia (`YYYY-MM-DD`) de forma determinística: `buy` (`0`) → evento corporativo `split`/`inplit` (`1`) → `sell` (`2`).
- **Invariante de custo:** ao aplicar um evento (`factor = ratio_to / ratio_from`), multiplica `quantity` pelo fator (com snap para inteiros dentro de `1e-7`), **mantém `totalInvested` exatamente inalterado** e recalcula `averagePrice = totalInvested / newQuantity`. Em grupamentos (`inplit` ou `factor < 1`) para `fii` e `acao_br`, sinaliza eventual fração residual (`fractionalWarning`).
- `previewCorporateEvent` calcula uma prévia instantânea do impacto antes da confirmação na UI sem alterar dados persistidos.

---

## Motor Fiscal Anual & IRPF ([`irpf-engine.ts`](../src/lib/fiscal/irpf-engine.ts) + [`fiscal-service.ts`](../src/lib/fiscal/fiscal-service.ts))

- `getAnnualFiscalData(userId, requestedYear)` busca em paralelo as tabelas do usuário (`variable_assets`, `transactions`, `corporate_events`, `fixed_income_assets`, `dividends` confirmados e `quotes_cache` para `USDBRL=X`) e delega a apuração pura para `calculateAnnualTaxReport`:
  - **Posição em `31/12`:** usa `reconstructPositionTimeline` com `cutoffDate = "{year}-12-31"` para que eventos corporativos de anos seguintes não distorçam o histórico de Bens e Direitos, gerando textos prontos de discriminação para Renda Variável e Renda Fixa ativa naquela data.
  - **Radar mensal de vendas e DARF:** apura vendas mensais em **FIIs** (`20%`, código `6015`, sem isenção mensal, com compensação cronológica de prejuízo acumulado) e **Ações BR** (isenção para vendas totais `<= R$ 20.000/mês`; `15%` sobre o lucro líquido compensado acima do limite). Adicionalmente, `calculateMonthBrazilStockSalesBrl` alimenta o alerta preventivo na tela `/carteira` quando vendas de Ações BR no mês ultrapassam `R$ 15.000`.
  - **Proventos anuais:** agrupa proventos confirmados do ano separando **Isentos** (`dividendo`, `rendimento_fii`, `bonificacao`, `outro`) e **JCP** (`jcp`).

---

## Ritual da Etapa 6 e Normalização de Período (`src/lib/portfolio/ritual-checklist.ts`)

- `normalizeChecklistState(raw, todayIso)` mantém listas separadas de itens concluídos para o ritual **mensal** (`YYYY-MM`, 4 itens) e **trimestral** (`YYYY-Q#`, 4 itens), resetando automaticamente a lista correspondente na virada de mês ou trimestre e persistindo em `user_settings.checklist_state` via `saveChecklistState`.
- `isVpStale90Days(updatedAt, referenceDateIso)` identifica ativos liberados na Trilha cujo `vp_per_share` não é atualizado há mais de `90` dias, exibindo o badge `VP >90d` na UI.

---

## Integração Contínua (CI — [`.github/workflows/ci.yml`](../.github/workflows/ci.yml))

- Executado em `push` e `pull_request` para `main` (com `concurrency` cancelando execuções anteriores da mesma branch) em `ubuntu-latest` com Node `22`.
- Valida em ordem: `npm ci`, os 4 scripts de testes unitários financeiros (`scripts/test-*.ts`), `npx tsc --noEmit`, `npm run lint` e `npm run build` (utilizando placeholders seguros para `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`, sem dependência de secrets reais).
