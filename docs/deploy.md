# Deploy na Vercel e Instalação PWA

[← Índice da Documentação](./index.md) · [← README](../README.md)

O Lastro foi projetado para rodar 100% em planos gratuitos da **Vercel** (Hobby) e do **Supabase** (Free tier).

---

## 1. Preparação no Supabase

Antes ou logo após o primeiro deploy, acesse o painel do seu projeto no [Supabase](https://supabase.com):

1. Confirme que o schema SQL consolidado ([`../supabase/schema.sql`](../supabase/schema.sql)), incluindo as colunas de metas e renda mensal em `user_settings`, `is_tax_exempt` e `is_emergency_fund` em `fixed_income_assets`, os 9 ENUMs, o trigger de preço médio, as políticas RLS e os privilégios `GRANT`, está aplicado. Em bancos antigos que apresentem erro `42501: permission denied`, rode também [`../supabase/migrations/20261211_fix_grants.sql`](../supabase/migrations/20261211_fix_grants.sql).
2. Copie as credenciais em **Project Settings > API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Publicação na Vercel (`gru1`)

1. Acesse [vercel.com/new](https://vercel.com/new) e importe o repositório `lastro-app`.
2. O preset **Next.js** é detectado automaticamente.
3. O arquivo [`vercel.json`](../vercel.json) já fixa a região de execução em **`gru1` (São Paulo)**:
   ```json
   {
     "regions": ["gru1"]
   }
   ```
   Isso reduz a latência para a API do Banco Central (SGS) e evita bloqueios geográficos na API pública da Binance Vision.
4. Em **Project Settings > Environment Variables**, adicione as três variáveis para `Production` (e `Preview`, se desejar testar branches):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Clique em **Deploy**.

---

## 3. Configuração do Supabase Auth

Após obter a URL gerada pela Vercel (ex.: `https://seu-projeto.vercel.app`), volte ao painel do Supabase em **Authentication > URL Configuration**:

- **Site URL:**
  ```text
  https://seu-projeto.vercel.app
  ```
- **Redirect URLs:**
  ```text
  http://localhost:3000/**
  https://seu-projeto.vercel.app/**
  https://*-seu-usuario.vercel.app/**
  ```
  *(A terceira linha é opcional e habilita Preview Deployments da Vercel.)*

> [!TIP]
> Para uso pessoal com entrada imediata após criar conta (sem precisar clicar em link de confirmação por e-mail), desative **Confirm email** em **Authentication > Providers > Email**.

> [!IMPORTANT]
> **Segurança para instância pessoal:** logo após criar e confirmar sua própria conta no Lastro, acesse **Authentication > Providers > Email** (ou **User Signups** nas configurações de autenticação do Supabase) e desative **Allow new users to sign up**. Isso impede que terceiros criem contas na sua instância pessoal enquanto mantém o seu login funcionando normalmente.

---

## 4. Checklist Pós-Deploy

- [ ] Acessar `https://seu-projeto.vercel.app` e confirmar redirecionamento para `/login`.
- [ ] Criar uma conta (ou entrar) e verificar redirecionamento para `/` (Visão Geral).
- [ ] Cadastrar um ativo de Renda Variável (ex.: `PETR4`) e confirmar atualização automática da cotação.
- [ ] Cadastrar um título de Renda Fixa (ex.: CDB 100% CDI) e verificar o cálculo após a sincronização do BCB.
- [ ] Abrir **Configurações** (`/configuracoes`) e testar uma exportação `.csv`.

---

## 5. Instalação como PWA

O manifesto em [`src/app/manifest.ts`](../src/app/manifest.ts) e os metadados de `src/app/layout.tsx` configuram o Lastro para abrir em modo `standalone`, com tema claro/escuro e suporte a *safe-area*.

### iPhone / iPad (iOS — Safari)
1. Abra a URL de produção no **Safari** (outros navegadores no iOS não oferecem o mesmo fluxo completo de PWA *standalone*).
2. Toque no botão **Compartilhar** (ícone com seta para cima).
3. Selecione **Adicionar à Tela de Início**.
4. Confirme o nome **Lastro** e toque em **Adicionar**.

> [!NOTE]
> Se um ícone antigo permanecer em cache após uma atualização do app no iOS, remova o atalho da Tela de Início e adicione-o novamente pelo Safari — veja [Solução de Problemas](./solucao-de-problemas.md#9-ícone-do-pwa-desatualizado-no-ios-safari).

### Android (Chrome)
1. Abra a URL de produção no **Google Chrome**.
2. Toque no menu (`⋮`) no canto superior direito.
3. Selecione **Instalar aplicativo** (ou **Adicionar à tela inicial**).
4. Confirme a instalação para usar o app em tela cheia com ícone *maskable*.
