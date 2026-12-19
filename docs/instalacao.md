# Guia de Instalação Local

[← Índice da Documentação](./index.md) · [← README](../README.md)

Este guia descreve como configurar e executar o **Lastro** localmente em ambiente de desenvolvimento (Linux, macOS ou Windows).

---

## Pré-requisitos

- **Node.js 22+** e `npm`
- **Git**
- Uma conta gratuita no [Supabase](https://supabase.com) com um projeto criado

---

## Passo a Passo

### 1. Clonar o repositório e instalar dependências

```bash
git clone https://github.com/omatheuslemes/lastro-app.git
cd lastro-app
npm install
```

> [!NOTE]
> **Windows (PowerShell):** caso o PowerShell bloqueie a execução do wrapper `npm.ps1` por conta da *Execution Policy*, utilize `npm.cmd install`, `npm.cmd run dev` e `npx.cmd tsc --noEmit`. Veja mais detalhes em [Solução de Problemas](./solucao-de-problemas.md#1-powershell-bloqueando-npm-ou-npx).

### 2. Criar e preencher o `.env.local`

Copie o arquivo modelo `.env.example` para `.env.local`:

- **Linux / macOS / Git Bash:**
  ```bash
  cp .env.example .env.local
  ```
- **Windows PowerShell:**
  ```powershell
  Copy-Item .env.example .env.local
  ```

Abra `.env.local` e preencha os valores obtidos no painel do Supabase em **Project Settings > API**:

```env
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-chave-anon-publica
SUPABASE_SERVICE_ROLE_KEY=sua-chave-service-role-secreta
```

| Variável | Obrigatória? | Uso no Projeto |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do projeto Supabase para browser, servidor e proxy |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sim | Chave `anon` usada pelos clients SSR/browser sob proteção de RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave administrativa usada **exclusivamente** no servidor (`src/lib/supabase/admin.ts`) para atualizar `quotes_cache` e `macro_rates_cache` |

> [!CAUTION]
> Nunca versione `.env.local` (ele já está ignorado pelo `.gitignore`) e jamais adicione o prefixo `NEXT_PUBLIC_` à `SUPABASE_SERVICE_ROLE_KEY`.

### 3. Configurar o Banco de Dados e Auth no Supabase

1. **Schema SQL, Triggers, RLS e Privilégios:**
   Aplique o script oficial [`../supabase/schema.sql`](../supabase/schema.sql) no SQL Editor do seu projeto Supabase (cole o conteúdo e clique em **Run**; é idempotente e pode ser reexecutado). Ele cria os 9 tipos `ENUM`, as 9 tabelas (`quotes_cache`, `macro_rates_cache`, `user_settings` incluindo metas de alocação, `monthly_income_goal`, configurações da Trilha por Ativo e `checklist_state`, `portfolio_plan_items`, `variable_assets`, `transactions`, `corporate_events`, `fixed_income_assets` incluindo `is_tax_exempt` e `is_emergency_fund`, `dividends`), a função/trigger de preço médio (com eventos corporativos), o trigger `on_auth_user_created`, as políticas RLS e os privilégios `GRANT`/`REVOKE`.
   *(Se o projeto já existia antes da versão consolidada do schema, você também pode aplicar [`../supabase/migrations/20261211_fix_grants.sql`](../supabase/migrations/20261211_fix_grants.sql) para corrigir eventuais erros de permissão.)*
   Consulte a especificação de tabelas e regras em [Banco de Dados e RLS](./banco-de-dados.md).

2. **URL Configuration (Authentication > URL Configuration):**
   - **Site URL:** `http://localhost:3000` (em desenvolvimento) ou a URL de produção quando publicado.
   - **Redirect URLs:** adicione `http://localhost:3000/**`.

3. **Confirmação de e-mail (opcional para uso pessoal local):**
   Em **Authentication > Providers > Email**, se quiser entrar imediatamente após o cadastro sem aguardar e-mail de confirmação, desative **Confirm email**.

### 4. Iniciar o servidor de desenvolvimento

```bash
npm run dev
```

*(PowerShell no Windows: `npm.cmd run dev`)*

Abra [http://localhost:3000](http://localhost:3000). Sem sessão ativa, você será redirecionado automaticamente para `/login`, onde poderá criar sua conta e começar a usar o app.

---

## Scripts Disponíveis (`package.json`)

| Comando | Ação | Equivalente PowerShell |
| :--- | :--- | :--- |
| `npm run dev` | Inicia o servidor de desenvolvimento (`next dev`) | `npm.cmd run dev` |
| `npm run build` | Gera o build de produção (`next build`) | `npm.cmd run build` |
| `npm run start` | Sobe o servidor de produção após o build (`next start`) | `npm.cmd run start` |
| `npm run lint` | Executa o ESLint em todo o projeto | `npm.cmd run lint` |
| `npx tsc --noEmit` | Checagem estrita de tipos TypeScript | `npx.cmd tsc --noEmit` |

### Scripts Auxiliares em `scripts/`

Todos os scripts rodam diretamente no **Node.js 22+** (possuem hook interno `registerHooks` para resolver `@/` e extensões `.ts`):

```bash
node scripts/test-market-calc.ts
node scripts/test-allocation-calc.ts
node scripts/test-asset-plan.ts
node scripts/test-fiscal-and-events.ts
```

- `node scripts/test-market-calc.ts` — suíte de asserções (`node:assert/strict`) para normalização de símbolos, janelas de pregão (`shouldRefreshQuote`), cálculo de Renda Fixa (`calculateFixedIncome`), tributação IOF/IR regressiva (`calculateFixedIncomeTaxes`), isenção fiscal e status de vencimento (`calculateMaturityStatus`).
- `node scripts/test-allocation-calc.ts` — suíte de asserções (`node:assert/strict`) validando metas de alocação, `calculateRebalancePlan` (com fechamento exato ao centavo e exclusão da Reserva de Emergência), `calculateStrategyGap`, `computeDividendsAnalytics` (YoC 12m e ranking por ativo) e `calculateMagicNumbers`.
- `node scripts/test-asset-plan.ts` — suíte de asserções (`node:assert/strict`) validando integridade do preset `FII_100K_PRESET`, avaliação de fases e pesos efetivos (`evaluateAssetPlan`), **Piloto do Dia 10** (`calculateDay10Orders`) em cotas inteiras, travas de congelamento (`frozen`) e teto de P/VP (`max_pvp`), regra do troco e edge cases.
- `node scripts/test-fiscal-and-events.ts` — suíte de asserções (`node:assert/strict`) validando eventos corporativos (`reconstructPositionTimeline`, `previewCorporateEvent`), motor fiscal anual (`calculateAnnualTaxReport`, `calculateMonthBrazilStockSalesBrl`), radar de DARF (FIIs/Ações BR), proventos Isentos vs. JCP e checklist (`normalizeChecklistState`, `isVpStale90Days`).

> [!NOTE]
> Em `push` e `pull_request` para `main`, o workflow de CI em [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) executa automaticamente esses 4 scripts de teste, `npx tsc --noEmit`, `npm run lint` e `npm run build`.
