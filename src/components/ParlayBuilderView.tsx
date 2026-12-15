import React, { useMemo, useState } from 'react';
import {
  Award,
  Brain,
  CheckCircle2,
  Copy,
  Flame,
  Gift,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AdaptiveRiskTunerState,
  ArcadeProfileState,
  ExecutionMode,
  MarketInterval,
  MarketPrice,
  ParlayBrainState,
  ParlayLeg,
  ParlaySlip,
  RiskTier,
  TRACKED_MARKETS,
} from '../types/jarvis';
import {
  BADGE_DEFS,
  PARLAY_FACTORS,
  PARLAY_FACTOR_META,
  buildParlaySlip,
  computeArcadeRank,
  computeLiveParlayMark,
  formatParlayShareCard,
  scoreParlayCandidates,
} from '../lib/parlayEngine';
import type { ScanRowLike } from '../lib/riskMiddleware';
import { formatPriceRaw } from '../lib/marketEngine';

interface ParlayBuilderViewProps {
  prices: Record<string, MarketPrice>;
  scan5m: ScanRowLike[];
  scan15m: ScanRowLike[];
  bookImbalance?: number;
  executionMode: ExecutionMode;
  onChangeExecutionMode: (mode: ExecutionMode) => void;
  brain: ParlayBrainState;
  adaptiveTuner: AdaptiveRiskTunerState;
  onToggleStressTest: () => void;
  slips: ParlaySlip[];
  arcade: ArcadeProfileState;
  onPlaceSlip: (slip: ParlaySlip) => void;
  onResolveSlip: (slipId: string, outcome: 'WIN' | 'LOSS' | 'VOID') => void;
  onCashoutSlip: (slipId: string, cashoutCoins: number) => void;
  onDeleteSlip: (slipId: string) => void;
  onResetBrain: () => void;
  onClaimDaily: () => void;
  onNotify: (msg: string, sev?: 'info' | 'warning' | 'success') => void;
  pendingExternalLeg?: { symbol: string; direction: 'UP' | 'DOWN'; timeframe: MarketInterval; key: number } | null;
}

export const ParlayBuilderView: React.FC<ParlayBuilderViewProps> = ({
  prices,
  scan5m,
  scan15m,
  bookImbalance,
  executionMode,
  onChangeExecutionMode,
  brain,
  adaptiveTuner,
  onToggleStressTest,
  slips,
  arcade,
  onPlaceSlip,
  onResolveSlip,
  onCashoutSlip,
  onDeleteSlip,
  onResetBrain,
  onClaimDaily,
  onNotify,
  pendingExternalLeg,
}) => {
  // Safety-first defaults: high probability threshold, opt-in edge boosters OFF
  const [minLegProb, setMinLegProb] = useState(72);
  const [maxLegs, setMaxLegs] = useState(3);
  const [includeBoosters, setIncludeBoosters] = useState(false);
  const [stakeCoins, setStakeCoins] = useState(100);
  const [directSymbol, setDirectSymbol] = useState('BTC');
  const [directTf, setDirectTf] = useState<MarketInterval>('5m');
  const [draftLegs, setDraftLegs] = useState<Array<Omit<ParlayLeg, 'id' | 'exitPrice' | 'status'>>>([]);
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);
  const [lastExtKey, setLastExtKey] = useState<number>(0);

  const handleDirectBet = (dir: 'UP' | 'DOWN') => {
    const spot = prices[directSymbol]?.price ?? 0;
    if (spot <= 0) {
      onNotify(`Waiting for live spot price on ${directSymbol}.`, 'warning');
      return;
    }
    if (arcade.arcadeCoins < stakeCoins) {
      onNotify('Not enough Arcade Coins — claim daily bonus or lower stake.', 'warning');
      return;
    }
    const base = buildParlaySlip({
      legs: [
        {
          symbol: directSymbol,
          timeframe: directTf,
          direction: dir,
          entryPrice: spot,
          probabilityPct: 68,
          impliedMultiplier: 1.85,
          isEdgeBooster: false,
          factorSignals: {
            TREND_EMA: dir,
            MOMENTUM_RSI: dir,
            ORDERBOOK: dir,
            KINGS_5C: dir,
            SWEEP_VOL: dir,
          },
          rationale: `Direct straight bet on ${directSymbol} ${directTf} ${dir}`,
        },
      ],
      stakeCoins,
      mode: executionMode,
      edgeBoosterUsed: false,
      title: `Direct ${directSymbol} ${directTf} ${dir}`,
    });
    const slip: ParlaySlip = {
      ...base,
      isDirectBet: true,
      fairMultiplier: 1.85,
      potentialPayoutCoins: Math.round(stakeCoins * 1.85),
    };
    onPlaceSlip(slip);
  };

  const candidates = useMemo(
    () =>
      scoreParlayCandidates({
        scan5m,
        scan15m,
        prices,
        brain,
        minLegProbPct: minLegProb,
        includeEdgeBoosters: includeBoosters,
        bookImbalance,
      }),
    [scan5m, scan15m, prices, brain, minLegProb, includeBoosters, bookImbalance]
  );

  // Pull a signal sent from the Pro Chart straight into the slip draft
  React.useEffect(() => {
    if (!pendingExternalLeg || pendingExternalLeg.key === lastExtKey) return;
    setLastExtKey(pendingExternalLeg.key);
    const spot = prices[pendingExternalLeg.symbol]?.price ?? 0;
    if (spot <= 0) return;
    setDraftLegs((prev) => {
      if (prev.length >= maxLegs) return prev;
      if (prev.some((l) => l.symbol === pendingExternalLeg.symbol && l.timeframe === pendingExternalLeg.timeframe)) {
        return prev;
      }
      const prob = 70;
      return [
        ...prev,
        {
          symbol: pendingExternalLeg.symbol,
          timeframe: pendingExternalLeg.timeframe,
          direction: pendingExternalLeg.direction,
          entryPrice: spot,
          probabilityPct: prob,
          impliedMultiplier: 1.37,
          isEdgeBooster: false,
          factorSignals: {
            TREND_EMA: pendingExternalLeg.direction,
            MOMENTUM_RSI: pendingExternalLeg.direction,
            ORDERBOOK: pendingExternalLeg.direction,
            KINGS_5C: pendingExternalLeg.direction,
            SWEEP_VOL: pendingExternalLeg.direction,
          },
          rationale: `Imported from Pro Chart (${pendingExternalLeg.symbol} ${pendingExternalLeg.timeframe} ${pendingExternalLeg.direction})`,
        },
      ];
    });
  }, [pendingExternalLeg, lastExtKey, prices, maxLegs]);

  const rank = useMemo(() => computeArcadeRank(arcade.xp), [arcade.xp]);
  const todayStr = new Date().toISOString().slice(0, 10);
  const dailyAvailable = arcade.dailyClaimedDate !== todayStr;

  const brierAvg = brain.totalResolved > 0 ? brain.brierSum / brain.totalResolved : null;
  const brainWinRate =
    brain.totalResolved > 0 ? (brain.wins / brain.totalResolved) * 100 : null;

  const draftPreview = useMemo(() => {
    if (draftLegs.length === 0) return null;
    return buildParlaySlip({
      legs: draftLegs,
      stakeCoins,
      mode: executionMode,
      edgeBoosterUsed: draftLegs.some((l) => l.isEdgeBooster),
    });
  }, [draftLegs, stakeCoins, executionMode]);

  const addCandidate = (c: (typeof candidates)[number]) => {
    if (draftLegs.length >= maxLegs) {
      onNotify(`Max ${maxLegs} legs reached. Raise the slider or lock this slip.`, 'warning');
      return;
    }
    if (draftLegs.some((l) => l.symbol === c.symbol && l.timeframe === c.timeframe)) {
      onNotify(`${c.symbol} ${c.timeframe} is already on your slip.`, 'warning');
      return;
    }
    setDraftLegs((prev) => [
      ...prev,
      {
        symbol: c.symbol,
        timeframe: c.timeframe,
        direction: c.direction,
        entryPrice: c.price,
        probabilityPct: c.probabilityPct,
        impliedMultiplier: c.impliedMultiplier,
        isEdgeBooster: c.isEdgeBooster,
        factorSignals: c.factorSignals,
        rationale: c.rationale,
      },
    ]);
  };

  const handleAutoBuildSafe = () => {
    const safePool = scoreParlayCandidates({
      scan5m,
      scan15m,
      prices,
      brain,
      minLegProbPct: Math.min(minLegProb, 66),
      includeEdgeBoosters: includeBoosters,
      bookImbalance,
    });
    const uniqueBySym: typeof safePool = [];
    const seen = new Set<string>();
    for (const item of safePool) {
      if (seen.has(item.symbol)) continue;
      seen.add(item.symbol);
      uniqueBySym.push(item);
      if (uniqueBySym.length >= Math.min(3, maxLegs)) break;
    }
    if (uniqueBySym.length === 0) {
      onNotify('Live scan still warming up — try lowering the Safety Slider slightly.', 'warning');
      return;
    }
    setDraftLegs(
      uniqueBySym.map((c) => ({
        symbol: c.symbol,
        timeframe: c.timeframe,
        direction: c.direction,
        entryPrice: c.price,
        probabilityPct: c.probabilityPct,
        impliedMultiplier: c.impliedMultiplier,
        isEdgeBooster: c.isEdgeBooster,
        factorSignals: c.factorSignals,
        rationale: c.rationale,
      }))
    );
    onNotify(`Built ${uniqueBySym.length}-leg safety-first parlay using live Brain weights.`, 'success');
  };

  const handleLockSlip = () => {
    if (!draftPreview || draftLegs.length < 2) {
      onNotify('Add at least 2 legs to lock a parlay slip.', 'warning');
      return;
    }
    if (arcade.arcadeCoins < stakeCoins) {
      onNotify('Not enough Arcade Coins — claim your daily bonus or lower stake.', 'warning');
      return;
    }
    onPlaceSlip(draftPreview);
    setDraftLegs([]);
  };

  const handleCopyShare = async (slip: ParlaySlip) => {
    try {
      await navigator.clipboard.writeText(formatParlayShareCard(slip, rank, arcade.currentStreak));
      setLastCopiedId(slip.id);
      onNotify('Shareable parlay flex card copied to clipboard!', 'success');
      window.setTimeout(() => setLastCopiedId(null), 1800);
    } catch {
      onNotify('Clipboard unavailable in this browser.', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      {/* Gamified Iron Man Arcade HUD Strip */}
      <div className="neon-crimson-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#FFB800]">
              <Trophy className="h-4 w-4" />
              <span>PARLAY ARCADE · LV.{rank.level} {rank.title.toUpperCase()}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Autonomous Parlay Builder &amp; Learner
            </h2>
            <p className="text-xs text-slate-300">
              Play with virtual <strong className="text-[#00F090]">Jarvis Coins</strong> (zero real money required). Every win or loss trains the dedicated 5-tool Parlay Brain live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Arcade Coins vs Real Money Ledger Split */}
            <div className="flex items-center rounded-lg border border-white/[0.12] bg-black/60 p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => onChangeExecutionMode('PAPER')}
                className={`rounded-md px-2.5 py-1.5 font-bold transition-colors ${
                  executionMode === 'PAPER'
                    ? 'bg-[#00F090] text-[#040508]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Arcade Coins
              </button>
              <button
                type="button"
                onClick={() => onChangeExecutionMode('REAL')}
                className={`rounded-md px-2.5 py-1.5 font-bold transition-colors ${
                  executionMode === 'REAL'
                    ? 'bg-[#FF2A4D] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Real Ledger
              </button>
            </div>

            <div className="rounded-lg border border-[#00F090]/35 bg-black/55 px-3.5 py-2 text-right font-mono tabular-nums">
              <p className="text-[10px] text-slate-400">
                {executionMode === 'REAL' ? 'Real Ledger (Sim)' : 'Arcade Coins'}
              </p>
              <p className="text-lg font-bold text-[#00F090]">{arcade.arcadeCoins.toLocaleString()}</p>
            </div>
            <div className="rounded-lg border border-[#FFB800]/35 bg-black/55 px-3.5 py-2 text-right font-mono tabular-nums">
              <p className="text-[10px] text-slate-400">Streak</p>
              <p className="inline-flex items-center gap-1 text-lg font-bold text-[#FFB800]">
                <Flame className="h-4 w-4" />
                {arcade.currentStreak}W
              </p>
            </div>
            <button
              type="button"
              disabled={!dailyAvailable}
              onClick={onClaimDaily}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-xs font-bold transition-all ${
                dailyAvailable
                  ? 'bg-[#FFB800] text-[#040508] hover:brightness-110 shadow-[0_0_20px_rgba(255,184,0,0.35)]'
                  : 'border border-white/[0.1] bg-black/40 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Gift className="h-4 w-4" />
              <span>{dailyAvailable ? 'Claim +250 Daily' : 'Claimed Today'}</span>
            </button>
          </div>
        </div>

        {/* XP Level Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between font-mono text-[11px] tabular-nums text-slate-300">
            <span>XP: {arcade.xp} / {rank.nextXp}</span>
            <span style={{ color: rank.accentHex }}>{rank.progressPct.toFixed(0)}% to next rank</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.09]">
            <div
              className="h-full transition-all duration-500"
              style={{
                width: `${Math.max(3, rank.progressPct)}%`,
                background: 'linear-gradient(90deg, #FF2A4D, #FFB800, #00F090)',
              }}
            />
          </div>
        </div>

        {/* Badges */}
        <div className="flex flex-wrap gap-2 pt-1">
          {BADGE_DEFS.map((b) => {
            const unlocked = arcade.unlockedBadges.includes(b.id);
            return (
              <div
                key={b.id}
                title={b.desc}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold ${
                  unlocked ? 'bg-black/65 text-white' : 'border-white/[0.08] bg-black/25 text-slate-500'
                }`}
                style={unlocked ? { borderColor: b.hex, color: b.hex } : undefined}
              >
                <Award className="h-3 w-3" />
                <span>{b.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Split: Left (Safety-First Builder + Candidates) | Right (Active Slip + Brain Learner) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Safety Controls + Scored Candidates */}
        <div className="lg:col-span-7 space-y-5">
          <div className="hud-glass rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#00F090]" />
                <h3 className="font-display text-base font-bold text-white">
                  Safety-First Probability Controls
                </h3>
              </div>
              <button
                type="button"
                onClick={handleAutoBuildSafe}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-3 py-1.5 text-xs font-bold text-[#040508] hover:brightness-110"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto-Build Safe Slip</span>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <label className="space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-slate-300">Min Leg Probability</span>
                  <span className="font-bold text-[#00F090]">{minLegProb}%</span>
                </div>
                <input
                  type="range"
                  min={56}
                  max={82}
                  step={1}
                  value={minLegProb}
                  onChange={(e) => setMinLegProb(Number(e.target.value))}
                  className="w-full accent-[#00F090]"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-slate-300">Max Legs per Slip</span>
                  <span className="font-bold text-[#00D4FF]">{maxLegs} Legs</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={6}
                  step={1}
                  value={maxLegs}
                  onChange={(e) => setMaxLegs(Number(e.target.value))}
                  className="w-full accent-[#00D4FF]"
                />
              </label>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.08] bg-black/45 p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeBoosters}
                onChange={(e) => setIncludeBoosters(e.target.checked)}
                className="mt-0.5 accent-[#FF2A4D]"
              />
              <div>
                <span className="font-bold text-white">Opt-In Edge Boosters</span>
                <p className="text-[11px] text-slate-400">
                  Off by default. Unlocks lower-probability legs for higher arcade multipliers (increases variance and lowers combined hit rate).
                </p>
              </div>
            </label>
          </div>

          {/* Candidate Legs Pool */}
          <div className="hud-glass rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">
                Brain-Scored Leg Pool ({candidates.length})
              </h3>
              <span className="font-mono text-[10px] text-slate-400">
                Sorted by adaptive hit probability
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 max-h-[380px] overflow-y-auto pr-1">
              {candidates.length === 0 ? (
                <p className="sm:col-span-2 py-8 text-center text-xs text-slate-400">
                  No legs clear your {minLegProb}% safety slider right now. Lower the slider slightly or enable Opt-In Edge Boosters.
                </p>
              ) : (
                candidates.slice(0, 14).map((c) => {
                  const key = `${c.symbol}-${c.timeframe}`;
                  const added = draftLegs.some((l) => l.symbol === c.symbol && l.timeframe === c.timeframe);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => addCandidate(c)}
                      className={`rounded-lg border p-3 text-left transition-all ${
                        added
                          ? 'border-[#00F090]/60 bg-[#00F090]/10'
                          : 'border-white/[0.09] bg-black/45 hover:border-[#00D4FF]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white">
                          {c.symbol}{' '}
                          <span className="font-mono text-[11px] font-normal text-slate-400">
                            {c.timeframe}
                          </span>
                        </span>
                        <span
                          className={`font-mono text-xs font-bold ${
                            c.direction === 'UP' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                          }`}
                        >
                          {c.direction} · {c.probabilityPct}%
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400 line-clamp-1">{c.rationale}</p>
                      <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
                        <span className="text-slate-300">{formatPriceRaw(c.price)}</span>
                        <span className={c.isEdgeBooster ? 'text-[#FF6A00]' : 'text-[#00D4FF]'}>
                          {c.impliedMultiplier}x {c.isEdgeBooster ? '· Booster' : '· Safe'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right: Active Slip + Autonomous Continuous Learner Brain */}
        <div className="lg:col-span-5 space-y-5">
          {/* Slip Ticket */}
          <div className="hud-glass-cyan rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Active Parlay Slip ({draftLegs.length}/{maxLegs})
              </h3>
              {draftLegs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftLegs([])}
                  className="font-mono text-[11px] text-slate-400 hover:text-[#FF5C77]"
                >
                  Clear
                </button>
              )}
            </div>

            {draftLegs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-white/[0.14] py-6 text-center text-xs text-slate-400">
                Select 2+ legs from the pool or tap <strong className="text-[#00D4FF]">Auto-Build Safe Slip</strong>.
              </p>
            ) : (
              <div className="space-y-2">
                {draftLegs.map((l, idx) => (
                  <div
                    key={`${l.symbol}-${l.timeframe}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-white">{l.symbol} {l.timeframe}</span>{' '}
                      <span
                        className={`font-mono font-bold ${
                          l.direction === 'UP' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                        }`}
                      >
                        {l.direction}
                      </span>
                      <p className="font-mono text-[10px] text-slate-400">
                        {l.probabilityPct}% prob · {formatPriceRaw(l.entryPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove leg"
                      onClick={() => setDraftLegs((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-slate-500 hover:text-[#FF2A4D]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">Arcade Stake</span>
                <div className="flex items-center gap-1">
                  {[50, 100, 250].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setStakeCoins(amt)}
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${
                        stakeCoins === amt
                          ? 'border-[#00F090] bg-[#00F090]/15 text-[#00F090]'
                          : 'border-white/[0.1] text-slate-400'
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={10}
                    max={Math.max(10, arcade.arcadeCoins)}
                    value={stakeCoins}
                    onChange={(e) => setStakeCoins(Math.max(10, Number(e.target.value) || 50))}
                    className="w-16 rounded border border-white/[0.12] bg-black/70 px-1.5 py-0.5 text-right font-mono text-[11px] text-white"
                  />
                </div>
              </div>

              {draftPreview && (
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-black/50 p-2.5 font-mono text-[11px] tabular-nums">
                  <div>
                    <span className="text-slate-400">Hit Prob</span>
                    <p className="font-bold text-[#00D4FF]">{draftPreview.combinedProbPct}%</p>
                  </div>
                  <div className="text-center">
                    <span className="text-slate-400">Multiplier</span>
                    <p className="font-bold text-[#FFB800]">{draftPreview.fairMultiplier}x</p>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400">Payout</span>
                    <p className="font-bold text-[#00F090]">{draftPreview.potentialPayoutCoins}</p>
                  </div>
                </div>
              )}

              {draftPreview && draftPreview.correlationPenaltyPct > 0 && (
                <p className="font-mono text-[10px] text-[#FFB800]">
                  Includes -{draftPreview.correlationPenaltyPct}% correlation penalty for shared assets / extra legs.
                </p>
              )}

              <button
                type="button"
                disabled={draftLegs.length < 2}
                onClick={handleLockSlip}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FF2A4D] py-2.5 text-xs font-bold text-white hover:bg-[#FF4262] disabled:opacity-45 shadow-[0_0_24px_rgba(255,42,77,0.35)] transition-all"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Lock Parlay Slip ({stakeCoins} Coins)</span>
              </button>
            </div>
          </div>

          {/* Dedicated Autonomous Parlay Brain */}
          <div className="hud-glass rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#B388FF]">
                  <Brain className="h-3.5 w-3.5" />
                  <span>PARLAY BRAIN · EPOCH {brain.epoch}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Adaptive multiplicative weights update after every win or loss.
                </p>
              </div>
              <button
                type="button"
                onClick={onResetBrain}
                title="Reset learner weights"
                className="rounded border border-white/[0.1] p-1.5 text-slate-400 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
              <div className="rounded bg-black/50 p-2">
                <span className="text-slate-400">Win Rate</span>
                <p className="font-bold text-[#00F090]">
                  {brainWinRate !== null ? `${brainWinRate.toFixed(1)}%` : '—'}
                </p>
              </div>
              <div className="rounded bg-black/50 p-2">
                <span className="text-slate-400">Resolved</span>
                <p className="font-bold text-white">{brain.totalResolved}</p>
              </div>
              <div className="rounded bg-black/50 p-2">
                <span className="text-slate-400">Brier Score</span>
                <p className="font-bold text-[#00D4FF]">
                  {brierAvg !== null ? brierAvg.toFixed(3) : '—'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {PARLAY_FACTORS.map((fid) => {
                const st = brain.factors[fid];
                const meta = PARLAY_FACTOR_META[fid];
                const acc = st.total > 0 ? Math.round((st.correct / st.total) * 100) : null;
                return (
                  <div key={fid} className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-slate-200">{meta.shortLabel}</span>
                      <span className="text-slate-400">
                        Wt {(st.weight * 100).toFixed(1)}%
                        {acc !== null ? ` · Acc ${acc}%` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, st.weight * 220)}%`,
                          backgroundColor: meta.accentHex,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Direct Straight Bet Quick-Fire */}
          <div className="hud-glass rounded-xl p-4 space-y-2.5 border border-[#00D4FF]/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-[#00D4FF]">
                DIRECT BET (SINGLE STRAIGHT CALL)
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {executionMode === 'REAL' ? 'Simulated Real Ledger' : 'Arcade Coins'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={directSymbol}
                onChange={(e) => setDirectSymbol(e.target.value)}
                className="rounded border border-white/[0.12] bg-black/65 px-2.5 py-1.5 font-mono text-xs text-white"
              >
                {TRACKED_MARKETS.map((m) => (
                  <option key={m.symbol} value={m.symbol}>{m.symbol}</option>
                ))}
              </select>
              <select
                value={directTf}
                onChange={(e) => setDirectTf(e.target.value as MarketInterval)}
                className="rounded border border-white/[0.12] bg-black/65 px-2 py-1.5 font-mono text-xs text-white"
              >
                <option value="5m">5m</option>
                <option value="15m">15m</option>
              </select>
              <button
                type="button"
                onClick={() => handleDirectBet('UP')}
                className="flex-1 rounded-lg bg-[#00F090] py-1.5 font-mono text-xs font-bold text-[#040508] hover:brightness-110"
              >
                Direct UP ({stakeCoins})
              </button>
              <button
                type="button"
                onClick={() => handleDirectBet('DOWN')}
                className="flex-1 rounded-lg bg-[#FF2A4D] py-1.5 font-mono text-xs font-bold text-white hover:brightness-110"
              >
                Direct DOWN ({stakeCoins})
              </button>
            </div>
          </div>

          {/* Self-Optimizing Risk-Tier Tuner & Stress-Test Protocol */}
          <div className="hud-glass rounded-xl p-4 space-y-3 border border-[#FFB800]/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] font-bold text-[#FFB800]">
                  ADAPTIVE RISK TUNER · EPOCH {adaptiveTuner.epoch}
                </p>
                <p className="font-mono text-[10px] text-slate-400">
                  {adaptiveTuner.lastDirectiveLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleStressTest}
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold transition-colors ${
                  adaptiveTuner.stressTestEnabled
                    ? 'border-[#FF2A4D] bg-[#FF2A4D]/20 text-[#FF5C77] shadow-[0_0_16px_rgba(255,42,77,0.3)]'
                    : 'border-white/[0.14] bg-black/50 text-slate-300 hover:border-[#FFB800]'
                }`}
              >
                {adaptiveTuner.stressTestEnabled ? 'Stress-Test: ACTIVE' : 'Enable Stress-Test'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
              {(['SAFE', 'MODERATE', 'RISKY'] as RiskTier[]).map((t) => {
                const tm = adaptiveTuner.tiers[t];
                return (
                  <div key={t} className="rounded bg-black/50 border border-white/[0.07] p-2">
                    <p className="font-bold text-white">{t}</p>
                    <p className="text-[#00D4FF]">Floor {tm.minConfidencePct}%</p>
                    <p className="text-slate-400">
                      {tm.wins}W/{tm.losses}L · TP {tm.tpMultiplier}x
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Parlay Slip History + Native Live PnL + Full Payout / Cashout Triggers */}
      <div className="hud-glass rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-white">
            Parlay &amp; Direct Slip PnL Ledger ({slips.length})
          </h3>
          <span className="font-mono text-[10px] text-slate-400">
            Live mark-to-market PnL · Cashout or claim Full Payout anytime
          </span>
        </div>

        {slips.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            No slips locked yet. Lock your first simulated parlay above to start training the Brain.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {slips.slice(0, 20).map((s) => {
              const mark = s.outcome === 'OPEN' ? computeLiveParlayMark(s, prices) : null;
              const displayPnl =
                s.outcome === 'OPEN'
                  ? mark?.livePnlCoins ?? 0
                  : s.settledPnlCoins ??
                    (s.outcome === 'WIN'
                      ? s.potentialPayoutCoins - s.stakeCoins
                      : s.outcome === 'VOID'
                      ? 0
                      : -s.stakeCoins);

              return (
              <div
                key={s.id}
                className="rounded-lg border border-white/[0.09] bg-black/50 p-4 text-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="font-display font-bold text-white">{s.title}</p>
                      <span
                        className={`font-mono text-[9px] font-bold ${
                          s.mode === 'REAL' ? 'text-[#FF5C77]' : 'text-[#00D4FF]'
                        }`}
                      >
                        {s.mode === 'REAL' ? 'REAL LEDGER' : 'ARCADE'}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-slate-400">
                      {s.stakeCoins} → {s.potentialPayoutCoins} ({s.fairMultiplier}x) · {s.combinedProbPct}% prob
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span
                      className={`text-[11px] font-bold ${
                        s.outcome === 'WIN' || s.outcome === 'CASHOUT'
                          ? 'text-[#00F090]'
                          : s.outcome === 'LOSS'
                          ? 'text-[#FF2A4D]'
                          : s.outcome === 'VOID'
                          ? 'text-slate-400'
                          : 'text-[#00D4FF]'
                      }`}
                    >
                      {s.outcome}
                    </span>
                    <p
                      className={`text-[11px] font-bold ${
                        displayPnl >= 0 ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                      }`}
                    >
                      {displayPnl >= 0 ? '+' : ''}
                      {displayPnl} Coins
                      {mark ? ` (${mark.livePnlPct >= 0 ? '+' : ''}${mark.livePnlPct}%)` : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  {s.legs.map((l) => {
                    const lm = mark?.legMoves.find((x) => x.legId === l.id);
                    return (
                      <div key={l.id} className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-slate-200">
                          {l.symbol} {l.timeframe}{' '}
                          <strong className={l.direction === 'UP' ? 'text-[#00F090]' : 'text-[#FF2A4D]'}>
                            {l.direction}
                          </strong>
                        </span>
                        <span className="text-slate-400">
                          {lm ? (
                            <strong className={lm.isWinning ? 'text-[#00F090]' : 'text-[#FF5C77]'}>
                              {lm.movePct >= 0 ? '+' : ''}{lm.movePct.toFixed(2)}%
                            </strong>
                          ) : (
                            `${l.probabilityPct}%`
                          )}{' '}
                          · {formatPriceRaw(l.entryPrice)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {s.outcome === 'OPEN' && mark && (
                      <>
                        <button
                          type="button"
                          onClick={() => onCashoutSlip(s.id, mark.liveCashoutCoins)}
                          className="rounded border border-[#FFB800]/55 bg-[#FFB800]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#FFD36B]"
                        >
                          Cashout ({mark.liveCashoutCoins})
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveSlip(s.id, 'WIN')}
                          className="inline-flex items-center gap-1 rounded border border-[#00F090]/45 bg-[#00F090]/14 px-2 py-1 font-mono text-[10px] font-bold text-[#00F090]"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Full Payout
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveSlip(s.id, 'LOSS')}
                          className="inline-flex items-center gap-1 rounded border border-[#FF2A4D]/40 bg-[#FF2A4D]/12 px-2 py-1 font-mono text-[10px] font-bold text-[#FF5C77]"
                        >
                          <XCircle className="h-3 w-3" /> Loss
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyShare(s)}
                      className="inline-flex items-center gap-1 rounded border border-[#00D4FF]/35 bg-[#00D4FF]/10 px-2 py-1 font-mono text-[10px] text-[#7CE8FF]"
                    >
                      <Copy className="h-3 w-3" />
                      {lastCopiedId === s.id ? 'Copied' : 'Share'}
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete slip"
                    onClick={() => onDeleteSlip(s.id)}
                    className="rounded p-1 text-slate-500 hover:text-[#FF2A4D]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
