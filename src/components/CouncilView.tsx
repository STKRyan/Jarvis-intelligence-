import React, { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Brain,
  Gavel,
  Loader2,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  Wind,
} from 'lucide-react';
import { ConsensusEvaluation, StrategyTag, ThreeBrainAuditResult } from '../types/jarvis';

interface CouncilViewProps {
  activeSymbol: string;
  timeframe: string;
  consensus: ConsensusEvaluation;
  auditResult: ThreeBrainAuditResult | null;
  loading: boolean;
  error: string | null;
  onRunAudit: (customPrompt?: string) => void;
  onSpeakText: (text: string, severity: 'info' | 'warning' | 'critical' | 'success') => void;
  onQuickPaperTrade?: (direction: 'LONG' | 'SHORT', strategy: StrategyTag, reason: string) => void;
  onOpenBible?: () => void;
}

const PHASE_STYLE: Record<string, { color: string; bg: string; border: string }> = {
  INHALE_COIL: { color: '#00D4FF', bg: 'rgba(0,212,255,0.10)', border: 'rgba(0,212,255,0.40)' },
  EXHALE_EXPANSION: { color: '#00F090', bg: 'rgba(0,240,144,0.10)', border: 'rgba(0,240,144,0.40)' },
  GASP_EXHAUSTION: { color: '#FF6A00', bg: 'rgba(255,106,0,0.12)', border: 'rgba(255,106,0,0.45)' },
  STEADY_TREND: { color: '#FFB800', bg: 'rgba(255,184,0,0.08)', border: 'rgba(255,184,0,0.35)' },
  CHOP_SHALLOW: { color: '#94A3B8', bg: 'rgba(148,163,184,0.08)', border: 'rgba(148,163,184,0.25)' },
};

export const CouncilView: React.FC<CouncilViewProps> = ({
  activeSymbol,
  timeframe,
  consensus,
  auditResult,
  loading,
  error,
  onRunAudit,
  onSpeakText,
  onQuickPaperTrade,
  onOpenBible,
}) => {
  const [question, setQuestion] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRunAudit(question.trim() || undefined);
  };

  const b = consensus.breathing;
  const phaseStyle = PHASE_STYLE[b.phase] ?? PHASE_STYLE.CHOP_SHALLOW;

  const confPct = consensus.confidencePct;
  const confColor =
    consensus.finalCall === 'BUY'
      ? '#00F090'
      : consensus.finalCall === 'SELL'
      ? '#FF2A4D'
      : consensus.finalCall === 'WATCH'
      ? '#00D4FF'
      : '#FFB800';

  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - confPct / 100);

  const totalForce = Math.max(1, consensus.bullStrengthPct + consensus.bearStrengthPct);
  const bullShare = Math.round((consensus.bullStrengthPct / totalForce) * 100);
  const bearShare = 100 - bullShare;

  const canQuickBuy =
    consensus.finalCall === 'BUY' ||
    (consensus.finalCall === 'WATCH' && b.earlyMoveBias === 'UP');
  const canQuickSell =
    consensus.finalCall === 'SELL' ||
    (consensus.finalCall === 'WATCH' && b.earlyMoveBias === 'DOWN');

  return (
    <div className="space-y-6">
      {/* Courtroom Verdict + Confidence % Gauge */}
      <div className="neon-crimson-panel relative overflow-hidden rounded-xl p-6 space-y-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/[0.06]">
          <div className="signal-scan-line h-full w-1/2 bg-gradient-to-r from-transparent via-[#FF2A4D] to-transparent" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5C77]">
              <Gavel className="h-4 w-4" />
              <span>6-BRAIN COURTROOM · NO MAJORITY VOTING · BINDING RISK VETO</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              <span style={{ color: confColor }}>
                {consensus.verdictLabel ?? consensus.finalCall}
              </span>{' '}
              <span className="text-slate-400 font-medium text-lg">
                · {activeSymbol} {timeframe}
              </span>
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              {consensus.vetoSummary} · Market Quality:{' '}
              <strong className="text-white">{consensus.marketQuality}</strong> ·{' '}
              {consensus.vetoCount > 0 ? `${consensus.vetoCount} active veto(s)` : 'Zero vetoes'}
            </p>
            <p className="text-[11px] text-slate-400">
              Evidence alignment score — <strong className="text-slate-200">NOT a calibrated win probability</strong> or profit guarantee.
            </p>

            {/* Snipe Quality Gate Criteria */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-[11px] font-mono tabular-nums">
              <span
                className={`inline-flex items-center gap-1.5 font-bold ${
                  consensus.snipeGatePassed ? 'text-[#00F090]' : 'text-[#FF5C77]'
                }`}
              >
                {consensus.snipeGatePassed ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                SNIPE GATE: {consensus.snipeGatePassed ? 'PASSED' : 'BLOCKED'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">
                Brains: {consensus.supportingBrainCount ?? 0}/2+ · Score ≥78% · Flip &lt;50% · Live Contracts · 0 Vetoes
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {onQuickPaperTrade && canQuickBuy && (
                <button
                  type="button"
                  onClick={() =>
                    onQuickPaperTrade(
                      'LONG',
                      consensus.setupType === 'NONE' ? 'SCALP' : consensus.setupType,
                      `6-Brain Courtroom (${confPct}%): ${consensus.vetoSummary}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F090] px-4 py-2 text-xs font-bold text-black hover:brightness-110"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>Paper BUY ({confPct}% Conf.)</span>
                </button>
              )}
              {onQuickPaperTrade && canQuickSell && (
                <button
                  type="button"
                  onClick={() =>
                    onQuickPaperTrade(
                      'SHORT',
                      consensus.setupType === 'NONE' ? 'SCALP' : consensus.setupType,
                      `6-Brain Courtroom (${confPct}%): ${consensus.vetoSummary}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                >
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  <span>Paper SELL ({confPct}% Conf.)</span>
                </button>
              )}
              {onOpenBible && (
                <button
                  type="button"
                  onClick={onOpenBible}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-black/45 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#00D4FF]/60 hover:text-white"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[#00D4FF]" />
                  <span>Knowledge Bible</span>
                </button>
              )}
            </div>
          </div>

          {/* Evidence-Weighted Confidence Ring + Flip Risk */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="relative h-28 w-28 shrink-0">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke={confColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-bold tabular-nums text-white">
                  {confPct}%
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Align
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-black/45 px-3 py-1.5 text-center font-mono text-[11px] tabular-nums">
              <span className="text-slate-400">Flip Risk: </span>
              <span
                className={`font-bold ${
                  (consensus.flipRiskPct ?? 50) >= 62
                    ? 'text-[#FF2A4D]'
                    : (consensus.flipRiskPct ?? 50) >= 45
                    ? 'text-[#FFB800]'
                    : 'text-[#00F090]'
                }`}
              >
                {consensus.flipRiskPct ?? '—'}%
              </span>
            </div>
          </div>
        </div>

        {/* Confidence Formula Breakdown */}
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/[0.07] pt-3.5 text-[11px] font-mono tabular-nums">
          {consensus.confidenceBreakdown.map((f, idx) => (
            <span
              key={`${f.label}-${idx}`}
              className={
                f.delta > 0
                  ? 'text-[#00F090]'
                  : f.delta < 0
                  ? 'text-[#FF5C77]'
                  : 'text-slate-400'
              }
            >
              {f.delta > 0 && idx > 0 ? '+' : ''}
              {f.delta} {f.label}
            </span>
          ))}
        </div>
      </div>

      {/* Market Breathing & Pre-Move Early-Warning Radar */}
      <div className="obsidian-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wind className="h-5 w-5" style={{ color: phaseStyle.color }} />
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Market Breathing &amp; Pre-Move Radar ({timeframe})
              </h3>
              <p className="text-xs text-slate-400">{b.headline}</p>
            </div>
          </div>
          <span
            className="rounded-lg border px-3 py-1 font-mono text-xs font-bold"
            style={{
              color: phaseStyle.color,
              backgroundColor: phaseStyle.bg,
              borderColor: phaseStyle.border,
            }}
          >
            {b.phaseLabel.toUpperCase()}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs font-mono tabular-nums">
          <div className="rounded-lg border border-white/[0.06] bg-black/45 p-3">
            <p className="text-[10px] text-slate-500">Coil / Energy</p>
            <p className="mt-1 text-lg font-bold text-white">{b.energyScore}/100</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full transition-all duration-500"
                style={{ width: `${b.energyScore}%`, backgroundColor: phaseStyle.color }}
              />
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-black/45 p-3">
            <p className="text-[10px] text-slate-500">Range Compression</p>
            <p className="mt-1 text-lg font-bold text-white">
              {(b.compressionRatio * 100).toFixed(0)}%
            </p>
            <p className="text-[10px] text-slate-400">
              {b.compressionRatio <= 0.74 ? 'Squeezed tight' : b.compressionRatio >= 1.32 ? 'Expanding' : 'Normal'}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-black/45 p-3">
            <p className="text-[10px] text-slate-500">Volume Pulse</p>
            <p className="mt-1 text-lg font-bold text-white">{b.volumePulse.toFixed(2)}x</p>
            <p className="text-[10px] text-slate-400">vs baseline</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-black/45 p-3">
            <p className="text-[10px] text-slate-500">Taker Flow Delta</p>
            <p
              className={`mt-1 text-lg font-bold ${
                b.takerDeltaPct >= 10
                  ? 'text-[#00F090]'
                  : b.takerDeltaPct <= -10
                  ? 'text-[#FF2A4D]'
                  : 'text-slate-300'
              }`}
            >
              {b.takerDeltaPct >= 0 ? '+' : ''}
              {b.takerDeltaPct}
            </p>
            <p className="text-[10px] text-slate-400">Buy vs Sell aggression</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-black/45 p-3">
            <p className="text-[10px] text-slate-500">Early Tilt</p>
            <p
              className={`mt-1 text-lg font-bold ${
                b.earlyMoveBias === 'UP'
                  ? 'text-[#00F090]'
                  : b.earlyMoveBias === 'DOWN'
                  ? 'text-[#FF2A4D]'
                  : 'text-slate-400'
              }`}
            >
              {b.earlyMoveBias}
            </p>
            <p className="text-[10px] text-slate-400">{b.fluctuationBps} bps avg swing</p>
          </div>
        </div>

        {b.earlyWarningSignals.length > 0 && (
          <div className="grid gap-1.5 border-t border-white/[0.06] pt-3 text-xs text-slate-300 sm:grid-cols-2">
            {b.earlyWarningSignals.map((sig, i) => (
              <p key={i} className="flex items-start gap-2">
                <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: phaseStyle.color }} />
                <span>{sig}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Prosecution vs Defense Clash Bar */}
      <div className="obsidian-panel rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-[#00F090]">
            <Scale className="h-4 w-4" />
            Prosecution (Bull Case): {consensus.bullStrengthPct}%
          </span>
          <span className="text-[#FF2A4D]">
            Defense (Bear / Trap Risk): {consensus.bearStrengthPct}%
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full bg-gradient-to-r from-[#00F090] to-[#00D4FF] transition-all duration-500"
            style={{ width: `${bullShare}%` }}
          />
          <div
            className="h-full bg-gradient-to-r from-[#FF6A00] to-[#FF2A4D] transition-all duration-500"
            style={{ width: `${bearShare}%` }}
          />
        </div>
        <div className="flex justify-between font-mono text-[11px] tabular-nums text-slate-500">
          <span>Bull Share {bullShare}%</span>
          <span>Bear / Trap Share {bearShare}%</span>
        </div>
      </div>

      {/* 6 Independent Courtroom Brain Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {consensus.brains.map((brain) => {
          const isVeto = brain.vetoIssued && brain.id !== 'kings5c';
          const score = brain.scorePct ?? 50;
          const dirColor =
            brain.direction === 'BUY'
              ? 'text-[#00F090]'
              : brain.direction === 'SELL'
              ? 'text-[#FF2A4D]'
              : 'text-slate-400';

          return (
            <div
              key={brain.id}
              className={`rounded-xl border p-4 space-y-3 text-xs ${
                isVeto
                  ? 'border-[#FF2A4D]/50 bg-[#FF2A4D]/[0.07]'
                  : 'border-white/[0.08] bg-[#0B0B10]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold text-white">{brain.brainName}</p>
                  {brain.roleLabel && (
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">
                      {brain.roleLabel}
                    </p>
                  )}
                </div>
                <span className={`font-mono text-xs font-bold shrink-0 ${dirColor}`}>
                  {brain.direction}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-400">
                    {brain.agreement} · {brain.confidence}
                  </span>
                  <span className="font-bold text-white">{score}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full transition-all duration-500 ${
                      brain.direction === 'BUY'
                        ? 'bg-[#00F090]'
                        : brain.direction === 'SELL'
                        ? 'bg-[#FF2A4D]'
                        : 'bg-[#FFB800]'
                    }`}
                    style={{ width: `${score}%` }}
                  />
                </div>
              </div>

              {brain.vetoIssued && brain.vetoReason && (
                <p className="flex items-start gap-1.5 rounded border border-[#FF2A4D]/35 bg-[#FF2A4D]/10 px-2.5 py-1.5 text-[#FF99AA] font-medium">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>VETO: {brain.vetoReason}</span>
                </p>
              )}

              {brain.supportingEvidence.length > 0 && (
                <div className="space-y-1 text-slate-300">
                  {brain.supportingEvidence.slice(0, 3).map((s, i) => (
                    <p key={i} className="leading-relaxed">
                      + {s}
                    </p>
                  ))}
                </div>
              )}

              {brain.opposingEvidence.length > 0 && (
                <div className="space-y-1 text-slate-500">
                  {brain.opposingEvidence.slice(0, 2).map((o, i) => (
                    <p key={i} className="leading-relaxed">
                      − {o}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Deep AI 6-Brain Courtroom Ruling */}
      <form
        onSubmit={handleSubmit}
        className="obsidian-panel rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Deep AI 6-Brain Courtroom Ruling
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Sends all 6 courtroom seats, market breathing state, live Polymarket/Kalshi odds, King’s 5 Candle Method, and your trade journal for high-thinking cross-examination.
            </p>
          </div>
          <span className="font-mono text-xs text-[#FF5C77]">High Thinking Mode</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Optional focus (e.g., Is BTC inhaling for a breakout UP or a sweep trap?)"
            className="flex-1 rounded-lg border border-white/[0.12] bg-black/60 px-4 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#FF2A4D] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#FF2A4D] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#FF4766] disabled:opacity-60 shadow-[0_0_20px_rgba(255,42,77,0.3)]"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
            <span>{loading ? 'Deliberating...' : 'Convene 6-Brain Audit'}</span>
          </button>
        </div>

        {error && (
          <p className="rounded-lg border border-[#FF2A4D]/35 bg-[#FF2A4D]/10 px-4 py-2.5 text-xs text-[#FF99AA]">
            {error}
          </p>
        )}
      </form>

      {auditResult && (
        <div className="obsidian-panel space-y-5 rounded-xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
            <div className="space-y-1 max-w-3xl">
              <p className="text-xs font-medium text-slate-400">
                Courtroom Ruling:{' '}
                <strong className="text-[#FF5C77]">{auditResult.call}</strong> ·{' '}
                {auditResult.status} · {auditResult.marketQuality} · Confidence{' '}
                {typeof auditResult.confidencePct === 'number'
                  ? `${auditResult.confidencePct}%`
                  : auditResult.confidence}
              </p>
              <h3 className="font-display text-xl font-bold text-white">
                {auditResult.headline}
              </h3>
              <p className="text-sm text-slate-300">{auditResult.voiceAlert}</p>
              {auditResult.breathingRead && (
                <p className="text-xs text-[#00D4FF]">Breathing Read: {auditResult.breathingRead}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                onSpeakText(
                  auditResult.voiceAlert,
                  auditResult.call === 'WAIT' || auditResult.call === 'INVALIDATED'
                    ? 'warning'
                    : 'info'
                )
              }
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-black/50 px-3.5 py-2 text-xs font-medium text-white hover:border-[#FF2A4D]/60"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#FF2A4D]" />
              <span>Speak Ruling</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-4 font-mono text-xs tabular-nums">
            <div>
              <span className="text-slate-500">Entry Zone</span>
              <p className="mt-0.5 text-white">{auditResult.entryZone}</p>
            </div>
            <div>
              <span className="text-slate-500">Take Profit</span>
              <p className="mt-0.5 text-[#00F090]">{auditResult.takeProfitLevel}</p>
            </div>
            <div>
              <span className="text-slate-500">Stop / Invalidation</span>
              <p className="mt-0.5 text-[#FF2A4D]">{auditResult.stopLossLevel}</p>
            </div>
            <div>
              <span className="text-slate-500">Risk / Reward</span>
              <p className="mt-0.5 text-[#FFB800]">{auditResult.riskRewardRatio}</p>
            </div>
          </div>

          <div className="grid gap-4 border-t border-white/[0.07] pt-4 md:grid-cols-2 text-xs leading-relaxed text-slate-300">
            <div>
              <p className="font-semibold text-[#FF5C77]">King’s 5 Candle Method Story</p>
              <p className="mt-1">{auditResult.kingsStory}</p>
            </div>
            <div>
              <p className="font-semibold text-[#FF5C77]">Evolution &amp; Statistical Note</p>
              <p className="mt-1">{auditResult.evolutionLesson}</p>
              <p className="mt-2 text-slate-400">{auditResult.statisticalNote}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
