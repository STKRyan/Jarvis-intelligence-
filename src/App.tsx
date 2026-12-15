import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMarketStream } from './hooks/useMarketStream';
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  Brain,
  CandlestickChart as ChartIcon,
  Code2,
  Crown,
  FileSearch,
  Gamepad2,
  Globe,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquare,
  RefreshCw,
  Shield,
  Timer,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  AnomalyAlert,
  BotConfig,
  CalloutPreferences,
  Candle,
  ChatMessage,
  CoinbaseFlowSnapshot,
  FeedSource,
  UserPreferenceProfile,
  Holding,
  JarvisBackupPayload,
  MarketInterval,
  MarketPrice,
  OrderBookLevel,
  OrderBookMetrics,
  PaperTrade,
  PlayByPlayEvent,
  PredictionMarketRow,
  PriceAlert,
  SkipDecisionLog,
  StrategyTag,
  ThreeBrainAuditResult,
  TRACKED_MARKETS,
  VaultSecurityConfig,
  VoiceLogEntry,
} from './types/jarvis';
import {
  analyzeKingsFiveCandles,
  analyzeOrderBook,
  computePerformanceMetrics,
  computeTechnicalMetrics,
  detectAnomalies,
  evaluateConsensusNoMajority,
  formatCountdown,
  formatPriceRaw,
  formatUsd,
  generateSimulatedBook,
  generateSimulatedCandles,
  generateSimulatedReplayPrices,
  getRoundCountdown,
} from './lib/marketEngine';
import {
  buildBackupPayload,
  DEFAULT_ALERTS,
  DEFAULT_BOT_CONFIG,
  DEFAULT_CALLOUT_PREFS,
  DEFAULT_HOLDINGS,
  DEFAULT_VAULT_CONFIG,
  loadJson,
  saveJson,
  STORAGE_KEYS,
} from './lib/storage';
import {
  enqueueJarvisSpeech,
  getLastSpoken,
  getVoiceStatus,
  JarvisDeliveryTone,
  JarvisVoiceName,
  stopJarvisSpeech,
  subscribeVoiceStatus,
  unlockAudioAutoplay,
  VoicePlaybackStatus,
} from './lib/voice';
import { calculateProfitOnlyAllocation } from './lib/profitBankroll';
import { CandlestickChart } from './components/CandlestickChart';
import { OrderBookPanel } from './components/OrderBookPanel';
import { VaultLockScreen, VaultSettingsModal } from './components/VaultLockScreen';
import { PortfolioView } from './components/PortfolioView';
import { AlertsView } from './components/AlertsView';
import { BotView } from './components/BotView';
import { CouncilView } from './components/CouncilView';
import { ArchitectView } from './components/ArchitectView';
import { KingsFiveCandleView } from './components/KingsFiveCandleView';
import { AskJarvisView } from './components/AskJarvisView';
import { ExpertReviewView } from './components/ExpertReviewView';
import {
  buildPrioritySignals,
  PriorityCallSpotlight,
} from './components/PriorityCallSpotlight';
import { MultiMarketScanner, ScannedMarketRow } from './components/MultiMarketScanner';
import { PredictionMarketsView } from './components/PredictionMarketsView';
import { LiveTraderArena } from './components/LiveTraderArena';
import { ShowcaseWebsite } from './components/ShowcaseWebsite';
import { KnowledgeBibleView } from './components/KnowledgeBibleView';
import {
  BibleLesson,
  createLessonFromTrade,
  loadBibleLessons,
  saveBibleLessons,
} from './lib/knowledgeBible';

import EMBLEM_IMG from './assets/images/jarvis_core_emblem_1797068064802.jpg';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'arena', label: 'Live Trader Arena', icon: Gamepad2 },
  { id: 'live5m', label: '5-Min Markets', icon: Timer },
  { id: 'live15m', label: '15-Min Markets', icon: Timer },
  { id: 'terminal', label: 'Live Terminal', icon: ChartIcon },
  { id: 'kings5c', label: "King's 5 Candle Method", icon: Crown },
  { id: 'council', label: '6-Brain Courtroom', icon: Brain },
  { id: 'bible', label: 'Knowledge Bible', icon: BookOpen },
  { id: 'bot', label: 'Paper Bot', icon: Bot },
  { id: 'chat', label: 'Ask Jarvis', icon: MessageSquare },
  { id: 'portfolio', label: 'Portfolio', icon: Wallet },
  { id: 'alerts', label: 'Alerts & Voice', icon: Bell },
  { id: 'review', label: 'Expert Review', icon: FileSearch },
  { id: 'architect', label: 'Architect', icon: Code2 },
];

const FEED_LABEL_MAP: Record<FeedSource, string> = {
  binance: 'Live Binance',
  'binance-us': 'Live Binance US',
  kraken: 'Live Kraken',
  coingecko: 'Live CoinGecko',
  'simulated-replay': 'Replay (Exchange Unreachable)',
  loading: 'Connecting...',
};

interface ToastItem {
  id: string;
  text: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
}

export default function App() {
  const marketStream = useMarketStream();
  const [showWebsite, setShowWebsite] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Market state — BTC prioritized #1; strictly separated 5m & 15m systems
  const [activeSymbol, setActiveSymbol] = useState('BTC');
  const [timeframe, setTimeframe] = useState<MarketInterval>('5m');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [prices, setPrices] = useState<Record<string, MarketPrice>>({});
  useEffect(() => {
    const updates = marketStream.prices;
    if (Object.keys(updates).length === 0) return;
    setPrices((current) => ({ ...current, ...updates }));
    setPriceSource('binance');
    setLastUpdated(marketStream.lastMessageAt ?? Date.now());
  }, [marketStream.prices, marketStream.lastMessageAt]);
  const [candles5m, setCandles5m] = useState<Candle[]>([]);
  const [candles15m, setCandles15m] = useState<Candle[]>([]);
  const [bids, setBids] = useState<OrderBookLevel[]>([]);
  const [asks, setAsks] = useState<OrderBookLevel[]>([]);
  const [bookMetrics, setBookMetrics] = useState<OrderBookMetrics | null>(null);
  const [coinbaseFlow, setCoinbaseFlow] = useState<CoinbaseFlowSnapshot | null>(null);
  const [bibleLessons, setBibleLessons] = useState<BibleLesson[]>(() => loadBibleLessons());
  const [priceSource, setPriceSource] = useState<FeedSource>('loading');
  const [secondarySource, setSecondarySource] = useState<string | null>(null);
  const [chartSource, setChartSource] = useState<FeedSource>('loading');
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [anomalies, setAnomalies] = useState<AnomalyAlert[]>([]);

  // Persisted user data — separate 5m and 15m paper ledgers
  const [holdings, setHoldings] = useState<Holding[]>(() =>
    loadJson(STORAGE_KEYS.holdings, DEFAULT_HOLDINGS)
  );
  const [alerts, setAlerts] = useState<PriceAlert[]>(() =>
    loadJson(STORAGE_KEYS.alerts, DEFAULT_ALERTS)
  );
  const [botConfig, setBotConfig] = useState<BotConfig>(() =>
    loadJson(STORAGE_KEYS.botConfig, DEFAULT_BOT_CONFIG)
  );
  const [arenaPrefs, setArenaPrefs] = useState<UserPreferenceProfile>(() => ({
    riskTier: 'SAFE',
    allowedAssets: TRACKED_MARKETS.map((market) => market.symbol),
    allowedStrategies: ['SNIPE', 'SCALP', 'FLIP'],
    allowedTimeframes: ['5m', '15m'],
    minConfidencePct: 70,
    minTargetPct: 1,
    maxStopPct: 1,
    minRiskReward: 1.5,
    minCompositeScore: 70,
    autoExecuteLoop: false,
    loopIntervalSec: 30,
    eventOverlaysEnabled: true,
  }));
  const [arenaVaultUsd, setArenaVaultUsd] = useState(0);
  const [trades5m, setTrades5m] = useState<PaperTrade[]>(() =>
    loadJson(STORAGE_KEYS.trades5m, [])
  );
  const [trades15m, setTrades15m] = useState<PaperTrade[]>(() =>
    loadJson(STORAGE_KEYS.trades15m, [])
  );
  const [skips5m, setSkips5m] = useState<SkipDecisionLog[]>(() =>
    loadJson(STORAGE_KEYS.skips5m, [])
  );
  const [skips15m, setSkips15m] = useState<SkipDecisionLog[]>(() =>
    loadJson(STORAGE_KEYS.skips15m, [])
  );
  const [cash5m, setCash5m] = useState<number>(() =>
    loadJson(STORAGE_KEYS.cash5m, DEFAULT_BOT_CONFIG.startingBankrollUsd)
  );
  const [cash15m, setCash15m] = useState<number>(() =>
    loadJson(STORAGE_KEYS.cash15m, DEFAULT_BOT_CONFIG.startingBankrollUsd)
  );
  const [ledgerInstallationId, setLedgerInstallationId] = useState<string | null>(null);
  const [ledgerSyncReady, setLedgerSyncReady] = useState(false);
  const [bestWinStreak, setBestWinStreak] = useState<number>(() =>
    loadJson(STORAGE_KEYS.streak, 0)
  );
  const [bestBankrollUsd, setBestBankrollUsd] = useState<number>(() =>
    loadJson(STORAGE_KEYS.bestBankroll, DEFAULT_BOT_CONFIG.startingBankrollUsd)
  );
  const [historicalVotesCount, setHistoricalVotesCount] = useState<number>(() =>
    loadJson(STORAGE_KEYS.historicalVotes, 143261)
  );
  const [vaultConfig, setVaultConfig] = useState<VaultSecurityConfig>(() =>
    loadJson(STORAGE_KEYS.vault, DEFAULT_VAULT_CONFIG)
  );
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const saved = loadJson<VaultSecurityConfig>(STORAGE_KEYS.vault, DEFAULT_VAULT_CONFIG);
    return saved.enabled && Boolean(saved.pinHash || saved.credentialId);
  });
  const [vaultModalOpen, setVaultModalOpen] = useState(false);

  // Voice & notifications (neural TTS defaults ON with persistent autoplay unlock)
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() =>
    loadJson(STORAGE_KEYS.voiceEnabled, true)
  );
  const [neuralVoice, setNeuralVoice] = useState<boolean>(() =>
    loadJson(STORAGE_KEYS.neuralVoice, true)
  );
  const [voiceName, setVoiceName] = useState<JarvisVoiceName>(() =>
    loadJson<JarvisVoiceName>(STORAGE_KEYS.voiceName, 'Charon')
  );
  const [voiceTone, setVoiceTone] = useState<JarvisDeliveryTone>(() =>
    loadJson<JarvisDeliveryTone>(STORAGE_KEYS.voiceTone, 'studio-calm')
  );
  const [strictNeuralOnly, setStrictNeuralOnly] = useState<boolean>(() =>
    loadJson(STORAGE_KEYS.strictNeuralOnly, true)
  );
  const [calloutPrefs, setCalloutPrefs] = useState<CalloutPreferences>(() =>
    loadJson<CalloutPreferences>(STORAGE_KEYS.calloutPrefs, DEFAULT_CALLOUT_PREFS)
  );
  const [playByPlay, setPlayByPlay] = useState<PlayByPlayEvent[]>(() =>
    loadJson<PlayByPlayEvent[]>(STORAGE_KEYS.playByPlay, [])
  );
  const [pred5m, setPred5m] = useState<PredictionMarketRow[]>([]);
  const [pred15m, setPred15m] = useState<PredictionMarketRow[]>([]);
  const [predLoading, setPredLoading] = useState(false);
  const [scan5m, setScan5m] = useState<ScannedMarketRow[]>([]);
  const [scan15m, setScan15m] = useState<ScannedMarketRow[]>([]);
  const [voiceStatus, setVoiceStatus] = useState<VoicePlaybackStatus>(() => getVoiceStatus());
  const [autoBestMarket, setAutoBestMarket] = useState<boolean>(() =>
    loadJson(STORAGE_KEYS.autoBestMarket, true)
  );
  const [scannedMarkets, setScannedMarkets] = useState<ScannedMarketRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [voiceLog, setVoiceLog] = useState<VoiceLogEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // 3-Brain AI Audit & Ask Jarvis Chat state
  const [auditResult, setAuditResult] = useState<ThreeBrainAuditResult | null>(null);
  const [councilLoading, setCouncilLoading] = useState(false);
  const [councilError, setCouncilError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const announcedIdsRef = useRef<Set<string>>(new Set());
  const lastTopScanKeyRef = useRef<string>('');
  const lastBtcOddsRef = useRef<Record<string, number>>({});

  // Persist state
  useEffect(() => saveJson(STORAGE_KEYS.holdings, holdings), [holdings]);
  useEffect(() => saveJson(STORAGE_KEYS.alerts, alerts), [alerts]);
  useEffect(() => saveJson(STORAGE_KEYS.botConfig, botConfig), [botConfig]);
  useEffect(() => saveJson(STORAGE_KEYS.trades5m, trades5m), [trades5m]);
  useEffect(() => saveJson(STORAGE_KEYS.trades15m, trades15m), [trades15m]);
  useEffect(() => saveJson(STORAGE_KEYS.skips5m, skips5m), [skips5m]);
  useEffect(() => saveJson(STORAGE_KEYS.skips15m, skips15m), [skips15m]);
  useEffect(() => saveJson(STORAGE_KEYS.cash5m, cash5m), [cash5m]);
  useEffect(() => saveJson(STORAGE_KEYS.cash15m, cash15m), [cash15m]);

  // Restore/merge the browser's paper ledger with its PostgreSQL-backed copy.
  useEffect(() => {
    let installationId = localStorage.getItem('jarvis_paper_ledger_installation_v1');
    if (!installationId) {
      installationId = crypto.randomUUID();
      localStorage.setItem('jarvis_paper_ledger_installation_v1', installationId);
    }
    setLedgerInstallationId(installationId);
  }, []);

  useEffect(() => {
    if (!ledgerInstallationId) return;
    let cancelled = false;
    void fetch(`/api/paper-ledger/${ledgerInstallationId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Ledger restore HTTP ${response.status}`);
        return response.json();
      })
      .then((payload: { snapshot?: { trades5m?: PaperTrade[]; trades15m?: PaperTrade[]; cash5m?: number; cash15m?: number } | null }) => {
        if (cancelled || !payload.snapshot) return;
        const snapshot = payload.snapshot;
        const mergeTrades = (local: PaperTrade[], remote: PaperTrade[]) => {
          const byId = new Map<string, PaperTrade>();
          for (const trade of [...remote, ...local]) byId.set(trade.id, trade);
          return [...byId.values()].sort((a, b) => b.openedAt - a.openedAt);
        };
        setTrades5m((local) => mergeTrades(local, Array.isArray(snapshot.trades5m) ? snapshot.trades5m : []));
        setTrades15m((local) => mergeTrades(local, Array.isArray(snapshot.trades15m) ? snapshot.trades15m : []));
        setCash5m((local) => trades5m.length === 0 && Number.isFinite(snapshot.cash5m) ? Number(snapshot.cash5m) : local);
        setCash15m((local) => trades15m.length === 0 && Number.isFinite(snapshot.cash15m) ? Number(snapshot.cash15m) : local);
      })
      .catch((error) => console.warn('[paper-ledger] Restore unavailable; retaining local backup.', error))
      .finally(() => { if (!cancelled) setLedgerSyncReady(true); });
    return () => { cancelled = true; };
  }, [ledgerInstallationId]);

  // Keep PostgreSQL current while retaining localStorage as an offline recovery copy.
  useEffect(() => {
    if (!ledgerSyncReady || !ledgerInstallationId) return;
    const controller = new AbortController();
    void fetch(`/api/paper-ledger/${ledgerInstallationId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trades5m: trades5m.slice(0, 1000),
        trades15m: trades15m.slice(0, 1000),
        cash5m,
        cash15m,
      }),
      signal: controller.signal,
    }).catch((error) => {
      if (error instanceof Error && error.name !== 'AbortError') {
        console.warn('[paper-ledger] Server sync unavailable; local backup remains active.', error);
      }
    });
    return () => controller.abort();
  }, [ledgerSyncReady, ledgerInstallationId, trades5m, trades15m, cash5m, cash15m]);
  useEffect(() => saveJson(STORAGE_KEYS.streak, bestWinStreak), [bestWinStreak]);
  useEffect(() => saveJson(STORAGE_KEYS.bestBankroll, bestBankrollUsd), [bestBankrollUsd]);
  useEffect(() => saveJson(STORAGE_KEYS.historicalVotes, historicalVotesCount), [historicalVotesCount]);
  useEffect(() => saveJson(STORAGE_KEYS.vault, vaultConfig), [vaultConfig]);
  useEffect(() => saveJson(STORAGE_KEYS.voiceEnabled, voiceEnabled), [voiceEnabled]);
  useEffect(() => saveJson(STORAGE_KEYS.neuralVoice, neuralVoice), [neuralVoice]);
  useEffect(() => saveJson(STORAGE_KEYS.voiceName, voiceName), [voiceName]);
  useEffect(() => saveJson(STORAGE_KEYS.voiceTone, voiceTone), [voiceTone]);
  useEffect(() => saveJson(STORAGE_KEYS.strictNeuralOnly, strictNeuralOnly), [strictNeuralOnly]);
  useEffect(() => saveJson(STORAGE_KEYS.calloutPrefs, calloutPrefs), [calloutPrefs]);
  useEffect(() => saveJson(STORAGE_KEYS.playByPlay, playByPlay.slice(0, 60)), [playByPlay]);
  useEffect(() => saveJson(STORAGE_KEYS.autoBestMarket, autoBestMarket), [autoBestMarket]);
  useEffect(() => saveBibleLessons(bibleLessons), [bibleLessons]);

  useEffect(() => {
    const unsub = subscribeVoiceStatus(setVoiceStatus);
    return () => {
      unsub();
    };
  }, []);

  // Unlock browser audio autoplay automatically on first user gesture so voice stays active
  useEffect(() => {
    const unlock = () => {
      unlockAudioAutoplay();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // 1-second wall-clock ticker for true independent 5m & 15m round timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const timer5m = useMemo(() => getRoundCountdown('5m', nowMs), [nowMs]);
  const timer15m = useMemo(() => getRoundCountdown('15m', nowMs), [nowMs]);

  const activeCandles = timeframe === '15m' ? candles15m : candles5m;
  const activeServerAnalysis = marketStream.snapshots[activeSymbol]?.timeframes[timeframe === '15m' ? '15m' : '5m']?.analysis;
  const activeTrades = timeframe === '15m' ? trades15m : trades5m;
  const activeSkips = timeframe === '15m' ? skips15m : skips5m;
  const activeCash = timeframe === '15m' ? cash15m : cash5m;
  const setActiveTrades = timeframe === '15m' ? setTrades15m : setTrades5m;
  const setActiveSkips = timeframe === '15m' ? setSkips15m : setSkips5m;
  const setActiveCash = timeframe === '15m' ? setCash15m : setCash5m;

  const pushToast = useCallback(
    (text: string, severity: ToastItem['severity'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [{ id, text, severity }, ...prev].slice(0, 3));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6500);
    },
    []
  );

  const recordPlay = useCallback(
    (ev: Omit<PlayByPlayEvent, 'id' | 'timestamp'>) => {
      setPlayByPlay((prev) =>
        [{ id: `pbp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now(), ...ev }, ...prev].slice(0, 60)
      );
    },
    []
  );

  const announce = useCallback(
    (
      text: string,
      severity: 'info' | 'warning' | 'critical' | 'success' = 'info',
      forceSpeak = false,
      dedupeKey?: string,
      cooldownMs?: number
    ) => {
      setVoiceLog((prev) =>
        [{ id: `vl-${Date.now()}-${Math.random()}`, text, severity, timestamp: Date.now() }, ...prev].slice(0, 50)
      );
      pushToast(text, severity);

      // Fire background desktop notification when tab is hidden & user opted in
      if (
        calloutPrefs.desktopNotifications &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        (document.hidden || severity === 'critical')
      ) {
        try {
          new Notification('Jarvis Enterprises', { body: text });
        } catch {
          // Ignore browser restrictions
        }
      }

      const allowSmall = calloutPrefs.smallUpdates || severity === 'critical' || severity === 'success' || forceSpeak;
      if ((voiceEnabled && allowSmall) || forceSpeak) {
        enqueueJarvisSpeech(text, {
          useNeuralVoice: neuralVoice,
          strictNeuralOnly,
          voiceName,
          tone: voiceTone,
          severity,
          dedupeKey,
          cooldownMs,
          bypassCooldown: forceSpeak,
        });
      }
    },
    [voiceEnabled, neuralVoice, strictNeuralOnly, voiceName, voiceTone, calloutPrefs, pushToast]
  );

  // ---------- Fetch Live Prices (7 markets, cross-source disagreement check) ----------
  const fetchPrices = useCallback(async () => {
    const syms = TRACKED_MARKETS.map((m) => m.symbol).join(',');
    try {
      const res = await fetch(`/api/market/prices?symbols=${encodeURIComponent(syms)}`);
      const data = (await res.json()) as {
        source: FeedSource;
        secondarySource?: string | null;
        prices?: Record<string, MarketPrice>;
      };
      if (res.ok && data.prices && Object.keys(data.prices).length > 0) {
        setPrices(data.prices);
        setPriceSource(data.source);
        setSecondarySource(data.secondarySource ?? null);
        setLastUpdated(Date.now());
        return data.prices;
      }
    } catch {
      // Fall back to labeled replay
    }
    const replay = generateSimulatedReplayPrices();
    setPrices((prev) =>
      Object.keys(prev).length > 0 && priceSource !== 'simulated-replay' ? prev : replay
    );
    setPriceSource('simulated-replay');
    setSecondarySource(null);
    setLastUpdated(Date.now());
    return replay;
  }, [priceSource]);

  // ---------- Fetch SEPARATE 5m & 15m Candles + Order Book ----------
  const fetchMarketData = useCallback(
    async (symbol: string) => {
      const canonical = marketStream.snapshots[symbol];
      if (canonical) {
        const next5 = canonical.timeframes['5m']?.candles ?? [];
        const next15 = canonical.timeframes['15m']?.candles ?? [];
        if (next5.length >= 15) setCandles5m(next5);
        if (next15.length >= 15) setCandles15m(next15);
        setChartSource('binance');
        setPriceSource('binance');
        setLastUpdated(canonical.timestamp);
        const exchange = canonical.exchange as Record<string, any>;
        const rawBids = Array.isArray(exchange.top5_bid_levels)
          ? exchange.top5_bid_levels.map((level: any) => [Number(level.price), Number(level.size)] as [number, number])
          : [];
        const rawAsks = Array.isArray(exchange.top5_ask_levels)
          ? exchange.top5_ask_levels.map((level: any) => [Number(level.price), Number(level.size)] as [number, number])
          : [];
        if (rawBids.length && rawAsks.length) {
          const parsedBook = analyzeOrderBook(rawBids, rawAsks);
          setBids(parsedBook.bids);
          setAsks(parsedBook.asks);
          setBookMetrics(parsedBook.metrics);
          setAnomalies(detectAnomalies(symbol, next5, parsedBook.metrics, prices[symbol]));
        }
        return;
      }

      const pair = `${symbol}USDT`;
      let next5: Candle[] = [];
      let next15: Candle[] = [];
      let nextSource: FeedSource = 'simulated-replay';
      let rawBids: Array<[number, number]> = [];
      let rawAsks: Array<[number, number]> = [];

      try {
        const [k5Res, k15Res, dRes] = await Promise.all([
          fetch(`/api/market/klines?symbol=${encodeURIComponent(pair)}&interval=5m&limit=80`),
          fetch(`/api/market/klines?symbol=${encodeURIComponent(pair)}&interval=15m&limit=80`),
          fetch(`/api/market/depth?symbol=${encodeURIComponent(pair)}&limit=20`),
        ]);
        if (k5Res.ok) {
          const k5 = (await k5Res.json()) as { source: FeedSource; candles?: Candle[] };
          if (Array.isArray(k5.candles) && k5.candles.length >= 15) {
            next5 = k5.candles;
            nextSource = k5.source;
          }
        }
        if (k15Res.ok) {
          const k15 = (await k15Res.json()) as { candles?: Candle[] };
          if (Array.isArray(k15.candles) && k15.candles.length >= 15) {
            next15 = k15.candles;
          }
        }
        if (dRes.ok) {
          const d = (await dRes.json()) as {
            bids?: Array<[number, number]>;
            asks?: Array<[number, number]>;
          };
          if (Array.isArray(d.bids) && d.bids.length > 0) {
            rawBids = d.bids;
            rawAsks = d.asks ?? [];
          }
        }
      } catch {
        // Use labeled fallback below
      }

      if (next5.length < 15) {
        next5 = generateSimulatedCandles(symbol, '5m', 80);
        nextSource = 'simulated-replay';
      }
      if (next15.length < 15) {
        next15 = generateSimulatedCandles(symbol, '15m', 80);
      }
      if (rawBids.length === 0) {
        const mid = next5[next5.length - 1]?.close ?? 100;
        const simBook = generateSimulatedBook(mid);
        rawBids = simBook.bids;
        rawAsks = simBook.asks;
      }

      const parsedBook = analyzeOrderBook(rawBids, rawAsks);
      setCandles5m(next5);
      setCandles15m(next15);
      setChartSource(nextSource);
      setBids(parsedBook.bids);
      setAsks(parsedBook.asks);
      setBookMetrics(parsedBook.metrics);
      setLastUpdated(Date.now());

      const detected = detectAnomalies(symbol, next5, parsedBook.metrics, prices[symbol]);
      setAnomalies(detected);

      for (const a of detected) {
        if (a.severity === 'critical' && !announcedIdsRef.current.has(a.id)) {
          announcedIdsRef.current.add(a.id);
          announce(`${a.symbol} critical event. ${a.title}.`, 'critical');
        }
      }
    },
    [announce, prices, marketStream.snapshots]
  );

  // ---------- Parallel 7-Market Best-Setup Scanner ----------
  const fetchMarketScan = useCallback(
    async (tf: MarketInterval) => {
      setScanning(true);
      try {
        const res = await fetch(`/api/market/scan?interval=${encodeURIComponent(tf)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { markets?: ScannedMarketRow[] };
        if (Array.isArray(data.markets) && data.markets.length > 0) {
          setScannedMarkets(data.markets);
          if (tf === '15m') setScan15m(data.markets);
          else setScan5m(data.markets);
          const best = data.markets.find((m) => m.call === 'BUY' || m.call === 'SELL');
          if (best) {
            const topKey = `${tf}:${best.symbol}:${best.call}`;
            if (lastTopScanKeyRef.current !== topKey) {
              lastTopScanKeyRef.current = topKey;
              if (autoBestMarket) {
                setActiveSymbol(best.symbol);
              }
              if (calloutPrefs.bigPriorityOnly || best.symbol === 'BTC') {
                announce(
                  `Scanner update. Strongest ${tf} setup is ${best.symbol} ${best.call}, score ${best.score} out of 100. ${best.reason}`,
                  'success',
                  false,
                  `scan-top-${topKey}`,
                  120_000
                );
              }
            }
          }
        }
      } catch {
        // Keep last good scan quietly
      } finally {
        setScanning(false);
      }
    },
    [autoBestMarket, calloutPrefs.bigPriorityOnly, announce]
  );

  // ---------- Live Polymarket (5m & 15m) + Kalshi (15m) Polling ----------
  const fetchPredictionLive = useCallback(
    async (tf: MarketInterval) => {
      setPredLoading(true);
      try {
        const res = await fetch(`/api/prediction/live?interval=${encodeURIComponent(tf)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { markets?: PredictionMarketRow[] };
        if (Array.isArray(data.markets)) {
          if (tf === '15m') setPred15m(data.markets);
          else setPred5m(data.markets);

          // Notify on sharp BTC odds shifts (≥ 10 pts) when enabled
          const btcRow = data.markets.find((m) => m.symbol === 'BTC');
          const upPct = btcRow?.polymarket?.upPct;
          if (typeof upPct === 'number') {
            const prev = lastBtcOddsRef.current[tf];
            if (prev !== undefined && Math.abs(upPct - prev) >= 10) {
              recordPlay({
                symbol: 'BTC',
                timeframe: tf,
                tag: 'ODDS',
                headline: `BTC ${tf} Polymarket shifted to ${upPct.toFixed(1)}% UP`,
                detail: `Moved ${upPct > prev ? '+' : ''}${(upPct - prev).toFixed(1)} pts from ${prev.toFixed(1)}%.`,
              });
              if (calloutPrefs.oddsShiftAlerts && calloutPrefs.btcPriorityAlerts) {
                announce(
                  `Bitcoin ${tf} odds shifted to ${Math.round(upPct)} percent UP on Polymarket.`,
                  'info',
                  false,
                  `poly-shift-${tf}-${Math.round(upPct / 10)}`,
                  90_000
                );
              }
            }
            lastBtcOddsRef.current[tf] = upPct;
          }
        }
      } catch {
        // Keep last good odds silently
      } finally {
        setPredLoading(false);
      }
    },
    [calloutPrefs.oddsShiftAlerts, calloutPrefs.btcPriorityAlerts, recordPlay, announce]
  );

  // ---------- Live Independent Coinbase Exchange Tape + Wall Persistence ----------
  const fetchCoinbaseFlow = useCallback(async (sym: string) => {
    try {
      const res = await fetch(`/api/market/coinbase?symbol=${encodeURIComponent(sym)}`);
      if (!res.ok) return;
      const data = (await res.json()) as CoinbaseFlowSnapshot;
      setCoinbaseFlow(data);
    } catch {
      // Keep last reading silently; brain abstains honestly if unavailable
    }
  }, []);

  // One canonical WebSocket snapshot updates both chart timeframes and order-flow context.
  useEffect(() => {
    const snapshot = marketStream.snapshots[activeSymbol];
    if (!snapshot) return;
    const five = snapshot.timeframes['5m']?.candles ?? [];
    const fifteen = snapshot.timeframes['15m']?.candles ?? [];
    if (five.length >= 2) setCandles5m(five);
    if (fifteen.length >= 2) setCandles15m(fifteen);
    setChartSource('binance');
    setPriceSource('binance');
    setLastUpdated(snapshot.timestamp);

    const exchange = snapshot.exchange as Record<string, any>;
    const rawBids = Array.isArray(exchange.top5_bid_levels)
      ? exchange.top5_bid_levels.map((level: any) => [Number(level.price), Number(level.size)] as [number, number])
      : [];
    const rawAsks = Array.isArray(exchange.top5_ask_levels)
      ? exchange.top5_ask_levels.map((level: any) => [Number(level.price), Number(level.size)] as [number, number])
      : [];
    if (rawBids.length && rawAsks.length) {
      const parsed = analyzeOrderBook(rawBids, rawAsks);
      setBids(parsed.bids);
      setAsks(parsed.asks);
      setBookMetrics(parsed.metrics);
      setAnomalies(detectAnomalies(activeSymbol, five, parsed.metrics, prices[activeSymbol]));
    }

    const cb = snapshot.coinbase as Record<string, any>;
    const buy = Number(cb.buy_notional ?? 0);
    const sell = Number(cb.sell_notional ?? 0);
    const total = buy + sell;
    setCoinbaseFlow({
      available: Boolean(cb.available),
      symbol: activeSymbol,
      product: typeof cb.product === 'string' ? cb.product : undefined,
      timestamp: snapshot.timestamp,
      freshnessSec: Number.isFinite(Number(cb.trade_age)) ? Number(cb.trade_age) : undefined,
      bestBid: Number.isFinite(Number(cb.bid)) ? Number(cb.bid) : undefined,
      bestAsk: Number.isFinite(Number(cb.ask)) ? Number(cb.ask) : undefined,
      spreadBps: Number.isFinite(Number(cb.spread_pct)) ? Number(cb.spread_pct) * 100 : undefined,
      takerBuyUsd: buy,
      takerSellUsd: sell,
      tradeBuyPct: total > 0 ? (buy / total) * 100 : undefined,
      top3BidUsd: Number.isFinite(Number(cb.top3_bid_depth_usd)) ? Number(cb.top3_bid_depth_usd) : undefined,
      top3AskUsd: Number.isFinite(Number(cb.top3_ask_depth_usd)) ? Number(cb.top3_ask_depth_usd) : undefined,
      top3Imbalance: Number.isFinite(Number(cb.top3_imbalance)) ? Number(cb.top3_imbalance) : undefined,
      flowSupportsWall: cb.persistent_book_side === 'UP' ? 'BID_CONFIRMED'
        : cb.persistent_book_side === 'DOWN' ? 'ASK_CONFIRMED' : 'UNCONFIRMED',
      reason: typeof cb.reason === 'string' ? cb.reason : undefined,
    });
  }, [marketStream.snapshots, activeSymbol, prices]);

  const handleRefreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchPrices(),
        fetchMarketData(activeSymbol),
        fetchCoinbaseFlow(activeSymbol),
        fetchMarketScan('5m'),
        fetchMarketScan('15m'),
        fetchPredictionLive('5m'),
        fetchPredictionLive('15m'),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchPrices, fetchMarketData, fetchCoinbaseFlow, fetchMarketScan, fetchPredictionLive, activeSymbol]);

  // CoinGecko REST snapshots are the primary spot-price feed; refresh periodically without a WebSocket dependency.
  useEffect(() => {
    void fetchPrices();
    const id = window.setInterval(() => void fetchPrices(), 30_000);
    return () => window.clearInterval(id);
  }, [fetchPrices]);

  useEffect(() => {
    void fetchMarketData(activeSymbol);
    const id = window.setInterval(() => void fetchMarketData(activeSymbol), 10_000);
    return () => window.clearInterval(id);
  }, [activeSymbol, fetchMarketData]);

  useEffect(() => {
    void fetchMarketScan('5m');
    void fetchMarketScan('15m');
    const id = window.setInterval(() => {
      void fetchMarketScan(timeframe);
    }, 12_000);
    return () => window.clearInterval(id);
  }, [timeframe, fetchMarketScan]);

  useEffect(() => {
    void fetchPredictionLive('5m');
    void fetchPredictionLive('15m');
    const id = window.setInterval(() => {
      void fetchPredictionLive('5m');
      void fetchPredictionLive('15m');
    }, 2_000);
    return () => window.clearInterval(id);
  }, [fetchPredictionLive]);

  // Independent Coinbase Exchange taker-flow + top-3 book poll (4s)
  useEffect(() => {
    void fetchCoinbaseFlow(activeSymbol);
    const id = window.setInterval(() => void fetchCoinbaseFlow(activeSymbol), 4_000);
    return () => window.clearInterval(id);
  }, [activeSymbol, fetchCoinbaseFlow]);

  // ---------- Computed Independent Brains ----------
  const kings5m = useMemo(
    () => analyzeKingsFiveCandles(candles5m, bookMetrics, botConfig),
    [candles5m, bookMetrics, botConfig]
  );
  const kings15m = useMemo(
    () => analyzeKingsFiveCandles(candles15m, bookMetrics, botConfig),
    [candles15m, bookMetrics, botConfig]
  );
  const tech5m = useMemo(
    () => computeTechnicalMetrics(candles5m, bookMetrics),
    [candles5m, bookMetrics]
  );
  const tech15m = useMemo(
    () => computeTechnicalMetrics(candles15m, bookMetrics),
    [candles15m, bookMetrics]
  );

  const activeKings = timeframe === '15m' ? kings15m : kings5m;
  const activeTech = timeframe === '15m' ? tech15m : tech5m;
  const activeSpotPrice =
    activeCandles[activeCandles.length - 1]?.close ?? prices[activeSymbol]?.price ?? 0;

  const activePredictionRow = useMemo(() => {
    const list = timeframe === '15m' ? pred15m : pred5m;
    return list.find((m) => m.symbol === activeSymbol) ?? null;
  }, [timeframe, pred5m, pred15m, activeSymbol]);

  const resolvedForMarketCount = useMemo(
    () =>
      activeTrades.filter((t) => t.symbol === activeSymbol && t.status !== 'OPEN').length,
    [activeTrades, activeSymbol]
  );

  const consensus = useMemo(
    () =>
      evaluateConsensusNoMajority({
        symbol: activeSymbol,
        timeframe,
        feedSource: chartSource,
        priceData: prices[activeSymbol],
        candles: activeCandles,
        predictionRow: activePredictionRow,
        kings: activeKings,
        tech: activeTech,
        bookMetrics,
        coinbaseFlow,
        resolvedForMarketCount,
        anomalies,
        config: botConfig,
      }),
    [
      activeSymbol,
      timeframe,
      chartSource,
      prices,
      activeCandles,
      activePredictionRow,
      activeKings,
      activeTech,
      bookMetrics,
      coinbaseFlow,
      resolvedForMarketCount,
      anomalies,
      botConfig,
    ]
  );

  // Single-column Priority Call Spotlight (shows only 1 call, plus FLIP banner if forming/confirmed)
  const prioritySignals = useMemo(
    () =>
      buildPrioritySignals({
        symbol: activeSymbol,
        timeframe,
        candles: activeCandles,
        kings: activeKings,
        consensus,
        bookMetrics,
        anomalies,
        openTrades: activeTrades,
      }),
    [activeSymbol, timeframe, activeCandles, activeKings, consensus, bookMetrics, anomalies, activeTrades]
  );

  // Priority-only Jarvis voice notifier for newly confirmed SCALP / SNIPE / FLIP calls
  useEffect(() => {
    if (prioritySignals.flip) {
      const fKey = `flip-${prioritySignals.flip.tradeId}-${prioritySignals.flip.status}`;
      if (!announcedIdsRef.current.has(fKey)) {
        announcedIdsRef.current.add(fKey);
        announce(
          `Priority flip ${prioritySignals.flip.status === 'CONFIRMED' ? 'confirmed' : 'forming'} on ${prioritySignals.flip.symbol} ${prioritySignals.flip.timeframe}. Switch ${prioritySignals.flip.originalDirection === 'LONG' ? 'buy' : 'sell'} to ${prioritySignals.flip.newDirection}. Target ${prioritySignals.flip.flipTargetPct} percent.`,
          'critical'
        );
      }
      return;
    }

    if (prioritySignals.primary.kind !== 'WAIT') {
      const pKey = `call-${prioritySignals.primary.symbol}-${prioritySignals.primary.timeframe}-${prioritySignals.primary.kind}-${prioritySignals.primary.direction}-${Math.floor(Date.now() / 300_000)}`;
      if (!announcedIdsRef.current.has(pKey)) {
        announcedIdsRef.current.add(pKey);
        announce(
          `Noted. ${prioritySignals.primary.symbol} ${prioritySignals.primary.timeframe} ${prioritySignals.primary.kind.toLowerCase()} call. ${prioritySignals.primary.direction} near ${prioritySignals.primary.buyInOddsPct} percent. Cash out ${prioritySignals.primary.targetCashOutLowPct} to ${prioritySignals.primary.targetCashOutHighPct} percent.`,
          'success'
        );
      }
    }
  }, [prioritySignals, announce]);

  // Optional 30-second routine briefing (queued, never interrupts)
  useEffect(() => {
    if (!botConfig.routineBriefing30s || !voiceEnabled) return;
    const id = window.setInterval(() => {
      enqueueJarvisSpeech(
        `Routine briefing. ${activeSymbol} at ${formatPriceRaw(activeSpotPrice)}. 5-minute King's 5C reads ${kings5m.call}. 15-minute reads ${kings15m.call}. Market quality is ${consensus.marketQuality}.`,
        {
          useNeuralVoice: neuralVoice,
          strictNeuralOnly,
          voiceName,
          tone: voiceTone,
          severity: 'info',
          playTone: false,
          dedupeKey: 'routine-30s',
          cooldownMs: 25_000,
        }
      );
    }, 30_000);
    return () => window.clearInterval(id);
  }, [
    botConfig.routineBriefing30s,
    voiceEnabled,
    neuralVoice,
    strictNeuralOnly,
    voiceName,
    voiceTone,
    activeSymbol,
    activeSpotPrice,
    kings5m.call,
    kings15m.call,
    consensus.marketQuality,
  ]);

  // ---------- Price Alerts Evaluation ----------
  useEffect(() => {
    if (Object.keys(prices).length === 0) return;
    let changed = false;
    const nextAlerts = alerts.map((al) => {
      if (!al.enabled || al.triggeredAt) return al;
      const spot = prices[al.symbol]?.price;
      if (!spot) return al;
      const hit =
        (al.condition === 'above' && spot >= al.targetPrice) ||
        (al.condition === 'below' && spot <= al.targetPrice);
      if (hit) {
        changed = true;
        announce(
          `Price alert triggered. ${al.symbol} crossed ${al.condition} ${formatUsd(al.targetPrice)}.`,
          'warning'
        );
        return { ...al, triggeredAt: Date.now() };
      }
      return al;
    });
    if (changed) setAlerts(nextAlerts);
  }, [prices, alerts, announce]);

  // ---------- Paper Trading (Fees + Slippage + Immutable Flips) ----------
  const closeTradeInLedger = useCallback(
    (
      tf: MarketInterval,
      tradeId: string,
      exitPrice: number,
      reason: 'TP' | 'SL' | 'MANUAL' | 'FLIP'
    ) => {
      const setter = tf === '15m' ? setTrades15m : setTrades5m;
      const cashSetter = tf === '15m' ? setCash15m : setCash5m;

      setter((prev) => {
        const target = prev.find((t) => t.id === tradeId && t.status === 'OPEN');
        if (!target) return prev;
        const rawMovePct =
          ((exitPrice - target.entryPrice) / target.entryPrice) *
          100 *
          (target.direction === 'LONG' ? 1 : -1);
        const grossPnlUsd = target.positionUsd * (rawMovePct / 100);
        const feesPaidUsd = target.positionUsd * (botConfig.roundTripFeePct / 100);
        const slippageUsd = target.positionUsd * (botConfig.slippagePct / 100);
        const netPnlUsd = grossPnlUsd - feesPaidUsd - slippageUsd;
        const netPct = (netPnlUsd / target.positionUsd) * 100;
        const riskUsd = target.positionUsd * (botConfig.stopLossPct / 100);
        const rMultiple = riskUsd > 0 ? netPnlUsd / riskUsd : 0;

        const status: PaperTrade['status'] =
          reason === 'FLIP'
            ? 'FLIPPED'
            : reason === 'MANUAL'
            ? 'CLOSED_MANUAL'
            : netPnlUsd > 0
            ? 'CLOSED_WIN'
            : 'CLOSED_LOSS';

        const audit =
          reason === 'FLIP'
            ? `Original ${target.direction} prediction preserved as ${netPnlUsd > 0 ? 'profitable' : 'incorrect'} (${netPct.toFixed(2)}% net) before thesis flip.`
            : netPnlUsd > 0
            ? `Win after fees/slippage (${netPct.toFixed(2)}%, ${rMultiple.toFixed(2)}R).`
            : `Loss after fees/slippage (${netPct.toFixed(2)}%, ${rMultiple.toFixed(2)}R). Check regime and veto alignment.`;

        const updated = prev.map((t) =>
          t.id === tradeId
            ? {
                ...t,
                status,
                thesisState: reason === 'FLIP' ? ('FLIP' as const) : ('EXIT' as const),
                exitPrice,
                feesPaidUsd,
                slippageUsd,
                pnlUsd: netPnlUsd,
                pnlPct: netPct,
                rMultiple,
                closedAt: Date.now(),
                postTradeAudit: audit,
                originalPredictionWon: netPnlUsd > 0,
              }
            : t
        );

        cashSetter((c) => {
          const next = Math.max(0, c + netPnlUsd);
          setBestBankrollUsd((b) => Math.max(b, next));
          return next;
        });

        let streak = 0;
        for (const t of updated) {
          if (t.status === 'OPEN') continue;
          if (t.pnlUsd > 0) streak++;
          else break;
        }
        setBestWinStreak((b) => Math.max(b, streak));

        recordPlay({
          symbol: target.symbol,
          timeframe: tf,
          tag: reason === 'FLIP' ? 'FLIP' : 'EXIT',
          headline: `${reason === 'FLIP' ? 'Flipped' : 'Closed'} ${target.symbol} ${target.direction === 'LONG' ? 'BUY' : 'SELL'} (${netPnlUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(netPnlUsd))})`,
          detail: `${reason} exit @ ${formatPriceRaw(exitPrice)} (${netPct >= 0 ? '+' : ''}${netPct.toFixed(2)}% net after fees/slippage).`,
        });

        const closedTradeObj: PaperTrade = {
          ...target,
          status,
          thesisState: reason === 'FLIP' ? ('FLIP' as const) : ('EXIT' as const),
          exitPrice,
          feesPaidUsd,
          slippageUsd,
          pnlUsd: netPnlUsd,
          pnlPct: netPct,
          rMultiple,
          closedAt: Date.now(),
          postTradeAudit: audit,
          originalPredictionWon: netPnlUsd > 0,
        };
        const newLesson = createLessonFromTrade(closedTradeObj, reason);
        setBibleLessons((lessonsPrev) => {
          if (lessonsPrev.some((l) => l.id === newLesson.id)) return lessonsPrev;
          return [newLesson, ...lessonsPrev].slice(0, 250);
        });

        announce(
          `${tf} paper ${target.direction} on ${target.symbol} ${reason === 'FLIP' ? 'flipped' : 'closed'} for ${netPnlUsd >= 0 ? 'plus' : 'minus'} ${formatUsd(Math.abs(netPnlUsd))} net.`,
          netPnlUsd > 0 ? 'success' : 'warning'
        );
        return updated;
      });
    },
    [botConfig.roundTripFeePct, botConfig.slippagePct, botConfig.stopLossPct, recordPlay, announce]
  );

  // Monitor TP/SL on BOTH separate 5m and 15m ledgers
  useEffect(() => {
    const check = (list: PaperTrade[], tf: MarketInterval) => {
      for (const t of list) {
        if (t.status !== 'OPEN') continue;
        const ref =
          t.symbol === activeSymbol && activeSpotPrice > 0
            ? activeSpotPrice
            : prices[t.symbol]?.price;
        if (!ref || ref <= 0) continue;
        if (t.direction === 'LONG') {
          if (ref >= t.takeProfitPrice) closeTradeInLedger(tf, t.id, ref, 'TP');
          else if (ref <= t.stopLossPrice) closeTradeInLedger(tf, t.id, ref, 'SL');
        } else {
          if (ref <= t.takeProfitPrice) closeTradeInLedger(tf, t.id, ref, 'TP');
          else if (ref >= t.stopLossPrice) closeTradeInLedger(tf, t.id, ref, 'SL');
        }
      }
    };
    check(trades5m, '5m');
    check(trades15m, '15m');
  }, [prices, activeSpotPrice, activeSymbol, trades5m, trades15m, closeTradeInLedger]);

  const openPaperTrade = useCallback(
    (
      tf: MarketInterval,
      direction: 'LONG' | 'SHORT',
      strategy: StrategyTag,
      reason: string,
      parentFlip?: PaperTrade['flipRecord'],
      symbolOverride?: string
    ) => {
      const targetSym = symbolOverride ?? activeSymbol;
      const entryPx =
        targetSym === activeSymbol && activeSpotPrice > 0
          ? activeSpotPrice
          : prices[targetSym]?.price ?? 0;
      if (entryPx <= 0) {
        pushToast(`Live price unavailable for ${targetSym} — try again in a moment.`, 'warning');
        return;
      }
      const list = tf === '15m' ? trades15m : trades5m;
      const setter = tf === '15m' ? setTrades15m : setTrades5m;
      const openCount = list.filter((t) => t.status === 'OPEN').length;
      const maxEntries = Math.max(1, botConfig.maxConcurrentEntries ?? 3);
      if (openCount >= maxEntries && !parentFlip) {
        pushToast(`Max concurrent ${tf} entries reached (${maxEntries}).`, 'warning');
        return;
      }

      const availableEquityUsd = tf === '15m' ? cash15m : cash5m;
      const allocation = calculateProfitOnlyAllocation({
        equityUsd: availableEquityUsd,
        protectedPrincipalUsd: botConfig.startingBankrollUsd,
        preferredStakeUsd: botConfig.preferredStakeUsd,
        allocationPct: botConfig.profitOnlyAllocationPct ?? 0.02,
      });
      if (!allocation.allowed) {
        pushToast(`Paper trade blocked: ${allocation.reason}`, 'warning');
        return;
      }
      const posUsd = allocation.stakeUsd;
      const slPct = botConfig.stopLossPct / 100;
      const tpPct = slPct * botConfig.takeProfitRR;
      const stopLossPrice =
        direction === 'LONG' ? entryPx * (1 - slPct) : entryPx * (1 + slPct);
      const takeProfitPrice =
        direction === 'LONG' ? entryPx * (1 + tpPct) : entryPx * (1 - tpPct);

      const trade: PaperTrade = {
        id: `tr-${tf}-${Date.now()}`,
        symbol: targetSym,
        timeframe: tf,
        strategy,
        direction,
        status: 'OPEN',
        thesisState: 'HOLD',
        marketRegime: tf === '15m' ? tech15m.regime : tech5m.regime,
        entryPrice: entryPx,
        exitPrice: null,
        stopLossPrice,
        takeProfitPrice,
        positionUsd: posUsd,
        feesPaidUsd: 0,
        slippageUsd: 0,
        pnlUsd: 0,
        pnlPct: 0,
        rMultiple: 0,
        openedAt: Date.now(),
        closedAt: null,
        entryReason: reason,
        supportingEvidence: targetSym === activeSymbol ? activeKings.supportingEvidence : [],
        opposingEvidence: targetSym === activeSymbol ? activeKings.opposingEvidence : [],
        postTradeAudit: 'Monitoring live thesis — HOLD until target, invalidation, or verified flip.',
        userRating: null,
        userNote: '',
        flipRecord: parentFlip,
      };

      setter((prev) => [trade, ...prev]);
      recordPlay({
        symbol: targetSym,
        timeframe: tf,
        tag: strategy === 'FLIP' ? 'FLIP' : strategy === 'SNIPE' ? 'SNIPE' : 'SCALP',
        headline: `Opened ${direction === 'LONG' ? 'BUY' : 'SELL'} ${targetSym} (${formatUsd(posUsd)})`,
        detail: `${strategy} entry @ ${formatPriceRaw(entryPx)}. Target ${formatPriceRaw(takeProfitPrice)} / Stop ${formatPriceRaw(stopLossPrice)}.`,
      });
      if (calloutPrefs.tradePlayByPlay) {
        announce(
          `${tf} paper ${direction === 'LONG' ? 'BUY' : 'SELL'} (${strategy}) opened on ${targetSym} at ${formatPriceRaw(entryPx)}. Stake ${formatUsd(posUsd)}.`,
          'info'
        );
      }
    },
    [
      activeSpotPrice,
      activeSymbol,
      prices,
      trades5m,
      trades15m,
      cash5m,
      cash15m,
      botConfig,
      tech5m.regime,
      tech15m.regime,
      activeKings,
      calloutPrefs.tradePlayByPlay,
      recordPlay,
      announce,
      pushToast,
    ]
  );

  const handleFlipTrade = useCallback(
    (tradeId: string) => {
      const target = activeTrades.find((t) => t.id === tradeId && t.status === 'OPEN');
      if (!target) return;
      const refPrice =
        target.symbol === activeSymbol && activeSpotPrice > 0
          ? activeSpotPrice
          : prices[target.symbol]?.price ?? target.entryPrice;
      const origPct =
        ((refPrice - target.entryPrice) / target.entryPrice) *
        100 *
        (target.direction === 'LONG' ? 1 : -1);
      const nextDir: 'LONG' | 'SHORT' = target.direction === 'LONG' ? 'SHORT' : 'LONG';

      closeTradeInLedger(timeframe, tradeId, refPrice, 'FLIP');
      openPaperTrade(
        timeframe,
        nextDir,
        'FLIP',
        `Flipped from ${target.direction} to ${nextDir} after opposing evidence.`,
        {
          flippedAt: Date.now(),
          flipPrice: refPrice,
          originalDirection: target.direction,
          originalOutcomePct: origPct,
          newDirection: nextDir,
          reason: 'Opposing thesis override',
          newEvidence: consensus.vetoSummary,
        },
        target.symbol
      );
    },
    [activeTrades, activeSymbol, activeSpotPrice, prices, timeframe, closeTradeInLedger, openPaperTrade, consensus.vetoSummary]
  );

  const evaluateBotNow = useCallback(() => {
    if (botConfig.btcPriorityOnly && activeSymbol !== 'BTC') {
      setActiveSkips((prev) =>
        [
          {
            id: `sk-${Date.now()}`,
            symbol: activeSymbol,
            timeframe,
            strategy: 'KINGS_5C' as StrategyTag,
            marketQuality: consensus.marketQuality,
            reason: 'BTC-priority filter is enabled — skipping altcoin.',
            timestamp: Date.now(),
          },
          ...prev,
        ].slice(0, 60)
      );
      return;
    }

    if (consensus.finalCall === 'WAIT') {
      setActiveSkips((prev) =>
        [
          {
            id: `sk-${Date.now()}`,
            symbol: activeSymbol,
            timeframe,
            strategy: 'KINGS_5C' as StrategyTag,
            marketQuality: consensus.marketQuality,
            reason: consensus.vetoSummary,
            timestamp: Date.now(),
          },
          ...prev,
        ].slice(0, 60)
      );
      pushToast(`WAIT on ${activeSymbol} (${timeframe}): ${consensus.vetoSummary}`, 'warning');
      return;
    }

    openPaperTrade(
      timeframe,
      consensus.finalCall === 'BUY' ? 'LONG' : 'SHORT',
      consensus.setupType === 'NONE' ? 'KINGS_5C' : consensus.setupType,
      consensus.vetoSummary
    );
  }, [botConfig.btcPriorityOnly, activeSymbol, timeframe, consensus, openPaperTrade, setActiveSkips, pushToast]);

  useEffect(() => {
    if (!botConfig.enabled) return;
    const id = window.setInterval(() => evaluateBotNow(), 45_000);
    return () => window.clearInterval(id);
  }, [botConfig.enabled, evaluateBotNow]);

  // ---------- 3-Brain AI Audit ----------
  const handleRunAudit = useCallback(
    async (customPrompt?: string) => {
      setCouncilLoading(true);
      setCouncilError(null);
      setActiveTab('council');
      try {
        const res = await fetch('/api/jarvis/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: activeSymbol,
            timeframe,
            price: activeSpotPrice,
            feedSource: chartSource,
            dataFreshnessSec: lastUpdated ? Math.round((Date.now() - lastUpdated) / 1000) : null,
            kingsFiveCandle: activeKings,
            breathing: consensus.breathing,
            predictionOdds: activePredictionRow,
            courtroomSummary: {
              finalCall: consensus.finalCall,
              verdictLabel: consensus.verdictLabel,
              bullStrengthPct: consensus.bullStrengthPct,
              bearStrengthPct: consensus.bearStrengthPct,
              vetoSummary: consensus.vetoSummary,
              brains: consensus.brains,
            },
            confidencePct: consensus.confidencePct,
            flipRiskPct: consensus.flipRiskPct,
            snipeGatePassed: consensus.snipeGatePassed,
            supportingBrainCount: consensus.supportingBrainCount,
            coinbaseFlow,
            bibleLessons: bibleLessons.slice(0, 8),
            orderFlowSnapshot: bookMetrics,
            technicalSnapshot: activeTech,
            regimeSnapshot: {
              marketQuality: consensus.marketQuality,
              secondarySource,
              disagreementBps: prices[activeSymbol]?.disagreementBps ?? null,
            },
            anomalies,
            paperStats: computePerformanceMetrics(activeTrades),
            recentLessons: activeTrades.slice(0, 8),
            userPrompt: customPrompt,
            stakeUsd: botConfig.preferredStakeUsd,
            riskPct: botConfig.stopLossPct,
            historicalVotesCount,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Audit failed.');
        setAuditResult(data.audit as ThreeBrainAuditResult);
        if (data.audit?.voiceAlert) {
          announce(
            data.audit.voiceAlert,
            data.audit.call === 'WAIT' ? 'warning' : 'info'
          );
        }
      } catch (err) {
        setCouncilError(err instanceof Error ? err.message : 'Unable to run 6-Brain Courtroom audit.');
      } finally {
        setCouncilLoading(false);
      }
    },
    [
      activeSymbol,
      timeframe,
      activeSpotPrice,
      chartSource,
      lastUpdated,
      activeKings,
      activePredictionRow,
      coinbaseFlow,
      bibleLessons,
      bookMetrics,
      activeTech,
      consensus,
      secondarySource,
      prices,
      anomalies,
      activeTrades,
      botConfig.preferredStakeUsd,
      botConfig.stopLossPct,
      historicalVotesCount,
      announce,
    ]
  );

  // ---------- Ask Jarvis Chat ----------
  const handleSendChat = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: `m-u-${Date.now()}`,
        role: 'user',
        text,
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, userMsg]);
      setChatLoading(true);
      setChatError(null);
      try {
        const res = await fetch('/api/jarvis/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: chatMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
            context: {
              activeSymbol,
              timeframe,
              spotPrice: activeSpotPrice,
              feedSource: chartSource,
              kings5mCall: kings5m.call,
              kings15mCall: kings15m.call,
              consensusCall: consensus.finalCall,
              marketQuality: consensus.marketQuality,
              vetoSummary: consensus.vetoSummary,
              rsi14: activeTech.rsi14,
              atrPct: activeTech.atrPct,
              regime: activeTech.regime,
              paperStats5m: computePerformanceMetrics(trades5m),
              paperStats15m: computePerformanceMetrics(trades15m),
              historicalVotesPreserved: historicalVotesCount,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Chat request failed.');
        setChatMessages((prev) => [
          ...prev,
          { id: `m-a-${Date.now()}`, role: 'model', text: data.reply, timestamp: Date.now() },
        ]);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Unable to reach Ask Jarvis.');
      } finally {
        setChatLoading(false);
      }
    },
    [
      chatMessages,
      activeSymbol,
      timeframe,
      activeSpotPrice,
      chartSource,
      kings5m.call,
      kings15m.call,
      consensus,
      activeTech,
      trades5m,
      trades15m,
      historicalVotesCount,
    ]
  );

  // ---------- Portfolio Valuation ----------
  const portfolioSummary = useMemo(() => {
    let value = 0;
    let cost = 0;
    for (const h of holdings) {
      const spot = prices[h.symbol]?.price ?? h.avgBuyPrice;
      value += spot * h.amount;
      cost += h.avgBuyPrice * h.amount;
    }
    const pnl = value - cost;
    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
    return { value, cost, pnl, pnlPct };
  }, [holdings, prices]);

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Overview';

  if (showWebsite) {
    return (
      <ShowcaseWebsite
        prices={prices}
        pred5m={pred5m}
        pred15m={pred15m}
        scan5m={scan5m}
        scan15m={scan15m}
        consensus={consensus}
        nowMs={nowMs}
        onLaunchTerminal={(sym, tf, tab) => {
          if (sym) setActiveSymbol(sym);
          if (tf) setTimeframe(tf);
          if (tab) setActiveTab(tab);
          setShowWebsite(false);
        }}
      />
    );
  }

  if (isLocked && vaultConfig.enabled) {
    return <VaultLockScreen vault={vaultConfig} onUnlock={() => setIsLocked(false)} />;
  }

  return (
    <div className="flex min-h-screen bg-[#050507] text-slate-100">
      {/* Sidebar — Crimson & Obsidian */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-[#FF2A4D]/15 bg-[#08080C]">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/[0.06]">
          <img
            src={EMBLEM_IMG}
            alt="Jarvis Enterprises emblem"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full border border-[#FF2A4D]/55 object-cover shadow-[0_0_18px_rgba(255,42,77,0.35)]"
          />
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            Jarvis Enterprises
          </span>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'live5m') setTimeframe('5m');
                  if (item.id === 'live15m') setTimeframe('15m');
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#FF2A4D]/[0.16] text-[#FF5C77] shadow-[inset_0_0_0_1px_rgba(255,42,77,0.38)]'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Independent 5m & 15m Round Timers */}
        <div className="border-t border-white/[0.06] px-4 py-3 space-y-2 text-[11px] font-mono tabular-nums">
          <button
            type="button"
            onClick={() => {
              setTimeframe('5m');
              setActiveTab('live5m');
            }}
            className="flex w-full items-center justify-between hover:text-[#00F090]"
          >
            <span className="text-slate-400">5m Round</span>
            <span className="font-bold text-[#00F090]">{formatCountdown(timer5m.secondsLeft)}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTimeframe('15m');
              setActiveTab('live15m');
            }}
            className="flex w-full items-center justify-between hover:text-[#00D4FF]"
          >
            <span className="text-slate-400">15m Round</span>
            <span className="font-bold text-[#00D4FF]">{formatCountdown(timer15m.secondsLeft)}</span>
          </button>
        </div>

        <div className="border-t border-white/[0.06] p-3 space-y-1">
          <button
            type="button"
            onClick={() => setShowWebsite(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/[0.05] hover:text-white"
          >
            <Globe className="h-4 w-4 text-[#FF2A4D]" />
            <span>Public Website</span>
          </button>
          <button
            type="button"
            onClick={() => setVaultModalOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/[0.05] hover:text-white"
          >
            <Shield className="h-4 w-4 text-[#FF2A4D]" />
            <span>{vaultConfig.enabled ? 'Vault Lock On' : 'Biometric Security'}</span>
          </button>
        </div>
      </aside>

      {/* 3-Line Menu Drawer (Mobile + Quick Toggle) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-50 flex w-72 flex-col bg-[#08080C] border-r border-[#FF2A4D]/35">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07]">
              <span className="font-display text-base font-bold text-white">
                Jarvis Menu
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 px-3 pt-3 text-[11px] font-mono tabular-nums">
              <button
                type="button"
                onClick={() => {
                  setTimeframe('5m');
                  setActiveTab('live5m');
                  setMobileNavOpen(false);
                }}
                className="rounded-lg border border-[#00F090]/35 bg-[#00F090]/10 p-2 text-left"
              >
                <p className="text-[10px] text-[#00F090]">5m LIVE</p>
                <p className="text-sm font-bold text-white">{formatCountdown(timer5m.secondsLeft)}</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimeframe('15m');
                  setActiveTab('live15m');
                  setMobileNavOpen(false);
                }}
                className="rounded-lg border border-[#00D4FF]/35 bg-[#00D4FF]/10 p-2 text-left"
              >
                <p className="text-[10px] text-[#00D4FF]">15m LIVE</p>
                <p className="text-sm font-bold text-white">{formatCountdown(timer15m.secondsLeft)}</p>
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id === 'live5m') setTimeframe('5m');
                      if (item.id === 'live15m') setTimeframe('15m');
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      activeTab === item.id
                        ? 'bg-[#FF2A4D]/[0.16] text-[#FF5C77]'
                        : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShowWebsite(true);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[#FF5C77] hover:bg-white/[0.05]"
              >
                <Globe className="h-4 w-4" />
                <span>Public Website</span>
              </button>
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#FF2A4D]/15 bg-[#050507]/92 px-4 py-3.5 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open 3-line menu"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-white/[0.1] bg-[#0C0C11] p-2 text-slate-200 hover:border-[#FF2A4D]/60 hover:text-white"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-display text-base font-bold text-white sm:text-lg">
              {activeNavLabel}
            </h1>
            <span className="hidden text-xs text-slate-600 sm:inline">·</span>
            <span className="hidden truncate text-xs text-slate-400 sm:inline">
              {FEED_LABEL_MAP[chartSource]}
              {secondarySource ? ` + ${secondarySource}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) stopJarvisSpeech();
                setVoiceEnabled((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#0C0C11] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[#FF2A4D]/50"
            >
              {voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#FF2A4D]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => (vaultConfig.enabled ? setIsLocked(true) : setVaultModalOpen(true))}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#FF2A4D] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#FF4766] shadow-[0_0_20px_rgba(255,42,77,0.35)]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{vaultConfig.enabled ? 'Lock Vault' : 'Security'}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 space-y-6">
          {/* ---------------- LIVE TRADER ARENA (Video-Game Style) ---------------- */}
          {activeTab === 'arena' && (
            <LiveTraderArena
              timeframe={timeframe}
              activeSymbol={activeSymbol}
              prices={prices}
              consensus={consensus}
              config={botConfig}
              cash5m={cash5m}
              cash15m={cash15m}
              trades5m={trades5m}
              trades15m={trades15m}
              bestWinStreak={bestWinStreak}
              playByPlay={playByPlay}
              prediction5m={pred5m}
              prediction15m={pred15m}
              nowMs={nowMs}
              onSelectTimeframe={setTimeframe}
              onUpdateConfig={setBotConfig}
              onEvaluateNow={evaluateBotNow}
              onFlipTrade={(tf, id) => {
                setTimeframe(tf);
                handleFlipTrade(id);
              }}
              onCloseTrade={(tf, id) => {
                const list = tf === '15m' ? trades15m : trades5m;
                const trade = list.find((t) => t.id === id);
                if (!trade) return;
                const ref = prices[trade.symbol]?.price ?? trade.entryPrice;
                closeTradeInLedger(tf, id, ref, 'MANUAL');
              }}
              onQuickTrade={(tf, dir, strat) =>
                openPaperTrade(tf, dir, strat, `Arena ${strat} ${dir} entry.`)
              }
              userPrefs={arenaPrefs}
              activeRiskScore={{
                compositeScore: consensus.confidencePct,
                grade: consensus.confidencePct >= 90 ? 'A+' : consensus.confidencePct >= 80 ? 'A' : consensus.confidencePct >= 70 ? 'B' : consensus.confidencePct >= 60 ? 'C' : 'SKIP',
                tierFit: arenaPrefs.riskTier,
                passed: consensus.finalCall !== 'WAIT' && consensus.confidencePct >= arenaPrefs.minConfidencePct,
                recommendedStakeMultiplier: 1,
                breakdown: {
                  targetScore: consensus.confidencePct,
                  stopScore: consensus.confidencePct,
                  confidenceScore: consensus.confidencePct,
                  riskRewardScore: consensus.confidencePct,
                },
                reasons: consensus.vetoSummary ? [consensus.vetoSummary] : [],
              }}
              onUpdatePrefs={(next) => setArenaPrefs({ ...next, autoExecuteLoop: false })}
              executionMode="PAPER"
              onChangeExecutionMode={(mode) => {
                if (mode === 'REAL') pushToast('Real-money execution is disabled. Jarvis remains paper-trading-only.', 'warning');
              }}
              safeVaultUsd={arenaVaultUsd}
              onDepositVault={(amount) => setArenaVaultUsd((current) => current + Math.max(0, Number(amount) || 0))}
              onWithdrawVault={(amount) => setArenaVaultUsd((current) => Math.max(0, current - Math.max(0, Number(amount) || 0)))}
              gateBypass={false}
              onToggleGateBypass={() => pushToast('Manual safety bypass is disabled. Protected-principal rules remain enforced.', 'warning')}
              onManualRealCall={() => pushToast('Real-money calls are disabled. Use paper-trading controls instead.', 'warning')}
            />
          )}

          {/* ---------------- DEDICATED 5-MINUTE MARKETS ---------------- */}
          {activeTab === 'live5m' && (
            <PredictionMarketsView
              interval="5m"
              markets={pred5m}
              scanRows={scan5m.length ? scan5m : scannedMarkets}
              prices={prices}
              nowMs={nowMs}
              loading={predLoading}
              activeSymbol={activeSymbol}
              onSelectSymbolAndChart={(sym) => {
                setActiveSymbol(sym);
                setTimeframe('5m');
                setActiveTab('terminal');
              }}
              onQuickPaperTrade={(sym, dir, oddsPct) => {
                setActiveSymbol(sym);
                setTimeframe('5m');
                openPaperTrade(
                  '5m',
                  dir,
                  'SCALP',
                  `5m Polymarket quick ${dir === 'LONG' ? 'UP' : 'DOWN'}${oddsPct !== null ? ` (${oddsPct.toFixed(1)}%)` : ''}.`,
                  undefined,
                  sym
                );
              }}
              onRefresh={() => {
                void fetchPredictionLive('5m');
                void fetchMarketScan('5m');
              }}
            />
          )}

          {/* ---------------- DEDICATED 15-MINUTE MARKETS ---------------- */}
          {activeTab === 'live15m' && (
            <PredictionMarketsView
              interval="15m"
              markets={pred15m}
              scanRows={scan15m.length ? scan15m : scannedMarkets}
              prices={prices}
              nowMs={nowMs}
              loading={predLoading}
              activeSymbol={activeSymbol}
              onSelectSymbolAndChart={(sym) => {
                setActiveSymbol(sym);
                setTimeframe('15m');
                setActiveTab('terminal');
              }}
              onQuickPaperTrade={(sym, dir, oddsPct) => {
                setActiveSymbol(sym);
                setTimeframe('15m');
                openPaperTrade(
                  '15m',
                  dir,
                  'SNIPE',
                  `15m Polymarket/Kalshi quick ${dir === 'LONG' ? 'UP' : 'DOWN'}${oddsPct !== null ? ` (${oddsPct.toFixed(1)}%)` : ''}.`,
                  undefined,
                  sym
                );
              }}
              onRefresh={() => {
                void fetchPredictionLive('15m');
                void fetchMarketScan('15m');
              }}
            />
          )}
          {/* ---------------- OVERVIEW ---------------- */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Motto + Dual Round Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
                <p className="font-display text-sm text-slate-300">
                  “Accuracy before activity. Protection before profit. Evidence before confidence.”
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-400">
                  <span>
                    5m: <strong className="text-slate-100">{kings5m.call}</strong> ({formatCountdown(timer5m.secondsLeft)})
                  </span>
                  <span className="text-slate-700">|</span>
                  <span>
                    15m: <strong className="text-slate-100">{kings15m.call}</strong> ({formatCountdown(timer15m.secondsLeft)})
                  </span>
                  <span className="text-slate-700">|</span>
                  <span>Votes Preserved: {historicalVotesCount.toLocaleString()}</span>
                </div>
              </div>

              {/* Single-Column Priority Call Spotlight with Buy/Sell Meter & Flip Banner */}
              <PriorityCallSpotlight
                primary={prioritySignals.primary}
                flip={prioritySignals.flip}
                goalUsd={botConfig.targetBankrollUsd}
                currentCashUsd={activeCash}
                onTakePaperCall={(dir, strat) =>
                  openPaperTrade(timeframe, dir, strat, prioritySignals.primary.detail)
                }
                onExecuteFlip={handleFlipTrade}
                onSpeakPriority={(txt, sev) => announce(txt, sev, true)}
              />

              {/* 7-Market Best-Setup Scanner + Profit-Goal Math Planner */}
              <MultiMarketScanner
                markets={scannedMarkets}
                timeframe={timeframe}
                activeSymbol={activeSymbol}
                scanning={scanning}
                autoBestMarket={autoBestMarket}
                botConfig={botConfig}
                currentCashUsd={activeCash}
                onToggleAutoBest={() => setAutoBestMarket((v) => !v)}
                onSelectSymbol={setActiveSymbol}
                onRefreshScan={() => void fetchMarketScan(timeframe)}
              />

              {/* KPI Grid */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('kings5c')}
                  className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 text-left hover:border-[#D4A853]/35"
                >
                  <p className="text-xs text-slate-400">King’s 5 Candle Method ({activeSymbol} {timeframe})</p>
                  <p
                    className={`mt-2 font-display text-2xl font-semibold ${
                      activeKings.call === 'BUY'
                        ? 'text-emerald-400'
                        : activeKings.call === 'SELL'
                        ? 'text-rose-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {activeKings.call}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{activeKings.patternName}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('council')}
                  className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 text-left hover:border-[#FF2A4D]/45"
                >
                  <p className="text-xs text-slate-400">6-Brain Courtroom</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
                    {consensus.confidencePct}%{' '}
                    <span className="font-display text-sm font-semibold text-[#FF5C77]">
                      {consensus.finalCall}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {consensus.breathing.phaseLabel} ·{' '}
                    {consensus.vetoCount > 0 ? `${consensus.vetoCount} veto` : 'Clear'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('bot')}
                  className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 text-left hover:border-[#D4A853]/35"
                >
                  <p className="text-xs text-slate-400">{timeframe} Paper Ledger</p>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                    {formatUsd(activeCash)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Stake {formatUsd(botConfig.preferredStakeUsd)} · Paper Only
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('portfolio')}
                  className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 text-left hover:border-[#D4A853]/35"
                >
                  <p className="text-xs text-slate-400">Tracked Portfolio</p>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                    {formatUsd(portfolioSummary.value)}
                  </p>
                  <p
                    className={`mt-1 font-mono text-xs tabular-nums ${
                      portfolioSummary.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {portfolioSummary.pnl >= 0 ? '+' : ''}
                    {formatUsd(portfolioSummary.pnl)} ({portfolioSummary.pnlPct.toFixed(1)}%)
                  </p>
                </button>
              </div>

              {/* Chart + Anomalies */}
              <div className="grid gap-6 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-8 flex flex-col rounded-lg border border-white/[0.07] bg-[#0F1318] overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto">
                      {TRACKED_MARKETS.map((m) => (
                        <button
                          key={m.symbol}
                          type="button"
                          onClick={() => setActiveSymbol(m.symbol)}
                          className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium ${
                            activeSymbol === m.symbol
                              ? 'bg-[#D4A853] text-[#090B0E]'
                              : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
                          }`}
                        >
                          {m.symbol}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      {(['5m', '15m'] as MarketInterval[]).map((tf) => (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => setTimeframe(tf)}
                          className={`rounded px-2 py-1 font-mono text-xs ${
                            timeframe === tf ? 'bg-white/[0.14] text-slate-100' : 'text-slate-500'
                          }`}
                        >
                          {tf}
                        </button>
                      ))}
                      <button
                        type="button"
                        aria-label="Refresh feed"
                        onClick={() => void handleRefreshAll()}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>
                  <CandlestickChart
                    candles={activeCandles}
                    analysis={activeServerAnalysis}
                    fiveCandle={activeKings}
                    symbol={activeSymbol}
                    interval={timeframe}
                    height={360}
                  />
                </div>

                <div className="lg:col-span-4 flex flex-col gap-5">
                  <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-2.5">
                    <h2 className="font-display text-sm font-semibold text-slate-100">
                      Technical &amp; Regime ({timeframe})
                    </h2>
                    <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums pt-1">
                      <div>
                        <span className="text-slate-500">RSI(14)</span>
                        <p className="text-slate-100">{activeTech.rsi14.toFixed(1)}</p>
                      </div>
                      <div>
                        <span className="text-slate-500">ATR(14)</span>
                        <p className="text-slate-100">{activeTech.atrPct.toFixed(2)}%</p>
                      </div>
                      <div>
                        <span className="text-slate-500">Structure</span>
                        <p className="font-sans text-slate-200">{activeTech.structure}</p>
                      </div>
                      <div>
                        <span className="text-slate-500">Regime</span>
                        <p className="font-sans text-[#E6C67E]">{activeTech.regime}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-sm font-semibold text-slate-100">
                        Verified Anomalies ({anomalies.length})
                      </h2>
                      <Activity className="h-4 w-4 text-[#D4A853]" />
                    </div>
                    {anomalies.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No sweeps, absorption spikes, feed disagreements, or thin-book warnings detected on {activeSymbol}.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {anomalies.slice(0, 3).map((a) => (
                          <div key={a.id} className="border-t border-white/[0.05] pt-2 first:border-t-0 first:pt-0">
                            <p
                              className={`text-xs font-semibold ${
                                a.severity === 'critical'
                                  ? 'text-rose-400'
                                  : a.severity === 'warning'
                                  ? 'text-amber-400'
                                  : 'text-[#E6C67E]'
                              }`}
                            >
                              {a.title}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-400">{a.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Exact 7 Markets Watchlist */}
              <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    The 7 Intended Markets (BTC Priority)
                  </h2>
                  <span className="text-xs text-slate-500">
                    {FEED_LABEL_MAP[priceSource]}
                    {lastUpdated ? ` · ${new Date(lastUpdated).toLocaleTimeString()}` : ''}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-xs font-medium text-slate-500">
                        <th className="px-5 py-2.5">Market</th>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5 text-right">Spot Price</th>
                        <th className="px-4 py-2.5 text-right">24h Delta</th>
                        <th className="px-4 py-2.5 text-right">Source Spread</th>
                        <th className="px-5 py-2.5 text-right">24h Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {TRACKED_MARKETS.map((m) => {
                        const p = prices[m.symbol];
                        return (
                          <tr
                            key={m.symbol}
                            onClick={() => {
                              setActiveSymbol(m.symbol);
                              setActiveTab('terminal');
                            }}
                            className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                          >
                            <td className="px-5 py-3">
                              <span className="font-semibold text-slate-100">{m.symbol}</span>
                              <span className="ml-2 text-xs text-slate-500">{m.name}</span>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-400">{m.category}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                              {p ? formatUsd(p.price) : '—'}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono tabular-nums ${
                                !p ? 'text-slate-500' : p.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {p ? `${p.change24h >= 0 ? '+' : ''}${p.change24h.toFixed(2)}%` : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-400">
                              {p?.disagreementBps !== undefined ? `${p.disagreementBps} bps` : 'Single source'}
                            </td>
                            <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-400">
                              {p ? formatUsd(p.volume24h, true) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- LIVE TERMINAL ---------------- */}
          {activeTab === 'terminal' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#0F1318] px-4 py-3">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {TRACKED_MARKETS.map((m) => (
                    <button
                      key={m.symbol}
                      type="button"
                      onClick={() => setActiveSymbol(m.symbol)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium ${
                        activeSymbol === m.symbol
                          ? 'bg-[#D4A853] text-[#090B0E]'
                          : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
                      }`}
                    >
                      {m.symbol}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  {(['5m', '15m'] as MarketInterval[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`rounded px-3 py-1.5 font-mono text-xs ${
                        timeframe === tf
                          ? 'bg-white/[0.14] text-slate-100'
                          : 'bg-[#090B0E] text-slate-500'
                      }`}
                    >
                      {tf} ({formatCountdown(tf === '15m' ? timer15m.secondsLeft : timer5m.secondsLeft)})
                    </button>
                  ))}
                </div>
              </div>

              <PriorityCallSpotlight
                primary={prioritySignals.primary}
                flip={prioritySignals.flip}
                goalUsd={botConfig.targetBankrollUsd}
                currentCashUsd={activeCash}
                onTakePaperCall={(dir, strat) =>
                  openPaperTrade(timeframe, dir, strat, prioritySignals.primary.detail)
                }
                onExecuteFlip={handleFlipTrade}
                onSpeakPriority={(txt, sev) => announce(txt, sev, true)}
              />

              <div className="grid gap-5 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-8 flex flex-col gap-5">
                  <div className="overflow-hidden rounded-lg border border-white/[0.07]">
                    <CandlestickChart
                      candles={activeCandles}
                      analysis={activeServerAnalysis}
                      fiveCandle={activeKings}
                      symbol={activeSymbol}
                      interval={timeframe}
                      height={430}
                    />
                  </div>
                </div>
                <div className="lg:col-span-4 min-h-[430px]">
                  <OrderBookPanel bids={bids} asks={asks} metrics={bookMetrics} />
                </div>
              </div>
            </div>
          )}

          {/* ---------------- KING'S 5 CANDLE ---------------- */}
          {activeTab === 'kings5c' && (
            <div className="space-y-6">
              <PriorityCallSpotlight
                primary={prioritySignals.primary}
                flip={prioritySignals.flip}
                goalUsd={botConfig.targetBankrollUsd}
                currentCashUsd={activeCash}
                onTakePaperCall={(dir, strat) =>
                  openPaperTrade(timeframe, dir, strat, prioritySignals.primary.detail)
                }
                onExecuteFlip={handleFlipTrade}
                onSpeakPriority={(txt, sev) => announce(txt, sev, true)}
              />
              <KingsFiveCandleView
                activeSymbol={activeSymbol}
                timeframe={timeframe}
                candles={activeCandles}
                kings={activeKings}
                consensus={consensus}
                trades={activeTrades}
                nowMs={nowMs}
                onSelectSymbol={setActiveSymbol}
                onSelectTimeframe={setTimeframe}
                onPaperEnterKings={() => {
                  if (activeKings.call === 'BUY' || activeKings.call === 'SELL') {
                    openPaperTrade(
                      timeframe,
                      activeKings.call === 'BUY' ? 'LONG' : 'SHORT',
                      'KINGS_5C',
                      activeKings.actionSummary
                    );
                  }
                }}
                onRunAudit={() => void handleRunAudit("Focus deeply on King's 5 Candle story and whether any brain should veto it.")}
              />
            </div>
          )}

          {/* ---------------- 6-BRAIN COURTROOM ---------------- */}
          {activeTab === 'council' && (
            <CouncilView
              activeSymbol={activeSymbol}
              timeframe={timeframe}
              consensus={consensus}
              auditResult={auditResult}
              loading={councilLoading}
              error={councilError}
              onRunAudit={(p) => void handleRunAudit(p)}
              onSpeakText={(txt, sev) => announce(txt, sev, true)}
              onQuickPaperTrade={(dir, strat, reason) =>
                openPaperTrade(timeframe, dir, strat, reason)
              }
              onOpenBible={() => setActiveTab('bible')}
            />
          )}

          {/* ---------------- KNOWLEDGE BIBLE ---------------- */}
          {activeTab === 'bible' && (
            <KnowledgeBibleView
              lessons={bibleLessons}
              trades5m={trades5m}
              trades15m={trades15m}
              onImportLessons={(imported, sourceLabel) => {
                setBibleLessons((prev) => {
                  const existingIds = new Set(prev.map((l) => l.id));
                  const fresh = imported.filter((l) => !existingIds.has(l.id));
                  return [...fresh, ...prev].slice(0, 250);
                });
                pushToast(`Imported ${imported.length} record(s) from ${sourceLabel} (marked unverified until audited).`, 'success');
              }}
              onExportBible={() => {
                const payload = {
                  exportedAt: new Date().toISOString(),
                  app: 'Jarvis Enterprises 3.0 Knowledge Bible',
                  note: 'Zero credentials included. Verify imported records against raw trade ledgers.',
                  lessons: bibleLessons,
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `jarvis-knowledge-bible-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                pushToast('Exported Jarvis Knowledge Bible JSON.', 'success');
              }}
              onNotify={(msg, sev) => pushToast(msg, sev)}
            />
          )}

          {/* ---------------- PAPER BOT ---------------- */}
          {activeTab === 'bot' && (
            <div className="space-y-6">
              <MultiMarketScanner
                markets={scannedMarkets}
                timeframe={timeframe}
                activeSymbol={activeSymbol}
                scanning={scanning}
                autoBestMarket={autoBestMarket}
                botConfig={botConfig}
                currentCashUsd={activeCash}
                onToggleAutoBest={() => setAutoBestMarket((v) => !v)}
                onSelectSymbol={setActiveSymbol}
                onRefreshScan={() => void fetchMarketScan(timeframe)}
              />
              <BotView
                activeSymbol={activeSymbol}
                timeframe={timeframe}
                currentPrice={activeSpotPrice}
                consensus={consensus}
                config={botConfig}
                cashBalanceUsd={activeCash}
                bestWinStreak={bestWinStreak}
                bestBankrollUsd={bestBankrollUsd}
                historicalVotesCount={historicalVotesCount}
                trades={activeTrades}
                skipLogs={activeSkips}
                nowMs={nowMs}
                onSelectTimeframe={setTimeframe}
                onUpdateConfig={setBotConfig}
                onResetCycle={() => {
                  setActiveCash(botConfig.startingBankrollUsd);
                  setActiveTrades((prev) => prev.filter((t) => t.status === 'OPEN'));
                  pushToast(`Reset ${timeframe} paper ledger to ${formatUsd(botConfig.startingBankrollUsd)}.`, 'info');
                }}
                onManualTrade={(dir, strat) =>
                  openPaperTrade(timeframe, dir, strat, `Manual paper ${dir} (${strat}) test.`)
                }
                onFlipTrade={handleFlipTrade}
                onCloseOpenTrade={(id) => {
                  const trade = activeTrades.find((t) => t.id === id);
                  if (!trade) return;
                  const ref =
                    trade.symbol === activeSymbol && activeSpotPrice > 0
                      ? activeSpotPrice
                      : prices[trade.symbol]?.price ?? trade.entryPrice;
                  closeTradeInLedger(timeframe, id, ref, 'MANUAL');
                }}
                onRateTrade={(id, rating, note) =>
                  setActiveTrades((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, userRating: rating, userNote: note } : t))
                  )
                }
                onEvaluateNow={evaluateBotNow}
              />
            </div>
          )}

          {/* ---------------- ASK JARVIS CHAT ---------------- */}
          {activeTab === 'chat' && (
            <AskJarvisView
              activeSymbol={activeSymbol}
              timeframe={timeframe}
              messages={chatMessages}
              loading={chatLoading}
              error={chatError}
              onSendMessage={(txt) => void handleSendChat(txt)}
            />
          )}

          {/* ---------------- PORTFOLIO ---------------- */}
          {activeTab === 'portfolio' && (
            <PortfolioView
              holdings={holdings}
              prices={prices}
              onAddHolding={(h) => {
                setHoldings((prev) => [...prev, h]);
                pushToast(`Added ${h.amount} ${h.symbol}.`, 'success');
              }}
              onRemoveHolding={(id) => setHoldings((prev) => prev.filter((h) => h.id !== id))}
              onSelectSymbol={(sym) => {
                setActiveSymbol(sym);
                setActiveTab('terminal');
              }}
            />
          )}

          {/* ---------------- ALERTS & VOICE ---------------- */}
          {activeTab === 'alerts' && (
            <AlertsView
              alerts={alerts}
              prices={prices}
              voiceLog={voiceLog}
              voiceEnabled={voiceEnabled}
              neuralVoice={neuralVoice}
              strictNeuralOnly={strictNeuralOnly}
              voiceName={voiceName}
              voiceTone={voiceTone}
              voiceStatus={voiceStatus}
              calloutPrefs={calloutPrefs}
              routineBriefing30s={botConfig.routineBriefing30s}
              onToggleVoice={() => {
                if (voiceEnabled) stopJarvisSpeech();
                setVoiceEnabled((v) => !v);
              }}
              onToggleNeural={() => setNeuralVoice((v) => !v)}
              onToggleStrictNeuralOnly={() => setStrictNeuralOnly((v) => !v)}
              onUpdateCalloutPrefs={setCalloutPrefs}
              onChangeVoiceName={(nextVoice) => {
                setVoiceName(nextVoice);
                unlockAudioAutoplay();
                enqueueJarvisSpeech(
                  `Good evening. This is the ${nextVoice} voice. I will notify you calmly when clear market setups appear.`,
                  {
                    useNeuralVoice: neuralVoice,
                    strictNeuralOnly,
                    voiceName: nextVoice,
                    tone: voiceTone,
                    severity: 'info',
                    bypassCooldown: true,
                  }
                );
              }}
              onChangeVoiceTone={(nextTone) => {
                setVoiceTone(nextTone);
                unlockAudioAutoplay();
                const label =
                  nextTone === 'studio-calm'
                    ? 'Studio Calm'
                    : nextTone === 'executive'
                    ? 'Executive'
                    : 'Night Watch';
                enqueueJarvisSpeech(
                  `Delivery set to ${label}. Standing by on ${activeSymbol}.`,
                  {
                    useNeuralVoice: neuralVoice,
                    strictNeuralOnly,
                    voiceName,
                    tone: nextTone,
                    severity: 'info',
                    bypassCooldown: true,
                  }
                );
              }}
              onToggleRoutineBriefing={() =>
                setBotConfig((c) => ({ ...c, routineBriefing30s: !c.routineBriefing30s }))
              }
              onReplayLast={() => {
                const last = getLastSpoken();
                if (last) {
                  unlockAudioAutoplay();
                  enqueueJarvisSpeech(last, {
                    useNeuralVoice: neuralVoice,
                    strictNeuralOnly,
                    voiceName,
                    tone: voiceTone,
                    severity: 'info',
                    bypassCooldown: true,
                  });
                } else {
                  pushToast('No prior announcement to replay yet.', 'info');
                }
              }}
              onAddAlert={(al) => {
                setAlerts((prev) => [al, ...prev]);
                pushToast(`Price alert armed for ${al.symbol}.`, 'success');
              }}
              onToggleAlert={(id) =>
                setAlerts((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
                )
              }
              onResetAlert={(id) =>
                setAlerts((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, triggeredAt: null, enabled: true } : a))
                )
              }
              onRemoveAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
              onTestVoice={() => {
                unlockAudioAutoplay();
                announce(
                  `Good evening. Jarvis is online. ${activeSymbol} on the ${timeframe} chart currently reads ${activeKings.call}, with ${consensus.marketQuality} market quality.`,
                  'info',
                  true,
                  `test-voice-${Date.now()}`,
                  0
                );
              }}
            />
          )}

          {/* ---------------- EXPERT REVIEW ---------------- */}
          {activeTab === 'review' && <ExpertReviewView />}

          {/* ---------------- ARCHITECT & BACKUP ---------------- */}
          {activeTab === 'architect' && (
            <ArchitectView
              botConfig={botConfig}
              trades={[...trades5m, ...trades15m]}
              onExportBackup={() => {
                const payload = buildBackupPayload({
                  historicalVotesCount,
                  holdings,
                  alerts,
                  botConfig,
                  trades: [...trades5m, ...trades15m],
                  skipLogs: [...skips5m, ...skips15m],
                  cashBalanceUsd: cash5m,
                  bestWinStreak,
                  bestBankrollUsd,
                });
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `jarvis-enterprises-3.0-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                pushToast('Exported Jarvis Enterprises 3.0 backup JSON.', 'success');
              }}
              onImportBackup={(payload: Partial<JarvisBackupPayload>) => {
                if (payload.holdings) setHoldings(payload.holdings);
                if (payload.alerts) setAlerts(payload.alerts);
                if (payload.botConfig) setBotConfig(payload.botConfig);
                if (typeof payload.historicalVotesCount === 'number' && payload.historicalVotesCount > 0) {
                  setHistoricalVotesCount(payload.historicalVotesCount);
                }
                if (payload.trades) {
                  setTrades5m(payload.trades.filter((t) => t.timeframe !== '15m'));
                  setTrades15m(payload.trades.filter((t) => t.timeframe === '15m'));
                }
                if (payload.skipLogs) {
                  setSkips5m(payload.skipLogs.filter((s) => s.timeframe !== '15m'));
                  setSkips15m(payload.skipLogs.filter((s) => s.timeframe === '15m'));
                }
                pushToast('Backup restored while preserving historical vote count.', 'success');
              }}
            />
          )}
        </main>
      </div>

      {vaultModalOpen && (
        <VaultSettingsModal
          vault={vaultConfig}
          onUpdate={setVaultConfig}
          onLockNow={() => setIsLocked(true)}
          onClose={() => setVaultModalOpen(false)}
        />
      )}

      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg border px-4 py-3 text-xs leading-relaxed shadow-xl backdrop-blur ${
                t.severity === 'critical'
                  ? 'border-rose-500/40 bg-[#1B1012]/95 text-rose-200'
                  : t.severity === 'warning'
                  ? 'border-amber-500/40 bg-[#1A160D]/95 text-amber-200'
                  : t.severity === 'success'
                  ? 'border-emerald-500/40 bg-[#0E1914]/95 text-emerald-200'
                  : 'border-white/[0.12] bg-[#141921]/95 text-slate-200'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
