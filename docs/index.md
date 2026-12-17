# Documentação do Lastro

[← Voltar ao README](../README.md)

Bem-vindo à documentação técnica do **Lastro** — uma aplicação web e PWA *mobile-first* com estética **Swiss Fintech 100% numérica e tabular (zero gráficos)** para acompanhamento pessoal de carteira de investimentos, construída com **Next.js 16.5 (App Router)**, **React 19**, **Tailwind CSS v4**, **shadcn/ui** e **Supabase** (PostgreSQL + RLS + Auth).

---

## Mapa da Documentação

| Documento | Conteúdo |
| :--- | :--- |
| [Arquitetura e Fluxo de Dados](./arquitetura.md) | Camadas do PWA, proxy de sessão, otimizações SSR (`React.cache`, `loading.tsx`, `useLinkStatus`), cache de 15 min, janelas de pregão, motor líquido de RF (IOF/IR), Número Mágico, Trilha por Ativo (`asset-plan.ts`) e diagrama Mermaid. |
| [Guia de Instalação Local](./instalacao.md) | Pré-requisitos, setup do `.env.local`, configuração inicial do Supabase, comandos no Windows/PowerShell e suítes de verificação (`test-market-calc.ts`, `test-allocation-calc.ts` e `test-asset-plan.ts`). |
| [Banco de Dados e RLS](./banco-de-dados.md) | Diagrama ER alinhado a `supabase/schema.sql`, 9 ENUMs nativos, 8 tabelas de `src/types/database.ts` (incluindo `portfolio_plan_items` e colunas da Trilha em `user_settings`), trigger de preço médio, RLS, `GRANT`s e `20261211_fix_grants.sql`. |
| [Referência da API](./api.md) | Todos os 6 Route Handlers (`/api/quotes/{lookup,refresh,search}`, `/api/macro/sync`, `/api/dividends/sync`, `/api/export/csv`) e Server Actions (`saveAllocationPlan`, `asset-plan.ts`, `saveMonthlyIncomeGoal`, flags de RF). |
| [Deploy na Vercel e PWA](./deploy.md) | Publicação gratuita na região `gru1`, variáveis de ambiente, URL Configuration, recomendação de bloqueio de novos cadastros no Auth e instalação PWA no iOS/Android. |
| [Decisões de Arquitetura (ADRs)](./decisoes.md) | Justificativas técnicas para cache Postgres, Binance Vision + `gru1`, trigger cronológico, interface 100% tabular, rebalanceamento sem venda (excluindo Reserva), RF líquida (IOF/IR), Número Mágico, VP editável (ADR-12) e convivência entre modos sem 5ª aba (ADR-13). |
| [Perguntas Frequentes (FAQ)](./faq.md) | Dúvidas sobre rebalanceamento sem venda, Reserva de Emergência excluída das metas, IOF/IR na RF, Yield on Cost (12m), Número Mágico, Piloto do Dia 10 (Regra das 4 Travas), VP por cota manual, janelas de pregão e privacidade. |
| [Solução de Problemas](./solucao-de-problemas.md) | Diagnóstico rápido para erro `42501: permission denied` (`20261211_fix_grants.sql`), cache de ícone PWA no iOS, rate limits (`429`), BCB indisponível, PowerShell Execution Policy e Auth/RLS. |

---

## Governança e Comunidade

- [Guia de Contribuição](../CONTRIBUTING.md)
- [Código de Conduta](../CODE_OF_CONDUCT.md)
- [Histórico de Mudanças (CHANGELOG)](../CHANGELOG.md)
- [Licença MIT](../LICENSE)
