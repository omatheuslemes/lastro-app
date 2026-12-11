# Lastro

Aplicação web e PWA *mobile-first* para acompanhamento pessoal de carteira de investimentos — consolidando Renda Variável (Brasil e EUA), Criptoativos, Renda Fixa indexada ao Banco Central e Proventos em uma única visão em BRL.

[![Licença: MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-10b981.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16.5.1-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-20232a?logo=react&logoColor=61dafb)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.3-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_Auth-3ecf8e?logo=supabase&logoColor=white)](https://supabase.com/)

---

## Demonstração

> [!NOTE]
> Adicione as capturas de tela e o GIF de fluxo na pasta [`./docs/assets/`](./docs/assets/README.md) seguindo as orientações de resolução e nomenclatura.

| Visão Geral (Desktop) | Carteira (Mobile) |
| :---: | :---: |
| ![Visão Geral Desktop](./docs/assets/visao-geral-desktop.png) | ![Carteira Mobile](./docs/assets/carteira-mobile.png) |

| Proventos (Mobile) | Fluxo Completo |
| :---: | :---: |
| ![Proventos Mobile](./docs/assets/proventos-mobile.png) | ![Demonstração do fluxo](./docs/assets/demo-fluxo.gif) |

---

## Funcionalidades principais

- **Visão Geral consolidada:** patrimônio total em BRL, capital investido, resultado acumulado, variação diária, barra segmentada de alocação por classe e maiores posições.
- **Carteira multi-ativos:**
  - **Renda Variável (7 classes):** Ações BR (`acao_br`), FIIs (`fii`), ETFs BR (`etf_br`), BDRs (`bdr`), Stocks EUA (`stock_us`), ETFs EUA (`etf_us`) e Cripto (`cripto`), com normalização automática de ticker e cálculo de preço médio e quantidade em custódia via trigger no PostgreSQL.
  - **Renda Fixa (8 tipos / 4 indexadores):** CDB, LCI, LCA, Tesouro Selic, Tesouro IPCA+, Tesouro Prefixado, Debênture e Outro, indexados a `% do CDI`, `% da Selic`, `IPCA + %` ou `Prefixado` (base 252 dias úteis), com suporte a resgate e histórico.
- **Cotações server-side com cache inteligente:** TTL de **15 minutos** durante pregão aberto, respeito automático às janelas de negociação (B3, EUA, FX e Cripto 24/7) e fallback entre provedores gratuitos (`yahoo-finance2`, `data-api.binance.vision`, CoinGecko e AwesomeAPI).
- **Séries oficiais do Banco Central (SGS/BCB):** sincronização automática com cache de **12 horas** para CDI diário (`12`), Selic diária (`11`), IPCA mensal (`433`) e Meta Selic (`432`).
- **Proventos híbridos:** busca automática dos últimos 90 dias via Yahoo Finance (calculando a posição exata na data-ex) com fila de confirmação/descarte, além de lançamento manual e gráfico SVG interativo dos últimos 12 meses.
- **Exportação CSV padrão pt-BR:** geração de arquivos UTF-8 com BOM (`;`, CRLF e proteção contra *CSV/Formula Injection*) para posição atual, movimentações e proventos, compatível com Excel e Apple Numbers.
- **Privacidade, tema e PWA:** modo para ocultar valores (`hide_balances`) e tema (`system` / `light` / `dark`) sincronizados por usuário em `user_settings`, com manifest PWA `standalone` e *safe-area* para iOS e Android.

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
- Conta gratuita no [Supabase](https://supabase.com) com um projeto criado e o schema do Lastro aplicado (`<!-- TODO: confirmar -->` — os scripts SQL de criação de tabelas, trigger e RLS ainda não estão versionados neste repositório)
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

1. **Cadastro de Renda Variável com atualização imediata (`force-refresh`):**
   Em `/carteira`, ao registrar uma compra ou venda (`recordVariableTransaction`), o ticker é normalizado (`PETR4` → `PETR4.SA`, `BRK.B` → `BRK-B`, `BTC` → `BTCUSDT`). Se a cotação em cache tiver mais de **30 segundos**, o servidor executa `lookupQuote(..., { force: true })` e, para ativos em `USD`, garante a cotação `USDBRL=X`.
2. **Renda Fixa indexada ao BCB:**
   Ao cadastrar ou editar um título (`createFixedIncomeAsset` / `updateFixedIncomeAsset`), o app dispara `syncMacroRates` buscando o histórico desde a data de aplicação (`applied_at`) nas séries SGS/BCB (`12`, `11`, `433`, `432`) e calcula o saldo bruto diário em base 252 dias úteis.
3. **Fila de Proventos híbrida:**
   Em `/proventos`, o acionamento de sincronização chama `POST /api/dividends/sync`, que consulta os últimos 90 dias no Yahoo Finance, apura a quantidade em custódia na `ex_date` e insere novos eventos como `pending_confirmation` na fila para você **Confirmar** (ajustando valor líquido ou data de pagamento) ou **Descartar**, além de permitir lançamentos manuais.
4. **Exportação CSV:**
   Em `/configuracoes`, os botões de exportação chamam `GET /api/export/csv?dataset=portfolio|transactions|dividends` e baixam arquivos `lastro-<dataset>-YYYY-MM-DD.csv` prontos para abrir no Excel ou Apple Numbers.

---

## Estrutura de pastas

```text
lastro-app/
├── .github/                  # Templates de Issues e Pull Requests
├── docs/                     # Documentação técnica e guias (com diagramas Mermaid)
│   └── assets/               # Capturas de tela e GIFs de demonstração
├── public/
│   └── icons/                # Ícones PWA (SVG, PNG 192/512, maskable e apple-touch-icon)
├── scripts/
│   ├── generate-icons.mjs    # Gerador sem dependências dos ícones PNG do PWA
│   └── test-market-calc.ts   # Testes de símbolos, janelas de pregão e Renda Fixa
├── src/
│   ├── app/
│   │   ├── (app)/            # Rotas autenticadas: /, /carteira, /proventos, /configuracoes
│   │   ├── actions/          # Server Actions: auth.ts, portfolio.ts, dividends.ts
│   │   ├── api/              # Route Handlers (/api/quotes/*, /api/macro/sync, /api/dividends/sync, /api/export/csv)
│   │   ├── login/            # Página pública de login e cadastro
│   │   └── manifest.ts       # Manifesto Web App (PWA)
│   ├── components/           # Componentes UI (shadcn/ui, gráficos SVG, diálogos e layout)
│   ├── lib/
│   │   ├── dividends/        # Regras de proventos, envelope __lastro_v1__ e sync
│   │   ├── export/           # Gerador CSV pt-BR com proteção contra Formula Injection
│   │   ├── market/           # Normalização, janelas de pregão, cálculo RF e provedores
│   │   ├── portfolio/        # Snapshot consolidado da carteira e tipos de domínio
│   │   └── supabase/         # Clients server, browser, middleware e admin (service_role)
│   ├── types/
│   │   └── database.ts       # Tipagem estrita das 7 tabelas e enums do PostgreSQL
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
| `/` | Visão Geral (patrimônio, variação do dia, alocação e maiores posições) | Obrigatória |
| `/carteira` | Carteira detalhada (aceita filtro `?classe=acao_br\|fii\|...\|renda_fixa`) | Obrigatória |
| `/proventos` | Fila de confirmação, gráfico 12 meses e histórico de proventos | Obrigatória |
| `/configuracoes` | Tema, privacidade, sincronização manual de cotações/BCB e exportação CSV | Obrigatória |
| `/login` | Autenticação e criação de conta via Supabase Auth | Pública |

### API Route Handlers (`runtime = "nodejs"`)

| Método e Endpoint | Finalidade | Detalhes |
| :--- | :--- | :--- |
| `GET /api/quotes/lookup` | Normaliza e consulta cotação de um único ticker (`ticker`, `assetClass`, `force`) | [Ver API](./docs/api.md#1-get-apiquoteslookup) |
| `POST /api/quotes/refresh` | Atualiza cotações da carteira ou lista de símbolos (TTL 15 min, cooldown 60s em `force: true`) | [Ver API](./docs/api.md#2-post-apiquotesrefresh) |
| `POST /api/macro/sync` | Sincroniza séries SGS do BCB (`12`, `11`, `433`, `432`) com cache de 12h | [Ver API](./docs/api.md#3-post-apimacrosync) |
| `POST /api/dividends/sync` | Detecta proventos dos últimos 90 dias e enfileira pendências para confirmação | [Ver API](./docs/api.md#4-post-apidividendssync) |
| `GET /api/export/csv` | Exporta CSV pt-BR (`dataset=portfolio\|transactions\|dividends`) | [Ver API](./docs/api.md#5-get-apiexportcsv) |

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
- E-mail: `<!-- TODO: confirmar -->`
- LinkedIn: `<!-- TODO: confirmar -->`
