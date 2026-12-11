# Solução de Problemas

[← Índice da Documentação](./index.md) · [← README](../README.md)

Guia rápido para diagnosticar problemas comuns em desenvolvimento local e em produção.

---

## 1. PowerShell bloqueando `npm` ou `npx`
- **Sintoma:** erro `não pode ser carregado porque a execução de scripts foi desabilitada neste sistema` ao rodar `npm run dev` ou `npx tsc --noEmit` no Windows PowerShell.
- **Solução rápida:** chame os binários `.cmd` diretamente:
  ```powershell
  npm.cmd run dev
  npm.cmd run lint
  npx.cmd tsc --noEmit
  npm.cmd run build
  ```
- **Alternativa permanente (escopo do usuário):**
  ```powershell
  Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
  ```

---

## 2. Erro `Supabase admin client: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY`
- **Causa:** uma ou mais variáveis de ambiente não foram definidas em `.env.local` (local) ou em **Environment Variables** na Vercel (produção).
- **Solução:** confira `.env.example`, garanta que `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` estão preenchidas e reinicie o servidor (`npm run dev`).

---

## 3. Redirecionamento para `/login` em loop ou erro ao confirmar cadastro
- **Causas prováveis:**
  1. **Site URL** ou **Redirect URLs** desatualizados em **Supabase > Authentication > URL Configuration**.
  2. Opção **Confirm email** habilitada enquanto você tenta entrar logo após o cadastro sem confirmar o e-mail.
  3. Falha na conexão com o Supabase fazendo `updateSession()` falhar fechado (*fail-closed*) e redirecionar para `/login`.
- **Solução:** adicione `http://localhost:3000/**` e `https://seu-dominio.vercel.app/**` em **Redirect URLs** e verifique se `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` pertencem ao mesmo projeto.

---

## 4. Erro ao salvar ativos, transações ou configurações (RLS / Schema)
- **Sintoma:** mensagens como *"Não foi possível registrar o ativo"* ou *"Não foi possível salvar a movimentação"* em um projeto Supabase recém-criado.
- **Causa:** tabelas, trigger de preço médio ou políticas RLS ainda não aplicados no banco, ou `user_id` sem política de `INSERT`/`SELECT`/`UPDATE`/`DELETE` para `auth.uid()`.
- **Solução:** revise [Banco de Dados e RLS](./banco-de-dados.md) e confirme no SQL Editor / Table Editor do Supabase se todas as 7 tabelas existem e têm RLS configurada (Veja o script em [`../supabase/schema.sql`](../supabase/schema.sql).).

---

## 5. Erro `HTTP 429` (`Aguarde alguns segundos antes de atualizar novamente`)
- **Causa:** cooldown intencional de **60 segundos** em `POST /api/quotes/refresh` quando `force: true` (`user_settings.last_manual_sync`).
- **Solução:** aguarde o tempo indicado em `cooldownRemainingSeconds` (ou no header `Retry-After`) antes de acionar nova sincronização manual.

---

## 6. Cotação desatualizada (`isStale: true`) ou ativo não encontrado (`404`)
- **Causas prováveis:**
  - Rate limit ou instabilidade temporária no Yahoo Finance;
  - Ticker B3/EUA digitado incorretamente (ex.: B3 precisa existir com sufixo `.SA` no Yahoo, que é adicionado automaticamente pelo Lastro; stocks US com ponto como `BRK.B` são convertidas para `BRK-B`);
  - Criptoativo fora da Binance Vision e fora do mapa de 15 moedas do fallback CoinGecko (`src/lib/market/providers/binance.ts`).
- **Solução:** tente consultar novamente com `GET /api/quotes/lookup` após alguns instantes ou confira como o símbolo existe no Yahoo Finance / Binance.

---

## 7. Taxas do Banco Central (`stale: true`) em Renda Fixa
- **Causa:** a API SGS do Banco Central (`api.bcb.gov.br`) pode ficar lenta (timeout configurado em 8s) ou momentaneamente indisponível.
- **Solução:** seus títulos continuam salvos e o cálculo utiliza o último snapshot armazenado em `macro_rates_cache`. Você pode tentar sincronizar novamente em `/configuracoes` ou via `POST /api/macro/sync`.

---

## 8. `next build` falhando por importação de `yahoo-finance2` ou `admin.ts` no cliente
- **Causa:** apenas relevante se você estiver desenvolvendo novos componentes — `src/lib/supabase/admin.ts` e serviços de mercado usam `import "server-only"`.
- **Solução:** nunca importe módulos de `src/lib/market/*` ou `src/lib/supabase/admin.ts` em Client Components (`"use client"`). Use Server Components, Server Actions ou os Route Handlers existentes.
