import React from 'react';
import { ArrowDownRight, ArrowUpRight, Repeat2, ShieldCheck, Volume2 } from 'lucide-react';
import {
  AnomalyAlert,
  Candle,
  ConsensusEvaluation,
  KingsFiveCandleAnalysis,
  MarketInterval,
  OrderBookMetrics,
  PaperTrade,
  StrategyTag,
} from '../types/jarvis';
import { formatPriceRaw, formatUsd } from '../lib/marketEngine';

export interface PriorityCallTicket {
  kind: 'SCALP' | 'SNIPE' | 'WAIT';
  direction: 'BUY' | 'SELL' | 'WAIT';
  symbol: string;
  timeframe: MarketInterval;
  buyPressurePct: number;
  sellPressurePct: number;
  pressureSource: string;
  restingBidPct: number;
  restingAskPct: number;
  buyInOddsPct: number; // Estimated contract/round entry %
  targetCashOutLowPct: number; // Minimum target cash-out %
  targetCashOutHighPct: number; // Extended target cash-out %
  stopOddsPct: number; // Invalidation / stop %
  targetMoveLabel: string; // e.g. "+10% to +20% min" or "+50%+ target"
  headline: string;
  detail: string;
  reasons: string[];
  spotEntry: number;
  spotTarget: number;
  spotStop: number;
}

export interface FlipAlertTicket {
  active: boolean;
  status: 'FORMING' | 'CONFIRMED';
  originalDirection: 'LONG' | 'SHORT';
  newDirection: 'BUY' | 'SELL';
  symbol: string;
  timeframe: MarketInterval;
  flipBuyInPct: number;
  flipTargetPct: number;
  reason: string;
  tradeId: string;
}

export function buildPrioritySignals(params: {
  symbol: string;
  timeframe: MarketInterval;
  candles: Candle[];
  kings: KingsFiveCandleAnalysis;
  consensus: ConsensusEvaluation;
  bookMetrics: OrderBookMetrics | null;
  anomalies: AnomalyAlert[];
  openTrades: PaperTrade[];
}): { primary: PriorityCallTicket; flip: FlipAlertTicket | null } {
  const { symbol, timeframe, candles, kings, consensus, bookMetrics, anomalies, openTrades } = params;

  // Separate resting limit-order book share (passive liquidity walls — NOT aggressive pressure!)
  const restingBidPct = bookMetrics
    ? Math.round(((bookMetrics.imbalanceRatio + 1) / 2) * 100)
    : 50;
  const restingAskPct = 100 - restingBidPct;

  // Aggressive BUY vs SELL Pressure from real tape flow:
  // 1) Volume-weighted Close-Location Value (where buyers vs sellers actually pushed price)
  // 2) Live exchange Taker Buy Volume vs Taker Sell Volume (when provided by Binance/Binance.US)
  const recentWindow = candles.length >= 6 ? candles.slice(-6) : kings.candles;
  let weightedClvSum = 0;
  let totalClvWeight = 0;
  let takerBuySum = 0;
  let takerVolSum = 0;
  let hasTakerData = false;

  recentWindow.forEach((c, idx) => {
    const recency = idx + 1; // Weight more recent candles higher
    const range = Math.max(c.high - c.low, 1e-12);
    const clv = Math.max(0, Math.min(1, (c.close - c.low) / range));
    const volWeight = Math.max(0.1, c.volume || 1) * recency;
    weightedClvSum += clv * volWeight;
    totalClvWeight += volWeight;

    if (typeof c.takerBuyVolume === 'number' && c.volume > 0) {
      hasTakerData = true;
      takerBuySum += c.takerBuyVolume * recency;
      takerVolSum += c.volume * recency;
    }
  });

  const clvBuyShare = totalClvWeight > 0 ? (weightedClvSum / totalClvWeight) * 100 : 50;
  const candleTotal = Math.max(1, kings.bullishCount + kings.bearishCount);
  const dirBuyShare = (kings.bullishCount / candleTotal) * 100;

  let rawBuyPressure: number;
  let pressureSource: string;
  if (hasTakerData && takerVolSum > 0) {
    const takerBuyShare = (takerBuySum / takerVolSum) * 100;
    rawBuyPressure = takerBuyShare * 0.55 + clvBuyShare * 0.3 + dirBuyShare * 0.15;
    pressureSource = 'Taker Buy/Sell + 5-Candle Flow';
  } else {
    rawBuyPressure = clvBuyShare * 0.65 + dirBuyShare * 0.35;
    pressureSource = '5-Candle Aggressive Close Flow';
  }

  const buyPressurePct = Math.round(Math.max(5, Math.min(95, rawBuyPressure)));
  const sellPressurePct = 100 - buyPressurePct;

  // Check if an open position on THIS symbol/timeframe is facing a Flip forming or confirmed
  const openPos = openTrades.find(
    (t) => t.status === 'OPEN' && t.symbol === symbol && t.timeframe === timeframe
  );
  let flip: FlipAlertTicket | null = null;
  if (openPos) {
    const opposingKings =
      (openPos.direction === 'LONG' && kings.call === 'SELL') ||
      (openPos.direction === 'SHORT' && kings.call === 'BUY');
    const opposingBook =
      bookMetrics &&
      ((openPos.direction === 'LONG' && bookMetrics.imbalanceRatio <= -0.18) ||
        (openPos.direction === 'SHORT' && bookMetrics.imbalanceRatio >= 0.18));
    const opposingSweep = anomalies.some(
      (a) =>
        (openPos.direction === 'LONG' && a.type === 'SWEEP_HIGH') ||
        (openPos.direction === 'SHORT' && a.type === 'SWEEP_LOW')
    );

    if (opposingKings && (opposingBook || opposingSweep)) {
      const nextDir: 'BUY' | 'SELL' = openPos.direction === 'LONG' ? 'SELL' : 'BUY';
      flip = {
        active: true,
        status: 'CONFIRMED',
        originalDirection: openPos.direction,
        newDirection: nextDir,
        symbol,
        timeframe,
        flipBuyInPct: 46,
        flipTargetPct: 68,
        reason: opposingSweep
          ? `Opposing liquidity sweep plus King's 5C reversal against ${openPos.direction}.`
          : `Strong order-book skew and completed 5-candle reversal against ${openPos.direction}.`,
        tradeId: openPos.id,
      };
    } else if (opposingBook || opposingSweep) {
      const nextDir: 'BUY' | 'SELL' = openPos.direction === 'LONG' ? 'SELL' : 'BUY';
      flip = {
        active: true,
        status: 'FORMING',
        originalDirection: openPos.direction,
        newDirection: nextDir,
        symbol,
        timeframe,
        flipBuyInPct: 48,
        flipTargetPct: 64,
        reason: `Early opposing ${opposingSweep ? 'sweep rejection' : 'order-flow shift'} detected against your open ${openPos.direction}.`,
        tradeId: openPos.id,
      };
    }
  }

  // Primary Call (SINGLE call shown — either SNIPE, SCALP, or WAIT)
  const dir = consensus.finalCall === 'BUY' || consensus.finalCall === 'SELL'
    ? consensus.finalCall
    : 'WAIT';

  if (dir === 'WAIT') {
    return {
      flip,
      primary: {
        kind: 'WAIT',
        direction: 'WAIT',
        symbol,
        timeframe,
        buyPressurePct,
        sellPressurePct,
        pressureSource,
        restingBidPct,
        restingAskPct,
        buyInOddsPct: 50,
        targetCashOutLowPct: 0,
        targetCashOutHighPct: 0,
        stopOddsPct: 0,
        targetMoveLabel: 'Standing by — No Trade',
        headline: `WAIT — Protecting Capital on ${symbol} ${timeframe}`,
        detail: consensus.vetoSummary,
        reasons: kings.whatWouldChangeView,
        spotEntry: kings.entryPrice,
        spotTarget: 0,
        spotStop: 0,
      },
    };
  }

  // Distinguish high-conviction SNIPE (aiming 50%+ contract/odds move when strongly backed) vs SCALP (10–20% min move)
  const isStrongSnipe =
    kings.setupType === 'SNIPE' &&
    kings.volumeExpansion >= 1.28 &&
    Math.abs(bookMetrics?.imbalanceRatio ?? 0) >= 0.2;

  if (isStrongSnipe) {
    // Example: entry ~44-50%, aiming for +50% relative contract profit -> cash-out 72-88%+
    const buyInOdds = Math.min(54, Math.max(40, 50 - Math.round((kings.volumeExpansion - 1.2) * 8)));
    const targetLow = Math.min(92, Math.round(buyInOdds * 1.5)); // +50% minimum relative gain
    const targetHigh = Math.min(96, Math.round(buyInOdds * 1.72));
    const stopOdds = Math.max(22, Math.round(buyInOdds * 0.72));

    return {
      flip,
      primary: {
        kind: 'SNIPE',
        direction: dir,
        symbol,
        timeframe,
        buyPressurePct,
        sellPressurePct,
        pressureSource,
        restingBidPct,
        restingAskPct,
        buyInOddsPct: buyInOdds,
        targetCashOutLowPct: targetLow,
        targetCashOutHighPct: targetHigh,
        stopOddsPct: stopOdds,
        targetMoveLabel: '+50%+ Contract Target',
        headline: `${dir} SNIPE — ${symbol} ${timeframe}`,
        detail: `${kings.patternName} backed by ${kings.volumeExpansion.toFixed(2)}x volume and strong ${dir === 'BUY' ? 'bid' : 'ask'} imbalance.`,
        reasons: kings.supportingEvidence,
        spotEntry: kings.entryPrice,
        spotTarget: kings.takeProfitPrice,
        spotStop: kings.stopLossPrice,
      },
    };
  }

  // SCALP: 10–20% minimum target (e.g., buy in 50%, cash out 60–70% or higher when momentum backs it)
  const buyInOdds = 50;
  const targetLow = 60; // +20% relative / +10 pts on 50%
  const targetHigh = 70; // +40% relative / +20 pts on 50%
  const stopOdds = 38;

  return {
    flip,
    primary: {
      kind: 'SCALP',
      direction: dir,
      symbol,
      timeframe,
      buyPressurePct,
      sellPressurePct,
      pressureSource,
      restingBidPct,
      restingAskPct,
      buyInOddsPct: buyInOdds,
      targetCashOutLowPct: targetLow,
      targetCashOutHighPct: targetHigh,
      stopOddsPct: stopOdds,
      targetMoveLabel: '+10% to +20%+ Scalp Target',
      headline: `${dir} SCALP — ${symbol} ${timeframe}`,
      detail: `${kings.patternName} cleared all 3-Brain veto checks. Cash out at target zone or protect early if momentum fades.`,
      reasons: kings.supportingEvidence,
      spotEntry: kings.entryPrice,
      spotTarget: kings.takeProfitPrice,
      spotStop: kings.stopLossPrice,
    },
  };
}

interface PriorityCallSpotlightProps {
  primary: PriorityCallTicket;
  flip: FlipAlertTicket | null;
  goalUsd: number;
  currentCashUsd: number;
  onTakePaperCall: (direction: 'LONG' | 'SHORT', strategy: StrategyTag) => void;
  onExecuteFlip: (tradeId: string) => void;
  onSpeakPriority: (text: string, severity: 'info' | 'warning' | 'critical' | 'success') => void;
}

export const PriorityCallSpotlight: React.FC<PriorityCallSpotlightProps> = ({
  primary,
  flip,
  goalUsd,
  currentCashUsd,
  onTakePaperCall,
  onExecuteFlip,
  onSpeakPriority,
}) => {
  const goalPct = Math.max(0, Math.min(100, goalUsd > 0 ? (currentCashUsd / goalUsd) * 100 : 0));

  const cardClass =
    primary.kind === 'SNIPE'
      ? 'obsidian-spotlight-snipe'
      : primary.direction === 'BUY'
      ? 'obsidian-spotlight-buy'
      : primary.direction === 'SELL'
      ? 'obsidian-spotlight-sell'
      : 'obsidian-panel';

  const voiceText =
    flip?.status === 'CONFIRMED'
      ? `Priority flip alert. ${flip.symbol} ${flip.timeframe} thesis flipped against ${flip.originalDirection}. New direction ${flip.newDirection}. Target cash out ${flip.flipTargetPct} percent.`
      : primary.kind === 'WAIT'
      ? `${primary.symbol} ${primary.timeframe} stands at WAIT. ${primary.detail}`
      : `${primary.symbol} ${primary.timeframe} ${primary.kind.toLowerCase()} call. ${primary.direction} around ${primary.buyInOddsPct} percent, target cash out ${primary.targetCashOutLowPct} to ${primary.targetCashOutHighPct} percent. Stop at ${primary.stopOddsPct} percent.`;

  return (
    <div className="space-y-4">
      {/* Unmistakable FLIP Banner — ONLY appears in same column when a Flip is forming/confirmed */}
      {flip && (
        <div className="obsidian-spotlight-flip relative overflow-hidden rounded-xl p-5">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/[0.06]">
            <div className="signal-scan-line h-full w-1/2 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Repeat2 className="h-4 w-4" />
                <span>
                  {flip.status === 'CONFIRMED' ? 'CONFIRMED FLIP CALL' : 'FLIP FORMING WARNING'} ·{' '}
                  {flip.symbol} {flip.timeframe}
                </span>
              </div>
              <h3 className="font-display text-xl font-bold text-slate-50">
                Flip {flip.originalDirection === 'LONG' ? 'BUY' : 'SELL'} →{' '}
                <span className={flip.newDirection === 'BUY' ? 'text-[#22E58B]' : 'text-[#FF4D6A]'}>
                  {flip.newDirection}
                </span>
              </h3>
              <p className="text-xs leading-relaxed text-slate-200">{flip.reason}</p>
              <p className="font-mono text-xs tabular-nums text-amber-200">
                Est. Flip Entry ~{flip.flipBuyInPct}% · Target Cash-Out {flip.flipTargetPct}%
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSpeakPriority(voiceText, 'critical')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.15] bg-black/40 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08]"
              >
                <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                <span>Alert Voice</span>
              </button>
              <button
                type="button"
                onClick={() => onExecuteFlip(flip.tradeId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-[#06080B] hover:bg-amber-300"
              >
                <Repeat2 className="h-3.5 w-3.5" />
                <span>Paper Flip Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single-Column Active Priority Call Spotlight */}
      <div className={`${cardClass} relative overflow-hidden rounded-xl p-5 sm:p-6 space-y-5`}>
        {primary.kind !== 'WAIT' && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/[0.05]">
            <div
              className={`signal-scan-line h-full w-1/2 bg-gradient-to-r from-transparent ${
                primary.kind === 'SNIPE'
                  ? 'via-[#00D4FF]'
                  : primary.direction === 'BUY'
                  ? 'via-[#00F090]'
                  : 'via-[#FF2A4D]'
              } to-transparent`}
            />
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`font-semibold ${
                  primary.kind === 'SNIPE'
                    ? 'text-[#00D4FF]'
                    : primary.direction === 'BUY'
                    ? 'text-[#00F090]'
                    : primary.direction === 'SELL'
                    ? 'text-[#FF2A4D]'
                    : 'text-[#FFB800]'
                }`}
              >
                {primary.kind === 'WAIT'
                  ? 'Single-Column Call Gate · WAIT'
                  : `Priority ${primary.kind} Call · ${primary.targetMoveLabel}`}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">
                Paper Call Only (Live trading gated)
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-50 flex items-center gap-2.5">
              {primary.direction === 'BUY' && <ArrowUpRight className="h-7 w-7 text-[#22E58B]" />}
              {primary.direction === 'SELL' && <ArrowDownRight className="h-7 w-7 text-[#FF4D6A]" />}
              <span>{primary.headline}</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">{primary.detail}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onSpeakPriority(voiceText, primary.kind === 'WAIT' ? 'info' : 'success')
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-black/35 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#F0B94E]" />
              <span>Speak Call</span>
            </button>

            {primary.direction !== 'WAIT' && (
              <button
                type="button"
                onClick={() =>
                  onTakePaperCall(
                    primary.direction === 'BUY' ? 'LONG' : 'SHORT',
                    primary.kind === 'SNIPE' ? 'SNIPE' : 'SCALP'
                  )
                }
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                  primary.direction === 'BUY'
                    ? 'bg-[#22E58B] text-[#06080B] hover:bg-[#49F2A3]'
                    : 'bg-[#FF4D6A] text-white hover:bg-[#FF6B84]'
                }`}
              >
                <span>Take Paper {primary.direction}</span>
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Aggressive BUY / SELL Pressure Meter */}
        <div className="space-y-2 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="font-semibold text-[#22E58B]">
              BUY PRESSURE {primary.buyPressurePct}%
            </span>
            <span className="hidden text-slate-400 sm:inline">Aggressive Order Flow</span>
            <span className="font-semibold text-[#FF4D6A]">
              SELL PRESSURE {primary.sellPressurePct}%
            </span>
          </div>
          <div className="relative flex h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full bg-gradient-to-r from-emerald-600 to-[#22E58B] transition-all duration-500"
              style={{ width: `${primary.buyPressurePct}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-[#FF4D6A] to-rose-700 transition-all duration-500"
              style={{ width: `${primary.sellPressurePct}%` }}
            />
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-white/70" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
            <span>{primary.pressureSource}</span>
            <span>
              Resting limit book: Bids {primary.restingBidPct}% / Asks {primary.restingAskPct}%
            </span>
          </div>
        </div>

        {/* Buy-In % → Target Cash-Out % Strip (shown clearly whenever a call is active) */}
        {primary.kind !== 'WAIT' ? (
          <div className="grid gap-3 sm:grid-cols-4 border-t border-white/[0.08] pt-4 font-mono text-xs tabular-nums">
            <div className="rounded-lg bg-black/30 p-3 border border-white/[0.07]">
              <span className="text-slate-400 font-sans">Est. Buy-In %</span>
              <p className="mt-1 text-lg font-bold text-slate-50">{primary.buyInOddsPct}%</p>
              <p className="text-[11px] text-slate-500">Spot {formatPriceRaw(primary.spotEntry)}</p>
            </div>
            <div className="rounded-lg bg-black/30 p-3 border border-[#22E58B]/25">
              <span className="text-[#22E58B] font-sans">Cash-Out Target %</span>
              <p className="mt-1 text-lg font-bold text-[#22E58B]">
                {primary.targetCashOutLowPct}–{primary.targetCashOutHighPct}%
              </p>
              <p className="text-[11px] text-slate-500">
                Spot {formatPriceRaw(primary.spotTarget)}
              </p>
            </div>
            <div className="rounded-lg bg-black/30 p-3 border border-[#FF4D6A]/25">
              <span className="text-[#FF4D6A] font-sans">Stop / Invalidation %</span>
              <p className="mt-1 text-lg font-bold text-[#FF4D6A]">{primary.stopOddsPct}%</p>
              <p className="text-[11px] text-slate-500">
                Spot {formatPriceRaw(primary.spotStop)}
              </p>
            </div>
            <div className="rounded-lg bg-black/30 p-3 border border-[#F0B94E]/25">
              <span className="text-[#F7D586] font-sans">Your Paper Goal</span>
              <p className="mt-1 text-lg font-bold text-slate-50">{goalPct.toFixed(0)}%</p>
              <p className="text-[11px] text-slate-500">
                {formatUsd(currentCashUsd)} / {formatUsd(goalUsd)}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-4 text-xs">
            <div className="space-y-1 text-slate-400">
              {primary.reasons.slice(0, 2).map((r, i) => (
                <p key={i}>· {r}</p>
              ))}
            </div>
            <div className="flex items-center gap-2 font-mono tabular-nums text-slate-300">
              <ShieldCheck className="h-4 w-4 text-[#F0B94E]" />
              <span>
                Goal {formatUsd(currentCashUsd)} / {formatUsd(goalUsd)} ({goalPct.toFixed(0)}%)
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
