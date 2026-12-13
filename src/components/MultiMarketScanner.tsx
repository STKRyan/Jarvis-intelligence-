import React from 'react';
import { Crosshair, RefreshCw } from 'lucide-react';
import { BotConfig, MarketInterval } from '../types/jarvis';
import { formatUsd } from '../lib/marketEngine';

export interface ScannedMarketRow {
  symbol: string;
  source: string;
  price: number;
  netReturnPct: number;
  volumeExpansion: number;
  overlapRatio: number;
  bullishCount: number;
  bearishCount: number;
  call: 'BUY' | 'SELL' | 'WAIT';
  score: number;
  reason: string;
}

interface MultiMarketScannerProps {
  markets: ScannedMarketRow[];
  timeframe: MarketInterval;
  activeSymbol: string;
  scanning: boolean;
  autoBestMarket: boolean;
  botConfig: BotConfig;
  currentCashUsd: number;
  onToggleAutoBest: () => void;
  onSelectSymbol: (sym: string) => void;
  onRefreshScan: () => void;
}

export const MultiMarketScanner: React.FC<MultiMarketScannerProps> = ({
  markets,
  timeframe,
  activeSymbol,
  scanning,
  autoBestMarket,
  botConfig,
  currentCashUsd,
  onToggleAutoBest,
  onSelectSymbol,
  onRefreshScan,
}) => {
  const bestActionable = markets.find((m) => m.call === 'BUY' || m.call === 'SELL') ?? null;

  // Honest Goal Math Calculator (shows exact winning trades required — no guaranteed profits)
  const profitNeeded = Math.max(0, botConfig.targetBankrollUsd - currentCashUsd);
  const stake = Math.max(1, botConfig.preferredStakeUsd);
  const estWinPct = (botConfig.stopLossPct * botConfig.takeProfitRR) / 100;
  const estCostPct = (botConfig.roundTripFeePct + botConfig.slippagePct) / 100;
  const netWinUsdPerTrade = Math.max(0.01, stake * (estWinPct - estCostPct));
  const netLossUsdPerTrade = stake * (botConfig.stopLossPct / 100 + estCostPct);
  // Assuming a realistic 55% hit rate for planning math (NOT promised!)
  const expectedPerTradeAt55 = 0.55 * netWinUsdPerTrade - 0.45 * netLossUsdPerTrade;
  const approxTradesIf55 =
    expectedPerTradeAt55 > 0 && profitNeeded > 0
      ? Math.ceil(profitNeeded / expectedPerTradeAt55)
      : null;

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* 7-Market Ranked Scanner */}
      <div className="obsidian-panel rounded-xl lg:col-span-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              7-Market King’s 5 Candle Method Scanner ({timeframe})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {bestActionable
                ? `Top active setup: ${bestActionable.symbol} (${bestActionable.call}) — ${bestActionable.reason}`
                : 'No market clears all gates — Jarvis recommends WAIT across all 7 pairs.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={autoBestMarket}
                onChange={onToggleAutoBest}
                className="h-3.5 w-3.5 accent-[#F0B94E]"
              />
              <span className="whitespace-nowrap">Auto-focus best</span>
            </label>
            <button
              type="button"
              onClick={onRefreshScan}
              aria-label="Scan all 7 markets"
              className="rounded-md border border-white/[0.1] p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-slate-500">
                <th className="px-5 py-2.5 font-medium">Market</th>
                <th className="px-3 py-2.5 font-medium">Call</th>
                <th className="px-3 py-2.5 text-right font-medium">5C Drive</th>
                <th className="px-3 py-2.5 text-right font-medium">Vol</th>
                <th className="px-3 py-2.5 text-right font-medium">Quality</th>
                <th className="px-5 py-2.5 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {markets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                    Scanning BTC, ETH, SOL, XRP, DOGE, BNB, and HYPE...
                  </td>
                </tr>
              ) : (
                markets.map((m) => (
                  <tr
                    key={m.symbol}
                    onClick={() => onSelectSymbol(m.symbol)}
                    className={`cursor-pointer transition-colors hover:bg-white/[0.04] ${
                      m.symbol === activeSymbol ? 'bg-[#F0B94E]/[0.06]' : ''
                    }`}
                  >
                    <td className="px-5 py-2.5 font-semibold text-slate-100">
                      {m.symbol}
                      {m.symbol === 'BTC' && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#F7D586]">#1</span>
                      )}
                    </td>
                    <td
                      className={`px-3 py-2.5 font-mono font-semibold ${
                        m.call === 'BUY'
                          ? 'text-[#22E58B]'
                          : m.call === 'SELL'
                          ? 'text-[#FF4D6A]'
                          : 'text-amber-400'
                      }`}
                    >
                      {m.call}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                        m.netReturnPct > 0
                          ? 'text-[#22E58B]'
                          : m.netReturnPct < 0
                          ? 'text-[#FF4D6A]'
                          : 'text-slate-400'
                      }`}
                    >
                      {m.netReturnPct >= 0 ? '+' : ''}
                      {m.netReturnPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                      {m.volumeExpansion > 0 ? `${m.volumeExpansion.toFixed(2)}x` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {m.score}/100
                    </td>
                    <td className="px-5 py-2.5 text-slate-400">{m.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Profit-Goal Reality Planner */}
      <div className="obsidian-panel rounded-xl p-5 lg:col-span-4 flex flex-col justify-between space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Profit-Goal Math Planner
            </h3>
            <Crosshair className="h-4 w-4 text-[#F0B94E]" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-slate-50">
            {formatUsd(currentCashUsd)}{' '}
            <span className="text-sm font-normal text-slate-400">
              → {formatUsd(botConfig.targetBankrollUsd)}
            </span>
          </p>
          <p className="text-xs text-slate-400">
            Remaining profit target:{' '}
            <strong className="font-mono text-[#F7D586]">{formatUsd(profitNeeded)}</strong> at{' '}
            {formatUsd(stake)} stake.
          </p>
        </div>

        <div className="space-y-2 border-t border-white/[0.06] pt-3 text-xs font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="font-sans text-slate-400">Est. Net Win / Trade</span>
            <span className="text-[#22E58B]">+{formatUsd(netWinUsdPerTrade)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-sans text-slate-400">Est. Net Loss / Trade</span>
            <span className="text-[#FF4D6A]">-{formatUsd(netLossUsdPerTrade)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-sans text-slate-400">Paper Trades @ 55% Hyp.</span>
            <span className="text-slate-100">
              {approxTradesIf55 ? `~${approxTradesIf55} trades` : 'Reached / Adjust RR'}
            </span>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          Planning math only — real markets carry risk and never guarantee profits while sleeping. Always verify expectancy after fees across n ≥ 200 paper trades first.
        </p>
      </div>
    </div>
  );
};
