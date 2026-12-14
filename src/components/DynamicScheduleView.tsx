import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Bell, CalendarClock, Globe2, ShieldCheck, Volume2 } from 'lucide-react';
import type {
  Candle,
  KingsFiveCandleAnalysis,
  MarketInterval,
  OrderBookMetrics,
  PaperTrade,
  TechnicalMetrics,
} from '../types/jarvis';

type Strategy = 'SNIPE' | 'SCALP' | 'INITIAL CALL';
type Priority = 'normal' | 'high' | 'critical';
type NotificationSettings = {
  enabled: Record<Strategy, boolean>;
  priority: Record<Strategy, Priority>;
  sound: boolean;
  desktop: boolean;
};

type Props = {
  symbol: string;
  visible: boolean;
  candles5m: Candle[];
  candles15m: Candle[];
  tech5m: TechnicalMetrics;
  tech15m: TechnicalMetrics;
  kings5m: KingsFiveCandleAnalysis;
  kings15m: KingsFiveCandleAnalysis;
  bookMetrics: OrderBookMetrics | null;
  bookIsLive: boolean;
  feed5mLive: boolean;
  feed15mLive: boolean;
  trades5m: PaperTrade[];
  trades15m: PaperTrade[];
  nowMs: number;
  onNotify: (message: string, severity: 'info' | 'warning' | 'critical' | 'success') => void;
};

type Readiness = {
  strategy: Strategy;
  status: 'PRIMED' | 'WATCH' | 'NO TRADE';
  score: number;
  reason: string;
  historyN: number;
  winRate: number | null;
  historyWeight: number;
};

const SETTINGS_KEY = 'jarvis.dynamicSchedule.settings.v1';
const AUDIT_KEY = 'jarvis.dynamicSchedule.audit.v1';
const SESSION_DEFS = [
  { id: 'asia', label: 'Asia / Tokyo', zone: 'Asia/Tokyo', open: 9 * 60, close: 15 * 60 },
  { id: 'london', label: 'London', zone: 'Europe/London', open: 8 * 60, close: 17 * 60 },
  { id: 'new-york', label: 'New York', zone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 },
] as const;

const DEFAULT_SETTINGS: NotificationSettings = {
  enabled: { SNIPE: true, SCALP: true, 'INITIAL CALL': true },
  priority: { SNIPE: 'high', SCALP: 'normal', 'INITIAL CALL': 'high' },
  sound: true,
  desktop: false,
};

function readAudit(): Array<{ id: string; at: number; text: string; level: string }> {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    return raw ? (JSON.parse(raw) as Array<{ id: string; at: number; text: string; level: string }>).slice(0, 100) : [];
  } catch {
    return [];
  }
}

function readSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
    return {
      enabled: { ...DEFAULT_SETTINGS.enabled, ...parsed.enabled },
      priority: { ...DEFAULT_SETTINGS.priority, ...parsed.priority },
      sound: parsed.sound ?? DEFAULT_SETTINGS.sound,
      desktop: parsed.desktop ?? DEFAULT_SETTINGS.desktop,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function localParts(timestamp: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { weekday: get('weekday'), hour: Number(get('hour')), minute: Number(get('minute')) };
}

function isOpen(timestamp: number, zone: string, open: number, close: number) {
  const p = localParts(timestamp, zone);
  const minute = p.hour * 60 + p.minute;
  return p.weekday !== 'Sat' && p.weekday !== 'Sun' && minute >= open && minute < close;
}

function nextSessionOpen(timestamp: number, zone: string, open: number) {
  // Scan UTC in 15-minute steps; all configured session opens align to this grid, and IANA rules handle DST.
  const start = Math.floor(timestamp / 60_000) * 60_000 + 60_000;
  const alignedStart = Math.ceil(start / 900_000) * 900_000;
  for (let i = 0; i < 60 * 8; i++) {
    const candidate = alignedStart + i * 900_000;
    const p = localParts(candidate, zone);
    if (p.weekday !== 'Sat' && p.weekday !== 'Sun' && p.hour * 60 + p.minute === open) return candidate;
  }
  return null;
}

function formatTime(timestamp: number, zone: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(timestamp));
}

function historyFor(trades: PaperTrade[], strategy: Strategy, nowMs: number) {
  const tag = strategy === 'INITIAL CALL' ? 'KINGS_5C' : strategy;
  const closed = trades
    .filter((trade) => trade.strategy === tag && (trade.status === 'CLOSED_WIN' || trade.status === 'CLOSED_LOSS' || trade.status === 'FLIPPED') && trade.closedAt !== null && trade.closedAt <= nowMs)
    .sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0))
    .slice(0, 100);
  const wins = closed.filter((trade) => trade.pnlUsd > 0).length;
  const winRate = closed.length ? (wins / closed.length) * 100 : null;
  // Shrink toward neutral and cap the effect; history never overrides live evidence.
  const confidence = closed.length >= 20 && winRate !== null
    ? Math.max(-8, Math.min(8, (winRate - 50) * 0.16))
    : 0;
  return { n: closed.length, winRate, adjustment: confidence };
}

function momentumPct(candles: Candle[]) {
  const sample = candles.slice(-6);
  if (sample.length < 3 || sample[0].close <= 0) return 0;
  return ((sample[sample.length - 1].close - sample[0].close) / sample[0].close) * 100;
}

function assess(
  strategy: Strategy,
  interval: MarketInterval,
  candles: Candle[],
  tech: TechnicalMetrics,
  kings: KingsFiveCandleAnalysis,
  book: OrderBookMetrics | null,
  bookIsLive: boolean,
  feedIsLive: boolean,
  trades: PaperTrade[],
  nowMs: number,
  sessionOverlap: boolean,
): Readiness {
  const hist = historyFor(trades, strategy, nowMs);
  const move = Math.abs(momentumPct(candles));
  const freshMs = interval === '5m' ? 10 * 60_000 : 30 * 60_000;
  const last = candles[candles.length - 1];
  const fresh = Boolean(feedIsLive && last && nowMs - last.closeTime <= freshMs && nowMs - last.closeTime >= -freshMs);
  const depthUsd = book ? book.totalBidNotional + book.totalAskNotional : 0;
  const spread = book?.spreadBps ?? Number.POSITIVE_INFINITY;
  const imbalance = Math.abs(book?.imbalanceRatio ?? 0);
  const hasLiveBook = Boolean(bookIsLive && book && depthUsd > 0 && spread >= 0);
  const maxSpread = strategy === 'SNIPE' ? 8 : strategy === 'SCALP' ? 12 : 10;
  const minAtr = strategy === 'SNIPE' ? 0.08 : 0.03;
  const maxAtr = strategy === 'SCALP' ? 0.9 : strategy === 'SNIPE' ? 1.5 : 1.8;
  const minDepth = strategy === 'SNIPE' ? 50_000 : strategy === 'SCALP' ? 25_000 : 35_000;
  const minMove = strategy === 'SNIPE' ? 0.04 : strategy === 'SCALP' ? 0.015 : 0.02;
  const minImbalance = strategy === 'SNIPE' ? 0.15 : strategy === 'SCALP' ? 0.08 : 0.1;
  const volatilityReady = tech.atrPct >= minAtr && tech.atrPct <= maxAtr;
  const momentumReady = move >= minMove;
  const depthReady = depthUsd >= minDepth;
  const imbalanceReady = imbalance >= minImbalance;
  const spreadReady = hasLiveBook && spread <= maxSpread;
  let score = 0;
  let strategyReady = false;
  const blockers: string[] = [];

  if (fresh) score += 15; else blockers.push('market candles are stale or incomplete');
  if (hasLiveBook) score += 15; else blockers.push('live order-book depth is unavailable');
  if (spreadReady) score += 15; else blockers.push('spread is too wide or unavailable');
  if (depthReady) score += 10; else blockers.push('visible order-book depth is thin');
  if (volatilityReady) score += 15; else blockers.push('volatility is outside the strategy range');
  if (momentumReady) score += 10; else blockers.push('short-term momentum is weak');
  if (imbalanceReady) score += 10; else blockers.push('order-book imbalance is not decisive');
  if (sessionOverlap) score += 3;

  if (strategy === 'INITIAL CALL') {
    if (kings.confirmed && (kings.call === 'BUY' || kings.call === 'SELL')) { score += 20; strategyReady = true; }
    else blockers.push('five-candle confirmation is not established');
  } else if (strategy === 'SNIPE') {
    if (kings.confirmed && kings.setupType === 'SNIPE') { score += 20; strategyReady = true; }
    else blockers.push('snipe-specific five-candle confirmation is missing');
  } else {
    if (tech.structure !== 'Mixed / Range' && tech.regime !== 'Low Liquidity') { score += 20; strategyReady = true; }
    else blockers.push('market structure is ranging or low-liquidity');
  }

  score = Math.max(0, Math.min(100, Math.round(score + hist.adjustment)));
  const hardBlock = !fresh || !hasLiveBook;
  const allGatesPassed = fresh && spreadReady && depthReady && volatilityReady && momentumReady && imbalanceReady && strategyReady;
  const status = hardBlock ? 'NO TRADE' : allGatesPassed && score >= 78 ? 'PRIMED' : score >= 55 ? 'WATCH' : 'NO TRADE';
  const reason = status === 'PRIMED'
    ? 'Live evidence meets the strategy gate; continue monitoring for invalidation.'
    : blockers.slice(0, 2).join('; ') || 'Evidence is not strong enough to activate this strategy.';
  return {
    strategy,
    status,
    score,
    reason,
    historyN: hist.n,
    winRate: hist.winRate,
    historyWeight: hist.adjustment,
  };
}

function playAlertTone() {
  try {
    const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.23);
    oscillator.onended = () => void ctx.close();
  } catch {
    // Audio may be blocked until the user interacts with the page.
  }
}

export function DynamicScheduleView(props: Props) {
  const [settings, setSettings] = useState<NotificationSettings>(readSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [audit, setAudit] = useState<Array<{ id: string; at: number; text: string; level: string }>>(readAudit);
  const previousReady = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  }, [settings]);

  useEffect(() => {
    try { localStorage.setItem(AUDIT_KEY, JSON.stringify(audit.slice(0, 100))); } catch { /* storage unavailable */ }
  }, [audit]);

  const scheduleMinuteMs = Math.floor(props.nowMs / 60_000) * 60_000;
  const sessions = useMemo(() => SESSION_DEFS.map((session) => ({
    ...session,
    active: isOpen(scheduleMinuteMs, session.zone, session.open, session.close),
    nextOpen: nextSessionOpen(scheduleMinuteMs, session.zone, session.open),
    localTime: formatTime(scheduleMinuteMs, session.zone),
  })), [scheduleMinuteMs]);

  const overlap = sessions.filter((s) => s.active).length > 1;
  const readiness = useMemo(() => {
    const five = [
      assess('SNIPE', '5m', props.candles5m, props.tech5m, props.kings5m, props.bookMetrics, props.bookIsLive, props.feed5mLive, props.trades5m, scheduleMinuteMs, overlap),
      assess('SCALP', '5m', props.candles5m, props.tech5m, props.kings5m, props.bookMetrics, props.bookIsLive, props.feed5mLive, props.trades5m, scheduleMinuteMs, overlap),
      assess('INITIAL CALL', '5m', props.candles5m, props.tech5m, props.kings5m, props.bookMetrics, props.bookIsLive, props.feed5mLive, props.trades5m, scheduleMinuteMs, overlap),
    ];
    const fifteen = [
      assess('SNIPE', '15m', props.candles15m, props.tech15m, props.kings15m, props.bookMetrics, props.bookIsLive, props.feed15mLive, props.trades15m, scheduleMinuteMs, overlap),
      assess('SCALP', '15m', props.candles15m, props.tech15m, props.kings15m, props.bookMetrics, props.bookIsLive, props.feed15mLive, props.trades15m, scheduleMinuteMs, overlap),
      assess('INITIAL CALL', '15m', props.candles15m, props.tech15m, props.kings15m, props.bookMetrics, props.bookIsLive, props.feed15mLive, props.trades15m, scheduleMinuteMs, overlap),
    ];
    return [{ interval: '5m' as const, items: five }, { interval: '15m' as const, items: fifteen }];
  }, [props.candles5m, props.candles15m, props.tech5m, props.tech15m, props.kings5m, props.kings15m, props.bookMetrics, props.bookIsLive, props.feed5mLive, props.feed15mLive, props.trades5m, props.trades15m, scheduleMinuteMs, overlap]);

  useEffect(() => {
    const current = new Set<string>();
    for (const group of readiness) {
      for (const item of group.items) {
        const key = props.symbol + ':' + group.interval + ':' + item.strategy;
        if (item.status === 'PRIMED') {
          current.add(key);
          if (initialized.current && !previousReady.current.has(key)) {
            const priority = settings.priority[item.strategy];
            const severity = priority === 'critical' ? 'critical' : priority === 'high' ? 'warning' : 'info';
            const enabled = settings.enabled[item.strategy];
            const message = enabled
              ? `\u26a1 ${item.strategy} READY — ${props.symbol} ${group.interval}: ${item.score}% evidence. ${item.reason}`
              : `${item.strategy} primed for ${props.symbol} ${group.interval}, but its notification is disabled.`;
            if (enabled) {
              props.onNotify(message, severity);
              if (settings.sound) playAlertTone();
              if (settings.desktop && 'Notification' in window && Notification.permission === 'granted') {
                try { new Notification('Jarvis Enterprises', { body: message, tag: key }); } catch { /* ignored */ }
              }
            }
            setAudit((old) => [{ id: key + ':' + scheduleMinuteMs, at: scheduleMinuteMs, text: message, level: enabled ? priority : 'suppressed' }, ...old].slice(0, 20));
          }
        }
      }
    }
    previousReady.current = current;
    initialized.current = true;
  }, [readiness, settings, props.symbol, scheduleMinuteMs, props.onNotify]);

  const currentSession = sessions.filter((s) => s.active).map((s) => s.label).join(' + ') || 'Between major sessions';
  const nextSession = sessions.filter((s) => s.nextOpen !== null).sort((a, b) => (a.nextOpen ?? 0) - (b.nextOpen ?? 0))[0];
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: browserZone, hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }).format(new Date(props.nowMs));
  const readyNow = readiness.flatMap((group) => group.items.filter((item) => item.status === 'PRIMED').map((item) => `${group.interval} ${item.strategy}`));

  const toggle = (strategy: Strategy) => setSettings((s) => ({ ...s, enabled: { ...s.enabled, [strategy]: !s.enabled[strategy] } }));
  const setPriority = (strategy: Strategy, priority: Priority) => setSettings((s) => ({ ...s, priority: { ...s.priority, [strategy]: priority } }));

  if (!props.visible) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.22em] text-[#D4A853]">Market intelligence / schedule engine</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-white">Dynamic Schedule</h1>
          <p className="mt-1 text-sm text-slate-400">Session-aware strategy readiness · {props.symbol} · paper trading only</p>
        </div>
        <button type="button" onClick={() => setShowSettings((v) => !v)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-slate-200 hover:border-[#D4A853]/40">
          <Bell className="h-4 w-4" /> Notification settings
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="obsidian-panel rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Local clock</p>
          <p className="mt-2 text-xl font-semibold tabular-nums text-white">{clock}</p>
          <p className="mt-1 text-xs text-slate-500">{browserZone}</p>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">UTC clock</p>
          <p className="mt-2 text-xl font-semibold tabular-nums text-white">{new Date(props.nowMs).toISOString().slice(11, 19)} UTC</p>
          <p className="mt-1 text-xs text-slate-500">IANA time-zone rules · DST aware</p>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Current session</p>
          <p className="mt-2 text-lg font-semibold text-white">{currentSession}</p>
          <p className="mt-1 text-xs text-slate-500">{overlap ? 'Session overlap detected' : 'Single-session / off-session monitoring'}</p>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Next opportunity window</p>
          <p className="mt-2 text-sm font-semibold text-white">{readyNow.length ? readyNow.join(' · ') : 'No strategy currently primed'}</p>
          <p className="mt-1 text-xs text-slate-500">{readyNow.length ? 'Ready now — live gates passed' : nextSession?.nextOpen ? `Next session: ${formatTime(nextSession.nextOpen, nextSession.zone)}` : 'Monitoring for verified conditions'}</p>
        </div>
      </div>

      <section className="obsidian-panel rounded-xl p-4">
        <div className="mb-3 flex items-center gap-2"><Globe2 className="h-4 w-4 text-[#D4A853]" /><h2 className="font-semibold text-white">Global market sessions</h2></div>
        <div className="grid gap-3 md:grid-cols-3">
          {sessions.map((session) => (
            <div key={session.id} className="rounded-lg border border-white/[0.08] bg-black/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-white">{session.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${session.active ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/[0.06] text-slate-500'}`}>{session.active ? 'OPEN' : 'CLOSED'}</span>
              </div>
              <p className="mt-2 text-xs tabular-nums text-slate-300">{session.localTime}</p>
              <p className="mt-1 text-[11px] text-slate-500">Local session clock · DST-aware</p>
            </div>
          ))}
        </div>
      </section>

      <section className="obsidian-panel rounded-xl p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-[#D4A853]" /><h2 className="font-semibold text-white">Strategy readiness matrix</h2></div>
          <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[10px] font-bold tracking-wide text-emerald-300">PAPER MODE LOCKED</span>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          {readiness.map((group) => (
            <div key={group.interval} className="rounded-lg border border-white/[0.08] p-3">
              <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-white">{group.interval} engine</h3><span className="text-xs text-slate-500">Independent timer / evidence</span></div>
              <div className="space-y-3">
                {group.items.map((item) => (
                  <div key={item.strategy} className="rounded-lg bg-black/25 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{item.strategy}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-300">{item.score}%</span>
                        <span className={`rounded px-2 py-1 text-[10px] font-bold ${item.status === 'PRIMED' ? 'bg-emerald-400/10 text-emerald-300' : item.status === 'WATCH' ? 'bg-amber-400/10 text-amber-300' : 'bg-rose-400/10 text-rose-300'}`}>{item.status}</span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">{item.reason}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
                      <span>Closed samples: {item.historyN}</span>
                      <span>Historical win rate: {item.winRate === null ? 'Not enough data' : item.winRate.toFixed(1) + '%'}</span>
                      <span>History adjustment: {item.historyWeight > 0 ? '+' : ''}{item.historyWeight.toFixed(1)} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {showSettings && (
        <section className="obsidian-panel rounded-xl p-4">
          <h2 className="mb-3 font-semibold text-white">Notification controls</h2>
          <div className="space-y-3">
            {(['SNIPE', 'SCALP', 'INITIAL CALL'] as Strategy[]).map((strategy) => (
              <div key={strategy} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <label className="flex items-center gap-2 text-sm text-slate-200">
                  <input type="checkbox" checked={settings.enabled[strategy]} onChange={() => toggle(strategy)} className="h-4 w-4 accent-emerald-400" />
                  {strategy} alerts
                </label>
                <select value={settings.priority[strategy]} onChange={(e) => setPriority(strategy, e.target.value as Priority)} className="rounded-md border border-white/10 bg-[#101116] px-2 py-1 text-xs text-white">
                  <option value="normal">Normal priority</option>
                  <option value="high">High priority</option>
                  <option value="critical">Critical priority</option>
                </select>
              </div>
            ))}
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings((s) => ({ ...s, sound: e.target.checked }))} /> <Volume2 className="h-4 w-4" /> Sound</label>
              <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={settings.desktop} onChange={(e) => setSettings((s) => ({ ...s, desktop: e.target.checked }))} /> Desktop notifications</label>
              {settings.desktop && 'Notification' in window && Notification.permission !== 'granted' && (
                <button type="button" onClick={() => void Notification.requestPermission()} className="text-xs text-[#D4A853] underline">Allow browser notifications</button>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="obsidian-panel rounded-xl p-4">
        <div className="mb-2 flex items-center gap-2"><CalendarClock className="h-4 w-4 text-[#D4A853]" /><h2 className="font-semibold text-white">Upcoming market events</h2></div>
        <p className="text-sm text-slate-400">Economic-calendar integration is not connected yet. Jarvis will not invent event times or announce unverified releases.</p>
        <p className="mt-2 text-xs text-slate-500">Daily schedule refresh: recalculated continuously from current IANA session clocks, live market evidence, and closed paper-trade history.</p>
      </section>

      <section className="obsidian-panel rounded-xl p-4">
        <div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-300" /><h2 className="font-semibold text-white">Notification audit</h2></div>
        {audit.length === 0 ? <p className="text-xs text-slate-500">No strategy has newly transitioned to PRIMED during this page session.</p> : (
          <div className="space-y-2">{audit.map((entry) => <div key={entry.id} className="flex flex-wrap justify-between gap-2 border-b border-white/[0.06] pb-2 text-xs"><span className="text-slate-300">{entry.text}</span><span className="text-slate-500">{new Date(entry.at).toLocaleTimeString()} · {entry.level}</span></div>)}</div>
        )}
      </section>
    </div>
  );
}
