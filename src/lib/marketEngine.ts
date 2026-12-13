import {
  AnomalyAlert,
  BotConfig,
  BrainReport,
  BreathingPhase,
  Candle,
  CoinbaseFlowSnapshot,
  ConfidenceFactor,
  ConsensusEvaluation,
  FeedSource,
  KingsCandleStory,
  KingsFiveCandleAnalysis,
  MarketBreathingState,
  MarketInterval,
  MarketPrice,
  MarketQuality,
  MarketRegime,
  OrderBookLevel,
  OrderBookMetrics,
  PaperTrade,
  PredictionMarketRow,
  TechnicalMetrics,
} from '../types/jarvis';

export function formatUsd(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (compact) {
    if (Math.abs(value) >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
    if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (Math.abs(value) >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  }
  const abs = Math.abs(value);
  if (abs === 0) return '$0.00';
  if (abs < 0.0001) return `$${value.toFixed(8)}`;
  if (abs < 0.01) return `$${value.toFixed(6)}`;
  if (abs < 1) return `$${value.toFixed(4)}`;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPriceRaw(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  const abs = Math.abs(value);
  if (abs < 0.0001) return value.toFixed(8);
  if (abs < 0.01) return value.toFixed(6);
  if (abs < 1) return value.toFixed(4);
  if (abs < 100) return value.toFixed(3);
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (value >= 1) return value.toFixed(3);
  return value.toFixed(5);
}

// ---------- True Separate Wall-Clock Round Timers (5m vs 15m) ----------

export function getRoundCountdown(interval: MarketInterval, nowMs = Date.now()): {
  secondsLeft: number;
  roundLabel: string;
  progressPct: number;
} {
  const periodMs = interval === '15m' ? 900_000 : 300_000;
  const elapsedMs = nowMs % periodMs;
  const remainingMs = periodMs - elapsedMs;
  const roundStart = new Date(nowMs - elapsedMs);
  const roundEnd = new Date(nowMs - elapsedMs + periodMs);
  const fmt = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return {
    secondsLeft: Math.ceil(remainingMs / 1000),
    roundLabel: `${fmt(roundStart)}–${fmt(roundEnd)}`,
    progressPct: (elapsedMs / periodMs) * 100,
  };
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

// ---------- Wilson 95% Confidence Interval & Honest Performance Math ----------

export function wilsonInterval(wins: number, total: number, z = 1.96): {
  lowPct: number;
  highPct: number;
} {
  if (total <= 0) return { lowPct: 0, highPct: 0 };
  const p = wins / total;
  const denom = 1 + (z * z) / total;
  const center = p + (z * z) / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
  return {
    lowPct: Math.max(0, ((center - margin) / denom) * 100),
    highPct: Math.min(100, ((center + margin) / denom) * 100),
  };
}

export function computePerformanceMetrics(trades: PaperTrade[]) {
  const closed = trades.filter((t) => t.status !== 'OPEN');
  const wins = closed.filter((t) => t.pnlUsd > 0);
  const losses = closed.filter((t) => t.pnlUsd <= 0);
  const winCount = wins.length;
  const lossCount = losses.length;
  const n = closed.length;
  const winRate = n > 0 ? (winCount / n) * 100 : 0;
  const ci = wilsonInterval(winCount, n);

  const grossWin = wins.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlUsd, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;

  const avgWin = winCount > 0 ? grossWin / winCount : 0;
  const avgLoss = lossCount > 0 ? grossLoss / lossCount : 0;
  const expectancyUsd = n > 0 ? (grossWin - grossLoss) / n : 0;
  const totalFees = closed.reduce((s, t) => s + t.feesPaidUsd + t.slippageUsd, 0);

  // Max drawdown from chronological equity curve
  let peak = 0;
  let equity = 0;
  let maxDd = 0;
  for (const t of [...closed].reverse()) {
    equity += t.pnlUsd;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
  }

  let currentStreak = 0;
  for (const t of closed) {
    if (t.pnlUsd > 0) currentStreak++;
    else break;
  }

  const flips = closed.filter((t) => Boolean(t.flipRecord));
  const originalWrongSaved = flips.filter((t) => t.originalPredictionWon === false && t.pnlUsd > 0).length;

  return {
    n,
    winCount,
    lossCount,
    winRate,
    ci,
    profitFactor,
    avgWin,
    avgLoss,
    expectancyUsd,
    totalFees,
    maxDd,
    currentStreak,
    flipsCount: flips.length,
    originalWrongSaved,
  };
}

// ---------- Order Book Analysis ----------

export function analyzeOrderBook(
  rawBids: Array<[number, number]>,
  rawAsks: Array<[number, number]>
): {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  metrics: OrderBookMetrics;
} {
  const safeBids = rawBids.filter(([p, q]) => p > 0 && q > 0).slice(0, 16);
  const safeAsks = rawAsks.filter(([p, q]) => p > 0 && q > 0).slice(0, 16);

  const avgBidQty = safeBids.length
    ? safeBids.reduce((acc, [, q]) => acc + q, 0) / safeBids.length
    : 0;
  const avgAskQty = safeAsks.length
    ? safeAsks.reduce((acc, [, q]) => acc + q, 0) / safeAsks.length
    : 0;

  let bidCum = 0;
  let largestBidWall: { price: number; multiple: number } | null = null;
  const bids: OrderBookLevel[] = safeBids.map(([price, quantity]) => {
    bidCum += quantity;
    const multiple = avgBidQty > 0 ? quantity / avgBidQty : 0;
    const isWall = multiple >= 2.8;
    if (isWall && (!largestBidWall || multiple > largestBidWall.multiple)) {
      largestBidWall = { price, multiple };
    }
    return { price, quantity, total: bidCum, isWall };
  });

  let askCum = 0;
  let largestAskWall: { price: number; multiple: number } | null = null;
  const asks: OrderBookLevel[] = safeAsks.map(([price, quantity]) => {
    askCum += quantity;
    const multiple = avgAskQty > 0 ? quantity / avgAskQty : 0;
    const isWall = multiple >= 2.8;
    if (isWall && (!largestAskWall || multiple > largestAskWall.multiple)) {
      largestAskWall = { price, multiple };
    }
    return { price, quantity, total: askCum, isWall };
  });

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const mid = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : 0;
  const spreadUsd = bestAsk > bestBid ? bestAsk - bestBid : 0;
  const spreadBps = mid > 0 ? (spreadUsd / mid) * 10_000 : 0;

  const totalBidNotional = bids.reduce((acc, l) => acc + l.price * l.quantity, 0);
  const totalAskNotional = asks.reduce((acc, l) => acc + l.price * l.quantity, 0);
  const combined = totalBidNotional + totalAskNotional;
  const imbalanceRatio = combined > 0 ? (totalBidNotional - totalAskNotional) / combined : 0;

  const pressureLabel: OrderBookMetrics['pressureLabel'] =
    imbalanceRatio > 0.14 ? 'Bid Dominant' : imbalanceRatio < -0.14 ? 'Ask Dominant' : 'Balanced';

  const thinBookWarning = spreadBps >= 15 || (combined > 0 && combined < 25_000);

  return {
    bids,
    asks,
    metrics: {
      bestBid,
      bestAsk,
      spreadUsd,
      spreadBps,
      totalBidNotional,
      totalAskNotional,
      imbalanceRatio,
      pressureLabel,
      largestBidWall,
      largestAskWall,
      thinBookWarning,
    },
  };
}

// ---------- Technical Indicators (RSI 14, ATR 14, Structure, BOS/CHoCH, FVG, Regime) ----------

export function computeTechnicalMetrics(
  candles: Candle[],
  bookMetrics: OrderBookMetrics | null
): TechnicalMetrics {
  if (candles.length < 20) {
    return {
      rsi14: 50,
      atr14: 0,
      atrPct: 0,
      structure: 'Mixed / Range',
      bosEvent: 'None',
      chochEvent: 'None',
      fvgZone: null,
      regime: 'Low Liquidity',
    };
  }

  // RSI 14
  let gains = 0;
  let losses = 0;
  for (let i = candles.length - 14; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  const rs = losses === 0 ? 100 : gains / losses;
  const rsi14 = losses === 0 ? 100 : 100 - 100 / (1 + rs);

  // ATR 14
  let trSum = 0;
  for (let i = candles.length - 14; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    trSum += Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  }
  const atr14 = trSum / 14;
  const lastPrice = candles[candles.length - 1].close || 1;
  const atrPct = (atr14 / lastPrice) * 100;

  // Swing Structure (two recent 6-candle segments)
  const segA = candles.slice(-16, -8);
  const segB = candles.slice(-8);
  const highA = Math.max(...segA.map((c) => c.high));
  const lowA = Math.min(...segA.map((c) => c.low));
  const highB = Math.max(...segB.map((c) => c.high));
  const lowB = Math.min(...segB.map((c) => c.low));

  let structure: TechnicalMetrics['structure'] = 'Mixed / Range';
  if (highB > highA && lowB > lowA) structure = 'HH/HL Bullish';
  else if (highB < highA && lowB < lowA) structure = 'LH/LL Bearish';

  const latestClose = candles[candles.length - 1].close;
  const bosEvent: TechnicalMetrics['bosEvent'] =
    latestClose > highA && structure === 'HH/HL Bullish'
      ? 'Bullish BOS'
      : latestClose < lowA && structure === 'LH/LL Bearish'
      ? 'Bearish BOS'
      : 'None';

  const chochEvent: TechnicalMetrics['chochEvent'] =
    latestClose > highA && structure === 'LH/LL Bearish'
      ? 'Bullish CHoCH'
      : latestClose < lowA && structure === 'HH/HL Bullish'
      ? 'Bearish CHoCH'
      : 'None';

  // Detect recent 3-candle Fair Value Gap (FVG)
  let fvgZone: TechnicalMetrics['fvgZone'] = null;
  for (let i = candles.length - 1; i >= Math.max(2, candles.length - 8); i--) {
    const c1 = candles[i - 2];
    const c3 = candles[i];
    if (c3.low > c1.high) {
      fvgZone = { type: 'Bullish FVG', low: c1.high, high: c3.low };
      break;
    }
    if (c3.high < c1.low) {
      fvgZone = { type: 'Bearish FVG', low: c3.high, high: c1.low };
      break;
    }
  }

  let regime: MarketRegime = 'Ranging / Chop';
  if (bookMetrics?.thinBookWarning) regime = 'Low Liquidity';
  else if (atrPct >= 1.15) regime = 'Volatility Expansion';
  else if (structure === 'HH/HL Bullish') regime = 'Trending Up';
  else if (structure === 'LH/LL Bearish') regime = 'Trending Down';

  return { rsi14, atr14, atrPct, structure, bosEvent, chochEvent, fvgZone, regime };
}

// ---------- King's 5 Candle Method — Dedicated Independent Brain ----------

export function analyzeKingsFiveCandles(
  candles: Candle[],
  bookMetrics: OrderBookMetrics | null,
  config?: Partial<BotConfig>
): KingsFiveCandleAnalysis {
  if (candles.length < 6) {
    return {
      candles: [],
      stories: [],
      bullishCount: 0,
      bearishCount: 0,
      netReturnPct: 0,
      avgBodyRatio: 0,
      upperWickAvg: 0,
      lowerWickAvg: 0,
      volumeExpansion: 1,
      overlapRatio: 1,
      acceptanceState: 'Indecision',
      trappedSide: 'None',
      patternName: 'Insufficient History',
      trendLabel: 'Chop / Indecision',
      call: 'WAIT',
      setupType: 'NONE',
      confirmed: false,
      actionSummary: 'Waiting for 5 completed candles before issuing a King’s 5C reading.',
      supportingEvidence: [],
      opposingEvidence: ['Less than 5 completed candles available.'],
      whatWouldChangeView: ['Collect at least 5 closed candles for the active round.'],
      support: 0,
      resistance: 0,
      entryPrice: 0,
      stopLossPrice: 0,
      takeProfitPrice: 0,
      riskReward: config?.takeProfitRR ?? 2.2,
    };
  }

  // Strictly analyze the last 5 COMPLETED candles (skip the unclosed active bar when possible)
  const last5 = candles.slice(-6, -1);
  const prior = candles.slice(-21, -6);
  const latest = candles[candles.length - 1];
  const first = last5[0];

  let bullishCount = 0;
  let bearishCount = 0;
  let bodySum = 0;
  let upperWickSum = 0;
  let lowerWickSum = 0;
  let overlapCount = 0;

  const stories: KingsCandleStory[] = last5.map((c, idx) => {
    const range = Math.max(c.high - c.low, 1e-12);
    const body = Math.abs(c.close - c.open);
    const upper = c.high - Math.max(c.open, c.close);
    const lower = Math.min(c.open, c.close) - c.low;
    const bodyPct = Math.round((body / range) * 100);
    const upperWickPct = Math.round((upper / range) * 100);
    const lowerWickPct = Math.round((lower / range) * 100);
    const deltaPct = c.open > 0 ? ((c.close - c.open) / c.open) * 100 : 0;

    let direction: KingsCandleStory['direction'] = 'Doji';
    if (c.close > c.open && bodyPct >= 15) {
      direction = 'Bull';
      bullishCount++;
    } else if (c.close < c.open && bodyPct >= 15) {
      direction = 'Bear';
      bearishCount++;
    }

    bodySum += body / range;
    upperWickSum += upper / range;
    lowerWickSum += lower / range;

    if (idx > 0) {
      const prev = last5[idx - 1];
      const overlap = Math.min(c.high, prev.high) - Math.max(c.low, prev.low);
      if (overlap > Math.min(range, Math.max(prev.high - prev.low, 1e-12)) * 0.55) {
        overlapCount++;
      }
    }

    let tag = 'Balanced';
    if (upperWickPct >= 52 && bodyPct <= 35) tag = 'Sell Rejection';
    else if (lowerWickPct >= 52 && bodyPct <= 35) tag = 'Buy Rejection';
    else if (bodyPct >= 70 && direction === 'Bull') tag = 'Bull Drive';
    else if (bodyPct >= 70 && direction === 'Bear') tag = 'Bear Drive';
    else if (bodyPct < 18) tag = 'Indecision Doji';

    return {
      index: idx + 1,
      time: c.time,
      direction,
      deltaPct,
      bodyPct,
      upperWickPct,
      lowerWickPct,
      tag,
    };
  });

  const avgBodyRatio = bodySum / 5;
  const upperWickAvg = upperWickSum / 5;
  const lowerWickAvg = lowerWickSum / 5;
  const overlapRatio = overlapCount / 4;
  const netReturnPct = first.open > 0 ? ((last5[4].close - first.open) / first.open) * 100 : 0;

  const avgVol5 = last5.reduce((s, c) => s + c.volume, 0) / 5;
  const baselineVol = prior.length
    ? prior.reduce((s, c) => s + c.volume, 0) / prior.length
    : avgVol5;
  const volumeExpansion = baselineVol > 0 ? avgVol5 / baselineVol : 1;

  const support = Math.min(...last5.map((c) => c.low));
  const resistance = Math.max(...last5.map((c) => c.high));

  // Acceptance vs Rejection & Trapped Traders
  let acceptanceState: KingsFiveCandleAnalysis['acceptanceState'] = 'Indecision';
  let trappedSide: KingsFiveCandleAnalysis['trappedSide'] = 'None';

  const lastClosed = last5[4];
  const lastUpper = lastClosed.high - Math.max(lastClosed.open, lastClosed.close);
  const lastLower = Math.min(lastClosed.open, lastClosed.close) - lastClosed.low;
  const lastRange = Math.max(lastClosed.high - lastClosed.low, 1e-12);

  if (lastUpper / lastRange >= 0.48 && lastClosed.close < resistance * 0.999) {
    acceptanceState = 'Rejection at Highs';
    trappedSide = 'Trapped Buyers';
  } else if (lastLower / lastRange >= 0.48 && lastClosed.close > support * 1.001) {
    acceptanceState = 'Rejection at Lows';
    trappedSide = 'Trapped Sellers';
  } else if (avgBodyRatio >= 0.46 && overlapRatio <= 0.5) {
    acceptanceState = 'Price Acceptance';
  }

  let trendLabel: KingsFiveCandleAnalysis['trendLabel'] = 'Chop / Indecision';
  if (bullishCount >= 4 && netReturnPct > 0.1 && avgBodyRatio >= 0.4) {
    trendLabel = 'Strong Uptrend';
  } else if (bullishCount >= 3 && netReturnPct > 0.04) {
    trendLabel = 'Weak Uptrend';
  } else if (bearishCount >= 4 && netReturnPct < -0.1 && avgBodyRatio >= 0.4) {
    trendLabel = 'Strong Downtrend';
  } else if (bearishCount >= 3 && netReturnPct < -0.04) {
    trendLabel = 'Weak Downtrend';
  }

  let patternName = 'Mixed Consolidation';
  if (trendLabel === 'Strong Uptrend' && volumeExpansion >= 1.25) patternName = 'Bullish Impulse Drive';
  else if (trendLabel === 'Strong Downtrend' && volumeExpansion >= 1.25) patternName = 'Bearish Impulse Breakdown';
  else if (trappedSide === 'Trapped Sellers' && lastClosed.close > last5[3].close) patternName = 'Reclaim & Trap Reversal (Long)';
  else if (trappedSide === 'Trapped Buyers' && lastClosed.close < last5[3].close) patternName = 'Failed Breakout Trap (Short)';
  else if (overlapRatio >= 0.75) patternName = 'Overlapping Chop Box';

  const supportingEvidence: string[] = [];
  const opposingEvidence: string[] = [];
  const whatWouldChangeView: string[] = [];

  if (volumeExpansion >= 1.15) {
    supportingEvidence.push(`5-candle average volume expanded to ${volumeExpansion.toFixed(2)}x baseline.`);
  } else if (volumeExpansion < 0.85) {
    opposingEvidence.push(`Weak participation: volume is ${volumeExpansion.toFixed(2)}x baseline.`);
  }

  if (overlapRatio >= 0.75) {
    opposingEvidence.push(`High bar overlap (${Math.round(overlapRatio * 100)}%) indicates choppy range.`);
  } else {
    supportingEvidence.push(`Clean directional progression (${Math.round((1 - overlapRatio) * 100)}% non-overlap).`);
  }

  if (bookMetrics?.thinBookWarning) {
    opposingEvidence.push(`Thin book / wide spread (${bookMetrics.spreadBps.toFixed(1)} bps).`);
  }

  const strict = config?.strictStandDown ?? true;
  let call: KingsFiveCandleAnalysis['call'] = 'WAIT';
  let setupType: KingsFiveCandleAnalysis['setupType'] = 'NONE';
  let confirmed = false;

  if (bookMetrics?.thinBookWarning && (config?.avoidHighSlippage ?? true)) {
    call = 'WAIT';
    whatWouldChangeView.push('Spread must tighten below 15 bps with restored depth.');
  } else if (overlapRatio >= 0.75 || trendLabel === 'Chop / Indecision') {
    call = 'WAIT';
    whatWouldChangeView.push(`Clean close above ${formatPriceRaw(resistance)} or below ${formatPriceRaw(support)} with volume >= 1.2x.`);
  } else if (
    (trendLabel === 'Strong Uptrend' || (trappedSide === 'Trapped Sellers' && !strict)) &&
    (!strict || volumeExpansion >= 0.95)
  ) {
    call = 'BUY';
    setupType = volumeExpansion >= 1.3 && lowerWickAvg < 0.36 ? 'SNIPE' : 'SCALP';
    confirmed = trendLabel === 'Strong Uptrend' && volumeExpansion >= 1.15;
    supportingEvidence.unshift(`${bullishCount}/5 bullish completed candles (+${netReturnPct.toFixed(2)}% net drive).`);
    whatWouldChangeView.push(`Close back below ${formatPriceRaw(support)} invalidates the bullish 5-candle story.`);
  } else if (
    (trendLabel === 'Strong Downtrend' || (trappedSide === 'Trapped Buyers' && !strict)) &&
    (!strict || volumeExpansion >= 0.95)
  ) {
    call = 'SELL';
    setupType = volumeExpansion >= 1.3 && upperWickAvg < 0.36 ? 'SNIPE' : 'SCALP';
    confirmed = trendLabel === 'Strong Downtrend' && volumeExpansion >= 1.15;
    supportingEvidence.unshift(`${bearishCount}/5 bearish completed candles (${netReturnPct.toFixed(2)}% net drop).`);
    whatWouldChangeView.push(`Reclaim and close above ${formatPriceRaw(resistance)} invalidates the bearish story.`);
  } else {
    call = 'WAIT';
    opposingEvidence.push('Candle story lacks decisive volume or structural follow-through.');
    whatWouldChangeView.push('Wait for the next completed round candle to confirm direction.');
  }

  const entryPrice = latest.close;
  const slPct = config?.stopLossPct ?? 1.2;
  const rr = config?.takeProfitRR ?? 2.2;
  const stopLossPrice =
    call === 'SELL' ? entryPrice * (1 + slPct / 100) : entryPrice * (1 - slPct / 100);
  const takeProfitPrice =
    call === 'SELL' ? entryPrice * (1 - (slPct * rr) / 100) : entryPrice * (1 + (slPct * rr) / 100);

  const actionSummary =
    call === 'WAIT'
      ? `WAIT — ${patternName}. Protecting capital until clean confirmation appears.`
      : `${call} (${setupType}${confirmed ? ', Confirmed' : ', Developing'}) — ${patternName}.`;

  return {
    candles: last5,
    stories,
    bullishCount,
    bearishCount,
    netReturnPct,
    avgBodyRatio,
    upperWickAvg,
    lowerWickAvg,
    volumeExpansion,
    overlapRatio,
    acceptanceState,
    trappedSide,
    patternName,
    trendLabel,
    call,
    setupType,
    confirmed,
    actionSummary,
    supportingEvidence,
    opposingEvidence,
    whatWouldChangeView,
    support,
    resistance,
    entryPrice,
    stopLossPrice,
    takeProfitPrice,
    riskReward: rr,
  };
}

// ---------- Market Breathing & Pre-Move Early-Warning Engine ----------

export function analyzeMarketBreathing(
  candles: Candle[],
  bookMetrics: OrderBookMetrics | null,
  predictionRow?: PredictionMarketRow | null
): MarketBreathingState {
  if (candles.length < 10) {
    return {
      phase: 'CHOP_SHALLOW',
      phaseLabel: 'Warming Up',
      energyScore: 20,
      compressionRatio: 1,
      volumePulse: 1,
      takerDeltaPct: 0,
      fluctuationBps: 0,
      earlyMoveBias: 'NEUTRAL',
      headline: 'Waiting for enough completed candles to measure market breathing.',
      earlyWarningSignals: [],
    };
  }

  const recent = candles.slice(-4);
  const baseline = candles.slice(-24, -4);
  const baseSlice = baseline.length >= 6 ? baseline : candles.slice(0, -4);

  const avgRangePct = (arr: Candle[]) =>
    arr.reduce((s, c) => s + (c.open > 0 ? (c.high - c.low) / c.open : 0), 0) /
    Math.max(1, arr.length);

  const recentRangePct = avgRangePct(recent);
  const baseRangePct = Math.max(avgRangePct(baseSlice), 0.0001);
  const compressionRatio = recentRangePct / baseRangePct;
  const fluctuationBps = Math.round(recentRangePct * 10_000);

  const recentVol = recent.reduce((s, c) => s + c.volume, 0) / Math.max(1, recent.length);
  const baseVol = Math.max(
    baseSlice.reduce((s, c) => s + c.volume, 0) / Math.max(1, baseSlice.length),
    1e-9
  );
  const volumePulse = recentVol / baseVol;

  // Real aggressive taker buy vs sell delta (falls back to CLV when takerBuyVolume absent)
  const last3 = candles.slice(-3);
  let buyVolSum = 0;
  let totalVolSum = 0;
  for (const c of last3) {
    const v = Math.max(c.volume, 1e-9);
    if (typeof c.takerBuyVolume === 'number' && Number.isFinite(c.takerBuyVolume)) {
      buyVolSum += c.takerBuyVolume;
    } else {
      const clv = (c.close - c.low) / Math.max(c.high - c.low, 1e-12);
      buyVolSum += clv * v;
    }
    totalVolSum += v;
  }
  const buyPct = totalVolSum > 0 ? (buyVolSum / totalVolSum) * 100 : 50;
  const takerDeltaPct = Math.round((buyPct - 50) * 2); // -100..+100

  // Check last candle wick exhaustion
  const latest = candles[candles.length - 1];
  const latestSpan = Math.max(latest.high - latest.low, 1e-12);
  const upperWickRatio = (latest.high - Math.max(latest.open, latest.close)) / latestSpan;
  const lowerWickRatio = (Math.min(latest.open, latest.close) - latest.low) / latestSpan;
  const maxWick = Math.max(upperWickRatio, lowerWickRatio);

  // Recent drift
  const netMove =
    recent[0].open > 0
      ? ((latest.close - recent[0].open) / recent[0].open) * 100
      : 0;

  let phase: BreathingPhase = 'STEADY_TREND';
  let phaseLabel = 'Steady Rhythm';
  let energyScore = 50;
  let headline = 'Balanced expansion and pullback rhythm.';
  const earlyWarningSignals: string[] = [];

  if (volumePulse >= 2.0 && maxWick >= 0.48) {
    phase = 'GASP_EXHAUSTION';
    phaseLabel = 'Gasp / Exhaustion';
    energyScore = Math.min(95, Math.round(70 + volumePulse * 8));
    headline =
      upperWickRatio > lowerWickRatio
        ? 'Heavy volume pushed into rejection wick at highs — fade/reversal warning.'
        : 'Heavy flush snapped back with lower rejection wick — bounce/trap warning.';
    earlyWarningSignals.push(
      `Exhaustion wick (${Math.round(maxWick * 100)}% of candle) on ${volumePulse.toFixed(1)}x volume.`
    );
  } else if (compressionRatio <= 0.74) {
    phase = 'INHALE_COIL';
    phaseLabel = 'Inhale / Coiling';
    energyScore = Math.min(96, Math.round(62 + (1 - compressionRatio) * 80 + Math.min(18, Math.abs(takerDeltaPct) * 0.25)));
    headline = 'Volatility is compressing tightly — pressure is building for a breakout move.';
    earlyWarningSignals.push(
      `Range squeezed to ${(compressionRatio * 100).toFixed(0)}% of baseline (${fluctuationBps} bps avg swing).`
    );
  } else if (compressionRatio >= 1.32 && volumePulse >= 1.25) {
    phase = 'EXHALE_EXPANSION';
    phaseLabel = 'Exhale / Breakout';
    energyScore = Math.min(98, Math.round(58 + compressionRatio * 18 + Math.min(20, volumePulse * 6)));
    headline = 'Energy is releasing cleanly with expanded range and rising volume.';
    earlyWarningSignals.push(
      `Range expanded to ${(compressionRatio * 100).toFixed(0)}% of baseline on ${volumePulse.toFixed(1)}x volume.`
    );
  } else if (volumePulse < 0.75 && Math.abs(netMove) < 0.12) {
    phase = 'CHOP_SHALLOW';
    phaseLabel = 'Shallow / Chop';
    energyScore = Math.max(15, Math.round(35 * volumePulse));
    headline = 'Low-volume drifting — wait for stronger breathing before entering.';
  } else {
    energyScore = Math.min(82, Math.round(42 + Math.abs(takerDeltaPct) * 0.4 + Math.min(20, volumePulse * 10)));
    headline = `Steady directional pace (${fluctuationBps} bps swings, ${volumePulse.toFixed(1)}x vol).`;
  }

  // Early-warning signals from taker flow, resting book, & live prediction odds
  if (Math.abs(takerDeltaPct) >= 16) {
    earlyWarningSignals.push(
      takerDeltaPct > 0
        ? `Aggressive buyers leading (+${takerDeltaPct} taker delta) across last 3 candles.`
        : `Aggressive sellers leading (${takerDeltaPct} taker delta) across last 3 candles.`
    );
  }
  if (bookMetrics && Math.abs(bookMetrics.imbalanceRatio) >= 0.2) {
    earlyWarningSignals.push(
      `Resting limit ${bookMetrics.imbalanceRatio > 0 ? 'bids' : 'asks'} skewed ${Math.round(Math.abs(bookMetrics.imbalanceRatio) * 100)}% (watch for absorption/pulling).`
    );
  }
  if (predictionRow?.crossVenueGapPts !== null && predictionRow?.crossVenueGapPts !== undefined && Math.abs(predictionRow.crossVenueGapPts) >= 4) {
    earlyWarningSignals.push(
      `Odds lag alert: Polymarket vs Kalshi gap is ${predictionRow.crossVenueGapPts > 0 ? '+' : ''}${predictionRow.crossVenueGapPts.toFixed(1)} pts.`
    );
  }
  if (predictionRow?.polymarket) {
    const up = predictionRow.polymarket.upPct;
    if (up >= 72 || up <= 28) {
      earlyWarningSignals.push(
        `Polymarket leaning ${up >= 72 ? 'UP' : 'DOWN'} strongly (${up >= 72 ? up.toFixed(0) : (100 - up).toFixed(0)}%).`
      );
    }
  }

  const earlyMoveBias: MarketBreathingState['earlyMoveBias'] =
    takerDeltaPct >= 14 || (predictionRow?.polymarket && predictionRow.polymarket.upPct >= 62 && takerDeltaPct >= -5)
      ? 'UP'
      : takerDeltaPct <= -14 || (predictionRow?.polymarket && predictionRow.polymarket.upPct <= 38 && takerDeltaPct <= 5)
      ? 'DOWN'
      : 'NEUTRAL';

  return {
    phase,
    phaseLabel,
    energyScore,
    compressionRatio,
    volumePulse,
    takerDeltaPct,
    fluctuationBps,
    earlyMoveBias,
    headline,
    earlyWarningSignals: earlyWarningSignals.slice(0, 4),
  };
}

// ---------- 6-Brain Courtroom + Market Breathing Veto Engine (NO Majority Vote!) ----------

export function evaluateConsensusNoMajority(params: {
  symbol: string;
  timeframe: MarketInterval;
  feedSource: FeedSource;
  priceData?: MarketPrice;
  candles?: Candle[];
  predictionRow?: PredictionMarketRow | null;
  coinbaseFlow?: CoinbaseFlowSnapshot | null;
  resolvedForMarketCount?: number;
  kings: KingsFiveCandleAnalysis;
  tech: TechnicalMetrics;
  bookMetrics: OrderBookMetrics | null;
  anomalies: AnomalyAlert[];
  config: BotConfig;
}): ConsensusEvaluation {
  const {
    symbol,
    feedSource,
    priceData,
    candles = [],
    predictionRow = null,
    coinbaseFlow = null,
    resolvedForMarketCount = 0,
    kings,
    tech,
    bookMetrics,
    anomalies,
    config,
  } = params;

  const freshnessLabel =
    feedSource === 'simulated-replay'
      ? 'Replay (Unreachable Exchange)'
      : feedSource === 'loading'
      ? 'Pending'
      : `Live (${feedSource})`;

  const breathing = analyzeMarketBreathing(candles, bookMetrics, predictionRow);

  // ---------- BRAIN 1: Order-Flow Brain (Coinbase Live Tape + Wall Persistence + Binance Taker) ----------
  const ofSupp: string[] = [];
  const ofOpp: string[] = [];
  let ofDir: BrainReport['direction'] = 'ABSTAIN';
  let ofScore = 35;
  let ofVeto = false;
  let ofVetoReason: string | null = null;

  if (coinbaseFlow?.available && typeof coinbaseFlow.tradeBuyPct === 'number') {
    const cbBuy = coinbaseFlow.tradeBuyPct;
    const cbImb = coinbaseFlow.top3Imbalance ?? 0;
    ofSupp.push(
      `Coinbase ${coinbaseFlow.product}: ${cbBuy.toFixed(1)}% taker BUY flow (${coinbaseFlow.takerBuyCount ?? 0}B/${coinbaseFlow.takerSellCount ?? 0}S) · Top-3 imb ${(cbImb * 100).toFixed(0)}%.`
    );
    // Wall persistence rule inherited from Coinbase Brain: ignore wall unless actual trades confirm it!
    if (coinbaseFlow.flowSupportsWall === 'BID_CONFIRMED') {
      ofDir = 'BUY';
      ofScore = Math.min(92, Math.round(62 + (cbBuy - 50) * 1.1));
      ofSupp.push('Top-3 bid liquidity CONFIRMED by real aggressive buying.');
    } else if (coinbaseFlow.flowSupportsWall === 'ASK_CONFIRMED') {
      ofDir = 'SELL';
      ofScore = Math.min(92, Math.round(62 + (50 - cbBuy) * 1.1));
      ofSupp.push('Top-3 ask liquidity CONFIRMED by real aggressive selling.');
    } else if (cbBuy >= 58 && breathing.takerDeltaPct >= 8) {
      ofDir = 'BUY';
      ofScore = Math.min(82, Math.round(52 + (cbBuy - 50)));
      ofSupp.push('Coinbase + Binance aggressive buyers aligned.');
    } else if (cbBuy <= 42 && breathing.takerDeltaPct <= -8) {
      ofDir = 'SELL';
      ofScore = Math.min(82, Math.round(52 + (50 - cbBuy)));
      ofSupp.push('Coinbase + Binance aggressive sellers aligned.');
    } else {
      ofDir = 'WAIT';
      ofScore = 44;
      ofOpp.push('Wall/trade flow unconfirmed — honoring no-wall-only rule.');
    }
    if ((coinbaseFlow.spreadBps ?? 0) > 12 && config.avoidHighSlippage) {
      ofVeto = true;
      ofVetoReason = `Wide Coinbase spread (${coinbaseFlow.spreadBps?.toFixed(1)} bps).`;
      ofOpp.push(ofVetoReason);
    }
  } else {
    ofOpp.push(
      coinbaseFlow?.reason ?? `Coinbase order-flow unavailable for ${symbol} — abstaining honestly.`
    );
  }

  // ---------- BRAIN 2: Chart & Market Breathing Brain (Binance Structure + Coil/Exhale/Gasp) ----------
  const chartSupp: string[] = [
    `Structure: ${tech.structure} · RSI(14) ${tech.rsi14.toFixed(1)} · ATR ${tech.atrPct.toFixed(2)}%.`,
    breathing.headline,
  ];
  const chartOpp: string[] = [];
  let chartDir: BrainReport['direction'] = 'WAIT';
  let chartScore = breathing.energyScore;

  if (tech.structure === 'HH/HL Bullish' && breathing.earlyMoveBias !== 'DOWN') {
    chartDir = 'BUY';
    chartScore = Math.min(92, Math.max(58, breathing.energyScore));
  } else if (tech.structure === 'LH/LL Bearish' && breathing.earlyMoveBias !== 'UP') {
    chartDir = 'SELL';
    chartScore = Math.min(92, Math.max(58, breathing.energyScore));
  } else if (breathing.phase === 'INHALE_COIL' && breathing.earlyMoveBias === 'UP') {
    chartDir = 'BUY';
    chartSupp.push('Early inhale/coil tilting UP before breakout.');
  } else if (breathing.phase === 'INHALE_COIL' && breathing.earlyMoveBias === 'DOWN') {
    chartDir = 'SELL';
    chartSupp.push('Early inhale/coil tilting DOWN before breakdown.');
  } else {
    chartOpp.push(`Mixed chart structure (${tech.structure}) vs breathing (${breathing.phaseLabel}).`);
  }
  if (tech.fvgZone) chartSupp.push(`Active ${tech.fvgZone.type} zone mapped.`);
  if (breathing.phase === 'GASP_EXHAUSTION') {
    chartOpp.push('Exhaustion gasp wick — late entries carry high reversal risk.');
  }
  const chartVeto = breathing.phase === 'GASP_EXHAUSTION';
  const chartVetoReason = chartVeto ? 'Exhaustion gasp — avoid late chase.' : null;

  // ---------- BRAIN 3: Contract Intelligence Brain (Polymarket + Kalshi — contract != spot!) ----------
  const oddsSupp: string[] = [];
  const oddsOpp: string[] = [];
  let oddsDir: BrainReport['direction'] = 'ABSTAIN';
  let oddsScore = 36;
  const hasContractLiquidity = Boolean(predictionRow?.polymarket);

  if (predictionRow?.polymarket) {
    const up = predictionRow.polymarket.upPct;
    oddsSupp.push(
      `Polymarket contract: ${up.toFixed(1)}% UP / ${(100 - up).toFixed(1)}% DN · Liq $${Math.round(predictionRow.polymarket.liquidityUsd).toLocaleString()}.`
    );
    if (up >= 60) {
      oddsDir = 'BUY';
      oddsScore = Math.min(92, Math.round(52 + (up - 50) * 0.85));
    } else if (up <= 40) {
      oddsDir = 'SELL';
      oddsScore = Math.min(92, Math.round(52 + (50 - up) * 0.85));
    } else {
      oddsDir = 'WAIT';
      oddsScore = 44;
      oddsOpp.push('Contract odds near coin-flip (40–60%) — low payout edge.');
    }
    if (predictionRow.kalshi) {
      oddsSupp.push(
        `Kalshi 15m strike ${formatPriceRaw(predictionRow.kalshi.floorStrike)}: ${predictionRow.kalshi.yesPct.toFixed(1)}% YES.`
      );
      if (predictionRow.crossVenueGapPts !== null && Math.abs(predictionRow.crossVenueGapPts) >= 4) {
        oddsOpp.push(
          `Cross-venue divergence (${predictionRow.crossVenueGapPts > 0 ? '+' : ''}${predictionRow.crossVenueGapPts.toFixed(1)} pts) — contract != spot!`
        );
      }
    }
  } else {
    oddsOpp.push('Live Polymarket/Kalshi contract unavailable — abstaining.');
  }

  // ---------- BRAIN 4: King's 5 Candle Method Brain (Independent 5-Candle Witness) ----------
  const kingsDir: BrainReport['direction'] =
    kings.call === 'BUY' ? 'BUY' : kings.call === 'SELL' ? 'SELL' : 'WAIT';
  const kingsScore = kings.confirmed
    ? 86
    : kingsDir !== 'WAIT'
    ? 68
    : Math.min(54, Math.max(25, Math.round(32 + Math.abs(kings.netReturnPct) * 35)));

  // ---------- Independent Prosecution (Bull) vs Defense (Bear/Trap) Strength ----------
  let bullPts = 14;
  if (kings.call === 'BUY') bullPts += 22;
  if (tech.structure === 'HH/HL Bullish') bullPts += 14;
  if (ofDir === 'BUY') bullPts += 16;
  if (oddsDir === 'BUY') bullPts += 12;
  if (breathing.takerDeltaPct >= 12) bullPts += Math.min(12, Math.round(breathing.takerDeltaPct * 0.3));
  if (anomalies.some((a) => a.type === 'SWEEP_LOW')) bullPts += 10;
  const bullStrengthPct = Math.min(96, Math.max(8, bullPts));

  let bearPts = 14;
  if (kings.call === 'SELL') bearPts += 22;
  if (tech.structure === 'LH/LL Bearish') bearPts += 14;
  if (ofDir === 'SELL') bearPts += 16;
  if (oddsDir === 'SELL') bearPts += 12;
  if (breathing.takerDeltaPct <= -12) bearPts += Math.min(12, Math.round(Math.abs(breathing.takerDeltaPct) * 0.3));
  if (anomalies.some((a) => a.type === 'SWEEP_HIGH' || a.type === 'RUG_RISK')) bearPts += 18;
  if (tech.rsi14 >= 74) bearPts += 10;
  const bearStrengthPct = Math.min(96, Math.max(8, bearPts));

  // Proposed courtroom direction
  const proposed: 'BUY' | 'SELL' | 'WAIT' =
    kingsDir !== 'WAIT'
      ? kingsDir
      : breathing.phase === 'INHALE_COIL' && breathing.earlyMoveBias === 'UP' && bullStrengthPct >= bearStrengthPct + 14
      ? 'BUY'
      : breathing.phase === 'INHALE_COIL' && breathing.earlyMoveBias === 'DOWN' && bearStrengthPct >= bullStrengthPct + 14
      ? 'SELL'
      : 'WAIT';

  // ---------- BRAIN 5: Trap, Sweep & Flip Counsel (Computes Flip Risk % < 50 Gate) ----------
  const flipSupp: string[] = [];
  const flipOpp: string[] = [];
  let flipRisk = 22;
  if (proposed === 'BUY') {
    if (bearStrengthPct >= 45) flipRisk += Math.round((bearStrengthPct - 35) * 0.7);
    if (ofDir === 'SELL') {
      flipRisk += 18;
      flipOpp.push('Coinbase/Binance order flow opposes BUY thesis.');
    }
    if (oddsDir === 'SELL') {
      flipRisk += 14;
      flipOpp.push('Prediction contracts lean DOWN against BUY.');
    }
  } else if (proposed === 'SELL') {
    if (bullStrengthPct >= 45) flipRisk += Math.round((bullStrengthPct - 35) * 0.7);
    if (ofDir === 'BUY') {
      flipRisk += 18;
      flipOpp.push('Coinbase/Binance order flow opposes SELL thesis.');
    }
    if (oddsDir === 'BUY') {
      flipRisk += 14;
      flipOpp.push('Prediction contracts lean UP against SELL.');
    }
  } else {
    flipRisk = 54;
  }
  if (breathing.phase === 'GASP_EXHAUSTION') {
    flipRisk += 18;
    flipOpp.push('Exhaustion gasp wick raises immediate flip hazard.');
  }
  if (anomalies.some((a) => a.type === 'SWEEP_HIGH' || a.type === 'RUG_RISK')) {
    flipRisk += 22;
    flipOpp.push('Liquidity sweep / rug hazard detected.');
  }
  if (tech.rsi14 >= 76 || tech.rsi14 <= 24) {
    flipRisk += 12;
    flipOpp.push(`Stretched RSI (${tech.rsi14.toFixed(1)}) invites snap-back reversal.`);
  }
  const flipRiskPct = Math.max(8, Math.min(96, flipRisk));
  const flipVeto = proposed !== 'WAIT' && flipRiskPct >= 62;
  if (flipRiskPct < 50 && proposed !== 'WAIT') {
    flipSupp.push(`Low flip risk (${flipRiskPct}% < 50% snipe gate).`);
  }
  flipSupp.push(`Prosecution ${bullStrengthPct}% vs Defense ${bearStrengthPct}%.`);

  // ---------- BRAIN 6: Risk, Bible & Veto Judge (Chief Justice) ----------
  const judgeSupp: string[] = [
    `Regime: ${tech.regime} · Sample for ${symbol}: n=${resolvedForMarketCount}/100 preliminary.`,
  ];
  const judgeOpp: string[] = [];
  let judgeVeto = false;
  let judgeVetoReason: string | null = null;

  if (bookMetrics?.thinBookWarning && config.avoidHighSlippage) {
    judgeVeto = true;
    judgeVetoReason = `Thin liquidity / wide spread (${bookMetrics.spreadBps.toFixed(1)} bps).`;
    judgeOpp.push(judgeVetoReason);
  }
  if (priceData?.disagreementBps && priceData.disagreementBps >= 35) {
    judgeVeto = true;
    judgeVetoReason = `Cross-source price disagreement (${priceData.disagreementBps} bps).`;
    judgeOpp.push(judgeVetoReason);
  }
  if (tech.regime === 'Ranging / Chop' && config.strictStandDown) {
    judgeVeto = true;
    judgeVetoReason = 'Choppy regime degrades win rate — stand down enforced.';
    judgeOpp.push(judgeVetoReason);
  }
  if (tech.rsi14 >= 78 && kings.call === 'BUY') {
    judgeVeto = true;
    judgeVetoReason = `Overbought RSI (${tech.rsi14.toFixed(1)}) risks sudden pullback.`;
    judgeOpp.push(judgeVetoReason);
  } else if (tech.rsi14 <= 22 && kings.call === 'SELL') {
    judgeVeto = true;
    judgeVetoReason = `Oversold RSI (${tech.rsi14.toFixed(1)}) risks sharp squeeze.`;
    judgeOpp.push(judgeVetoReason);
  }
  const criticalHazard = anomalies.find((a) => a.type === 'RUG_RISK' || a.type === 'SWEEP_HIGH');
  if (criticalHazard) {
    judgeVeto = true;
    judgeVetoReason = criticalHazard.title;
    judgeOpp.push(criticalHazard.detail);
  }
  if (resolvedForMarketCount < 100) {
    judgeOpp.push(`Unverified market sample (n=${resolvedForMarketCount}) — paper-only humility rule active.`);
  }
  if (feedSource === 'simulated-replay') {
    judgeOpp.push('Exchange unreachable; operating on labeled replay data.');
  }

  const brains: BrainReport[] = [
    {
      id: 'orderflow',
      brainName: 'Order-Flow Brain',
      roleLabel: 'Coinbase Tape + Wall Check',
      direction: ofDir,
      agreement: ofDir === 'ABSTAIN' || ofDir === 'WAIT' ? 'ABSTAIN' : ofDir === proposed ? 'AGREE' : 'DISAGREE',
      confidence: coinbaseFlow?.available ? (ofScore >= 70 ? 'HIGH' : 'MEDIUM') : 'LOW',
      scorePct: ofScore,
      dataFreshness: coinbaseFlow?.available ? `Coinbase (${coinbaseFlow.freshnessSec ?? 0}s)` : 'Abstaining',
      supportingEvidence: ofSupp,
      opposingEvidence: ofOpp,
      vetoIssued: ofVeto,
      vetoReason: ofVetoReason,
    },
    {
      id: 'breathing',
      brainName: 'Chart & Breathing Brain',
      roleLabel: 'Structure + Pre-Move Coil',
      direction: chartDir,
      agreement: chartDir === 'WAIT' ? 'ABSTAIN' : chartDir === proposed ? 'AGREE' : 'DISAGREE',
      confidence: chartScore >= 72 ? 'HIGH' : chartScore >= 52 ? 'MEDIUM' : 'LOW',
      scorePct: chartScore,
      dataFreshness: freshnessLabel,
      supportingEvidence: chartSupp,
      opposingEvidence: chartOpp,
      vetoIssued: chartVeto,
      vetoReason: chartVetoReason,
    },
    {
      id: 'odds',
      brainName: 'Contract Odds Brain',
      roleLabel: 'Polymarket + Kalshi',
      direction: oddsDir,
      agreement: oddsDir === 'ABSTAIN' || oddsDir === 'WAIT' ? 'ABSTAIN' : oddsDir === proposed ? 'AGREE' : 'DISAGREE',
      confidence: hasContractLiquidity ? (oddsScore >= 68 ? 'HIGH' : 'MEDIUM') : 'LOW',
      scorePct: oddsScore,
      dataFreshness: hasContractLiquidity ? 'Live Contracts' : 'Syncing',
      supportingEvidence: oddsSupp,
      opposingEvidence: oddsOpp,
      vetoIssued: false,
      vetoReason: null,
    },
    {
      id: 'kings5c',
      brainName: "King's 5 Candle Method",
      roleLabel: 'Independent 5C Witness',
      direction: kingsDir,
      agreement: kingsDir !== 'WAIT' && kingsDir === proposed ? 'AGREE' : kingsDir === 'WAIT' ? 'ABSTAIN' : 'DISAGREE',
      confidence: kings.confirmed ? 'HIGH' : kingsDir !== 'WAIT' ? 'MEDIUM' : 'LOW',
      scorePct: kingsScore,
      dataFreshness: freshnessLabel,
      supportingEvidence: kings.supportingEvidence,
      opposingEvidence: kings.opposingEvidence,
      vetoIssued: kingsDir === 'WAIT',
      vetoReason: kingsDir === 'WAIT' ? kings.actionSummary : null,
    },
    {
      id: 'defense',
      brainName: 'Trap & Flip Counsel',
      roleLabel: `Flip Risk: ${flipRiskPct}%`,
      direction: flipRiskPct >= 60 ? (proposed === 'BUY' ? 'SELL' : 'BUY') : 'WAIT',
      agreement: flipRiskPct < 50 && proposed !== 'WAIT' ? 'AGREE' : flipRiskPct >= 62 ? 'DISAGREE' : 'ABSTAIN',
      confidence: flipRiskPct >= 65 || flipRiskPct < 38 ? 'HIGH' : 'MEDIUM',
      scorePct: 100 - flipRiskPct,
      dataFreshness: freshnessLabel,
      supportingEvidence: flipSupp,
      opposingEvidence: flipOpp,
      vetoIssued: flipVeto,
      vetoReason: flipVeto ? `Elevated flip risk (${flipRiskPct}% >= 62%).` : null,
    },
    {
      id: 'judge',
      brainName: 'Risk, Bible & Veto Judge',
      roleLabel: 'Chief Justice Gate',
      direction: judgeVeto ? 'WAIT' : proposed,
      agreement: judgeVeto ? 'DISAGREE' : proposed !== 'WAIT' ? 'AGREE' : 'ABSTAIN',
      confidence: 'HIGH',
      scorePct: judgeVeto ? 20 : resolvedForMarketCount >= 100 ? 86 : 72,
      dataFreshness: freshnessLabel,
      supportingEvidence: judgeSupp,
      opposingEvidence: judgeOpp,
      vetoIssued: judgeVeto,
      vetoReason: judgeVetoReason,
    },
  ];

  // Transparent Evidence-Weighted Confidence % (0-94%, NOT a calibrated win probability)
  const breakdown: ConfidenceFactor[] = [{ label: 'Base Neutral', delta: 34 }];
  let conf = 34;

  if (kings.confirmed) {
    conf += 18;
    breakdown.push({ label: "King's 5C Confirmed", delta: 18 });
  } else if (kingsDir !== 'WAIT') {
    conf += 10;
    breakdown.push({ label: "King's 5C Lean", delta: 10 });
  }
  if (ofDir !== 'ABSTAIN' && ofDir !== 'WAIT') {
    if (ofDir === proposed) {
      conf += 12;
      breakdown.push({ label: 'Coinbase Flow Aligned', delta: 12 });
    } else if (proposed !== 'WAIT') {
      conf -= 12;
      breakdown.push({ label: 'Coinbase Flow Opposes', delta: -12 });
    }
  }
  if (breathing.phase === 'INHALE_COIL' && breathing.earlyMoveBias !== 'NEUTRAL') {
    conf += 10;
    breakdown.push({ label: 'Coiled Breathing', delta: 10 });
  } else if (breathing.phase === 'EXHALE_EXPANSION') {
    conf += 8;
    breakdown.push({ label: 'Expansion Momentum', delta: 8 });
  } else if (breathing.phase === 'GASP_EXHAUSTION') {
    conf -= 14;
    breakdown.push({ label: 'Exhaustion Gasp', delta: -14 });
  } else if (breathing.phase === 'CHOP_SHALLOW') {
    conf -= 10;
    breakdown.push({ label: 'Shallow Chop', delta: -10 });
  }
  if (oddsDir !== 'ABSTAIN' && oddsDir !== 'WAIT') {
    if (oddsDir === proposed) {
      conf += 11;
      breakdown.push({ label: 'Contracts Aligned', delta: 11 });
    } else if (proposed !== 'WAIT') {
      conf -= 10;
      breakdown.push({ label: 'Contracts Diverge', delta: -10 });
    }
  }
  const bindingVetoes = brains.filter((b) => b.vetoIssued && b.id !== 'kings5c');
  if (judgeVeto) {
    conf -= 24;
    breakdown.push({ label: 'Chief Justice Veto', delta: -24 });
  } else if (flipVeto) {
    conf -= 16;
    breakdown.push({ label: 'High Flip Risk', delta: -16 });
  } else if (bindingVetoes.length > 0) {
    conf -= 10;
    breakdown.push({ label: 'Warning Veto', delta: -10 });
  }
  if (feedSource === 'simulated-replay') {
    conf -= 10;
    breakdown.push({ label: 'Replay Penalty', delta: -10 });
  }

  const confidencePct = Math.max(8, Math.min(94, Math.round(conf)));

  // Inherited three_brain_intelligence.py Snipe Quality Gate:
  // >=2 supporting independent brains, score >=78, flipRisk <50, live contract liquidity, zero binding vetoes
  const supportingBrainCount = brains
    .slice(0, 4)
    .filter((b) => b.agreement === 'AGREE').length;
  const snipeGatePassed =
    proposed !== 'WAIT' &&
    supportingBrainCount >= 2 &&
    confidencePct >= 78 &&
    flipRiskPct < 50 &&
    hasContractLiquidity &&
    bindingVetoes.length === 0;

  const marketQuality: MarketQuality =
    tech.regime === 'Low Liquidity' || (priceData?.disagreementBps ?? 0) >= 35
      ? 'No-Trade'
      : tech.regime === 'Ranging / Chop' || breathing.phase === 'CHOP_SHALLOW'
      ? 'Unfavorable'
      : bindingVetoes.length > 0
      ? 'Caution'
      : 'Favorable';

  let finalCall: ConsensusEvaluation['finalCall'] = 'WAIT';
  let verdictLabel = 'WAIT — No Verified Edge';
  let setupType: ConsensusEvaluation['setupType'] = 'NONE';
  let vetoSummary = 'All 6 specialized brains clear.';

  if (judgeVeto) {
    finalCall = 'WAIT';
    verdictLabel = 'VETOED — Stand Down';
    vetoSummary = `Chief Justice Veto: ${judgeVetoReason}`;
  } else if (snipeGatePassed) {
    finalCall = proposed;
    verdictLabel = `PREMIUM SNIPE ${proposed}`;
    setupType = 'SNIPE';
    vetoSummary = `Snipe gate PASSED (${supportingBrainCount} brains, ${confidencePct}% alignment, flip risk ${flipRiskPct}%).`;
  } else if (kingsDir !== 'WAIT' && bindingVetoes.length === 0 && confidencePct >= 58) {
    finalCall = kingsDir;
    verdictLabel = `${kingsDir} CONFIRMED (${supportingBrainCount}/4 brains)`;
    setupType = kings.setupType === 'SCALP' ? 'SCALP' : 'KINGS_5C';
    vetoSummary = `6-Brain Courtroom cleared ${kingsDir} at ${confidencePct}% alignment (flip risk ${flipRiskPct}%).`;
  } else if (
    breathing.phase === 'INHALE_COIL' &&
    breathing.earlyMoveBias !== 'NEUTRAL' &&
    bindingVetoes.length === 0
  ) {
    finalCall = 'WATCH';
    verdictLabel = `EARLY WATCH ${breathing.earlyMoveBias}`;
    setupType = 'SCALP';
    vetoSummary = `Market inhaling/coiling toward ${breathing.earlyMoveBias} before breakout confirmation.`;
  } else if (bindingVetoes.length > 0) {
    finalCall = 'WAIT';
    verdictLabel = 'CAUTION — Veto Active';
    vetoSummary = bindingVetoes.map((v) => `${v.brainName}: ${v.vetoReason}`).join(' | ');
  } else {
    finalCall = 'WAIT';
    verdictLabel = 'WAIT — Evidence Mixed';
    vetoSummary = "Independent brains have not aligned above the entry threshold yet.";
  }

  return {
    finalCall,
    verdictLabel,
    setupType,
    marketQuality,
    vetoCount: bindingVetoes.length,
    vetoSummary,
    confidencePct,
    flipRiskPct,
    snipeGatePassed,
    supportingBrainCount,
    confidenceBreakdown: breakdown,
    breathing,
    bullStrengthPct,
    bearStrengthPct,
    brains,
    whatWouldChangeView: kings.whatWouldChangeView,
    entryPrice: kings.entryPrice,
    stopLossPrice: kings.stopLossPrice,
    takeProfitPrice: kings.takeProfitPrice,
    riskReward: kings.riskReward,
  };
}

// ---------- Anomaly Detection ----------

export function detectAnomalies(
  symbol: string,
  candles: Candle[],
  bookMetrics: OrderBookMetrics | null,
  priceData?: MarketPrice
): AnomalyAlert[] {
  const alerts: AnomalyAlert[] = [];
  const now = Date.now();

  if (priceData?.disagreementBps && priceData.disagreementBps >= 30) {
    alerts.push({
      id: `disagree-${symbol}`,
      type: 'FEED_DISAGREEMENT',
      severity: 'warning',
      symbol,
      title: `Source disagreement (${priceData.disagreementBps} bps) on ${symbol}`,
      detail: `Primary exchange and CoinGecko diverge. Verify before acting.`,
      timestamp: now,
    });
  }

  if (candles.length >= 16) {
    const latest = candles[candles.length - 1];
    const prior = candles.slice(-16, -1);
    const priorHigh = Math.max(...prior.map((c) => c.high));
    const priorLow = Math.min(...prior.map((c) => c.low));
    const avgVol = prior.reduce((s, c) => s + c.volume, 0) / prior.length;

    if (latest.high > priorHigh && latest.close < priorHigh) {
      alerts.push({
        id: `sweep-hi-${symbol}-${latest.time}`,
        type: 'SWEEP_HIGH',
        severity: 'critical',
        symbol,
        title: `Buy-side liquidity sweep on ${symbol}`,
        detail: `Wicked above ${formatPriceRaw(priorHigh)} to ${formatPriceRaw(latest.high)} and closed back below.`,
        timestamp: now,
      });
    }
    if (latest.low < priorLow && latest.close > priorLow) {
      alerts.push({
        id: `sweep-lo-${symbol}-${latest.time}`,
        type: 'SWEEP_LOW',
        severity: 'warning',
        symbol,
        title: `Sell-side liquidity sweep on ${symbol}`,
        detail: `Flushed under ${formatPriceRaw(priorLow)} and reclaimed — possible bear trap.`,
        timestamp: now,
      });
    }

    const bodyPct = Math.abs(latest.close - latest.open) / Math.max(latest.high - latest.low, 1e-12);
    if (avgVol > 0 && latest.volume > avgVol * 2.1 && bodyPct < 0.25) {
      alerts.push({
        id: `absorb-${symbol}-${latest.time}`,
        type: 'ABSORPTION',
        severity: 'info',
        symbol,
        title: `Possible absorption on ${symbol}`,
        detail: `Heavy volume (${(latest.volume / avgVol).toFixed(1)}x avg) produced a compressed body — passive orders absorbing aggression.`,
        timestamp: now,
      });
    }

    if (avgVol > 0 && latest.volume > avgVol * 2.8 && Math.abs(latest.close - latest.open) / (latest.open || 1) > 0.015) {
      alerts.push({
        id: `vol-${symbol}-${latest.time}`,
        type: 'VOL_SPIKE',
        severity: 'warning',
        symbol,
        title: `Abnormal volume spike (${(latest.volume / avgVol).toFixed(1)}x) on ${symbol}`,
        detail: `Check whether move is sustained acceptance or stop-run exhaustion.`,
        timestamp: now,
      });
    }

    const dropPct = latest.open > 0 ? ((latest.close - latest.open) / latest.open) * 100 : 0;
    if (dropPct <= -6.0 && latest.volume > avgVol * 2.0) {
      alerts.push({
        id: `rug-${symbol}-${latest.time}`,
        type: 'RUG_RISK',
        severity: 'critical',
        symbol,
        title: `Flush / Rug risk spike on ${symbol}`,
        detail: `Sharp ${dropPct.toFixed(2)}% candle drop on elevated volume. Stand down.`,
        timestamp: now,
      });
    }
  }

  if (bookMetrics) {
    if (bookMetrics.thinBookWarning) {
      alerts.push({
        id: `thin-${symbol}`,
        type: 'THIN_BOOK',
        severity: 'warning',
        symbol,
        title: `Thin liquidity on ${symbol}`,
        detail: `Spread widened to ${bookMetrics.spreadBps.toFixed(1)} bps.`,
        timestamp: now,
      });
    }
    if (bookMetrics.largestBidWall && bookMetrics.largestBidWall.multiple >= 3.2) {
      alerts.push({
        id: `wall-bid-${symbol}`,
        type: 'WALL_BID',
        severity: 'info',
        symbol,
        title: `Large bid wall (${bookMetrics.largestBidWall.multiple.toFixed(1)}x avg)`,
        detail: `Resting bids at ${formatPriceRaw(bookMetrics.largestBidWall.price)} — monitor for spoofing.`,
        timestamp: now,
      });
    }
    if (bookMetrics.largestAskWall && bookMetrics.largestAskWall.multiple >= 3.2) {
      alerts.push({
        id: `wall-ask-${symbol}`,
        type: 'WALL_ASK',
        severity: 'warning',
        symbol,
        title: `Heavy ask wall (${bookMetrics.largestAskWall.multiple.toFixed(1)}x avg)`,
        detail: `Overhead resistance at ${formatPriceRaw(bookMetrics.largestAskWall.price)}.`,
        timestamp: now,
      });
    }
  }

  return alerts;
}

// ---------- Labeled Offline Replay Fallback (only when exchanges unreachable) ----------

const BASE_FALLBACK_PRICES: Record<string, number> = {
  BTC: 96420,
  ETH: 3420,
  SOL: 218.5,
  XRP: 2.34,
  DOGE: 0.382,
  BNB: 685,
  HYPE: 27.4,
};

export function generateSimulatedReplayPrices(): Record<string, MarketPrice> {
  const out: Record<string, MarketPrice> = {};
  for (const [sym, base] of Object.entries(BASE_FALLBACK_PRICES)) {
    const jitter = 1 + (Math.random() - 0.5) * 0.004;
    const price = base * jitter;
    out[sym] = {
      price,
      change24h: (Math.random() - 0.46) * 5,
      volume24h: sym === 'BTC' ? 28_000_000_000 : sym === 'HYPE' ? 420_000_000 : 1_800_000_000,
      high24h: price * 1.028,
      low24h: price * 0.972,
    };
  }
  return out;
}

export function generateSimulatedCandles(
  symbol: string,
  interval: MarketInterval,
  count = 80
): Candle[] {
  const stepMs = interval === '15m' ? 900_000 : 300_000;
  const basePrice = BASE_FALLBACK_PRICES[symbol] ?? 100;
  const now = Math.floor(Date.now() / stepMs) * stepMs;
  let price = basePrice * (0.985 + Math.random() * 0.015);
  const driftBias = Math.random() > 0.45 ? 0.00055 : -0.00045;
  const candles: Candle[] = [];

  for (let i = count; i > 0; i--) {
    const t = now - i * stepMs;
    const volScale = interval === '15m' ? 0.0062 : 0.0038;
    const regimeBoost = i <= 6 ? 1.3 : 1;
    const delta = (driftBias + (Math.random() - 0.48) * volScale) * regimeBoost;
    const open = price;
    const close = open * (1 + delta);
    const high = Math.max(open, close) * (1 + Math.random() * volScale * 0.65);
    const low = Math.min(open, close) * (1 - Math.random() * volScale * 0.65);
    const volume = (90 + Math.random() * 140) * (i <= 6 ? 1.25 : 1);
    candles.push({ time: t, open, high, low, close, volume, closeTime: t + stepMs });
    price = close;
  }
  return candles;
}

export function generateSimulatedBook(midPrice: number): {
  bids: Array<[number, number]>;
  asks: Array<[number, number]>;
} {
  const safeMid = midPrice > 0 ? midPrice : 100;
  const bids: Array<[number, number]> = [];
  const asks: Array<[number, number]> = [];
  for (let i = 1; i <= 16; i++) {
    const offset = 0.00022 * i;
    const qtyBase = 2 + Math.random() * 6;
    const bidQty = i === 5 && Math.random() > 0.45 ? qtyBase * 3.8 : qtyBase;
    const askQty = i === 7 && Math.random() > 0.5 ? qtyBase * 3.6 : qtyBase;
    bids.push([safeMid * (1 - offset), bidQty]);
    asks.push([safeMid * (1 + offset), askQty]);
  }
  return { bids, asks };
}
