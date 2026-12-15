import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Minus,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AccuracySummary,
  CallOutcome,
  InitialCallMeterState,
  MarketInterval,
  MarketPrice,
  SetupRiskScore,
  TRACKED_MARKETS,
  TrackedCallEntry,
  UserPreferenceProfile,
} from '../types/jarvis';
import { computeAccuracySummary } from '../lib/callTracker';
import { formatPriceRaw } from '../lib/marketEngine';
import { RISK_TIER_PRESETS } from '../lib/riskMiddleware';

interface InitialCallsViewProps {
  calls: TrackedCallEntry[];
  coreAccuracy: AccuracySummary;
  activeSymbol: string;
  timeframe: MarketInterval;
  prices: Record<string, MarketPrice>;
  meter: InitialCallMeterState;
  activeRiskScore: SetupRiskScore;
  userPrefs: UserPreferenceProfile;
  scanRunning: boolean;
  onTriggerInitialCall: () => void;
  onSelectSymbol: (sym: string) => void;
  onSelectTimeframe: (tf: MarketInterval) => void;
  onResolveCall: (id: string, outcome: CallOutcome) => void;
  onDeleteCall: (id: string) => void;
  onOpenStrategies: () => void;
}

export const InitialCallsView: React.FC<InitialCallsViewProps> = ({
  calls,
  coreAccuracy,
  activeSymbol,
  timeframe,
  prices,
  meter,
  activeRiskScore,
  userPrefs,
  scanRunning,
  onTriggerInitialCall,
  onSelectSymbol,
  onSelectTimeframe,
  onResolveCall,
  onDeleteCall,
  onOpenStrategies,
}) => {
  const [selectedAssets, setSelectedAssets] = useState<string[]>([]);
  const [tfFilter, setTfFilter] = useState<'ALL' | MarketInterval>('ALL');

  const filteredCalls = useMemo(() => {
    const seen = new Set<string>();
    return calls.filter((c) => {
      if (!c || !c.id || seen.has(c.id)) return false;
      if (selectedAssets.length > 0 && !selectedAssets.includes(c.symbol)) return false;
      if (tfFilter !== 'ALL' && c.timeframe !== tfFilter) return false;
      seen.add(c.id);
      return true;
    });
  }, [calls, selectedAssets, tfFilter]);

  const toggleAsset = (sym: string) => {
    onSelectSymbol(sym);
    setSelectedAssets((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const initialSummary = useMemo(
    () => computeAccuracySummary(filteredCalls),
    [filteredCalls]
  );

  const preset = RISK_TIER_PRESETS[userPrefs.riskTier];
  const isUp = meter.intentionalDirection === 'UP';
  const verdictColor = isUp ? '#00F090' : '#FF2A4D';

  // Semicircle gauge angle: -84deg (100% Sell/Down) -> 0deg -> +84deg (100% Buy/Up)
  const netBias = meter.buyPct - meter.sellPct; // -100..+100
  const needleDeg = Math.max(-84, Math.min(84, (netBias / 100) * 84));

  const strategyGauges = [
    { label: 'Snipes', value: meter.snipePct, color: '#00D4FF' },
    { label: 'Flips', value: meter.flipPct, color: '#FF6A00' },
    { label: 'Full Flips', value: meter.fullFlipPct, color: '#B388FF' },
    { label: 'Scalps', value: meter.scalpPct, color: '#FFB800' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Buy/Sell/Hold Probability Meter */}
      <div className="hud-glass hud-corner-frame rounded-xl p-6">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-400">
              <span className="text-[#00D4FF]">Dedicated Initial Calls Module</span>
              <span aria-hidden="true">·</span>
              <span>{activeSymbol} {timeframe}</span>
              <span aria-hidden="true">·</span>
              <span style={{ color: preset.accentHex }}>{preset.label}</span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Initial Calls Probability Meter
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300">
              Always issues an intentional <strong className="text-[#00F090]">UP</strong> or{' '}
              <strong className="text-[#FF2A4D]">DOWN</strong> directional Initial Call — never a passive wait — with live probability breakdowns for Snipes, Flips, Full Flips, and Scalps.
            </p>

            {/* Tri-Segment Probability Bar */}
            <div className="space-y-2 pt-2">
              <div className="flex h-4 w-full overflow-hidden rounded-lg bg-black/60 border border-white/[0.08]">
                <div
                  className="h-full bg-[#FF2A4D] transition-all duration-500"
                  style={{ width: `${meter.sellPct}%` }}
                />
                <div
                  className="h-full bg-[#FFB800]/85 transition-all duration-500"
                  style={{ width: `${meter.holdPct}%` }}
                />
                <div
                  className="h-full bg-[#00F090] transition-all duration-500"
                  style={{ width: `${meter.buyPct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                <div>
                  <span className="text-slate-400">Sell / Down</span>
                  <p className="text-base font-bold text-[#FF2A4D]">{meter.sellPct}%</p>
                </div>
                <div className="text-center">
                  <span className="text-slate-400">Contested</span>
                  <p className="text-base font-bold text-[#FFB800]">{meter.holdPct}%</p>
                </div>
                <div className="text-right">
                  <span className="text-slate-400">Buy / Up</span>
                  <p className="text-base font-bold text-[#00F090]">{meter.buyPct}%</p>
                </div>
              </div>
            </div>

            {/* 4 Strategy Probability Breakdown Gauges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              {strategyGauges.map((g) => (
                <div
                  key={g.label}
                  className="rounded-lg border border-white/[0.08] bg-black/45 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                    <span className="text-slate-300">{g.label}</span>
                    <span className="font-bold" style={{ color: g.color }}>
                      {g.value}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full transition-all duration-500"
                      style={{ width: `${Math.max(4, g.value)}%`, backgroundColor: g.color }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onTriggerInitialCall}
                disabled={scanRunning}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110 disabled:opacity-60 shadow-[0_0_24px_rgba(0,212,255,0.35)] transition-all"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{scanRunning ? 'Scanning Market...' : 'Trigger Initial Call'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenStrategies}
                className="rounded-lg border border-white/[0.14] bg-black/45 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#00D4FF]/55 hover:text-white transition-colors"
              >
                Configure Risk Middleware
              </button>
              <span className="ml-auto font-mono text-xs tabular-nums text-slate-300">
                Setup Grade:{' '}
                <strong
                  style={{
                    color: activeRiskScore.passed ? '#00F090' : '#FF2A4D',
                  }}
                >
                  {activeRiskScore.grade} ({activeRiskScore.compositeScore}/100)
                </strong>
              </span>
            </div>
          </div>

          {/* Semicircular Probability Dial */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-xl bg-black/45 border border-white/[0.08] p-5">
            <svg viewBox="0 0 260 150" className="w-full max-w-[280px]" aria-label="Buy Sell Hold Meter">
              <defs>
                <linearGradient id="meterGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FF2A4D" />
                  <stop offset="50%" stopColor="#FFB800" />
                  <stop offset="100%" stopColor="#00F090" />
                </linearGradient>
              </defs>
              <path
                d="M 24 130 A 106 106 0 0 1 236 130"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <path
                d="M 24 130 A 106 106 0 0 1 236 130"
                fill="none"
                stroke="url(#meterGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                opacity="0.92"
              />
              <g transform={`translate(130, 130) rotate(${needleDeg})`}>
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="-86"
                  stroke="#FFFFFF"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="0" cy="0" r="7" fill={verdictColor} stroke="#04060A" strokeWidth="2" />
              </g>
              <text x="20" y="146" fill="#FF5C77" fontSize="11" fontFamily="monospace">
                DOWN
              </text>
              <text x="115" y="16" fill="#FFD36B" fontSize="11" fontFamily="monospace">
                EDGE
              </text>
              <text x="220" y="146" fill="#00F090" fontSize="11" fontFamily="monospace">
                UP
              </text>
            </svg>
            <div className="mt-1 text-center">
              <p
                className="inline-flex items-center gap-1 font-display text-3xl font-bold tracking-tight"
                style={{ color: verdictColor }}
              >
                {isUp ? (
                  <ArrowUpRight className="h-7 w-7" />
                ) : (
                  <ArrowDownRight className="h-7 w-7" />
                )}
                <span>CALL {meter.intentionalDirection}</span>
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-300">
                {meter.convictionLabel}
              </p>
              <p className="font-mono text-[11px] text-slate-400">
                {meter.strengthLabel} · {activeRiskScore.reasons[0]}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Win & Accuracy Comparison: Initial Calls vs Core Metrics */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="hud-glass-cyan rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-[#00D4FF]">Initial Calls Accuracy</p>
              <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                Initial Call Log Performance
              </h3>
            </div>
            <div className="text-right font-mono tabular-nums">
              <p className="text-2xl font-bold text-[#00F090]">
                {initialSummary.resolved > 0 ? `${initialSummary.accuracyPct.toFixed(1)}%` : '—'}
              </p>
              <p className="text-[11px] text-slate-400">Win Rate</p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3 border-t border-white/[0.08] pt-3 font-mono text-xs tabular-nums">
            <div>
              <span className="text-slate-400">Logged</span>
              <p className="font-bold text-white">{initialSummary.total}</p>
            </div>
            <div>
              <span className="text-slate-400">Wins</span>
              <p className="font-bold text-[#00F090]">{initialSummary.wins}</p>
            </div>
            <div>
              <span className="text-slate-400">Losses</span>
              <p className="font-bold text-[#FF2A4D]">{initialSummary.losses}</p>
            </div>
            <div>
              <span className="text-slate-400">Open</span>
              <p className="font-bold text-slate-200">{initialSummary.open}</p>
            </div>
          </div>
          {initialSummary.resolved > 0 && (
            <p className="font-mono text-[11px] tabular-nums text-slate-400">
              Wilson 95% CI: {initialSummary.ciLowPct}%–{initialSummary.ciHighPct}% · Avg Move{' '}
              {initialSummary.avgPnlPct >= 0 ? '+' : ''}
              {initialSummary.avgPnlPct.toFixed(2)}%
            </p>
          )}
        </div>

        <div className="hud-glass rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-slate-400">Core Metrics Accuracy</p>
              <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                Whale &amp; Sweep Core Feed
              </h3>
            </div>
            <div className="text-right font-mono tabular-nums">
              <p className="text-2xl font-bold text-[#00D4FF]">
                {coreAccuracy.resolved > 0 ? `${coreAccuracy.accuracyPct.toFixed(1)}%` : '—'}
              </p>
              <p className="text-[11px] text-slate-400">Win Rate</p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3 border-t border-white/[0.08] pt-3 font-mono text-xs tabular-nums">
            <div>
              <span className="text-slate-400">Logged</span>
              <p className="font-bold text-white">{coreAccuracy.total}</p>
            </div>
            <div>
              <span className="text-slate-400">Wins</span>
              <p className="font-bold text-[#00F090]">{coreAccuracy.wins}</p>
            </div>
            <div>
              <span className="text-slate-400">Losses</span>
              <p className="font-bold text-[#FF2A4D]">{coreAccuracy.losses}</p>
            </div>
            <div>
              <span className="text-slate-400">Open</span>
              <p className="font-bold text-slate-200">{coreAccuracy.open}</p>
            </div>
          </div>
          {coreAccuracy.resolved > 0 && (
            <p className="font-mono text-[11px] tabular-nums text-slate-400">
              Wilson 95% CI: {coreAccuracy.ciLowPct}%–{coreAccuracy.ciHighPct}% · Avg Move{' '}
              {coreAccuracy.avgPnlPct >= 0 ? '+' : ''}
              {coreAccuracy.avgPnlPct.toFixed(2)}%
            </p>
          )}
        </div>
      </div>

      {/* Asset & Timeframe Filter Controls + Initial Call Log Table */}
      <div className="hud-glass rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-black/45 p-1">
            <button
              type="button"
              onClick={() => setSelectedAssets([])}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedAssets.length === 0
                  ? 'bg-[#00D4FF] text-[#040508]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All 7
            </button>
            {TRACKED_MARKETS.map((m) => {
              const active = selectedAssets.includes(m.symbol);
              return (
                <button
                  key={m.symbol}
                  type="button"
                  onClick={() => toggleAsset(m.symbol)}
                  className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#00D4FF] text-[#040508]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.symbol}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-black/45 p-1">
            {(['ALL', '5m', '15m'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTfFilter(tf);
                  if (tf !== 'ALL') onSelectTimeframe(tf);
                }}
                className={`rounded-md px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  tfFilter === tf
                    ? 'bg-white/[0.16] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf === 'ALL' ? 'Both' : tf}
              </button>
            ))}
          </div>
        </div>

        {filteredCalls.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <p className="text-sm font-semibold text-white">No Initial Calls logged for this filter yet</p>
            <p className="max-w-md text-xs text-slate-400">
              Trigger an Initial Call scan above to evaluate {activeSymbol} ({timeframe}) through the intentional UP/DOWN meter and risk middleware.
            </p>
            <button
              type="button"
              onClick={onTriggerInitialCall}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Trigger Initial Call</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[11px] text-slate-400">
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-3 py-2.5">Asset</th>
                  <th className="px-3 py-2.5">Signal</th>
                  <th className="px-3 py-2.5 text-right">Entry</th>
                  <th className="px-3 py-2.5 text-right">Target / Stop</th>
                  <th className="px-3 py-2.5 text-right">Move</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredCalls.map((c) => {
                  const liveSpot = prices[c.symbol]?.price;
                  const move =
                    c.outcome === 'OPEN' && liveSpot && c.entryPrice > 0
                      ? ((liveSpot - c.entryPrice) / c.entryPrice) * 100 * (c.direction === 'BUY' ? 1 : -1)
                      : c.pnlPct;

                  return (
                    <tr key={c.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-slate-400">
                        {new Date(c.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="font-semibold text-white">{c.symbol}</span>{' '}
                        <span className="font-mono text-[11px] text-slate-400">{c.timeframe}</span>
                        <span
                          className={`ml-1.5 font-mono text-[9px] font-bold ${
                            (c.mode ?? 'PAPER') === 'REAL' ? 'text-[#FF5C77]' : 'text-slate-500'
                          }`}
                        >
                          {c.mode ?? 'PAPER'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center font-mono font-bold ${
                              c.direction === 'BUY' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                            }`}
                          >
                            {c.direction === 'BUY' ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
                            {c.direction === 'BUY' ? 'UP' : 'DOWN'}
                          </span>
                          <span className="truncate max-w-[200px] text-slate-300" title={c.headline}>
                            {c.headline}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                        {formatPriceRaw(c.entryPrice)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="text-[#00F090]">{formatPriceRaw(c.targetPrice)}</span>
                        <span className="mx-1 text-slate-600">/</span>
                        <span className="text-[#FF2A4D]">{formatPriceRaw(c.stopPrice)}</span>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold tabular-nums ${
                          move === null || move === undefined
                            ? 'text-slate-500'
                            : move >= 0
                            ? 'text-[#00F090]'
                            : 'text-[#FF2A4D]'
                        }`}
                      >
                        {move !== null && move !== undefined
                          ? `${move >= 0 ? '+' : ''}${move.toFixed(2)}%`
                          : '—'}
                      </td>
                      <td
                        className={`px-3 py-3 font-mono font-semibold ${
                          c.outcome === 'WIN'
                            ? 'text-[#00F090]'
                            : c.outcome === 'LOSS'
                            ? 'text-[#FF2A4D]'
                            : 'text-slate-300'
                        }`}
                      >
                        {c.outcome}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Mark win"
                            onClick={() => onResolveCall(c.id, 'WIN')}
                            className="rounded p-1 text-slate-400 hover:bg-[#00F090]/15 hover:text-[#00F090]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Mark loss"
                            onClick={() => onResolveCall(c.id, 'LOSS')}
                            className="rounded p-1 text-slate-400 hover:bg-[#FF2A4D]/15 hover:text-[#FF2A4D]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Void call"
                            onClick={() => onResolveCall(c.id, 'VOID')}
                            className="rounded p-1 text-slate-400 hover:bg-white/[0.1] hover:text-white"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete call"
                            onClick={() => onDeleteCall(c.id)}
                            className="rounded p-1 text-slate-500 hover:bg-[#FF2A4D]/15 hover:text-[#FF2A4D]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
