import React, { useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, Menu, Shield, X } from 'lucide-react';
import {
  ConsensusEvaluation,
  MarketInterval,
  MarketPrice,
  PredictionMarketRow,
  TRACKED_MARKETS,
} from '../types/jarvis';
import { ScannedMarketRow } from './MultiMarketScanner';
import { formatCountdown, formatUsd, getRoundCountdown } from '../lib/marketEngine';

import HERO_IMG from '../assets/images/jarvis_site_hero_1797071524094.jpg';
import COURTROOM_IMG from '../assets/images/jarvis_courtroom_sculpture_1797071524741.jpg';
import WAVEFORM_IMG from '../assets/images/jarvis_market_waveform_1797071524679.jpg';

interface ShowcaseWebsiteProps {
  prices: Record<string, MarketPrice>;
  pred5m: PredictionMarketRow[];
  pred15m: PredictionMarketRow[];
  scan5m: ScannedMarketRow[];
  scan15m: ScannedMarketRow[];
  consensus: ConsensusEvaluation;
  nowMs: number;
  onLaunchTerminal: (symbol?: string, interval?: MarketInterval, tab?: 'overview' | 'arena' | 'council' | 'live5m' | 'live15m') => void;
}

const WAITLIST_KEY = 'jarvis_enterprises_waitlist_v1';

interface WaitlistEntry {
  name: string;
  email: string;
  interest: string;
  submittedAt: number;
}

export const ShowcaseWebsite: React.FC<ShowcaseWebsiteProps> = ({
  prices,
  pred5m,
  pred15m,
  scan5m,
  scan15m,
  consensus,
  nowMs,
  onLaunchTerminal,
}) => {
  const [previewTf, setPreviewTf] = useState<MarketInterval>('5m');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Waitlist form state with validation
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [interest, setInterest] = useState('BTC 5m & 15m Rounds');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedEntry, setSubmittedEntry] = useState<WaitlistEntry | null>(() => {
    try {
      const raw = localStorage.getItem(WAITLIST_KEY);
      return raw ? (JSON.parse(raw) as WaitlistEntry) : null;
    } catch {
      return null;
    }
  });

  const timer5 = getRoundCountdown('5m', nowMs);
  const timer15 = getRoundCountdown('15m', nowMs);

  const btcSpot = prices.BTC?.price ?? null;
  const btc5Poly = pred5m.find((m) => m.symbol === 'BTC')?.polymarket ?? null;
  const btc15Row = pred15m.find((m) => m.symbol === 'BTC') ?? null;

  const activePred = previewTf === '15m' ? pred15m : pred5m;
  const activeScan = previewTf === '15m' ? scan15m : scan5m;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleWaitlistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (cleanName.length < 2) {
      setFormError('Please enter your name or handle.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setFormError(null);
    const entry: WaitlistEntry = {
      name: cleanName,
      email: cleanEmail,
      interest,
      submittedAt: Date.now(),
    };
    try {
      localStorage.setItem(WAITLIST_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage errors
    }
    setSubmittedEntry(entry);
    setName('');
    setEmail('');
  };

  return (
    <div className="min-h-screen bg-[#050507] text-slate-100 selection:bg-[#FF2A4D]/35 selection:text-white">
      {/* Top Bar Contract: exactly 3 zones (wordmark — 4 nav links — 1 primary action) */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#050507]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Jarvis Enterprises
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a href="#system" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              System
            </a>
            <a href="#courtroom" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Courtroom
            </a>
            <a href="#markets" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Live Odds
            </a>
            <a href="#access" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Join Access
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchTerminal(undefined, undefined, 'overview')}
              className="rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF4766] whitespace-nowrap shrink-0"
            >
              Launch Terminal
            </button>
            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-white/[0.12] p-2 text-slate-300 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-white/[0.07] bg-[#09090D] px-6 py-4 md:hidden">
            <nav className="flex flex-col gap-3 text-sm font-medium text-slate-300">
              <a href="#system" onClick={() => setMobileMenuOpen(false)}>System</a>
              <a href="#courtroom" onClick={() => setMobileMenuOpen(false)}>Courtroom</a>
              <a href="#markets" onClick={() => setMobileMenuOpen(false)}>Live Odds</a>
              <a href="#access" onClick={() => setMobileMenuOpen(false)}>Join Access</a>
            </nav>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Section: Full-width visual focal anchor */}
        <section className="relative overflow-hidden border-b border-white/[0.07]">
          <div className="absolute inset-0 bg-[#07070A]">
            <img
              src={HERO_IMG}
              alt="Obsidian glass architectural centerpiece lit with hairline crimson light"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-[#050507]/60 to-[#050507]/35" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#050507]/90 via-[#050507]/45 to-transparent" />
          </div>

          <div className="relative mx-auto flex min-h-[540px] max-w-6xl flex-col justify-center px-6 py-20 lg:min-h-[610px]">
            <div className="max-w-2xl space-y-6">
              <p className="text-xs font-medium tracking-wide text-[#FF5C77]">
                Bitcoin-first 5m and 15m market intelligence
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.85rem)] font-bold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
                Six minds cross-examine every move before you risk a dollar.
              </h1>
              <p className="max-w-[60ch] text-base leading-relaxed text-slate-300 sm:text-lg">
                Jarvis Enterprises pairs King’s 5 Candle Method with live Polymarket and Kalshi odds, real order-book breathing, and a veto-based 6-Brain Courtroom built to stand down in bad markets.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <button
                  type="button"
                  onClick={() => onLaunchTerminal('BTC', '5m', 'arena')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF2A4D] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#FF4766] whitespace-nowrap shrink-0"
                >
                  <span>Open Live Trader Arena</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#markets"
                  className="text-sm font-medium text-slate-300 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-[#FF2A4D] whitespace-nowrap shrink-0"
                >
                  Preview live 5m &amp; 15m odds
                </a>
              </div>

              <p className="pt-4 text-xs text-slate-400">
                Accuracy before activity · Protection before profit · Evidence before confidence
              </p>
            </div>
          </div>
        </section>

        {/* Live Market Proof Strip (real live endpoints, zero pills) */}
        <section className="border-b border-white/[0.07] bg-[#08080C]">
          <div className="mx-auto grid max-w-6xl grid-cols-2 divide-y divide-white/[0.06] px-6 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="py-6 pr-6">
              <p className="text-xs text-slate-400">Bitcoin Spot</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {btcSpot ? formatUsd(btcSpot) : 'Connecting'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {prices.BTC ? `${prices.BTC.change24h >= 0 ? '+' : ''}${prices.BTC.change24h.toFixed(2)}% in 24h` : 'Live exchange feed'}
              </p>
            </div>

            <div className="py-6 pl-6 lg:px-6">
              <p className="text-xs text-slate-400">5-Minute Round</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#00F090]">
                {formatCountdown(timer5.secondsLeft)}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
                {btc5Poly ? `Polymarket ${btc5Poly.upPct.toFixed(0)}% UP` : 'Syncing Polymarket'}
              </p>
            </div>

            <div className="py-6 pr-6 lg:px-6">
              <p className="text-xs text-slate-400">15-Minute Round</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#00D4FF]">
                {formatCountdown(timer15.secondsLeft)}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
                {btc15Row?.kalshi
                  ? `Kalshi ${btc15Row.kalshi.yesPct.toFixed(0)}% YES`
                  : btc15Row?.polymarket
                  ? `Poly ${btc15Row.polymarket.upPct.toFixed(0)}% UP`
                  : 'Syncing venues'}
              </p>
            </div>

            <div className="py-6 pl-6">
              <p className="text-xs text-slate-400">Courtroom Alignment</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {consensus.confidencePct}% · {consensus.finalCall}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {consensus.breathing.phaseLabel}
              </p>
            </div>
          </div>
        </section>

        {/* Core Architecture — Asymmetric Bento Grid */}
        <section id="system" className="mx-auto max-w-6xl px-6 py-20 space-y-12">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/[0.07] pb-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-[#FF5C77]">Built for discipline</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                One system that watches structure, flow, and risk together.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onLaunchTerminal('BTC', '5m', 'council')}
              className="text-sm font-medium text-slate-300 underline decoration-white/25 underline-offset-4 hover:text-white hover:decoration-[#FF2A4D] whitespace-nowrap"
            >
              Inspect live courtroom
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* 01. 6-Brain Courtroom (featured 7-col) */}
            <article
              id="courtroom"
              className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0B10] lg:col-span-7 flex flex-col"
            >
              <div className="relative h-64 w-full overflow-hidden bg-[#0E0E14]">
                <img
                  src={COURTROOM_IMG}
                  alt="Obsidian geometric polyhedron with six hairline crimson channels meeting at the center"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B10] via-transparent to-transparent" />
              </div>
              <div className="flex flex-1 flex-col justify-between p-7 space-y-5">
                <div className="space-y-2.5">
                  <h3 className="font-display text-xl font-bold text-white">
                    01. The 6-Brain Courtroom
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-300">
                    Weak majority votes lose money in choppy crypto rounds. Jarvis replaces them with six independent seats: King’s 5 Candle Method, Market Breathing Radar, Prosecution (bull case), Defense (bear and trap risk), the Polymarket/Kalshi Odds Jury, and a Chief Justice risk judge who can veto any entry.
                  </p>
                </div>
                <p className="text-xs font-mono tabular-nums text-slate-400">
                  Live now: Prosecution {consensus.bullStrengthPct}% vs Defense {consensus.bearStrengthPct}% · Confidence {consensus.confidencePct}%
                </p>
              </div>
            </article>

            {/* 02. Market Breathing Radar (5-col) */}
            <article className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0B10] lg:col-span-5 flex flex-col">
              <div className="relative h-64 w-full overflow-hidden bg-[#0E0E14]">
                <img
                  src={WAVEFORM_IMG}
                  alt="Layered dark glass fins glowing crimson in a breathing wave rhythm"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B10] via-transparent to-transparent" />
              </div>
              <div className="flex flex-1 flex-col justify-between p-7 space-y-5">
                <div className="space-y-2.5">
                  <h3 className="font-display text-xl font-bold text-white">
                    02. Market Breathing Radar
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-300">
                    Detects when price volatility inhales into a tight coil before expansion, accelerates on real taker buy/sell delta, or gasps into exhaustion wicks so you spot setups early instead of chasing late spikes.
                  </p>
                </div>
                <p className="text-xs font-mono tabular-nums text-[#00D4FF]">
                  Current phase: {consensus.breathing.phaseLabel} · {consensus.breathing.energyScore}/100 energy
                </p>
              </div>
            </article>

            {/* 03, 04, 05 clean typographic cards */}
            <article className="rounded-xl border border-white/[0.08] bg-[#0B0B10] p-7 lg:col-span-4 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                03. King’s 5 Candle Method
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Reads the completed five-candle sequence on separate 5-minute and 15-minute charts — body control, wick rejection, overlap, volume expansion, and trapped buyers or sellers.
              </p>
            </article>

            <article className="rounded-xl border border-white/[0.08] bg-[#0B0B10] p-7 lg:col-span-4 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                04. Live Venue Odds Sync
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Compares live Polymarket 5m/15m rounds against Kalshi 15m strike contracts across seven liquid crypto markets, highlighting cross-venue odds gaps and prioritizing Bitcoin first.
              </p>
            </article>

            <article className="rounded-xl border border-white/[0.08] bg-[#0B0B10] p-7 lg:col-span-4 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                05. Paper-First Verification
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Separate 5m and 15m paper ledgers track real fees, slippage, Wilson 95% confidence intervals, and immutable thesis flips. Real-money mode stays locked until results are proven across at least 200 trades.
              </p>
            </article>
          </div>
        </section>

        {/* Interactive Live Market Preview */}
        <section id="markets" className="border-y border-white/[0.07] bg-[#08080C] py-20">
          <div className="mx-auto max-w-6xl px-6 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#FF5C77]">Live board preview</p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                  Seven liquid markets, real round odds.
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1">
                {(['5m', '15m'] as MarketInterval[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setPreviewTf(tf)}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      previewTf === tf
                        ? 'bg-[#FF2A4D] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tf} Rounds ({formatCountdown(tf === '15m' ? timer15.secondsLeft : timer5.secondsLeft)})
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0B0B10]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                    <th className="px-5 py-3.5">Market</th>
                    <th className="px-4 py-3.5 text-right">Spot Price</th>
                    <th className="px-4 py-3.5 text-right">Polymarket {previewTf}</th>
                    {previewTf === '15m' && (
                      <th className="px-4 py-3.5 text-right">Kalshi 15m</th>
                    )}
                    <th className="px-4 py-3.5 text-right">King’s 5C</th>
                    <th className="px-5 py-3.5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {TRACKED_MARKETS.map((m) => {
                    const spot = prices[m.symbol];
                    const pred = activePred.find((p) => p.symbol === m.symbol);
                    const scan = activeScan.find((s) => s.symbol === m.symbol);
                    return (
                      <tr
                        key={m.symbol}
                        onClick={() =>
                          onLaunchTerminal(m.symbol, previewTf, previewTf === '15m' ? 'live15m' : 'live5m')
                        }
                        className="cursor-pointer transition-colors hover:bg-white/[0.04]"
                      >
                        <td className="px-5 py-3.5">
                          <span className="font-semibold text-white">{m.symbol}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            {m.symbol === 'BTC' ? 'Bitcoin · Priority #1' : m.name}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">
                          {spot ? formatUsd(spot.price) : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300">
                          {pred?.polymarket
                            ? `${pred.polymarket.upPct.toFixed(0)}% UP`
                            : '—'}
                        </td>
                        {previewTf === '15m' && (
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300">
                            {pred?.kalshi ? `${pred.kalshi.yesPct.toFixed(0)}% YES` : '—'}
                          </td>
                        )}
                        <td
                          className={`px-4 py-3.5 text-right font-mono text-xs font-semibold tabular-nums ${
                            scan?.call === 'BUY'
                              ? 'text-[#00F090]'
                              : scan?.call === 'SELL'
                              ? 'text-[#FF2A4D]'
                              : 'text-slate-400'
                          }`}
                        >
                          {scan?.call ?? 'WAIT'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-white">
                            View <ExternalLink className="h-3 w-3" />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Share & Early Access Section */}
        <section id="access" className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-12 lg:grid-cols-12 items-start">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-medium text-[#FF5C77]">Invite &amp; early access</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                Share Jarvis with your circle or reserve early access.
              </h2>
              <p className="max-w-[55ch] text-sm leading-relaxed text-slate-400">
                Send this page to anyone who wants to inspect how King’s 5 Candle Method and the 6-Brain Courtroom evaluate live 5m and 15m crypto rounds. No wallet connection or payment is required to explore the paper terminal.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0B0B10] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#FF2A4D]/60 whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#00F090]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#FF2A4D]" />
                  )}
                  <span>{copied ? 'Link Copied' : 'Copy Website Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchTerminal('BTC', '5m', 'overview')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF2A4D] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF4766] whitespace-nowrap"
                >
                  <span>Launch Terminal</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B10] p-7">
                {submittedEntry ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#00F090]">
                      <Shield className="h-4 w-4" />
                      <span>Early access request saved</span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-300">
                      Thanks, {submittedEntry.name}. We saved your interest ({submittedEntry.interest}) for {submittedEntry.email} on this device preview. You can jump straight into the live paper terminal now.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onLaunchTerminal('BTC', '5m', 'arena')}
                        className="rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF4766]"
                      >
                        Enter Live Trader Arena
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedEntry(null);
                          try {
                            localStorage.removeItem(WAITLIST_KEY);
                          } catch {
                            // Ignore
                          }
                        }}
                        className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                      >
                        Use a different email
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleWaitlistSubmit} className="space-y-4">
                    <h3 className="font-display text-lg font-bold text-white">
                      Request Member Access
                    </h3>
                    <div className="space-y-1.5">
                      <label htmlFor="waitlist-name" className="text-xs text-slate-400">
                        Name or handle
                      </label>
                      <input
                        id="waitlist-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g., Alex Morgan"
                        className="w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#FF2A4D] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="waitlist-email" className="text-xs text-slate-400">
                        Email address
                      </label>
                      <input
                        id="waitlist-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#FF2A4D] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="waitlist-interest" className="text-xs text-slate-400">
                        Primary focus
                      </label>
                      <select
                        id="waitlist-interest"
                        value={interest}
                        onChange={(e) => setInterest(e.target.value)}
                        className="w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2A4D] focus:outline-none"
                      >
                        <option>BTC 5m &amp; 15m Rounds</option>
                        <option>6-Brain Courtroom Signals</option>
                        <option>Live Trader Arena &amp; Paper Testing</option>
                        <option>All 7 Crypto Markets</option>
                      </select>
                    </div>
                    {formError && (
                      <p className="text-xs text-[#FF5C77]">{formError}</p>
                    )}
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-[#FF2A4D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#FF4766]"
                    >
                      Join Access List
                    </button>
                    <p className="text-[11px] text-slate-500">
                      Preview note: saved locally in this browser until your member backend is connected.
                    </p>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.07] bg-[#050507]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-10 text-xs text-slate-500">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-white">Jarvis Enterprises</p>
            <p>
              Market intelligence and paper-trading simulator. Not financial advice; no profits or win rates are guaranteed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#system" className="hover:text-white">System</a>
            <a href="#courtroom" className="hover:text-white">Courtroom</a>
            <a href="#markets" className="hover:text-white">Live Odds</a>
            <button
              type="button"
              onClick={() => onLaunchTerminal(undefined, undefined, 'overview')}
              className="font-medium text-white hover:text-[#FF5C77]"
            >
              Launch Terminal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
