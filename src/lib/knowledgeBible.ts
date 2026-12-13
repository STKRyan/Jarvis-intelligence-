import {
  MarketInterval,
  MarketRegime,
  PaperTrade,
  TRACKED_MARKETS,
} from '../types/jarvis';

export type VerificationStatus =
  | 'LIVE_VERIFIED'
  | 'IMPLEMENTED_IN_CODE'
  | 'USER_REPORTED_UNVERIFIED'
  | 'PENDING_RECOVERY';

export interface HistoricalBotRecord {
  id: string;
  name: string;
  specialty: string;
  markets: string;
  timeframes: string;
  reportedClaim: string;
  verification: VerificationStatus;
  inheritedLesson: string;
  missingData: string;
  dataFileHint?: string;
}

export interface BibleLesson {
  id: string;
  timestamp: number;
  sourceBot: string;
  symbol: string;
  timeframe: MarketInterval | 'ALL';
  regime: MarketRegime | 'All Regimes';
  category: 'ENTRY' | 'EXIT' | 'FLIP' | 'VETO' | 'TRANSFER' | 'SECURITY' | 'RULE';
  outcome: 'WIN' | 'LOSS' | 'PROTECTED_WAIT' | 'CORE_RULE';
  title: string;
  detail: string;
  verified: boolean;
}

export interface CrossMarketTransferRule {
  id: string;
  sourceMarket: string;
  targetMarket: string;
  pattern: string;
  sourceBot: string;
  validationStatus: 'Testing' | 'Transfer Candidate' | 'Verified Baseline';
  transferConfidence: 'LOW' | 'MEDIUM' | 'HIGH';
  caveat: string;
}

export interface MarketProfileStat {
  symbol: string;
  timeframe: MarketInterval;
  totalResolved: number;
  wins: number;
  losses: number;
  winRatePct: number;
  flipsCount: number;
  avgPnlPct: number;
  targetGapNote: string;
}

export const KNOWLEDGE_BIBLE_STORAGE_KEY = 'jarvis_knowledge_bible_v1';

// Honest inventory of previous bots & systems (zero fabricated backtest claims!)
export const HISTORICAL_BOT_INVENTORY: HistoricalBotRecord[] = [
  {
    id: 'btc-safe-trader-v2',
    name: 'BTC Bot / btc-safe-trader-v2',
    specialty: 'Multi-market Discord scanner, Polymarket + Binance + Coinbase, shared knowledge service',
    markets: 'BTC, ETH, SOL, XRP, DOGE, BNB',
    timeframes: '5m & 15m',
    reportedClaim: 'Reported 78W/14L early; ~70% overall; ~71.4% snipes; ~74% BTC pre-migration (unverified).',
    verification: 'PENDING_RECOVERY',
    inheritedLesson: 'Separate initial calls vs snipes; keep per-asset stats; retrieve prior observations before entering.',
    missingData: 'Requires manual extraction/upload of btc_poly_v2.sqlite3 (~245 KB) to verify outcomes.',
    dataFileHint: 'btc_poly_v2.sqlite3',
  },
  {
    id: 'crypto-radar-btc',
    name: 'Crypto Radar BTC Live',
    specialty: 'Isolated BTC-focused real-time market monitoring',
    markets: 'BTC only',
    timeframes: 'Short-term live',
    reportedClaim: 'Separate system — must NOT be mixed with BTC Bot win rates.',
    verification: 'PENDING_RECOVERY',
    inheritedLesson: 'Keep BTC-only radar statistics isolated from multi-asset scanner statistics.',
    missingData: 'Original database and settled event logs not yet uploaded.',
  },
  {
    id: 'btc-live-dashboard',
    name: 'BTC Live Dashboard',
    specialty: '1-hour high/low range location, sampled Coinbase price candles, live chart feed',
    markets: 'BTC',
    timeframes: 'Sampled OHLC',
    reportedClaim: 'Live visual monitoring & range context.',
    verification: 'IMPLEMENTED_IN_CODE',
    inheritedLesson: 'Always distinguish sampled Coinbase candles from native exchange candles in data records.',
    missingData: 'Historical dashboard logs not attached.',
  },
  {
    id: 'kalshi-unified-radar',
    name: 'Kalshi Unified Radar',
    specialty: 'Contract discovery, settlement rules, Gold 5s/15s/30s multi-horizon 2-of-3 agreement',
    markets: 'BTC, ETH, Gold',
    timeframes: '15m & 5s/15s/30s',
    reportedClaim: 'Independent paper stats & contract-history-first entry gating.',
    verification: 'IMPLEMENTED_IN_CODE',
    inheritedLesson: 'Never assume spot moves authorize a contract entry blindly; check contract history & settlement rules.',
    missingData: 'Historical Kalshi Radar database not yet uploaded.',
  },
  {
    id: 'jarvis-obsidian',
    name: 'Jarvis Obsidian / Three-Brain Intelligence',
    specialty: 'Independent Order-Flow, Chart, and Contract brains with safety veto',
    markets: 'BTC, ETH, SOL, XRP, DOGE, BNB',
    timeframes: '5m & 15m',
    reportedClaim: 'Snipe gate: >=2 supporting brains, score >=78, flip risk <50, liquidity + safety gate.',
    verification: 'IMPLEMENTED_IN_CODE',
    inheritedLesson: 'Unavailable/stale feeds MUST abstain. Confidence score is NOT a calibrated win probability.',
    missingData: 'Earlier Jarvis knowledge service event store not yet attached.',
  },
  {
    id: 'kings-5-candle',
    name: "King's 5 Candle Method",
    specialty: 'Completed 5-candle price-action story: body, wicks, overlap, trapped traders, sweeps',
    markets: 'All 7 markets (BTC #1)',
    timeframes: '5m & 15m',
    reportedClaim: 'Independent witness & veto voice; earns weight only through verified outcomes.',
    verification: 'LIVE_VERIFIED',
    inheritedLesson: 'Score completed candle acceptance vs rejection independently before adding AI consensus.',
    missingData: 'Accumulating live paper outcomes in this app.',
  },
];

export const CORE_BIBLE_RULES: BibleLesson[] = [
  {
    id: 'rule-wall-persistence',
    timestamp: 1733900000000,
    sourceBot: 'Coinbase Independent Brain',
    symbol: 'ALL',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'VETO',
    outcome: 'CORE_RULE',
    title: 'Never buy on a resting wall alone',
    detail: 'Large bid/ask walls can spoof or pull instantly. Require aggressive trade flow AND order-book persistence before trusting depth.',
    verified: true,
  },
  {
    id: 'rule-contract-vs-spot',
    timestamp: 1733900001000,
    sourceBot: 'Polymarket Live Tape & Kalshi Radar',
    symbol: 'ALL',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'RULE',
    outcome: 'CORE_RULE',
    title: 'Crypto spot price is NOT the contract price',
    detail: 'Polymarket YES/NO and Kalshi strike contracts carry their own spread, liquidity, decay, and settlement timing. Evaluate both independently.',
    verified: true,
  },
  {
    id: 'rule-snipe-gate',
    timestamp: 1733900002000,
    sourceBot: 'Three-Brain Intelligence (three_brain_intelligence.py)',
    symbol: 'ALL',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'ENTRY',
    outcome: 'CORE_RULE',
    title: 'Strict Snipe Gate: >=78 score, <50 flip risk, >=2 brains',
    detail: 'High-conviction snipe calls require at least two agreeing independent brains, score >=78, flip risk <50, live contract liquidity, and zero safety vetoes.',
    verified: true,
  },
  {
    id: 'rule-calibration-honesty',
    timestamp: 1733900003000,
    sourceBot: 'Three-Brain Intelligence',
    symbol: 'ALL',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'RULE',
    outcome: 'CORE_RULE',
    title: 'Confidence % is NOT a calibrated win probability',
    detail: 'Treat 70–80% win rates as an out-of-sample goal to measure across n >= 100–200 trades per market after fees and slippage — never as a promise.',
    verified: true,
  },
  {
    id: 'rule-isolate-systems',
    timestamp: 1733900004000,
    sourceBot: 'Jarvis 3.0 Audit',
    symbol: 'BTC',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'RULE',
    outcome: 'CORE_RULE',
    title: 'Keep Crypto Radar, BTC Bot, 5m, and 15m strictly isolated',
    detail: 'Never pool unverified legacy claims or mix 5m and 15m results together. Track wins, losses, and flips immutably per market and timeframe.',
    verified: true,
  },
  {
    id: 'rule-gold-horizons',
    timestamp: 1733900005000,
    sourceBot: 'Kalshi Unified Radar',
    symbol: 'XAU',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'TRANSFER',
    outcome: 'CORE_RULE',
    title: 'Multi-horizon 2-of-3 agreement (5s / 15s / 30s)',
    detail: 'Kalshi Gold uses 5s, 15s, and 30s contract-momentum horizons requiring 2-of-3 agreement. Candidate transfer rule for BTC 5m/15m early coil detection.',
    verified: true,
  },
  {
    id: 'rule-security-rotate',
    timestamp: 1733900006000,
    sourceBot: 'Jarvis 3.0 Security Audit',
    symbol: 'ALL',
    timeframe: 'ALL',
    regime: 'All Regimes',
    category: 'SECURITY',
    outcome: 'CORE_RULE',
    title: 'Rotate exposed credentials & keep secrets out of AI',
    detail: 'Never upload .env files, database passwords, or private API keys into the Knowledge Bible or send them to any AI model.',
    verified: true,
  },
];

export const CROSS_MARKET_TRANSFERS: CrossMarketTransferRule[] = [
  {
    id: 'xfer-btc-eth-5c',
    sourceMarket: 'BTC',
    targetMarket: 'ETH',
    pattern: "King's 5-Candle Sweep + Reclaim",
    sourceBot: "King's 5 Candle + BTC Bot",
    validationStatus: 'Transfer Candidate',
    transferConfidence: 'MEDIUM',
    caveat: 'ETH wicks deeper than BTC; confirm with Coinbase trade flow before entry.',
  },
  {
    id: 'xfer-btc-sol-coil',
    sourceMarket: 'BTC',
    targetMarket: 'SOL',
    pattern: 'Inhale Volatility Coil Breakout',
    sourceBot: 'Market Breathing Radar',
    validationStatus: 'Testing',
    transferConfidence: 'LOW',
    caveat: 'SOL carries sharper fakeout risk — use wider stop verification and lower size.',
  },
  {
    id: 'xfer-kalshi-gold-btc',
    sourceMarket: 'GOLD',
    targetMarket: 'BTC',
    pattern: 'Multi-Horizon 2-of-3 Contract Momentum',
    sourceBot: 'Kalshi Unified Radar',
    validationStatus: 'Transfer Candidate',
    transferConfidence: 'MEDIUM',
    caveat: 'Adapted from 5s/15s/30s Gold contracts; validate separately on BTC 15m strike rounds.',
  },
  {
    id: 'xfer-btc-alts-veto',
    sourceMarket: 'BTC',
    targetMarket: 'XRP / DOGE / BNB / HYPE',
    pattern: 'BTC Anchor Liquidity & Rug Stand-Down',
    sourceBot: 'BTC Bot + Chief Justice',
    validationStatus: 'Verified Baseline',
    transferConfidence: 'HIGH',
    caveat: 'Do not fight a BTC flush when trading altcoin rounds; HYPE abstains on Coinbase brain.',
  },
];

export function loadBibleLessons(): BibleLesson[] {
  try {
    const raw = localStorage.getItem(KNOWLEDGE_BIBLE_STORAGE_KEY);
    if (!raw) return [...CORE_BIBLE_RULES];
    const parsed = JSON.parse(raw) as BibleLesson[];
    if (!Array.isArray(parsed)) return [...CORE_BIBLE_RULES];
    const existingIds = new Set(parsed.map((l) => l.id));
    const missingCore = CORE_BIBLE_RULES.filter((r) => !existingIds.has(r.id));
    return [...parsed, ...missingCore];
  } catch {
    return [...CORE_BIBLE_RULES];
  }
}

export function saveBibleLessons(lessons: BibleLesson[]): void {
  try {
    localStorage.setItem(KNOWLEDGE_BIBLE_STORAGE_KEY, JSON.stringify(lessons.slice(0, 250)));
  } catch {
    // Ignore storage quota issues
  }
}

export function createLessonFromTrade(trade: PaperTrade, reason: 'TP' | 'SL' | 'MANUAL' | 'FLIP'): BibleLesson {
  const won = trade.pnlUsd > 0;
  return {
    id: `lesson-${trade.id}-${reason}`,
    timestamp: Date.now(),
    sourceBot: 'Jarvis Enterprises 3.0',
    symbol: trade.symbol,
    timeframe: trade.timeframe,
    regime: trade.marketRegime,
    category: reason === 'FLIP' ? 'FLIP' : 'EXIT',
    outcome: won ? 'WIN' : 'LOSS',
    title:
      reason === 'FLIP'
        ? `${trade.symbol} ${trade.timeframe} thesis flipped (${trade.pnlPct >= 0 ? '+' : ''}${trade.pnlPct.toFixed(2)}% orig)`
        : `${trade.symbol} ${trade.timeframe} ${trade.direction} ${won ? 'WIN' : 'LOSS'} (${trade.pnlPct >= 0 ? '+' : ''}${trade.pnlPct.toFixed(2)}%)`,
    detail: `${trade.postTradeAudit} Strategy: ${trade.strategy}. Regime: ${trade.marketRegime}.`,
    verified: true,
  };
}

export function computeMarketProfiles(trades5m: PaperTrade[], trades15m: PaperTrade[]): MarketProfileStat[] {
  const out: MarketProfileStat[] = [];
  for (const m of TRACKED_MARKETS) {
    for (const [tf, list] of [
      ['5m', trades5m],
      ['15m', trades15m],
    ] as Array<[MarketInterval, PaperTrade[]]>) {
      const closed = list.filter((t) => t.symbol === m.symbol && t.status !== 'OPEN');
      if (closed.length === 0 && m.symbol !== 'BTC') continue;
      const wins = closed.filter((t) => t.pnlUsd > 0).length;
      const losses = closed.filter((t) => t.pnlUsd <= 0).length;
      const flipsCount = closed.filter((t) => t.status === 'FLIPPED').length;
      const winRatePct = closed.length > 0 ? (wins / closed.length) * 100 : 0;
      const avgPnlPct =
        closed.length > 0
          ? closed.reduce((s, t) => s + t.pnlPct, 0) / closed.length
          : 0;
      const targetGapNote =
        closed.length < 100
          ? `Needs ${100 - closed.length} more trades for preliminary benchmark`
          : winRatePct >= 70
          ? 'Meets 70%+ target (out-of-sample check ongoing)'
          : `${(70 - winRatePct).toFixed(1)} pts below 70% target`;

      out.push({
        symbol: m.symbol,
        timeframe: tf,
        totalResolved: closed.length,
        wins,
        losses,
        winRatePct,
        flipsCount,
        avgPnlPct,
        targetGapNote,
      });
    }
  }
  return out;
}
