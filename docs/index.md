# Documentação do Lastro

[← Voltar ao README](../README.md)

Bem-vindo à documentação técnica do **Lastro** — uma aplicação web e PWA *mobile-first* para acompanhamento pessoal de carteira de investimentos, construída com **Next.js 16.5 (App Router)**, **React 19**, **Tailwind CSS v4**, **shadcn/ui** e **Supabase** (PostgreSQL + RLS + Auth).

---

## Mapa da Documentação

| Documento | Conteúdo |
| :--- | :--- |
| [Arquitetura e Fluxo de Dados](./arquitetura.md) | Camadas do PWA, proxy de sessão, cache de 15 min, janelas de pregão, provedores gratuitos com fallback e diagrama Mermaid. |
| [Guia de Instalação Local](./instalacao.md) | Pré-requisitos, setup do `.env.local`, configuração inicial do Supabase, comandos no Windows/PowerShell e scripts de verificação. |
| [Banco de Dados e RLS](./banco-de-dados.md) | Diagrama ER, tabelas de `src/types/database.ts`, enums, trigger de preço médio, envelope `__lastro_v1__` de proventos e RLS. |
| [Referência da API](./api.md) | Todos os Route Handlers (`/api/quotes/*`, `/api/macro/sync`, `/api/dividends/sync`, `/api/export/csv`), autenticação, cooldowns e exemplos. |
| [Deploy na Vercel e PWA](./deploy.md) | Publicação gratuita na região `gru1`, variáveis de ambiente, URL Configuration do Supabase Auth e instalação no iOS/Android. |
| [Decisões de Arquitetura (ADRs)](./decisoes.md) | Justificativas técnicas para cache Postgres, Binance Vision + `gru1`, trigger cronológico, proventos híbridos e SVG puro. |
| [Perguntas Frequentes (FAQ)](./faq.md) | Dúvidas sobre cálculo de Renda Fixa, janelas de pregão, proventos pendentes, conversão USD/BRL e privacidade. |
| [Solução de Problemas](./solucao-de-problemas.md) | Diagnóstico rápido para rate limits, HTTP 429, BCB indisponível, PowerShell Execution Policy e configuração de Auth/RLS. |
| [Orientações de Mídia (`assets`)](./assets/README.md) | Padrão de nomes e resoluções para capturas de tela e GIFs na pasta `./docs/assets/`. |

---

## Governança e Comunidade

- [Guia de Contribuição](../CONTRIBUTING.md)
- [Código de Conduta](../CODE_OF_CONDUCT.md)
- [Histórico de Mudanças (CHANGELOG)](../CHANGELOG.md)
- [Licença MIT](../LICENSE)
