import type { AdaptiveRiskTunerState, RiskTier } from '../types/jarvis';

export function createInitialAdaptiveTuner(): AdaptiveRiskTunerState {
  const now = Date.now();
  return {
    epoch: 1,
    stressTestEnabled: false,
    totalAdapted: 0,
    lastDirectiveLabel: 'ACTIVE · MICRO-SCALP READY',
    tiers: {
      SAFE: {
        tier: 'SAFE',
        wins: 0,
        losses: 0,
        netPnlPct: 0,
        minConfidencePct: 64,
        tpMultiplier: 1.6,
        slMultiplier: 0.9,
        volatilityCeilingPct: 1.8,
        lastTunedAt: now,
      },
      MODERATE: {
        tier: 'MODERATE',
        wins: 0,
        losses: 0,
        netPnlPct: 0,
        minConfidencePct: 54,
        tpMultiplier: 2.2,
        slMultiplier: 1.2,
        volatilityCeilingPct: 2.8,
        lastTunedAt: now,
      },
      RISKY: {
        tier: 'RISKY',
        wins: 0,
        losses: 0,
        netPnlPct: 0,
        minConfidencePct: 42,
        tpMultiplier: 3.1,
        slMultiplier: 1.6,
        volatilityCeilingPct: 4.5,
        lastTunedAt: now,
      },
    },
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Self-optimizing tuner: logs every outcome by risk tier and dynamically adjusts
 * entry confidence floor, TP/SL multipliers, and volatility adaptation thresholds.
 */
export function adaptRiskTierThresholds(
  state: AdaptiveRiskTunerState,
  tier: RiskTier,
  outcome: 'WIN' | 'LOSS',
  pnlPct: number,
  volatilityPct: number
): AdaptiveRiskTunerState {
  const cur = state.tiers[tier];
  const isWin = outcome === 'WIN';
  const nextWins = cur.wins + (isWin ? 1 : 0);
  const nextLosses = cur.losses + (isWin ? 0 : 1);
  const volShock = volatilityPct > cur.volatilityCeilingPct;

  // On win: slightly relax threshold to capture similar windows; on loss: tighten
  // In Stress-Test mode, volatility shocks are actively harvested as learning steps
  const confStep = isWin ? -1.2 : volShock ? 2.4 : 1.5;
  const tpStep = isWin ? 0.08 : -0.06;
  const slStep = isWin ? 0.02 : -0.05;

  const updatedTier = {
    ...cur,
    wins: nextWins,
    losses: nextLosses,
    netPnlPct: Number((cur.netPnlPct + pnlPct).toFixed(3)),
    minConfidencePct: Math.round(clamp(cur.minConfidencePct + confStep, 35, 86)),
    tpMultiplier: Number(clamp(cur.tpMultiplier + tpStep, 1.1, 4.5).toFixed(2)),
    slMultiplier: Number(clamp(cur.slMultiplier + slStep, 0.5, 2.4).toFixed(2)),
    volatilityCeilingPct: Number(
      clamp(cur.volatilityCeilingPct + (volShock && isWin ? 0.25 : volShock ? -0.1 : 0), 1.0, 6.0).toFixed(2)
    ),
    lastTunedAt: Date.now(),
  };

  return {
    ...state,
    epoch: state.epoch + 1,
    totalAdapted: state.totalAdapted + 1,
    lastDirectiveLabel: isWin
      ? `${tier} WIN · THRESHOLD TUNED (${updatedTier.minConfidencePct}%)`
      : `${tier} LOSS · RISK TIGHTENED (${updatedTier.minConfidencePct}%)`,
    tiers: {
      ...state.tiers,
      [tier]: updatedTier,
    },
  };
}

export interface ActiveDirective {
  mode: 'SNIPE' | 'MICRO_SCALP' | 'INITIAL_CALL' | 'STRESS_ADAPT';
  direction: 'UP' | 'DOWN';
  label: string;
  reason: string;
  accentHex: string;
}

/**
 * Strictly eliminates passive WAIT states: always evaluates live market data into an
 * actionable micro-scalp, snipe, initial call, or stress-test adaptation directive.
 */
export function resolveActiveDirective(params: {
  confidencePct: number;
  volatilityPct: number;
  bias: 'UP' | 'DOWN';
  snipeGatePassed: boolean;
  tier: RiskTier;
  tuner: AdaptiveRiskTunerState;
}): ActiveDirective {
  const { confidencePct, volatilityPct, bias, snipeGatePassed, tier, tuner } = params;
  const metrics = tuner.tiers[tier];
  const highVol = volatilityPct >= metrics.volatilityCeilingPct;

  if (snipeGatePassed && confidencePct >= metrics.minConfidencePct) {
    return {
      mode: 'SNIPE',
      direction: bias,
      label: `SNIPE ${bias}`,
      reason: `High-probability window cleared ${tier} tuned threshold (${metrics.minConfidencePct}%).`,
      accentHex: '#00F090',
    };
  }

  if (highVol && tuner.stressTestEnabled) {
    return {
      mode: 'STRESS_ADAPT',
      direction: bias,
      label: `STRESS-TEST ${bias}`,
      reason: `Choppy volatility (${volatilityPct.toFixed(2)}%) active as live training data for ${tier} tier.`,
      accentHex: '#FF2A4D',
    };
  }

  if (highVol) {
    return {
      mode: 'MICRO_SCALP',
      direction: bias,
      label: `MICRO-SCALP ${bias}`,
      reason: `Elevated volatility (${volatilityPct.toFixed(2)}%) — tighter TP/SL micro-scalp replacing passive wait.`,
      accentHex: '#FFB800',
    };
  }

  return {
    mode: 'INITIAL_CALL',
    direction: bias,
    label: `INITIAL ${bias}`,
    reason: `Active directional lean matched to ${tier} tier (${metrics.minConfidencePct}% tuned floor).`,
    accentHex: '#00D4FF',
  };
}
