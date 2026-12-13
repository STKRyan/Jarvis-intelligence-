import React, { useState } from 'react';

const SECTIONS = [
  {
    id: 'reality',
    title: '01. Honest Audit: Is a 70–80% Win Rate Realistic?',
    body: [
      'A sustained 70–80% win rate on 5m and 15m crypto directional calls is extraordinarily rare once fees, spread, and slippage are included. At a 1:1 risk/reward, break-even after 0.10% round-trip taker fees and 0.05% slippage often requires ~53–58% accuracy on small 0.5%–1% moves.',
      'To prove 70–80% is NOT luck, you need a minimum of n = 200 to n = 400 out-of-sample, walk-forward trades per timeframe/strategy. With n = 20 trades and 15 wins (75%), the Wilson 95% confidence interval is roughly 53%–89% — statistically indistinguishable from a coin flip plus mild bias.',
      'Worse, chasing win rate alone destroys expectancy: taking tight +0.4% winners and holding -2.5% losers yields an 80% win rate that STILL bleeds equity over time. Measure Expectancy (E = P_win * AvgWin - P_loss * AvgLoss - Costs), Profit Factor (> 1.4), and Max Drawdown alongside Win Rate.',
    ],
  },
  {
    id: 'top20',
    title: '02. Highest-Impact Engineering Improvements (Prioritized)',
    body: [
      '1. Replace Majority Voting with Evidence-Based Veto Gates (Implemented): Weak consensus multiplies noise. Require independent directional thesis + zero active hard vetoes (spread/sweep/disagreement/chop).',
      '2. Separate 5m and 15m State Machines & True Wall-Clock Timers (Implemented): Prevents look-ahead leakage and timer bleed between Polymarket/spot 5-minute and 15-minute rounds.',
      '3. Include Execution Drag (Fees + Spread + Slippage) in Every Paper Trade (Implemented): Eliminates fantasy backtest curves that collapse live.',
      '4. Preserve Original Calls on Flips (Implemented): Log both originalPredictionWon and post-flip outcome separately so flips never mask bad initial reads.',
      '5. Add Cross-Source Disagreement Guards (Implemented): Compares primary exchange vs secondary CoinGecko feed and flags divergence above 30 bps.',
      '6. Add Order-Flow Delta / CVD & Liquidation Feeds (Next Essential Backend Upgrade): Binance Futures WebSocket aggTrade stream + forceOrder liquidation stream gives true aggressive buyer/seller dominance instead of static book snapshots.',
      '7. Add Regime-Conditioned Probability Calibration (Platt/Isotonic Scaling): Calibrate raw confidence scores separately per asset (BTC vs HYPE), timeframe (5m vs 15m), and regime (Trending vs Chop).',
      '8. Add Walk-Forward & Embargoed Purged Cross-Validation: Prevent overlapping 5m/15m candle windows from leaking future labels into training history.',
      '9. Add Explicit Time-of-Day & Funding-Settlement Filters: Avoid thin Sunday/Asia crossover chop and extreme funding-rate reset spikes.',
      '10. Add BTC-Beta Dominance Guard: Require altcoins (SOL, XRP, DOGE, BNB, HYPE) to respect BTC 15m impulse direction before taking counter-trend entries.',
    ],
  },
  {
    id: 'indicators',
    title: '03. Indicators to Keep vs Remove (Cut Redundancy)',
    body: [
      'KEEP — ATR(14) normalized to price (%): Measures real volatility regime and sizes stop-losses honestly.',
      'KEEP — Completed 5-Candle Story (Body/Wick/Overlap/Volume): Clean price-action acceptance vs rejection without lag.',
      'KEEP — Order Book Imbalance + Spread (bps) + Sweep Detection: Direct liquidity & execution-cost evidence.',
      'KEEP — RSI(14) ONLY as an extreme veto (e.g., block BUY > 78, block SELL < 22) — never as a standalone entry signal.',
      'KEEP — Structural BOS / CHoCH & Fair Value Gaps: Objective invalidation anchors.',
      'REMOVE / AVOID — Stacking MACD + Stochastic + CCI + RSI + 4 EMAs simultaneously: They are all derivatives of the same past closing prices and create illusion of "5 confirmations" (collinearity).',
      'REMOVE / AVOID — Social-media "guaranteed sniper" percentages or static uncalibrated AI confidence scores.',
    ],
  },
  {
    id: 'pseudocode',
    title: '04. Core Veto & Thesis-Flip State Machine Logic',
    code: `function evaluateRound(market, tf) {
  if (!isFresh(market.primary, maxAgeSec: 12)) return WAIT("Stale primary feed");
  if (spreadBps(market.book) > 15) return WAIT("Thin liquidity / wide spread");
  if (disagreementBps(market.primary, market.secondary) > 35) return WAIT("Feed disagreement");

  const kings = analyzeCompleted5Candles(market.closedCandles[tf]);
  if (kings.overlapRatio >= 0.75) return WAIT("Chop box — no directional edge");

  const vetoes = [
    orderFlowBrain.vetoIfSweepOrThin(market.book, market.anomalies),
    technicalBrain.vetoIfExtremeExhaustion(market.rsi14, kings.call),
    intelligenceBrain.vetoIfBadRegime(market.regime, market.btcBeta)
  ].filter(Boolean);

  if (vetoes.length > 0) return WAIT(vetoes.join(" | "));
  return CONFIRMED(kings.call, kings.entry, kings.stop, kings.target);
}

// Never hide original error when flipping:
function evaluateOpenThesis(trade, freshEvidence) {
  if (freshEvidence.opposingHardVetoCount >= 2 && freshEvidence.bosAgainstTrade) {
    recordOriginalOutcome(trade, won: false); // Preserved permanently!
    closePaper(trade, reason: "FLIP_INVALIDATION");
    openOppositePaper(trade.symbol, trade.tf, strategy: "FLIP", parentId: trade.id);
  }
}`,
  },
  {
    id: 'dont-build',
    title: '05. Features & Claims You Should NOT Build',
    body: [
      'DO NOT wire live real-money execution APIs until paper trading demonstrates positive net expectancy after fees/slippage across n >= 200 out-of-sample trades per strategy.',
      'DO NOT hardcode or advertise "70–80% Win Rate Guaranteed" or "Crypto Genie" claims in user-facing marketing — creates legal liability and false trader confidence.',
      'DO NOT erase or overwrite the original prediction when a position flips to the opposite side.',
      'DO NOT treat offline or unreachable data sources as neutral/bullish confirmation — they must ABSTAIN or veto.',
      'DO NOT let subscription tier (Standard $15 / Premium $25 / Insane $35) alter trading signal integrity or suppress risk warnings.',
    ],
  },
  {
    id: 'live-readiness',
    title: '06. Live-Money Readiness Gate & Data Roadmap',
    body: [
      'Gate 1 (Data): Add server-side WebSockets for Binance Futures aggTrade/CVD, liquidation streams, Open Interest, Funding Rates, and Polymarket CLOB mid-prices with latency logging.',
      'Gate 2 (Memory): Migrate local browser storage to PostgreSQL / TimescaleDB to safely store the 143,261+ historical votes alongside immutable audit snapshots and walk-forward backtests.',
      'Gate 3 (Validation): Achieve n >= 200 out-of-sample paper trades per active strategy with net expectancy > 0 after realistic fees and slippage, verified Max Drawdown < 15%, and Wilson CI lower bound above break-even.',
      'Gate 4 (Execution Safety): Separate read-only keys from trade keys, enforce hard server-side daily loss kill-switches, max $1–$10 canary sizing, and explicit manual owner arming.',
    ],
  },
];

export const ExpertReviewView: React.FC = () => {
  const [openId, setOpenId] = useState(SECTIONS[0].id);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-white/[0.08] bg-[#0F1318] p-6">
        <p className="text-xs font-medium text-[#E6C67E]">
          Jarvis Enterprises 3.0 · Quantitative Research &amp; Architecture Audit
        </p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-slate-100">
          Accuracy before activity. Protection before profit. Evidence before confidence.
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">
          A direct, technically grounded challenge and improvement blueprint reviewing your entire specification — including statistical tests for the 70–80% win-rate goal, redundant indicator pruning, veto architecture, and live-money safety gates.
        </p>
      </div>

      <div className="space-y-3">
        {SECTIONS.map((sec) => {
          const isOpen = openId === sec.id;
          return (
            <div
              key={sec.id}
              className="rounded-lg border border-white/[0.07] bg-[#0F1318] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? '' : sec.id)}
                className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-white/[0.03]"
              >
                <span className="font-display text-sm font-semibold text-slate-100">
                  {sec.title}
                </span>
                <span className="font-mono text-xs text-slate-500">
                  {isOpen ? 'Hide' : 'Read'}
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-white/[0.06] px-5 py-4 space-y-3 text-sm leading-relaxed text-slate-300">
                  {sec.body?.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                  {sec.code && (
                    <pre className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090B0E] p-4 font-mono text-xs leading-relaxed text-slate-200">
                      <code>{sec.code}</code>
                    </pre>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
