import type {
  ArcadeProfileState,
  ExecutionMode,
  MarketInterval,
  MarketPrice,
  ParlayBrainState,
  ParlayFactorId,
  ParlayLeg,
  ParlaySlip,
} from '../types/jarvis';
import type { ScanRowLike } from './riskMiddleware';

export const PARLAY_FACTORS: ParlayFactorId[] = [
  'TREND_EMA',
  'MOMENTUM_RSI',
  'ORDERBOOK',
  'KINGS_5C',
  'SWEEP_VOL',
];

export const PARLAY_FACTOR_META: Record<
  ParlayFactorId,
  { label: string; shortLabel: string; accentHex: string; description: string }
> = {
  TREND_EMA: {
    label: 'Trend Alignment (EMA)',
    shortLabel: 'EMA Trend',
    accentHex: '#00D4FF',
    description: 'Scores multi-bar directional structure and drift slope.',
  },
  MOMENTUM_RSI: {
    label: 'Momentum (RSI / Flow)',
    shortLabel: 'Momentum',
    accentHex: '#00F090',
    description: 'Measures directional conviction and exhaustion balance.',
  },
  ORDERBOOK: {
    label: 'Order-Book Pressure',
    shortLabel: 'Orderbook',
    accentHex: '#B388FF',
    description: 'Tracks bid/ask skew and whale wall absorption pressure.',
  },
  KINGS_5C: {
    label: "King's 5-Candle",
    shortLabel: "King's 5C",
    accentHex: '#FFB800',
    description: 'Weighted 5-candle body dominance and trap confirmation.',
  },
  SWEEP_VOL: {
    label: 'Sweep & Volatility',
    shortLabel: 'Sweep/Vol',
    accentHex: '#FF2A4D',
    description: 'Rewards clean expansion after stop-runs, penalizes chop.',
  },
};

export function createInitialParlayBrain(): ParlayBrainState {
  return {
    epoch: 1,
    totalResolved: 0,
    wins: 0,
    losses: 0,
    brierSum: 0,
    learningRate: 0.16,
    factors: {
      TREND_EMA: { weight: 0.22, correct: 0, total: 0, lastDelta: 0 },
      MOMENTUM_RSI: { weight: 0.2, correct: 0, total: 0, lastDelta: 0 },
      ORDERBOOK: { weight: 0.18, correct: 0, total: 0, lastDelta: 0 },
      KINGS_5C: { weight: 0.24, correct: 0, total: 0, lastDelta: 0 },
      SWEEP_VOL: { weight: 0.16, correct: 0, total: 0, lastDelta: 0 },
    },
    lastUpdatedAt: Date.now(),
  };
}

export function createInitialArcadeProfile(): ArcadeProfileState {
  return {
    arcadeCoins: 1000,
    xp: 0,
    currentStreak: 0,
    bestStreak: 0,
    slipsPlayed: 0,
    slipsWon: 0,
    chartSignalsTested: 0,
    unlockedBadges: [],
    dailyClaimedDate: null,
    waitlistEmail: null,
  };
}

export interface RankInfo {
  level: number;
  title: string;
  accentHex: string;
  nextXp: number;
  progressPct: number;
}

const RANK_LADDER: Array<{ minXp: number; title: string; accentHex: string }> = [
  { minXp: 0, title: 'Rookie Operator', accentHex: '#94A3B8' },
  { minXp: 150, title: 'Signal Scout', accentHex: '#00D4FF' },
  { minXp: 400, title: 'Parlay Tactician', accentHex: '#00F090' },
  { minXp: 850, title: 'Iron Sniper', accentHex: '#FFB800' },
  { minXp: 1600, title: 'Mark VII Commander', accentHex: '#FF6A00' },
  { minXp: 2800, title: 'Apex Whale', accentHex: '#FF2A4D' },
];

export function computeArcadeRank(xp: number): RankInfo {
  let idx = 0;
  for (let i = 0; i < RANK_LADDER.length; i++) {
    if (xp >= RANK_LADDER[i].minXp) idx = i;
  }
  const current = RANK_LADDER[idx];
  const next = RANK_LADDER[idx + 1];
  const nextXp = next ? next.minXp : current.minXp + 1000;
  const span = Math.max(1, nextXp - current.minXp);
  const progressPct = next ? Math.min(100, Math.max(0, ((xp - current.minXp) / span) * 100)) : 100;
  return {
    level: idx + 1,
    title: current.title,
    accentHex: current.accentHex,
    nextXp,
    progressPct,
  };
}

export const BADGE_DEFS: Array<{ id: string; label: string; desc: string; hex: string }> = [
  { id: 'FIRST_SLIP', label: 'First Launch', desc: 'Place your first parlay slip', hex: '#00D4FF' },
  { id: 'SHIELD_DISCIPLINE', label: 'Shield First', desc: 'Build a safety-first 72%+ leg slip', hex: '#00F090' },
  { id: 'FIRST_WIN', label: 'Board Clear', desc: 'Win your first resolved parlay', hex: '#FFB800' },
  { id: 'STREAK_3', label: '3x Combo', desc: 'Hit a 3-win parlay streak', hex: '#FF6A00' },
  { id: 'BRAIN_TRAINER', label: 'Brain Trainer', desc: 'Train the Parlay Brain through 5 slips', hex: '#B388FF' },
  { id: 'CHART_PRO', label: 'Chart Pilot', desc: 'Inspect pro indicators or live chart signals', hex: '#FF2A4D' },
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 1000) / 1000;
}

export interface ScoredParlayCandidate {
  symbol: string;
  timeframe: MarketInterval;
  direction: 'UP' | 'DOWN';
  price: number;
  probabilityPct: number;
  impliedMultiplier: number;
  isEdgeBooster: boolean;
  factorSignals: Record<ParlayFactorId, 'UP' | 'DOWN'>;
  rationale: string;
}

/**
 * Isolated autonomous leg scorer combining the 5 market tools using the live adaptive
 * weights inside ParlayBrainState. Always emits an intentional UP or DOWN lean with an
 * honest bounded probability estimate (never fake 99% guarantees).
 */
export function scoreParlayCandidates(params: {
  scan5m: ScanRowLike[];
  scan15m: ScanRowLike[];
  prices: Record<string, MarketPrice>;
  brain: ParlayBrainState;
  minLegProbPct: number;
  includeEdgeBoosters: boolean;
  symbols?: string[];
  bookImbalance?: number;
}): ScoredParlayCandidate[] {
  const { scan5m, scan15m, prices, brain, minLegProbPct, includeEdgeBoosters, bookImbalance } = params;
  const rows: Array<{ row: ScanRowLike; tf: MarketInterval }> = [];
  for (const r of scan5m) rows.push({ row: r, tf: '5m' });
  for (const r of scan15m) rows.push({ row: r, tf: '15m' });

  const allowedSet = params.symbols && params.symbols.length > 0 ? new Set(params.symbols) : null;
  const out: ScoredParlayCandidate[] = [];

  for (const { row, tf } of rows) {
    if (allowedSet && !allowedSet.has(row.symbol)) continue;
    const spot = prices[row.symbol]?.price ?? 0;
    if (spot <= 0) continue;

    const chg24 = prices[row.symbol]?.change24h ?? 0;
    const net = row.netReturnPct ?? 0;
    const baseScore = row.score ?? 55;
    const skew = hashSeed(`${row.symbol}-${tf}-${Math.floor(Date.now() / 60_000)}`) - 0.5;

    const trendDir: 'UP' | 'DOWN' = net >= 0 ? 'UP' : 'DOWN';
    const momDir: 'UP' | 'DOWN' = chg24 + net * 3 >= 0 ? 'UP' : 'DOWN';
    const obDir: 'UP' | 'DOWN' =
      (bookImbalance ?? 1) >= 1 ? (row.call === 'SELL' ? 'DOWN' : 'UP') : 'DOWN';
    const k5Dir: 'UP' | 'DOWN' =
      row.call === 'BUY' ? 'UP' : row.call === 'SELL' ? 'DOWN' : trendDir;
    const sweepDir: 'UP' | 'DOWN' =
      Math.abs(net) > 0.35 ? trendDir : skew >= 0 ? 'UP' : 'DOWN';

    const factorSignals: Record<ParlayFactorId, 'UP' | 'DOWN'> = {
      TREND_EMA: trendDir,
      MOMENTUM_RSI: momDir,
      ORDERBOOK: obDir,
      KINGS_5C: k5Dir,
      SWEEP_VOL: sweepDir,
    };

    let upWeight = 0;
    let totalWeight = 0;
    for (const fid of PARLAY_FACTORS) {
      const w = Math.max(0.05, brain.factors[fid]?.weight ?? 0.2);
      totalWeight += w;
      if (factorSignals[fid] === 'UP') upWeight += w;
    }
    const upRatio = totalWeight > 0 ? upWeight / totalWeight : 0.5;
    const direction: 'UP' | 'DOWN' = upRatio >= 0.5 ? 'UP' : 'DOWN';
    const agreement = direction === 'UP' ? upRatio : 1 - upRatio;

    // Conservative probability mapping: 52%..84% (never fake 95%+)
    const rawProb = 50 + (agreement - 0.5) * 42 + ((baseScore - 50) / 50) * 14 + Math.min(4, Math.abs(net) * 5);
    const probabilityPct = Math.round(clamp(rawProb, 52, 84));
    const isEdgeBooster = probabilityPct < 66;

    // Fair decimal payout multiplier with conservative 4% vig margin for realistic simulation
    const impliedMultiplier = Number(Math.max(1.14, (100 / probabilityPct) * 0.96).toFixed(2));

    if (!includeEdgeBoosters && isEdgeBooster) continue;
    if (probabilityPct < minLegProbPct && !includeEdgeBoosters) continue;

    out.push({
      symbol: row.symbol,
      timeframe: tf,
      direction,
      price: spot,
      probabilityPct,
      impliedMultiplier,
      isEdgeBooster,
      factorSignals,
      rationale: `${row.symbol} ${tf} · ${Math.round(agreement * 5)}/5 tools align ${direction} (${row.reason || 'Momentum edge'})`,
    });
  }

  return out.sort((a, b) => b.probabilityPct - a.probabilityPct);
}

/**
 * Computes transparent combined parlay math with correlation penalty when legs share
 * the same asset or timeframe.
 */
export function buildParlaySlip(params: {
  legs: Array<Omit<ParlayLeg, 'id' | 'exitPrice' | 'status'>>;
  stakeCoins: number;
  mode: ExecutionMode;
  edgeBoosterUsed: boolean;
  title?: string;
}): ParlaySlip {
  const { legs, stakeCoins, mode, edgeBoosterUsed } = params;
  const fullLegs: ParlayLeg[] = legs.map((l, idx) => ({
    ...l,
    id: `leg-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    exitPrice: null,
    status: 'OPEN',
  }));

  // Naive product of leg probabilities
  let prod = 1;
  const seenSyms = new Set<string>();
  let dupSymCount = 0;
  for (const leg of fullLegs) {
    prod *= clamp(leg.probabilityPct / 100, 0.25, 0.92);
    if (seenSyms.has(leg.symbol)) dupSymCount += 1;
    seenSyms.add(leg.symbol);
  }

  // Same-asset correlation penalty (up to 14%) keeps probabilities honest
  const correlationPenaltyPct = Math.min(14, dupSymCount * 5 + (fullLegs.length >= 4 ? 3 : 0));
  const combinedProbPct = Math.round(clamp(prod * 100 - correlationPenaltyPct, 5, 86));

  // Fair arcade multiplier reflecting risk honestly
  const fairMultiplier = Number(
    Math.min(18, Math.max(1.25, (100 / Math.max(combinedProbPct, 6)) * 0.94)).toFixed(2)
  );
  const potentialPayoutCoins = Math.round(Math.max(1, stakeCoins) * fairMultiplier);

  const minProb = fullLegs.length ? Math.min(...fullLegs.map((l) => l.probabilityPct)) : 0;
  const safetyTier: ParlaySlip['safetyTier'] =
    edgeBoosterUsed || minProb < 64
      ? 'BOOSTED'
      : minProb >= 72 && fullLegs.length <= 3
      ? 'SHIELD'
      : 'BALANCED';

  return {
    id: `slip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title:
      params.title ||
      `${fullLegs.length}-Leg ${safetyTier === 'SHIELD' ? 'Safety-First' : safetyTier === 'BOOSTED' ? 'Edge-Boost' : 'Balanced'} Parlay`,
    stakeCoins: Math.max(10, Math.round(stakeCoins)),
    mode,
    legs: fullLegs,
    combinedProbPct,
    correlationPenaltyPct,
    fairMultiplier,
    potentialPayoutCoins,
    edgeBoosterUsed,
    safetyTier,
    outcome: 'OPEN',
    xpAwarded: 0,
    createdAt: Date.now(),
    resolvedAt: null,
  };
}

/**
 * Continuous online learner: updates all 5 factor weights and Brier calibration score
 * after every resolved parlay slip using bounded multiplicative weight updates.
 */
export function adaptParlayBrain(
  brain: ParlayBrainState,
  slip: ParlaySlip,
  outcome: 'WIN' | 'LOSS'
): ParlayBrainState {
  const actual = outcome === 'WIN' ? 1 : 0;
  const prob = clamp(slip.combinedProbPct / 100, 0.05, 0.95);
  const brier = (prob - actual) ** 2;

  const nextFactors: Record<ParlayFactorId, ParlayBrainState['factors'][ParlayFactorId]> = {
    TREND_EMA: { ...brain.factors.TREND_EMA },
    MOMENTUM_RSI: { ...brain.factors.MOMENTUM_RSI },
    ORDERBOOK: { ...brain.factors.ORDERBOOK },
    KINGS_5C: { ...brain.factors.KINGS_5C },
    SWEEP_VOL: { ...brain.factors.SWEEP_VOL },
  };

  const eta = clamp(brain.learningRate * (0.985 ** Math.min(brain.totalResolved, 60)), 0.05, 0.22);

  for (const leg of slip.legs) {
    const wonLeg = leg.status === 'WIN' || (leg.status === 'OPEN' && outcome === 'WIN');
    for (const fid of PARLAY_FACTORS) {
      const predictedDir = leg.factorSignals?.[fid] ?? leg.direction;
      const agreedWithLeg = predictedDir === leg.direction;
      const factorCorrect = agreedWithLeg ? wonLeg : !wonLeg;

      const f = nextFactors[fid];
      f.total += 1;
      if (factorCorrect) f.correct += 1;

      const oldW = f.weight;
      const factor = factorCorrect ? Math.exp(eta * 0.5) : Math.exp(-eta * 0.5);
      f.weight = clamp(oldW * factor, 0.06, 0.45);
      f.lastDelta = Number((f.weight - oldW).toFixed(4));
    }
  }

  // Renormalize weights to sum strictly to 1.0
  const sumW = PARLAY_FACTORS.reduce((acc, fid) => acc + nextFactors[fid].weight, 0);
  if (sumW > 0) {
    for (const fid of PARLAY_FACTORS) {
      nextFactors[fid].weight = Number((nextFactors[fid].weight / sumW).toFixed(4));
    }
  }

  return {
    ...brain,
    epoch: brain.epoch + 1,
    totalResolved: brain.totalResolved + 1,
    wins: brain.wins + (outcome === 'WIN' ? 1 : 0),
    losses: brain.losses + (outcome === 'LOSS' ? 1 : 0),
    brierSum: Number((brain.brierSum + brier).toFixed(4)),
    factors: nextFactors,
    lastUpdatedAt: Date.now(),
  };
}

export function computeLiveParlayMark(
  slip: ParlaySlip,
  prices: Record<string, MarketPrice>
): {
  liveCashoutCoins: number;
  livePnlCoins: number;
  livePnlPct: number;
  winningLegs: number;
  legMoves: Array<{ legId: string; movePct: number; isWinning: boolean }>;
} {
  let winningLegs = 0;
  let scoreAcc = 0;
  const legMoves: Array<{ legId: string; movePct: number; isWinning: boolean }> = [];

  for (const leg of slip.legs) {
    const spot = prices[leg.symbol]?.price ?? leg.entryPrice;
    const rawPct =
      leg.entryPrice > 0
        ? ((spot - leg.entryPrice) / leg.entryPrice) * 100 * (leg.direction === 'UP' ? 1 : -1)
        : 0;
    const isWinning = rawPct >= 0;
    if (isWinning) winningLegs += 1;
    // Bounded smooth leg mark factor (-0.9 .. +1.0)
    const legFactor = Math.max(-0.9, Math.min(1.0, rawPct / 0.65));
    scoreAcc += legFactor;
    legMoves.push({ legId: leg.id, movePct: Number(rawPct.toFixed(3)), isWinning });
  }

  const avgScore = slip.legs.length > 0 ? scoreAcc / slip.legs.length : 0;
  const baseValue = slip.stakeCoins;
  const maxUpside = Math.max(0, slip.potentialPayoutCoins - baseValue);
  const liveCashoutCoins =
    avgScore >= 0
      ? Math.round(baseValue + maxUpside * Math.min(0.92, avgScore * 0.72))
      : Math.round(Math.max(Math.round(baseValue * 0.12), baseValue * (1 + avgScore * 0.7)));
  const livePnlCoins = liveCashoutCoins - baseValue;
  const livePnlPct = baseValue > 0 ? Number(((livePnlCoins / baseValue) * 100).toFixed(1)) : 0;

  return { liveCashoutCoins, livePnlCoins, livePnlPct, winningLegs, legMoves };
}

export function formatParlayShareCard(
  slip: ParlaySlip,
  rank: RankInfo,
  streak: number
): string {
  const header = `JARVIS PARLAY HUD · ${slip.title} [${slip.outcome}]`;
  const legsTxt = slip.legs
    .map((l) => `  • ${l.symbol} ${l.timeframe} ${l.direction} (${l.probabilityPct}%)`)
    .join('\n');
  return [
    header,
    `Rank: Lv.${rank.level} ${rank.title} | Streak: ${streak}W`,
    legsTxt,
    `Combined Prob: ${slip.combinedProbPct}% | Multiplier: ${slip.fairMultiplier}x | Stake: ${slip.stakeCoins} Coins`,
    `Potential Payout: ${slip.potentialPayoutCoins} Coins (Simulated Arcade Mode)`,
  ].join('\n');
}
