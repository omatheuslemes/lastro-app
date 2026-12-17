# Perguntas Frequentes (FAQ)

[← Índice da Documentação](./index.md) · [← README](../README.md)

### 1. Por que a cotação não atualizou quando abri a Carteira à noite ou no fim de semana?
O componente `PortfolioAutoRefresh` dispara `POST /api/quotes/refresh` com `force: false`. Se o mercado do ativo (B3 ou EUA) estiver fechado e `quotes_cache.updated_at` já for posterior ao último fechamento oficial (`09:55–18:20` SP para B3; `09:30–16:15` NY para EUA), o backend reutiliza o cache intencionalmente para economizar chamadas. Criptoativos operam 24/7 com TTL de 15 minutos.

### 2. Posso forçar a atualização das cotações a qualquer momento?
Sim. Na tela de **Configurações** (`/configuracoes`), há a opção de sincronização manual (`force: true`), sujeita a um **cooldown de 60 segundos** por usuário para evitar bloqueios dos provedores gratuitos.

### 3. Como funciona o cálculo de IOF, IR e isenção na Renda Fixa?
O motor de cálculo em `src/lib/market/fixed-income-calc.ts` calcula o saldo **bruto** pelas séries oficiais do Banco Central (CDI, Selic, IPCA e Meta Selic em base 252 dias úteis) e aplica o motor tributário líquido (`calculateFixedIncomeTaxes`):
- **IOF regressivo:** tabela oficial (Decreto nº 6.306/2007) para os dias corridos `1..29` sobre o rendimento bruto (`96%` no dia 1 até `3%` no dia 29), zerado a partir do 30º dia.
- **IR regressivo:** alíquota sobre o rendimento descontado o IOF (`22,5%` até 180 dias; `20%` de 181 a 360 dias; `17,5%` de 361 a 720 dias; `15%` acima de 720 dias).
- **Isentos de IR (`is_tax_exempt`):** títulos marcados como isentos (pré-marcados automaticamente na UI para **LCI, LCA, CRI e CRA**) têm `0%` de IOF e IR (`netAmount = grossAmount`).
- **Resgate efetivo:** quando você registra o resgate (`redeemFixedIncomeAsset`), o valor efetivamente recebido (`redeemed_amount`) passa a valer diretamente.

### 4. Como funciona a fila de proventos automáticos?
Ao sincronizar em `/proventos` (`POST /api/dividends/sync`), o Lastro consulta eventos dos últimos **90 dias** no Yahoo Finance (exceto cripto), calcula sua posição na `ex_date` com base no histórico de `transactions` e adiciona novos itens como **pendentes de confirmação**. Inicialmente, `payment_date` é preenchido com a `ex_date` como referência — ao confirmar na fila, você pode ajustar a data real de pagamento, o valor líquido recebido (já descontando IR de JCP ou imposto nos EUA, se aplicável) e o tipo do provento.

### 5. Como o Lastro converte ativos em dólar (USD) para reais (BRL)?
Stocks EUA, ETFs EUA e Criptoativos são cotados em `USD` e convertidos para `BRL` usando o símbolo `USDBRL=X` em `quotes_cache` (buscado via Yahoo Finance com fallback para AwesomeAPI). Se `USDBRL=X` estiver temporariamente ausente, `PortfolioSnapshot` sinaliza `missingFxRate: true` para não exibir conversões inconsistentes.

### 6. O preço médio muda quando eu registro uma venda?
Não — pela regra padrão adotada no mercado brasileiro e esperada pelo fluxo do app (`src/app/actions/portfolio.ts`), apenas compras (e suas taxas) alteram o preço médio ponderado; vendas reduzem a quantidade em custódia mantendo o preço médio vigente. *(Detalhamento da fórmula no trigger `recalculate_variable_asset` em [`../supabase/schema.sql`](../supabase/schema.sql).)*

### 7. O modo privacidade ("ocultar valores") fica salvo entre dispositivos?
Sim. A preferência é persistida na tabela `user_settings` (`hide_balances`), assim como o tema selecionado (`theme`).

### 8. O CSV exportado abre corretamente no Excel em português e no Apple Numbers?
Sim. O endpoint `GET /api/export/csv` gera arquivos UTF-8 com BOM (`\uFEFF`), separador `;` e vírgula decimal sem símbolo de moeda, preservando acentos e permitindo soma direta das colunas numéricas.

### 9. Como funciona o rebalanceamento sem venda ("Para equilibrar sem vender")?
O Lastro **nunca** sugere venda de ativos (evitando custos operacionais e imposto de renda). Com base na sua estratégia ativa, a função `calculateStrategyGap` (`src/lib/portfolio/allocation-targets.ts`) identifica o patrimônio total necessário para que todas as classes com meta `> 0%` atinjam seus percentuais-alvo apenas com novos aportes, exibindo no card da **Estratégia Ativa** (`/`): quanto falta em `R$` por classe (`Falta R$ ...`) e o total no rodapé **Para equilibrar sem vender**. Já na aba **Metas & Aporte** (`/carteira?aba=metas`), `calculateRebalancePlan` distribui o valor do aporte informado proporcionalmente aos déficits de cada classe, com fechamento exato ao centavo.

### 10. Como é calculado o Yield on Cost (12m)?
O cálculo é feito por `computeDividendsAnalytics` (`src/lib/dividends/dividend-ranking.ts`):
- **Carteira (KPI *Yield on Cost (12m)*):** divide a soma dos proventos líquidos confirmados nos últimos **12 meses** (em BRL) pelo custo investido elegível das **posições ativas de Renda Variável (`quantity > 0`), excluindo criptoativos (`cripto`)**.
- **Ranking por Ativo (`DividendsRankingCard`):** o YoC 12m de cada ativo divide os proventos confirmados daquele ticker nos últimos 12 meses pelo seu respectivo custo investido ativo em custódia (convertido para BRL quando em `USD`).

### 11. Os presets de estratégia são recomendação de investimento? Posso editar os percentuais?
Não são recomendação de investimento. Os 3 presets — *Blindada (All Weather)*, *Renda Passiva BR* e *Crescimento Global* — são **modelos de referência educacional** adaptados às 8 classes do Lastro. Você pode editar livremente os percentuais inteiros de cada classe (de `0` a `100`, somando exatamente `100%`) na aba **Metas & Aporte**; sempre que os percentuais diferirem dos presets oficiais, a estratégia é salva automaticamente como **Personalizada** (`custom`) em `user_settings`.

### 12. Por que a Reserva de Emergência é excluída das metas e do rebalanceamento?
Títulos marcados com **Reserva de Emergência** (`is_emergency_fund = true`) continuam somando normalmente no seu **Patrimônio Total** (com indicação discreta de `Reserva` na Visão Geral), mas são excluídos de `strategyPatrimonyBrl` e `strategyClassTotals`. Assim, o dinheiro reservado para imprevistos não infla artificialmente a fatia de Renda Fixa da sua estratégia nem distorce o cálculo de *Para equilibrar sem vender* e dos aportes sugeridos.

### 13. Como é calculado o Número Mágico (Bola de Neve)?
Em `src/lib/dividends/magic-number.ts` (`calculateMagicNumbers`), o cálculo considera posições ativas de Renda Variável (excluindo `cripto`) que tenham ao menos um provento confirmado com `amount_per_unit > 0`:
- Usa o **último provento unitário confirmado** (convertido para BRL via `fxUsdBrl` quando em `USD`), evitando distorções em carteiras novas ou ativos recentes.
- Calcula `magicNumber = Math.max(1, Math.ceil(preço atual em BRL / último provento unitário em BRL))`, indicando quantas cotas/ações tornam a posição capaz de se "autocomprar" a cada pagamento.
- Para ativos B3, `missingQty` é arredondado para cima em cotas inteiras; para `stock_us` e `etf_us`, aceita frações com 2 casas decimais.

### 14. Como funciona o Piloto do Dia 10 (Regra das 4 Travas)?
Na aba **Metas & Aporte** (`/carteira?aba=metas`) com o modo **Por Ativo (Trilha)** ativo, o `calculateDay10Orders` (`src/lib/portfolio/asset-plan.ts`) calcula ordens de compra **exclusivamente em cotas inteiras** sobre `Aporte + Dividendos + Sobra anterior`, aplicando 4 travas:
1. **Saúde:** ignora ativos congelados (`status = 'frozen'`) ou sem cotação válida.
2. **Fase & Atraso:** considera apenas ativos desbloqueados pelo patrimônio atual e prioriza recém-desbloqueados com `0 cotas`, seguidos pelo maior déficit em `R$` e menor `P/VP`.
3. **Teto de P/VP:** bloqueia compras quando `P/VP atual > max_pvp`.
4. **Concentração & Troco:** concentra em até `3` ativos por mês e aplica a **Regra do Troco**: enquanto a sobra de caixa for `> R$ 20`, adiciona `+1` cota inteira do ativo elegível mais acessível com déficit/menor `P/VP`; o restante fica registrado em `cash_carryover_brl` para o próximo aporte.

### 15. Por que o VP por cota (`vp_per_share`) é atualizado manualmente a cada trimestre?
APIs gratuitas como o Yahoo Finance frequentemente retornam `bookValue` ausente ou desatualizado para FIIs brasileiros, e portais terceiros bloqueiam *scraping* em ambiente Serverless. Manter `vp_per_share` salvo em `portfolio_plan_items` (com links diretos para Investidor10 e Fundos.NET na interface) garante que `P/VP = Cotação ao vivo ÷ VP salvo` seja instantâneo, preciso e imune a bloqueios externos.
