import { EventEmitter } from 'node:events';
import { analyzeOhlcv, toChartDatasets, type OhlcvCandle } from './market-analysis.ts';

const ASSETS = new Set(['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE']);
type Timeframe = '5m' | '15m';
type FeedTimeframe = { candles: OhlcvCandle[] };
type MarketDataInput = {
  event_type?: string;
  schema_version?: number;
  asset: string;
  timestamp?: number;
  source?: string;
  timeframes: Record<Timeframe, FeedTimeframe>;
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

function makeDiscordEmbed(snapshot: Omit<EnrichedMarketSnapshot, 'discordEmbeds'>) {
  const five = snapshot.timeframes['5m'].analysis.latest;
  const fifteen = snapshot.timeframes['15m'].analysis.latest;
  const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 });
  const field = (name: string, value: string, inline = true) => ({ name, value: value.slice(0, 1024), inline });
  return {
    title: `JARVIS MARKET CHART · ${snapshot.asset}`,
    description: `Spot ${money(snapshot.price)} · 24h ${Number((snapshot.exchange as any).change24h ?? 0) >= 0 ? '+' : ''}${Number((snapshot.exchange as any).change24h ?? 0).toFixed(2)}% · Source: ${snapshot.source} · Updated <t:${Math.floor(snapshot.timestamp / 1000)}:R>`,
    color: 0x38bdf8,
    fields: [
      field('5m RSI / Connors', `${five.rsi?.toFixed(1) ?? 'warming'} / ${five.connorsRsi?.toFixed(1) ?? 'warming'}`),
      field('15m RSI / Connors', `${fifteen.rsi?.toFixed(1) ?? 'warming'} / ${fifteen.connorsRsi?.toFixed(1) ?? 'warming'}`),
      field('5m SMA / EMA', `${five.sma20 ? money(five.sma20) : 'warming'} / ${five.ema20 ? money(five.ema20) : 'warming'}`),
      field('15m SMA / EMA', `${fifteen.sma20 ? money(fifteen.sma20) : 'warming'} / ${fifteen.ema20 ? money(fifteen.ema20) : 'warming'}`),
      field('5m Support', snapshot.timeframes['5m'].analysis.structure.supports.slice(0, 2).map((x) => money(x.price)).join(' · ') || 'Not established'),
      field('5m Resistance', snapshot.timeframes['5m'].analysis.structure.resistances.slice(0, 2).map((x) => money(x.price)).join(' · ') || 'Not established'),
      field('15m Patterns', snapshot.timeframes['15m'].analysis.patterns.map((x) => `${x.type} · ${x.status}`).join('\n') || 'No confirmed pattern'),
    ],
    footer: { text: 'Market evidence only · paper mode · not an execution instruction' },
    timestamp: new Date(snapshot.timestamp).toISOString(),
  };
}

export class MarketDataHub extends EventEmitter {
  private snapshots = new Map<string, EnrichedMarketSnapshot>();

  ingest(input: MarketDataInput): EnrichedMarketSnapshot {
    const asset = String(input?.asset ?? '').toUpperCase();
    if (!ASSETS.has(asset)) throw new Error('Unsupported market asset');
    if (!input.timeframes || !input.timeframes['5m'] || !input.timeframes['15m']) {
      throw new Error('Both 5m and 15m candle series are required');
    }
    const five = normalizeCandles(input.timeframes['5m'].candles);
    const fifteen = normalizeCandles(input.timeframes['15m'].candles);
    if (five.length < 2 || fifteen.length < 2) throw new Error('At least two valid candles are required per timeframe');
    const timestamp = Number(input.timestamp) || Date.now();
    const price = Number((input.exchange as any)?.last_price) || five.at(-1)!.close;
    const base = {
      asset, timestamp, source: String(input.source || 'btc-safe-trader-v2').slice(0, 80),
      price,
      exchange: input.exchange && typeof input.exchange === 'object' ? input.exchange : {},
      coinbase: input.coinbase && typeof input.coinbase === 'object' ? input.coinbase : {},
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
