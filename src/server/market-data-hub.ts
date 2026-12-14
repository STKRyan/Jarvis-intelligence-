import { EventEmitter } from 'node:events';
import { analyzeOhlcv, toChartDatasets, type OhlcvCandle } from './market-analysis.ts';

const ASSETS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE'];
const ASSET_SET = new Set(ASSETS);
const COINBASE_PRODUCTS: Record<string, string> = {
  BTC: 'BTC-USD', ETH: 'ETH-USD', SOL: 'SOL-USD', XRP: 'XRP-USD', DOGE: 'DOGE-USD', BNB: 'BNB-USD',
};
const BINANCE_BASES = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://data-api.binance.vision',
];
type Timeframe = '5m' | '15m';
type MarketDataInput = {
  asset: string;
  timestamp?: number;
  source?: string;
  timeframes: Record<Timeframe, { candles: OhlcvCandle[] }>;
  exchange?: Record<string, unknown>;
  coinbase?: Record<string, unknown>;
};
export type EnrichedMarketSnapshot = {
  asset: string;
  timestamp: number;
  source: string;
  price: number;
  exchange: Record<string, unknown>;
  coinbase: Record<string, unknown>;
  timeframes: Record<Timeframe, { candles: OhlcvCandle[]; analysis: ReturnType<typeof analyzeOhlcv>; chartDatasets: unknown[] }>;
  discordEmbeds: Array<Record<string, unknown>>;
};

async function fetchJson(url: string, timeoutMs = 5_000): Promise<any> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Jarvis-Canonical-Market-Data/1.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
  return response.json();
}

async function fetchBinance(path: string, params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  let lastError: unknown;
  for (const base of BINANCE_BASES) {
    try {
      return await fetchJson(`${base}${path}?${query}`);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('All Binance market-data endpoints failed');
}

function normalizeCandles(raw: unknown): OhlcvCandle[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-140).map((item: any) => ({
    time: Number(item.time),
    open: Number(item.open),
    high: Number(item.high),
    low: Number(item.low),
    close: Number(item.close),
    volume: Number(item.volume ?? 0),
    closeTime: Number(item.closeTime ?? item.time),
    closed: item.closed !== false,
  })).filter((c) =>
    Number.isFinite(c.time) && c.time > 0 &&
    [c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite) &&
    c.open > 0 && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close) && c.volume >= 0
  ).sort((a, b) => a.time - b.time);
}

function mapBinanceKlines(rows: any[]): OhlcvCandle[] {
  const now = Date.now();
  return normalizeCandles(rows.map((row) => ({
    time: Number(row[0]), open: Number(row[1]), high: Number(row[2]),
    low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]),
    closeTime: Number(row[6]), closed: Number(row[6]) < now,
  })));
}

function makeDiscordEmbed(snapshot: Omit<EnrichedMarketSnapshot, 'discordEmbeds'>) {
  const five = snapshot.timeframes['5m'].analysis.latest;
  const fifteen = snapshot.timeframes['15m'].analysis.latest;
  const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 });
  const field = (name: string, value: string, inline = true) => ({ name, value: value.slice(0, 1024), inline });
  const change = Number((snapshot.exchange as any).change24h ?? 0);
  return {
    title: `JARVIS MARKET CHART · ${snapshot.asset}`,
    url: 'https://jarvis-enterpris.onrender.com',
    description: `Spot $${money(snapshot.price)} · 24h ${change >= 0 ? '+' : ''}${change.toFixed(2)}% · Source: ${snapshot.source} · Updated <t:${Math.floor(snapshot.timestamp / 1000)}:R>`,
    color: 0x38bdf8,
    fields: [
      field('5m RSI / Connors', `${five.rsi?.toFixed(1) ?? 'warming'} / ${five.connorsRsi?.toFixed(1) ?? 'warming'}`),
      field('15m RSI / Connors', `${fifteen.rsi?.toFixed(1) ?? 'warming'} / ${fifteen.connorsRsi?.toFixed(1) ?? 'warming'}`),
      field('5m SMA / EMA', `${five.sma20 ? money(five.sma20) : 'warming'} / ${five.ema20 ? money(five.ema20) : 'warming'}`),
      field('15m SMA / EMA', `${fifteen.sma20 ? money(fifteen.sma20) : 'warming'} / ${fifteen.ema20 ? money(fifteen.ema20) : 'warming'}`),
      field('5m / 15m VWAP', `${five.vwap ? money(five.vwap) : 'warming'} / ${fifteen.vwap ? money(fifteen.vwap) : 'warming'}`),
      field('5m Support', snapshot.timeframes['5m'].analysis.structure.supports.slice(0, 2).map((x) => money(x.price)).join(' · ') || 'Not established'),
      field('5m Resistance', snapshot.timeframes['5m'].analysis.structure.resistances.slice(0, 2).map((x) => money(x.price)).join(' · ') || 'Not established'),
      field('15m Patterns', snapshot.timeframes['15m'].analysis.patterns.map((x) => `${x.type} · ${x.status}`).join('\n') || 'No confirmed pattern'),
    ],
    footer: { text: 'Market evidence only · paper mode · not an execution instruction' },
    timestamp: new Date(snapshot.timestamp).toISOString(),
  };
}

function coinbaseUnavailable(asset: string, reason: string) {
  return {
    available: false, fresh: false, asset, product: COINBASE_PRODUCTS[asset] ?? null,
    trade_count: 0, buy_notional: 0, sell_notional: 0, net_flow_pct: null,
    bid: null, ask: null, spread_pct: null, imbalance: null, depth_usd: null,
    top3_bid_depth_usd: null, top3_ask_depth_usd: null, top3_imbalance: null,
    book_age: null, trade_age: null, last_price: null, persistent_book_side: null, reason,
  };
}

export class MarketDataHub extends EventEmitter {
  private snapshots = new Map<string, EnrichedMarketSnapshot>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private refreshBusy = false;
  private auxiliaryLast = new Map<string, number>();
  private auxiliaryInflight = new Map<string, Promise<EnrichedMarketSnapshot | null>>();
  private assetErrorLogAt = new Map<string, number>();
  private warmupLogAt = 0;

  start(intervalMs = 10_000) {
    if (this.timer) return;
    void this.refreshAll();
    this.timer = setInterval(() => { void this.refreshAll(); }, intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async refreshAll() {
    if (this.refreshBusy) return;
    this.refreshBusy = true;
    try {
      const symbols = ASSETS.map((asset) => `${asset}USDT`);
      const tickerRows = await fetchBinance('/api/v3/ticker/24hr', { symbols: JSON.stringify(symbols) }).catch(() => []);
      const tickerMap = new Map<string, any>();
      for (const row of (Array.isArray(tickerRows) ? tickerRows : []) as any[]) tickerMap.set(String(row.symbol), row);
      const results = await Promise.all(ASSETS.map(async (asset) => {
        try {
          const pair = `${asset}USDT`;
          const [raw5, raw15] = await Promise.all([
            fetchBinance('/api/v3/klines', { symbol: pair, interval: '5m', limit: '140' }),
            fetchBinance('/api/v3/klines', { symbol: pair, interval: '15m', limit: '140' }),
          ]);
          const five = mapBinanceKlines(raw5);
          const fifteen = mapBinanceKlines(raw15);
          if (five.length < 2 || fifteen.length < 2) return null;
          const ticker = tickerMap.get(pair);
          const latest = fifteen[fifteen.length - 1];
          const fallbackStart = fifteen.length >= 97 ? fifteen[fifteen.length - 97].open : fifteen[0].open;
          const fallbackChange = fallbackStart > 0 ? ((latest.close / fallbackStart) - 1) * 100 : 0;
          const fallbackVolume = fifteen.slice(-96).reduce((sum, candle) => sum + candle.volume * candle.close, 0);
          const previous = this.snapshots.get(asset);
          const previousExchange = previous?.exchange ?? {};
          const exchange = {
            last_price: Number(ticker?.lastPrice) || latest.close,
            change24h: Number.isFinite(Number(ticker?.priceChangePercent)) ? Number(ticker.priceChangePercent) : fallbackChange,
            volume24h: Number.isFinite(Number(ticker?.quoteVolume)) ? Number(ticker.quoteVolume) : fallbackVolume,
            top5_bid_levels: (previousExchange as any).top5_bid_levels ?? [],
            top5_ask_levels: (previousExchange as any).top5_ask_levels ?? [],
            top5_bid_depth_usd: (previousExchange as any).top5_bid_depth_usd ?? 0,
            top5_ask_depth_usd: (previousExchange as any).top5_ask_depth_usd ?? 0,
            top5_imbalance: (previousExchange as any).top5_imbalance ?? 0,
            imbalance: (previousExchange as any).imbalance ?? 0,
            depth_usd: (previousExchange as any).depth_usd ?? 0,
            source: 'binance-rest',
          };
          return this.ingest({
            asset, timestamp: Date.now(), source: 'binance-canonical-market-data',
            timeframes: { '5m': { candles: five }, '15m': { candles: fifteen } },
            exchange, coinbase: previous?.coinbase ?? coinbaseUnavailable(asset, 'Waiting for active-symbol Coinbase refresh.'),
          });
        } catch (error) {
          const now = Date.now();
          if (now - (this.assetErrorLogAt.get(asset) ?? 0) > 60_000) {
            console.warn(`[market-data] ${asset} refresh failed:`, error instanceof Error ? error.message : 'unknown error');
            this.assetErrorLogAt.set(asset, now);
          }
          return null;
        }
      }));
      if (results.every((item) => item === null) && this.snapshots.size === 0 && Date.now() - this.warmupLogAt > 60_000) {
        console.warn('[market-data] Waiting for Binance public market-data endpoints.');
        this.warmupLogAt = Date.now();
      }
    } finally {
      this.refreshBusy = false;
    }
  }

  async refreshAuxiliary(assetValue: string): Promise<EnrichedMarketSnapshot | null> {
    const asset = String(assetValue).toUpperCase();
    const current = this.snapshots.get(asset);
    if (!current || !ASSET_SET.has(asset)) return current ?? null;
    const now = Date.now();
    if (now - (this.auxiliaryLast.get(asset) ?? 0) < 4_000) return current;
    const inflight = this.auxiliaryInflight.get(asset);
    if (inflight) return inflight;
    const task = (async () => {
      const pair = `${asset}USDT`;
      const [depthResult, coinbaseResult] = await Promise.allSettled([
        fetchBinance('/api/v3/depth', { symbol: pair, limit: '5' }),
        this.fetchCoinbaseFlow(asset),
      ]);
      const latest = this.snapshots.get(asset) ?? current;
      const exchange = { ...latest.exchange };
      if (depthResult.status === 'fulfilled') {
        const depth = depthResult.value;
        const bids = (depth.bids ?? []).slice(0, 5).map((row: any) => ({ price: Number(row[0]), size: Number(row[1]), notional: Number(row[0]) * Number(row[1]) }));
        const asks = (depth.asks ?? []).slice(0, 5).map((row: any) => ({ price: Number(row[0]), size: Number(row[1]), notional: Number(row[0]) * Number(row[1]) }));
        exchange.top5_bid_levels = bids;
        exchange.top5_ask_levels = asks;
        const bidDepth = bids.reduce((sum: number, level: { notional: number }) => sum + level.notional, 0);
        const askDepth = asks.reduce((sum: number, level: { notional: number }) => sum + level.notional, 0);
        exchange.top5_bid_depth_usd = bidDepth;
        exchange.top5_ask_depth_usd = askDepth;
        exchange.top5_imbalance = (bidDepth - askDepth) / Math.max(1, bidDepth + askDepth);
        exchange.imbalance = exchange.top5_imbalance;
        exchange.depth_usd = Math.min(bidDepth, askDepth);
      }
      const coinbase = coinbaseResult.status === 'fulfilled'
        ? coinbaseResult.value
        : coinbaseUnavailable(asset, 'Coinbase public feed is temporarily unavailable.');
      const { discordEmbeds: _oldEmbeds, ...base } = latest;
      const updatedBase = { ...base, timestamp: Date.now(), exchange, coinbase };
      const updated: EnrichedMarketSnapshot = { ...updatedBase, discordEmbeds: [makeDiscordEmbed(updatedBase)] };
      this.snapshots.set(asset, updated);
      this.auxiliaryLast.set(asset, Date.now());
      this.emit('snapshot', updated);
      return updated;
    })().finally(() => this.auxiliaryInflight.delete(asset));
    this.auxiliaryInflight.set(asset, task);
    return task;
  }

  private async fetchCoinbaseFlow(asset: string) {
    const product = COINBASE_PRODUCTS[asset];
    if (!product) return coinbaseUnavailable(asset, 'Coinbase USD market unavailable for this asset.');
    const base = 'https://api.exchange.coinbase.com';
    const [book, trades] = await Promise.all([
      fetchJson(`${base}/products/${product}/book?level=2`, 4_000),
      fetchJson(`${base}/products/${product}/trades?limit=100`, 4_000),
    ]);
    const now = Date.now();
    const bids = (book.bids ?? []).map((row: any) => [Number(row[0]), Number(row[1])]).filter((x: number[]) => x[0] > 0 && x[1] > 0).sort((a: number[], b: number[]) => b[0] - a[0]);
    const asks = (book.asks ?? []).map((row: any) => [Number(row[0]), Number(row[1])]).filter((x: number[]) => x[0] > 0 && x[1] > 0).sort((a: number[], b: number[]) => a[0] - b[0]);
    const recent = (Array.isArray(trades) ? trades : []).filter((trade: any) => {
      const time = Date.parse(String(trade.time ?? ''));
      return Number.isFinite(time) && now - time <= 10_000;
    });
    const buy = recent.filter((trade: any) => String(trade.side).toUpperCase() === 'BUY')
      .reduce((sum: number, trade: any) => sum + Number(trade.price) * Number(trade.size), 0);
    const sell = recent.filter((trade: any) => String(trade.side).toUpperCase() === 'SELL')
      .reduce((sum: number, trade: any) => sum + Number(trade.price) * Number(trade.size), 0);
    const bid = bids[0]?.[0] ?? null;
    const ask = asks[0]?.[0] ?? null;
    const bidDepth = bids.slice(0, 10).reduce((sum: number, row: number[]) => sum + row[0] * row[1], 0);
    const askDepth = asks.slice(0, 10).reduce((sum: number, row: number[]) => sum + row[0] * row[1], 0);
    const top3Bid = bids.slice(0, 3).reduce((sum: number, row: number[]) => sum + row[0] * row[1], 0);
    const top3Ask = asks.slice(0, 3).reduce((sum: number, row: number[]) => sum + row[0] * row[1], 0);
    const total = buy + sell;
    return {
      source: 'COINBASE', asset, product, available: bids.length > 0 && asks.length > 0 && recent.length > 0,
      fresh: true, trade_count: recent.length, buy_notional: buy, sell_notional: sell,
      net_flow_pct: total > 0 ? ((buy - sell) / total) * 100 : null,
      bid, ask, spread_pct: bid && ask ? ((ask - bid) / ((ask + bid) / 2)) * 100 : null,
      imbalance: bidDepth + askDepth > 0 ? (bidDepth - askDepth) / (bidDepth + askDepth) : null,
      depth_usd: Math.min(bidDepth, askDepth),
      top3_bid_depth_usd: top3Bid, top3_ask_depth_usd: top3Ask,
      top3_imbalance: top3Bid + top3Ask > 0 ? (top3Bid - top3Ask) / (top3Bid + top3Ask) : null,
      book_age: 0, trade_age: recent.length ? 0 : null, last_price: recent[0]?.price ? Number(recent[0].price) : null,
      persistent_book_side: null,
      reason: recent.length ? 'fresh Coinbase public book and trades' : 'Coinbase book is fresh; no recent trades in the 10-second window',
    };
  }

  ingest(input: MarketDataInput): EnrichedMarketSnapshot {
    const asset = String(input?.asset ?? '').toUpperCase();
    if (!ASSET_SET.has(asset)) throw new Error('Unsupported market asset');
    if (!input.timeframes || !input.timeframes['5m'] || !input.timeframes['15m']) {
      throw new Error('Both 5m and 15m candle series are required');
    }
    const five = normalizeCandles(input.timeframes['5m'].candles);
    const fifteen = normalizeCandles(input.timeframes['15m'].candles);
    if (five.length < 2 || fifteen.length < 2) throw new Error('At least two valid candles are required per timeframe');
    const timestamp = Number(input.timestamp) || Date.now();
    const price = Number((input.exchange as any)?.last_price) || five.at(-1)!.close;
    const base = {
      asset, timestamp, source: String(input.source || 'binance-canonical-market-data').slice(0, 80),
      price,
      exchange: input.exchange && typeof input.exchange === 'object' ? input.exchange : {},
      coinbase: input.coinbase && typeof input.coinbase === 'object' ? input.coinbase : coinbaseUnavailable(asset, 'Waiting for Coinbase refresh.'),
      timeframes: {
        '5m': { candles: five, analysis: analyzeOhlcv(five, asset, '5m'), chartDatasets: [] as unknown[] },
        '15m': { candles: fifteen, analysis: analyzeOhlcv(fifteen, asset, '15m'), chartDatasets: [] as unknown[] },
      },
    };
    base.timeframes['5m'].chartDatasets = toChartDatasets(five, base.timeframes['5m'].analysis);
    base.timeframes['15m'].chartDatasets = toChartDatasets(fifteen, base.timeframes['15m'].analysis);
    const snapshot: EnrichedMarketSnapshot = { ...base, discordEmbeds: [makeDiscordEmbed(base)] };
    this.snapshots.set(asset, snapshot);
    this.emit('snapshot', snapshot);
    this.emit('ticker', this.getPrices());
    return snapshot;
  }

  getSnapshot(asset: string) {
    return this.snapshots.get(String(asset).toUpperCase()) ?? null;
  }

  getAllSnapshots() {
    return Array.from(this.snapshots.values()).sort((a, b) => a.asset.localeCompare(b.asset));
  }

  getPrices() {
    const prices: Record<string, { price: number; change24h: number; volume24h: number; updatedAt: number; source: 'binance' }> = {};
    for (const [asset, snapshot] of this.snapshots) {
      prices[asset] = {
        price: snapshot.price,
        change24h: Number((snapshot.exchange as any).change24h ?? 0),
        volume24h: Number((snapshot.exchange as any).volume24h ?? 0),
        updatedAt: snapshot.timestamp,
        source: 'binance',
      };
    }
    return prices;
  }
}
