import React, { useCallback, useEffect, useState } from 'react';
import { Lock, LogOut, Mic, MicOff, Phone, PhoneOff, RefreshCw, ShieldCheck, Users, Volume2 } from 'lucide-react';

type VoiceChannel = { id: string; name: string; type: 'voice' | 'stage' };
type VoiceSnapshot = {
  online: boolean;
  botName?: string | null;
  connected: boolean;
  connectionState: string;
  channelId?: string | null;
  listening: boolean;
  proactive: boolean;
  consentedUsers: Array<{ id: string; displayName: string }>;
  channels: VoiceChannel[];
  updatedAt: number;
};
type VoiceControlStatus = {
  workerOnline: boolean;
  workerLastSeenAt: number | null;
  snapshot: VoiceSnapshot | null;
  results: Array<{ action: string; error?: string | null; completedAt: number }>;
};

const authHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
});

export const DiscordVoiceControls: React.FC = () => {
  const [token, setToken] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [snapshot, setSnapshot] = useState<VoiceSnapshot | null>(null);
  const [workerOnline, setWorkerOnline] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async (accessToken = token) => {
    if (!accessToken) return;
    const response = await fetch('/api/discord/voice/control/status', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      setUnlocked(false);
      setSnapshot(null);
      throw new Error('Access key was rejected. Check the existing JARVIS_WORKER_SHARED_TOKEN in Render.');
    }
    if (!response.ok) throw new Error(data.error || 'Could not read Discord voice status.');
    const status = data as VoiceControlStatus;
    setWorkerOnline(Boolean(status.workerOnline));
    setSnapshot(status.snapshot);
    setSelectedChannel((current) => current || status.snapshot?.channelId || status.snapshot?.channels?.[0]?.id || '');
  }, [token]);

  useEffect(() => {
    if (!unlocked || !token) return;
    let active = true;
    const tick = async () => {
      try {
        const response = await fetch('/api/discord/voice/control/status', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => ({}));
        if (!active) return;
        if (response.status === 401) {
          setUnlocked(false);
          setSnapshot(null);
          setError('Your owner access key is no longer valid.');
          return;
        }
        if (!response.ok) throw new Error(data.error || 'Status refresh failed.');
        const status = data as VoiceControlStatus;
        setWorkerOnline(Boolean(status.workerOnline));
        setSnapshot(status.snapshot);
        setSelectedChannel((current) => current || status.snapshot?.channelId || status.snapshot?.channels?.[0]?.id || '');
        const lastError = status.results?.find((item) => item.error)?.error;
        if (lastError) setError(lastError);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not refresh Discord status.');
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [unlocked, token]);

  const unlock = async () => {
    setError('');
    setNotice('');
    try {
      await refresh(token);
      setUnlocked(true);
      setNotice('Owner controls unlocked for this browser session.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Access could not be verified.');
    }
  };

  const lock = () => {
    setUnlocked(false);
    setToken('');
    setSnapshot(null);
    setWorkerOnline(false);
    setNotice('Owner controls locked.');
    setError('');
  };

  const sendCommand = async (action: 'join' | 'listen_start' | 'listen_stop' | 'leave' | 'proactive', extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/discord/voice/control/commands', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Voice command could not be queued.');
      setNotice('Command sent to Jarvis. The worker will confirm it shortly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice command failed.');
    } finally {
      setBusy('');
    }
  };

  const channels = snapshot?.channels || [];
  const currentChannel = channels.find((channel) => channel.id === snapshot?.channelId);

  return (
    <section className="rounded-xl border border-[#00D4FF]/20 bg-[#090E16] p-4 shadow-[0_0_28px_rgba(0,212,255,0.05)] lg:col-span-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#00D4FF]" />
            <h2 className="font-display text-sm font-bold text-slate-100">Discord Voice Co-Pilot</h2>
            <span className={workerOnline ? 'rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-mono text-emerald-300' : 'rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[9px] font-mono text-amber-300'}>
              {workerOnline ? 'WORKER ONLINE' : 'WORKER OFFLINE'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Choose a permitted server voice channel, control listening, and monitor speaker opt-ins.</p>
        </div>
        {unlocked && (
          <button type="button" onClick={lock} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-white/5">
            <Lock className="h-3 w-3" /> Lock controls
          </button>
        )}
      </div>

      {!unlocked ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
          <label className="block">
            <span className="mb-1 block text-[10px] font-mono uppercase tracking-wider text-slate-500">Owner access key</span>
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') void unlock(); }}
              placeholder="Existing JARVIS_WORKER_SHARED_TOKEN"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-[#00D4FF]/60"
            />
          </label>
          <button type="button" onClick={() => void unlock()} disabled={!token.trim()} className="self-end inline-flex items-center justify-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-bold text-[#061018] disabled:opacity-40">
            <ShieldCheck className="h-3.5 w-3.5" /> Unlock
          </button>
          <p className="text-[10px] text-slate-500 sm:col-span-2">Use the existing shared key from the Render environment settings for the Jarvis website and worker. It is held only in this page's memory; do not share it in chat.</p>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label className="block">
              <span className="mb-1 block text-[10px] font-mono uppercase tracking-wider text-slate-500">Discord voice channel</span>
              <select value={selectedChannel} onChange={(event) => setSelectedChannel(event.target.value)} className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-[#00D4FF]/60">
                <option value="">Select a voice channel</option>
                {channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}{channel.type === 'stage' ? ' · Stage' : ''}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <button type="button" disabled={!workerOnline || !selectedChannel || Boolean(busy)} onClick={() => void sendCommand('join', { channelId: selectedChannel })} className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D4FF]/30 bg-[#00D4FF]/10 px-3 py-2 text-xs font-semibold text-[#7CE8FF] disabled:opacity-40">
                <Phone className="h-3.5 w-3.5" /> Join
              </button>
              <button type="button" disabled={!workerOnline || !selectedChannel || Boolean(busy)} onClick={() => void sendCommand('listen_start', { channelId: selectedChannel })} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-2 text-xs font-bold text-[#06110C] disabled:opacity-40">
                <Mic className="h-3.5 w-3.5" /> Start listening
              </button>
              <button type="button" disabled={!workerOnline || !snapshot?.listening || Boolean(busy)} onClick={() => void sendCommand('listen_stop')} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-300 disabled:opacity-40">
                <MicOff className="h-3.5 w-3.5" /> Stop
              </button>
              <button type="button" disabled={!workerOnline || !snapshot?.connected || Boolean(busy)} onClick={() => void sendCommand('leave')} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 disabled:opacity-40">
                <PhoneOff className="h-3.5 w-3.5" /> Leave
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-white/[0.07] bg-black/30 p-3">
              <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Connection</p>
              <p className="mt-1 text-xs font-semibold text-slate-100">{snapshot?.connected ? `Connected · ${currentChannel?.name || 'Voice channel'}` : snapshot?.connectionState || 'Waiting for worker'}</p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-black/30 p-3">
              <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Listening</p>
              <p className={snapshot?.listening ? 'mt-1 text-xs font-semibold text-emerald-300' : 'mt-1 text-xs font-semibold text-slate-400'}>{snapshot?.listening ? 'Active · consent required' : 'Stopped'}</p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-black/30 p-3">
              <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Opted-in speakers</p>
              <p className="mt-1 text-xs font-semibold text-slate-100">{snapshot?.consentedUsers?.length || 0} participant(s)</p>
            </div>
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2">
            <span>
              <span className="block text-xs font-semibold text-slate-200">Proactive voice comments</span>
              <span className="block text-[10px] text-slate-500">Off by default. When enabled, Jarvis may contribute without the wake phrase.</span>
            </span>
            <input type="checkbox" disabled={!workerOnline || Boolean(busy)} checked={Boolean(snapshot?.proactive)} onChange={(event) => void sendCommand('proactive', { enabled: event.target.checked })} className="h-4 w-4 accent-[#00D4FF]" />
          </label>

          <div className="mt-3 rounded-lg border border-white/[0.07] bg-black/25 p-3">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-slate-500"><Users className="h-3 w-3" /> Speaker consent</div>
            {snapshot?.consentedUsers?.length ? (
              <div className="flex flex-wrap gap-2">
                {snapshot.consentedUsers.map((user) => <span key={user.id} className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] text-emerald-200">{user.displayName}</span>)}
              </div>
            ) : <p className="text-[11px] text-slate-500">No participants have opted in yet.</p>}
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Listening is visible and consent-gated. Each participant must use <code>!voice-consent</code> in the Discord server before their speech is processed; <code>!voice-withdraw</code> opts them out at any time. Raw audio is processed transiently, not stored as recordings.</p>
          </div>
        </>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-[11px] text-rose-200">{error}</p>}
      {notice && <p className="mt-3 text-[11px] text-emerald-300">{notice}</p>}
      {unlocked && <p className="mt-2 text-right text-[9px] text-slate-600"><button type="button" onClick={() => void refresh().catch((err) => setError(err instanceof Error ? err.message : 'Refresh failed.'))} className="inline-flex items-center gap-1 hover:text-slate-300"><RefreshCw className="h-3 w-3" /> Refresh status</button></p>}
    </section>
  );
};
