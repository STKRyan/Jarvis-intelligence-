import React, { useState } from 'react';
import { Bell, Plus, RotateCcw, Trash2, Volume2 } from 'lucide-react';
import {
  CalloutPreferences,
  MarketPrice,
  PriceAlert,
  TRACKED_MARKETS,
  VoiceLogEntry,
} from '../types/jarvis';
import { formatUsd } from '../lib/marketEngine';
import { JarvisDeliveryTone, JarvisVoiceName, VoicePlaybackStatus } from '../lib/voice';
import { DiscordVoiceControls } from './DiscordVoiceControls';

const VOICE_PERSONAS: Array<{ id: JarvisVoiceName; label: string; desc: string }> = [
  { id: 'Charon', label: 'Charon', desc: 'Deep Calm Baritone' },
  { id: 'Fenrir', label: 'Fenrir', desc: 'Poised Low Voice' },
  { id: 'Puck', label: 'Puck', desc: 'Crisp Lighter Tone' },
];

const DELIVERY_TONES: Array<{ id: JarvisDeliveryTone; label: string; desc: string }> = [
  { id: 'studio-calm', label: 'Studio Calm', desc: 'Warm, relaxed' },
  { id: 'executive', label: 'Executive', desc: 'Direct, composed' },
  { id: 'night-watch', label: 'Night Watch', desc: 'Soft, understated' },
];

interface AlertsViewProps {
  alerts: PriceAlert[];
  prices: Record<string, MarketPrice>;
  voiceLog: VoiceLogEntry[];
  voiceEnabled: boolean;
  neuralVoice: boolean;
  strictNeuralOnly: boolean;
  voiceName: JarvisVoiceName;
  voiceTone: JarvisDeliveryTone;
  voiceStatus: VoicePlaybackStatus;
  calloutPrefs: CalloutPreferences;
  routineBriefing30s: boolean;
  onToggleVoice: () => void;
  onToggleNeural: () => void;
  onToggleStrictNeuralOnly: () => void;
  onChangeVoiceName: (voice: JarvisVoiceName) => void;
  onChangeVoiceTone: (tone: JarvisDeliveryTone) => void;
  onUpdateCalloutPrefs: (next: CalloutPreferences) => void;
  onToggleRoutineBriefing: () => void;
  onReplayLast: () => void;
  onAddAlert: (alert: PriceAlert) => void;
  onToggleAlert: (id: string) => void;
  onResetAlert: (id: string) => void;
  onRemoveAlert: (id: string) => void;
  onTestVoice: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  alerts,
  prices,
  voiceLog,
  voiceEnabled,
  neuralVoice,
  strictNeuralOnly,
  voiceName,
  voiceTone,
  voiceStatus,
  calloutPrefs,
  routineBriefing30s,
  onToggleVoice,
  onToggleNeural,
  onToggleStrictNeuralOnly,
  onChangeVoiceName,
  onChangeVoiceTone,
  onUpdateCalloutPrefs,
  onToggleRoutineBriefing,
  onReplayLast,
  onAddAlert,
  onToggleAlert,
  onResetAlert,
  onRemoveAlert,
  onTestVoice,
}) => {
  const [symbol, setSymbol] = useState('BTC');
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [targetPrice, setTargetPrice] = useState('');
  const [note, setNote] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetPrice);
    if (!Number.isFinite(target) || target <= 0) return;
    onAddAlert({
      id: `al-${Date.now()}`,
      symbol,
      condition,
      targetPrice: target,
      note: note.trim() || `${symbol} ${condition} ${formatUsd(target)}`,
      enabled: true,
      triggeredAt: null,
      createdAt: Date.now(),
    });
    setTargetPrice('');
    setNote('');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <DiscordVoiceControls />
      <div className="space-y-6 lg:col-span-7">
        {/* Create price alert */}
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Create Real-Time Price Alert
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Alerts evaluate on every live price refresh and trigger Jarvis voice callouts when enabled.
              </p>
            </div>
            <Bell className="h-4 w-4 text-[#D4A853]" />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
            >
              {TRACKED_MARKETS.map((m) => (
                <option key={m.symbol} value={m.symbol}>
                  {m.symbol}
                </option>
              ))}
            </select>

            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as 'above' | 'below')}
              className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
            >
              <option value="above">Crosses Above</option>
              <option value="below">Crosses Below</option>
            </select>

            <input
              type="number"
              step="any"
              required
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder={prices[symbol] ? `Now ${formatUsd(prices[symbol].price)}` : 'Target USD'}
              className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
            />

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Alert</span>
            </button>
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional callout note (e.g., Major breakout level — check 5-candle volume)"
            className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
          />
        </form>

        {/* Alert list */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
          <div className="border-b border-white/[0.06] px-5 py-3.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Configured Alerts ({alerts.length})
            </h3>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {alerts.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No alerts configured yet.
              </p>
            ) : (
              alerts.map((al) => {
                const spot = prices[al.symbol]?.price;
                const triggered = Boolean(al.triggeredAt);
                return (
                  <div
                    key={al.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-slate-100">{al.symbol}</span>
                        <span className="text-slate-500">{al.condition === 'above' ? 'above' : 'below'}</span>
                        <span className="font-mono tabular-nums text-[#E6C67E]">
                          {formatUsd(al.targetPrice)}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span
                          className={`text-xs font-medium ${
                            triggered
                              ? 'text-emerald-400'
                              : al.enabled
                              ? 'text-slate-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {triggered ? 'Triggered' : al.enabled ? 'Armed' : 'Paused'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {al.note}
                        {spot ? ` · Spot ${formatUsd(spot)}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {triggered ? (
                        <button
                          type="button"
                          onClick={() => onResetAlert(al.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.06]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Re-arm</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleAlert(al.id)}
                          className="rounded-md border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.06]"
                        >
                          {al.enabled ? 'Pause' : 'Enable'}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete alert"
                        onClick={() => onRemoveAlert(al.id)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Voice Controls & Transcript Log */}
      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Jarvis Voice Callouts
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Speaks sweeps, rug-risk spikes, price alerts, and bot vetoes out loud.
              </p>
            </div>
            <Volume2 className="h-4 w-4 text-[#D4A853]" />
          </div>

          <div className="space-y-3 border-t border-white/[0.06] pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">Spoken Market Alerts</p>
                <p className="text-xs text-slate-500">Announce high-priority events automatically</p>
              </div>
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={onToggleVoice}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">Neural Voice Synthesis</p>
                <p className="text-xs text-slate-500">
                  Uses Gemini TTS with instant browser voice fallback
                </p>
              </div>
              <input
                type="checkbox"
                checked={neuralVoice}
                onChange={onToggleNeural}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">Studio Voice Only</p>
                <p className="text-xs text-slate-500">
                  Never fall back to robotic browser speech if neural audio stalls
                </p>
              </div>
              <input
                type="checkbox"
                checked={strictNeuralOnly}
                onChange={onToggleStrictNeuralOnly}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">30-Second Routine Briefing</p>
                <p className="text-xs text-slate-500">
                  Queued spoken summary without interrupting urgent alerts
                </p>
              </div>
              <input
                type="checkbox"
                checked={routineBriefing30s}
                onChange={onToggleRoutineBriefing}
                className="h-4 w-4 accent-[#D4A853]"
              />
            </label>

            <div className="border-t border-white/[0.06] pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-300">Voice Persona (click to preview)</p>
                <span
                  className={`text-[11px] ${
                    voiceStatus.engine === 'neural'
                      ? 'text-emerald-400'
                      : voiceStatus.engine === 'waiting-unlock'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }`}
                >
                  {voiceStatus.detail}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {VOICE_PERSONAS.map((vp) => (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => onChangeVoiceName(vp.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      voiceName === vp.id
                        ? 'border-[#F0B94E]/60 bg-[#F0B94E]/10 text-[#F7D586]'
                        : 'border-white/[0.08] bg-[#090B0E] text-slate-400 hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{vp.label}</p>
                    <p className="mt-0.5 text-[10px] leading-tight text-slate-500">{vp.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-300">Delivery Style (natural British cadence)</p>
              <div className="grid grid-cols-3 gap-2">
                {DELIVERY_TONES.map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => onChangeVoiceTone(dt.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      voiceTone === dt.id
                        ? 'border-[#F0B94E]/60 bg-[#F0B94E]/10 text-[#F7D586]'
                        : 'border-white/[0.08] bg-[#090B0E] text-slate-400 hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{dt.label}</p>
                    <p className="mt-0.5 text-[10px] leading-tight text-slate-500">{dt.desc}</p>
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Played through a warm studio audio chain (24kHz WAV) with gentle leveling. Unlocks automatically on your first click — no robotic pitch shifting.
              </p>
            </div>

            <div className="border-t border-white/[0.06] pt-3 space-y-2.5 text-xs">
              <p className="font-medium text-[#FF5C77]">What Jarvis Calls Out (Background Mode)</p>
              {[
                { key: 'bigPriorityOnly' as const, label: 'Big Priority Calls (Default)', desc: 'Major SCALP, SNIPE, FLIP, and sweep alerts' },
                { key: 'btcPriorityAlerts' as const, label: 'BTC 5m & 15m Priority', desc: 'Prioritize Bitcoin market updates first' },
                { key: 'oddsShiftAlerts' as const, label: 'Polymarket / Kalshi Odds Shifts', desc: 'Call out notable live round swings' },
                { key: 'tradePlayByPlay' as const, label: 'Trade Play-by-Play Alerts', desc: 'Entries, cash-outs, and flips' },
                { key: 'smallUpdates' as const, label: 'Small Updates & Micro Calls', desc: 'Keep you updated on minor market shifts' },
              ].map((item) => (
                <label key={item.key} className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <p className="text-slate-200">{item.label}</p>
                    <p className="text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={calloutPrefs[item.key]}
                    onChange={() =>
                      onUpdateCalloutPrefs({ ...calloutPrefs, [item.key]: !calloutPrefs[item.key] })
                    }
                    className="h-4 w-4 accent-[#FF2A4D]"
                  />
                </label>
              ))}
              <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-slate-200">Desktop Background Alerts</p>
                  <p className="text-[11px] text-slate-500">Show alerts even when viewing another tab</p>
                </div>
                <input
                  type="checkbox"
                  checked={calloutPrefs.desktopNotifications}
                  onChange={() => {
                    const nextVal = !calloutPrefs.desktopNotifications;
                    if (nextVal && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                      void Notification.requestPermission();
                    }
                    onUpdateCalloutPrefs({ ...calloutPrefs, desktopNotifications: nextVal });
                  }}
                  className="h-4 w-4 accent-[#00D4FF]"
                />
              </label>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onTestVoice}
              className="flex-1 rounded-lg border border-white/[0.12] bg-[#141921] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08]"
            >
              Test Voice
            </button>
            <button
              type="button"
              onClick={onReplayLast}
              className="flex-1 rounded-lg border border-white/[0.12] bg-[#090B0E] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08]"
            >
              Replay Last
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
          <div className="border-b border-white/[0.06] px-5 py-3.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Recent Callout Log
            </h3>
          </div>
          <div className="max-h-96 divide-y divide-white/[0.04] overflow-y-auto">
            {voiceLog.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                No callouts recorded in this session yet.
              </p>
            ) : (
              voiceLog.map((entry) => (
                <div key={entry.id} className="px-5 py-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span
                      className={
                        entry.severity === 'critical'
                          ? 'text-rose-400 font-medium'
                          : entry.severity === 'warning'
                          ? 'text-amber-400 font-medium'
                          : entry.severity === 'success'
                          ? 'text-emerald-400 font-medium'
                          : 'text-slate-400'
                      }
                    >
                      {entry.severity === 'critical'
                        ? 'Critical Alert'
                        : entry.severity === 'warning'
                        ? 'Risk Caution'
                        : entry.severity === 'success'
                        ? 'Trade Outcome'
                        : 'Briefing'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">{entry.text}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
