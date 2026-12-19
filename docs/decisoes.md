# Decisões de Arquitetura (ADRs)

[← Índice da Documentação](./index.md) · [← README](../README.md)

Este documento registra as principais decisões técnicas tomadas no **Lastro**, todas verificáveis no código atual.

---

## ADR-01 — Proxy server-side e cache global no PostgreSQL

- **Contexto:** Consultar Yahoo Finance, Binance, CoinGecko, AwesomeAPI e Banco Central diretamente do navegador causaria problemas de CORS, múltiplas requisições repetidas por sessão e indisponibilidade em dispositivos móveis.
- **Decisão:** Concentrar toda coleta de mercado no servidor (`import "server-only"`) e persistir em tabelas de cache compartilhadas (`quotes_cache` com TTL de 15 min + janelas de pregão e `macro_rates_cache` com TTL de 12h), usando `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`), além de manter a renderização SSR 100% não bloqueante (sem fetch externo durante SSR).
- **Consequências:** O browser nunca se comunica com provedores externos, as páginas carregam rápido a partir do PostgreSQL e há proteção contra *rate limit* mesmo com múltiplos acessos.

---

## ADR-02 — Binance Vision (`data-api.binance.vision`) + região Vercel `gru1` + fallback CoinGecko

- **Contexto:** A API tradicional da Binance (`api.binance.com`) retorna `HTTP 451` em servidores hospedados nos EUA (região padrão de muitas clouds), além de aumentar a latência até a API do Banco Central no Brasil.
- **Decisão:** Utilizar os endpoints públicos de dados de mercado `https://data-api.binance.vision/api/v3/ticker/24hr` (cotações) e `/api/v3/ticker/price` (busca de símbolos), fixar a região da Vercel em `gru1` (São Paulo) via `vercel.json` e manter fallback automático para a API gratuita da CoinGecko (`src/lib/market/providers/binance.ts`).
- **Consequências:** Cotações cripto funcionam sem chave de API paga, a estabilidade em produção melhora e requisições ao BCB/B3 ficam fisicamente mais próximas.

---

## ADR-03 — Preço médio, quantidade e `total_invested` calculados por trigger no PostgreSQL

- **Contexto:** Lançar compras e vendas retroativas ou excluir lançamentos antigos exige recalcular toda a linha do tempo do ativo para manter o preço médio ponderado consistente e impedir saldo negativo.
- **Decisão:** A aplicação (`src/app/actions/portfolio.ts`) apenas insere ou exclui linhas em `transactions` e **nunca** atualiza `quantity`, `average_price` ou `total_invested` diretamente em `variable_assets`, delegando o recálculo cronológico e a guarda de saldo negativo a um trigger no PostgreSQL ([`../supabase/schema.sql`](../supabase/schema.sql)).
- **Consequências:** Garantia transacional de consistência no banco, independentemente de concorrência na interface.

---

## ADR-04 — Modelo híbrido de proventos com colunas nativas e ENUMs no PostgreSQL

- **Contexto:** Proventos buscados automaticamente no Yahoo Finance trazem a `ex_date` e o valor unitário, mas nem sempre trazem a data efetiva de pagamento nem distinguem JCP líquido, rendimento de FII ou bonificação; além disso, o usuário precisa revisar antes de consolidar o caixa e evitar duplicidades entre sincronizações.
- **Decisão:** Consolidar o schema oficial da tabela `dividends` com colunas nativas e tipos `ENUM` (`dividend_type`, `dividend_status`, `dividend_source`, `currency_code`, além de `ex_date`, `payment_date`, `quantity_at_ex`, `amount_per_unit`, `total_net_amount` e `external_key` para deduplicação idempotente em `POST /api/dividends/sync`), combinando fila de confirmação (`pending_confirmation`) com lançamento manual (`createManualDividend`) e preservando `notes` apenas para observações livres do usuário.
- **Consequências:** Consultas SQL diretas e indexadas por `(user_id, payment_date DESC)`, integridade tipada no banco e ausência de metadados embutidos em campos de texto.

---

## ADR-05 — Exportação CSV padrão pt-BR segura contra *Formula Injection*

- **Contexto:** Planilhas brasileiras (Microsoft Excel pt-BR e Apple Numbers) frequentemente quebram acentuação ou colunas quando recebem CSV separado por vírgula e sem BOM, além do risco de execução de fórmulas em células iniciadas por caracteres especiais.
- **Decisão:** Centralizar a exportação em [`src/lib/export/csv.ts`](../src/lib/export/csv.ts) gerando CSV com BOM UTF-8 (`\uFEFF`), separador `;`, quebra de linha `CRLF`, vírgula decimal sem separador de milhar e sanitização de campos iniciados por `=`, `+`, `-`, `@`, `\t` ou `\r`.
- **Consequências:** Arquivos `portfolio`, `transactions` e `dividends` abrem diretamente no Excel e Numbers sem pós-processamento nem riscos de injeção de fórmula.

---

## ADR-06 — `src/proxy.ts` (Next.js 16) e validação estrita com `getAuthenticatedUser`

- **Contexto:** No Next.js 16.5, `proxy.ts` substitui `middleware.ts`, e `supabase.auth.getSession()` no servidor não revalida o JWT contra o servidor de autenticação; por outro lado, repetir `getUser()` no layout e em cada Server Component adicionava latência desnecessária no SSR.
- **Decisão:** Usar `src/proxy.ts` chamando `updateSession()` com `supabase.auth.getUser()` (tratando falhas com *fail-closed* para `/login`), liberando ativos estáticos/PWA no matcher, e deduplicar a verificação em Server Components via `getAuthenticatedUser()` (`React.cache` em `src/lib/supabase/server.ts`), mantendo checagens independentes nas Server Actions e Route Handlers.
- **Consequências:** Sessões inválidas ou expiradas são bloqueadas com segurança sem multiplicar round-trips de autenticação durante a renderização de páginas.

---

## ADR-07 — Interface 100% numérica e tabular (estética Swiss Fintech, zero gráficos)

- **Contexto:** Gráficos em telas móveis estreitas (`375px`) ocupam grande área vertical, exigem toque exploratório (*hover/scrub*) para revelar valores exatos e adicionam complexidade visual e peso de bundle com baixo retorno prático para acompanhamento patrimonial.
- **Decisão:** Adotar uma estética **Swiss Fintech 100% numérica e tabular** em todo o aplicativo (tipografia tabular via `font-numeric`), consolidando a estratégia e a alocação em listas limpas (`AllocationCard` na Visão Geral) e exibindo o histórico mensal de proventos na tabela `DividendsMonthlyTable` (`6` ou `12` meses) e no `DividendsRankingCard`.
- **Consequências:** Densidade informacional superior em `375px`, leitura imediata de valores exatos em `R$` e `%`, zero dependência de bibliotecas de visualização e bundle cliente enxuto.

---

## ADR-08 — Rebalanceamento somente por compra e exclusão da Reserva de Emergência (metas em JSONB + funções puras)

- **Contexto:** Sugerir vendas para reequilibrar uma carteira pessoal gera custos operacionais e potenciais eventos tributáveis (IR sobre ganho de capital). Além disso, incluir a Reserva de Emergência nas metas de longo prazo distorceria o percentual-alvo de Renda Fixa estratégica, e cálculos financeiros precisam de comportamento previsível mesmo em carteiras vazias ou com centavos quebrados.
- **Decisão:** Persistir o plano de alocação em `user_settings` (`allocation_preset` + `allocation_targets` em `jsonb`, validados por `validateAllocationTargets` para somar exatamente `100%` via `saveAllocationPlan`), oferecer 3 presets educacionais (*Blindada (All Weather)*, *Renda Passiva BR* e *Crescimento Global*) mais edição personalizada, excluir automaticamente títulos com `is_emergency_fund = true` da base `strategyPatrimonyBrl` / `strategyClassTotals` (mantendo-os apenas no Patrimônio Total), e concentrar toda a matemática em funções puras sem I/O em [`src/lib/portfolio/allocation-targets.ts`](../src/lib/portfolio/allocation-targets.ts) (`calculateRebalancePlan` com fechamento exato ao centavo e `calculateStrategyGap` para calcular *Para equilibrar sem vender*).
- **Consequências:** O aplicativo nunca sugere vendas, preserva a Reserva de Emergência separada da alocação estratégica, orienta diretamente onde aportar o próximo capital e mantém toda a lógica financeira coberta por asserções determinísticas em `scripts/test-allocation-calc.ts`.

---

## ADR-09 — Busca híbrida de tickers (catálogo local `0ms` + `/api/quotes/search` debounced)

- **Contexto:** Digitar códigos exatos de ativos (especialmente BDRs, ETFs, stocks EUA e pares cripto) gera fricção no cadastro, enquanto popovers flutuantes baseados em *portal* costumam falhar ao rolar listas em teclados virtuais do iOS Safari.
- **Decisão:** Implementar o componente [`TickerCombobox`](../src/components/portfolio/ticker-combobox.tsx) com lista inline embutida no fluxo do modal (sem portal), filtrando instantaneamente (`0ms`) um catálogo local de **228 ativos** (`src/lib/market/ticker-catalog.ts`) e disparando busca complementar debounced (`250ms`) em `GET /api/quotes/search` (Yahoo Finance `search` com timeout de `4s` e cache em memória de `1h` da Binance Vision), sempre permitindo o uso de um código customizado caso o usuário prefira.
- **Consequências:** Experiência instantânea ao digitar os ativos mais comuns, descoberta por nome da empresa para ativos fora do catálogo local, estabilidade total no iOS Safari e resiliência silenciosa caso provedores externos falhem.

---

## ADR-10 — Cálculo tributário de Renda Fixa (IOF + IR regressivo) no servidor sem dependência externa

- **Contexto:** Exibir apenas o saldo bruto na Renda Fixa superestima o poder de compra real de títulos de curto e médio prazo (especialmente nos primeiros 29 dias de IOF e na alíquota de 22,5% a 15% de IR), enquanto consultar calculadoras externas adicionaria latência e fragilidade.
- **Decisão:** Implementar `calculateFixedIncomeTaxes` e `calculateMaturityStatus` como funções puras em [`src/lib/market/fixed-income-calc.ts`](../src/lib/market/fixed-income-calc.ts) com a tabela oficial de IOF regressivo (dias `1..29`), tabela regressiva de IR (`22,5%` até `15%`), suporte a títulos isentos (`is_tax_exempt`, pré-marcado automaticamente na UI para LCI/LCA/CRI/CRA) e alertas de vencimento (`<= 30 dias` / vencido).
- **Consequências:** O saldo líquido estimado é apurado no servidor de forma determinística e instantânea, sem chamadas externas extras, com cobertura completa em `scripts/test-market-calc.ts`.

---

## ADR-11 — Número Mágico baseado no último provento unitário confirmado

- **Contexto:** Calcular o efeito Bola de Neve usando a média dos últimos 12 meses distorce severamente carteiras recém-montadas ou ativos que pagaram apenas 1 ou 2 eventos no período (dividindo um pagamento pontual por 12 e inflando artificialmente a meta de cotas).
- **Decisão:** Em [`src/lib/dividends/magic-number.ts`](../src/lib/dividends/magic-number.ts), `calculateMagicNumbers` utiliza o **último provento unitário confirmado** (`amount_per_unit > 0`, ordenado por `payment_date` e `created_at`), convertendo `USD` via `fxUsdBrl`, excluindo `cripto` e aplicando `Math.ceil(currentPriceBrl / lastDividendPerUnitBrl)` com arredondamento adequado para classes inteiras (B3) e fracionárias (`stock_us`/`etf_us`).
- **Consequências:** Carteiras novas e ativos de pagamento recente exibem metas realistas desde o primeiro provento confirmado, com validação pura em `scripts/test-allocation-calc.ts`.

---

## ADR-12 — Valor Patrimonial por cota (`vp_per_share`) editável pelo usuário para cálculo de P/VP

- **Contexto:** Consultar `bookValue` em APIs gratuitas como o Yahoo Finance resulta frequentemente em valores ausentes ou desatualizados para FIIs brasileiros, enquanto fazer *scraping* de portais terceiros em funções Serverless na Vercel é frágil e sujeito a bloqueios.
- **Decisão:** Armazenar `vp_per_share` diretamente em `portfolio_plan_items` (com valores de referência no preset `FII_100K_PRESET` e edição trimestral pelo usuário na UI, com links diretos para Investidor10 e Fundos.NET). O Lastro calcula `P/VP = Cotação ao vivo ÷ VP salvo` dentro de `evaluateAssetPlan`.
- **Consequências:** O cálculo de P/VP e a trava de teto (`max_pvp`) funcionam de forma determinística, instantânea e sem risco de quebra por bloqueio externo.

---

## ADR-13 — Convivência entre Estratégia por Classe e Trilha por Ativo (sem 5ª aba)

- **Contexto:** O Floating Glass Pill Dock no mobile foi projetado para 4 rotas principais (`/`, `/carteira`, `/proventos`, `/configuracoes`). Adicionar uma 5ª aba dedicada para a Trilha por Ativo degradaria a ergonomia em telas estreitas (`375px`) e fragmentaria o planejamento de aportes.
- **Decisão:** Manter os dois modos convivendo dentro de `/carteira?aba=metas` por meio do seletor **`Por Classe`** | **`Por Ativo (Trilha)`**, controlados por `user_settings.strategy_mode` (`'classes' | 'assets'`), refletindo automaticamente no `AllocationCard` e no Hero da Visão Geral (`/`).
- **Consequências:** As 4 abas do dock mobile são preservadas e o usuário pode operar aportes em cotas inteiras por fases sem perder ou sobrescrever suas metas macro por classe.

---

## ADR-14 — Eventos corporativos como trilha cronológica separada (sem mutar transações antigas)

- **Contexto:** Aplicar um desdobramento (`split`) ou grupamento (`inplit`) multiplicando diretamente as linhas antigas em `transactions` destruiria a rastreabilidade das notas de corretagem originais e faria com que eventos de anos posteriores corrompessem a posição histórica em `31/12` de anos anteriores no IRPF.
- **Decisão:** Registrar splits e inplits na tabela dedicada `corporate_events` (por `user_id`, `ticker` e `asset_class`) e intercalá-los cronologicamente (`buy` → evento → `sell`) tanto no trigger `public.recalculate_variable_asset` quanto na função pura [`reconstructPositionTimeline`](../src/lib/portfolio/corporate-events.ts), mantendo o custo total investido inalterado e permitindo reversão limpa ao excluir o evento.
- **Consequências:** O histórico original de compras/vendas permanece intacto, a apuração fiscal de anos anteriores em `31/12` fica imune a eventos futuros e o preço médio atual continua 100% consistente.

---

## ADR-15 — Resumo Fiscal como ferramenta de conferência sob `/configuracoes/fiscal`

- **Contexto:** Consolidar Bens e Direitos em `31/12`, radar mensal de DARF e proventos anuais agrega alto valor no período de declaração de IRPF, mas criar uma 5ª aba no dock mobile quebraria a ergonomia da navegação principal (ADR-13), e o Lastro não substitui relatórios oficiais da B3/corretoras.
- **Decisão:** Posicionar o Resumo Fiscal & IRPF como sub-rota autenticada `/configuracoes/fiscal` (acessada a partir de `/configuracoes`), alimentada pelo motor puro [`irpf-engine.ts`](../src/lib/fiscal/irpf-engine.ts) e [`fiscal-service.ts`](../src/lib/fiscal/fiscal-service.ts), exibindo aviso explícito de que os cálculos têm caráter auxiliar de conferência frente aos informes oficiais da B3 e das corretoras.
- **Consequências:** As 4 abas do Floating Glass Pill Dock permanecem intactas, o usuário ganha um relatório completo de conferência fiscal e os limites de responsabilidade frente aos documentos oficiais ficam claros.
