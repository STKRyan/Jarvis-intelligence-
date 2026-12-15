import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Cpu } from 'lucide-react';
import { MarketPrice, TRACKED_MARKETS } from '../types/jarvis';
import { formatPriceRaw } from '../lib/marketEngine';
import type { ScanRowLike } from '../lib/riskMiddleware';

interface CoreHubWidgetProps {
  activeSymbol: string;
  prices: Record<string, MarketPrice>;
  scan5m: ScanRowLike[];
  scan15m: ScanRowLike[];
  volatilityPct: number;
  coreConfidencePct: number;
  onSelectSymbol: (sym: string) => void;
  onOpenInitialCalls: () => void;
}

export const CoreHubWidget: React.FC<CoreHubWidgetProps> = ({
  activeSymbol,
  prices,
  scan5m,
  scan15m,
  volatilityPct,
  coreConfidencePct,
  onSelectSymbol,
  onOpenInitialCalls,
}) => {
  const [msClock, setMsClock] = useState(() => new Date());

  // Millisecond telemetry clock while Core Hub is visible
  useEffect(() => {
    const id = window.setInterval(() => setMsClock(new Date()), 100);
    return () => window.clearInterval(id);
  }, []);

  const clockLabel = `${msClock.toISOString().slice(11, 19)}.${String(
    Math.floor(msClock.getMilliseconds() / 10)
  ).padStart(2, '0')}`;

  const getLean = (sym: string, rows: ScanRowLike[]): 'UP' | 'DOWN' => {
    const row = rows.find((r) => r.symbol === sym);
    if (row) {
      if (row.call === 'BUY') return 'UP';
      if (row.call === 'SELL') return 'DOWN';
      return row.netReturnPct >= 0 ? 'UP' : 'DOWN';
    }
    const chg = prices[sym]?.change24h ?? 0;
    return chg >= 0 ? 'UP' : 'DOWN';
  };

  return (
    <div className="hud-glass hud-corner-frame rounded-xl p-5 sm:p-6">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
        {/* iRobot-style Radial Central Brain Core */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center">
          <div className="relative flex h-44 w-44 items-center justify-center">
            {/* Rotating outer holographic ring */}
            <svg viewBox="0 0 180 180" className="core-spin-slow absolute inset-0 h-full w-full">
              <circle
                cx="90"
                cy="90"
                r="82"
                fill="none"
                stroke="rgba(0,212,255,0.32)"
                strokeWidth="1.5"
                strokeDasharray="10 6 4 6"
              />
              <circle
                cx="90"
                cy="90"
                r="68"
                fill="none"
                stroke="rgba(0,240,144,0.28)"
                strokeWidth="1.2"
                strokeDasharray="24 14"
              />
            </svg>
            {/* Glowing spherical brain core */}
            <div className="relative z-10 flex h-28 w-28 flex-col items-center justify-center rounded-full border border-[#00D4FF]/60 bg-gradient-to-br from-[#0A1D2E] via-[#06090F] to-[#1A0810] shadow-[0_0_38px_rgba(0,212,255,0.35),inset_0_0_24px_rgba(0,212,255,0.22)] text-center">
              <Cpu className="h-5 w-5 text-[#00D4FF]" />
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {coreConfidencePct}%
              </p>
              <p className="font-mono text-[9px] tracking-widest text-[#00F090]">CORE BRAIN</p>
            </div>
          </div>

          <div className="mt-2 text-center font-mono text-[11px] tabular-nums text-slate-400">
            <span>{clockLabel} UTC</span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span>Vol {volatilityPct.toFixed(2)}%</span>
          </div>
          <button
            type="button"
            onClick={onOpenInitialCalls}
            className="mt-2.5 rounded-lg border border-[#00D4FF]/45 bg-[#00D4FF]/10 px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#7CE8FF] hover:bg-[#00D4FF]/20"
          >
            Open Initial Calls Module
          </button>
        </div>

        {/* Simultaneous 7-Currency 5m / 15m Telemetry Matrix */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Standalone Core Hub · 7-Market Dual Scanner
              </h2>
              <p className="text-xs text-slate-400">
                Live simultaneous telemetry across BTC, ETH, SOL, XRP, DOGE, BNB, and HYPE on both 5m and 15m feeds.
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {TRACKED_MARKETS.map((m) => {
              const px = prices[m.symbol]?.price ?? 0;
              const chg = prices[m.symbol]?.change24h ?? 0;
              const lean5 = getLean(m.symbol, scan5m);
              const lean15 = getLean(m.symbol, scan15m);
              const selected = activeSymbol === m.symbol;

              return (
                <button
                  key={m.symbol}
                  type="button"
                  onClick={() => onSelectSymbol(m.symbol)}
                  className={`rounded-lg border p-3 text-left transition-all ${
                    selected
                      ? 'border-[#00D4FF]/70 bg-[#00D4FF]/[0.11] shadow-[0_0_20px_rgba(0,212,255,0.18)]'
                      : 'border-white/[0.08] bg-black/45 hover:border-white/[0.22]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-white">{m.symbol}</span>
                    <span
                      className={`font-mono text-[10px] tabular-nums font-semibold ${
                        chg >= 0 ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                      }`}
                    >
                      {chg >= 0 ? '+' : ''}
                      {chg.toFixed(1)}%
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-slate-200">
                    {px > 0 ? formatPriceRaw(px) : '—'}
                  </p>
                  <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5 font-mono text-[10px]">
                    <span
                      className={`inline-flex items-center gap-0.5 font-bold ${
                        lean5 === 'UP' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                      }`}
                    >
                      5m {lean5}
                      {lean5 === 'UP' ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 font-bold ${
                        lean15 === 'UP' ? 'text-[#00F090]' : 'text-[#FF2A4D]'
                      }`}
                    >
                      15m {lean15}
                      {lean15 === 'UP' ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
