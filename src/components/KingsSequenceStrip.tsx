import React from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Crosshair, Waves } from 'lucide-react';
import type { KingsFiveCandleAnalysis, MarketInterval } from '../types/jarvis';

interface KingsSequenceStripProps {
  symbol: string;
  analysis5m: KingsFiveCandleAnalysis;
  analysis15m: KingsFiveCandleAnalysis;
  whaleAlertCount: number;
  sweepAlertCount: number;
  snipeReady: boolean;
  onSelectTimeframe?: (tf: MarketInterval) => void;
}

const MiniFiveCandles: React.FC<{
  label: MarketInterval;
  analysis: KingsFiveCandleAnalysis;
  onClick?: () => void;
}> = ({ label, analysis, onClick }) => {
  const recent = analysis.candles.slice(-5);
  const highs = recent.map((c) => c.high);
  const lows = recent.map((c) => c.low);
  const maxH = highs.length ? Math.max(...highs) : 1;
  const minL = lows.length ? Math.min(...lows) : 0;
  const span = Math.max(maxH - minL, 1e-9);

  const isBuy = analysis.call === 'BUY';
  const isSell = analysis.call === 'SELL';
  const dirLabel = isBuy ? 'UP' : isSell ? 'DOWN' : analysis.netReturnPct >= 0 ? 'UP' : 'DOWN';
  const dirColor = dirLabel === 'UP' ? '#00F090' : '#FF2A4D';

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-black/45 px-3.5 py-2.5 text-left hover:border-[#00D4FF]/45 transition-colors w-full"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="font-bold text-white">{label} King&apos;s 5C</span>
          <span className="inline-flex items-center font-bold" style={{ color: dirColor }}>
            {dirLabel === 'UP' ? (
              <ArrowUpRight className="h-3.5 w-3.5" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5" />
            )}
            {dirLabel}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-slate-400">
          {analysis.patternName} · {analysis.netReturnPct >= 0 ? '+' : ''}
          {analysis.netReturnPct.toFixed(2)}%
        </p>
      </div>

      {/* Live 5-Candle micro sequence */}
      <div className="flex h-10 items-end gap-1.5 shrink-0" aria-label={`${label} 5 candle sequence`}>
        {recent.map((c, idx) => {
          const isBull = c.close >= c.open;
          const color = isBull ? '#00F090' : '#FF2A4D';
          const topPx = Math.max(0, Math.min(34, ((maxH - c.high) / span) * 34));
          const botPx = Math.max(topPx + 4, Math.min(38, ((maxH - c.low) / span) * 34 + 4));
          const bodyTop = Math.max(0, Math.min(34, ((maxH - Math.max(c.open, c.close)) / span) * 34));
          const bodyBot = Math.max(
            bodyTop + 3,
            Math.min(38, ((maxH - Math.min(c.open, c.close)) / span) * 34 + 3)
          );
          return (
            <div key={c.time || idx} className="relative h-10 w-2.5">
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[1.5px]"
                style={{ top: topPx, height: Math.max(4, botPx - topPx), backgroundColor: color }}
              />
              <div
                className="absolute left-0 right-0 rounded-[1px]"
                style={{
                  top: bodyTop,
                  height: Math.max(3, bodyBot - bodyTop),
                  backgroundColor: color,
                }}
              />
            </div>
          );
        })}
      </div>
    </button>
  );
};

export const KingsSequenceStrip: React.FC<KingsSequenceStripProps> = ({
  symbol,
  analysis5m,
  analysis15m,
  whaleAlertCount,
  sweepAlertCount,
  snipeReady,
  onSelectTimeframe,
}) => {
  return (
    <div className="hud-glass rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[#00D4FF]">
          King&apos;s 5-Candle Live Sequences · {symbol}
        </p>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1 ${
              snipeReady ? 'text-[#00F090]' : 'text-slate-400'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Snipe: {snipeReady ? 'ARMED' : 'SCANNING'}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1 ${
              whaleAlertCount > 0 ? 'text-[#B388FF]' : 'text-slate-400'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Whale: {whaleAlertCount}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1 ${
              sweepAlertCount > 0 ? 'text-[#FFB800]' : 'text-slate-400'
            }`}
          >
            <Waves className="h-3.5 w-3.5" />
            <span>Sweeps: {sweepAlertCount}</span>
          </span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <MiniFiveCandles
          label="5m"
          analysis={analysis5m}
          onClick={onSelectTimeframe ? () => onSelectTimeframe('5m') : undefined}
        />
        <MiniFiveCandles
          label="15m"
          analysis={analysis15m}
          onClick={onSelectTimeframe ? () => onSelectTimeframe('15m') : undefined}
        />
      </div>
    </div>
  );
};
