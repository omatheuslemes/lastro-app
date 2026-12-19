# Changelog

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [1.5.1] - 2026-12-19

### Alterado
- **Polimento de hierarquia e legibilidade da Visão Geral (`/`):**
  - Barra superior unificada em 1 única linha (status do mercado à esquerda e botão compacto `+ Lançar` à direita, removendo o botão redundante `Carteira →`);
  - Card Hero simplificado exclusivamente para `PATRIMÔNIO TOTAL`, `Reserva` (quando houver) e linha única `Ganho total:` (`R$` e `%`), removendo ruído de curto prazo (`Variação do dia`) e duplicações da meta/fase;
  - Subtexto do KPI `Total Investido` refinado para `Total aportado`;
  - Card `AllocationCard` consolidado como dono único da jornada: cabeçalho `Trilha FIIs · Fase N (X/11)` + `Piloto Dia 10 →`, sublinha compacta `Meta R$ 100 mil · X,X%` (também disponível no modo Por Classe), rodapé de próximo gatilho sem truncamento de valores monetários e novo suporte `compact` em `<Money />` (`formatCompactBRL`) com respeito integral ao modo privacidade;
  - `TopPositionsCard` exibindo metadado curto de classe e quantidade (`FII · 1 cota`, `Ação BR · 10 ações`) em vez da razão social longa da B3.

---

## [1.5.0] - 2026-12-19

### Adicionado
- **Eventos Corporativos (`corporate_events` + `src/lib/portfolio/corporate-events.ts`):** nova tabela `corporate_events` com RLS e `GRANT`s, registro de desdobramentos (`split`) e grupamentos (`inplit`) no detalhe do ativo via `applyCorporateEvent` / `deleteCorporateEvent` (`src/app/actions/portfolio.ts`), prévia instantânea (`previewCorporateEvent`), manutenção exata do custo total investido e recálculo cronológico determinístico (`buy` → evento → `sell`) tanto no PostgreSQL (`public.recalculate_variable_asset`) quanto em `reconstructPositionTimeline`.
- **Resumo Fiscal & IRPF (`/configuracoes/fiscal`):** nova rota autenticada (`src/app/(app)/configuracoes/fiscal/page.tsx`) alimentada por `getAnnualFiscalData` (`src/lib/fiscal/fiscal-service.ts`), `calculateAnnualTaxReport` (`src/lib/fiscal/irpf-engine.ts`) e `FiscalReportView` (`src/components/settings/fiscal-report-view.tsx`) com:
  - Posição consolidada em `31/12` (Renda Variável imune a eventos corporativos posteriores + Renda Fixa ativa) e cópia de discriminação individual ou total para o programa da Receita Federal;
  - Radar mensal de vendas e DARF: FIIs (`20%`, código `6015`, com compensação de prejuízo acumulado) e Ações BR (isenção até `R$ 20.000/mês`, `15%` acima do teto, e alerta preventivo acima de `R$ 15.000/mês` em `/carteira` via `calculateMonthBrazilStockSalesBrl`);
  - Proventos anuais confirmados separados entre Isentos e JCP.
- **Ritual da Etapa 6 & Alerta `VP >90d` (`src/lib/portfolio/ritual-checklist.ts`):** nova coluna `checklist_state` (`jsonb`) em `user_settings`, Server Action `saveChecklistState` em `src/app/actions/asset-plan.ts`, card colapsável mensal/trimestral com reset automático na virada de período (`YYYY-MM` / `YYYY-Q#`) e badge `VP >90d` (`isVpStale90Days`) para ativos liberados na Trilha.
- **Suíte de testes & CI (`.github/workflows/ci.yml`):** nova suíte `scripts/test-fiscal-and-events.ts` cobrindo Eventos Corporativos, IRPF/DARF, Proventos e Checklist, e pipeline automatizado no GitHub Actions validando os 4 scripts de teste, `npx tsc --noEmit`, `npm run lint` e `npm run build`.

---

## [1.4.0] - 2026-12-17

### Adicionado
- **Trilha por Ativo (`portfolio_plan_items` + `user_settings`):** nova tabela `portfolio_plan_items` (com fases, gatilho patrimonial `unlock_patrimony_brl`, `vp_per_share`, `max_pvp` e status `active` / `frozen` / `alert`) e colunas `strategy_mode`, `patrimony_goal_brl`, `monthly_contribution_brl` e `cash_carryover_brl` em `user_settings`, com Server Actions em `src/app/actions/asset-plan.ts`.
- **Preset em 1 clique Trilha FIIs R$ 100k (`FII_100K_PRESET`):** 11 FIIs (40% Papel / 60% Tijolo) distribuídos em 4 fases progressivas de desbloqueio patrimonial, carregados em 1 clique via `loadFii100kPreset`.
- **Piloto do Dia 10 (`calculateDay10Orders` e `AssetPlanView`):** motor em `src/lib/portfolio/asset-plan.ts` aplicando a **Regra das 4 Travas** em cotas inteiras (`Aporte + Dividendos + Sobra anterior`), regra do troco (`> R$ 20`), persistência de sobra de caixa, congelamento em 1 toque, links diretos para Investidor10 e Fundos.NET e atalho `+ Lançar` pré-preenchido; na Visão Geral (`/`), faixa de Meta Patrimonial no Hero, resumo macro Papel vs. Tijolo e lista de ativos liberados na fase (inclusive com `0 cotas`).
- **Suíte de testes da Trilha por Ativo (`scripts/test-asset-plan.ts`):** cobertura unitária de integridade do preset, Mês 1 com `R$ 0` investido, desbloqueio da Fase 2, trava de congelamento (`frozen`), trava de teto de P/VP e edge cases.

### Alterado
- **Cotações ao vivo para ativos do plano zerados:** `POST /api/quotes/refresh` e `getPortfolioPlanData` passaram a incluir os tickers cadastrados em `portfolio_plan_items` mesmo antes da primeira compra em `variable_assets`, mantendo o SSR 100% não bloqueante via leitura exclusiva de `quotes_cache`.

---

## [1.3.0] - 2026-12-11

### Adicionado
- **Reserva de Emergência separada das metas:** nova flag `is_emergency_fund` em `fixed_income_assets`, indicação discreta de `Reserva` no Patrimônio Total da Visão Geral (`/`) e exclusão automática da reserva na base de cálculo das metas (`strategyPatrimonyBrl` e `strategyClassTotals` em `allocation-targets.ts`).
- **Renda Fixa Líquida (IOF + IR regressivo) & Vencimento:** motor tributário oficial (`calculateFixedIncomeTaxes` em `src/lib/market/fixed-income-calc.ts`) com IOF regressivo nos dias `1..29` (Decreto nº 6.306/2007) e IR regressivo (`22,5%` a `15%`), suporte a títulos isentos (`is_tax_exempt`, pré-marcado automaticamente na UI para LCI/LCA/CRI/CRA) e badges de vencimento próximo (`<= 30 dias`) ou vencido (`calculateMaturityStatus`).
- **Meta de Renda Mensal (`IncomeGoalCard`):** coluna `monthly_income_goal` em `user_settings` e Server Action `saveMonthlyIncomeGoal` em `src/app/actions/dividends.ts`.
- **Número Mágico / Bola de Neve (`MagicNumberCard`):** seletor segmentado **Ranking por Ativo | Número Mágico** em `/proventos` alimentado por `calculateMagicNumbers` (`src/lib/dividends/magic-number.ts`) usando o último provento unitário confirmado.

### Alterado
- **Suítes de verificação e documentação:** ampliação de `scripts/test-market-calc.ts` (tributação IOF/IR, isenção fiscal, vencimento e hook `registerHooks` nativo) e `scripts/test-allocation-calc.ts` (exclusão da Reserva de Emergência e Número Mágico), além da sincronização completa da documentação para a v1.3.

---

## [1.2.0] - 2026-12-11

### Adicionado
- **Visão Geral estratégica (`/`):** card unificado da **Estratégia Ativa** (`AllocationCard`) exibindo todas as classes da estratégia (inclusive zeradas), valor faltante em `R$` sem vender ativos (*Para equilibrar sem vender* via `calculateStrategyGap`) e atalho em 1 toque para lançar diretamente em classes zeradas.
- **Resumo Mensal tabular (`DividendsMonthlyTable`):** exibição 100% numérica dos proventos mensais com alternância rápida entre os últimos `6` e `12` meses em `/proventos`.

### Alterado
- **Estética Swiss Fintech 100% numérica/tabular (zero gráficos):** simplificação da Visão Geral (`/`) para Patrimônio Total, **2 KPIs compactos** (*Total Investido* e *Proventos no Mês*), Estratégia Ativa e Maiores Posições; remoção definitiva de componentes visuais de gráficos na interface.
- **Sincronização da documentação:** atualização completa de `README.md`, `CHANGELOG.md` e `docs/*` refletindo 100% do estado real do código, banco de dados, APIs e decisões arquiteturais.

---

## [1.1.0] - 2026-12-11

### Adicionado
- **Metas de Alocação e Calculadora de Aporte (`/carteira?aba=metas`):** nova aba **Metas & Aporte** (`AllocationPlanView`) com 3 presets de referência educacional (*Blindada (All Weather)*, *Renda Passiva BR* e *Crescimento Global*), editor personalizado de percentuais (soma exata de 100%), persistência em `user_settings` (`allocation_preset` e `allocation_targets` JSONB via `saveAllocationPlan`) e calculadora de rebalanceamento somente por compra (`calculateRebalancePlan` com fechamento exato ao centavo).
- **Proventos v2 (`/proventos`):** 4º KPI **Yield on Cost (12m)** calculado sobre o custo elegível de Renda Variável ativa (excluindo cripto) e **Ranking por Ativo** (`DividendsRankingCard`) com filtros `12 meses`, `Este ano` e `Tudo` (`computeDividendsAnalytics`).
- **Suíte de testes de alocação e proventos:** adição de `scripts/test-allocation-calc.ts` validando metas, `calculateRebalancePlan`, `calculateStrategyGap` e `computeDividendsAnalytics`.

---

## [1.0.0] - 2026-12-11

### Adicionado
- **Busca híbrida de tickers (`TickerCombobox` + `GET /api/quotes/search`):** busca instantânea (`0ms`) no catálogo local de **228 ativos** (BR/EUA/Cripto) combinada com consulta debounced (`250ms`) ao Yahoo Finance `search` (timeout de 4s) e lista de pares `*USDT` da Binance Vision (cache em memória de 1h), com lista inline estável no iOS Safari e fallback silencioso.
- **Navegação mobile e feedback instantâneo:** novo **Floating Glass Pill Dock** (`BottomNav`) em telas mobile respeitando *safe-area*, skeletons `loading.tsx` nativos em todas as 4 rotas autenticadas (`/`, `/carteira`, `/proventos`, `/configuracoes`) e barra superior esmeralda (`#10B981`) integrada a `useLinkStatus`.
- **Migração de privilégios (`supabase/migrations/20261211_fix_grants.sql`):** script idempotente para corrigir `GRANT`s e RLS em projetos pré-existentes (`42501: permission denied`).

### Alterado
- **Alinhamento ao schema oficial do PostgreSQL (`supabase/schema.sql`):** consolidação de 9 tipos `ENUM` nativos, colunas nativas em `dividends` (incluindo `external_key`, `payment_date`, `dividend_type`, `status`, `source`), `unit_price`/`executed_at` em `transactions`, `total_invested` mantido por trigger em `variable_assets`, e `maturity_at`/`issuer NOT NULL` em `fixed_income_assets`.
- **Otimizações de SSR e Banco:** deduplicação de autenticação via `getAuthenticatedUser()` (`React.cache`), renderização SSR 100% não bloqueante em `/` e `/carteira`, leitura condicional de `macro_rates_cache` (ignorada quando não há Renda Fixa ativa) e responsividade refinada para viewports de `375px`.

---

## [0.1.0] - 2026-12-11

### Adicionado
- **Autenticação e Sessão:** login e cadastro via Supabase Auth (`/login`), proteção de rotas com `src/proxy.ts` (Next.js 16) + validação `getUser()` no servidor.
- **Visão Geral (`/`):** patrimônio consolidado em BRL, resultado acumulado, variação diária, alocação percentual por classe e maiores posições.
- **Carteira (`/carteira`):** suporte a 7 classes de Renda Variável (`acao_br`, `fii`, `etf_br`, `bdr`, `stock_us`, `etf_us`, `cripto`) com recálculo de custódia/preço médio via trigger no PostgreSQL, além de Renda Fixa (`cdb`, `lci`, `lca`, `tesouro_selic`, `tesouro_ipca`, `tesouro_prefixado`, `debenture`, `outro`) com cálculo em base 252 dias úteis e suporte a resgates.
- **Coleta de Mercado e Cache:** atualização server-side via `yahoo-finance2`, `data-api.binance.vision` + fallback CoinGecko, AwesomeAPI (USD/BRL) e Banco Central SGS (`12`, `11`, `433`, `432`), com cache global em `quotes_cache` (TTL 15 min + janelas de pregão) e `macro_rates_cache` (TTL 12h).
- **Proventos (`/proventos`):** modelo híbrido com sincronização automática dos últimos 90 dias (`/api/dividends/sync`), fila de confirmação/descarte, lançamento manual e histórico mensal dos últimos 12 meses.
- **Configurações e Exportação (`/configuracoes`):** tema claro/escuro/sistema e modo privacidade sincronizados em `user_settings`, sincronização manual com cooldown de 60s e exportação CSV padrão pt-BR (`/api/export/csv`) com proteção contra Formula Injection.
- **PWA e Deploy:** manifesto em `src/app/manifest.ts`, ícones PWA em `public/icons/`, suporte a *safe-area* no iOS/Android e configuração de região `gru1` em `vercel.json`.
