# Changelog

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [Não lançado]

### Adicionado
- Documentação completa do projeto (`README.md`, `docs/`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `LICENSE`, `CHANGELOG.md` e templates em `.github/`).

---

## [0.1.0] - 2026-12-11

### Adicionado
- **Autenticação e Sessão:** login e cadastro via Supabase Auth (`/login`), proteção de rotas com `src/proxy.ts` (Next.js 16) + validação `getUser()` no servidor.
- **Visão Geral (`/`):** patrimônio consolidado em BRL, resultado acumulado, variação diária, alocação percentual por classe e maiores posições.
- **Carteira (`/carteira`):** suporte a 7 classes de Renda Variável (`acao_br`, `fii`, `etf_br`, `bdr`, `stock_us`, `etf_us`, `cripto`) com recálculo de custódia/preço médio via trigger no PostgreSQL, além de Renda Fixa (`cdb`, `lci`, `lca`, `tesouro_selic`, `tesouro_ipca`, `tesouro_prefixado`, `debenture`, `outro`) com cálculo em base 252 dias úteis e suporte a resgates.
- **Coleta de Mercado e Cache:** atualização server-side via `yahoo-finance2`, `data-api.binance.vision` + fallback CoinGecko, AwesomeAPI (USD/BRL) e Banco Central SGS (`12`, `11`, `433`, `432`), com cache global em `quotes_cache` (TTL 15 min + janelas de pregão) e `macro_rates_cache` (TTL 12h).
- **Proventos (`/proventos`):** modelo híbrido com sincronização automática dos últimos 90 dias (`/api/dividends/sync`), fila de confirmação/descarte, lançamento manual e gráfico SVG dos últimos 12 meses.
- **Configurações e Exportação (`/configuracoes`):** tema claro/escuro/sistema e modo privacidade sincronizados em `user_settings`, sincronização manual com cooldown de 60s e exportação CSV padrão pt-BR (`/api/export/csv`) com proteção contra Formula Injection.
- **PWA e Deploy:** manifesto em `src/app/manifest.ts`, ícones gerados por `scripts/generate-icons.mjs`, suporte a *safe-area* no iOS/Android e configuração de região `gru1` em `vercel.json`.
