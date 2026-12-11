import { normalizeAssetSymbol } from "@/lib/market/symbols";
import type { AssetClass } from "@/types/database";

export interface TickerCatalogItem {
  ticker: string;
  name: string;
  assetClass: AssetClass;
}

const ACAO_BR_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "PETR4", name: "Petrobras PN", assetClass: "acao_br" },
  { ticker: "VALE3", name: "Vale ON", assetClass: "acao_br" },
  { ticker: "ITUB4", name: "Itaú Unibanco PN", assetClass: "acao_br" },
  { ticker: "BBAS3", name: "Banco do Brasil ON", assetClass: "acao_br" },
  { ticker: "WEGE3", name: "WEG ON", assetClass: "acao_br" },
  { ticker: "BBDC4", name: "Bradesco PN", assetClass: "acao_br" },
  { ticker: "ITSA4", name: "Itaúsa PN", assetClass: "acao_br" },
  { ticker: "BPAC11", name: "BTG Pactual Units", assetClass: "acao_br" },
  { ticker: "B3SA3", name: "B3 Brasil Bolsa Balcão ON", assetClass: "acao_br" },
  { ticker: "ABEV3", name: "Ambev ON", assetClass: "acao_br" },
  { ticker: "PRIO3", name: "PRIO (PetroRio) ON", assetClass: "acao_br" },
  { ticker: "SBSP3", name: "Sabesp ON", assetClass: "acao_br" },
  { ticker: "ELET3", name: "Eletrobras ON", assetClass: "acao_br" },
  { ticker: "EQTL3", name: "Equatorial Energia ON", assetClass: "acao_br" },
  { ticker: "RENT3", name: "Localiza ON", assetClass: "acao_br" },
  { ticker: "RADL3", name: "Raia Drogasil ON", assetClass: "acao_br" },
  { ticker: "SUZB3", name: "Suzano ON", assetClass: "acao_br" },
  { ticker: "BBSE3", name: "BB Seguridade ON", assetClass: "acao_br" },
  { ticker: "TAEE11", name: "Taesa Units", assetClass: "acao_br" },
  { ticker: "EGIE3", name: "Engie Brasil ON", assetClass: "acao_br" },
  { ticker: "CMIG4", name: "Cemig PN", assetClass: "acao_br" },
  { ticker: "CPLE6", name: "Copel PNB", assetClass: "acao_br" },
  { ticker: "ISAE4", name: "ISA Energia (CTEEP) PN", assetClass: "acao_br" },
  { ticker: "SANB11", name: "Santander Brasil Units", assetClass: "acao_br" },
  { ticker: "CXSE3", name: "Caixa Seguridade ON", assetClass: "acao_br" },
  { ticker: "VIVT3", name: "Telefônica Vivo ON", assetClass: "acao_br" },
  { ticker: "TIMS3", name: "TIM ON", assetClass: "acao_br" },
  { ticker: "EMBR3", name: "Embraer ON", assetClass: "acao_br" },
  { ticker: "JBSS3", name: "JBS ON", assetClass: "acao_br" },
  { ticker: "KLBN11", name: "Klabin Units", assetClass: "acao_br" },
  { ticker: "GGBR4", name: "Gerdau PN", assetClass: "acao_br" },
  { ticker: "CSNA3", name: "CSN Siderúrgica Nacional ON", assetClass: "acao_br" },
  { ticker: "VBBR3", name: "Vibra Energia ON", assetClass: "acao_br" },
  { ticker: "UGPA3", name: "Ultrapar ON", assetClass: "acao_br" },
  { ticker: "RDOR3", name: "Rede D'Or ON", assetClass: "acao_br" },
  { ticker: "LREN3", name: "Lojas Renner ON", assetClass: "acao_br" },
  { ticker: "TOTS3", name: "TOTVS ON", assetClass: "acao_br" },
  { ticker: "RAIL3", name: "Rumo ON", assetClass: "acao_br" },
  { ticker: "MGLU3", name: "Magazine Luiza ON", assetClass: "acao_br" },
  { ticker: "PETR3", name: "Petrobras ON", assetClass: "acao_br" },
];

const FII_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "MXRF11", name: "Maxi Renda FII", assetClass: "fii" },
  { ticker: "HGLG11", name: "CSHG Logística FII", assetClass: "fii" },
  { ticker: "XPML11", name: "XP Malls FII", assetClass: "fii" },
  { ticker: "KNRI11", name: "Kinea Renda Imobiliária FII", assetClass: "fii" },
  { ticker: "BTLG11", name: "BTG Pactual Logística FII", assetClass: "fii" },
  { ticker: "VISC11", name: "Vinci Shopping Centers FII", assetClass: "fii" },
  { ticker: "KNCR11", name: "Kinea Rendimentos Imobiliários FII", assetClass: "fii" },
  { ticker: "CPTS11", name: "Capitânia Securities II FII", assetClass: "fii" },
  { ticker: "XPLG11", name: "XP Log FII", assetClass: "fii" },
  { ticker: "BCFF11", name: "BTG Pactual Fundo de Fundos", assetClass: "fii" },
  { ticker: "KNIP11", name: "Kinea Índices de Preços FII", assetClass: "fii" },
  { ticker: "HGBS11", name: "Hedge Brasil Shopping FII", assetClass: "fii" },
  { ticker: "HGRU11", name: "CSHG Renda Urbana FII", assetClass: "fii" },
  { ticker: "HGCR11", name: "CSHG Recebíveis Imobiliários FII", assetClass: "fii" },
  { ticker: "IRDM11", name: "Iridium Recebíveis Imobiliários FII", assetClass: "fii" },
  { ticker: "KNSC11", name: "Kinea Securities FII", assetClass: "fii" },
  { ticker: "KNHY11", name: "Kinea High Yield CRI FII", assetClass: "fii" },
  { ticker: "BRCO11", name: "Bresco Logística FII", assetClass: "fii" },
  { ticker: "VILG11", name: "Vinci Logística FII", assetClass: "fii" },
  { ticker: "LVBI11", name: "VBI Logístico FII", assetClass: "fii" },
  { ticker: "PVBI11", name: "VBI Prime Properties FII", assetClass: "fii" },
  { ticker: "HGRE11", name: "CSHG Real Estate FII", assetClass: "fii" },
  { ticker: "ALZR11", name: "Alianza Trust Renda Imobiliária FII", assetClass: "fii" },
  { ticker: "TRXF11", name: "TRX Real Estate FII", assetClass: "fii" },
  { ticker: "GARE11", name: "Guardian Real Estate FII", assetClass: "fii" },
  { ticker: "VGHF11", name: "Valora Hedge Fund FII", assetClass: "fii" },
  { ticker: "RBRR11", name: "RBR Rendimento High Grade FII", assetClass: "fii" },
  { ticker: "MCCI11", name: "Mauá Capital Recebíveis FII", assetClass: "fii" },
  { ticker: "VRTA11", name: "Fator Verità FII", assetClass: "fii" },
  { ticker: "TGAR11", name: "TG Ativo Real FII", assetClass: "fii" },
  { ticker: "RZTR11", name: "Riza Terrax FII", assetClass: "fii" },
  { ticker: "HSML11", name: "HSI Malls FII", assetClass: "fii" },
  { ticker: "MALL11", name: "Genial Malls FII", assetClass: "fii" },
  { ticker: "JSRE11", name: "JS Real Estate Multigestão FII", assetClass: "fii" },
  { ticker: "KISU11", name: "Kilima Fundo de Fundos", assetClass: "fii" },
];

const ETF_BR_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "IVVB11", name: "iShares S&P 500 Fundo de Índice", assetClass: "etf_br" },
  { ticker: "BOVA11", name: "iShares Ibovespa Fundo de Índice", assetClass: "etf_br" },
  { ticker: "SMAL11", name: "iShares BM&FBovespa Small Cap", assetClass: "etf_br" },
  { ticker: "WRLD11", name: "Investo FTSE Global Equities", assetClass: "etf_br" },
  { ticker: "DIVO11", name: "It Now IDIV Dividendos", assetClass: "etf_br" },
  { ticker: "HASH11", name: "Hashdex Nasdaq Crypto Index", assetClass: "etf_br" },
  { ticker: "NASD11", name: "Trend ETF Nasdaq 100", assetClass: "etf_br" },
  { ticker: "SPXI11", name: "It Now S&P 500 TRN", assetClass: "etf_br" },
  { ticker: "BOVV11", name: "It Now Ibovespa Fundo de Índice", assetClass: "etf_br" },
  { ticker: "BBOV11", name: "BB ETF Ibovespa", assetClass: "etf_br" },
  { ticker: "GOLD11", name: "Trend ETF LBMA Ouro", assetClass: "etf_br" },
  { ticker: "QBTC11", name: "QR CME CF Bitcoin Reference Rate", assetClass: "etf_br" },
  { ticker: "BITH11", name: "Hashdex Nasdaq Bitcoin Reference Price", assetClass: "etf_br" },
  { ticker: "ETHE11", name: "Hashdex Nasdaq Ethereum Reference Price", assetClass: "etf_br" },
  { ticker: "SOLH11", name: "Hashdex Nasdaq Solana", assetClass: "etf_br" },
  { ticker: "ACWI11", name: "Trend ETF MSCI ACWI", assetClass: "etf_br" },
  { ticker: "EURP11", name: "Trend ETF MSCI Europa", assetClass: "etf_br" },
  { ticker: "XINA11", name: "Trend ETF MSCI China", assetClass: "etf_br" },
  { ticker: "CHIP11", name: "Investo Bloomberg Semiconductor", assetClass: "etf_br" },
  { ticker: "TECK11", name: "It Now NYSE FANG+ Tecnologia", assetClass: "etf_br" },
  { ticker: "NDIV11", name: "Nu Renda Ibov Smart Dividendos", assetClass: "etf_br" },
  { ticker: "NSDV11", name: "Nu Ibov Smart Dividendos", assetClass: "etf_br" },
  { ticker: "IMAB11", name: "It Now IMA-B Fundo de Índice", assetClass: "etf_br" },
  { ticker: "B5P211", name: "It Now IMA-B5 P2 Renda Fixa", assetClass: "etf_br" },
  { ticker: "IB5M11", name: "It Now IMA-B5+ Renda Fixa", assetClass: "etf_br" },
  { ticker: "LFTS11", name: "Investo Teva Tesouro Selic", assetClass: "etf_br" },
];

const BDR_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "AAPL34", name: "Apple Inc. BDR", assetClass: "bdr" },
  { ticker: "MSFT34", name: "Microsoft Corp. BDR", assetClass: "bdr" },
  { ticker: "NVDC34", name: "NVIDIA Corp. BDR", assetClass: "bdr" },
  { ticker: "AMZO34", name: "Amazon.com Inc. BDR", assetClass: "bdr" },
  { ticker: "GOGL34", name: "Alphabet (Google) BDR", assetClass: "bdr" },
  { ticker: "M1TA34", name: "Meta Platforms BDR", assetClass: "bdr" },
  { ticker: "TSLA34", name: "Tesla Inc. BDR", assetClass: "bdr" },
  { ticker: "BERK34", name: "Berkshire Hathaway BDR", assetClass: "bdr" },
  { ticker: "ROXO34", name: "Nu Holdings (Nubank) BDR", assetClass: "bdr" },
  { ticker: "MELI34", name: "MercadoLibre BDR", assetClass: "bdr" },
  { ticker: "INBR32", name: "Inter & Co (Banco Inter) BDR", assetClass: "bdr" },
  { ticker: "XPBR31", name: "XP Inc. BDR", assetClass: "bdr" },
  { ticker: "NFLX34", name: "Netflix Inc. BDR", assetClass: "bdr" },
  { ticker: "DISB34", name: "Walt Disney Co. BDR", assetClass: "bdr" },
  { ticker: "TSMC34", name: "Taiwan Semiconductor (TSMC) BDR", assetClass: "bdr" },
  { ticker: "AVGO34", name: "Broadcom Inc. BDR", assetClass: "bdr" },
  { ticker: "A1MD34", name: "Advanced Micro Devices (AMD) BDR", assetClass: "bdr" },
  { ticker: "ITLC34", name: "Intel Corp. BDR", assetClass: "bdr" },
  { ticker: "ORCL34", name: "Oracle Corp. BDR", assetClass: "bdr" },
  { ticker: "SSFO34", name: "Salesforce Inc. BDR", assetClass: "bdr" },
  { ticker: "ADBE34", name: "Adobe Inc. BDR", assetClass: "bdr" },
  { ticker: "VISA34", name: "Visa Inc. BDR", assetClass: "bdr" },
  { ticker: "MSCD34", name: "Mastercard Inc. BDR", assetClass: "bdr" },
  { ticker: "JPMC34", name: "JPMorgan Chase BDR", assetClass: "bdr" },
  { ticker: "BOAC34", name: "Bank of America BDR", assetClass: "bdr" },
  { ticker: "COCA34", name: "Coca-Cola Co. BDR", assetClass: "bdr" },
  { ticker: "PEPB34", name: "PepsiCo Inc. BDR", assetClass: "bdr" },
  { ticker: "MCDC34", name: "McDonald's Corp. BDR", assetClass: "bdr" },
  { ticker: "NIKE34", name: "Nike Inc. BDR", assetClass: "bdr" },
  { ticker: "WALM34", name: "Walmart Inc. BDR", assetClass: "bdr" },
  { ticker: "COWC34", name: "Costco Wholesale BDR", assetClass: "bdr" },
  { ticker: "JNJB34", name: "Johnson & Johnson BDR", assetClass: "bdr" },
  { ticker: "PFIZ34", name: "Pfizer Inc. BDR", assetClass: "bdr" },
  { ticker: "EXXO34", name: "Exxon Mobil Corp. BDR", assetClass: "bdr" },
];

const STOCK_US_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "AAPL", name: "Apple Inc.", assetClass: "stock_us" },
  { ticker: "MSFT", name: "Microsoft Corporation", assetClass: "stock_us" },
  { ticker: "NVDA", name: "NVIDIA Corporation", assetClass: "stock_us" },
  { ticker: "AMZN", name: "Amazon.com Inc.", assetClass: "stock_us" },
  { ticker: "GOOGL", name: "Alphabet Inc. (Google)", assetClass: "stock_us" },
  { ticker: "META", name: "Meta Platforms Inc.", assetClass: "stock_us" },
  { ticker: "TSLA", name: "Tesla Inc.", assetClass: "stock_us" },
  { ticker: "BRK-B", name: "Berkshire Hathaway Inc. Class B", assetClass: "stock_us" },
  { ticker: "AVGO", name: "Broadcom Inc.", assetClass: "stock_us" },
  { ticker: "LLY", name: "Eli Lilly and Company", assetClass: "stock_us" },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", assetClass: "stock_us" },
  { ticker: "V", name: "Visa Inc.", assetClass: "stock_us" },
  { ticker: "MA", name: "Mastercard Incorporated", assetClass: "stock_us" },
  { ticker: "UNH", name: "UnitedHealth Group", assetClass: "stock_us" },
  { ticker: "XOM", name: "Exxon Mobil Corporation", assetClass: "stock_us" },
  { ticker: "COST", name: "Costco Wholesale Corporation", assetClass: "stock_us" },
  { ticker: "WMT", name: "Walmart Inc.", assetClass: "stock_us" },
  { ticker: "HD", name: "The Home Depot Inc.", assetClass: "stock_us" },
  { ticker: "PG", name: "Procter & Gamble Co.", assetClass: "stock_us" },
  { ticker: "JNJ", name: "Johnson & Johnson", assetClass: "stock_us" },
  { ticker: "NFLX", name: "Netflix Inc.", assetClass: "stock_us" },
  { ticker: "ORCL", name: "Oracle Corporation", assetClass: "stock_us" },
  { ticker: "CRM", name: "Salesforce Inc.", assetClass: "stock_us" },
  { ticker: "AMD", name: "Advanced Micro Devices Inc.", assetClass: "stock_us" },
  { ticker: "ADBE", name: "Adobe Inc.", assetClass: "stock_us" },
  { ticker: "KO", name: "The Coca-Cola Company", assetClass: "stock_us" },
  { ticker: "PEP", name: "PepsiCo Inc.", assetClass: "stock_us" },
  { ticker: "MCD", name: "McDonald's Corporation", assetClass: "stock_us" },
  { ticker: "DIS", name: "The Walt Disney Company", assetClass: "stock_us" },
  { ticker: "CSCO", name: "Cisco Systems Inc.", assetClass: "stock_us" },
  { ticker: "INTC", name: "Intel Corporation", assetClass: "stock_us" },
  { ticker: "QCOM", name: "Qualcomm Incorporated", assetClass: "stock_us" },
  { ticker: "TSM", name: "Taiwan Semiconductor (TSMC)", assetClass: "stock_us" },
  { ticker: "NU", name: "Nu Holdings Ltd. (Nubank)", assetClass: "stock_us" },
  { ticker: "MELI", name: "MercadoLibre Inc.", assetClass: "stock_us" },
];

const ETF_US_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "VOO", name: "Vanguard S&P 500 ETF", assetClass: "etf_us" },
  { ticker: "QQQ", name: "Invesco QQQ Trust (Nasdaq-100)", assetClass: "etf_us" },
  { ticker: "VT", name: "Vanguard Total World Stock ETF", assetClass: "etf_us" },
  { ticker: "SCHD", name: "Schwab U.S. Dividend Equity ETF", assetClass: "etf_us" },
  { ticker: "IVV", name: "iShares Core S&P 500 ETF", assetClass: "etf_us" },
  { ticker: "SPY", name: "SPDR S&P 500 ETF Trust", assetClass: "etf_us" },
  { ticker: "VTI", name: "Vanguard Total Stock Market ETF", assetClass: "etf_us" },
  { ticker: "QQQM", name: "Invesco NASDAQ 100 ETF", assetClass: "etf_us" },
  { ticker: "VXUS", name: "Vanguard Total International Stock ETF", assetClass: "etf_us" },
  { ticker: "VEA", name: "Vanguard FTSE Developed Markets ETF", assetClass: "etf_us" },
  { ticker: "VWO", name: "Vanguard FTSE Emerging Markets ETF", assetClass: "etf_us" },
  { ticker: "VUG", name: "Vanguard Growth ETF", assetClass: "etf_us" },
  { ticker: "VTV", name: "Vanguard Value ETF", assetClass: "etf_us" },
  { ticker: "VIG", name: "Vanguard Dividend Appreciation ETF", assetClass: "etf_us" },
  { ticker: "DGRO", name: "iShares Core Dividend Growth ETF", assetClass: "etf_us" },
  { ticker: "JEPI", name: "JPMorgan Equity Premium Income ETF", assetClass: "etf_us" },
  { ticker: "JEPQ", name: "JPMorgan Nasdaq Equity Premium Income ETF", assetClass: "etf_us" },
  { ticker: "BND", name: "Vanguard Total Bond Market ETF", assetClass: "etf_us" },
  { ticker: "AGG", name: "iShares Core U.S. Aggregate Bond ETF", assetClass: "etf_us" },
  { ticker: "TLT", name: "iShares 20+ Year Treasury Bond ETF", assetClass: "etf_us" },
  { ticker: "SGOV", name: "iShares 0-3 Month Treasury Bond ETF", assetClass: "etf_us" },
  { ticker: "SHY", name: "iShares 1-3 Year Treasury Bond ETF", assetClass: "etf_us" },
  { ticker: "GLD", name: "SPDR Gold Shares", assetClass: "etf_us" },
  { ticker: "IAU", name: "iShares Gold Trust", assetClass: "etf_us" },
  { ticker: "IBIT", name: "iShares Bitcoin Trust ETF", assetClass: "etf_us" },
  { ticker: "VNQ", name: "Vanguard Real Estate ETF", assetClass: "etf_us" },
  { ticker: "XLK", name: "Technology Select Sector SPDR Fund", assetClass: "etf_us" },
  { ticker: "SOXX", name: "iShares Semiconductor ETF", assetClass: "etf_us" },
];

const CRIPTO_ITEMS: readonly TickerCatalogItem[] = [
  { ticker: "BTC", name: "Bitcoin", assetClass: "cripto" },
  { ticker: "ETH", name: "Ethereum", assetClass: "cripto" },
  { ticker: "SOL", name: "Solana", assetClass: "cripto" },
  { ticker: "BNB", name: "BNB", assetClass: "cripto" },
  { ticker: "USDT", name: "Tether USDt", assetClass: "cripto" },
  { ticker: "USDC", name: "USD Coin", assetClass: "cripto" },
  { ticker: "XRP", name: "XRP (Ripple)", assetClass: "cripto" },
  { ticker: "ADA", name: "Cardano", assetClass: "cripto" },
  { ticker: "LINK", name: "Chainlink", assetClass: "cripto" },
  { ticker: "AVAX", name: "Avalanche", assetClass: "cripto" },
  { ticker: "DOGE", name: "Dogecoin", assetClass: "cripto" },
  { ticker: "POL", name: "Polygon (ex-MATIC)", assetClass: "cripto" },
  { ticker: "DOT", name: "Polkadot", assetClass: "cripto" },
  { ticker: "LTC", name: "Litecoin", assetClass: "cripto" },
  { ticker: "TON", name: "Toncoin", assetClass: "cripto" },
  { ticker: "TRX", name: "TRON", assetClass: "cripto" },
  { ticker: "UNI", name: "Uniswap", assetClass: "cripto" },
  { ticker: "NEAR", name: "NEAR Protocol", assetClass: "cripto" },
  { ticker: "SUI", name: "Sui", assetClass: "cripto" },
  { ticker: "APT", name: "Aptos", assetClass: "cripto" },
  { ticker: "ATOM", name: "Cosmos", assetClass: "cripto" },
  { ticker: "AAVE", name: "Aave", assetClass: "cripto" },
  { ticker: "ARB", name: "Arbitrum", assetClass: "cripto" },
  { ticker: "OP", name: "Optimism", assetClass: "cripto" },
  { ticker: "RENDER", name: "Render", assetClass: "cripto" },
  { ticker: "INJ", name: "Injective", assetClass: "cripto" },
  { ticker: "XLM", name: "Stellar", assetClass: "cripto" },
  { ticker: "BCH", name: "Bitcoin Cash", assetClass: "cripto" },
  { ticker: "HBAR", name: "Hedera", assetClass: "cripto" },
  { ticker: "SHIB", name: "Shiba Inu", assetClass: "cripto" },
];

export const TICKER_CATALOG_BY_CLASS: Record<AssetClass, readonly TickerCatalogItem[]> = {
  acao_br: ACAO_BR_ITEMS,
  fii: FII_ITEMS,
  etf_br: ETF_BR_ITEMS,
  bdr: BDR_ITEMS,
  stock_us: STOCK_US_ITEMS,
  etf_us: ETF_US_ITEMS,
  cripto: CRIPTO_ITEMS,
};

function foldSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtra instantaneamente (0ms) o catálogo local da classe escolhida por ticker ou nome.
 * Se `query` estiver vazio, retorna toda a lista curada da classe para exibição imediata.
 */
export function searchLocalTickerCatalog(
  assetClass: AssetClass,
  query: string,
  limit = 40,
): TickerCatalogItem[] {
  const catalog = TICKER_CATALOG_BY_CLASS[assetClass] ?? [];
  const foldedQuery = foldSearchText(query);

  if (!foldedQuery) {
    return catalog.slice(0, limit);
  }

  const compactTickerQuery = foldedQuery.replace(/\.sa$/i, "").replace(/\s+/g, "");

  const scored: Array<{ item: TickerCatalogItem; score: number; index: number }> = [];

  for (let i = 0; i < catalog.length; i++) {
    const item = catalog[i];
    const tickerLower = item.ticker.toLowerCase();
    const nameFolded = foldSearchText(item.name);

    let score = -1;
    if (compactTickerQuery && tickerLower === compactTickerQuery) {
      score = 0;
    } else if (compactTickerQuery && tickerLower.startsWith(compactTickerQuery)) {
      score = 1;
    } else if (
      nameFolded.startsWith(foldedQuery) ||
      nameFolded.split(/[\s()/.-]+/).some((word) => word.startsWith(foldedQuery))
    ) {
      score = 2;
    } else if (compactTickerQuery && tickerLower.includes(compactTickerQuery)) {
      score = 3;
    } else if (nameFolded.includes(foldedQuery)) {
      score = 4;
    }

    if (score >= 0) {
      scored.push({ item, score, index: i });
    }
  }

  scored.sort((a, b) => (a.score !== b.score ? a.score - b.score : a.index - b.index));

  return scored.slice(0, limit).map((entry) => entry.item);
}

/**
 * Avalia se o texto digitado pode ser usado diretamente como um código de ticker
 * válido para a classe escolhida (exibindo a ação `Usar "XXXX"` no rodapé).
 */
export function extractCustomTickerCandidate(
  rawQuery: string,
  assetClass: AssetClass,
): string | null {
  const trimmed = rawQuery.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  try {
    const { ticker } = normalizeAssetSymbol(trimmed, assetClass);
    switch (assetClass) {
      case "acao_br":
      case "fii":
      case "etf_br":
      case "bdr":
        return /^[A-Z0-9]{4}\d{1,2}[A-Z]?$/.test(ticker) ? ticker : null;
      case "stock_us":
      case "etf_us":
        return /^[A-Z]{1,6}(-[A-Z])?$/.test(ticker) ? ticker : null;
      case "cripto":
        return /^[A-Z0-9]{2,12}$/.test(ticker) ? ticker : null;
    }
  } catch {
    return null;
  }
}
