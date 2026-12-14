import React from 'react';
import type {
  AnomalyAlert,
  Candle,
  FeedSource,
  KingsFiveCandleAnalysis,
  MarketInterval,
} from '../types/jarvis';
import { CandlestickChart } from './CandlestickChart';
import liquiditySweepGif from '../assets/images/liquidity-sweep.gif';
import snipeGif from '../assets/images/snipe.gif';
import scalpGif from '../assets/images/scalp.gif';
import rugPullGif from '../assets/images/rug-pull.gif';
import whaleDetectedGif from '../assets/images/whale-detected.gif';

interface JarvisTerminalProps {
  candles: Candle[];
  fiveCandle: KingsFiveCandleAnalysis;
  symbol: string;
  interval: MarketInterval;
  feedSource: FeedSource;
  feedConnected: boolean;
  activeLegs: number;
  rsi: number;
  atrPct: number;
  structure: string;
  regime: string;
  activeEvent?: AnomalyAlert | null;
  activeSetup?: 'SNIPE' | 'SCALP' | 'NONE';
}

/**
 * Unified terminal presentation layer.
 *
 * Market data, strategy evaluation, and paper-trade state remain owned by App
 * and its existing hooks. This component deliberately does not open a second
 * exchange WebSocket or run a duplicate strategy engine.
 */
export const JarvisTerminal: React.FC<JarvisTerminalProps> = ({
  candles,
  fiveCandle,
  symbol,
  interval,
  feedSource,
  feedConnected,
  activeLegs,
  rsi,
  atrPct,
  structure,
  regime,
  activeEvent = null,
  activeSetup = 'NONE',
}) => {
  const sourceLabel: Record<FeedSource, string> = {
    binance: 'BINANCE',
    'binance-us': 'BINANCE US',
    kraken: 'KRAKEN',
    coingecko: 'COINGECKO',
    'simulated-replay': 'REPLAY — NOT LIVE',
    loading: 'CONNECTING',
  };

  const live = feedConnected && feedSource !== 'simulated-replay' && feedSource !== 'loading';

  const eventArtwork =
    activeEvent?.type === 'RUG_RISK'
      ? rugPullGif
      : activeEvent && (activeEvent.type === 'SWEEP_HIGH' || activeEvent.type === 'SWEEP_LOW')
        ? liquiditySweepGif
        : activeEvent && /whale/i.test(`${activeEvent.title} ${activeEvent.detail}`)
          ? whaleDetectedGif
          : !activeEvent && activeSetup === 'SNIPE'
            ? snipeGif
            : !activeEvent && activeSetup === 'SCALP'
              ? scalpGif
              : null;

  return (
    <section className="relative flex h-full min-h-[430px] flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-slate-950/20 text-white backdrop-blur-[2px]">
      {eventArtwork && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <img src={eventArtwork} alt="" className="h-full w-full object-cover opacity-35" />
        <div className="absolute inset-0 bg-slate-950/35" />
      </div>}
      {activeEvent && <div aria-live="polite" className={`pointer-events-none absolute inset-0 z-0 overflow-hidden ${activeEvent.type === 'RUG_RISK' ? 'bg-[radial-gradient(ellipse_at_50%_100%,rgba(239,68,68,.28),transparent_60%)]' : 'bg-[radial-gradient(ellipse_at_50%_50%,rgba(220,38,38,.18),transparent_62%)]'}`}>
        <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full border border-rose-300/10 animate-ping" />
        <div className="absolute inset-x-0 top-3 text-center text-[10px] font-black tracking-[.35em] text-rose-200/80">{activeEvent.title.toUpperCase()}</div>
      </div>}
      {!activeEvent && activeSetup !== 'NONE' && <div aria-live="polite" className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(34,211,238,.13),transparent_55%)]"><div className="absolute right-4 top-3 rounded-full border border-cyan-200/20 bg-slate-950/50 px-3 py-1 text-[9px] font-bold tracking-[.25em] text-cyan-100">{activeSetup} SETUP</div></div>}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-[0.16em] text-slate-100">
            JARVIS TERMINAL 3.0
          </span>
          <span className="rounded border border-white/10 px-2 py-1 font-mono text-[10px] text-slate-400">
            {symbol}/USDT · {interval}
          </span>
        </div>
        <span className={`inline-flex items-center gap-2 text-[10px] font-semibold tracking-wider ${live ? 'text-emerald-400' : 'text-amber-300'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-emerald-400' : 'bg-amber-300'}`} />
          {live ? `LIVE · ${sourceLabel[feedSource]}` : sourceLabel[feedSource]}
        </span>
      </header>

      <div className="min-h-0 flex-1 p-2">
        <CandlestickChart
          candles={candles}
          fiveCandle={fiveCandle}
          symbol={symbol}
          interval={interval}
          height={430}
        />
      </div>

      <footer className="grid grid-cols-2 gap-3 border-t border-white/10 bg-slate-950/20 backdrop-blur-sm px-4 py-3 text-xs sm:grid-cols-5">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Open positions</p>
          <p className="mt-1 font-mono font-bold text-emerald-300">{activeLegs}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">RSI 14</p>
          <p className="mt-1 font-mono text-slate-100">{Number.isFinite(rsi) ? rsi.toFixed(1) : '—'}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">ATR 14</p>
          <p className="mt-1 font-mono text-slate-100">{Number.isFinite(atrPct) ? `${atrPct.toFixed(2)}%` : '—'}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Structure</p>
          <p className="mt-1 truncate text-slate-200" title={structure}>{structure}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Regime</p>
          <p className="mt-1 truncate text-slate-200" title={regime}>{regime}</p>
        </div>
      </footer>
      </div>
    </section>
  );
};
