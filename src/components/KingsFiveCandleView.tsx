import React from 'react';
import { Brain, Play } from 'lucide-react';
import {
  Candle,
  ConsensusEvaluation,
  KingsFiveCandleAnalysis,
  MarketInterval,
  PaperTrade,
  TRACKED_MARKETS,
} from '../types/jarvis';
import {
  computePerformanceMetrics,
  formatCountdown,
  formatPriceRaw,
  formatUsd,
  getRoundCountdown,
} from '../lib/marketEngine';
import { CandlestickChart } from './CandlestickChart';

interface KingsFiveCandleViewProps {
  activeSymbol: string;
  timeframe: MarketInterval;
  candles: Candle[];
  kings: KingsFiveCandleAnalysis;
  consensus: ConsensusEvaluation;
  trades: PaperTrade[];
  nowMs: number;
  onSelectSymbol: (sym: string) => void;
  onSelectTimeframe: (tf: MarketInterval) => void;
  onPaperEnterKings: () => void;
  onRunAudit: () => void;
}

export const KingsFiveCandleView: React.FC<KingsFiveCandleViewProps> = ({
  activeSymbol,
  timeframe,
  candles,
  kings,
  consensus,
  trades,
  nowMs,
  onSelectSymbol,
  onSelectTimeframe,
  onPaperEnterKings,
  onRunAudit,
}) => {
  const kingsTrades = trades.filter((t) => t.strategy === 'KINGS_5C');
  const stats = computePerformanceMetrics(kingsTrades);
  const timer5 = getRoundCountdown('5m', nowMs);
  const timer15 = getRoundCountdown('15m', nowMs);
  const activeTimer = timeframe === '15m' ? timer15 : timer5;

  return (
    <div className="space-y-6">
      {/* Header Control Bar: 7 Markets (BTC #1) + Independent 5m / 15m Round Timers */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.07] bg-[#0F1318] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {TRACKED_MARKETS.map((m) => (
            <button
              key={m.symbol}
              type="button"
              onClick={() => onSelectSymbol(m.symbol)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeSymbol === m.symbol
                  ? 'bg-[#D4A853] text-[#090B0E]'
                  : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
              }`}
            >
              {m.symbol === 'BTC' ? 'BTC (Primary)' : m.symbol}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectTimeframe('5m')}
            className={`rounded-md border px-3 py-1.5 text-xs font-mono tabular-nums transition-colors ${
              timeframe === '5m'
                ? 'border-[#D4A853]/60 bg-[#D4A853]/15 text-[#E6C67E]'
                : 'border-white/[0.08] bg-[#090B0E] text-slate-400 hover:text-slate-200'
            }`}
          >
            5m · {formatCountdown(timer5.secondsLeft)}
          </button>
          <button
            type="button"
            onClick={() => onSelectTimeframe('15m')}
            className={`rounded-md border px-3 py-1.5 text-xs font-mono tabular-nums transition-colors ${
              timeframe === '15m'
                ? 'border-[#D4A853]/60 bg-[#D4A853]/15 text-[#E6C67E]'
                : 'border-white/[0.08] bg-[#090B0E] text-slate-400 hover:text-slate-200'
            }`}
          >
            15m · {formatCountdown(timer15.secondsLeft)}
          </button>
        </div>
      </div>

      {/* Independent Call Ticket */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-white/[0.08] bg-[#0F1318] p-6 lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#E6C67E]">
                King’s 5 Candle Method · Independent {timeframe} Round ({activeTimer.roundLabel})
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-slate-100">
                <span
                  className={
                    kings.call === 'BUY'
                      ? 'text-emerald-400'
                      : kings.call === 'SELL'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }
                >
                  {kings.call}
                </span>{' '}
                · {activeSymbol} {timeframe}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {kings.patternName} — {kings.acceptanceState}
                {kings.trappedSide !== 'None' ? ` · ${kings.trappedSide}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRunAudit}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141921] px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08]"
              >
                <Brain className="h-3.5 w-3.5 text-[#D4A853]" />
                <span>AI Veto Audit</span>
              </button>
              <button
                type="button"
                disabled={kings.call === 'WAIT'}
                onClick={onPaperEnterKings}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Paper {kings.call === 'WAIT' ? 'Stand By' : kings.call}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-y border-white/[0.06] py-4 sm:grid-cols-4 font-mono text-xs tabular-nums">
            <div>
              <span className="text-slate-500">Entry Reference</span>
              <p className="mt-1 text-sm font-semibold text-slate-100">
                {kings.entryPrice > 0 ? formatPriceRaw(kings.entryPrice) : '—'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Target / Exit</span>
              <p className="mt-1 text-sm font-semibold text-emerald-400">
                {kings.takeProfitPrice > 0 ? formatPriceRaw(kings.takeProfitPrice) : '—'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Stop / Invalidation</span>
              <p className="mt-1 text-sm font-semibold text-rose-400">
                {kings.stopLossPrice > 0 ? formatPriceRaw(kings.stopLossPrice) : '—'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Risk / Reward</span>
              <p className="mt-1 text-sm font-semibold text-[#E6C67E]">
                1 : {kings.riskReward.toFixed(1)}
              </p>
            </div>
          </div>

          {/* Evidence Lists */}
          <div className="grid gap-5 sm:grid-cols-3 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-emerald-400">Supporting Evidence</p>
              {kings.supportingEvidence.length === 0 ? (
                <p className="text-slate-500">None confirmed yet.</p>
              ) : (
                kings.supportingEvidence.map((e, i) => (
                  <p key={i} className="leading-relaxed text-slate-300">
                    · {e}
                  </p>
                ))
              )}
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-rose-400">Opposing Evidence</p>
              {kings.opposingEvidence.length === 0 ? (
                <p className="text-slate-500">No major opposing signals.</p>
              ) : (
                kings.opposingEvidence.map((e, i) => (
                  <p key={i} className="leading-relaxed text-slate-300">
                    · {e}
                  </p>
                ))
              )}
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-amber-400">What Would Change View</p>
              {kings.whatWouldChangeView.map((e, i) => (
                <p key={i} className="leading-relaxed text-slate-300">
                  · {e}
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Independent King's 5C Performance Stats */}
        <div className="rounded-lg border border-white/[0.08] bg-[#0F1318] p-6 lg:col-span-4 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              King’s 5 Candle Method Performance ({timeframe})
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Tracked independently from the 3 brains · No majority vote
            </p>
          </div>
          <div className="space-y-3 border-t border-white/[0.06] pt-4 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Closed Trades (n)</span>
              <span className="text-slate-100 font-semibold">{stats.n}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Win Rate</span>
              <span className="text-slate-100 font-semibold">
                {stats.n > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Wilson 95% CI</span>
              <span className="text-slate-300">
                {stats.n > 0 ? `${stats.ci.lowPct.toFixed(0)}–${stats.ci.highPct.toFixed(0)}%` : 'Needs data'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Expectancy / Trade</span>
              <span className={stats.expectancyUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {stats.n > 0 ? formatUsd(stats.expectancyUsd) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">External Vetoes</span>
              <span className={consensus.vetoCount > 0 ? 'text-amber-400' : 'text-emerald-400'}>
                {consensus.vetoCount > 0 ? `${consensus.vetoCount} active` : 'Clear'}
              </span>
            </div>
          </div>
          <p className="border-t border-white/[0.06] pt-3 text-xs leading-relaxed text-slate-400">
            {consensus.vetoSummary}
          </p>
        </div>
      </div>

      {/* Chart */}
      <div className="overflow-hidden rounded-lg border border-white/[0.07]">
        <CandlestickChart
          candles={candles}
          fiveCandle={kings}
          symbol={activeSymbol}
          interval={timeframe}
          height={360}
        />
      </div>

      {/* 5 Completed Candle Story Cards */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
        <h3 className="font-display text-sm font-semibold text-slate-100">
          King’s 5 Candle Method — Completed 5-Candle Sequence Story
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {kings.stories.map((st) => {
            const dt = new Date(st.time);
            return (
              <div
                key={st.index}
                className="rounded-lg border border-white/[0.06] bg-[#090B0E] p-4 font-mono text-xs tabular-nums space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Candle {st.index}</span>
                  <span>
                    {String(dt.getHours()).padStart(2, '0')}:
                    {String(dt.getMinutes()).padStart(2, '0')}
                  </span>
                </div>
                <p
                  className={`text-sm font-semibold ${
                    st.direction === 'Bull'
                      ? 'text-emerald-400'
                      : st.direction === 'Bear'
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  {st.direction} {st.deltaPct >= 0 ? '+' : ''}
                  {st.deltaPct.toFixed(2)}%
                </p>
                <p className="font-sans text-[11px] font-medium text-[#E6C67E]">{st.tag}</p>
                <p className="text-[11px] text-slate-400">
                  Body {st.bodyPct}% · UW {st.upperWickPct}% · LW {st.lowerWickPct}%
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
