import React, { useState } from 'react';
import { Download, Play, Repeat2, RotateCcw, Square, ThumbsDown, ThumbsUp } from 'lucide-react';
import {
  BotConfig,
  ConsensusEvaluation,
  MarketInterval,
  PaperTrade,
  SkipDecisionLog,
  StrategyTag,
} from '../types/jarvis';
import {
  computePerformanceMetrics,
  formatCountdown,
  formatPriceRaw,
  formatUsd,
  getRoundCountdown,
} from '../lib/marketEngine';

interface BotViewProps {
  activeSymbol: string;
  timeframe: MarketInterval;
  currentPrice: number;
  consensus: ConsensusEvaluation;
  config: BotConfig;
  cashBalanceUsd: number;
  bestWinStreak: number;
  bestBankrollUsd: number;
  historicalVotesCount: number;
  trades: PaperTrade[];
  skipLogs: SkipDecisionLog[];
  nowMs: number;
  onSelectTimeframe: (tf: MarketInterval) => void;
  onUpdateConfig: (next: BotConfig) => void;
  onResetCycle: () => void;
  onManualTrade: (direction: 'LONG' | 'SHORT', strategy: StrategyTag) => void;
  onFlipTrade: (id: string) => void;
  onCloseOpenTrade: (id: string) => void;
  onRateTrade: (id: string, rating: 'up' | 'down', note: string) => void;
  onEvaluateNow: () => void;
}

export const BotView: React.FC<BotViewProps> = ({
  activeSymbol,
  timeframe,
  currentPrice,
  consensus,
  config,
  cashBalanceUsd,
  bestWinStreak,
  bestBankrollUsd,
  historicalVotesCount,
  trades,
  skipLogs,
  nowMs,
  onSelectTimeframe,
  onUpdateConfig,
  onResetCycle,
  onManualTrade,
  onFlipTrade,
  onCloseOpenTrade,
  onRateTrade,
  onEvaluateNow,
}) => {
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [strategyPick, setStrategyPick] = useState<StrategyTag>('KINGS_5C');

  const stats = computePerformanceMetrics(trades);
  const openTrades = trades.filter((t) => t.status === 'OPEN');
  const closedTrades = trades.filter((t) => t.status !== 'OPEN');
  const timer = getRoundCountdown(timeframe, nowMs);

  const byStrategy: Array<{ key: StrategyTag; label: string }> = [
    { key: 'KINGS_5C', label: "King's 5C" },
    { key: 'SNIPE', label: 'Snipe' },
    { key: 'SCALP', label: 'Scalp' },
    { key: 'FLIP', label: 'Flip' },
  ];

  const handleExportCsv = () => {
    if (closedTrades.length === 0) return;
    const escape = (val: string | number | boolean | null | undefined) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'id',
      'timeframe',
      'symbol',
      'strategy',
      'direction',
      'status',
      'entryPrice',
      'exitPrice',
      'positionUsd',
      'feesPaidUsd',
      'slippageUsd',
      'netPnlUsd',
      'netPnlPct',
      'rMultiple',
      'originalPredictionWon',
      'openedAt',
      'closedAt',
      'postTradeAudit',
    ];
    const rows = closedTrades.map((t) =>
      [
        t.id,
        t.timeframe,
        t.symbol,
        t.strategy,
        t.direction,
        t.status,
        t.entryPrice,
        t.exitPrice ?? '',
        t.positionUsd.toFixed(2),
        t.feesPaidUsd.toFixed(4),
        t.slippageUsd.toFixed(4),
        t.pnlUsd.toFixed(4),
        t.pnlPct.toFixed(3),
        t.rMultiple.toFixed(3),
        t.originalPredictionWon ?? '',
        new Date(t.openedAt).toISOString(),
        t.closedAt ? new Date(t.closedAt).toISOString() : '',
        t.postTradeAudit,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarvis-${timeframe}-paper-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Honest Paper Mode & Timeframe Isolation Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-5 py-3.5 text-xs text-amber-200/90">
        <p className="max-w-3xl leading-relaxed">
          <strong className="font-semibold text-amber-300">Paper Trading Simulator ({timeframe} Isolated Ledger):</strong>{' '}
          All trades deduct simulated fees ({config.roundTripFeePct}%) and slippage ({config.slippagePct}%). No real-money orders are executed until verified across out-of-sample testing (n ≥ 200 trades).
          Historical votes preserved: <strong className="font-mono text-amber-200">{historicalVotesCount.toLocaleString()}</strong>.
        </p>

        <div className="flex items-center gap-2 shrink-0">
          {(['5m', '15m'] as MarketInterval[]).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onSelectTimeframe(tf)}
              className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                timeframe === tf
                  ? 'bg-[#D4A853] text-[#090B0E]'
                  : 'border border-white/[0.12] bg-[#090B0E] text-slate-300'
              }`}
            >
              {tf} Ledger
            </button>
          ))}
        </div>
      </div>

      {/* Wilson CI & Statistical Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">{timeframe} Paper Bankroll</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatUsd(cashBalanceUsd)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            Peak {formatUsd(Math.max(bestBankrollUsd, cashBalanceUsd))} · Round {formatCountdown(timer.secondsLeft)}
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Win Rate (with Wilson 95% CI)</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {stats.n > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            {stats.n > 0
              ? `n=${stats.n} (${stats.winCount}W/${stats.lossCount}L) · CI ${stats.ci.lowPct.toFixed(0)}–${stats.ci.highPct.toFixed(0)}%`
              : 'Need trades to measure CI'}
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Net Expectancy / Profit Factor</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              stats.expectancyUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {stats.n > 0 ? formatUsd(stats.expectancyUsd) : '—'}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            PF {Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : '∞'} · Max DD {formatUsd(stats.maxDd)}
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Fees, Slippage &amp; Flips</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#E6C67E]">
            {stats.flipsCount} flips
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            Costs {formatUsd(stats.totalFees)} · Best streak {bestWinStreak}
          </p>
        </div>
      </div>

      {/* Controls & Strategy Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Paper Execution Rules
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Preferred stake: $1–$10 with realistic execution drag.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateConfig({ ...config, enabled: !config.enabled })}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold ${
                config.enabled
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-[#D4A853] text-[#090B0E] hover:bg-[#E6C67E]'
              }`}
            >
              {config.enabled ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{config.enabled ? 'Pause' : 'Start Bot'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Your Target Goal ($)</span>
              <input
                type="number"
                min={5}
                step={5}
                value={config.targetBankrollUsd}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    targetBankrollUsd: Math.max(5, Number(e.target.value) || 100),
                  })
                }
                className="w-full rounded-lg border border-[#F0B94E]/35 bg-[#090B0E] px-3 py-2 font-mono text-sm text-[#F7D586] focus:border-[#F0B94E] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Paper Stake ($1–$10)</span>
              <input
                type="number"
                min={1}
                max={25}
                step={0.5}
                value={config.preferredStakeUsd}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    preferredStakeUsd: Math.min(25, Math.max(1, Number(e.target.value) || 5)),
                  })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Stop Loss (%)</span>
              <input
                type="number"
                step="0.1"
                min={0.2}
                max={8}
                value={config.stopLossPct}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    stopLossPct: Math.min(8, Math.max(0.2, Number(e.target.value) || 1.1)),
                  })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Round-Trip Fee (%)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                max={1}
                value={config.roundTripFeePct}
                onChange={(e) =>
                  onUpdateConfig({ ...config, roundTripFeePct: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Est. Slippage (%)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                max={1}
                value={config.slippagePct}
                onChange={(e) =>
                  onUpdateConfig({ ...config, slippagePct: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Max Daily Loss (%)</span>
              <input
                type="number"
                min={5}
                max={60}
                value={config.maxDailyLossPct}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    maxDailyLossPct: Math.min(60, Math.max(5, Number(e.target.value) || 15)),
                  })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
              />
            </label>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#06080B] p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between font-medium">
              <span className="text-slate-200">Live Real-Money Execution</span>
              <span className="text-amber-400 font-mono text-[11px]">LOCKED</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Paper calls stay isolated from real funds. Live execution unlocks only after n ≥ 200 out-of-sample trades ({stats.n}/200), positive expectancy after fees, and explicit owner arming.
            </p>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-slate-300">Strict Stand-Down on chop / veto</span>
              <input
                type="checkbox"
                checked={config.strictStandDown}
                onChange={(e) => onUpdateConfig({ ...config, strictStandDown: e.target.checked })}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-slate-300">BTC-only priority filter</span>
              <input
                type="checkbox"
                checked={config.btcPriorityOnly}
                onChange={(e) => onUpdateConfig({ ...config, btcPriorityOnly: e.target.checked })}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <div className="flex items-center gap-2">
              <select
                value={strategyPick}
                onChange={(e) => setStrategyPick(e.target.value as StrategyTag)}
                className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="KINGS_5C">King’s 5C</option>
                <option value="SNIPE">Snipe</option>
                <option value="SCALP">Scalp</option>
              </select>
              <button
                type="button"
                onClick={onEvaluateNow}
                className="flex-1 rounded-lg bg-white/[0.08] px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.14]"
              >
                Evaluate {activeSymbol}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onManualTrade('LONG', strategyPick)}
                className="flex-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300"
              >
                Paper BUY
              </button>
              <button
                type="button"
                onClick={() => onManualTrade('SHORT', strategyPick)}
                className="flex-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
              >
                Paper SELL
              </button>
              <button
                type="button"
                onClick={onResetCycle}
                aria-label="Reset paper ledger"
                className="rounded-lg border border-white/[0.1] px-2.5 py-2 text-slate-400 hover:text-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Open Positions + Strategy Breakdown */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Performance by Strategy ({timeframe})
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-4 text-xs font-mono tabular-nums">
              {byStrategy.map((s) => {
                const sub = computePerformanceMetrics(trades.filter((t) => t.strategy === s.key));
                return (
                  <div key={s.key} className="rounded-lg border border-white/[0.06] bg-[#090B0E] p-3">
                    <p className="font-sans text-slate-400">{s.label}</p>
                    <p className="mt-1 text-base font-semibold text-slate-100">
                      {sub.n > 0 ? `${sub.winRate.toFixed(0)}%` : '—'}
                    </p>
                    <p className="text-[11px] text-slate-500">n={sub.n}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Open Thesis Monitor ({openTrades.length})
              </h3>
              <span className="text-xs text-slate-400">
                Live Consensus: <strong className="text-[#E6C67E]">{consensus.finalCall}</strong>
              </span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {openTrades.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-slate-500">
                  No open {timeframe} paper positions.
                </p>
              ) : (
                openTrades.map((t) => {
                  const ref = t.symbol === activeSymbol && currentPrice > 0 ? currentPrice : t.entryPrice;
                  const movePct = ((ref - t.entryPrice) / t.entryPrice) * 100 * (t.direction === 'LONG' ? 1 : -1);
                  const livePnl = t.positionUsd * (movePct / 100);
                  return (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                      <div>
                        <p className="font-medium text-slate-100">
                          {t.direction === 'LONG' ? 'BUY' : 'SELL'} {t.symbol} · {t.strategy} · {formatUsd(t.positionUsd)}
                        </p>
                        <p className="mt-0.5 font-mono tabular-nums text-slate-400">
                          Entry {formatPriceRaw(t.entryPrice)} · SL {formatPriceRaw(t.stopLossPrice)} · TP{' '}
                          {formatPriceRaw(t.takeProfitPrice)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono font-semibold tabular-nums mr-2 ${
                            livePnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {livePnl >= 0 ? '+' : ''}
                          {formatUsd(livePnl)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onFlipTrade(t.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300 hover:bg-amber-500/20"
                        >
                          <Repeat2 className="h-3 w-3" />
                          <span>Flip</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCloseOpenTrade(t.id)}
                          className="rounded-md border border-white/[0.12] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08]"
                        >
                          Exit
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Stand-Down Vetoes */}
          <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
            <div className="border-b border-white/[0.06] px-5 py-3">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Recent WAIT / Veto Logs ({skipLogs.length})
              </h3>
            </div>
            <div className="max-h-48 divide-y divide-white/[0.04] overflow-y-auto">
              {skipLogs.length === 0 ? (
                <p className="px-5 py-5 text-center text-xs text-slate-500">
                  Disciplined WAIT decisions will appear here.
                </p>
              ) : (
                skipLogs.slice(0, 10).map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-4 px-5 py-2.5 text-xs">
                    <span className="text-slate-300">
                      <strong className="text-amber-300">{log.symbol}</strong> ({log.marketQuality}) — {log.reason}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Immutable Trade & Flip History Journal */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Immutable {timeframe} Trade &amp; Flip Journal
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Original calls are never erased when flipped. All wins, losses, fees, and slippage stay visible for honest evaluation.
            </p>
          </div>
          <button
            type="button"
            disabled={closedTrades.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#090B0E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5 text-[#F0B94E]" />
            <span>Export CSV</span>
          </button>
        </div>
        <div className="divide-y divide-white/[0.05]">
          {closedTrades.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No closed {timeframe} paper trades yet.
            </p>
          ) : (
            closedTrades.slice(0, 15).map((t) => (
              <div key={t.id} className="space-y-2 px-5 py-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-semibold ${
                        t.pnlUsd > 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.status === 'FLIPPED' ? 'Flipped (Orig Closed)' : t.pnlUsd > 0 ? 'Win' : 'Loss'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-medium text-slate-100">
                      {t.direction === 'LONG' ? 'BUY' : 'SELL'} {t.symbol} · {t.strategy}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatPriceRaw(t.entryPrice)} → {formatPriceRaw(t.exitPrice ?? t.entryPrice)}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      t.pnlUsd > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {t.pnlUsd >= 0 ? '+' : ''}
                    {formatUsd(t.pnlUsd)} (after {formatUsd(t.feesPaidUsd + t.slippageUsd)} costs)
                  </span>
                </div>

                {t.flipRecord && (
                  <p className="text-amber-300">
                    Flip record: original {t.flipRecord.originalDirection} closed at{' '}
                    {formatPriceRaw(t.flipRecord.flipPrice)} ({t.flipRecord.originalOutcomePct.toFixed(2)}%) →
                    opened {t.flipRecord.newDirection}. Original prediction preserved.
                  </p>
                )}

                <p className="text-slate-400">{t.postTradeAudit}</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onRateTrade(t.id, 'up', noteDrafts[t.id] ?? t.userNote)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 ${
                      t.userRating === 'up'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/[0.08] text-slate-400'
                    }`}
                  >
                    <ThumbsUp className="h-3 w-3" />
                    <span>Valid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRateTrade(t.id, 'down', noteDrafts[t.id] ?? t.userNote)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 ${
                      t.userRating === 'down'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-white/[0.08] text-slate-400'
                    }`}
                  >
                    <ThumbsDown className="h-3 w-3" />
                    <span>Avoid</span>
                  </button>
                  <input
                    type="text"
                    value={noteDrafts[t.id] ?? t.userNote}
                    onChange={(e) => setNoteDrafts((d) => ({ ...d, [t.id]: e.target.value }))}
                    onBlur={() => {
                      if (t.userRating) onRateTrade(t.id, t.userRating, noteDrafts[t.id] ?? '');
                    }}
                    placeholder="Add lesson for Jarvis..."
                    className="min-w-[200px] flex-1 rounded-md border border-white/[0.08] bg-[#090B0E] px-2.5 py-1 text-slate-200 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
