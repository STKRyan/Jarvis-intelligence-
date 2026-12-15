import React, { useEffect, useRef, useState } from 'react';
import {
  Flame,
  Gamepad2,
  Lock,
  Play,
  Repeat2,
  Shield,
  Square,
  Target,
  Zap,
} from 'lucide-react';
import {
  BotConfig,
  ConsensusEvaluation,
  ExecutionMode,
  MarketInterval,
  MarketPrice,
  PaperTrade,
  PlayByPlayEvent,
  PredictionMarketRow,
  RiskTier,
  SetupRiskScore,
  StrategyFilterTag,
  TRACKED_MARKETS,
  UserPreferenceProfile,
} from '../types/jarvis';
import { computePerformanceMetrics, formatCountdown, formatPriceRaw, formatUsd, getRoundCountdown } from '../lib/marketEngine';
import { RISK_TIER_PRESETS, applyRiskTierPreset } from '../lib/riskMiddleware';

interface LiveTraderArenaProps {
  timeframe: MarketInterval;
  activeSymbol: string;
  prices: Record<string, MarketPrice>;
  consensus: ConsensusEvaluation;
  config: BotConfig;
  cash5m: number;
  cash15m: number;
  trades5m: PaperTrade[];
  trades15m: PaperTrade[];
  bestWinStreak: number;
  playByPlay: PlayByPlayEvent[];
  prediction5m: PredictionMarketRow[];
  prediction15m: PredictionMarketRow[];
  nowMs: number;
  onSelectTimeframe: (tf: MarketInterval) => void;
  onUpdateConfig: (next: BotConfig) => void;
  onEvaluateNow: () => void;
  onFlipTrade: (tf: MarketInterval, id: string) => void;
  onCloseTrade: (tf: MarketInterval, id: string) => void;
  onQuickTrade: (tf: MarketInterval, dir: 'LONG' | 'SHORT', strat: 'SCALP' | 'SNIPE') => void;
  userPrefs: UserPreferenceProfile;
  activeRiskScore: SetupRiskScore;
  onUpdatePrefs: (next: UserPreferenceProfile) => void;
  executionMode: ExecutionMode;
  onChangeExecutionMode: (mode: ExecutionMode) => void;
  safeVaultUsd: number;
  onDepositVault: (amount: number) => void;
  onWithdrawVault: (amount: number) => void;
  gateBypass: boolean;
  onToggleGateBypass: () => void;
  onManualRealCall: (dir: 'UP' | 'DOWN') => void;
}

const COIN_COLORS: Record<string, string> = {
  BTC: '#F7931A',
  ETH: '#8B9BFF',
  SOL: '#00F090',
  XRP: '#00D4FF',
  DOGE: '#FFD166',
  BNB: '#FFB800',
  HYPE: '#FF2A4D',
};

const TAG_COLORS: Record<string, string> = {
  SNIPE: '#00D4FF',
  SCALP: '#FFB800',
  FLIP: '#FF6A00',
  HOLD: '#00F090',
  EXIT: '#FF2A4D',
  SKIP: '#94A3B8',
  ODDS: '#C084FC',
  GOAL: '#00F090',
};

export const LiveTraderArena: React.FC<LiveTraderArenaProps> = ({
  timeframe,
  activeSymbol,
  prices,
  consensus,
  config,
  cash5m,
  cash15m,
  trades5m,
  trades15m,
  bestWinStreak,
  playByPlay,
  prediction5m,
  prediction15m,
  nowMs,
  onSelectTimeframe,
  onUpdateConfig,
  onEvaluateNow,
  onFlipTrade,
  onCloseTrade,
  onQuickTrade,
  userPrefs,
  activeRiskScore,
  onUpdatePrefs,
  executionMode,
  onChangeExecutionMode,
  safeVaultUsd,
  onDepositVault,
  onWithdrawVault,
  gateBypass,
  onToggleGateBypass,
  onManualRealCall,
}) => {
  const [vaultAmountInput, setVaultAmountInput] = useState('50');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const cash = timeframe === '15m' ? cash15m : cash5m;
  const trades = timeframe === '15m' ? trades15m : trades5m;
  const openTrades = trades.filter((t) => t.status === 'OPEN');
  const closedTrades = trades.filter((t) => t.status !== 'OPEN');
  const stats = computePerformanceMetrics(trades);
  const combinedTrades = [...trades5m, ...trades15m];
  const combinedStats = computePerformanceMetrics(combinedTrades);
  const combinedNetPnl = combinedTrades
    .filter((t) => t.status !== 'OPEN')
    .reduce((acc, t) => acc + t.pnlUsd, 0);
  const gateTarget = 200;
  const gateProgressPct = Math.min(100, (combinedStats.n / gateTarget) * 100);
  const gatePassed = combinedStats.n >= gateTarget && combinedStats.expectancyUsd > 0;
  const botRealUnlocked = gatePassed || gateBypass;
  const timer = getRoundCountdown(timeframe, nowMs);
  const preds = timeframe === '15m' ? prediction15m : prediction5m;

  // Compute live unrealized P&L on every open position
  const openLive = openTrades.map((t) => {
    const spot = prices[t.symbol]?.price ?? t.entryPrice;
    const rawPct =
      ((spot - t.entryPrice) / Math.max(t.entryPrice, 1e-9)) *
      100 *
      (t.direction === 'LONG' ? 1 : -1);
    const liveUsd = t.positionUsd * (rawPct / 100);
    return { trade: t, spot, rawPct, liveUsd };
  });

  const unrealizedUsd = openLive.reduce((acc, x) => acc + x.liveUsd, 0);
  const equityUsd = cash + unrealizedUsd;
  const goalPct = Math.max(0, Math.min(100, config.targetBankrollUsd > 0 ? (equityUsd / config.targetBankrollUsd) * 100 : 0));

  // Smart Scalp vs Hold advisor
  const holdAdvisor = (() => {
    if (consensus.finalCall === 'WAIT') {
      return {
        label: 'SHIELD UP · WAIT',
        color: '#94A3B8',
        detail: 'Low clarity or active veto — Jarvis stays out to protect your gained profit.',
      };
    }
    if (consensus.setupType === 'SNIPE') {
      return {
        label: 'HOLD FOR SNIPE (50%+)',
        color: '#00D4FF',
        detail: 'Strong multi-candle volume & alignment support holding longer toward extended target.',
      };
    }
    return {
      label: 'QUICK SCALP (10–20%)',
      color: '#FFB800',
      detail: 'Take clean base-hit percentage and exit quickly before momentum stalls.',
    };
  })();

  // Draw High-DPI Video-Game Equity & Floating Coin Badge Chart
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = 320;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background obsidian grid
    ctx.fillStyle = '#060609';
    ctx.fillRect(0, 0, w, h);

    const padL = 56;
    const padR = 24;
    const padT = 46;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Subtle crimson/slate grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
    }

    // Build chronological equity points from closed trades + live equity tail
    const chronological = [...closedTrades].reverse();
    let running = config.startingBankrollUsd;
    const points: Array<{
      val: number;
      label: string;
      symbol?: string;
      strategy?: string;
      pnl?: number;
      pct?: number;
      isOpen?: boolean;
    }> = [{ val: running, label: 'Start' }];

    for (const t of chronological.slice(-16)) {
      running += t.pnlUsd;
      points.push({
        val: Math.max(0, running),
        label: t.symbol,
        symbol: t.symbol,
        strategy: t.strategy,
        pnl: t.pnlUsd,
        pct: t.pnlPct,
      });
    }

    if (openLive.length > 0) {
      for (const o of openLive) {
        points.push({
          val: Math.max(0, running + o.liveUsd),
          label: o.trade.symbol,
          symbol: o.trade.symbol,
          strategy: o.trade.strategy,
          pnl: o.liveUsd,
          pct: o.rawPct,
          isOpen: true,
        });
      }
    } else {
      points.push({ val: Math.max(0, equityUsd), label: 'Now' });
    }

    const minVal = Math.min(...points.map((p) => p.val), config.startingBankrollUsd * 0.88);
    const maxVal = Math.max(
      ...points.map((p) => p.val),
      config.startingBankrollUsd * 1.15,
      config.targetBankrollUsd > 0 && config.targetBankrollUsd <= config.startingBankrollUsd * 2.5
        ? config.targetBankrollUsd
        : config.startingBankrollUsd * 1.25
    );
    const span = Math.max(1, maxVal - minVal);

    const xAt = (idx: number) =>
      points.length <= 1 ? padL : padL + (idx / (points.length - 1)) * plotW;
    const yAt = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;

    // Y-axis dollar labels
    ctx.fillStyle = '#64748b';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = minVal + (span / 4) * (4 - i);
      ctx.fillText(`$${v.toFixed(0)}`, padL - 8, padT + (plotH / 4) * i + 3);
    }

    // Target goal dashed line
    if (config.targetBankrollUsd >= minVal && config.targetBankrollUsd <= maxVal) {
      const gy = yAt(config.targetBankrollUsd);
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(0, 212, 255, 0.55)';
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#00D4FF';
      ctx.textAlign = 'left';
      ctx.fillText(`GOAL $${config.targetBankrollUsd}`, padL + 6, gy - 6);
    }

    // Gradient neon area fill under equity curve
    const isUp = equityUsd >= config.startingBankrollUsd;
    const lineColor = isUp ? '#00F090' : '#FF2A4D';
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, isUp ? 'rgba(0, 240, 144, 0.28)' : 'rgba(255, 42, 77, 0.28)');
    grad.addColorStop(1, 'rgba(6, 6, 9, 0)');

    ctx.beginPath();
    points.forEach((p, idx) => {
      const x = xAt(idx);
      const y = yAt(p.val);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(xAt(points.length - 1), padT + plotH);
    ctx.lineTo(xAt(0), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Main glowing equity line
    ctx.beginPath();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = lineColor;
    ctx.shadowBlur = 10;
    points.forEach((p, idx) => {
      const x = xAt(idx);
      const y = yAt(p.val);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Floating video-game COIN ICONS with live profit/loss labels above each trade node
    points.forEach((p, idx) => {
      if (!p.symbol) return;
      const x = xAt(idx);
      const y = yAt(p.val);
      const coinBg = COIN_COLORS[p.symbol] ?? '#FF2A4D';
      const pnlVal = p.pnl ?? 0;
      const pnlColor = pnlVal >= 0 ? '#00F090' : '#FF2A4D';

      // Node glow ring for open positions
      if (p.isOpen) {
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.strokeStyle = pnlColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Coin badge circle
      ctx.beginPath();
      ctx.arc(x, y, 11.5, 0, Math.PI * 2);
      ctx.fillStyle = coinBg;
      ctx.fill();

      ctx.fillStyle = '#050507';
      ctx.font = 'bold 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.symbol.slice(0, 3), x, y + 3);

      // Profit / Loss callout floating above coin icon
      const labelTxt = `${pnlVal >= 0 ? '+' : ''}$${pnlVal.toFixed(2)}`;
      ctx.fillStyle = pnlColor;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(labelTxt, x, Math.max(14, y - 20));

      if (p.strategy) {
        ctx.fillStyle = TAG_COLORS[p.strategy] ?? '#cbd5e1';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText(p.strategy === 'KINGS_5C' ? '5C' : p.strategy, x, Math.min(h - 10, y + 23));
      }
    });
  }, [closedTrades, openLive, equityUsd, config.startingBankrollUsd, config.targetBankrollUsd]);

  const activePoly = preds.find((p) => p.symbol === activeSymbol)?.polymarket;

  return (
    <div className="space-y-6">
      {/* Arena Header: Paper vs Real-Money Mode Switch + HUD Stats */}
      <div className="neon-crimson-panel relative overflow-hidden rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5C77]">
              <Gamepad2 className="h-4 w-4" />
              <span>LIVE TRADER ARENA · {timeframe.toUpperCase()} ENGINE</span>
              <span className="inline-block h-2 w-2 rounded-full bg-[#00F090] neon-dot-pulse" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Jarvis Play-by-Play Money Chart
            </h2>
            <p className="text-xs text-slate-300">
              Courtroom Confidence:{' '}
              <strong className="font-mono text-[#00F090]">{consensus.confidencePct}%</strong> ·
              Breathing:{' '}
              <strong className="text-[#00D4FF]">{consensus.breathing.phaseLabel}</strong>{' '}
              ({consensus.breathing.earlyMoveBias} tilt, {consensus.breathing.energyScore}/100 coil)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeExecutionMode('PAPER')}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                executionMode === 'PAPER'
                  ? 'bg-[#00F090] text-black'
                  : 'border border-white/[0.14] bg-black/40 text-slate-300'
              }`}
            >
              Paper Mode
            </button>
            <button
              type="button"
              disabled
              aria-label="Real-money execution is disabled"
              onClick={() => onChangeExecutionMode('REAL')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                executionMode === 'REAL'
                  ? 'bg-[#FF2A4D] text-white'
                  : 'border border-[#FF2A4D]/40 bg-black/40 text-[#FF5C77]'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Real Money</span>
            </button>
            {(['5m', '15m'] as MarketInterval[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectTimeframe(tf)}
                className={`rounded-lg px-3 py-2 font-mono text-xs font-semibold ${
                  timeframe === tf
                    ? 'bg-white/[0.16] text-white'
                    : 'border border-white/[0.1] text-slate-400'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {/* 200-Call Paper Gate + Safe Vault & Manual Real Up/Down */}
        <div className="mt-4 grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-lg border border-white/[0.09] bg-black/55 p-4 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-bold text-slate-200">
                200-Call Paper Gate ({combinedStats.n} / {gateTarget} resolved)
              </span>
              <span
                className="font-mono font-semibold"
                style={{
                  color: botRealUnlocked
                    ? '#00F090'
                    : executionMode === 'REAL'
                    ? '#FF2A4D'
                    : '#00D4FF',
                }}
              >
                {gatePassed
                  ? 'QUALIFIED (SIMULATED LEDGER)'
                  : gateBypass
                  ? 'BYPASS ACTIVE (LEDGER ONLY)'
                  : executionMode === 'REAL'
                  ? 'AUTO-BOT LOCKED'
                  : `${Math.max(0, gateTarget - combinedStats.n)} calls remaining`}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.09]">
              <div
                className="h-full transition-all duration-500"
                style={{
                  width: `${Math.max(2, gateProgressPct)}%`,
                  background: botRealUnlocked
                    ? '#00F090'
                    : 'linear-gradient(90deg, #00D4FF, #B388FF, #FF2A4D)',
                }}
              />
            </div>
            <p className="text-slate-400 leading-relaxed">
              Real Money mode, Safe Vault deposits, and the bypass switch operate inside your local simulated ledger only — live exchange API keys and real-money routing are not connected.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[11px] text-slate-300">
                Paper Win Rate: {combinedStats.n > 0 ? `${combinedStats.winRate.toFixed(1)}%` : '—'} · Net P&amp;L:{' '}
                {combinedNetPnl >= 0 ? '+' : ''}
                {formatUsd(combinedNetPnl)}
              </span>
              <button
                type="button"
                disabled
                aria-label="Safety bypass is disabled"
                onClick={onToggleGateBypass}
                className={`rounded-lg border px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                  gateBypass
                    ? 'border-[#FFB800]/70 bg-[#FFB800]/15 text-[#FFD36B]'
                    : 'border-white/[0.14] bg-black/50 text-slate-300 hover:border-[#FFB800]/50'
                }`}
              >
                {gateBypass ? 'Disable Manual Bypass' : 'Manual Bypass Override'}
              </button>
            </div>
          </div>

          {/* Safe Vault & Manual Real Up/Down Calls */}
          <div className="lg:col-span-5 rounded-lg border border-[#FF2A4D]/30 bg-black/55 p-4 text-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono font-bold text-[#FF5C77]">Safe Vault (Simulated Ledger)</p>
                <p className="text-[11px] text-slate-400">
                  Instant ledger deposit · Bot spend locked behind 200-call gate
                </p>
              </div>
              <p className="font-mono text-xl font-bold tabular-nums text-[#00F090]">
                {formatUsd(safeVaultUsd)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[20, 50, 100].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => onDepositVault(amt)}
                  className="rounded border border-[#00F090]/35 bg-[#00F090]/10 px-2.5 py-1 font-mono text-[11px] font-bold text-[#00F090] hover:bg-[#00F090]/20"
                >
                  +${amt}
                </button>
              ))}
              <input
                type="number"
                min={1}
                step={5}
                value={vaultAmountInput}
                onChange={(e) => setVaultAmountInput(e.target.value)}
                aria-label="Vault amount"
                className="w-20 rounded border border-white/[0.12] bg-black/70 px-2 py-1 font-mono text-[11px] text-white focus:border-[#00D4FF] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onDepositVault(Math.max(1, Number(vaultAmountInput) || 20))}
                className="rounded border border-[#00D4FF]/45 bg-[#00D4FF]/15 px-2.5 py-1 font-mono text-[11px] font-bold text-[#7CE8FF]"
              >
                Deposit
              </button>
              <button
                type="button"
                onClick={() => onWithdrawVault(Math.max(1, Number(vaultAmountInput) || 20))}
                className="rounded border border-white/[0.15] bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:text-white"
              >
                Withdraw
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/[0.07]">
              <button
                type="button"
                disabled
                aria-label="Real-money upward trade is disabled"
                onClick={() => onManualRealCall('UP')}
                className="rounded-lg bg-[#00F090] py-2 font-mono text-xs font-bold text-[#040508] hover:brightness-110"
              >
                Manual Real Up ({activeSymbol})
              </button>
              <button
                type="button"
                disabled
                aria-label="Real-money downward trade is disabled"
                onClick={() => onManualRealCall('DOWN')}
                className="rounded-lg bg-[#FF2A4D] py-2 font-mono text-xs font-bold text-white hover:brightness-110"
              >
                Manual Real Down ({activeSymbol})
              </button>
            </div>
          </div>
        </div>

        {/* Persistent Always-On Loop & Configurable Asset / Strategy / Risk Filters */}
        <div className="mt-4 rounded-lg border border-[#00D4FF]/25 bg-black/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-[#00D4FF]">
                Always-On Execution Loop
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                Active score:{' '}
                <strong style={{ color: activeRiskScore.passed ? '#00F090' : '#FF2A4D' }}>
                  {activeRiskScore.compositeScore}/100 ({activeRiskScore.grade})
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={userPrefs.loopIntervalSec}
                onChange={(e) =>
                  onUpdatePrefs({ ...userPrefs, loopIntervalSec: Number(e.target.value) })
                }
                aria-label="Loop interval"
                className="rounded-lg border border-white/[0.12] bg-black/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-[#00D4FF] focus:outline-none"
              >
                <option value={15}>Every 15s</option>
                <option value={30}>Every 30s</option>
                <option value={60}>Every 60s</option>
              </select>
              <button
                type="button"
                disabled
                aria-label="Automatic execution loop is disabled"
                onClick={() =>
                  onUpdatePrefs({ ...userPrefs, autoExecuteLoop: !userPrefs.autoExecuteLoop })
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  userPrefs.autoExecuteLoop
                    ? 'bg-[#FF2A4D] text-white'
                    : 'bg-[#00F090] text-[#040508] hover:brightness-110'
                }`}
              >
                {userPrefs.autoExecuteLoop ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>Auto Loop Locked (paper safety)</span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 pt-1 lg:grid-cols-12 text-xs">
            <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-slate-400 mr-1">Assets</span>
              {TRACKED_MARKETS.map((m) => {
                const active = userPrefs.allowedAssets.includes(m.symbol);
                return (
                  <button
                    key={m.symbol}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? userPrefs.allowedAssets.filter((s) => s !== m.symbol)
                        : [...userPrefs.allowedAssets, m.symbol];
                      if (next.length > 0) onUpdatePrefs({ ...userPrefs, allowedAssets: next });
                    }}
                    className={`rounded border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[#00D4FF]/60 bg-[#00D4FF]/15 text-[#7CE8FF]'
                        : 'border-white/[0.08] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {m.symbol}
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-4 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-slate-400 mr-1">Strategies</span>
              {(['SNIPE', 'FLIP', 'SCALP'] as StrategyFilterTag[]).map((s) => {
                const active = userPrefs.allowedStrategies.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? userPrefs.allowedStrategies.filter((x) => x !== s)
                        : [...userPrefs.allowedStrategies, s];
                      if (next.length > 0) onUpdatePrefs({ ...userPrefs, allowedStrategies: next });
                    }}
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[#FFB800]/65 bg-[#FFB800]/15 text-[#FFD36B]'
                        : 'border-white/[0.08] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-3 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-slate-400 mr-1">Risk</span>
              {(['SAFE', 'MODERATE', 'RISKY'] as RiskTier[]).map((tier) => {
                const preset = RISK_TIER_PRESETS[tier];
                const active = userPrefs.riskTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => onUpdatePrefs(applyRiskTierPreset(userPrefs, tier))}
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-black/75 text-white'
                        : 'border-white/[0.08] text-slate-500 hover:text-slate-300'
                    }`}
                    style={active ? { borderColor: preset.accentHex, color: preset.accentHex } : undefined}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* HUD Scoreboard Strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 font-mono tabular-nums">
          <div className="rounded-lg border border-white/[0.08] bg-black/50 p-3.5">
            <span className="font-sans text-[11px] text-slate-400">Live Equity</span>
            <p className={`mt-1 text-2xl font-bold ${equityUsd >= config.startingBankrollUsd ? 'text-[#00F090]' : 'text-[#FF2A4D]'}`}>
              {formatUsd(equityUsd)}
            </p>
            <p className="text-[11px] text-slate-500">
              Open P&amp;L: {unrealizedUsd >= 0 ? '+' : ''}{formatUsd(unrealizedUsd)}
            </p>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-black/50 p-3.5">
            <span className="font-sans text-[11px] text-slate-400">Goal XP ({formatUsd(config.targetBankrollUsd)})</span>
            <p className="mt-1 text-2xl font-bold text-[#00D4FF]">{goalPct.toFixed(0)}%</p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
              <div className="h-full bg-gradient-to-r from-[#FF2A4D] to-[#00D4FF]" style={{ width: `${goalPct}%` }} />
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-black/50 p-3.5">
            <span className="font-sans text-[11px] text-slate-400 flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-[#FFB800]" /> Combo Streak
            </span>
            <p className="mt-1 text-2xl font-bold text-[#FFB800]">{stats.currentStreak}W</p>
            <p className="text-[11px] text-slate-500">Best {bestWinStreak} · Win {stats.n > 0 ? `${stats.winRate.toFixed(0)}%` : '—'}</p>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-black/50 p-3.5">
            <span className="font-sans text-[11px] text-slate-400 flex items-center gap-1">
              <Zap className="h-3.5 w-3.5 text-[#00D4FF]" /> Round Timer ({timeframe})
            </span>
            <p className="mt-1 text-2xl font-bold text-white">{formatCountdown(timer.secondsLeft)}</p>
            <p className="text-[11px] text-slate-500">
              {activePoly ? `${activeSymbol} Poly ${activePoly.upPct.toFixed(0)}% UP` : `Active: ${activeSymbol}`}
            </p>
          </div>
        </div>
      </div>

      {/* Main Arena Chart + Smart Advisor & Play-by-Play */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Arcade Money Chart with Floating Coin Badges */}
        <div className="obsidian-panel rounded-xl p-4 lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Live Equity &amp; Coin-Icon Position Map
              </h3>
              <p className="text-xs text-slate-400">
                Each coin badge floats its net profit/loss and strategy (`SNIPE` cyan · `SCALP` amber · `FLIP` orange).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onQuickTrade(timeframe, 'LONG', consensus.setupType === 'SNIPE' ? 'SNIPE' : 'SCALP')}
                className="rounded-lg bg-[#00F090] px-3 py-1.5 text-xs font-bold text-black hover:brightness-110"
              >
                + Paper BUY
              </button>
              <button
                type="button"
                onClick={() => onQuickTrade(timeframe, 'SHORT', consensus.setupType === 'SNIPE' ? 'SNIPE' : 'SCALP')}
                className="rounded-lg bg-[#FF2A4D] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110"
              >
                + Paper SELL
              </button>
            </div>
          </div>

          <canvas ref={canvasRef} className="w-full rounded-lg border border-white/[0.07]" style={{ height: 320 }} />

          {/* Smart Hold vs Scalp Call Advisor */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-black/45 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Target className="h-4 w-4 shrink-0" style={{ color: holdAdvisor.color }} />
              <div>
                <span className="font-mono font-bold" style={{ color: holdAdvisor.color }}>
                  {holdAdvisor.label}
                </span>
                <p className="text-slate-400">{holdAdvisor.detail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onEvaluateNow}
              className="rounded-lg border border-[#FF2A4D]/45 bg-[#FF2A4D]/12 px-3 py-1.5 font-semibold text-[#FF5C77] hover:bg-[#FF2A4D]/22"
            >
              Scan &amp; Decide
            </button>
          </div>
        </div>

        {/* Live Play-by-Play Commentary Feed */}
        <div className="obsidian-panel rounded-xl flex flex-col lg:col-span-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Jarvis Play-by-Play
            </h3>
            <span className="font-mono text-[10px] text-[#00F090]">LIVE FEED</span>
          </div>
          <div className="flex-1 max-h-[385px] overflow-y-auto divide-y divide-white/[0.05]">
            {playByPlay.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-slate-500">
                Start the Paper Bot or tap + Paper BUY/SELL to stream Jarvis play-by-play moves.
              </p>
            ) : (
              playByPlay.slice(0, 30).map((ev) => (
                <div key={ev.id} className="px-4 py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-bold" style={{ color: TAG_COLORS[ev.tag] ?? '#f8fafc' }}>
                      {ev.tag} · {ev.symbol} {ev.timeframe}
                    </span>
                    <span className="text-slate-500">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <p className="font-medium text-slate-100">{ev.headline}</p>
                  <p className="text-slate-400 leading-relaxed">{ev.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* User Controls (You Control Everything — Jarvis Executes Carefully) */}
      <div className="obsidian-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#00F090]" />
            <h3 className="font-display text-sm font-semibold text-white">
              Your Bot Controls (Goal, Entry, TP/SL &amp; Multi-Entry)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onUpdateConfig({ ...config, enabled: !config.enabled })}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold ${
              config.enabled
                ? 'bg-[#FF2A4D] text-white'
                : 'bg-[#00F090] text-black hover:brightness-110'
            }`}
          >
            {config.enabled ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{config.enabled ? 'Pause Paper Auto-Bot' : 'Run Paper Auto-Bot'}</span>
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400">Profit Goal ($)</span>
            <input
              type="number"
              min={10}
              step={5}
              value={config.targetBankrollUsd}
              onChange={(e) =>
                onUpdateConfig({ ...config, targetBankrollUsd: Math.max(10, Number(e.target.value) || 100) })
              }
              className="w-full rounded-lg border border-[#00D4FF]/40 bg-black/50 px-3 py-2 font-mono text-sm text-[#00D4FF] focus:border-[#00D4FF] focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Entry Amount ($)</span>
            <input
              type="number"
              min={1}
              max={50}
              step={1}
              value={config.preferredStakeUsd}
              onChange={(e) =>
                onUpdateConfig({ ...config, preferredStakeUsd: Math.min(50, Math.max(1, Number(e.target.value) || 5)) })
              }
              className="w-full rounded-lg border border-white/[0.12] bg-black/50 px-3 py-2 font-mono text-sm text-white focus:border-[#FF2A4D] focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Take Profit R:R</span>
            <input
              type="number"
              min={1}
              max={5}
              step={0.1}
              value={config.takeProfitRR}
              onChange={(e) =>
                onUpdateConfig({ ...config, takeProfitRR: Math.min(5, Math.max(1, Number(e.target.value) || 2.2)) })
              }
              className="w-full rounded-lg border border-[#00F090]/35 bg-black/50 px-3 py-2 font-mono text-sm text-[#00F090] focus:border-[#00F090] focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Stop Loss (%)</span>
            <input
              type="number"
              min={0.2}
              max={8}
              step={0.1}
              value={config.stopLossPct}
              onChange={(e) =>
                onUpdateConfig({ ...config, stopLossPct: Math.min(8, Math.max(0.2, Number(e.target.value) || 1.1)) })
              }
              className="w-full rounded-lg border border-[#FF2A4D]/35 bg-black/50 px-3 py-2 font-mono text-sm text-[#FF2A4D] focus:border-[#FF2A4D] focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Multi-Entries</span>
            <input
              type="number"
              min={1}
              max={5}
              step={1}
              value={config.maxConcurrentEntries ?? 3}
              onChange={(e) =>
                onUpdateConfig({ ...config, maxConcurrentEntries: Math.min(5, Math.max(1, Number(e.target.value) || 3)) })
              }
              className="w-full rounded-lg border border-[#FFB800]/35 bg-black/50 px-3 py-2 font-mono text-sm text-[#FFB800] focus:border-[#FFB800] focus:outline-none"
            />
          </label>
        </div>

        {/* Active Multi-Entry Position Cards */}
        {openLive.length > 0 && (
          <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {openLive.map(({ trade, spot, rawPct, liveUsd }) => (
              <div
                key={trade.id}
                className="rounded-lg border border-white/[0.1] bg-black/55 p-3.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full font-mono text-[9px] font-bold text-black"
                      style={{ backgroundColor: COIN_COLORS[trade.symbol] ?? '#FF2A4D' }}
                    >
                      {trade.symbol.slice(0, 3)}
                    </span>
                    <span className="font-bold text-white">
                      {trade.direction === 'LONG' ? 'BUY' : 'SELL'} {trade.symbol}
                    </span>
                    <span className="font-mono text-[10px]" style={{ color: TAG_COLORS[trade.strategy] ?? '#fff' }}>
                      {trade.strategy}
                    </span>
                  </div>
                  <span className={`font-mono font-bold ${liveUsd >= 0 ? 'text-[#00F090]' : 'text-[#FF2A4D]'}`}>
                    {liveUsd >= 0 ? '+' : ''}{formatUsd(liveUsd)} ({rawPct.toFixed(2)}%)
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-400">
                  Entry {formatPriceRaw(trade.entryPrice)} → Spot {formatPriceRaw(spot)}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onFlipTrade(timeframe, trade.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-[#FF6A00]/50 bg-[#FF6A00]/10 py-1.5 text-[11px] font-semibold text-[#FF6A00]"
                  >
                    <Repeat2 className="h-3 w-3" /> Flip
                  </button>
                  <button
                    type="button"
                    onClick={() => onCloseTrade(timeframe, trade.id)}
                    className="flex-1 rounded border border-white/[0.15] bg-white/[0.06] py-1.5 text-[11px] font-semibold text-white"
                  >
                    Cash Out
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
