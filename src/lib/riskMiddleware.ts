import {
  AnomalyAlert,
  BotConfig,
  ConsensusEvaluation,
  InitialCallMeterState,
  KingsFiveCandleAnalysis,
  MarketInterval,
  MarketPrice,
  PredictionMarketRow,
  RiskTier,
  SetupRiskScore,
  StrategyFilterTag,
  StrategySetupCandidate,
  UserPreferenceProfile,
} from '../types/jarvis';

export const RISK_TIER_PRESETS: Record<
  RiskTier,
  {
    label: string;
    accentHex: string;
    description: string;
    minConfidencePct: number;
    minTargetPct: number;
    maxStopPct: number;
    minRiskReward: number;
    minCompositeScore: number;
    stakeMultiplier: number;
  }
> = {
  SAFE: {
    label: 'Low Risk / Low Reward',
    accentHex: '#00F090',
    description: 'Capital preservation first. Tighter stops, higher confidence floor, and strict R:R gating.',
    minConfidencePct: 72,
    minTargetPct: 1.2,
    maxStopPct: 1.0,
    minRiskReward: 1.8,
    minCompositeScore: 72,
    stakeMultiplier: 0.65,
  },
  MODERATE: {
    label: 'Moderate',
    accentHex: '#00D4FF',
    description: 'Balanced 6-Brain execution across confirmed Snipes, verified Flips, and disciplined Scalps.',
    minConfidencePct: 58,
    minTargetPct: 0.9,
    maxStopPct: 1.5,
    minRiskReward: 1.4,
    minCompositeScore: 60,
    stakeMultiplier: 1.0,
  },
  RISKY: {
    label: 'High Risk / High Reward',
    accentHex: '#FFB800',
    description: 'Aggressive early-coil and momentum participation with wider stop tolerance.',
    minConfidencePct: 44,
    minTargetPct: 0.6,
    maxStopPct: 2.6,
    minRiskReward: 1.1,
    minCompositeScore: 45,
    stakeMultiplier: 1.35,
  },
};

export function applyRiskTierPreset(
  prev: UserPreferenceProfile,
  tier: RiskTier
): UserPreferenceProfile {
  const preset = RISK_TIER_PRESETS[tier];
  return {
    ...prev,
    riskTier: tier,
    minConfidencePct: preset.minConfidencePct,
    minTargetPct: preset.minTargetPct,
    maxStopPct: preset.maxStopPct,
    minRiskReward: preset.minRiskReward,
    minCompositeScore: preset.minCompositeScore,
  };
}

/**
 * Preference-aware middleware scorer.
 * Evaluates every setup on profit target %, stop-loss distance %, R:R, and win-rate confidence %
 * before any signal is allowed into the Live Trader Arena execution loop.
 */
export function scoreSetupWithPreferences(
  input: {
    symbol: string;
    timeframe: MarketInterval;
    strategy: StrategyFilterTag;
    targetPct: number;
    stopPct: number;
    confidencePct: number;
    flipRiskPct?: number;
  },
  profile: UserPreferenceProfile
): SetupRiskScore {
  const reasons: string[] = [];
  const safeStop = Math.max(0.1, input.stopPct);
  const safeTarget = Math.max(0.05, input.targetPct);
  const rr = safeTarget / safeStop;
  const flipPenalty = typeof input.flipRiskPct === 'number' ? Math.max(0, (input.flipRiskPct - 45) * 0.45) : 0;

  // Component scores (0–100)
  const targetScore = Math.max(0, Math.min(100, (safeTarget / Math.max(0.8, profile.minTargetPct * 1.4)) * 100));
  const stopRatio = safeStop / Math.max(0.4, profile.maxStopPct);
  const stopScore = Math.max(0, Math.min(100, stopRatio <= 1 ? 100 - stopRatio * 22 : Math.max(0, 78 - (stopRatio - 1) * 90)));
  const confidenceScore = Math.max(0, Math.min(100, input.confidencePct));
  const riskRewardScore = Math.max(0, Math.min(100, (rr / Math.max(1.2, profile.minRiskReward * 1.35)) * 100));

  // Weighted composite score modulated by user's selected Risk Tier
  const weights =
    profile.riskTier === 'SAFE'
      ? { target: 0.16, stop: 0.30, conf: 0.34, rr: 0.20 }
      : profile.riskTier === 'RISKY'
      ? { target: 0.34, stop: 0.14, conf: 0.28, rr: 0.24 }
      : { target: 0.24, stop: 0.22, conf: 0.32, rr: 0.22 };

  const rawComposite =
    targetScore * weights.target +
    stopScore * weights.stop +
    confidenceScore * weights.conf +
    riskRewardScore * weights.rr -
    flipPenalty;
  const compositeScore = Math.max(0, Math.min(100, Math.round(rawComposite)));

  // Middleware filter gates
  let gateBlocked = false;
  if (!profile.allowedAssets.includes(input.symbol)) {
    gateBlocked = true;
    reasons.push(`${input.symbol} excluded by asset filter`);
  }
  if (!profile.allowedStrategies.includes(input.strategy)) {
    gateBlocked = true;
    reasons.push(`${input.strategy} excluded by strategy filter`);
  }
  if (!profile.allowedTimeframes.includes(input.timeframe)) {
    gateBlocked = true;
    reasons.push(`${input.timeframe} excluded by timeframe filter`);
  }
  if (input.confidencePct < profile.minConfidencePct) {
    gateBlocked = true;
    reasons.push(`Confidence ${input.confidencePct}% below ${profile.minConfidencePct}% floor`);
  }
  if (safeTarget < profile.minTargetPct) {
    gateBlocked = true;
    reasons.push(`Target ${safeTarget.toFixed(2)}% below ${profile.minTargetPct.toFixed(2)}% floor`);
  }
  if (safeStop > profile.maxStopPct) {
    gateBlocked = true;
    reasons.push(`Stop ${safeStop.toFixed(2)}% exceeds ${profile.maxStopPct.toFixed(2)}% cap`);
  }
  if (rr < profile.minRiskReward) {
    gateBlocked = true;
    reasons.push(`R:R ${rr.toFixed(2)}x below ${profile.minRiskReward.toFixed(2)}x minimum`);
  }
  if (compositeScore < profile.minCompositeScore) {
    gateBlocked = true;
    reasons.push(`Score ${compositeScore} below ${profile.minCompositeScore} threshold`);
  }

  const passed = !gateBlocked;
  if (passed) {
    reasons.push(`Cleared ${RISK_TIER_PRESETS[profile.riskTier].label} middleware (${rr.toFixed(2)}R · ${input.confidencePct}% conf)`);
  }

  const grade: SetupRiskScore['grade'] = !passed
    ? 'SKIP'
    : compositeScore >= 84
    ? 'A+'
    : compositeScore >= 74
    ? 'A'
    : compositeScore >= 62
    ? 'B'
    : 'C';

  const tierFit: RiskTier =
    safeStop <= 1.0 && input.confidencePct >= 72 && rr >= 1.8
      ? 'SAFE'
      : safeStop <= 1.6 && input.confidencePct >= 56
      ? 'MODERATE'
      : 'RISKY';

  return {
    compositeScore,
    grade,
    tierFit,
    passed,
    recommendedStakeMultiplier: RISK_TIER_PRESETS[profile.riskTier].stakeMultiplier,
    breakdown: {
      targetScore: Math.round(targetScore),
      stopScore: Math.round(stopScore),
      confidenceScore: Math.round(confidenceScore),
      riskRewardScore: Math.round(riskRewardScore),
    },
    reasons,
  };
}

/**
 * Computes normalized Buy / Sell / Hold probability meter percentages summing to 100%.
 */
export function computeInitialCallMeter(
  consensus: ConsensusEvaluation,
  kings: KingsFiveCandleAnalysis,
  anomalies: AnomalyAlert[]
): InitialCallMeterState {
  const hasSweepHigh = anomalies.some((a) => a.type === 'SWEEP_HIGH');
  const hasSweepLow = anomalies.some((a) => a.type === 'SWEEP_LOW');

  let buyRaw = Math.max(4, consensus.bullStrengthPct * 0.72);
  let sellRaw = Math.max(4, consensus.bearStrengthPct * 0.72);
  let holdRaw = Math.max(10, (100 - consensus.confidencePct) * 0.85 + consensus.vetoCount * 16);

  if (kings.call === 'BUY') buyRaw += 18;
  else if (kings.call === 'SELL') sellRaw += 18;
  else holdRaw += 12;

  if (consensus.breathing.earlyMoveBias === 'UP') buyRaw += 8;
  else if (consensus.breathing.earlyMoveBias === 'DOWN') sellRaw += 8;

  if (hasSweepLow) buyRaw += 9;
  if (hasSweepHigh) sellRaw += 9;

  if (consensus.finalCall === 'BUY') buyRaw += 14;
  else if (consensus.finalCall === 'SELL') sellRaw += 14;
  else holdRaw += 14;

  const total = buyRaw + sellRaw + holdRaw;
  const buyPct = Math.round((buyRaw / total) * 100);
  const sellPct = Math.round((sellRaw / total) * 100);
  const holdPct = Math.max(0, 100 - buyPct - sellPct);

  const verdict: InitialCallMeterState['verdict'] =
    buyPct >= sellPct + 10 && buyPct >= holdPct
      ? 'BUY'
      : sellPct >= buyPct + 10 && sellPct >= holdPct
      ? 'SELL'
      : 'HOLD';

  const top = Math.max(buyPct, sellPct, holdPct);
  const strengthLabel =
    top >= 60 ? 'Strong Lean' : top >= 45 ? 'Developing Edge' : 'Balanced / Contested';

  // Intentional Initial Call: NEVER outputs passive WAIT — always UP or DOWN lean
  let intentionalDirection: 'UP' | 'DOWN' =
    buyPct > sellPct
      ? 'UP'
      : sellPct > buyPct
      ? 'DOWN'
      : kings.netReturnPct > 0
      ? 'UP'
      : kings.netReturnPct < 0
      ? 'DOWN'
      : consensus.breathing.earlyMoveBias === 'DOWN'
      ? 'DOWN'
      : 'UP';

  const convictionGap = Math.abs(buyPct - sellPct);
  const convictionLabel =
    convictionGap >= 24
      ? 'High-Conviction'
      : convictionGap >= 10
      ? 'Moderate Lean'
      : 'Low-Conviction Edge';

  // Probability breakdown gauges for Snipes, Flips, Full Flips, and Scalps
  const snipePct = Math.max(
    8,
    Math.min(
      95,
      Math.round(
        consensus.confidencePct * 0.65 +
          (consensus.snipeGatePassed ? 24 : 0) +
          (consensus.breathing.phase === 'INHALE_COIL' ? 8 : 0) -
          consensus.flipRiskPct * 0.18
      )
    )
  );
  const flipPct = Math.max(
    6,
    Math.min(
      92,
      Math.round(
        consensus.flipRiskPct * 0.72 +
          (hasSweepHigh || hasSweepLow ? 16 : 0) +
          (consensus.vetoCount > 0 ? 8 : 0)
      )
    )
  );
  const fullFlipPct = Math.max(
    4,
    Math.min(
      88,
      Math.round(
        (consensus.flipRiskPct >= 58 ? consensus.flipRiskPct * 0.78 : consensus.flipRiskPct * 0.42) +
          (kings.trappedSide !== 'None' ? 18 : 0) +
          (hasSweepHigh && hasSweepLow ? 10 : 0)
      )
    )
  );
  const scalpPct = Math.max(
    18,
    Math.min(
      96,
      Math.round(
        48 +
          Math.min(28, kings.volumeExpansion * 14) -
          Math.min(24, kings.overlapRatio * 26)
      )
    )
  );

  return {
    buyPct,
    sellPct,
    holdPct,
    verdict,
    intentionalDirection,
    convictionLabel,
    strengthLabel,
    snipePct,
    flipPct,
    fullFlipPct,
    scalpPct,
  };
}

export interface ScanRowLike {
  symbol: string;
  price: number;
  netReturnPct: number;
  volumeExpansion: number;
  overlapRatio: number;
  call: 'BUY' | 'SELL' | 'WAIT';
  score: number;
  reason: string;
}

/**
 * Generates preference-scored 5m & 15m strategy setup candidates (SNIPE, FLIP, SCALP)
 * from live multi-market scans and active courtroom telemetry.
 */
export function buildStrategyMatrix(params: {
  scan5m: ScanRowLike[];
  scan15m: ScanRowLike[];
  pred5m: PredictionMarketRow[];
  pred15m: PredictionMarketRow[];
  prices: Record<string, MarketPrice>;
  activeSymbol: string;
  consensus: ConsensusEvaluation;
  botConfig: BotConfig;
  profile: UserPreferenceProfile;
}): StrategySetupCandidate[] {
  const { scan5m, scan15m, pred5m, pred15m, prices, activeSymbol, consensus, botConfig, profile } = params;
  const candidates: StrategySetupCandidate[] = [];

  const appendForTimeframe = (
    tf: MarketInterval,
    rows: ScanRowLike[],
    preds: PredictionMarketRow[]
  ) => {
    const sourceRows = rows.length > 0 ? rows : [];
    for (const r of sourceRows) {
      const px = r.price > 0 ? r.price : prices[r.symbol]?.price ?? 0;
      if (px <= 0) continue;

      const pred = preds.find((p) => p.symbol === r.symbol);
      const polyUp = pred?.polymarket?.upPct;
      const isActive = r.symbol === activeSymbol;
      const absMove = Math.abs(r.netReturnPct);
      const baseConf = isActive
        ? consensus.confidencePct
        : Math.max(36, Math.min(92, Math.round(r.score * 0.92)));
      const flipRisk = isActive
        ? consensus.flipRiskPct
        : Math.max(15, Math.min(88, Math.round(r.overlapRatio * 72 + (r.call === 'WAIT' ? 20 : 0))));

      const leanDir: 'BUY' | 'SELL' =
        r.call !== 'WAIT'
          ? r.call
          : r.netReturnPct >= 0
          ? 'BUY'
          : 'SELL';

      // Determine candidate strategy classifications cleanly
      const strategySpecs: Array<{
        strategy: StrategyFilterTag;
        dir: 'BUY' | 'SELL';
        targetPct: number;
        stopPct: number;
        confAdj: number;
        headline: string;
        reason: string;
      }> = [
        {
          strategy: 'SNIPE',
          dir: leanDir,
          targetPct: Number((Math.max(1.25, botConfig.stopLossPct * botConfig.takeProfitRR)).toFixed(2)),
          stopPct: Number(Math.max(0.65, Math.min(1.4, botConfig.stopLossPct)).toFixed(2)),
          confAdj: r.volumeExpansion >= 1.05 && r.overlapRatio < 0.55 ? 8 : -6,
          headline: `${r.symbol} ${tf} Snipe ${leanDir}`,
          reason: `${r.reason}${typeof polyUp === 'number' ? ` · Poly ${polyUp.toFixed(0)}% UP` : ''}`,
        },
        {
          strategy: 'SCALP',
          dir: leanDir,
          targetPct: Number((Math.max(0.75, 0.8 + absMove * 0.35)).toFixed(2)),
          stopPct: Number((Math.max(0.5, Math.min(1.2, botConfig.stopLossPct * 0.8))).toFixed(2)),
          confAdj: r.call !== 'WAIT' ? 4 : -2,
          headline: `${r.symbol} ${tf} Scalp ${leanDir}`,
          reason: `Fast base-hit target (${r.volumeExpansion.toFixed(2)}x vol, ${(r.overlapRatio * 100).toFixed(0)}% overlap).`,
        },
        {
          strategy: 'FLIP',
          dir: leanDir === 'BUY' ? 'SELL' : 'BUY',
          targetPct: Number((Math.max(1.1, 1.15 + absMove * 0.25)).toFixed(2)),
          stopPct: Number((Math.max(0.75, Math.min(1.6, botConfig.stopLossPct * 1.1))).toFixed(2)),
          confAdj: flipRisk >= 52 ? 10 : -14,
          headline: `${r.symbol} ${tf} Reversal Flip ${leanDir === 'BUY' ? 'SELL' : 'BUY'}`,
          reason: flipRisk >= 52
            ? `Elevated reversal pressure (${flipRisk}% flip risk) favors counter-move.`
            : `Low reversal pressure (${flipRisk}% flip risk) — hold primary trend.`,
        },
      ];

      for (const spec of strategySpecs) {
        const confidencePct = Math.max(12, Math.min(94, baseConf + spec.confAdj));
        const evaluation = scoreSetupWithPreferences(
          {
            symbol: r.symbol,
            timeframe: tf,
            strategy: spec.strategy,
            targetPct: spec.targetPct,
            stopPct: spec.stopPct,
            confidencePct,
            flipRiskPct: flipRisk,
          },
          profile
        );

        candidates.push({
          id: `${r.symbol}-${tf}-${spec.strategy}`,
          symbol: r.symbol,
          timeframe: tf,
          strategy: spec.strategy,
          direction: spec.dir,
          price: px,
          targetPct: spec.targetPct,
          stopPct: spec.stopPct,
          riskReward: Number((spec.targetPct / Math.max(0.1, spec.stopPct)).toFixed(2)),
          confidencePct,
          flipRiskPct: flipRisk,
          headline: spec.headline,
          reason: spec.reason,
          evaluation,
        });
      }
    }
  };

  appendForTimeframe('5m', scan5m, pred5m);
  appendForTimeframe('15m', scan15m, pred15m);

  // Fallback for active market if scans are still warming up
  if (candidates.length === 0 && prices[activeSymbol]?.price > 0) {
    const px = prices[activeSymbol].price;
    for (const tf of ['5m', '15m'] as MarketInterval[]) {
      for (const strategy of ['SNIPE', 'SCALP', 'FLIP'] as StrategyFilterTag[]) {
        const dir: 'BUY' | 'SELL' =
          strategy === 'FLIP'
            ? consensus.finalCall === 'BUY'
              ? 'SELL'
              : 'BUY'
            : consensus.finalCall === 'SELL'
            ? 'SELL'
            : 'BUY';
        const targetPct = strategy === 'SCALP' ? 0.9 : strategy === 'SNIPE' ? 1.9 : 1.35;
        const stopPct = strategy === 'SCALP' ? 0.65 : strategy === 'SNIPE' ? 0.95 : 1.05;
        const evaluation = scoreSetupWithPreferences(
          {
            symbol: activeSymbol,
            timeframe: tf,
            strategy,
            targetPct,
            stopPct,
            confidencePct: consensus.confidencePct,
            flipRiskPct: consensus.flipRiskPct,
          },
          profile
        );
        candidates.push({
          id: `${activeSymbol}-${tf}-${strategy}`,
          symbol: activeSymbol,
          timeframe: tf,
          strategy,
          direction: dir,
          price: px,
          targetPct,
          stopPct,
          riskReward: Number((targetPct / stopPct).toFixed(2)),
          confidencePct: consensus.confidencePct,
          flipRiskPct: consensus.flipRiskPct,
          headline: `${activeSymbol} ${tf} ${strategy} ${dir}`,
          reason: consensus.vetoSummary,
          evaluation,
        });
      }
    }
  }

  return candidates.sort((a, b) => {
    if (a.evaluation.passed !== b.evaluation.passed) return a.evaluation.passed ? -1 : 1;
    return b.evaluation.compositeScore - a.evaluation.compositeScore;
  });
}
