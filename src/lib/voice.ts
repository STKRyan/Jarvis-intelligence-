// Jarvis Enterprises 3.0 — Studio Natural Voice Engine
// Uses flagship neural TTS (gemini-3.8-flash-tts) with clean human prosody prompts,
// Web Audio API WAV decoding (with subtle warm studio EQ + dynamics compressor),
// permanent autoplay unlock, deduplication cooldowns, and natural-only protection.

export type JarvisVoiceName = 'Charon' | 'Fenrir' | 'Puck';
export type JarvisDeliveryTone = 'studio-calm' | 'executive' | 'night-watch';

export interface VoicePlaybackStatus {
  engine: 'neural' | 'browser' | 'waiting-unlock' | 'unavailable';
  model?: string;
  voiceName?: string;
  detail: string;
  updatedAt: number;
}

interface QueuedAnnouncement {
  text: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  useNeuralVoice: boolean;
  strictNeuralOnly: boolean;
  voiceName: JarvisVoiceName;
  tone: JarvisDeliveryTone;
  playTone: boolean;
  dedupeKey?: string;
  bypassCooldown?: boolean;
}

const TONE_PROMPTS: Record<JarvisDeliveryTone, string> = {
  'studio-calm':
    'Natural, calm British gentleman speaking warmly and clearly at a steady, relaxed conversational pace.',
  executive:
    'Composed, articulate British financial advisor speaking calmly, clearly, and directly.',
  'night-watch':
    'Soft-spoken, calm, reassuring British gentleman speaking gently and clearly.',
};

const CRITICAL_PROMPTS: Record<JarvisDeliveryTone, string> = {
  'studio-calm':
    'Calm, alert British gentleman delivering an important update clearly and steadily.',
  executive:
    'Direct, composed British advisor delivering an urgent market warning clearly.',
  'night-watch':
    'Steady, calm British gentleman delivering an important alert without raising his voice.',
};

const queue: QueuedAnnouncement[] = [];
const recentKeys = new Map<string, number>();
let speaking = false;
let audioUnlocked = false;
let lastSpokenText = '';
let currentSource: AudioBufferSourceNode | null = null;
let currentAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let lastStatus: VoicePlaybackStatus = {
  engine: 'waiting-unlock',
  detail: 'Click anywhere once to enable studio audio.',
  updatedAt: Date.now(),
};
const statusListeners = new Set<(s: VoicePlaybackStatus) => void>();

function emitStatus(next: Omit<VoicePlaybackStatus, 'updatedAt'>): void {
  lastStatus = { ...next, updatedAt: Date.now() };
  statusListeners.forEach((fn) => fn(lastStatus));
}

export function subscribeVoiceStatus(fn: (s: VoicePlaybackStatus) => void): () => void {
  statusListeners.add(fn);
  fn(lastStatus);
  return () => statusListeners.delete(fn);
}

export function getVoiceStatus(): VoicePlaybackStatus {
  return lastStatus;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function formatForNaturalSpeech(raw: string): string {
  return raw
    .replace(/\bBTC\b/g, 'Bitcoin')
    .replace(/\bETH\b/g, 'Ethereum')
    .replace(/\bSOL\b/g, 'Solana')
    .replace(/\bXRP\b/g, 'X R P')
    .replace(/\bDOGE\b/g, 'Dogecoin')
    .replace(/\bBNB\b/g, 'B N B')
    .replace(/\bHYPE\b/g, 'Hype')
    .replace(/\b5m\b/g, 'five-minute')
    .replace(/\b15m\b/g, 'fifteen-minute')
    .replace(/\b5C\b/g, 'five-candle')
    .replace(/\bbps\b/gi, 'basis points')
    .replace(/\bSL\b/g, 'stop loss')
    .replace(/\bTP\b/g, 'take profit')
    .replace(/\bUSD\b/g, 'dollars')
    .replace(/\$(\d[\d,]*\.?\d*)/g, '$1 dollars')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\.\./g, '.')
    .trim();
}

export function unlockAudioAutoplay(): void {
  if (audioUnlocked || typeof window === 'undefined') return;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    }
    audioUnlocked = true;
    emitStatus({
      engine: 'neural',
      detail: 'Studio audio ready.',
    });
    if (!speaking && queue.length > 0) {
      void processQueue();
    }
  } catch {
    // Keep silent if blocked
  }
}

export function getLastSpoken(): string {
  return lastSpokenText;
}

export function playChime(type: 'info' | 'warning' | 'critical' | 'success' = 'info'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx || ctx.state === 'suspended') return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    // Subtle soft executive chime — never shrill or alarming
    const freqs =
      type === 'critical'
        ? [392.0, 329.63]
        : type === 'warning'
        ? [440.0, 392.0]
        : type === 'success'
        ? [440.0, 554.37]
        : [392.0, 493.88];

    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(freqs[0], now);
    osc.frequency.setValueAtTime(freqs[1], now + 0.09);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.028, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Ignore audio context restrictions
  }
}

async function playWavThroughStudioChain(base64Audio: string): Promise<boolean> {
  const ctx = getAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        const audioBuffer = await ctx.decodeAudioData(base64ToArrayBuffer(base64Audio));
        return await new Promise<boolean>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;

          // Subtle broadcast-grade warmth + gentle peak leveling (zero distortion)
          const lowShelf = ctx.createBiquadFilter();
          lowShelf.type = 'lowshelf';
          lowShelf.frequency.value = 180;
          lowShelf.gain.value = 1.6;

          const highShelf = ctx.createBiquadFilter();
          highShelf.type = 'highshelf';
          highShelf.frequency.value = 6500;
          highShelf.gain.value = -1.2;

          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -18;
          compressor.knee.value = 16;
          compressor.ratio.value = 2.6;
          compressor.attack.value = 0.008;
          compressor.release.value = 0.14;

          const masterGain = ctx.createGain();
          masterGain.gain.value = 0.96;

          source.connect(lowShelf);
          lowShelf.connect(highShelf);
          highShelf.connect(compressor);
          compressor.connect(masterGain);
          masterGain.connect(ctx.destination);

          currentSource = source;
          source.onended = () => {
            if (currentSource === source) currentSource = null;
            resolve(true);
          };
          source.start(0);
        });
      }
    } catch {
      // Fall through to Blob AudioElement below
    }
  }

  // Fallback HTMLAudioElement via Blob URL (cleaner than data URI)
  try {
    const blob = new Blob([base64ToArrayBuffer(base64Audio)], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    return await new Promise<boolean>((resolve) => {
      const audio = new Audio(url);
      currentAudioEl = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (currentAudioEl === audio) currentAudioEl = null;
        resolve(true);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        if (currentAudioEl === audio) currentAudioEl = null;
        resolve(false);
      };
      audio.play().catch(() => {
        URL.revokeObjectURL(url);
        if (currentAudioEl === audio) currentAudioEl = null;
        resolve(false);
      });
    });
  } catch {
    return false;
  }
}

function speakWithCleanBrowserVoice(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      // Only pick natural-sounding voices; never artificially pitch-shift down (causes robotic warp!)
      const preferred =
        voices.find((v) => /en-GB/i.test(v.lang) && /natural|neural|google uk english male|daniel|arthur|oliver/i.test(v.name)) ||
        voices.find((v) => /natural|neural/i.test(v.name) && /en-/i.test(v.lang)) ||
        voices.find((v) => /en-GB/i.test(v.lang)) ||
        voices.find((v) => /en-US/i.test(v.lang));
      if (preferred) utter.voice = preferred;
      utter.rate = 0.98;
      utter.pitch = 1.0;
      utter.volume = 0.92;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

const clientClipCache = new Map<string, { audioBase64: string; model?: string; voiceName?: string }>();
let clientQuotaCooldownUntil = 0;

async function fetchNeuralWav(
  spokenText: string,
  style: string,
  voiceName: JarvisVoiceName
): Promise<{
  audioBase64: string | null;
  model?: string;
  voiceName?: string;
  quotaCooldown?: boolean;
}> {
  const key = `${voiceName}|${style}|${spokenText}`;
  const cached = clientClipCache.get(key);
  if (cached) return cached;

  if (Date.now() < clientQuotaCooldownUntil) {
    return { audioBase64: null, quotaCooldown: true };
  }

  try {
    const res = await fetch('/api/jarvis/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: spokenText,
        style,
        voiceName,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        audioBase64?: string | null;
        model?: string;
        voiceName?: string;
        quotaCooldown?: boolean;
        retryAfterSec?: number;
      };
      if (data.audioBase64) {
        const entry = {
          audioBase64: data.audioBase64,
          model: data.model,
          voiceName: data.voiceName,
        };
        if (clientClipCache.size >= 40) {
          const oldest = clientClipCache.keys().next().value;
          if (oldest) clientClipCache.delete(oldest);
        }
        clientClipCache.set(key, entry);
        return entry;
      }
      if (data.quotaCooldown) {
        const waitMs = Math.max(60_000, Math.min(60 * 60_000, (data.retryAfterSec ?? 300) * 1000));
        clientQuotaCooldownUntil = Date.now() + waitMs;
        return { audioBase64: null, quotaCooldown: true };
      }
    }
  } catch {
    // Fall through cleanly without burning quota
  }
  return { audioBase64: null };
}

async function processQueue(): Promise<void> {
  if (speaking) return;
  const item = queue.shift();
  if (!item) return;

  speaking = true;
  lastSpokenText = item.text;
  const spokenText = formatForNaturalSpeech(item.text);

  let played = false;
  let quotaHit = false;

  if (item.useNeuralVoice) {
    const style =
      item.severity === 'critical'
        ? CRITICAL_PROMPTS[item.tone]
        : TONE_PROMPTS[item.tone];

    const wav = await fetchNeuralWav(spokenText, style, item.voiceName);
    quotaHit = Boolean(wav.quotaCooldown);
    if (wav.audioBase64) {
      if (item.playTone) playChime(item.severity);
      if (item.playTone) await new Promise((r) => setTimeout(r, 130));
      played = await playWavThroughStudioChain(wav.audioBase64);
      if (played) {
        emitStatus({
          engine: 'neural',
          model: wav.model ?? 'gemini-3.8-flash-lite-tts',
          voiceName: wav.voiceName ?? item.voiceName,
          detail: `Studio Neural (${wav.voiceName ?? item.voiceName})`,
        });
      } else {
        queue.unshift(item);
        emitStatus({
          engine: 'waiting-unlock',
          voiceName: item.voiceName,
          detail: 'Waiting for first click to play studio audio.',
        });
        speaking = false;
        return;
      }
    }
  }

  if (!played) {
    if (item.strictNeuralOnly && item.useNeuralVoice && !quotaHit) {
      emitStatus({
        engine: 'unavailable',
        voiceName: item.voiceName,
        detail: 'Neural voice temporarily busy.',
      });
    } else {
      if (item.playTone) playChime(item.severity);
      emitStatus({
        engine: 'browser',
        detail: quotaHit
          ? 'Daily neural quota reached — clean system voice active.'
          : 'Using clean system voice.',
      });
      await speakWithCleanBrowserVoice(spokenText);
    }
  }

  speaking = false;
  if (queue.length > 0) {
    setTimeout(() => void processQueue(), 400);
  }
}

export function enqueueJarvisSpeech(
  text: string,
  options?: {
    useNeuralVoice?: boolean;
    strictNeuralOnly?: boolean;
    voiceName?: JarvisVoiceName;
    tone?: JarvisDeliveryTone;
    severity?: 'info' | 'warning' | 'critical' | 'success';
    playTone?: boolean;
    dedupeKey?: string;
    cooldownMs?: number;
    bypassCooldown?: boolean;
  }
): void {
  const clean = text.trim();
  if (!clean) return;

  const key = options?.dedupeKey ?? clean.toLowerCase().slice(0, 90);
  const cooldown = options?.cooldownMs ?? 45_000;
  const lastAt = recentKeys.get(key) ?? 0;
  if (
    !options?.bypassCooldown &&
    Date.now() - lastAt < cooldown &&
    options?.severity !== 'critical'
  ) {
    return;
  }
  recentKeys.set(key, Date.now());

  // User-initiated auditions jump straight to the front so switching voices feels instant
  if (options?.bypassCooldown) {
    stopJarvisSpeech();
  } else if (queue.length >= 6) {
    queue.shift();
  }

  queue.push({
    text: clean,
    severity: options?.severity ?? 'info',
    useNeuralVoice: options?.useNeuralVoice ?? true,
    strictNeuralOnly: options?.strictNeuralOnly ?? true,
    voiceName: options?.voiceName ?? 'Charon',
    tone: options?.tone ?? 'studio-calm',
    playTone: options?.playTone ?? true,
    dedupeKey: key,
    bypassCooldown: options?.bypassCooldown,
  });
  void processQueue();
}

export function stopJarvisSpeech(): void {
  queue.length = 0;
  speaking = false;
  if (currentSource) {
    try {
      currentSource.stop();
    } catch {
      // Already stopped
    }
    currentSource = null;
  }
  if (currentAudioEl) {
    currentAudioEl.pause();
    currentAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
