import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Crosshair,
  Plus,
  Search,
  Trash2,
  Waves,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AccuracySummary,
  CallCategory,
  CallOutcome,
  ExecutionMode,
  MarketInterval,
  MarketPrice,
  TRACKED_MARKETS,
  TrackedCallEntry,
} from '../types/jarvis';
import { CALL_CATEGORIES, CALL_CATEGORY_META, computeAccuracySummary } from '../lib/callTracker';
import { formatPriceRaw } from '../lib/marketEngine';

const CATEGORY_ICON: Record<CallCategory, React.ComponentType<{ className?: string }>> = {
  SNIPE: Crosshair,
  WHALE: Activity,
  LIQUIDITY_SWEEP: Waves,
  SCALP: Zap,
  INITIAL_CALL: ArrowUpRight,
};

const CATEGORY_CARD_CLASS: Record<CallCategory, string> = {
  SNIPE: 'hud-glass-cyan',
  WHALE: 'hud-glass-violet',
  LIQUIDITY_SWEEP: 'hud-glass-amber',
  SCALP: 'hud-glass',
  INITIAL_CALL: 'hud-glass-cyan',
};

interface AccuracySummaryStripProps {
  summary: AccuracySummary;
  onOpenTracker: () => void;
}

export const AccuracySummaryStrip: React.FC<AccuracySummaryStripProps> = ({
  summary,
  onOpenTracker,
}) => {
  return (
    <div className="hud-glass hud-corner-frame rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#00D4FF]">
            Real-Time Win / Accuracy Tracker
          </p>
          <h2 className="font-display text-base font-bold text-white">
            Call Accuracy — Snipe · Whale · Sweep · Scalp · Initial
          </h2>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right font-mono tabular-nums">
            <p className="text-[10px] uppercase text-slate-400">Overall Accuracy</p>
            <p className="text-lg font-bold text-white">
              {summary.resolved > 0 ? `${summary.accuracyPct.toFixed(1)}%` : '—'}{' '}
              <span className="text-xs font-normal text-slate-400">
                ({summary.wins}W/{summary.losses}L · {summary.open} open)
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTracker}
            className="whitespace-nowrap rounded-lg border border-[#00D4FF]/45 bg-[#00D4FF]/12 px-3.5 py-2 text-xs font-semibold text-[#7CE8FF] hover:bg-[#00D4FF]/22 transition-colors"
          >
            Open Tracker
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CALL_CATEGORIES.map((cat) => {
          const stat = summary.byCategory[cat];
          const meta = CALL_CATEGORY_META[cat];
          const Icon = CATEGORY_ICON[cat];
          const widthPct = stat.resolved > 0 ? Math.max(4, stat.accuracyPct) : 0;

          return (
            <button
              key={cat}
              type="button"
              onClick={onOpenTracker}
              className={`${CATEGORY_CARD_CLASS[cat]} rounded-lg p-3.5 text-left transition-transform hover:-translate-y-0.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Icon className="h-3.5 w-3.5" />
                  <span>{meta.label}</span>
                </span>
                <span
                  className="font-mono text-base font-bold tabular-nums"
                  style={{ color: meta.accentHex }}
                >
                  {stat.resolved > 0 ? `${stat.accuracyPct.toFixed(1)}%` : '—'}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full transition-all duration-500"
                  style={{ width: `${widthPct}%`, backgroundColor: meta.accentHex }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[10px] tabular-nums text-slate-300">
                <span>
                  {stat.wins}W · {stat.losses}L · {stat.open} Open
                </span>
                <span>
                  {stat.resolved > 0
                    ? `Avg ${stat.avgPnlPct >= 0 ? '+' : ''}${stat.avgPnlPct.toFixed(2)}%`
                    : `${stat.total} logged`}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface WinAccuracyTrackerViewProps {
  calls: TrackedCallEntry[];
  summary: AccuracySummary;
  activeSymbol: string;
  timeframe: MarketInterval;
  prices: Record<string, MarketPrice>;
  onLogCall: (entry: {
    category: CallCategory;
    mode?: ExecutionMode;
    symbol: string;
    timeframe: MarketInterval;
    direction: 'BUY' | 'SELL';
    entryPrice: number;
    targetPrice: number;
    stopPrice: number;
    confidencePct: number;
    headline: string;
    detail: string;
    source: string;
    force?: boolean;
  }) => Promise<void> | void;
  onResolveCall: (id: string, outcome: CallOutcome, exitPrice?: number) => Promise<void> | void;
  onDeleteCall: (id: string) => Promise<void> | void;
  onTriggerInitialCall: () => void;
  onAutoResolveNow: () => void;
}

export const WinAccuracyTrackerView: React.FC<WinAccuracyTrackerViewProps> = ({
  calls,
  summary,
  activeSymbol,
  timeframe,
  prices,
  onLogCall,
  onResolveCall,
  onDeleteCall,
  onTriggerInitialCall,
  onAutoResolveNow,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CallCategory>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | CallOutcome>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | ExecutionMode>('ALL');
  const [search, setSearch] = useState('');

  // Quick manual log form
  const [logCategory, setLogCategory] = useState<CallCategory>('SNIPE');
  const [logMode, setLogMode] = useState<ExecutionMode>('PAPER');
  const [logSymbol, setLogSymbol] = useState(activeSymbol);
  const [logTf, setLogTf] = useState<MarketInterval>(timeframe);
  const [logDirection, setLogDirection] = useState<'BUY' | 'SELL'>('BUY');
  const [logConfidence, setLogConfidence] = useState('78');
  const [logHeadline, setLogHeadline] = useState('');

  const paperSummary = useMemo(
    () => computeAccuracySummary(calls.filter((c) => (c.mode ?? 'PAPER') === 'PAPER')),
    [calls]
  );
  const realSummary = useMemo(
    () => computeAccuracySummary(calls.filter((c) => c.mode === 'REAL')),
    [calls]
  );

  const filteredCalls = useMemo(() => {
    const q = search.trim().toLowerCase();
    const seen = new Set<string>();
    return calls.filter((c) => {
      if (!c || !c.id || seen.has(c.id)) return false;
      const entryMode: ExecutionMode = c.mode ?? 'PAPER';
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      if (outcomeFilter !== 'ALL' && c.outcome !== outcomeFilter) return false;
      if (modeFilter !== 'ALL' && entryMode !== modeFilter) return false;
      if (q) {
        const hay = `${c.symbol} ${c.category} ${entryMode} ${c.headline} ${c.source} ${c.direction}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      seen.add(c.id);
      return true;
    });
  }, [calls, categoryFilter, outcomeFilter, modeFilter, search]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const spot = prices[logSymbol]?.price ?? 0;
    const entryPrice = spot > 0 ? spot : 1;
    const movePct =
      logCategory === 'SNIPE'
        ? 0.016
        : logCategory === 'SCALP'
        ? 0.008
        : logCategory === 'WHALE'
        ? 0.012
        : 0.014;
    const stopPct = logCategory === 'SCALP' ? 0.005 : 0.009;
    const targetPrice =
      logDirection === 'BUY' ? entryPrice * (1 + movePct) : entryPrice * (1 - movePct);
    const stopPrice =
      logDirection === 'BUY' ? entryPrice * (1 - stopPct) : entryPrice * (1 + stopPct);

    await onLogCall({
      category: logCategory,
      mode: logMode,
      symbol: logSymbol,
      timeframe: logTf,
      direction: logDirection,
      entryPrice,
      targetPrice,
      stopPrice,
      confidencePct: Math.max(8, Math.min(96, Number(logConfidence) || 72)),
      headline:
        logHeadline.trim() ||
        `${logSymbol} ${logTf} ${CALL_CATEGORY_META[logCategory].shortLabel} ${logDirection}`,
      detail: `Logged from Win/Accuracy Tracker (${logMode} ledger) at spot ${formatPriceRaw(entryPrice)}.`,
      source: 'Manual HUD Log',
      force: true,
    });
    setLogHeadline('');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="hud-glass hud-corner-frame rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-wider text-[#00D4FF]">
              Live Persistent Telemetry · Auto-Synced to Server Ledger
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Win / Accuracy Tracker
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Logs every live <strong className="text-[#00D4FF]">Snipe</strong>,{' '}
              <strong className="text-[#B388FF]">Whale</strong>,{' '}
              <strong className="text-[#FFB800]">Liquidity Sweep</strong>,{' '}
              <strong className="text-slate-100">Scalp</strong>, and{' '}
              <strong className="text-[#00F090]">Initial Call</strong> with independent Paper vs. Real Money ledger tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onAutoResolveNow}
              className="whitespace-nowrap rounded-lg border border-white/[0.15] bg-black/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#00F090]/55 hover:text-[#00F090] transition-colors"
            >
              Check Open Targets
            </button>
            <button
              type="button"
              onClick={onTriggerInitialCall}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110 shadow-[0_0_24px_rgba(0,212,255,0.4)] transition-all"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Run Initial Call Scan</span>
            </button>
          </div>
        </div>

        {/* Overall KPI Row */}
        <div className="grid gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-2 lg:grid-cols-5 font-mono tabular-nums">
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-3.5">
            <p className="text-[10px] uppercase text-slate-400">Overall Accuracy</p>
            <p className="mt-1 text-2xl font-bold text-[#00F090]">
              {summary.resolved > 0 ? `${summary.accuracyPct.toFixed(1)}%` : '—'}
            </p>
            <p className="text-[10px] text-slate-500">
              {summary.resolved > 0
                ? `95% CI: ${summary.ciLowPct}%–${summary.ciHighPct}%`
                : 'Awaiting resolved calls'}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-3.5">
            <p className="text-[10px] uppercase text-slate-400">Total Logged</p>
            <p className="mt-1 text-2xl font-bold text-white">{summary.total}</p>
            <p className="text-[10px] text-slate-500">{summary.voids} voided</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-3.5">
            <p className="text-[10px] uppercase text-slate-400">Open Tracking</p>
            <p className="mt-1 text-2xl font-bold text-[#00D4FF]">{summary.open}</p>
            <p className="text-[10px] text-slate-500">Auto-checks target/stop</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-3.5">
            <p className="text-[10px] uppercase text-slate-400">Wins / Losses</p>
            <p className="mt-1 text-2xl font-bold text-white">
              <span className="text-[#00F090]">{summary.wins}</span>
              <span className="mx-1 text-slate-600">/</span>
              <span className="text-[#FF2A4D]">{summary.losses}</span>
            </p>
            <p className="text-[10px] text-slate-500">{summary.resolved} resolved total</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-3.5">
            <p className="text-[10px] uppercase text-slate-400">Avg Resolved Move</p>
            <p
              className={`mt-1 text-2xl font-bold ${
                summary.avgPnlPct > 0
                  ? 'text-[#00F090]'
                  : summary.avgPnlPct < 0
                  ? 'text-[#FF2A4D]'
                  : 'text-slate-300'
              }`}
            >
              {summary.resolved > 0
                ? `${summary.avgPnlPct >= 0 ? '+' : ''}${summary.avgPnlPct.toFixed(2)}%`
                : '—'}
            </p>
            <p className="text-[10px] text-slate-500">Spot move direction-adjusted</p>
          </div>
        </div>
      </div>

      {/* Paper vs Real Money Accuracy Separation */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="hud-glass rounded-xl p-4 flex items-center justify-between gap-4 border border-[#00D4FF]/25">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#00D4FF]">Paper Calls Ledger</p>
            <p className="mt-0.5 text-sm font-bold text-white">
              {paperSummary.total} logged · {paperSummary.wins}W / {paperSummary.losses}L · {paperSummary.open} open
            </p>
            <p className="font-mono text-[10px] text-slate-400">
              Feeds the 200-call paper qualification gate
            </p>
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#00D4FF]">
            {paperSummary.resolved > 0 ? `${paperSummary.accuracyPct.toFixed(1)}%` : '—'}
          </p>
        </div>

        <div className="hud-glass rounded-xl p-4 flex items-center justify-between gap-4 border border-[#FF2A4D]/30">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#FF5C77]">Real Money Ledger (Simulated)</p>
            <p className="mt-0.5 text-sm font-bold text-white">
              {realSummary.total} logged · {realSummary.wins}W / {realSummary.losses}L · {realSummary.open} open
            </p>
            <p className="font-mono text-[10px] text-slate-400">
              Tracked separately — no live exchange routing connected
            </p>
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#FF5C77]">
            {realSummary.resolved > 0 ? `${realSummary.accuracyPct.toFixed(1)}%` : '—'}
          </p>
        </div>
      </div>

      {/* Category Breakdown Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {CALL_CATEGORIES.map((cat) => {
          const stat = summary.byCategory[cat];
          const meta = CALL_CATEGORY_META[cat];
          const Icon = CATEGORY_ICON[cat];
          const barPct = stat.resolved > 0 ? Math.max(4, stat.accuracyPct) : 0;

          return (
            <div
              key={cat}
              className={`${CATEGORY_CARD_CLASS[cat]} rounded-xl p-5 space-y-3`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
                    <Icon className="h-4 w-4" />
                    <span>{meta.label}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{meta.description}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <p className="text-2xl font-bold" style={{ color: meta.accentHex }}>
                    {stat.resolved > 0 ? `${stat.accuracyPct.toFixed(1)}%` : '—'}
                  </p>
                  <p className="text-[10px] text-slate-400">Accuracy</p>
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.09]">
                <div
                  className="h-full transition-all duration-500"
                  style={{ width: `${barPct}%`, backgroundColor: meta.accentHex }}
                />
              </div>

              <div className="grid grid-cols-4 gap-2 pt-1 font-mono text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-400">Wins</span>
                  <p className="font-bold text-[#00F090]">{stat.wins}</p>
                </div>
                <div>
                  <span className="text-slate-400">Losses</span>
                  <p className="font-bold text-[#FF2A4D]">{stat.losses}</p>
                </div>
                <div>
                  <span className="text-slate-400">Open</span>
                  <p className="font-bold text-white">{stat.open}</p>
                </div>
                <div>
                  <span className="text-slate-400">Avg %</span>
                  <p
                    className={`font-bold ${
                      stat.avgPnlPct > 0
                        ? 'text-[#00F090]'
                        : stat.avgPnlPct < 0
                        ? 'text-[#FF2A4D]'
                        : 'text-slate-300'
                    }`}
                  >
                    {stat.resolved > 0
                      ? `${stat.avgPnlPct >= 0 ? '+' : ''}${stat.avgPnlPct.toFixed(2)}%`
                      : '—'}
                  </p>
                </div>
              </div>
              {stat.resolved > 0 && (
                <p className="font-mono text-[10px] tabular-nums text-slate-400">
                  Wilson 95% CI: {stat.ciLowPct}% – {stat.ciHighPct}% (n={stat.resolved})
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Log Call Form */}
      <form onSubmit={handleManualSubmit} className="hud-glass rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-white">Log Call Entry</h3>
          <span className="font-mono text-[11px] text-slate-400">
            Uses live spot price for {logSymbol} (
            {prices[logSymbol] ? formatPriceRaw(prices[logSymbol].price) : 'loading'})
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <select
            value={logCategory}
            onChange={(e) => setLogCategory(e.target.value as CallCategory)}
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          >
            <option value="SNIPE">Snipe Call</option>
            <option value="WHALE">Whale Call</option>
            <option value="LIQUIDITY_SWEEP">Liquidity Sweep</option>
            <option value="SCALP">Scalp Call</option>
            <option value="INITIAL_CALL">Initial Call</option>
          </select>

          <select
            value={logMode}
            onChange={(e) => setLogMode(e.target.value as ExecutionMode)}
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          >
            <option value="PAPER">Paper Mode</option>
            <option value="REAL">Real Ledger</option>
          </select>

          <select
            value={logSymbol}
            onChange={(e) => setLogSymbol(e.target.value)}
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          >
            {TRACKED_MARKETS.map((m) => (
              <option key={m.symbol} value={m.symbol}>
                {m.symbol}
              </option>
            ))}
          </select>

          <select
            value={logTf}
            onChange={(e) => setLogTf(e.target.value as MarketInterval)}
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          >
            <option value="5m">5m</option>
            <option value="15m">15m</option>
          </select>

          <select
            value={logDirection}
            onChange={(e) => setLogDirection(e.target.value as 'BUY' | 'SELL')}
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          >
            <option value="BUY">BUY / UP</option>
            <option value="SELL">SELL / DOWN</option>
          </select>

          <input
            type="number"
            min={8}
            max={96}
            value={logConfidence}
            onChange={(e) => setLogConfidence(e.target.value)}
            placeholder="Conf %"
            className="rounded-lg border border-white/[0.12] bg-black/55 px-3 py-2 font-mono text-xs text-white focus:border-[#00D4FF] focus:outline-none"
          />

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF4766] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Log Call</span>
          </button>
        </div>
        <input
          type="text"
          value={logHeadline}
          onChange={(e) => setLogHeadline(e.target.value)}
          placeholder="Optional call note (e.g., Large bid wall absorbed sell sweep at round low)"
          className="w-full rounded-lg border border-white/[0.1] bg-black/55 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
        />
      </form>

      {/* Filter Toolbar + High-Density Log Table */}
      <div className="hud-glass rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...CALL_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#00D4FF]/20 text-[#7CE8FF] border border-[#00D4FF]/50'
                    : 'text-slate-400 border border-transparent hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {cat === 'ALL' ? 'All Calls' : CALL_CATEGORY_META[cat].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'ALL' | ExecutionMode)}
              className="rounded-md border border-white/[0.12] bg-black/55 px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#00D4FF] focus:outline-none"
            >
              <option value="ALL">Paper + Real</option>
              <option value="PAPER">Paper Only</option>
              <option value="REAL">Real Only</option>
            </select>

            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as 'ALL' | CallOutcome)}
              className="rounded-md border border-white/[0.12] bg-black/55 px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#00D4FF] focus:outline-none"
            >
              <option value="ALL">All Outcomes</option>
              <option value="OPEN">Open</option>
              <option value="WIN">Wins</option>
              <option value="LOSS">Losses</option>
              <option value="VOID">Void</option>
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search symbol or call..."
                className="w-44 rounded-md border border-white/[0.12] bg-black/55 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredCalls.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <p className="text-sm font-semibold text-white">No tracked calls match this view yet.</p>
              <p className="max-w-md text-xs text-slate-400">
                Live snipe calls, whale walls, and liquidity sweeps are logged automatically as they fire, or click below to trigger your initial scan right now.
              </p>
              <button
                type="button"
                onClick={onTriggerInitialCall}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Log Initial Call</span>
              </button>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Market</th>
                  <th className="px-3 py-2.5">Side</th>
                  <th className="px-3 py-2.5 text-right">Entry</th>
                  <th className="px-3 py-2.5 text-right">Target / Stop</th>
                  <th className="px-3 py-2.5 text-right">Move %</th>
                  <th className="px-3 py-2.5 text-right">Conf.</th>
                  <th className="px-3 py-2.5">Outcome</th>
                  <th className="px-4 py-2.5 text-right">Resolve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredCalls.map((c) => {
                  const meta = CALL_CATEGORY_META[c.category];
                  const Icon = CATEGORY_ICON[c.category];
                  const liveSpot = prices[c.symbol]?.price;
                  const liveMove =
                    c.outcome === 'OPEN' && liveSpot && c.entryPrice > 0
                      ? ((liveSpot - c.entryPrice) / c.entryPrice) * 100 * (c.direction === 'BUY' ? 1 : -1)
                      : c.pnlPct;

                  return (
                    <tr key={c.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-slate-400">
                        {new Date(c.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 font-mono text-[11px] font-bold"
                            style={{ color: meta.accentHex }}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{meta.shortLabel}</span>
                          </span>
                          <span
                            className={`font-mono text-[9px] font-bold ${
                              (c.mode ?? 'PAPER') === 'REAL' ? 'text-[#FF5C77]' : 'text-slate-500'
                            }`}
                          >
                            {c.mode ?? 'PAPER'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-white whitespace-nowrap">
                          {c.symbol}{' '}
                          <span className="font-mono text-[10px] font-normal text-slate-400">
                            {c.timeframe}
                          </span>
                        </p>
                        <p className="max-w-[210px] truncate text-[11px] text-slate-400" title={c.headline}>
                          {c.headline}
                        </p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-0.5 font-mono font-bold ${
                            c.direction === 'BUY' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                          }`}
                        >
                          {c.direction === 'BUY' ? (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5" />
                          )}
                          {c.direction}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatPriceRaw(c.entryPrice)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="text-[#00F090]">{formatPriceRaw(c.targetPrice)}</span>
                        <span className="mx-1 text-slate-600">/</span>
                        <span className="text-[#FF2A4D]">{formatPriceRaw(c.stopPrice)}</span>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          liveMove === null || liveMove === undefined
                            ? 'text-slate-500'
                            : liveMove >= 0
                            ? 'text-[#00F090]'
                            : 'text-[#FF2A4D]'
                        }`}
                      >
                        {liveMove !== null && liveMove !== undefined
                          ? `${liveMove >= 0 ? '+' : ''}${liveMove.toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                        {c.confidencePct}%
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`font-mono text-[11px] font-bold ${
                            c.outcome === 'WIN'
                              ? 'text-[#00F090]'
                              : c.outcome === 'LOSS'
                              ? 'text-[#FF2A4D]'
                              : c.outcome === 'VOID'
                              ? 'text-slate-400'
                              : 'text-[#00D4FF]'
                          }`}
                        >
                          {c.outcome}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Mark Win"
                            onClick={() =>
                              void onResolveCall(c.id, 'WIN', liveSpot && c.outcome === 'OPEN' ? liveSpot : c.targetPrice)
                            }
                            className="rounded p-1 text-slate-400 hover:bg-[#00F090]/15 hover:text-[#00F090]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Mark Loss"
                            onClick={() =>
                              void onResolveCall(c.id, 'LOSS', liveSpot && c.outcome === 'OPEN' ? liveSpot : c.stopPrice)
                            }
                            className="rounded p-1 text-slate-400 hover:bg-[#FF2A4D]/15 hover:text-[#FF2A4D]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Mark Void"
                            onClick={() => void onResolveCall(c.id, 'VOID')}
                            className="rounded p-1 text-slate-400 hover:bg-white/[0.1] hover:text-amber-300"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete Call"
                            onClick={() => void onDeleteCall(c.id)}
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
          )}
        </div>
      </div>
    </div>
  );
};
