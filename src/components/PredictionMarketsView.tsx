import React from 'react';
import { ArrowDownRight, ArrowUpRight, Crown, RefreshCw, ShieldCheck, Timer } from 'lucide-react';
import {
  MarketInterval,
  MarketPrice,
  PredictionMarketRow,
} from '../types/jarvis';
import { ScannedMarketRow } from './MultiMarketScanner';
import { formatCountdown, formatUsd, getRoundCountdown } from '../lib/marketEngine';

interface PredictionMarketsViewProps {
  interval: MarketInterval;
  markets: PredictionMarketRow[];
  scanRows: ScannedMarketRow[];
  prices: Record<string, MarketPrice>;
  nowMs: number;
  loading: boolean;
  activeSymbol: string;
  onSelectSymbolAndChart: (symbol: string) => void;
  onQuickPaperTrade: (symbol: string, direction: 'LONG' | 'SHORT', oddsPct: number | null) => void;
  onRefresh: () => void;
}

const COIN_ACCENTS: Record<string, string> = {
  BTC: '#F7931A',
  ETH: '#8B9BFF',
  SOL: '#00F090',
  XRP: '#00D4FF',
  DOGE: '#FFD166',
  BNB: '#FFB800',
  HYPE: '#FF2A4D',
};

export const PredictionMarketsView: React.FC<PredictionMarketsViewProps> = ({
  interval,
  markets,
  scanRows,
  prices,
  nowMs,
  loading,
  activeSymbol,
  onSelectSymbolAndChart,
  onQuickPaperTrade,
  onRefresh,
}) => {
  const timer = getRoundCountdown(interval, nowMs);
  const progressPct = Math.min(100, Math.max(0, timer.progressPct));

  // Always prioritize BTC #1 at top
  const orderedSymbols = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE'];
  const rows = orderedSymbols.map((sym) => {
    const pred = markets.find((m) => m.symbol === sym) ?? null;
    const scan = scanRows.find((s) => s.symbol === sym) ?? null;
    const spot = prices[sym] ?? null;
    return { symbol: sym, pred, scan, spot };
  });

  const btc = rows[0];
  const btcPolyUp = btc.pred?.polymarket?.upPct ?? null;
  const btcKalshiYes = btc.pred?.kalshi?.yesPct ?? null;

  return (
    <div className="space-y-6">
      {/* Dedicated Round Timer Header */}
      <div className="neon-crimson-panel relative overflow-hidden rounded-xl p-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/[0.06]">
          <div className="signal-scan-line h-full w-1/2 bg-gradient-to-r from-transparent via-[#FF2A4D] to-transparent" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5C77]">
              <Timer className="h-4 w-4" />
              <span>
                {interval === '5m'
                  ? '5-MINUTE MARKETS · POLYMARKET LIVE'
                  : '15-MINUTE MARKETS · POLYMARKET + KALSHI LIVE'}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              BTC-Priority {interval} Round Board
            </h2>
            <p className="text-xs text-slate-300">
              Syncs every ~2s directly with the live Polymarket CLOB order book and Kalshi quotes. Calls wait for clean completed King’s 5 Candle Method structure so Jarvis avoids bad entries.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Round Closes In</p>
              <p className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-[#FF2A4D]">
                {formatCountdown(timer.secondsLeft)}
              </p>
            </div>
            <button
              type="button"
              aria-label="Refresh prediction markets"
              onClick={onRefresh}
              className="rounded-lg border border-white/[0.14] bg-black/50 p-2.5 text-slate-200 hover:border-[#FF2A4D]/60 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full bg-gradient-to-r from-[#FF2A4D] via-[#FF6A00] to-[#00D4FF] transition-all duration-700"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* BTC #1 Priority Spotlight */}
      <div className="obsidian-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full font-mono text-sm font-bold text-black shadow-lg"
              style={{ backgroundColor: COIN_ACCENTS.BTC }}
            >
              BTC
            </div>
            <div>
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#FFB800]" />
                <h3 className="font-display text-lg font-bold text-white">
                  Bitcoin {interval} Priority Anchor
                </h3>
              </div>
              <p className="font-mono text-xs tabular-nums text-slate-300">
                Spot {btc.spot ? formatUsd(btc.spot.price) : '—'} ·{' '}
                {btc.scan ? `King's 5 Candle Method ${btc.scan.score}/100 · ${btc.scan.reason}` : 'Scanning...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-mono text-sm font-bold px-3 py-1.5 rounded-lg border ${
                btc.scan?.call === 'BUY'
                  ? 'border-[#00F090]/50 bg-[#00F090]/10 text-[#00F090]'
                  : btc.scan?.call === 'SELL'
                  ? 'border-[#FF2A4D]/50 bg-[#FF2A4D]/10 text-[#FF2A4D]'
                  : 'border-white/[0.12] bg-white/[0.04] text-slate-300'
              }`}
            >
              {btc.scan?.call ?? 'WAIT'}
            </span>
            <button
              type="button"
              onClick={() => onQuickPaperTrade('BTC', 'LONG', btcPolyUp)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#00F090] px-3.5 py-1.5 text-xs font-bold text-black hover:brightness-110"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Paper UP</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onQuickPaperTrade('BTC', 'SHORT', btcPolyUp !== null ? 100 - btcPolyUp : null)
              }
              className="inline-flex items-center gap-1 rounded-lg bg-[#FF2A4D] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110"
            >
              <ArrowDownRight className="h-3.5 w-3.5" />
              <span>Paper DOWN</span>
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Polymarket Live Odds Bar */}
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#00D4FF]">Polymarket {interval}</span>
              <span className="font-mono text-slate-400">
                {btc.pred?.polymarket
                  ? btc.pred.polymarket.oddsSource === 'clob-live'
                    ? 'CLOB Book Live'
                    : btc.pred.polymarket.oddsSource === 'gamma-book'
                    ? 'Book Mid'
                    : 'Gamma Est.'
                  : 'Connecting...'}
              </span>
            </div>
            {btc.pred?.polymarket ? (
              <>
                <div className="flex items-center justify-between font-mono text-sm font-bold tabular-nums">
                  <span className="text-[#00F090]">UP {btc.pred.polymarket.upPct.toFixed(1)}%</span>
                  <span className="text-[#FF2A4D]">DOWN {btc.pred.polymarket.downPct.toFixed(1)}%</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-[#00F090] transition-all duration-500"
                    style={{ width: `${btc.pred.polymarket.upPct}%` }}
                  />
                  <div
                    className="h-full bg-[#FF2A4D] transition-all duration-500"
                    style={{ width: `${btc.pred.polymarket.downPct}%` }}
                  />
                </div>
                {(btc.pred.polymarket.bestBidCents != null || btc.pred.polymarket.bestAskCents != null) && (
                  <p className="font-mono text-[11px] tabular-nums text-slate-400">
                    Bid {btc.pred.polymarket.bestBidCents ?? '—'}¢ / Ask {btc.pred.polymarket.bestAskCents ?? '—'}¢
                    {btc.pred.polymarket.lastCents != null ? ` · Last ${btc.pred.polymarket.lastCents}¢` : ''}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">Polymarket {interval} market currently unavailable for this slot.</p>
            )}
          </div>

          {/* Kalshi Live Odds Bar (15m) or 5m Status Note */}
          <div className="rounded-lg border border-white/[0.08] bg-black/45 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#FFB800]">
                {interval === '15m' ? 'Kalshi 15m Contract' : '5-Minute Execution Note'}
              </span>
              <span className="font-mono text-slate-400">
                {interval === '15m' && btc.pred?.kalshi
                  ? `Target ${formatUsd(btc.pred.kalshi.floorStrike)}`
                  : interval === '5m'
                  ? 'Kalshi uses 15m series'
                  : 'Waiting...'}
              </span>
            </div>
            {interval === '15m' && btc.pred?.kalshi ? (
              <>
                <div className="flex items-center justify-between font-mono text-sm font-bold tabular-nums">
                  <span className="text-[#00F090]">YES {btc.pred.kalshi.yesPct.toFixed(1)}%</span>
                  <span className="text-[#FF2A4D]">NO {btc.pred.kalshi.noPct.toFixed(1)}%</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-[#00F090] transition-all duration-500"
                    style={{ width: `${btc.pred.kalshi.yesPct}%` }}
                  />
                  <div
                    className="h-full bg-[#FF2A4D] transition-all duration-500"
                    style={{ width: `${btc.pred.kalshi.noPct}%` }}
                  />
                </div>
                <p className="font-mono text-[11px] tabular-nums text-slate-400">
                  Bid {btc.pred.kalshi.yesBidCents}¢ / Ask {btc.pred.kalshi.yesAskCents}¢ · Last {btc.pred.kalshi.lastCents}¢
                </p>
                {btc.pred.crossVenueGapPts !== null && (
                  <p className="text-[11px] font-mono tabular-nums text-slate-400">
                    Poly vs Kalshi Gap:{' '}
                    <span className={Math.abs(btc.pred.crossVenueGapPts) >= 4 ? 'text-[#00D4FF] font-bold' : 'text-slate-300'}>
                      {btc.pred.crossVenueGapPts >= 0 ? '+' : ''}
                      {btc.pred.crossVenueGapPts.toFixed(1)} pts
                    </span>
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs leading-relaxed text-slate-400">
                {interval === '5m'
                  ? "Kalshi lists 15-minute crypto contracts (available in the 15-Min Markets tab). This 5m board tracks live Polymarket odds and King's 5 Candle Method."
                  : 'Kalshi 15m quote unavailable for this round.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* All 7 Currencies Live Table */}
      <div className="obsidian-panel overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-white">
            All 7 Markets · {interval} Odds &amp; King’s 5 Candle Method Calls
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-[#00F090]" />
            <span>BTC Priority #1 · Paper Only</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-slate-500">
                <th className="px-5 py-2.5 font-medium">Coin</th>
                <th className="px-3 py-2.5 text-right font-medium">Spot</th>
                <th className="px-3 py-2.5 font-medium">Polymarket {interval}</th>
                {interval === '15m' && <th className="px-3 py-2.5 font-medium">Kalshi 15m</th>}
                {interval === '15m' && <th className="px-3 py-2.5 text-right font-medium">Gap</th>}
                <th className="px-3 py-2.5 font-medium">King’s 5C Call</th>
                <th className="px-3 py-2.5 text-right font-medium">5C Drive</th>
                <th className="px-5 py-2.5 text-right font-medium">Quick Paper</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map(({ symbol, pred, scan, spot }) => {
                const poly = pred?.polymarket;
                const kal = pred?.kalshi;
                const accent = COIN_ACCENTS[symbol] ?? '#FF2A4D';
                return (
                  <tr
                    key={symbol}
                    className={`transition-colors hover:bg-white/[0.04] ${
                      symbol === activeSymbol ? 'bg-[#FF2A4D]/[0.07]' : ''
                    }`}
                  >
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectSymbolAndChart(symbol)}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-full font-mono text-[10px] font-bold text-black"
                          style={{ backgroundColor: accent }}
                        >
                          {symbol.slice(0, 3)}
                        </span>
                        <div>
                          <p className="font-semibold text-white">
                            {symbol}
                            {symbol === 'BTC' && (
                              <span className="ml-1.5 text-[10px] text-[#FFB800]">#1</span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {scan ? `${scan.score}/100` : '—'}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-100">
                      {spot ? formatUsd(spot.price) : '—'}
                    </td>
                    <td className="px-3 py-3 min-w-[140px]">
                      {poly ? (
                        <div className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px] tabular-nums">
                            <span className="text-[#00F090]">{poly.upPct.toFixed(1)}% UP</span>
                            <span className="text-[#FF2A4D]">{poly.downPct.toFixed(1)}% DN</span>
                          </div>
                          <div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                            <div className="bg-[#00F090]" style={{ width: `${poly.upPct}%` }} />
                            <div className="bg-[#FF2A4D]" style={{ width: `${poly.downPct}%` }} />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    {interval === '15m' && (
                      <td className="px-3 py-3 min-w-[140px]">
                        {kal ? (
                          <div className="space-y-1">
                            <div className="flex justify-between font-mono text-[11px] tabular-nums">
                              <span className="text-[#00F090]">{kal.yesPct.toFixed(1)}% Y</span>
                              <span className="text-[#FF2A4D]">{kal.noPct.toFixed(1)}% N</span>
                            </div>
                            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                              <div className="bg-[#00F090]" style={{ width: `${kal.yesPct}%` }} />
                              <div className="bg-[#FF2A4D]" style={{ width: `${kal.noPct}%` }} />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    )}
                    {interval === '15m' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {pred?.crossVenueGapPts !== null && pred?.crossVenueGapPts !== undefined ? (
                          <span
                            className={
                              Math.abs(pred.crossVenueGapPts) >= 4
                                ? 'text-[#00D4FF] font-bold'
                                : 'text-slate-400'
                            }
                          >
                            {pred.crossVenueGapPts >= 0 ? '+' : ''}
                            {pred.crossVenueGapPts.toFixed(1)}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-3 font-mono font-bold">
                      <span
                        className={
                          scan?.call === 'BUY'
                            ? 'text-[#00F090]'
                            : scan?.call === 'SELL'
                            ? 'text-[#FF2A4D]'
                            : 'text-slate-400'
                        }
                      >
                        {scan?.call ?? 'WAIT'}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums ${
                        !scan
                          ? 'text-slate-500'
                          : scan.netReturnPct > 0
                          ? 'text-[#00F090]'
                          : scan.netReturnPct < 0
                          ? 'text-[#FF2A4D]'
                          : 'text-slate-400'
                      }`}
                    >
                      {scan ? `${scan.netReturnPct >= 0 ? '+' : ''}${scan.netReturnPct.toFixed(2)}%` : '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickPaperTrade(symbol, 'LONG', poly?.upPct ?? null)}
                          className="rounded border border-[#00F090]/40 bg-[#00F090]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#00F090] hover:bg-[#00F090]/20"
                        >
                          UP
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickPaperTrade(symbol, 'SHORT', poly ? 100 - poly.upPct : null)
                          }
                          className="rounded border border-[#FF2A4D]/40 bg-[#FF2A4D]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#FF2A4D] hover:bg-[#FF2A4D]/20"
                        >
                          DN
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {interval === '15m' && btcKalshiYes !== null && btcPolyUp !== null && (
        <p className="text-[11px] text-slate-500 text-right font-mono tabular-nums">
          BTC 15m Live Sync: Polymarket {btcPolyUp.toFixed(1)}% UP vs Kalshi {btcKalshiYes.toFixed(1)}% YES
        </p>
      )}
    </div>
  );
};
