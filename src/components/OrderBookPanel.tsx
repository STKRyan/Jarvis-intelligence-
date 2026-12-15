import React from 'react';
import { OrderBookLevel, OrderBookMetrics } from '../types/jarvis';
import { formatPriceRaw, formatQty, formatUsd } from '../lib/marketEngine';

interface OrderBookPanelProps {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  metrics: OrderBookMetrics | null;
}

export const OrderBookPanel: React.FC<OrderBookPanelProps> = ({ bids, asks, metrics }) => {
  const maxAskTotal = asks.length ? asks[asks.length - 1].total : 1;
  const maxBidTotal = bids.length ? bids[bids.length - 1].total : 1;
  const imbalancePct = metrics ? Math.round(((metrics.imbalanceRatio + 1) / 2) * 100) : 50;

  return (
    <div className="hud-glass hud-corner-frame flex flex-col h-full rounded-xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#00D4FF]/15 px-4 py-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">Order Book Depth</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {metrics
              ? `${
                  metrics.pressureLabel === 'Bid Dominant'
                    ? 'Resting Bids > Asks'
                    : metrics.pressureLabel === 'Ask Dominant'
                    ? 'Resting Asks > Bids'
                    : 'Balanced Resting Depth'
                } · Spread ${metrics.spreadBps.toFixed(1)} bps`
              : 'Waiting for depth feed'}
          </p>
        </div>
        {metrics?.thinBookWarning && (
          <span className="text-xs font-medium text-amber-400">Thin Liquidity</span>
        )}
      </div>

      {/* Imbalance ratio bar */}
      <div className="border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
          <span className="text-emerald-400">
            Resting Bids {metrics ? formatUsd(metrics.totalBidNotional, true) : '$0'}
          </span>
          <span className="text-slate-500">{imbalancePct}% / {100 - imbalancePct}%</span>
          <span className="text-rose-400">
            Resting Asks {metrics ? formatUsd(metrics.totalAskNotional, true) : '$0'}
          </span>
        </div>
        <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="bg-emerald-500/80 transition-all duration-300"
            style={{ width: `${imbalancePct}%` }}
          />
          <div
            className="bg-rose-500/80 transition-all duration-300"
            style={{ width: `${100 - imbalancePct}%` }}
          />
        </div>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-3 px-4 py-2 text-[11px] font-medium text-slate-500">
        <span>Price</span>
        <span className="text-right">Size</span>
        <span className="text-right">Cumulative</span>
      </div>

      {/* Asks (reversed so lowest ask sits right above spread) */}
      <div className="flex-1 overflow-y-auto px-2 pb-1">
        <div className="flex flex-col-reverse gap-[1px]">
          {asks.slice(0, 8).map((level, i) => {
            const pct = Math.min(100, (level.total / maxAskTotal) * 100);
            return (
              <div
                key={`ask-${i}`}
                className="relative grid grid-cols-3 items-center rounded px-2 py-1 font-mono text-xs tabular-nums"
              >
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 rounded-r bg-rose-500/12"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative text-rose-400 flex items-center gap-1.5">
                  {formatPriceRaw(level.price)}
                  {level.isWall && (
                    <span className="text-[10px] font-sans font-medium text-amber-300">Wall</span>
                  )}
                </span>
                <span className="relative text-right text-slate-300">{formatQty(level.quantity)}</span>
                <span className="relative text-right text-slate-500">{formatQty(level.total)}</span>
              </div>
            );
          })}
        </div>

        {/* Spread divider */}
        <div className="my-2 flex items-center justify-between border-y border-white/[0.06] px-2 py-1.5 font-mono text-xs tabular-nums">
          <span className="text-slate-200 font-medium">
            {metrics && metrics.bestBid > 0
              ? formatPriceRaw((metrics.bestBid + metrics.bestAsk) / 2)
              : '—'}
          </span>
          <span className="text-slate-500 text-[11px]">
            Spread {metrics ? formatUsd(metrics.spreadUsd) : '—'}
          </span>
        </div>

        {/* Bids */}
        <div className="flex flex-col gap-[1px]">
          {bids.slice(0, 8).map((level, i) => {
            const pct = Math.min(100, (level.total / maxBidTotal) * 100);
            return (
              <div
                key={`bid-${i}`}
                className="relative grid grid-cols-3 items-center rounded px-2 py-1 font-mono text-xs tabular-nums"
              >
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 rounded-r bg-emerald-500/12"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative text-emerald-400 flex items-center gap-1.5">
                  {formatPriceRaw(level.price)}
                  {level.isWall && (
                    <span className="text-[10px] font-sans font-medium text-[#E6C67E]">Wall</span>
                  )}
                </span>
                <span className="relative text-right text-slate-300">{formatQty(level.quantity)}</span>
                <span className="relative text-right text-slate-500">{formatQty(level.total)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
