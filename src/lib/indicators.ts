import type { Candle } from '../types/jarvis';

export interface ChartSignalMarker {
  index: number;
  time: number;
  price: number;
  side: 'BUY' | 'SELL' | 'HOLD';
  label: string;
  confidencePct: number;
}

export interface SupportResistanceLevel {
  price: number;
  kind: 'SUPPORT' | 'RESISTANCE';
  touches: number;
  label: string;
}

export interface GeometricPatternOverlay {
  name: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  confidencePct: number;
  upperLine: Array<{ time: number; value: number }>;
  lowerLine: Array<{ time: number; value: number }>;
  breakoutPrice: number | null;
}

export type DynamicSignalPhase =
  | 'BUY'
  | 'HOLD_LONG'
  | 'HOLD_NEUTRAL'
  | 'HOLD_SHORT'
  | 'SELL'
  | 'EXIT_PROFIT'
  | 'EXIT_STOP';

export interface DynamicSignalMeterState {
  phase: DynamicSignalPhase;
  phaseLabel: string;
  score: number; // -100 (strong sell) to +100 (strong buy)
  direction: 'UP' | 'DOWN';
  confidencePct: number;
  accentHex: string;
  directive: string;
  entryPrice: number;
  exitTargetPrice: number;
  stopLossPrice: number;
  riskReward: number;
  patternName: string | null;
  crsiValue: number | null;
  rsiValue: number | null;
  nearestSupport: number | null;
  nearestResistance: number | null;
}

export interface ComputedIndicators {
  ema9: Array<number | null>;
  ema21: Array<number | null>;
  sma50: Array<number | null>;
  vwap: Array<number | null>;
  bbUpper: Array<number | null>;
  bbMid: Array<number | null>;
  bbLower: Array<number | null>;
  rsi14: Array<number | null>;
  connorsRsi: Array<number | null>;
  macdLine: Array<number | null>;
  macdSignal: Array<number | null>;
  macdHist: Array<number | null>;
  signals: ChartSignalMarker[];
  srLevels: SupportResistanceLevel[];
  pattern: GeometricPatternOverlay | null;
  meter: DynamicSignalMeterState | null;
}

export function calcSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length === 0) return out;
  const k = 2 / (period + 1);
  let prev = values[0];
  out[0] = prev;
  for (let i = 1; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function calcVWAP(candles: Candle[]): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const tp = (c.high + c.low + c.close) / 3;
    const v = Math.max(c.volume || 0, 1e-6);
    cumPV += tp * v;
    cumV += v;
    out[i] = cumPV / cumV;
  }
  return out;
}

export function calcBollinger(
  values: number[],
  period = 20,
  mult = 2
): {
  upper: Array<number | null>;
  mid: Array<number | null>;
  lower: Array<number | null>;
} {
  const mid = calcSMA(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const m = mid[i];
    if (m === null) continue;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = values[j] - m;
      sq += d * d;
    }
    const std = Math.sqrt(sq / period);
    upper[i] = m + mult * std;
    lower[i] = m - mult * std;
  }
  return { upper, mid, lower };
}

export function calcRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/**
 * Connors RSI (CRSI) = (RSI(3) + StreakRSI(2) + PercentRank(ROC1, lookback)) / 3
 * Highlights short-term overbought/oversold exhaustion for exact exit timing.
 */
export function calcConnorsRSI(
  values: number[],
  rsiPeriod = 3,
  streakPeriod = 2,
  rankLookback = 40
): Array<number | null> {
  const len = values.length;
  const out: Array<number | null> = new Array(len).fill(null);
  if (len < 10) return out;

  const rsiFast = calcRSI(values, rsiPeriod);

  // Up/Down consecutive close streak series
  const streaks: number[] = new Array(len).fill(0);
  for (let i = 1; i < len; i++) {
    if (values[i] > values[i - 1]) {
      streaks[i] = streaks[i - 1] > 0 ? streaks[i - 1] + 1 : 1;
    } else if (values[i] < values[i - 1]) {
      streaks[i] = streaks[i - 1] < 0 ? streaks[i - 1] - 1 : -1;
    } else {
      streaks[i] = 0;
    }
  }
  const streakRsi = calcRSI(streaks, streakPeriod);

  // 1-bar rate of change series
  const roc: number[] = new Array(len).fill(0);
  for (let i = 1; i < len; i++) {
    roc[i] = values[i - 1] !== 0 ? ((values[i] - values[i - 1]) / values[i - 1]) * 100 : 0;
  }

  for (let i = 0; i < len; i++) {
    const r = rsiFast[i];
    const sr = streakRsi[i];
    if (r === null || sr === null || i < 4) continue;

    const lb = Math.min(rankLookback, i);
    let below = 0;
    for (let j = i - lb; j < i; j++) {
      if (roc[j] < roc[i]) below++;
    }
    const pctRank = (below / lb) * 100;
    out[i] = Math.max(0, Math.min(100, (r + sr + pctRank) / 3));
  }
  return out;
}

export function calcMACD(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  line: Array<number | null>;
  signal: Array<number | null>;
  hist: Array<number | null>;
} {
  const emaFast = calcEMA(values, fast);
  const emaSlow = calcEMA(values, slow);
  const rawLine: number[] = [];
  const line: Array<number | null> = new Array(values.length).fill(null);
  for (let i = 0; i < values.length; i++) {
    const f = emaFast[i];
    const s = emaSlow[i];
    const val = f !== null && s !== null ? f - s : 0;
    rawLine.push(val);
    line[i] = f !== null && s !== null ? val : null;
  }
  const signal = calcEMA(rawLine, signalPeriod);
  const hist: Array<number | null> = line.map((v, i) =>
    v !== null && signal[i] !== null ? v - (signal[i] as number) : null
  );
  return { line, signal, hist };
}

function calcRecentATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i++) {
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close)
    );
    sum += tr;
    count++;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Auto Support & Resistance detector using local pivot clustering.
 * Returns the 2 strongest nearby Support levels and 2 strongest nearby Resistance levels.
 */
export function detectSupportResistance(candles: Candle[]): SupportResistanceLevel[] {
  if (candles.length < 12) return [];
  const lastClose = candles[candles.length - 1].close;
  const win = 2;
  const pivots: number[] = [];

  for (let i = win; i < candles.length - win; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - win; j <= i + win; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) pivots.push(candles[i].high);
    if (isLow) pivots.push(candles[i].low);
  }

  if (pivots.length === 0) return [];
  const clusterTol = lastClose * 0.0028;
  const clusters: Array<{ sum: number; count: number }> = [];

  for (const p of pivots) {
    const found = clusters.find((c) => Math.abs(c.sum / c.count - p) <= clusterTol);
    if (found) {
      found.sum += p;
      found.count += 1;
    } else {
      clusters.push({ sum: p, count: 1 });
    }
  }

  const levels = clusters.map((c) => ({
    price: c.sum / c.count,
    touches: c.count,
  }));

  const supports = levels
    .filter((l) => l.price <= lastClose)
    .sort((a, b) => Math.abs(lastClose - a.price) - Math.abs(lastClose - b.price))
    .slice(0, 2)
    .map((l, idx) => ({
      price: l.price,
      kind: 'SUPPORT' as const,
      touches: l.touches,
      label: `S${idx + 1} (${l.touches}x)`,
    }));

  const resistances = levels
    .filter((l) => l.price > lastClose)
    .sort((a, b) => Math.abs(a.price - lastClose) - Math.abs(b.price - lastClose))
    .slice(0, 2)
    .map((l, idx) => ({
      price: l.price,
      kind: 'RESISTANCE' as const,
      touches: l.touches,
      label: `R${idx + 1} (${l.touches}x)`,
    }));

  return [...resistances, ...supports];
}

/**
 * Geometric chart pattern overlay engine (Triangles, Wedges, Flags, Double Top/Bottom).
 * Fits clean upper/lower pivot trendlines ready to map directly onto the chart canvas.
 */
export function detectGeometricPatterns(candles: Candle[]): GeometricPatternOverlay | null {
  if (candles.length < 18) return null;
  const slice = candles.slice(-36);
  const n = slice.length;

  const highs: Array<{ i: number; v: number; t: number }> = [];
  const lows: Array<{ i: number; v: number; t: number }> = [];

  for (let i = 1; i < n - 1; i++) {
    if (slice[i].high >= slice[i - 1].high && slice[i].high >= slice[i + 1].high) {
      highs.push({ i, v: slice[i].high, t: slice[i].time });
    }
    if (slice[i].low <= slice[i - 1].low && slice[i].low <= slice[i + 1].low) {
      lows.push({ i, v: slice[i].low, t: slice[i].time });
    }
  }

  if (highs.length < 2 || lows.length < 2) return null;

  const fitLine = (pts: Array<{ i: number; v: number }>) => {
    const k = pts.length;
    const sumX = pts.reduce((a, p) => a + p.i, 0);
    const sumY = pts.reduce((a, p) => a + p.v, 0);
    const sumXY = pts.reduce((a, p) => a + p.i * p.v, 0);
    const sumXX = pts.reduce((a, p) => a + p.i * p.i, 0);
    const denom = k * sumXX - sumX * sumX;
    const slope = Math.abs(denom) > 1e-9 ? (k * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / k;
    return { slope, intercept };
  };

  const lastClose = slice[n - 1].close;
  const recentHighs = highs.slice(-4);
  const recentLows = lows.slice(-4);
  const up = fitLine(recentHighs);
  const lo = fitLine(recentLows);

  const upNorm = (up.slope / Math.max(lastClose, 1e-6)) * 1000;
  const loNorm = (lo.slope / Math.max(lastClose, 1e-6)) * 1000;

  let name = 'Symmetrical Triangle';
  let bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  let confidencePct = 64;

  // Double Top / Double Bottom check on last two major swings
  const h1 = recentHighs[recentHighs.length - 2];
  const h2 = recentHighs[recentHighs.length - 1];
  const l1 = recentLows[recentLows.length - 2];
  const l2 = recentLows[recentLows.length - 1];
  const eqTol = lastClose * 0.0022;

  if (h1 && h2 && h2.i - h1.i >= 4 && Math.abs(h1.v - h2.v) <= eqTol && lastClose < (h1.v + h2.v) / 2) {
    name = 'Double Top';
    bias = 'BEARISH';
    confidencePct = 74;
  } else if (l1 && l2 && l2.i - l1.i >= 4 && Math.abs(l1.v - l2.v) <= eqTol && lastClose > (l1.v + l2.v) / 2) {
    name = 'Double Bottom';
    bias = 'BULLISH';
    confidencePct = 75;
  } else if (Math.abs(upNorm) < 0.35 && loNorm > 0.35) {
    name = 'Ascending Triangle';
    bias = 'BULLISH';
    confidencePct = 72;
  } else if (Math.abs(loNorm) < 0.35 && upNorm < -0.35) {
    name = 'Descending Triangle';
    bias = 'BEARISH';
    confidencePct = 72;
  } else if (upNorm > 0.2 && loNorm > 0.2 && loNorm > upNorm * 1.15) {
    name = 'Rising Wedge';
    bias = 'BEARISH';
    confidencePct = 70;
  } else if (upNorm < -0.2 && loNorm < -0.2 && upNorm < loNorm * 1.15) {
    name = 'Falling Wedge';
    bias = 'BULLISH';
    confidencePct = 73;
  } else if (upNorm < -0.3 && loNorm < -0.3) {
    name = 'Bull Flag Channel';
    bias = 'BULLISH';
    confidencePct = 68;
  } else if (upNorm > 0.3 && loNorm > 0.3) {
    name = 'Bear Flag Channel';
    bias = 'BEARISH';
    confidencePct = 67;
  } else if (upNorm < -0.2 && loNorm > 0.2) {
    name = 'Symmetrical Triangle';
    bias = 'NEUTRAL';
    confidencePct = 63;
  } else {
    name = 'Range Channel';
    bias = 'NEUTRAL';
    confidencePct = 58;
  }

  const startIdx = Math.min(recentHighs[0].i, recentLows[0].i);
  const endIdx = n - 1;

  const upperLine = [
    { time: slice[startIdx].time, value: up.slope * startIdx + up.intercept },
    { time: slice[endIdx].time, value: up.slope * endIdx + up.intercept },
  ];
  const lowerLine = [
    { time: slice[startIdx].time, value: lo.slope * startIdx + lo.intercept },
    { time: slice[endIdx].time, value: lo.slope * endIdx + lo.intercept },
  ];

  const breakoutPrice =
    bias === 'BULLISH'
      ? upperLine[1].value
      : bias === 'BEARISH'
      ? lowerLine[1].value
      : lastClose;

  return {
    name,
    bias,
    confidencePct,
    upperLine,
    lowerLine,
    breakoutPrice: Number.isFinite(breakoutPrice) ? breakoutPrice : null,
  };
}

/**
 * Consolidated dynamic signal meter synthesizing trend, oscillators (RSI + Connors RSI),
 * Auto S/R levels, and geometric pattern bias into hold phases and exact exit points.
 */
export function computeDynamicSignalMeter(params: {
  candles: Candle[];
  ema9: Array<number | null>;
  ema21: Array<number | null>;
  vwap: Array<number | null>;
  rsi14: Array<number | null>;
  connorsRsi: Array<number | null>;
  macdHist: Array<number | null>;
  srLevels: SupportResistanceLevel[];
  pattern: GeometricPatternOverlay | null;
}): DynamicSignalMeterState | null {
  const { candles, ema9, ema21, vwap, rsi14, connorsRsi, macdHist, srLevels, pattern } = params;
  if (candles.length < 5) return null;

  const last = candles.length - 1;
  const price = candles[last].close;
  const atr = Math.max(calcRecentATR(candles, 14), price * 0.0025);

  const e9 = ema9[last] ?? price;
  const e21 = ema21[last] ?? price;
  const vw = vwap[last] ?? price;
  const rsi = rsi14[last] ?? 50;
  const crsi = connorsRsi[last] ?? rsi;
  const hist = macdHist[last] ?? 0;
  const prevHist = macdHist[last - 1] ?? 0;

  let score = 0;
  // Trend component (-35 to +35)
  score += e9 > e21 ? 20 : e9 < e21 ? -20 : 0;
  score += price > vw ? 15 : price < vw ? -15 : 0;

  // Momentum component (-25 to +25)
  score += hist > 0 ? (hist > prevHist ? 18 : 8) : hist < 0 ? (hist < prevHist ? -18 : -8) : 0;
  score += (rsi - 50) * 0.35;

  // Pattern bias (-20 to +20)
  if (pattern?.bias === 'BULLISH') score += 18;
  else if (pattern?.bias === 'BEARISH') score -= 18;

  // Mean-reversion exhaustion via Connors RSI
  const overboughtExit = crsi >= 86 && rsi >= 66;
  const oversoldBounce = crsi <= 14 && rsi <= 34;

  const clampedScore = Math.max(-100, Math.min(100, Math.round(score)));
  const direction: 'UP' | 'DOWN' = clampedScore >= 0 ? 'UP' : 'DOWN';

  const nearestSupport =
    srLevels.find((l) => l.kind === 'SUPPORT')?.price ?? price - atr * 1.6;
  const nearestResistance =
    srLevels.find((l) => l.kind === 'RESISTANCE')?.price ?? price + atr * 1.6;

  let phase: DynamicSignalPhase;
  let phaseLabel: string;
  let accentHex: string;
  let directive: string;

  if (overboughtExit) {
    phase = 'EXIT_PROFIT';
    phaseLabel = 'EXIT · TAKE PROFIT';
    accentHex = '#FFB800';
    directive = `Connors RSI ${crsi.toFixed(0)} overbought into ${pattern ? pattern.name : 'resistance'} — lock gains near ${nearestResistance.toFixed(price < 10 ? 4 : 2)}.`;
  } else if (oversoldBounce && clampedScore < -10) {
    phase = 'EXIT_STOP';
    phaseLabel = 'COVER / EXIT SHORT';
    accentHex = '#FFB800';
    directive = `Connors RSI ${crsi.toFixed(0)} washed out near support — tighten stops or cover short position.`;
  } else if (clampedScore >= 42) {
    phase = 'BUY';
    phaseLabel = 'BUY SIGNAL';
    accentHex = '#00F090';
    directive = `Bullish stack (EMA 9 > 21, above VWAP)${pattern?.bias === 'BULLISH' ? ` + ${pattern.name}` : ''}. Ride to exit target.`;
  } else if (clampedScore >= 16) {
    phase = 'HOLD_LONG';
    phaseLabel = 'HOLD LONG';
    accentHex = '#00D4FF';
    directive = `Momentum intact — hold long while price stays above EMA 21 / trailing stop.`;
  } else if (clampedScore <= -42) {
    phase = 'SELL';
    phaseLabel = 'SELL SIGNAL';
    accentHex = '#FF2A4D';
    directive = `Bearish breakdown (EMA 9 < 21, below VWAP)${pattern?.bias === 'BEARISH' ? ` + ${pattern.name}` : ''}. Target lower support exit.`;
  } else if (clampedScore <= -16) {
    phase = 'HOLD_SHORT';
    phaseLabel = 'HOLD SHORT';
    accentHex = '#FF6A00';
    directive = `Sellers controlling structure — hold short bias while below VWAP.`;
  } else {
    phase = 'HOLD_NEUTRAL';
    phaseLabel = 'HOLD · COILING';
    accentHex = '#B388FF';
    directive = `Tight equilibrium${pattern ? ` (${pattern.name})` : ''} — wait for breakout trigger before sizing up.`;
  }

  // Exact exit target & invalidation stop driven by nearest Auto S/R + ATR bounds
  const exitTargetPrice =
    direction === 'UP'
      ? Math.max(price + atr * 1.4, Math.min(nearestResistance, price + atr * 3.4))
      : Math.min(price - atr * 1.4, Math.max(nearestSupport, price - atr * 3.4));

  const stopLossPrice =
    direction === 'UP'
      ? Math.min(price - atr * 0.9, Math.max(nearestSupport * 0.999, price - atr * 2.1))
      : Math.max(price + atr * 0.9, Math.min(nearestResistance * 1.001, price + atr * 2.1));

  const reward = Math.abs(exitTargetPrice - price);
  const risk = Math.max(Math.abs(price - stopLossPrice), price * 0.0005);
  const riskReward = Number((reward / risk).toFixed(2));
  const confidencePct = Math.min(
    96,
    Math.max(54, Math.round(54 + Math.abs(clampedScore) * 0.36 + (pattern ? 5 : 0)))
  );

  return {
    phase,
    phaseLabel,
    score: clampedScore,
    direction,
    confidencePct,
    accentHex,
    directive,
    entryPrice: price,
    exitTargetPrice,
    stopLossPrice,
    riskReward,
    patternName: pattern?.name ?? null,
    crsiValue: connorsRsi[last],
    rsiValue: rsi14[last],
    nearestSupport,
    nearestResistance,
  };
}

export function computeAllIndicators(candles: Candle[]): ComputedIndicators {
  const closes = candles.map((c) => c.close);
  const ema9 = calcEMA(closes, 9);
  const ema21 = calcEMA(closes, 21);
  const sma50 = calcSMA(closes, Math.min(50, Math.max(20, Math.floor(closes.length * 0.7))));
  const vwap = calcVWAP(candles);
  const bb = calcBollinger(closes, Math.min(20, Math.max(8, Math.floor(closes.length * 0.5))), 2);
  const rsi14 = calcRSI(closes, Math.min(14, Math.max(6, Math.floor(closes.length * 0.3))));
  const connorsRsi = calcConnorsRSI(closes, 3, 2, Math.min(40, Math.max(12, Math.floor(closes.length * 0.6))));
  const macd = calcMACD(closes, 12, 26, 9);
  const srLevels = detectSupportResistance(candles);
  const pattern = detectGeometricPatterns(candles);

  // Institutional Buy/Sell/Hold Signal Markers from EMA cross + RSI + Connors RSI + histogram confirmation
  const signals: ChartSignalMarker[] = [];
  let lastSignalIdx = -4;

  for (let i = 2; i < candles.length; i++) {
    if (i - lastSignalIdx < 3) continue;
    const e9 = ema9[i];
    const e21 = ema21[i];
    const pe9 = ema9[i - 1];
    const pe21 = ema21[i - 1];
    const r = rsi14[i] ?? 50;
    const cr = connorsRsi[i] ?? r;
    const h = macd.hist[i] ?? 0;
    const ph = macd.hist[i - 1] ?? 0;

    if (e9 === null || e21 === null || pe9 === null || pe21 === null) continue;

    const bullCross = pe9 <= pe21 && e9 > e21;
    const bearCross = pe9 >= pe21 && e9 < e21;
    const bullImpulse = (h > 0 && ph <= 0 && r > 42 && r < 72 && e9 >= e21) || cr <= 14;
    const bearImpulse = (h < 0 && ph >= 0 && r < 58 && r > 28 && e9 <= e21) || cr >= 86;

    if (bullCross || bullImpulse) {
      const conf = Math.min(94, Math.max(58, Math.round(62 + (r > 50 ? 8 : 4) + (bullCross ? 10 : 5) + (cr <= 16 ? 8 : 0))));
      signals.push({
        index: i,
        time: candles[i].time,
        price: candles[i].low,
        side: 'BUY',
        label: bullCross ? 'BUY' : cr <= 14 ? 'CRSI↑' : 'UP',
        confidencePct: conf,
      });
      lastSignalIdx = i;
    } else if (bearCross || bearImpulse) {
      const conf = Math.min(94, Math.max(58, Math.round(62 + (r < 50 ? 8 : 4) + (bearCross ? 10 : 5) + (cr >= 84 ? 8 : 0))));
      signals.push({
        index: i,
        time: candles[i].time,
        price: candles[i].high,
        side: 'SELL',
        label: bearCross ? 'SELL' : cr >= 86 ? 'EXIT' : 'DN',
        confidencePct: conf,
      });
      lastSignalIdx = i;
    } else if (
      i - lastSignalIdx >= 6 &&
      r >= 46 &&
      r <= 54 &&
      Math.abs(e9 - e21) / Math.max(e21, 1e-6) < 0.0018
    ) {
      signals.push({
        index: i,
        time: candles[i].time,
        price: candles[i].close,
        side: 'HOLD',
        label: 'HOLD',
        confidencePct: 55,
      });
      lastSignalIdx = i;
    }
  }

  const meter = computeDynamicSignalMeter({
    candles,
    ema9,
    ema21,
    vwap,
    rsi14,
    connorsRsi,
    macdHist: macd.hist,
    srLevels,
    pattern,
  });

  return {
    ema9,
    ema21,
    sma50,
    vwap,
    bbUpper: bb.upper,
    bbMid: bb.mid,
    bbLower: bb.lower,
    rsi14,
    connorsRsi,
    macdLine: macd.line,
    macdSignal: macd.signal,
    macdHist: macd.hist,
    signals: signals.slice(-14),
    srLevels,
    pattern,
    meter,
  };
}
