# Guia de Contribuição

Obrigado pelo interesse em contribuir com o **Lastro**! Este guia descreve como configurar o ambiente, seguir os padrões do projeto e enviar suas contribuições.

Antes de começar, leia também o nosso [Código de Conduta](./CODE_OF_CONDUCT.md) e o [Guia de Instalação](./docs/instalacao.md).

---

## Como Contribuir

1. Faça um **fork** do repositório e crie uma branch a partir da `main`:
   - `feat/nome-da-funcionalidade` — novas funcionalidades
   - `fix/nome-da-correcao` — correções de bugs
   - `docs/assunto` — melhorias ou correções na documentação
   - `refactor/escopo` — refatorações sem mudança de comportamento
2. Configure o ambiente local seguindo [`./docs/instalacao.md`](./docs/instalacao.md).
3. Implemente suas alterações mantendo o escopo enxuto e respeitando as diretrizes de segurança (nunca exponha `SUPABASE_SERVICE_ROLE_KEY` ou dados de `.env.local`).
4. Atualize a documentação em [`./docs/`](./docs/index.md) e o [`./CHANGELOG.md`](./CHANGELOG.md) quando aplicável.

---

## Padrão de Commits (Conventional Commits)

Utilizamos **Conventional Commits** em português ou inglês claro:

```text
<tipo>(escopo opcional): <descrição curta no imperativo>
```

Exemplos:
- `feat(carteira): adicionar filtro por corretora`
- `fix(quotes): tratar timeout no fallback da CoinGecko`
- `docs(api): documentar parâmetro force em /api/quotes/lookup`
- `refactor(csv): extrair formatação de datas pt-BR`
- `chore: atualizar dependências de desenvolvimento`

---

## Checagens Obrigatórias Antes do Pull Request

Garanta que todos os comandos abaixo executem sem erros antes de abrir um PR (eles correspondem exatamente ao `package.json` e ao TypeScript estrito):

```bash
npm run lint
npx tsc --noEmit
npm run build
```

*(No Windows PowerShell, caso haja restrição de Execution Policy, utilize `npm.cmd run lint`, `npx.cmd tsc --noEmit` e `npm.cmd run build`.)*

---

## Abrindo Issues e Pull Requests

- **Reportar bug:** utilize o template [Relato de Bug](./.github/ISSUE_TEMPLATE/bug_report.md).
- **Sugerir melhoria:** utilize o template [Solicitação de Funcionalidade](./.github/ISSUE_TEMPLATE/feature_request.md).
- **Enviar código ou documentação:** preencha todos os itens do [Template de Pull Request](./.github/pull_request_template.md), incluindo o checklist de documentação.
