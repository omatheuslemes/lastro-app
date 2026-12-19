# Lastro

Aplicação web e PWA *mobile-first* com estética **Swiss Fintech 100% numérica e tabular (zero gráficos)** para acompanhamento pessoal de carteira de investimentos — consolidando Renda Variável (Brasil e EUA), Criptoativos, Renda Fixa indexada ao Banco Central e Proventos em uma única visão em BRL.

[![Licença: MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-10b981.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16.5.1-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-20232a?logo=react&logoColor=61dafb)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.3-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_Auth-3ecf8e?logo=supabase&logoColor=white)](https://supabase.com/)

---

## Funcionalidades principais

- **Visão Geral estratégica (`/`):** Patrimônio Total (com variação do dia, ganho acumulado e indicação discreta de `Reserva` quando houver títulos marcados como Reserva de Emergência), **faixa de Meta Patrimonial no Hero** (`Meta · % · Faltam R$`) e fase atual / próximo gatilho de desbloqueio quando a **Trilha por Ativo** está ativa, **2 KPIs compactos** (*Total Investido* e *Proventos no Mês*), card unificado da **Estratégia Ativa** (`AllocationCard` exibindo todas as classes no modo **Por Classe** — com *Para equilibrar sem vender* — ou o resumo macro **Papel vs. Tijolo** e a lista dos ativos liberados na fase no modo **Por Ativo**, inclusive com `0 cotas` abrindo o cadastro pré-preenchido) e **Maiores Posições** (`TopPositionsCard`).
- **Carteira (`/carteira`) em duas abas:**
  - **Posições:**
    - **Renda Variável (7 classes) & Eventos Corporativos (Split / Inplit):** Ações BR (`acao_br`), FIIs (`fii`), ETFs BR (`etf_br`), BDRs (`bdr`), Stocks EUA (`stock_us`), ETFs EUA (`etf_us`) e Cripto (`cripto`), com normalização automática de ticker, recálculo cronológico (`buy` → evento → `sell`) de quantidade, preço médio e `total_invested`, registro de desdobramentos e grupamentos no detalhe do ativo com prévia instantânea, custo total inalterado e reversão ao excluir, além de alerta preventivo quando vendas de Ações BR no mês superam `R$ 15.000`.
    - **Renda Fixa Líquida & Vencimento (8 tipos inferidos / 4 indexadores):** CDB, LCI, LCA, Tesouro Selic, Tesouro IPCA+, Tesouro Prefixado, Debênture e Outro, indexados a `% do CDI`, `% da Selic`, `IPCA + %` ou `Prefixado` (base 252 dias úteis), com cálculo oficial de **IOF regressivo** (dias `1..29`, Decreto nº 6.306/2007) + **IR regressivo** (`22,5%` a `15%`), suporte a títulos **Isentos de IR** (`is_tax_exempt`, com pré-marcação automática na UI para LCI/LCA/CRI/CRA), flag **Reserva de Emergência** (`is_emergency_fund`), badges de vencimento próximo (`<= 30 dias`) ou vencido e suporte a resgate/histórico.
  - **Metas & Aporte (`?aba=metas`):** seletor **`Por Classe`** | **`Por Ativo (Trilha)`** convivendo sem criar uma 5ª aba:
    - **Por Classe:** 3 presets de referência educacional (*Blindada (All Weather)*, *Renda Passiva BR* e *Crescimento Global*), editor personalizado de percentuais (soma exata de 100%) e **Calculadora de Rebalanceamento somente por compra** (nunca sugere vendas e **exclui automaticamente a Reserva de Emergência** da base das metas).
    - **Trilha por Ativo, Piloto do Dia 10 & Ritual da Etapa 6 (`?aba=metas`):** carga em 1 clique do preset educacional **Trilha FIIs R$ 100k** (11 FIIs, 40% Papel / 60% Tijolo, 4 Fases progressivas), **Piloto do Dia 10** com a **Regra das 4 Travas** em cotas inteiras (`Aporte + Dividendos + Sobra anterior`), regra do troco (`> R$ 20`), atalho `+ Lançar` pré-preenchido, persistência de sobra de caixa (`cash_carryover_brl`), congelamento em 1 toque, links diretos para Investidor10 e Fundos.NET, **Ritual da Etapa 6** (card colapsável mensal/trimestral com reset automático `YYYY-MM` / `YYYY-Q#` persistido em `user_settings.checklist_state`) e badge `VP >90d` para ativos liberados na Trilha.
- **Cadastro sem fricção (`TickerCombobox`):** catálogo local instantâneo (`0ms`, **228 ativos** BR/EUA/Cripto em `src/lib/market/ticker-catalog.ts`) combinado com busca ao vivo debounced em `GET /api/quotes/search` (Yahoo Finance `search` + cache de 1h da Binance Vision).
- **Proventos (`/proventos`):** **4 KPIs** no topo (*Recebido no Mês*, *Recebido no Ano*, *Média Mensal (12m)* e **Yield on Cost (12m)** calculado sobre Renda Variável ativa excluindo cripto), **Meta de Renda Mensal** (`IncomeGoalCard`, salva em `user_settings.monthly_income_goal`), seletor segmentado **Ranking por Ativo** (`12 meses`, `Este ano`, `Tudo`) | **Número Mágico (Bola de Neve)** (`MagicNumberCard` / `magic-number.ts`), **Resumo Mensal** 100% tabular (`6` ou `12` meses em `DividendsMonthlyTable`), detecção automática dos últimos 90 dias (`/api/dividends/sync`) com fila de confirmação/descarte e lançamento manual.
- **Cotações server-side com cache inteligente:** TTL de **15 minutos** durante pregão aberto, respeito automático às janelas de negociação (B3, EUA, FX e Cripto 24/7) e fallback entre provedores gratuitos (`yahoo-finance2`, `data-api.binance.vision`, CoinGecko e AwesomeAPI).
- **Séries oficiais do Banco Central (SGS/BCB):** sincronização automática com cache de **12 horas** para CDI diário (`12`), Selic diária (`11`), IPCA mensal (`433`) e Meta Selic (`432`), consultada sob demanda apenas quando há Renda Fixa ativa.
- **Resumo Fiscal & IRPF (`/configuracoes/fiscal`):** posição consolidada em `31/12` (Renda Variável imune a eventos corporativos posteriores + Renda Fixa ativa) com cópia de discriminação individual ou total, radar mensal de vendas e DARF (FIIs `20%` cód. `6015` com compensação de prejuízo acumulado; Ações BR com isenção até `R$ 20.000/mês` e `15%` acima do teto) e proventos anuais separados entre Isentos e JCP.
- **Exportação CSV padrão pt-BR:** geração de arquivos UTF-8 com BOM (`;`, CRLF e proteção contra *CSV/Formula Injection*) para posição atual, movimentações e proventos confirmados, compatível com Excel e Apple Numbers.
- **Qualidade & CI:** 4 suítes de testes unitários financeiros (`scripts/test-*.ts`) + pipeline automatizado no GitHub Actions ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) validando testes, TypeScript, ESLint e build.
- **UX Mobile, Privacidade & Performance:** **Floating Glass Pill Dock** (`BottomNav`) no mobile respeitando *safe-area* iOS/Android, skeletons nativos `loading.tsx` em todas as 4 rotas autenticadas, feedback instantâneo de navegação (`useLinkStatus` + barra superior esmeralda `#10B981`), SSR 100% sem chamadas HTTP externas bloqueantes, modo privacidade (`hide_balances`) e tema (`system` / `light` / `dark`) sincronizados em `user_settings`.

---

## Tecnologias utilizadas

| Camada | Tecnologias e versões (`package.json`) |
| :--- | :--- |
| **Framework & UI** | `next` `16.5.1` (App Router, Turbopack), `react` `19.3.1`, `react-dom` `19.3.1`, `typescript` `^5` (`strict`) |
| **Estilização & Componentes** | `tailwindcss` `4.3.3`, `@tailwindcss/turbopack` `4.3.3`, `shadcn` `^4.24.1`, `radix-ui` `^1.8.4`, `lucide-react` `^1.89.0`, `next-themes` `^0.4.6`, `sonner` `^2.0.8`, `class-variance-authority` `^0.7.1` |
| **Backend & Banco** | `@supabase/supabase-js` `^2.120.0`, `@supabase/ssr` `^0.12.7` (PostgreSQL + RLS + Auth), `server-only` `^0.0.1` |
| **Dados de Mercado (gratuitos)** | `yahoo-finance2` `^4.0.6`, Binance Vision (`data-api.binance.vision`), CoinGecko API, AwesomeAPI (USD/BRL) e Banco Central do Brasil (API SGS) |
| **Qualidade** | `eslint` `^10`, `eslint-config-next` `16.5.1` |

---

## Pré-requisitos

- **Node.js 22+** e `npm`
- Conta gratuita no [Supabase](https://supabase.com) com um projeto criado e o schema do Lastro aplicado (execute [`./supabase/schema.sql`](./supabase/schema.sql) no SQL Editor — tabelas, enums, trigger de preço médio, RLS e `GRANT`s)
- Conta gratuita na [Vercel](https://vercel.com) *(opcional, apenas para publicação em produção)*

---

## Instalação e execução local

> Para detalhes completos, configuração do Supabase e observações de Windows/PowerShell, consulte o [Guia de Instalação](./docs/instalacao.md).

1. **Clone o repositório e entre na pasta:**
   ```bash
   git clone https://github.com/omatheuslemes/lastro-app.git
   cd lastro-app
   ```

2. **Instale as dependências:**
   ```bash
   npm install
   ```

3. **Crie o arquivo `.env.local` a partir do modelo:**
   - **Linux / macOS / Git Bash:**
     ```bash
     cp .env.example .env.local
     ```
   - **Windows PowerShell:**
     ```powershell
     Copy-Item .env.example .env.local
     ```

4. **Preencha o `.env.local`** com as credenciais de **Project Settings > API** do seu projeto Supabase (veja a tabela abaixo).

5. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   *(No Windows PowerShell com Execution Policy restrita, utilize `npm.cmd run dev` e `npx.cmd`.)*

6. Acesse `http://localhost:3000` no navegador.

---

## Variáveis de ambiente

| Nome | Descrição | Obrigatória? | Exemplo |
| :--- | :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL pública do projeto Supabase | Sim | `https://abcdefghijklmnop.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública `anon` / `publishable` (protegida por RLS) | Sim | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.exemplo` |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave secreta `service_role` usada **apenas no servidor** (`src/lib/supabase/admin.ts`) para gravar em `quotes_cache` e `macro_rates_cache` | Sim | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.exemplo-servidor` |

> [!CAUTION]
> Nunca adicione o prefixo `NEXT_PUBLIC_` à `SUPABASE_SERVICE_ROLE_KEY` e nunca faça commit do arquivo `.env.local`.

---

## Exemplos de uso

1. **Cadastro de Renda Variável sem fricção (`TickerCombobox` + `force-refresh`):**
   Em `/carteira` (ou pelo atalho em 1 toque em uma classe zerada no card **Estratégia Ativa** da Home), o `TickerCombobox` filtra em `0ms` o catálogo local de 228 ativos e consulta `GET /api/quotes/search` ao vivo conforme você digita. Ao salvar a compra ou venda (`recordVariableTransaction`), o ticker é normalizado (`PETR4` → `PETR4.SA`, `BRK.B` → `BRK-B`, `BTC` → `BTCUSDT`), a cotação em cache é garantida via `lookupQuote(..., { force: true })` se tiver mais de 30 segundos e, para ativos em `USD`, o par `USDBRL=X` é atualizado junto.
2. **Metas de Alocação e Rebalanceamento somente por compra:**
   Em `/carteira?aba=metas`, escolha um dos 3 presets educacionais (*Blindada (All Weather)*, *Renda Passiva BR* ou *Crescimento Global*) ou personalize os percentuais das 8 classes somando 100% (`saveAllocationPlan`). Ao informar um valor de aporte, a calculadora sugere a distribuição exata ao centavo proporcionalmente às classes com déficit (excluindo automaticamente títulos marcados como Reserva de Emergência) — e na Home (`/`), o card da **Estratégia Ativa** mostra quanto falta em `R$` sem vender nenhum ativo (*Para equilibrar sem vender*).
3. **Renda Fixa Líquida (IOF + IR regressivo) e Vencimento:**
   Ao cadastrar ou editar um título (`createFixedIncomeAsset` / `updateFixedIncomeAsset`), você pode marcar **Isento de IR** (pré-marcado automaticamente para LCI/LCA/CRI/CRA) e **Reserva de Emergência**, além de informar a data de vencimento (`maturity_at`). O app dispara `syncMacroRates` buscando o histórico desde `applied_at` nas séries SGS/BCB (`12`, `11`, `433`, `432`) e calcula o saldo bruto e **líquido estimado** (IOF regressivo nos dias `1..29` + IR regressivo de `22,5%` a `15%`) em base 252 dias úteis, exibindo badges de vencimento próximo (`<= 30 dias`) ou vencido.
4. **Proventos híbridos, Meta de Renda e Número Mágico:**
   Em `/proventos`, o acionamento de sincronização chama `POST /api/dividends/sync`, que consulta os últimos 90 dias no Yahoo Finance, apura a quantidade em custódia na `ex_date` e insere novos eventos como `pending_confirmation` usando `external_key` idempotente na fila para você **Confirmar** ou **Descartar**, atualizando automaticamente o **Yield on Cost (12m)**, a **Meta de Renda Mensal** (`IncomeGoalCard`), o seletor segmentado **Ranking por Ativo | Número Mágico (Bola de Neve)** (`MagicNumberCard`) e o **Resumo Mensal** tabular.
5. **Exportação CSV:**
   Em `/configuracoes`, os botões de exportação chamam `GET /api/export/csv?dataset=portfolio|transactions|dividends` e baixam arquivos `lastro-<dataset>-YYYY-MM-DD.csv` prontos para abrir no Excel ou Apple Numbers.

---

## Estrutura de pastas

```text
lastro-app/
├── .github/
│   └── workflows/
│       └── ci.yml            # Pipeline CI (testes unitários, tsc, lint e build)
├── docs/                     # Documentação técnica e guias (com diagramas Mermaid)
├── public/
│   └── icons/                # Ícones PWA
│       ├── apple-touch-icon.png
│       ├── favicon-32.png
│       ├── icon-192.png
│       ├── icon-512.png
│       ├── icon-maskable-192.png
│       ├── icon-maskable-512.png
│       └── icon.svg
├── scripts/
│   ├── test-allocation-calc.ts      # Testes de metas, Reserva excluída, rebalanceamento, gap, ranking e magic-number
│   ├── test-asset-plan.ts           # Testes da Trilha por Ativo (fases, P/VP, travas e Piloto do Dia 10 em cotas inteiras)
│   ├── test-fiscal-and-events.ts    # Testes de Eventos Corporativos, IRPF/DARF, Proventos e Checklist
│   └── test-market-calc.ts          # Testes de símbolos, janelas de pregão, RF líquida (IOF/IR) e vencimento
├── supabase/
│   ├── migrations/
│   │   └── 20261211_fix_grants.sql # Migração idempotente de GRANTs e políticas RLS
│   └── schema.sql            # Schema oficial: 9 ENUMs, 9 tabelas, triggers, RLS e GRANTs
├── src/
│   ├── app/
│   │   ├── (app)/            # Rotas autenticadas (/, /carteira, /proventos, /configuracoes, /configuracoes/fiscal) + loading.tsx
│   │   ├── actions/          # Server Actions: auth.ts, portfolio.ts, dividends.ts, allocation.ts, asset-plan.ts
│   │   ├── api/              # Route Handlers (/api/quotes/{lookup,refresh,search}, /api/macro/sync, /api/dividends/sync, /api/export/csv)
│   │   ├── login/            # Página pública de login e cadastro
│   │   └── manifest.ts       # Manifesto Web App (PWA)
│   ├── components/
│   │   ├── dividends/        # Fila de confirmação, income-goal-card.tsx, magic-number-card.tsx, dividends-monthly-table.tsx, dividends-ranking-card.tsx e diálogos
│   │   ├── layout/           # AppShell, Sidebar, BottomNav (Floating Glass Pill Dock) e navigation-feedback.tsx
│   │   ├── overview/         # OverviewView, AllocationCard (Estratégia Ativa) e TopPositionsCard
│   │   ├── portfolio/        # PortfolioView, allocation-plan-view.tsx, asset-plan-view.tsx, ticker-combobox.tsx e diálogos
│   │   ├── providers/        # Contextos de tema e privacidade sincronizados
│   │   ├── settings/         # Configurações, exportação CSV e fiscal-report-view.tsx
│   │   ├── ui/               # Primitivos shadcn/ui
│   │   └── ui-lastro/        # Componentes numéricos padronizados (Money, Percent, KpiCard, EmptyState)
│   ├── lib/
│   │   ├── dividends/        # Regras de proventos, ranking/YoC 12m (dividend-ranking.ts), magic-number.ts e sync automático
│   │   ├── export/           # Gerador CSV pt-BR com proteção contra Formula Injection
│   │   ├── fiscal/           # Motor fiscal anual (irpf-engine.ts) e serviço SSR (fiscal-service.ts)
│   │   ├── market/           # Normalização, catálogo local (228 ativos), janelas de pregão, cálculo RF e provedores
│   │   ├── portfolio/        # Snapshot, metas (allocation-targets.ts), Trilha (asset-plan.ts), corporate-events.ts e ritual-checklist.ts
│   │   └── supabase/         # Clients server (com getAuthenticatedUser via React.cache), browser, middleware e admin
│   ├── types/
│   │   └── database.ts       # Tipagem estrita das 9 tabelas e enums do PostgreSQL
│   └── proxy.ts              # Middleware/Proxy do Next.js 16 para renovação de sessão
├── .env.example              # Modelo seguro de variáveis de ambiente
├── next.config.ts            # Configuração Next.js (serverExternalPackages: yahoo-finance2)
├── package.json              # Dependências e scripts (dev, build, start, lint)
└── vercel.json               # Região fixa de deploy na Vercel (gru1 - São Paulo)
```

---

## Rotas e endpoints

### Páginas do aplicativo

| Rota | Descrição | Autenticação |
| :--- | :--- | :---: |
| `/` | Visão Geral (Patrimônio Total com indicação de `Reserva`, 2 KPIs compactos, card unificado da Estratégia Ativa e Maiores Posições) | Obrigatória |
| `/carteira` | Carteira detalhada nas abas **Posições** (`?classe=acao_br\|...\|renda_fixa`) e **Metas & Aporte** (`?aba=metas`) | Obrigatória |
| `/proventos` | 4 KPIs (incluindo YoC 12m), Meta de Renda Mensal, seletor Ranking por Ativo \| Número Mágico, Resumo Mensal tabular (`6`/`12` meses), fila e histórico | Obrigatória |
| `/configuracoes` | Tema, privacidade, sincronização manual de cotações/BCB, acesso ao Resumo Fiscal e exportação CSV | Obrigatória |
| `/configuracoes/fiscal` | Resumo Fiscal & IRPF anual (`?ano=YYYY`): posição em `31/12`, radar mensal de DARF (FIIs e Ações BR) e proventos Isentos vs. JCP | Obrigatória |
| `/login` | Autenticação e criação de conta via Supabase Auth | Pública |

### API Route Handlers (`runtime = "nodejs"`)

| Método e Endpoint | Finalidade | Detalhes |
| :--- | :--- | :--- |
| `GET /api/quotes/lookup` | Normaliza e consulta cotação de um único ticker (`ticker`, `assetClass`, `force`) | [Ver API](./docs/api.md#1-get-apiquoteslookup) |
| `POST /api/quotes/refresh` | Atualiza cotações da carteira ou lista de símbolos (TTL 15 min, cooldown 60s em `force: true`) | [Ver API](./docs/api.md#2-post-apiquotesrefresh) |
| `POST /api/macro/sync` | Sincroniza séries SGS do BCB (`12`, `11`, `433`, `432`) com cache de 12h | [Ver API](./docs/api.md#3-post-apimacrosync) |
| `POST /api/dividends/sync` | Detecta proventos dos últimos 90 dias e enfileira pendências para confirmação | [Ver API](./docs/api.md#4-post-apidividendssync) |
| `GET /api/export/csv` | Exporta CSV pt-BR (`dataset=portfolio\|transactions\|dividends`) | [Ver API](./docs/api.md#5-get-apiexportcsv) |
| `GET /api/quotes/search` | Busca híbrida de tickers (catálogo local de 228 ativos + Yahoo Finance / Binance Vision) | [Ver API](./docs/api.md#6-get-apiquotessearch) |

---

## Deploy

O Lastro é publicado gratuitamente na **Vercel** com região fixada em `gru1` (São Paulo) via `vercel.json` para menor latência junto à B3 e ao Banco Central, além de compatibilidade com a API pública da Binance Vision. Basta cadastrar as 3 variáveis de ambiente na Vercel e configurar **Site URL** e **Redirect URLs** em **Authentication > URL Configuration** no Supabase.

👉 Siga o passo a passo completo em [Guia de Deploy e PWA](./docs/deploy.md).

---

## Documentação completa

- [Índice da Documentação](./docs/index.md)
- [Arquitetura e Fluxo de Dados](./docs/arquitetura.md)
- [Guia de Instalação Local](./docs/instalacao.md)
- [Banco de Dados e RLS](./docs/banco-de-dados.md)
- [Referência da API](./docs/api.md)
- [Deploy na Vercel e PWA](./docs/deploy.md)
- [Decisões de Arquitetura (ADRs)](./docs/decisoes.md)
- [Perguntas Frequentes (FAQ)](./docs/faq.md)
- [Solução de Problemas](./docs/solucao-de-problemas.md)
- [Histórico de Mudanças (CHANGELOG)](./CHANGELOG.md)

---

## Como contribuir

Contribuições são muito bem-vindas! Leia o [Guia de Contribuição](./CONTRIBUTING.md) para conhecer o fluxo de branches, o padrão **Conventional Commits** e as checagens obrigatórias (`npm run lint`, `npx tsc --noEmit` e `npm run build`), além do nosso [Código de Conduta](./CODE_OF_CONDUCT.md).

---

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais informações.

---

## Autor e contato

Desenvolvido por **Matheus Lemes** ([@omatheuslemes](https://github.com/omatheuslemes)).

- GitHub: [github.com/omatheuslemes](https://github.com/omatheuslemes)
- E-mail: [omatheuslemes2@gmail.com](mailto:omatheuslemes2@gmail.com)
- LinkedIn: [linkedin.com/in/omatheuslemes](https://www.linkedin.com/in/omatheuslemes)
- Portfólio: [omatheuslemes.vercel.app](https://omatheuslemes.vercel.app)
