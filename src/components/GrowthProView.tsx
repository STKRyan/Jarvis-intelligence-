import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Flame,
  Plus,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import { ArcadeProfileState, PromoCodeEntry } from '../types/jarvis';
import { computeArcadeRank } from '../lib/parlayEngine';

interface GrowthProViewProps {
  arcade: ArcadeProfileState;
  resolvedPaperCalls: number;
  accuracyPct: number;
  promoCodes: PromoCodeEntry[];
  onCreatePromo: (entry: Omit<PromoCodeEntry, 'id' | 'uses' | 'createdAt'>) => void;
  onRedeemPromo: (code: string) => void;
  onTogglePromo: (id: string) => void;
  onDeletePromo: (id: string) => void;
  onSaveWaitlistEmail: (email: string) => void;
  onOpenParlays: () => void;
  onOpenTerminal: () => void;
  onNotify: (msg: string, sev?: 'info' | 'warning' | 'success') => void;
}

const BENCHMARK_TIERS = [
  { rank: '#1', label: 'Apex Benchmark', xp: 2800, note: 'Target elite tier' },
  { rank: '#2', label: 'Mark VII Benchmark', xp: 1600, note: 'High discipline' },
  { rank: '#3', label: 'Iron Sniper Target', xp: 850, note: 'Consistent edge' },
  { rank: '#4', label: 'Tactician Target', xp: 400, note: 'Active learner' },
];

export const GrowthProView: React.FC<GrowthProViewProps> = ({
  arcade,
  resolvedPaperCalls,
  accuracyPct,
  promoCodes,
  onCreatePromo,
  onRedeemPromo,
  onTogglePromo,
  onDeletePromo,
  onSaveWaitlistEmail,
  onOpenParlays,
  onOpenTerminal,
  onNotify,
}) => {
  const [emailInput, setEmailInput] = useState(arcade.waitlistEmail ?? '');
  const [copiedCard, setCopiedCard] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newDiscount, setNewDiscount] = useState('25');
  const [newCoins, setNewCoins] = useState('300');
  const [newMaxUses, setNewMaxUses] = useState('50');

  const discountFactor = 1 - Math.min(90, arcade.activeDiscountPct ?? 0) / 100;

  const rank = useMemo(() => computeArcadeRank(arcade.xp), [arcade.xp]);

  const dailyQuests = [
    {
      label: 'Play 1 Parlay Slip (Zero Money)',
      done: arcade.slipsPlayed >= 1,
      progress: `${Math.min(1, arcade.slipsPlayed)}/1`,
      reward: '+100 XP',
      action: onOpenParlays,
    },
    {
      label: 'Test Pro Chart Indicators (1s–15m)',
      done: arcade.chartSignalsTested >= 2,
      progress: `${Math.min(2, arcade.chartSignalsTested)}/2`,
      reward: '+50 XP',
      action: onOpenTerminal,
    },
    {
      label: 'Log 5 Verified Paper Calls',
      done: resolvedPaperCalls >= 5,
      progress: `${Math.min(5, resolvedPaperCalls)}/5`,
      reward: 'Badge Boost',
      action: onOpenTerminal,
    },
  ];

  const handleCopyProfileCard = async () => {
    const txt = [
      `JARVIS ENTERPRISES · TRADER RANK CARD`,
      `Rank: Lv.${rank.level} ${rank.title}`,
      `Arcade Coins: ${arcade.arcadeCoins.toLocaleString()} | Best Streak: ${arcade.bestStreak}W`,
      `Parlay Record: ${arcade.slipsWon}/${arcade.slipsPlayed} Won`,
      `Verified Call Accuracy: ${resolvedPaperCalls > 0 ? `${accuracyPct.toFixed(1)}%` : 'Warming Up'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedCard(true);
      onNotify('Trader rank card copied — ready to share!', 'success');
      window.setTimeout(() => setCopiedCard(false), 1800);
    } catch {
      onNotify('Clipboard unavailable in this browser.', 'warning');
    }
  };

  const handleWaitlistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed || !trimmed.includes('@')) {
      onNotify('Enter a valid email to reserve Pro early access.', 'warning');
      return;
    }
    onSaveWaitlistEmail(trimmed);
    onNotify('Saved locally to early-access waitlist (no billing connected).', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Hero Hook: Play With or Without Money */}
      <div className="neon-crimson-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#00D4FF]">
              <Sparkles className="h-4 w-4" />
              <span>ARCADE SKILL GROWTH · NO REAL MONEY REQUIRED</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Master the Market Like a Game First
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Jarvis turns discipline into progression: earn Arcade Coins, climb the Iron Rank ladder, train the Parlay Brain, and verify edge across 200 paper calls before ever risking a dollar.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyProfileCard()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2.5 text-xs font-bold text-[#040508] hover:brightness-110 shadow-[0_0_24px_rgba(0,212,255,0.35)]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{copiedCard ? 'Copied!' : 'Copy Shareable Rank Card'}</span>
          </button>
        </div>
      </div>

      {/* Daily Quests & Benchmark Rank Ladder */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="hud-glass rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#FFB800]" />
            <h3 className="font-display text-base font-bold text-white">
              Retention Loop · Daily Quests
            </h3>
          </div>
          <div className="space-y-2.5">
            {dailyQuests.map((q) => (
              <div
                key={q.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-black/45 p-3 text-xs"
              >
                <div>
                  <p className={`font-semibold ${q.done ? 'text-[#00F090]' : 'text-white'}`}>
                    {q.label}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">
                    Progress {q.progress} · Reward {q.reward}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={q.action}
                  className={`rounded-md px-3 py-1.5 font-mono text-[10px] font-bold ${
                    q.done
                      ? 'bg-[#00F090]/15 text-[#00F090]'
                      : 'border border-white/[0.14] text-slate-200 hover:border-[#00D4FF]'
                  }`}
                >
                  {q.done ? 'Done' : 'Go'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="hud-glass rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#00D4FF]" />
              <h3 className="font-display text-base font-bold text-white">
                Season Benchmark Ladder
              </h3>
            </div>
            <span className="font-mono text-[10px] text-slate-400">Target Tiers</span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-[#00F090]/45 bg-[#00F090]/10 px-3 py-2.5">
              <span className="font-bold text-white">
                YOU · Lv.{rank.level} {rank.title}
              </span>
              <span className="font-mono font-bold text-[#00F090]">{arcade.xp} XP</span>
            </div>
            {BENCHMARK_TIERS.map((t) => (
              <div
                key={t.rank}
                className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-black/40 px-3 py-2"
              >
                <span className="font-mono text-slate-300">
                  {t.rank} {t.label}{' '}
                  <span className="text-[10px] text-slate-500">· {t.note}</span>
                </span>
                <span className="font-mono text-slate-400">{t.xp} XP</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Preview Subscription Tiers (No Live Billing Connected) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-white">
            Planned Subscription Tiers (Preview Only — No Billing Connected)
          </h3>
          <span className="font-mono text-[11px] text-[#FFB800]">
            Designed to convert free arcade players into Pro members
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Free Arcade */}
          <div className="hud-glass rounded-xl p-5 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-300">
                <Shield className="h-3.5 w-3.5" />
                <span>FREE ARCADE</span>
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-white">
                $0<span className="text-xs font-normal text-slate-400">/mo</span>
              </p>
              <p className="mt-1 text-xs text-slate-400">Play the market with zero cash required.</p>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              {['7-market Core Hub live prices', '2-leg Safety-First Parlay Arcade', 'Daily coins & XP rank ladder', 'Basic paper trade tracking'].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-[#00F090] shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Pro Operator */}
          <div className="hud-glass-cyan rounded-xl p-5 space-y-4 border border-[#00D4FF]/60 shadow-[0_0_32px_rgba(0,212,255,0.16)]">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#00D4FF]">
                <Flame className="h-3.5 w-3.5" />
                <span>PRO OPERATOR · MOST POPULAR</span>
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-white">
                ${Math.max(1, Math.round(29 * discountFactor))}
                <span className="text-xs font-normal text-slate-400">
                  /mo preview{arcade.activeDiscountPct ? ` (${arcade.activeDiscountPct}% off)` : ''}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-300">Everything traders pay for in one terminal.</p>
            </div>
            <ul className="space-y-2 text-xs text-slate-200">
              {[
                'Full 1s–15m Pro Charts + all indicators',
                'Unlimited adaptive Parlay Brain learning',
                'Continuous Voice Co-Pilot HUD bubble',
                'King’s 5-Candle + Sweep/Whale alerts',
                '200-call paper qualification tracker',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-[#00D4FF] shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Elite Commander */}
          <div className="hud-glass rounded-xl p-5 space-y-4 border border-[#FFB800]/45">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#FFB800]">
                <Crown className="h-3.5 w-3.5" />
                <span>ELITE COMMANDER</span>
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-white">
                ${Math.max(1, Math.round(79 * discountFactor))}
                <span className="text-xs font-normal text-slate-400">
                  /mo preview{arcade.activeDiscountPct ? ` (${arcade.activeDiscountPct}% off)` : ''}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-400">Built for serious multi-strategy power users.</p>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              {[
                'Multi-strategy 5m/15m risk middleware',
                'Separate Paper vs. Real ledger analytics',
                'Exportable slip cards & full backup vault',
                'Priority early access to future exchange APIs',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-[#FFB800] shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Custom Owner Terminal Promo-Code Engine */}
      <div className="hud-glass rounded-xl p-5 space-y-4 border border-[#B388FF]/35">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#B388FF]">
              <Tag className="h-4 w-4" />
              <span>OWNER TERMINAL · CUSTOM PROMO-CODE ENGINE</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Create custom promo codes with preview discounts and instant Arcade Coin bonuses (stored locally — no live billing connected).
            </p>
          </div>
          {arcade.activePromoCode && (
            <span className="font-mono text-xs font-bold text-[#00F090]">
              Applied: {arcade.activePromoCode} ({arcade.activeDiscountPct ?? 0}% off)
            </span>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Redeem Promo */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!redeemInput.trim()) return;
              onRedeemPromo(redeemInput.trim().toUpperCase());
              setRedeemInput('');
            }}
            className="rounded-lg border border-white/[0.08] bg-black/45 p-4 space-y-2.5"
          >
            <p className="font-mono text-xs font-bold text-white">Redeem a Promo Code</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                placeholder="e.g. JARVIS25"
                className="flex-1 rounded-lg border border-white/[0.14] bg-black/65 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#00F090] px-4 py-2 text-xs font-bold text-[#040508] hover:brightness-110"
              >
                Redeem
              </button>
            </div>
          </form>

          {/* Create Promo */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
              if (clean.length < 3) {
                onNotify('Promo code must be at least 3 letters/numbers.', 'warning');
                return;
              }
              onCreatePromo({
                code: clean,
                discountPct: Math.min(90, Math.max(0, Number(newDiscount) || 0)),
                bonusCoins: Math.min(10000, Math.max(0, Number(newCoins) || 0)),
                maxUses: Math.max(1, Number(newMaxUses) || 10),
                active: true,
              });
              setNewCode('');
            }}
            className="rounded-lg border border-white/[0.08] bg-black/45 p-4 space-y-2.5"
          >
            <p className="font-mono text-xs font-bold text-white">Create Owner Promo Code</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                placeholder="CODE"
                className="rounded border border-white/[0.14] bg-black/65 px-2.5 py-1.5 font-mono text-xs text-white"
              />
              <input
                type="number"
                min={0}
                max={90}
                value={newDiscount}
                onChange={(e) => setNewDiscount(e.target.value)}
                placeholder="% Off"
                title="Discount %"
                className="rounded border border-white/[0.14] bg-black/65 px-2.5 py-1.5 font-mono text-xs text-white"
              />
              <input
                type="number"
                min={0}
                max={10000}
                value={newCoins}
                onChange={(e) => setNewCoins(e.target.value)}
                placeholder="Coins"
                title="Bonus Arcade Coins"
                className="rounded border border-white/[0.14] bg-black/65 px-2.5 py-1.5 font-mono text-xs text-white"
              />
              <input
                type="number"
                min={1}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(e.target.value)}
                placeholder="Max"
                title="Max uses"
                className="rounded border border-white/[0.14] bg-black/65 px-2.5 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B388FF] px-3.5 py-1.5 text-xs font-bold text-[#040508] hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Mint Promo Code</span>
            </button>
          </form>
        </div>

        {/* Active Promo Table */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {promoCodes.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/45 px-3 py-2 text-xs font-mono"
            >
              <div className="min-w-0">
                <p className={`font-bold ${p.active ? 'text-white' : 'text-slate-500 line-through'}`}>
                  {p.code}
                </p>
                <p className="text-[10px] text-slate-400">
                  {p.discountPct}% off · +{p.bonusCoins} coins · {p.uses}/{p.maxUses} used
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onTogglePromo(p.id)}
                  className="rounded border border-white/[0.12] px-2 py-0.5 text-[10px] text-slate-300"
                >
                  {p.active ? 'Pause' : 'On'}
                </button>
                <button
                  type="button"
                  aria-label="Delete promo code"
                  onClick={() => onDeletePromo(p.id)}
                  className="rounded p-1 text-slate-500 hover:text-[#FF2A4D]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Early Access Waitlist Capture (Local Persistence) */}
      <form onSubmit={handleWaitlistSubmit} className="hud-glass rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-bold text-white">
            Reserve Early-Access Pro Launch Spot
          </h3>
          <p className="text-xs text-slate-400">
            Stored locally in this browser until live subscription billing &amp; email delivery are connected.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="you@domain.com"
            className="w-56 rounded-lg border border-white/[0.14] bg-black/55 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF4766]"
          >
            {arcade.waitlistEmail ? 'Update Spot' : 'Join Waitlist'}
          </button>
        </div>
      </form>
    </div>
  );
};
