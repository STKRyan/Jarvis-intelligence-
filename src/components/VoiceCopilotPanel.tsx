import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Radio,
  Send,
  Share2,
  TrendingDown,
  TrendingUp,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  AccuracySummary,
  CopilotSignalEvent,
  MarketInterval,
  PublicChannelAlert,
} from '../types/jarvis';

interface TranscriptMessage {
  id: string;
  role: 'user' | 'jarvis' | 'system';
  text: string;
  timestamp: number;
}

interface VoiceCopilotPanelProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  activeSymbol: string;
  timeframe: MarketInterval;
  defaultVoice: string;
  accuracySummary: AccuracySummary;
  telemetrySnapshot: Record<string, unknown>;
  onTriggerInitialCall: () => void;
  onSwitchMarket: (symbol?: string, timeframe?: MarketInterval) => void;
  onOpenTracker: () => void;
  onLogSignalCall?: (signal: CopilotSignalEvent) => void;
  outboundPublicAlert?: Omit<PublicChannelAlert, 'author' | 'timestamp'> | null;
}

const LIVE_VOICES = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'] as const;

const QUICK_PROMPTS = [
  'Analyze what is on my screen and give me a BUY, SELL, or HOLD signal.',
  'Give me the live win and accuracy breakdown.',
  'Are there any whale walls or liquidity sweeps right now?',
  'Trigger the initial call scan now.',
];

function float32ToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = Math.floor(binary.length / 2);
  const out = new Float32Array(new ArrayBuffer(len * 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export const VoiceCopilotPanel: React.FC<VoiceCopilotPanelProps> = ({
  open,
  onOpen,
  onClose,
  activeSymbol,
  timeframe,
  defaultVoice,
  accuracySummary,
  telemetrySnapshot,
  onTriggerInitialCall,
  onSwitchMarket,
  onOpenTracker,
  onLogSignalCall,
  outboundPublicAlert,
}) => {
  const [drawerTab, setDrawerTab] = useState<'private' | 'public'>('private');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [privateSessionTag, setPrivateSessionTag] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<string>(defaultVoice || 'Charon');
  const [statusDetail, setStatusDetail] = useState(
    'Isolated 1:1 private session — start live voice or share your screen.'
  );
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [signals, setSignals] = useState<CopilotSignalEvent[]>([]);
  const [typedInput, setTypedInput] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [speakingModel, setSpeakingModel] = useState(false);
  const [vadEnabled, setVadEnabled] = useState(true);
  const [vadSpeaking, setVadSpeaking] = useState(false);

  // Screen-Share / Mobile Camera Vision State
  const [visionMode, setVisionMode] = useState<'off' | 'screen' | 'camera'>('off');
  const [visionFramesSent, setVisionFramesSent] = useState(0);
  const [bgAudioArmed, setBgAudioArmed] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const visionStreamRef = useRef<MediaStream | null>(null);
  const visionVideoRef = useRef<HTMLVideoElement | null>(null);
  const visionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const visionTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const keepAliveOscRef = useRef<{ osc: OscillatorNode; gain: GainNode } | null>(null);

  // Multi-User Public Notification Channel State (strictly isolated from private voice/screen)
  const [channelStatus, setChannelStatus] = useState<'connecting' | 'connected' | 'offline'>(
    'connecting'
  );
  const [onlineCount, setOnlineCount] = useState(1);
  const [publicAlerts, setPublicAlerts] = useState<PublicChannelAlert[]>([]);
  const [unreadPublic, setUnreadPublic] = useState(0);
  const [publicInput, setPublicInput] = useState('');
  const channelWsRef = useRef<WebSocket | null>(null);
  const channelReconnectRef = useRef<number | null>(null);
  const channelUnmountedRef = useRef(false);
  const lastOutboundIdRef = useRef<string | null>(null);
  const drawerTabRef = useRef(drawerTab);
  drawerTabRef.current = drawerTab;

  // Draggable floating HUD bubble position
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const vadEnabledRef = useRef(true);
  const vadHangoverRef = useRef(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const micMutedRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Refs to prevent stale closures inside WebSocket & interval handlers
  const accuracyRef = useRef(accuracySummary);
  const telemetryRef = useRef(telemetrySnapshot);
  const onTriggerRef = useRef(onTriggerInitialCall);
  const onSwitchRef = useRef(onSwitchMarket);
  const onLogSignalRef = useRef(onLogSignalCall);
  const activeSymbolRef = useRef(activeSymbol);
  const timeframeRef = useRef(timeframe);
  const modelTurnBufferRef = useRef('');
  const userTurnBufferRef = useRef('');
  const manualEndRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    accuracyRef.current = accuracySummary;
  }, [accuracySummary]);
  useEffect(() => {
    telemetryRef.current = telemetrySnapshot;
  }, [telemetrySnapshot]);
  useEffect(() => {
    onTriggerRef.current = onTriggerInitialCall;
  }, [onTriggerInitialCall]);
  useEffect(() => {
    onSwitchRef.current = onSwitchMarket;
  }, [onSwitchMarket]);
  useEffect(() => {
    onLogSignalRef.current = onLogSignalCall;
  }, [onLogSignalCall]);
  useEffect(() => {
    activeSymbolRef.current = activeSymbol;
  }, [activeSymbol]);
  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);
  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);
  useEffect(() => {
    vadEnabledRef.current = vadEnabled;
  }, [vadEnabled]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, signals]);

  useEffect(() => {
    if (open && drawerTab === 'public') {
      setUnreadPublic(0);
    }
  }, [open, drawerTab]);

  const appendMessage = useCallback((role: TranscriptMessage['role'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setMessages((prev) =>
      [
        ...prev,
        {
          id: `vc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean,
          timestamp: Date.now(),
        },
      ].slice(-40)
    );
  }, []);

  // ---- Persistent Public Notification Channel WebSocket (zero Gemini session cost) ----
  const publishPublicAlert = useCallback(
    (payload: {
      id?: string;
      kind: PublicChannelAlert['kind'];
      symbol?: string;
      timeframe?: MarketInterval;
      direction?: 'BUY' | 'SELL' | 'HOLD';
      confidencePct?: number;
      text: string;
    }) => {
      const ws = channelWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type: 'publish_alert', ...payload }));
      return true;
    },
    []
  );

  useEffect(() => {
    channelUnmountedRef.current = false;

    const connectChannel = () => {
      if (channelUnmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/jarvis/channel`);
      channelWsRef.current = ws;
      setChannelStatus('connecting');

      ws.onopen = () => {
        setChannelStatus('connected');
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.type === 'channel_init') {
          if (typeof msg.onlineCount === 'number') setOnlineCount(Math.max(1, msg.onlineCount));
          if (Array.isArray(msg.history)) {
            const incoming = msg.history as PublicChannelAlert[];
            setPublicAlerts((prev) => {
              const seen = new Set<string>();
              const merged: PublicChannelAlert[] = [];
              for (const item of [...incoming, ...prev]) {
                if (!item?.id || seen.has(item.id)) continue;
                seen.add(item.id);
                merged.push(item);
              }
              return merged.sort((a, b) => b.timestamp - a.timestamp).slice(0, 40);
            });
          }
        } else if (msg.type === 'presence' && typeof msg.onlineCount === 'number') {
          setOnlineCount(Math.max(1, msg.onlineCount));
        } else if (msg.type === 'public_alert' && msg.alert) {
          const alert = msg.alert as PublicChannelAlert;
          if (!alert.id) return;
          setPublicAlerts((prev) => {
            if (prev.some((existing) => existing.id === alert.id)) return prev;
            return [alert, ...prev].slice(0, 40);
          });
          if (drawerTabRef.current !== 'public') {
            setUnreadPublic((c) => Math.min(99, c + 1));
          }
        }
      };

      ws.onclose = () => {
        setChannelStatus('offline');
        if (!channelUnmountedRef.current) {
          channelReconnectRef.current = window.setTimeout(connectChannel, 4000);
        }
      };

      ws.onerror = () => {
        setChannelStatus('offline');
      };
    };

    connectChannel();
    return () => {
      channelUnmountedRef.current = true;
      if (channelReconnectRef.current !== null) {
        window.clearTimeout(channelReconnectRef.current);
      }
      if (channelWsRef.current) {
        try {
          channelWsRef.current.close();
        } catch {
          // Ignore
        }
        channelWsRef.current = null;
      }
    };
  }, []);

  // Forward major dashboard calls (Snipe / Whale / Liquidity Sweep) to public channel
  useEffect(() => {
    if (!outboundPublicAlert?.id || outboundPublicAlert.id === lastOutboundIdRef.current) return;
    if (publishPublicAlert(outboundPublicAlert)) {
      lastOutboundIdRef.current = outboundPublicAlert.id;
    }
  }, [outboundPublicAlert, publishPublicAlert]);

  // ---- Screen-Share / Mobile Camera Vision Pipeline (1 FPS JPEG, private session only) ----
  const stopVisionShare = useCallback(() => {
    if (visionTimerRef.current !== null) {
      window.clearInterval(visionTimerRef.current);
      visionTimerRef.current = null;
    }
    if (visionStreamRef.current) {
      visionStreamRef.current.getTracks().forEach((t) => t.stop());
      visionStreamRef.current = null;
    }
    if (visionVideoRef.current) {
      visionVideoRef.current.srcObject = null;
    }
    setVisionMode('off');
    setVisionFramesSent(0);
  }, []);

  const captureAndSendFrame = useCallback(() => {
    const video = visionVideoRef.current;
    const ws = wsRef.current;
    if (!video || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

    let canvas = visionCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      visionCanvasRef.current = canvas;
    }
    const maxW = 960;
    const scale = Math.min(1, maxW / video.videoWidth);
    const w = Math.max(160, Math.round(video.videoWidth * scale));
    const h = Math.max(90, Math.round(video.videoHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
    const base64 = dataUrl.split(',')[1];
    if (!base64 || base64.length > 350_000) return;

    ws.send(
      JSON.stringify({
        type: 'video_frame',
        mimeType: 'image/jpeg',
        data: base64,
      })
    );
    setVisionFramesSent((c) => c + 1);
  }, []);

  const startVisionShare = useCallback(
    async (mode: 'screen' | 'camera') => {
      stopVisionShare();

      if (!navigator.mediaDevices) {
        appendMessage('system', 'Screen/camera capture is unavailable in this browser.');
        return;
      }

      try {
        let stream: MediaStream;
        if (mode === 'screen' && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
          try {
            // Prefer sharing Polymarket / external window without self-tab mirroring
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { max: 5 },
              },
              audio: false,
              selfBrowserSurface: 'exclude',
              surfaceSwitching: 'include',
            } as DisplayMediaStreamOptions);
          } catch {
            // Graceful fallback for browsers that reject advanced displayMedia hints
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: false,
            });
          }
        } else {
          // Graceful mobile camera fallback when getDisplayMedia is unsupported (e.g. iOS Safari)
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 960 },
              height: { ideal: 540 },
            },
            audio: false,
          });
        }

        const resolvedMode: 'screen' | 'camera' =
          mode === 'screen' && typeof navigator.mediaDevices.getDisplayMedia === 'function'
            ? 'screen'
            : 'camera';

        visionStreamRef.current = stream;
        setVisionMode(resolvedMode);

        // Cleanly stop if user clicks browser's native "Stop sharing" bar
        stream.getVideoTracks().forEach((track) => {
          track.addEventListener('ended', () => {
            stopVisionShare();
            appendMessage('system', 'Screen/camera sharing stopped.');
          });
        });

        if (visionVideoRef.current) {
          visionVideoRef.current.srcObject = stream;
          await visionVideoRef.current.play().catch(() => undefined);
        }

        // Send frames strictly at 1 FPS (max rate supported by Gemini Live API)
        visionTimerRef.current = window.setInterval(captureAndSendFrame, 1000);
        window.setTimeout(captureAndSendFrame, 350);

        appendMessage(
          'system',
          resolvedMode === 'screen'
            ? 'Private screen-share active (1 FPS JPEG). Frames stay strictly inside your isolated session.'
            : 'Private mobile camera vision active (1 FPS JPEG). Point at your chart to receive live signals.'
        );
      } catch {
        setVisionMode('off');
        appendMessage(
          'system',
          mode === 'screen'
            ? 'Screen-share was cancelled or blocked. On mobile browsers, tap Camera instead.'
            : 'Camera access was cancelled or unavailable.'
        );
      }
    },
    [stopVisionShare, captureAndSendFrame, appendMessage]
  );

  // Re-attach video preview element whenever drawer re-opens while sharing
  useEffect(() => {
    if (open && visionMode !== 'off' && visionVideoRef.current && visionStreamRef.current) {
      visionVideoRef.current.srcObject = visionStreamRef.current;
      void visionVideoRef.current.play().catch(() => undefined);
    }
  }, [open, visionMode]);

  const stopAllPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Already ended
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setSpeakingModel(false);
  }, []);

  const cleanupSession = useCallback(
    (isManual = true) => {
      if (isManual) {
        manualEndRef.current = true;
        reconnectAttemptsRef.current = 0;
        stopVisionShare();
      }
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      stopAllPlayback();

      if (processorRef.current) {
        try {
          processorRef.current.disconnect();
        } catch {
          // Ignore
        }
        processorRef.current.onaudioprocess = null;
        processorRef.current = null;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }

      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.osc.stop();
          keepAliveOscRef.current.osc.disconnect();
          keepAliveOscRef.current.gain.disconnect();
        } catch {
          // Ignore
        }
        keepAliveOscRef.current = null;
      }

      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      setBgAudioArmed(false);
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
        } catch {
          // Ignore
        }
      }

      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => undefined);
        inputCtxRef.current = null;
      }

      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => undefined);
        outputCtxRef.current = null;
      }

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }

      setAudioLevel(0);
      setPrivateSessionTag(null);
      setStatus('idle');
      setStatusDetail('Disconnected — tap Start Live Voice anytime.');
    },
    [stopAllPlayback, stopVisionShare]
  );

  useEffect(() => {
    return () => {
      cleanupSession(true);
    };
  }, [cleanupSession]);

  const schedulePcmChunk = useCallback((base64: string) => {
    let ctx = outputCtxRef.current;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx({ sampleRate: 24000 });
      outputCtxRef.current = ctx;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const samples = pcm16Base64ToFloat32(base64);
    if (samples.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setSpeakingModel(true);

    let peak = 0;
    for (let i = 0; i < samples.length; i += 32) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    setAudioLevel(Math.min(1, peak * 1.4));

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setSpeakingModel(false);
        setAudioLevel(0);
      }
    };
  }, []);

  const pushLiveContext = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload = JSON.stringify({
      telemetry: telemetryRef.current,
      accuracyTracker: accuracyRef.current,
    });
    ws.send(JSON.stringify({ type: 'context', context: payload }));
  }, []);

  useEffect(() => {
    if (status !== 'live') return;
    const id = window.setInterval(pushLiveContext, 10_000);
    return () => window.clearInterval(id);
  }, [status, pushLiveContext]);

  // Auto-resume AudioContexts & Wake Lock whenever returning from Polymarket / backgrounded apps
  useEffect(() => {
    if (status !== 'live') return;
    const resumeBackgroundMedia = () => {
      if (inputCtxRef.current?.state === 'suspended') {
        void inputCtxRef.current.resume().catch(() => undefined);
      }
      if (outputCtxRef.current?.state === 'suspended') {
        void outputCtxRef.current.resume().catch(() => undefined);
      }
      if (document.visibilityState === 'visible' && !wakeLockRef.current) {
        const navWithWake = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (navWithWake.wakeLock) {
          void navWithWake.wakeLock
            .request('screen')
            .then((lock) => {
              wakeLockRef.current = lock;
              setWakeLockActive(true);
            })
            .catch(() => undefined);
        }
      }
    };
    document.addEventListener('visibilitychange', resumeBackgroundMedia);
    window.addEventListener('focus', resumeBackgroundMedia);
    window.addEventListener('pageshow', resumeBackgroundMedia);
    return () => {
      document.removeEventListener('visibilitychange', resumeBackgroundMedia);
      window.removeEventListener('focus', resumeBackgroundMedia);
      window.removeEventListener('pageshow', resumeBackgroundMedia);
    };
  }, [status]);

  const startLiveSession = useCallback(async () => {
    cleanupSession(false);
    manualEndRef.current = false;
    setStatus('connecting');
    setStatusDetail('Opening isolated private voice & vision channel...');

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      // Keep audio session alive across app switches (e.g. switching to Polymarket on mobile/PC)
      try {
        const osc = outputCtx.createOscillator();
        const gain = outputCtx.createGain();
        gain.gain.value = 0.0001; // Sub-audible keep-alive prevents OS from suspending live voice
        osc.connect(gain);
        gain.connect(outputCtx.destination);
        osc.start();
        keepAliveOscRef.current = { osc, gain };
        setBgAudioArmed(true);
      } catch {
        setBgAudioArmed(false);
      }

      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: 'Jarvis Co-Pilot · Live Voice',
            artist: `${activeSymbolRef.current} ${timeframeRef.current} Background Session`,
            album: 'Jarvis Obsidian HUD',
          });
          navigator.mediaSession.playbackState = 'playing';
          navigator.mediaSession.setActionHandler('play', () => {
            void inputCtxRef.current?.resume();
            void outputCtxRef.current?.resume();
            setMicMuted(false);
          });
          navigator.mediaSession.setActionHandler('pause', () => {
            setMicMuted(true);
          });
          navigator.mediaSession.setActionHandler('stop', () => {
            cleanupSession(true);
          });
        } catch {
          // MediaSession optional on older WebViews
        }
      }

      // Request Screen Wake Lock so mobile stays active during Polymarket/screen-share coaching
      const navWithWake = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (navWithWake.wakeLock) {
        try {
          wakeLockRef.current = await navWithWake.wakeLock.request('screen');
          setWakeLockActive(true);
        } catch {
          setWakeLockActive(false);
        }
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/api/jarvis/live?voice=${encodeURIComponent(selectedVoice)}`
      );
      wsRef.current = ws;

      let stream: MediaStream | null = null;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          // WebRTC-grade full-duplex audio constraints for mobile & PC
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          mediaStreamRef.current = stream;
        } catch {
          appendMessage(
            'system',
            'Microphone access was unavailable — you can still share your screen or type to hear Jarvis speak back.'
          );
        }
      }

      ws.onopen = () => {
        pushLiveContext();
        if (stream && inputCtxRef.current) {
          const source = inputCtxRef.current.createMediaStreamSource(stream);
          const processor = inputCtxRef.current.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (micMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channel = e.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < channel.length; i += 16) {
              sum += channel[i] * channel[i];
            }
            const rms = Math.sqrt(sum / Math.max(1, channel.length / 16));
            const isSpeech = rms > 0.018;
            if (isSpeech) {
              vadHangoverRef.current = 8;
              setVadSpeaking(true);
              setAudioLevel((prev) => Math.max(prev * 0.55, Math.min(1, rms * 5.2)));
            } else if (vadHangoverRef.current > 0) {
              vadHangoverRef.current -= 1;
              if (vadHangoverRef.current === 0) setVadSpeaking(false);
            } else {
              setVadSpeaking(false);
            }

            if (vadEnabledRef.current && !isSpeech && vadHangoverRef.current === 0) {
              return;
            }
            const base64 = float32ToPcm16Base64(channel);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          };

          source.connect(processor);
          processor.connect(inputCtxRef.current.destination);
        }
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          reconnectAttemptsRef.current = 0;
          const tag = typeof msg.sessionId === 'string' ? msg.sessionId : '#PRIVATE';
          setPrivateSessionTag(tag);
          setStatus('live');
          setStatusDetail(`Private session ${tag} · Voice & Vision ready`);
          appendMessage(
            'system',
            `Connected to isolated 1:1 session ${tag} (${String(msg.voiceName ?? selectedVoice)}). Screen-share & audio stay private.`
          );
          pushLiveContext();
        } else if (msg.type === 'audio' && typeof msg.data === 'string') {
          schedulePcmChunk(msg.data);
        } else if (msg.type === 'interrupted') {
          stopAllPlayback();
        } else if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
          userTurnBufferRef.current += msg.text;
        } else if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
          modelTurnBufferRef.current += msg.text;
        } else if (msg.type === 'turn_complete') {
          if (userTurnBufferRef.current.trim()) {
            appendMessage('user', userTurnBufferRef.current);
            userTurnBufferRef.current = '';
          }
          if (modelTurnBufferRef.current.trim()) {
            appendMessage('jarvis', modelTurnBufferRef.current);
            modelTurnBufferRef.current = '';
          }
        } else if (msg.type === 'tool_call' && typeof msg.id === 'string' && typeof msg.name === 'string') {
          const toolName = msg.name;
          const args = (msg.args ?? {}) as Record<string, unknown>;
          let response: Record<string, unknown> = {};

          if (toolName === 'get_accuracy_breakdown') {
            response = { accuracyTracker: accuracyRef.current };
          } else if (toolName === 'get_market_telemetry') {
            response = { telemetry: telemetryRef.current };
          } else if (toolName === 'trigger_initial_call') {
            onTriggerRef.current();
            response = { triggered: true, message: 'Initial call scan triggered on dashboard.' };
            appendMessage('system', 'Voice command executed: Initial call scan triggered.');
          } else if (toolName === 'switch_market') {
            const sym = typeof args.symbol === 'string' ? args.symbol.toUpperCase() : undefined;
            const tf = args.timeframe === '15m' ? '15m' : args.timeframe === '5m' ? '5m' : undefined;
            onSwitchRef.current(sym, tf);
            response = { switched: true, symbol: sym, timeframe: tf };
            appendMessage('system', `Switched view to ${sym ?? activeSymbolRef.current} ${tf ?? timeframeRef.current}.`);
          } else if (toolName === 'issue_signal_call') {
            const sym =
              typeof args.symbol === 'string' && args.symbol.trim()
                ? args.symbol.trim().toUpperCase()
                : activeSymbolRef.current;
            const tf: MarketInterval = args.timeframe === '15m' ? '15m' : '5m';
            const rawDir = String(args.direction ?? 'HOLD').toUpperCase();
            const direction: 'BUY' | 'SELL' | 'HOLD' =
              rawDir === 'BUY' ? 'BUY' : rawDir === 'SELL' ? 'SELL' : 'HOLD';
            const conf = Math.max(1, Math.min(100, Math.round(Number(args.confidencePct) || 68)));
            const signalEvent: CopilotSignalEvent = {
              id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              symbol: sym,
              timeframe: tf,
              direction,
              confidencePct: conf,
              entryNote: typeof args.entryNote === 'string' ? args.entryNote : 'Current market price',
              stopLossNote: typeof args.stopLossNote === 'string' ? args.stopLossNote : 'Manage via risk tier',
              takeProfitNote: typeof args.takeProfitNote === 'string' ? args.takeProfitNote : 'Next liquidity zone',
              rationale: typeof args.rationale === 'string' ? args.rationale : 'Live co-pilot reading.',
              source: args.source === 'SCREEN_VISION' ? 'SCREEN_VISION' : 'VOICE_LIVE',
              timestamp: Date.now(),
            };
            setSignals((prev) => [signalEvent, ...prev].slice(0, 6));
            response = { displayed: true, signalId: signalEvent.id };
            appendMessage(
              'system',
              `Signal card emitted: ${signalEvent.direction} ${signalEvent.symbol} ${signalEvent.timeframe} (${signalEvent.confidencePct}%).`
            );
          }

          ws.send(
            JSON.stringify({
              type: 'tool_response',
              id: msg.id,
              name: toolName,
              response,
            })
          );
        } else if (msg.type === 'error') {
          const errText = String(msg.error ?? 'Voice stream error.');
          setStatus('error');
          setStatusDetail(errText);
          appendMessage('system', errText);
        } else if (msg.type === 'closed') {
          setStatus('idle');
          setStatusDetail('Session ended.');
        }
      };

      ws.onerror = () => {
        setStatus('error');
        setStatusDetail('Live voice connection interrupted.');
      };

      ws.onclose = () => {
        if (!manualEndRef.current && reconnectAttemptsRef.current < 3) {
          reconnectAttemptsRef.current += 1;
          const attempt = reconnectAttemptsRef.current;
          const delayMs = attempt * 1500;
          setStatus('connecting');
          setStatusDetail(`Reconnecting private session (${attempt}/3)...`);
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!manualEndRef.current) void startLiveSession();
          }, delayMs);
          return;
        }
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start voice co-pilot.';
      setStatus('error');
      setStatusDetail(msg);
      appendMessage('system', msg);
    }
  }, [cleanupSession, selectedVoice, appendMessage, pushLiveContext, schedulePcmChunk, stopAllPlayback]);

  const sendTextPrompt = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      appendMessage('user', clean);
      setTypedInput('');

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && status === 'live') {
        pushLiveContext();
        ws.send(JSON.stringify({ type: 'text', text: clean }));
        return;
      }

      void (async () => {
        try {
          const res = await fetch('/api/jarvis/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: clean,
              history: messages.slice(-6).map((m) => ({
                role: m.role === 'jarvis' ? 'model' : 'user',
                text: m.text,
              })),
              context: {
                telemetry: telemetryRef.current,
                accuracyTracker: accuracyRef.current,
              },
            }),
          });
          const data = (await res.json()) as { reply?: string; error?: string };
          if (res.ok && data.reply) {
            appendMessage('jarvis', data.reply);
          } else {
            appendMessage('system', data.error ?? 'Could not reach Jarvis text fallback.');
          }
        } catch {
          appendMessage('system', 'Connection error — try again or start a live voice session.');
        }
      })();
    },
    [appendMessage, status, pushLiveContext, messages]
  );

  const lastJarvisText = [...messages].reverse().find((m) => m.role === 'jarvis')?.text;

  // Persistent background-capable DRAGGABLE floating HUD bubble
  if (!open) {
    const bubbleStyle: React.CSSProperties = dragPos
      ? { left: dragPos.x, top: dragPos.y, right: 'auto', bottom: 'auto' }
      : { right: 20, bottom: 20 };

    return (
      <div
        style={bubbleStyle}
        onPointerDown={(e) => {
          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          dragStateRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: rect.left,
            origY: rect.top,
            moved: false,
          };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dragStateRef.current;
          if (!d) return;
          const dx = e.clientX - d.startX;
          const dy = e.clientY - d.startY;
          if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
          const maxX = Math.max(8, window.innerWidth - 270);
          const maxY = Math.max(8, window.innerHeight - 68);
          setDragPos({
            x: Math.max(8, Math.min(maxX, d.origX + dx)),
            y: Math.max(8, Math.min(maxY, d.origY + dy)),
          });
        }}
        onPointerUp={() => {
          dragStateRef.current = null;
        }}
        className="fixed z-40 flex cursor-grab active:cursor-grabbing select-none touch-none items-center gap-2 rounded-2xl border border-[#00D4FF]/45 bg-[#05080F]/92 px-3.5 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.8)] backdrop-blur-xl"
      >
        <button
          type="button"
          onClick={() => {
            if (!dragStateRef.current?.moved) onOpen();
          }}
          className="flex items-center gap-2.5 text-left"
          title="Drag anywhere or click to expand Jarvis Voice & Vision Co-Pilot"
        >
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
              status === 'live'
                ? visionMode !== 'off'
                  ? 'bg-[#FF2A4D] shadow-[0_0_14px_#FF2A4D] neon-dot-pulse'
                  : vadSpeaking
                  ? 'bg-[#00D4FF] shadow-[0_0_14px_#00D4FF] neon-dot-pulse'
                  : 'bg-[#00F090] shadow-[0_0_12px_#00F090] neon-dot-pulse'
                : status === 'connecting'
                ? 'bg-[#FFB800] neon-dot-pulse'
                : status === 'error'
                ? 'bg-[#FF2A4D]'
                : 'bg-[#00D4FF]'
            }`}
          />
          <div className="min-w-0">
            <p className="font-display text-xs font-bold text-white whitespace-nowrap">
              {status === 'live'
                ? visionMode !== 'off'
                  ? `Viewing ${visionMode === 'screen' ? 'Screen' : 'Camera'}`
                  : speakingModel
                  ? 'Jarvis Speaking'
                  : micMuted
                  ? 'Private · Muted'
                  : vadSpeaking
                  ? 'VAD · Speech Live'
                  : 'Private Live'
                : status === 'connecting'
                ? 'Connecting...'
                : 'Jarvis Co-Pilot'}
            </p>
            <p className="max-w-[155px] truncate font-mono text-[10px] text-slate-400">
              {status === 'live' && lastJarvisText
                ? lastJarvisText
                : `${activeSymbol} ${timeframe} · ${onlineCount} online`}
            </p>
          </div>
        </button>

        {unreadPublic > 0 && (
          <span className="rounded bg-[#00F090] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#040508]">
            {unreadPublic}
          </span>
        )}

        {status === 'live' && (
          <div className="flex items-center gap-1 pl-1">
            <button
              type="button"
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={() => setMicMuted((m) => !m)}
              className={`rounded-lg p-1.5 transition-colors ${
                micMuted ? 'bg-[#FFB800]/20 text-[#FFD36B]' : 'bg-[#00D4FF]/15 text-[#7CE8FF]'
              }`}
            >
              {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              aria-label="End live voice session"
              onClick={() => cleanupSession(true)}
              className="rounded-lg bg-[#FF2A4D]/90 p-1.5 text-white hover:bg-[#FF4766]"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          aria-label="Expand voice co-pilot drawer"
          onClick={onOpen}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const waveBars = Array.from({ length: 16 });

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[#00D4FF]/35 bg-[#05070C]/94 backdrop-blur-2xl shadow-[-24px_0_60px_rgba(0,0,0,0.85)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`h-2.5 w-2.5 rounded-full ${
              status === 'live'
                ? 'bg-[#00F090] shadow-[0_0_12px_#00F090] neon-dot-pulse'
                : status === 'connecting'
                ? 'bg-[#FFB800] neon-dot-pulse'
                : status === 'error'
                ? 'bg-[#FF2A4D]'
                : 'bg-[#00D4FF]/60'
            }`}
          />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold text-white">Jarvis Co-Pilot</h2>
              {privateSessionTag && (
                <span className="inline-flex items-center gap-1 rounded border border-[#00F090]/35 bg-[#00F090]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#00F090]">
                  <Lock className="h-2.5 w-2.5" />
                  {privateSessionTag}
                </span>
              )}
            </div>
            <p className="font-mono text-[10px] text-slate-400">
              {activeSymbol} {timeframe} · Isolated Audio & Screen Vision
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Minimize to floating co-pilot"
            title="Minimize (keeps live voice & screen-share active)"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-[#00D4FF]"
          >
            <Minimize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Close voice co-pilot"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Private vs. Public Channel Tabs */}
      <div className="grid grid-cols-2 border-b border-white/[0.08] bg-black/50 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setDrawerTab('private')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
            drawerTab === 'private'
              ? 'bg-[#00D4FF]/15 text-[#7CE8FF] border border-[#00D4FF]/35'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Private Co-Pilot</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDrawerTab('public');
            setUnreadPublic(0);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
            drawerTab === 'public'
              ? 'bg-[#00F090]/15 text-[#00F090] border border-[#00F090]/35'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Public Channel</span>
          <span className="font-mono text-[10px] opacity-80">({onlineCount})</span>
          {unreadPublic > 0 && (
            <span className="rounded bg-[#00F090] px-1 font-mono text-[9px] font-bold text-[#040508]">
              {unreadPublic}
            </span>
          )}
        </button>
      </div>

      {drawerTab === 'public' ? (
        <>
          <div className="flex items-center justify-between border-b border-white/[0.08] bg-black/35 px-4 py-2.5 text-[11px]">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  channelStatus === 'connected' ? 'bg-[#00F090]' : 'bg-[#FFB800]'
                }`}
              />
              <span className="font-mono text-slate-300">
                {channelStatus === 'connected' ? 'Live Broadcast Feed' : 'Reconnecting...'}
              </span>
            </div>
            <span className="font-mono text-slate-400 tabular-nums">{onlineCount} online</span>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {publicAlerts.length === 0 ? (
              <div className="rounded-lg border border-white/[0.08] bg-black/40 p-4 text-xs text-slate-400 leading-relaxed">
                Public notifications appear here for all connected users — Snipe Calls, Whale Alerts, Liquidity Sweeps, and shared signals. Private voice conversations and screen shares are never sent to this channel.
              </div>
            ) : (
              publicAlerts.map((alert) => {
                const dirColor =
                  alert.direction === 'BUY'
                    ? 'text-[#00F090] border-[#00F090]/35 bg-[#00F090]/10'
                    : alert.direction === 'SELL'
                    ? 'text-[#FF4766] border-[#FF2A4D]/35 bg-[#FF2A4D]/10'
                    : 'text-[#7CE8FF] border-[#00D4FF]/30 bg-[#00D4FF]/10';
                return (
                  <div
                    key={alert.id}
                    className="rounded-lg border border-white/[0.09] bg-black/45 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#00D4FF]">{alert.kind}</span>
                        {alert.symbol && <span className="text-white">{alert.symbol}</span>}
                        {alert.timeframe && <span className="text-slate-400">{alert.timeframe}</span>}
                        {alert.direction && (
                          <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${dirColor}`}>
                            {alert.direction}
                          </span>
                        )}
                      </div>
                      <span className="text-slate-500 tabular-nums">
                        {new Date(alert.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">{alert.text}</p>
                    <p className="font-mono text-[10px] text-slate-500">via {alert.author}</p>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = publicInput.trim();
              if (!clean) return;
              if (publishPublicAlert({ kind: 'ANNOUNCEMENT', text: clean })) {
                setPublicInput('');
              }
            }}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-black/45 px-4 py-3"
          >
            <input
              type="text"
              value={publicInput}
              onChange={(e) => setPublicInput(e.target.value)}
              maxLength={280}
              placeholder="Broadcast a public alert or note..."
              className="flex-1 rounded-lg border border-white/[0.12] bg-black/65 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00F090] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!publicInput.trim() || channelStatus !== 'connected'}
              className="inline-flex items-center justify-center rounded-lg bg-[#00F090] p-2 text-[#040508] hover:brightness-110 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </>
      ) : (
        <>
          {/* Live Waveform + Screen-Share Controls */}
          <div className="border-b border-white/[0.08] bg-black/35 px-5 py-3.5 space-y-3">
            <div className="flex h-10 items-center justify-center gap-1.5">
              {waveBars.map((_, idx) => {
                const centerWeight = 1 - Math.abs(idx - 7.5) / 8;
                const liveHeight = Math.max(
                  18,
                  Math.min(100, audioLevel * centerWeight * 120 + (speakingModel ? 24 : 14))
                );
                return (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full transition-all duration-100 ${
                      status === 'live' ? '' : 'voice-bar-idle'
                    }`}
                    style={{
                      height: status === 'live' ? `${liveHeight}%` : '40%',
                      backgroundColor: speakingModel
                        ? '#00F090'
                        : status === 'live'
                        ? '#00D4FF'
                        : 'rgba(148,184,255,0.28)',
                      animationDelay: `${idx * 90}ms`,
                      boxShadow:
                        status === 'live'
                          ? speakingModel
                            ? '0 0 10px rgba(0,240,144,0.6)'
                            : '0 0 8px rgba(0,212,255,0.45)'
                          : 'none',
                    }}
                  />
                );
              })}
            </div>

            <p className="text-center font-mono text-[11px] text-slate-300">{statusDetail}</p>

            {/* Primary Audio Controls */}
            <div className="flex items-center gap-2">
              {status === 'live' || status === 'connecting' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMicMuted((m) => !m)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      micMuted
                        ? 'border-[#FFB800]/50 bg-[#FFB800]/15 text-[#FFD36B]'
                        : 'border-[#00D4FF]/45 bg-[#00D4FF]/15 text-[#7CE8FF]'
                    }`}
                  >
                    {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    <span>{micMuted ? 'Muted' : 'Mic Live'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cleanupSession(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF2A4D] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF4766]"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    <span>End</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void startLiveSession()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2.5 text-xs font-bold text-[#040508] hover:brightness-110 shadow-[0_0_24px_rgba(0,212,255,0.42)]"
                >
                  <Radio className="h-4 w-4" />
                  <span>Start Private Voice & Vision</span>
                </button>
              )}
            </div>

            {/* PC Screen-Share + Mobile Camera Controls */}
            <div className="flex items-center gap-2">
              {visionMode === 'off' ? (
                <>
                  <button
                    type="button"
                    disabled={status !== 'live'}
                    onClick={() => void startVisionShare('screen')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-black/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#00D4FF]/60 hover:text-white disabled:opacity-40"
                    title="Share PC screen or tab so Jarvis can read your chart"
                  >
                    <MonitorUp className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>Share Screen (PC)</span>
                  </button>
                  <button
                    type="button"
                    disabled={status !== 'live'}
                    onClick={() => void startVisionShare('camera')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-black/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#00F090]/60 hover:text-white disabled:opacity-40"
                    title="Stream rear mobile camera so Jarvis can view your trading screen"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#00F090]" />
                    <span>Camera (Mobile)</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={stopVisionShare}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#FF2A4D]/55 bg-[#FF2A4D]/15 px-3 py-1.5 text-[11px] font-bold text-[#FF6B85] hover:bg-[#FF2A4D]/25"
                >
                  <MonitorOff className="h-3.5 w-3.5" />
                  <span>
                    Stop {visionMode === 'screen' ? 'Screen Share' : 'Camera'} ({visionFramesSent}f @ 1fps)
                  </span>
                </button>
              )}
            </div>

            {/* Live Screen / Camera Preview Thumbnail */}
            {visionMode !== 'off' && (
              <div className="relative overflow-hidden rounded-lg border border-[#FF2A4D]/45 bg-black">
                <video
                  ref={visionVideoRef}
                  muted
                  playsInline
                  autoPlay
                  className="h-28 w-full object-cover"
                />
                <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/75 px-2 py-0.5 font-mono text-[9px] font-bold text-[#FF6B85] backdrop-blur">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF2A4D] neon-dot-pulse" />
                  <span>
                    {visionMode === 'screen' ? 'LIVE SCREEN' : 'LIVE CAMERA'} · PRIVATE
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const vid = visionVideoRef.current;
                    if (vid && 'requestPictureInPicture' in vid) {
                      void (vid as HTMLVideoElement & { requestPictureInPicture: () => Promise<unknown> })
                        .requestPictureInPicture()
                        .catch(() => undefined);
                    }
                  }}
                  className="absolute right-2 top-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[9px] font-bold text-[#00D4FF] hover:bg-black backdrop-blur"
                  title="Float video preview over Polymarket or other apps"
                >
                  PiP Float
                </button>
              </div>
            )}

            {/* Background Audio & Cross-App Polymarket Status */}
            {status === 'live' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.08] bg-black/45 px-2.5 py-1 font-mono text-[9px]">
                <span className={bgAudioArmed ? 'text-[#00F090]' : 'text-slate-400'}>
                  {bgAudioArmed ? 'BG AUDIO: ARMED (Polymarket ready)' : 'BG AUDIO: STANDBY'}
                </span>
                <span className={wakeLockActive ? 'text-[#00D4FF]' : 'text-slate-500'}>
                  {wakeLockActive ? 'WAKE LOCK: ON' : 'WAKE LOCK: AUTO'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 text-slate-400" />
                <select
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="rounded border border-white/[0.12] bg-black/60 px-2 py-0.5 font-mono text-[11px] text-slate-200 focus:border-[#00D4FF] focus:outline-none"
                >
                  {LIVE_VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVadEnabled((v) => !v)}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    vadEnabled
                      ? 'border-[#00F090]/50 bg-[#00F090]/10 text-[#00F090]'
                      : 'border-white/[0.12] text-slate-400 hover:text-white'
                  }`}
                >
                  {vadEnabled ? (vadSpeaking ? 'VAD: ACTIVE' : 'VAD: ON') : 'VAD: OFF'}
                </button>
                <button
                  type="button"
                  onClick={onTriggerInitialCall}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#00F090] hover:underline"
                >
                  <Zap className="h-3 w-3" />
                  <span>Scan</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTracker}
                  className="font-mono text-[10px] font-semibold text-[#00D4FF] hover:underline"
                >
                  Accuracy
                </button>
              </div>
            </div>
          </div>

          {/* Live Transcript & Emitted Vision/Voice Signal Cards */}
          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {signals.map((sig) => {
              const isBuy = sig.direction === 'BUY';
              const isSell = sig.direction === 'SELL';
              const frameClass = isBuy
                ? 'border-[#00F090]/55 bg-[#00F090]/10'
                : isSell
                ? 'border-[#FF2A4D]/55 bg-[#FF2A4D]/10'
                : 'border-[#FFB800]/50 bg-[#FFB800]/10';
              const accentText = isBuy
                ? 'text-[#00F090]'
                : isSell
                ? 'text-[#FF5A78]'
                : 'text-[#FFD36B]';

              return (
                <div key={sig.id} className={`rounded-xl border p-3.5 space-y-2 ${frameClass}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {isBuy ? (
                        <TrendingUp className={`h-4 w-4 ${accentText}`} />
                      ) : isSell ? (
                        <TrendingDown className={`h-4 w-4 ${accentText}`} />
                      ) : (
                        <Zap className={`h-4 w-4 ${accentText}`} />
                      )}
                      <span className={`font-display text-xs font-extrabold ${accentText}`}>
                        {sig.direction} {sig.symbol} · {sig.timeframe}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-white">
                      {sig.confidencePct}% · {sig.source === 'SCREEN_VISION' ? 'VISION' : 'VOICE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-relaxed">{sig.rationale}</p>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] text-slate-300">
                    <div className="rounded bg-black/45 px-2 py-1">
                      <span className="block text-[9px] text-slate-500">ENTRY</span>
                      <span className="truncate block">{sig.entryNote}</span>
                    </div>
                    <div className="rounded bg-black/45 px-2 py-1">
                      <span className="block text-[9px] text-slate-500">STOP</span>
                      <span className="truncate block">{sig.stopLossNote}</span>
                    </div>
                    <div className="rounded bg-black/45 px-2 py-1">
                      <span className="block text-[9px] text-slate-500">TARGET</span>
                      <span className="truncate block">{sig.takeProfitNote}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    {onLogSignalCall && sig.direction !== 'HOLD' && (
                      <button
                        type="button"
                        onClick={() => {
                          onLogSignalCall(sig);
                          appendMessage('system', `Logged ${sig.direction} ${sig.symbol} to Accuracy Tracker.`);
                        }}
                        className="flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-white hover:bg-white/20"
                      >
                        Log Call
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const ok = publishPublicAlert({
                          id: sig.id,
                          kind: 'SIGNAL',
                          symbol: sig.symbol,
                          timeframe: sig.timeframe,
                          direction: sig.direction,
                          confidencePct: sig.confidencePct,
                          text: `${sig.direction} ${sig.symbol} ${sig.timeframe} (${sig.confidencePct}%): ${sig.rationale}`,
                        });
                        appendMessage(
                          'system',
                          ok
                            ? `Shared ${sig.symbol} signal to Public Channel.`
                            : 'Public channel reconnecting — try again in a moment.'
                        );
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#7CE8FF] hover:bg-[#00D4FF]/20"
                    >
                      <Share2 className="h-3 w-3" />
                      <span>Post Public</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {messages.length === 0 && signals.length === 0 ? (
              <div className="space-y-3 py-2">
                <p className="text-xs leading-relaxed text-slate-300">
                  Your private session is isolated from all other users. Start Live Voice, share your PC screen or mobile camera, and Jarvis will coach your actions and emit Buy/Sell/Hold signals.
                </p>
                <div className="space-y-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendTextPrompt(q)}
                      className="block w-full rounded-lg border border-white/[0.09] bg-black/40 px-3 py-2 text-left text-xs text-slate-300 hover:border-[#00D4FF]/50 hover:text-white transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-6 border-[#00D4FF]/35 bg-[#00D4FF]/10 text-white'
                      : m.role === 'jarvis'
                      ? 'mr-4 border-[#00F090]/30 bg-[#00F090]/[0.07] text-slate-100'
                      : 'border-white/[0.08] bg-white/[0.03] text-slate-400 font-mono text-[11px]'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-mono text-slate-500">
                    <span>
                      {m.role === 'user' ? 'YOU (PRIVATE)' : m.role === 'jarvis' ? 'JARVIS' : 'SYSTEM'}
                    </span>
                    <span className="tabular-nums">
                      {new Date(m.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap">{m.text}</p>
                </div>
              ))
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Text Prompt Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendTextPrompt(typedInput);
            }}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-black/45 px-4 py-3"
          >
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              placeholder="Ask privately or reference your screen..."
              className="flex-1 rounded-lg border border-white/[0.12] bg-black/65 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!typedInput.trim()}
              className="inline-flex items-center justify-center rounded-lg bg-[#00D4FF] p-2 text-[#040508] hover:brightness-110 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </>
      )}
    </div>
  );
};
