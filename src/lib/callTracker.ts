import {
  AccuracySummary,
  CallCategory,
  CategoryAccuracyStats,
  TrackedCallEntry,
} from '../types/jarvis';
import { wilsonInterval } from './marketEngine';

export const CALL_CATEGORIES: CallCategory[] = [
  'SNIPE',
  'WHALE',
  'LIQUIDITY_SWEEP',
  'SCALP',
  'INITIAL_CALL',
];

export const CALL_CATEGORY_META: Record<
  CallCategory,
  {
    label: string;
    shortLabel: string;
    accentHex: string;
    description: string;
  }
> = {
  SNIPE: {
    label: 'Snipe Calls',
    shortLabel: 'SNIPE',
    accentHex: '#00D4FF',
    description: 'High-conviction 6-Brain Courtroom & King’s 5C breakout triggers.',
  },
  WHALE: {
    label: 'Whale Calls',
    shortLabel: 'WHALE',
    accentHex: '#B388FF',
    description: 'Large resting bid/ask walls and confirmed aggressive tape accumulation.',
  },
  LIQUIDITY_SWEEP: {
    label: 'Liquidity Sweeps',
    shortLabel: 'SWEEP',
    accentHex: '#FFB800',
    description: 'Stop-run wicks piercing prior highs or lows followed by swift rejection.',
  },
  SCALP: {
    label: 'Scalp Calls',
    shortLabel: 'SCALP',
    accentHex: '#00F090',
    description: 'Fast base-hit setups calibrated to tight stop and target thresholds.',
  },
  INITIAL_CALL: {
    label: 'Initial Calls',
    shortLabel: 'INITIAL',
    accentHex: '#FF5C77',
    description: 'Intentional directional UP/DOWN initial leans issued without passive WAIT.',
  },
};

function computeStatsForList(list: TrackedCallEntry[]) {
  const open = list.filter((c) => c.outcome === 'OPEN').length;
  const wins = list.filter((c) => c.outcome === 'WIN').length;
  const losses = list.filter((c) => c.outcome === 'LOSS').length;
  const voids = list.filter((c) => c.outcome === 'VOID').length;
  const resolved = wins + losses;
  const accuracyPct = resolved > 0 ? (wins / resolved) * 100 : 0;
  const ci = wilsonInterval(wins, resolved);
  const pnlItems = list.filter(
    (c) => (c.outcome === 'WIN' || c.outcome === 'LOSS') && typeof c.pnlPct === 'number'
  );
  const avgPnlPct =
    pnlItems.length > 0
      ? pnlItems.reduce((sum, c) => sum + (c.pnlPct ?? 0), 0) / pnlItems.length
      : 0;

  return {
    total: list.length,
    open,
    resolved,
    wins,
    losses,
    voids,
    accuracyPct: Number(accuracyPct.toFixed(1)),
    avgPnlPct: Number(avgPnlPct.toFixed(2)),
    ciLowPct: Number(ci.lowPct.toFixed(1)),
    ciHighPct: Number(ci.highPct.toFixed(1)),
  };
}

export function computeAccuracySummary(calls: TrackedCallEntry[]): AccuracySummary {
  const overall = computeStatsForList(calls);
  const byCategory = {} as Record<CallCategory, CategoryAccuracyStats>;

  for (const cat of CALL_CATEGORIES) {
    const filtered = calls.filter((c) => c.category === cat);
    byCategory[cat] = {
      category: cat,
      ...computeStatsForList(filtered),
    };
  }

  return {
    ...overall,
    byCategory,
  };
}

export function computeCallPnlPct(
  direction: 'BUY' | 'SELL',
  entryPrice: number,
  exitPrice: number
): number {
  if (!Number.isFinite(entryPrice) || entryPrice <= 0 || !Number.isFinite(exitPrice)) return 0;
  const move = ((exitPrice - entryPrice) / entryPrice) * 100 * (direction === 'BUY' ? 1 : -1);
  return Number(move.toFixed(2));
}
