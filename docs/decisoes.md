# Decisões de Arquitetura (ADRs)

[← Índice da Documentação](./index.md) · [← README](../README.md)

Este documento registra as principais decisões técnicas tomadas no MVP do **Lastro**, todas verificáveis no código atual.

---

## ADR-01 — Proxy server-side e cache global no PostgreSQL

- **Contexto:** Consultar Yahoo Finance, Binance, CoinGecko, AwesomeAPI e Banco Central diretamente do navegador causaria problemas de CORS, múltiplas requisições repetidas por sessão e indisponibilidade em dispositivos móveis.
- **Decisão:** Concentrar toda coleta de mercado no servidor (`import "server-only"`) e persistir em tabelas de cache compartilhadas (`quotes_cache` com TTL de 15 min + janelas de pregão e `macro_rates_cache` com TTL de 12h), usando `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`).
- **Consequências:** O browser nunca se comunica com provedores externos, a página carrega rápido a partir do PostgreSQL e há proteção contra *rate limit* mesmo com múltiplos acessos.

---

## ADR-02 — Binance Vision (`data-api.binance.vision`) + região Vercel `gru1` + fallback CoinGecko

- **Contexto:** A API tradicional da Binance (`api.binance.com`) retorna `HTTP 451` em servidores hospedados nos EUA (região padrão de muitas clouds), além de aumentar a latência até a API do Banco Central no Brasil.
- **Decisão:** Utilizar o endpoint público de dados de mercado `https://data-api.binance.vision/api/v3/ticker/24hr`, fixar a região da Vercel em `gru1` (São Paulo) via `vercel.json` e manter fallback automático para a API gratuita da CoinGecko (`src/lib/market/providers/binance.ts`).
- **Consequências:** Cotações cripto funcionam sem chave de API paga, a estabilidade em produção melhora e requisições ao BCB/B3 ficam fisicamente mais próximas.

---

## ADR-03 — Preço médio e quantidade calculados por trigger no PostgreSQL

- **Contexto:** Lançar compras e vendas retroativas ou excluir lançamentos antigos exige recalcular toda a linha do tempo do ativo para manter o preço médio ponderado consistente e impedir saldo negativo.
- **Decisão:** A aplicação (`src/app/actions/portfolio.ts`) apenas insere ou exclui linhas em `transactions` e **nunca** atualiza `quantity` ou `average_price` diretamente em `variable_assets`, delegando o recálculo cronológico e a guarda de saldo negativo a um trigger no PostgreSQL ([`../supabase/schema.sql`](../supabase/schema.sql)).
- **Consequências:** Garantia transacional de consistência no banco, independentemente de concorrência na interface.

---

## ADR-04 — Modelo híbrido de proventos com envelope `__lastro_v1__` em `dividends.notes`

- **Contexto:** Proventos buscados automaticamente no Yahoo Finance trazem a `ex_date` e o valor unitário, mas nem sempre trazem a data efetiva de pagamento nem distinguem JCP líquido, rendimento de FII ou bonificação; além disso, o usuário precisa revisar antes de consolidar o caixa.
- **Decisão:** Combinar sincronização automática (`POST /api/dividends/sync` criando itens `pending_confirmation` com `externalKey` idempotente) com lançamento manual (`createManualDividend`), armazenando os metadados em um envelope JSON prefixado por `__lastro_v1__:` dentro de `dividends.notes` (`src/lib/dividends/dividend-meta.ts`), removido antes de exibir na UI ou exportar CSV.
- **Consequências:** Flexibilidade total para fila de confirmação, descarte e tipos de exibição sem exigir alterações estruturais imediatas na tabela `dividends`.

---

## ADR-05 — Gráficos em SVG/HTML puros e exportação CSV pt-BR segura

- **Contexto:** Bibliotecas completas de gráficos aumentam o tamanho do bundle mobile, e planilhas brasileiras (Excel pt-BR e Apple Numbers) frequentemente quebram acentuação ou colunas quando recebem CSV separado por vírgula e sem BOM.
- **Decisão:** Implementar o gráfico mensal de proventos em SVG puro com seleção por toque (`src/components/dividends/dividends-bar-chart.tsx`) e a alocação em barra HTML segmentada (`src/components/overview/allocation-card.tsx`); gerar CSV com BOM UTF-8 (`\uFEFF`), separador `;`, CRLF, vírgula decimal e sanitização contra *CSV/Formula Injection* (`src/lib/export/csv.ts`).
- **Consequências:** Bundle enxuto, ótima usabilidade em telas touch e exportações prontas para uso sem pós-processamento em planilhas.

---

## ADR-06 — `src/proxy.ts` (Next.js 16) e validação estrita com `getUser()`

- **Contexto:** No Next.js 16.5, `proxy.ts` substitui `middleware.ts`, e `supabase.auth.getSession()` no servidor não revalida o JWT contra o servidor de autenticação.
- **Decisão:** Usar `src/proxy.ts` chamando `updateSession()` com `supabase.auth.getUser()` (tratando falhas com *fail-closed* para `/login`), liberando ativos estáticos/PWA no matcher e repetindo a verificação em `src/app/(app)/layout.tsx`, Server Actions e Route Handlers.
- **Consequências:** Sessões inválidas ou expiradas são bloqueadas de forma segura antes da renderização de dados privados.
