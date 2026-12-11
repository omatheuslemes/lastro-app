# Lastro

Aplicação web e PWA *mobile-first* para acompanhamento pessoal de carteira de investimentos (Renda Variável no Brasil/EUA, Cripto, Renda Fixa indexada a CDI/IPCA/Selic/Pré e Proventos).

## Stack

- **Next.js 16.5** (App Router, `src/proxy.ts`, React 19, TypeScript `strict`)
- **Tailwind CSS v4** + `shadcn/ui` (estética *Swiss Fintech*, `tabular-nums`)
- **Supabase** (PostgreSQL + RLS + Auth)
- **Dados de mercado:** Yahoo Finance, Binance/CoinGecko, AwesomeAPI (USD/BRL) e séries SGS do Banco Central (CDI, Selic e IPCA)

---

## 1. Setup Local

### Pré-requisitos
- **Node.js 22+** e `npm`
- Um projeto no [Supabase](https://supabase.com) com o schema do Lastro aplicado

### Passo a passo

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Crie o arquivo `.env.local` a partir do modelo:
   ```bash
   cp .env.example .env.local
   ```
   *(No Windows PowerShell: `Copy-Item .env.example .env.local`)*

3. Preencha as variáveis em `.env.local` com as chaves de **Project Settings > API** do seu projeto Supabase.

4. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
   Acesse `http://localhost:3000`.

---

## 2. Variáveis de Ambiente

| Variável | Escopo | Descrição |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público | URL do projeto Supabase (`https://<ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público | Chave `anon` / `publishable` (acesso protegido por RLS). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Servidor** | Chave `service_role` usada exclusivamente no servidor (`src/lib/supabase/admin.ts`) para atualizar `quotes_cache` e `macro_rates_cache`. **Nunca** exponha com prefixo `NEXT_PUBLIC_`. |

---

## 3. Configuração do Supabase Auth

No painel do Supabase, acesse **Authentication > URL Configuration** e configure:

- **Site URL:** URL principal de produção (ex.: `https://lastro.seudominio.com` ou `https://seu-projeto.vercel.app`).
- **Redirect URLs:** adicione os ambientes permitidos para confirmação de cadastro e sessão:
  - `http://localhost:3000/**`
  - `https://seu-projeto.vercel.app/**`
  - `https://*-seu-usuario.vercel.app/**` *(opcional, para Preview Deployments)*

> Caso queira entrada imediata após criar conta sem etapa de verificação por e-mail em ambiente pessoal, desative **Confirm email** em **Authentication > Providers > Email**.

---

## 4. Deploy na Vercel

1. Importe o repositório na [Vercel](https://vercel.com/new) (preset **Next.js** detectado automaticamente; a região `gru1` — São Paulo — já está definida em `vercel.json`).
2. Em **Project Settings > Environment Variables**, cadastre:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Execute o deploy. Após obter a URL final de produção, atualize o **Site URL** e **Redirect URLs** no Supabase Auth (seção 3).

### Instalação como PWA no iPhone (iOS)
Abra a URL de produção no **Safari**, toque em **Compartilhar** e selecione **Adicionar à Tela de Início**. O app abrirá em modo `standalone`, com suporte a *safe-area*, tema claro/escuro sincronizado e exportação CSV compatível com Apple Numbers e Excel.

---

## Scripts de Verificação

```bash
npm run lint          # ESLint
npx tsc --noEmit      # Checagem estrita de tipos TypeScript
npm run build         # Build de produção Next.js
```
