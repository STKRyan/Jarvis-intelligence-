import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Play,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import {
  MarketInterval,
  RiskTier,
  StrategyFilterTag,
  StrategySetupCandidate,
  TRACKED_MARKETS,
  UserPreferenceProfile,
} from '../types/jarvis';
import { RISK_TIER_PRESETS, applyRiskTierPreset } from '../lib/riskMiddleware';
import { formatPriceRaw } from '../lib/marketEngine';

interface MultiStrategyPanelProps {
  setups: StrategySetupCandidate[];
  userPrefs: UserPreferenceProfile;
  onUpdatePrefs: (next: UserPreferenceProfile) => void;
  onExecuteSetup: (setup: StrategySetupCandidate) => void;
  onLogSetup: (setup: StrategySetupCandidate) => void;
  onOpenArena: () => void;
}

const STRATEGIES: StrategyFilterTag[] = ['SNIPE', 'FLIP', 'SCALP'];

const STRATEGY_COLOR: Record<StrategyFilterTag, string> = {
  SNIPE: '#00D4FF',
  FLIP: '#FF2A4D',
  SCALP: '#FFB800',
};

export const MultiStrategyPanel: React.FC<MultiStrategyPanelProps> = ({
  setups,
  userPrefs,
  onUpdatePrefs,
  onExecuteSetup,
  onLogSetup,
  onOpenArena,
}) => {
  const [viewTf, setViewTf] = useState<'ALL' | MarketInterval>('ALL');
  const [showBlocked, setShowBlocked] = useState(true);

  const visibleSetups = useMemo(() => {
    return setups.filter((s) => {
      if (viewTf !== 'ALL' && s.timeframe !== viewTf) return false;
      if (!userPrefs.allowedStrategies.includes(s.strategy)) return false;
      if (!userPrefs.allowedAssets.includes(s.symbol)) return false;
      if (!showBlocked && !s.evaluation.passed) return false;
      return true;
    });
  }, [setups, viewTf, userPrefs.allowedStrategies, userPrefs.allowedAssets, showBlocked]);

  const passedCount = visibleSetups.filter((s) => s.evaluation.passed).length;

  const toggleAsset = (symbol: string) => {
    const exists = userPrefs.allowedAssets.includes(symbol);
    const next = exists
      ? userPrefs.allowedAssets.filter((s) => s !== symbol)
      : [...userPrefs.allowedAssets, symbol];
    if (next.length === 0) return;
    onUpdatePrefs({ ...userPrefs, allowedAssets: next });
  };

  const toggleStrategy = (strat: StrategyFilterTag) => {
    const exists = userPrefs.allowedStrategies.includes(strat);
    const next = exists
      ? userPrefs.allowedStrategies.filter((s) => s !== strat)
      : [...userPrefs.allowedStrategies, strat];
    if (next.length === 0) return;
    onUpdatePrefs({ ...userPrefs, allowedStrategies: next });
  };

  const toggleTimeframe = (tf: MarketInterval) => {
    const exists = userPrefs.allowedTimeframes.includes(tf);
    const next = exists
      ? userPrefs.allowedTimeframes.filter((t) => t !== tf)
      : [...userPrefs.allowedTimeframes, tf];
    if (next.length === 0) return;
    onUpdatePrefs({ ...userPrefs, allowedTimeframes: next });
  };

  return (
    <div className="space-y-6">
      {/* Header & Risk Middleware Control Surface */}
      <div className="hud-glass hud-corner-frame rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
              <span className="text-[#00D4FF]">5m &amp; 15m Multi-Strategy Panel</span>
              <span aria-hidden="true">·</span>
              <span>Preference-Aware Risk Middleware</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Snipes, Flips &amp; Scalps Execution Filter
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Your risk profile acts as live middleware injecting target, stop-loss, R:R, and confidence thresholds into every 5m and 15m setup before execution in the Live Trader Arena.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenArena}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F090] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110 transition-all"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Open Live Arena</span>
          </button>
        </div>

        {/* Risk Tolerance Tier Selector */}
        <div className="grid gap-3 md:grid-cols-3">
          {(['SAFE', 'MODERATE', 'RISKY'] as RiskTier[]).map((tier) => {
            const preset = RISK_TIER_PRESETS[tier];
            const active = userPrefs.riskTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => onUpdatePrefs(applyRiskTierPreset(userPrefs, tier))}
                className={`rounded-xl border p-4 text-left transition-all ${
                  active
                    ? 'bg-black/65 shadow-[0_0_24px_rgba(0,212,255,0.16)]'
                    : 'border-white/[0.08] bg-black/35 hover:border-white/[0.2]'
                }`}
                style={active ? { borderColor: preset.accentHex } : undefined}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-display text-base font-bold"
                    style={{ color: active ? preset.accentHex : '#FFFFFF' }}
                  >
                    {preset.label} Profile
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {preset.stakeMultiplier.toFixed(2)}x size
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  {preset.description}
                </p>
                <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-400">
                  Conf ≥ {preset.minConfidencePct}% · Stop ≤ {preset.maxStopPct}% · R:R ≥ {preset.minRiskReward}x
                </p>
              </button>
            );
          })}
        </div>

        {/* Asset, Strategy & Timeframe Filter Middleware */}
        <div className="grid gap-4 border-t border-white/[0.08] pt-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-2">
            <p className="font-mono text-[11px] text-slate-400">Allowed Assets</p>
            <div className="flex flex-wrap gap-1.5">
              {TRACKED_MARKETS.map((m) => {
                const active = userPrefs.allowedAssets.includes(m.symbol);
                return (
                  <button
                    key={m.symbol}
                    type="button"
                    onClick={() => toggleAsset(m.symbol)}
                    className={`rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#00D4FF]/65 bg-[#00D4FF]/15 text-[#7CE8FF]'
                        : 'border-white/[0.08] bg-black/40 text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {m.symbol}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <p className="font-mono text-[11px] text-slate-400">Strategy Selection</p>
            <div className="flex flex-wrap gap-1.5">
              {STRATEGIES.map((s) => {
                const active = userPrefs.allowedStrategies.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleStrategy(s)}
                    className={`rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-black/65 text-white'
                        : 'border-white/[0.08] bg-black/40 text-slate-500 hover:text-slate-200'
                    }`}
                    style={
                      active
                        ? { borderColor: STRATEGY_COLOR[s], color: STRATEGY_COLOR[s] }
                        : undefined
                    }
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-2">
            <p className="font-mono text-[11px] text-slate-400">Execution Timeframes</p>
            <div className="flex gap-1.5">
              {(['5m', '15m'] as MarketInterval[]).map((tf) => {
                const active = userPrefs.allowedTimeframes.includes(tf);
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => toggleTimeframe(tf)}
                    className={`rounded-md border px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#00F090]/60 bg-[#00F090]/15 text-[#00F090]'
                        : 'border-white/[0.08] bg-black/40 text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fine-Grained Threshold Controls */}
        <div className="grid gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-2 lg:grid-cols-5 font-mono text-xs">
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Min Confidence</span>
              <span className="text-white tabular-nums">{userPrefs.minConfidencePct}%</span>
            </span>
            <input
              type="range"
              min={30}
              max={90}
              value={userPrefs.minConfidencePct}
              onChange={(e) =>
                onUpdatePrefs({ ...userPrefs, minConfidencePct: Number(e.target.value) })
              }
              className="w-full accent-[#00D4FF]"
            />
          </label>
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Min Target %</span>
              <span className="text-white tabular-nums">{userPrefs.minTargetPct.toFixed(1)}%</span>
            </span>
            <input
              type="range"
              min={0.4}
              max={3.5}
              step={0.1}
              value={userPrefs.minTargetPct}
              onChange={(e) =>
                onUpdatePrefs({ ...userPrefs, minTargetPct: Number(e.target.value) })
              }
              className="w-full accent-[#00F090]"
            />
          </label>
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Max Stop %</span>
              <span className="text-white tabular-nums">{userPrefs.maxStopPct.toFixed(1)}%</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={4}
              step={0.1}
              value={userPrefs.maxStopPct}
              onChange={(e) =>
                onUpdatePrefs({ ...userPrefs, maxStopPct: Number(e.target.value) })
              }
              className="w-full accent-[#FF2A4D]"
            />
          </label>
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Min R:R</span>
              <span className="text-white tabular-nums">{userPrefs.minRiskReward.toFixed(1)}x</span>
            </span>
            <input
              type="range"
              min={1}
              max={3.5}
              step={0.1}
              value={userPrefs.minRiskReward}
              onChange={(e) =>
                onUpdatePrefs({ ...userPrefs, minRiskReward: Number(e.target.value) })
              }
              className="w-full accent-[#FFB800]"
            />
          </label>
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Min Score</span>
              <span className="text-white tabular-nums">{userPrefs.minCompositeScore}</span>
            </span>
            <input
              type="range"
              min={30}
              max={90}
              value={userPrefs.minCompositeScore}
              onChange={(e) =>
                onUpdatePrefs({ ...userPrefs, minCompositeScore: Number(e.target.value) })
              }
              className="w-full accent-[#B388FF]"
            />
          </label>
        </div>
      </div>

      {/* Setup View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-black/45 p-1 border border-white/[0.08]">
          {(['ALL', '5m', '15m'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setViewTf(tf)}
              className={`rounded-md px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                viewTf === tf ? 'bg-[#00D4FF] text-[#040508]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tf === 'ALL' ? 'All Timeframes' : `${tf} Setups`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="font-mono tabular-nums text-slate-300">
            Passing: <strong className="text-[#00F090]">{passedCount}</strong> / {visibleSetups.length}
          </span>
          <button
            type="button"
            onClick={() => setShowBlocked((b) => !b)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-black/40 px-3 py-1.5 font-mono text-[11px] text-slate-300 hover:border-[#00D4FF]/50 hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{showBlocked ? 'Hide Blocked' : 'Show Blocked'}</span>
          </button>
        </div>
      </div>

      {/* Scored Setup Cards */}
      {visibleSetups.length === 0 ? (
        <div className="hud-glass rounded-xl p-10 text-center text-xs text-slate-400">
          No setups match the current filters. Enable more strategies, timeframes, or show blocked setups above.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleSetups.map((s) => {
            const stratHex = STRATEGY_COLOR[s.strategy];
            const passed = s.evaluation.passed;
            return (
              <div
                key={s.id}
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  passed
                    ? 'hud-glass-cyan border-[#00D4FF]/35'
                    : 'bg-[#07090F]/80 border-white/[0.08] opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span style={{ color: stratHex }} className="font-bold">
                        {s.strategy}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-300">{s.timeframe}</span>
                      <span className="text-slate-500">·</span>
                      <span
                        className={`inline-flex items-center font-bold ${
                          s.direction === 'BUY' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                        }`}
                      >
                        {s.direction === 'BUY' ? (
                          <ArrowUpRight className="h-3 w-3" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3" />
                        )}
                        {s.direction}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold text-white">
                      {s.symbol}{' '}
                      <span className="font-mono text-xs font-normal text-slate-400 tabular-nums">
                        {formatPriceRaw(s.price)}
                      </span>
                    </h3>
                  </div>

                  <div className="text-right font-mono tabular-nums">
                    <p
                      className={`text-xl font-bold ${
                        passed ? 'text-[#00F090]' : 'text-slate-400'
                      }`}
                    >
                      {s.evaluation.compositeScore}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Grade {s.evaluation.grade}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 border-y border-white/[0.06] py-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <span className="text-slate-500">Target</span>
                    <p className="font-semibold text-[#00F090]">+{s.targetPct.toFixed(2)}%</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Stop</span>
                    <p className="font-semibold text-[#FF2A4D]">-{s.stopPct.toFixed(2)}%</p>
                  </div>
                  <div>
                    <span className="text-slate-500">R:R</span>
                    <p className="font-semibold text-white">{s.riskReward.toFixed(2)}x</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Conf.</span>
                    <p className="font-semibold text-[#00D4FF]">{s.confidencePct}%</p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">{s.reason}</p>

                <div className="flex items-start gap-1.5 font-mono text-[10px] text-slate-400">
                  <Shield
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      passed ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                    }`}
                  />
                  <span>{s.evaluation.reasons[0]}</span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onExecuteSetup(s)}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                      passed
                        ? 'bg-[#00F090] text-[#040508] hover:brightness-110'
                        : 'border border-white/[0.12] bg-black/50 text-slate-300 hover:border-[#FFB800]/50 hover:text-white'
                    }`}
                  >
                    {passed ? 'Execute Paper Trade' : 'Override & Paper Trade'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onLogSetup(s)}
                    className="rounded-lg border border-white/[0.12] bg-black/45 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-[#00D4FF]/55 hover:text-white"
                  >
                    Log
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
