# Documentação do Lastro

[← Voltar ao README](../README.md)

Bem-vindo à documentação técnica do **Lastro** — uma aplicação web e PWA *mobile-first* com estética **Swiss Fintech 100% numérica e tabular (zero gráficos)** para acompanhamento pessoal de carteira de investimentos, construída com **Next.js 16.5 (App Router)**, **React 19**, **Tailwind CSS v4**, **shadcn/ui** e **Supabase** (PostgreSQL + RLS + Auth).

---

## Mapa da Documentação

| Documento | Conteúdo |
| :--- | :--- |
| [Arquitetura e Fluxo de Dados](./arquitetura.md) | Camadas do PWA, proxy de sessão, otimizações SSR (`React.cache`, `loading.tsx`, `useLinkStatus`), cache de 15 min, janelas de pregão, motor líquido de RF (IOF/IR), Número Mágico, Trilha por Ativo (`asset-plan.ts`), Eventos Corporativos, Motor Fiscal (`irpf-engine.ts`), Ritual da Etapa 6, CI e diagrama Mermaid. |
| [Guia de Instalação Local](./instalacao.md) | Pré-requisitos, setup do `.env.local`, configuração inicial do Supabase, comandos no Windows/PowerShell, CI (`.github/workflows/ci.yml`) e as 4 suítes de verificação (`test-market-calc.ts`, `test-allocation-calc.ts`, `test-asset-plan.ts` e `test-fiscal-and-events.ts`). |
| [Banco de Dados e RLS](./banco-de-dados.md) | Diagrama ER alinhado a `supabase/schema.sql`, 9 ENUMs nativos, 9 tabelas de `src/types/database.ts` (incluindo `corporate_events`, `portfolio_plan_items` e `checklist_state` em `user_settings`), trigger cronológico de preço médio, RLS, `GRANT`s e `20261211_fix_grants.sql`. |
| [Referência da API](./api.md) | Todos os 6 Route Handlers (`/api/quotes/{lookup,refresh,search}`, `/api/macro/sync`, `/api/dividends/sync`, `/api/export/csv`), rota SSR `/configuracoes/fiscal` e Server Actions (`portfolio.ts`, `asset-plan.ts`, `allocation.ts`, `dividends.ts`). |
| [Deploy na Vercel e PWA](./deploy.md) | Publicação gratuita na região `gru1`, variáveis de ambiente, URL Configuration, recomendação de bloqueio de novos cadastros no Auth e instalação PWA no iOS/Android. |
| [Decisões de Arquitetura (ADRs)](./decisoes.md) | Justificativas técnicas para cache Postgres, Binance Vision + `gru1`, trigger cronológico, interface 100% tabular, rebalanceamento sem venda (excluindo Reserva), RF líquida (IOF/IR), Número Mágico, VP editável (ADR-12), convivência sem 5ª aba (ADR-13), eventos corporativos separados (ADR-14) e Resumo Fiscal auxiliar (ADR-15). |
| [Perguntas Frequentes (FAQ)](./faq.md) | Dúvidas sobre rebalanceamento sem venda, Reserva de Emergência, IOF/IR na RF, Yield on Cost (12m), Número Mágico, Piloto do Dia 10, VP por cota manual, eventos corporativos (split/inplit), Resumo Fiscal & IRPF, janelas de pregão e privacidade. |
| [Solução de Problemas](./solucao-de-problemas.md) | Diagnóstico rápido para erro `42501: permission denied` (`20261211_fix_grants.sql`), cache de ícone PWA no iOS, rate limits (`429`), BCB indisponível, PowerShell Execution Policy e Auth/RLS. |

---

## Governança e Comunidade

- [Guia de Contribuição](../CONTRIBUTING.md)
- [Código de Conduta](../CODE_OF_CONDUCT.md)
- [Histórico de Mudanças (CHANGELOG)](../CHANGELOG.md)
- [Licença MIT](../LICENSE)
