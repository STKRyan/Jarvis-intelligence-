import { EMA, RSI, SMA } from 'technicalindicators';

export interface OhlcvCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime?: number;
  closed?: boolean;
}

function align(values: number[], length: number, offset: number): Array<number | null> {
  const out: Array<number | null> = Array(length).fill(null);
  values.forEach((value, index) => {
    if (Number.isFinite(value) && index + offset < length) out[index + offset] = value;
  });
  return out;
}

function rsi(values: number[], period: number): Array<number | null> {
  if (values.length <= period || values.some((v) => !Number.isFinite(v))) return Array(values.length).fill(null);
  return align(RSI.calculate({ period, values }), values.length, period);
}

function sma(values: number[], period: number): Array<number | null> {
  if (values.length < period || values.some((v) => !Number.isFinite(v))) return Array(values.length).fill(null);
  return align(SMA.calculate({ period, values }), values.length, period - 1);
}

function ema(values: number[], period: number): Array<number | null> {
  if (values.length < period || values.some((v) => !Number.isFinite(v))) return Array(values.length).fill(null);
  return align(EMA.calculate({ period, values }), values.length, period - 1);
}

function streaks(closes: number[]): number[] {
  const out = Array(closes.length).fill(0);
  for (let i = 1; i < closes.length; i += 1) {
    if (closes[i] > closes[i - 1]) out[i] = out[i - 1] > 0 ? out[i - 1] + 1 : 1;
    else if (closes[i] < closes[i - 1]) out[i] = out[i - 1] < 0 ? out[i - 1] - 1 : -1;
  }
  return out;
}

function percentRank(values: Array<number | null>, period = 100): Array<number | null> {
  return values.map((value, index) => {
    if (value === null || !Number.isFinite(value) || index < period) return null;
    const window = values.slice(index - period, index);
    if (window.some((item) => item === null || !Number.isFinite(item))) return null;
    const below = window.filter((item) => (item as number) < value).length;
    const equal = window.filter((item) => item === value).length;
    return ((below + equal * 0.5) / period) * 100;
  });
}

function connorsRsi(closes: number[]): Array<number | null> {
  const priceRsi = rsi(closes, 3);
  const streakRsi = rsi(streaks(closes), 2);
  const returns: Array<number | null> = closes.map((close, i) =>
    i === 0 || closes[i - 1] === 0 ? null : ((close - closes[i - 1]) / closes[i - 1]) * 100
  );
  const ranks = percentRank(returns, 100);
  return closes.map((_, i) => {
    const parts = [priceRsi[i], streakRsi[i], ranks[i]];
    return parts.every((v) => typeof v === 'number' && Number.isFinite(v))
      ? (parts as number[]).reduce((sum, v) => sum + v, 0) / 3
      : null;
  });
}

function findPivots(candles: OhlcvCandle[], left = 3, right = 3) {
  const highs: Array<{ index: number; price: number }> = [];
  const lows: Array<{ index: number; price: number }> = [];
  for (let i = left; i < candles.length - right; i += 1) {
    const window = candles.slice(i - left, i + right + 1);
    if (window.every((c, j) => j === left || c.high <= candles[i].high)) highs.push({ index: i, price: candles[i].high });
    if (window.every((c, j) => j === left || c.low >= candles[i].low)) lows.push({ index: i, price: candles[i].low });
  }
  return { highs, lows };
}

function cluster(points: Array<{ index: number; price: number }>, tolerance = 0.0025) {
  const groups: Array<{ price: number; touches: number }> = [];
  for (const point of points) {
    const found = groups.find((g) => Math.abs(g.price - point.price) / Math.max(Math.abs(g.price), 1e-12) <= tolerance);
    if (found) {
      found.price = (found.price * found.touches + point.price) / (found.touches + 1);
      found.touches += 1;
    } else groups.push({ price: point.price, touches: 1 });
  }
  return groups.sort((a, b) => b.touches - a.touches);
}

export function analyzeOhlcv(candles: OhlcvCandle[], symbol: string, timeframe: '5m' | '15m') {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const rsiValues = rsi(closes, 14);
  const connors = connorsRsi(closes);
  const sma20 = sma(closes, 20);
  const ema20 = ema(closes, 20);
  const volumeSma = sma(volumes, 20);
  let cumulativePriceVolume = 0;
  let cumulativeVolume = 0;
  let currentSessionKey = '';
  const sessionForTime = (time: number) => {
    const date = new Date(time);
    const hour = date.getUTCHours();
    const sessionName = hour < 7 ? 'asia' : hour < 13 ? 'london' : hour < 21 ? 'new-york' : 'late-new-york';
    return { name: sessionName, key: `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}-${sessionName}` };
  };
  const vwap: Array<number | null> = candles.map((candle) => {
    const session = sessionForTime(candle.time);
    if (session.key !== currentSessionKey) {
      currentSessionKey = session.key;
      cumulativePriceVolume = 0;
      cumulativeVolume = 0;
    }
    const typicalPrice = (candle.high + candle.low + candle.close) / 3;
    cumulativePriceVolume += typicalPrice * candle.volume;
    cumulativeVolume += candle.volume;
    return cumulativeVolume > 0 ? cumulativePriceVolume / cumulativeVolume : null;
  });
  const last = candles[candles.length - 1];
  const latestRsi = rsiValues.at(-1) ?? null;
  const latestConnors = connors.at(-1) ?? null;
  const latestSma = sma20.at(-1) ?? null;
  const latestEma = ema20.at(-1) ?? null;
  const latestVolumeSma = volumeSma.at(-1) ?? null;
  const pivots = findPivots(candles);
  const supports = cluster(pivots.lows).filter((x) => x.price <= last.close).slice(0, 5);
  const resistances = cluster(pivots.highs).filter((x) => x.price >= last.close).slice(0, 5);
  const patterns: Array<{ type: string; status: string; level: number; neckline: number }> = [];
  const detect = (points: Array<{ index: number; price: number }>, type: 'double-top' | 'double-bottom') => {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const a = points[i], b = points[j];
        if (b.index - a.index < 5 || Math.abs(a.price - b.price) / Math.max(Math.abs(a.price), 1e-12) > 0.006) continue;
        const between = candles.slice(a.index + 1, b.index);
        if (!between.length) continue;
        const neckline = type === 'double-top'
          ? Math.min(...between.map((c) => c.low))
          : Math.max(...between.map((c) => c.high));
        patterns.push({
          type,
          status: type === 'double-top' ? (last.close < neckline ? 'confirmed' : 'forming') : (last.close > neckline ? 'confirmed' : 'forming'),
          level: (a.price + b.price) / 2,
          neckline,
        });
        return;
      }
    }
  };
  detect(pivots.highs, 'double-top');
  detect(pivots.lows, 'double-bottom');
  const session = sessionForTime(last.time).name;
  const currentVolume = last.volume;
  return {
    symbol, timeframe, timestamp: last.time, price: last.close, session,
    indicators: { rsi: rsiValues, connorsRsi: connors, sma20, ema20, volumeSma, vwap },
    latest: {
      rsi: latestRsi, connorsRsi: latestConnors, sma20: latestSma, ema20: latestEma,
      volumeSma: latestVolumeSma,
      vwap: vwap.at(-1) ?? null,
      relativeVolume: latestVolumeSma && latestVolumeSma > 0 ? currentVolume / latestVolumeSma : null,
    },
    structure: { supports, resistances, pivots },
    patterns,
    dataQuality: { candleCount: candles.length, hasVolume: candles.some((c) => c.volume > 0) },
  };
}

export function toChartDatasets(candles: OhlcvCandle[], analysis: ReturnType<typeof analyzeOhlcv>) {
  const series = (label: string, values: Array<number | null>, color: string, yAxisID?: string) => ({
    label,
    data: candles.map((c, i) => ({ x: c.time, y: values[i] ?? null })),
    borderColor: color, borderWidth: 2, pointRadius: 0, spanGaps: false,
    ...(yAxisID ? { yAxisID } : {}),
  });
  return [
    { label: 'OHLC', type: 'candlestick', data: candles.map((c) => ({ x: c.time, o: c.open, h: c.high, l: c.low, c: c.close })) },
    series('SMA 20', analysis.indicators.sma20, '#f59e0b'),
    series('EMA 20', analysis.indicators.ema20, '#38bdf8'),
    series('RSI 14', analysis.indicators.rsi, '#a78bfa', 'rsi'),
    series('Connors RSI', analysis.indicators.connorsRsi, '#f472b6', 'rsi'),
    series('VWAP', analysis.indicators.vwap, '#8b5cf6'),
  ];
}
