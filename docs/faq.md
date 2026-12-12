# Perguntas Frequentes (FAQ)

[← Índice da Documentação](./index.md) · [← README](../README.md)

### 1. Por que a cotação não atualizou quando abri a Carteira à noite ou no fim de semana?
O componente `PortfolioAutoRefresh` dispara `POST /api/quotes/refresh` com `force: false`. Se o mercado do ativo (B3 ou EUA) estiver fechado e `quotes_cache.updated_at` já for posterior ao último fechamento oficial (`09:55–18:20` SP para B3; `09:30–16:15` NY para EUA), o backend reutiliza o cache intencionalmente para economizar chamadas. Criptoativos operam 24/7 com TTL de 15 minutos.

### 2. Posso forçar a atualização das cotações a qualquer momento?
Sim. Na tela de **Configurações** (`/configuracoes`), há a opção de sincronização manual (`force: true`), sujeita a um **cooldown de 60 segundos** por usuário para evitar bloqueios dos provedores gratuitos.

### 3. Por que o saldo de Renda Fixa mostra o valor bruto e não deduz IR ou IOF?
O motor de cálculo em `src/lib/market/fixed-income-calc.ts` calcula a evolução **bruta** acumulada com base nas séries oficiais do Banco Central (CDI, Selic, IPCA e Meta Selic) em base 252 dias úteis. Quando você registra o **resgate** de um título (`redeemFixedIncomeAsset`), informa o valor efetivamente resgatado (`redeemed_amount`), que passa a ser usado diretamente.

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
