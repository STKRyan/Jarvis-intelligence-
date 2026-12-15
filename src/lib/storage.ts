import {
  BotConfig,
  CalloutPreferences,
  Holding,
  JarvisBackupPayload,
  PaperTrade,
  PriceAlert,
  SkipDecisionLog,
  UserPreferenceProfile,
  VaultSecurityConfig,
} from '../types/jarvis';

const STORAGE_KEYS = {
  holdings: 'jarvis_obsidian_holdings_v1',
  alerts: 'jarvis_obsidian_alerts_v1',
  botConfig: 'jarvis_enterprises_bot_config_v3',
  trades5m: 'jarvis_enterprises_trades_5m_v3',
  trades15m: 'jarvis_enterprises_trades_15m_v3',
  skips5m: 'jarvis_enterprises_skips_5m_v3',
  skips15m: 'jarvis_enterprises_skips_15m_v3',
  cash5m: 'jarvis_enterprises_cash_5m_v3',
  cash15m: 'jarvis_enterprises_cash_15m_v3',
  streak: 'jarvis_obsidian_best_streak_v1',
  bestBankroll: 'jarvis_obsidian_best_bankroll_v1',
  vault: 'jarvis_obsidian_vault_v1',
  voiceEnabled: 'jarvis_obsidian_voice_enabled_v1',
  neuralVoice: 'jarvis_enterprises_neural_voice_v3',
  voiceName: 'jarvis_enterprises_voice_name_v3',
  voiceTone: 'jarvis_enterprises_voice_tone_v4',
  strictNeuralOnly: 'jarvis_enterprises_strict_neural_v4',
  calloutPrefs: 'jarvis_enterprises_callout_prefs_v5',
  playByPlay: 'jarvis_enterprises_play_by_play_v5',
  autoBestMarket: 'jarvis_enterprises_auto_best_market_v3',
  historicalVotes: 'jarvis_enterprises_historical_votes_v3',
  trackedCalls: 'jarvis_enterprises_tracked_calls_v1',
  userPreferences: 'jarvis_enterprises_user_prefs_v1',
  executionMode: 'jarvis_enterprises_exec_mode_v1',
  safeVaultBalance: 'jarvis_enterprises_safe_vault_usd_v1',
  gateBypass: 'jarvis_enterprises_gate_bypass_v1',
  parlaySlips: 'jarvis_enterprises_parlay_slips_v1',
  parlayBrain: 'jarvis_enterprises_parlay_brain_v1',
  arcadeProfile: 'jarvis_enterprises_arcade_profile_v1',
  promoCodes: 'jarvis_enterprises_promo_codes_v1',
  adaptiveTuner: 'jarvis_enterprises_adaptive_tuner_v1',
};

// Default holdings across the 7 intended markets (BTC prioritized)
export const DEFAULT_HOLDINGS: Holding[] = [
  { id: 'h-btc', symbol: 'BTC', amount: 0.025, avgBuyPrice: 88200, notes: 'Primary anchor' },
  { id: 'h-eth', symbol: 'ETH', amount: 0.45, avgBuyPrice: 3180, notes: 'Core L1' },
  { id: 'h-sol', symbol: 'SOL', amount: 5.0, avgBuyPrice: 174.5, notes: 'High-beta L1' },
  { id: 'h-xrp', symbol: 'XRP', amount: 240, avgBuyPrice: 1.92, notes: 'Liquidity play' },
];

export const DEFAULT_ALERTS: PriceAlert[] = [
  {
    id: 'al-btc-up',
    symbol: 'BTC',
    condition: 'above',
    targetPrice: 100000,
    note: 'Major psychological level — check 5m/15m order flow before acting',
    enabled: true,
    triggeredAt: null,
    createdAt: Date.now() - 86_400_000,
  },
  {
    id: 'al-sol-down',
    symbol: 'SOL',
    condition: 'below',
    targetPrice: 195,
    note: 'Watch for sell-side liquidity sweep',
    enabled: true,
    triggeredAt: null,
    createdAt: Date.now() - 43_200_000,
  },
];

export const DEFAULT_BOT_CONFIG: BotConfig = {
  enabled: false,
  startingBankrollUsd: 20,
  targetBankrollUsd: 100, // e.g. $20 start + $80 desired profit goal
  preferredStakeUsd: 5, // $1–$10 preferred paper stake
  profitOnlyAllocationPct: 0.02, // Default to 2%; hard-capped between 2% and 5%
  roundTripFeePct: 0.1,
  slippagePct: 0.05,
  maxDailyLossPct: 15,
  stopLossPct: 1.1,
  takeProfitRR: 2.2,
  maxConcurrentEntries: 3,
  strictStandDown: true,
  avoidHighSlippage: true,
  routineBriefing30s: false,
  btcPriorityOnly: false,
};

export const DEFAULT_CALLOUT_PREFS: CalloutPreferences = {
  bigPriorityOnly: true,
  btcPriorityAlerts: true,
  smallUpdates: false,
  tradePlayByPlay: true,
  oddsShiftAlerts: true,
  desktopNotifications: false,
};

export const DEFAULT_VAULT_CONFIG: VaultSecurityConfig = {
  enabled: false,
  pinHash: null,
  credentialId: null,
  biometricLabel: null,
};

export const DEFAULT_USER_PREFERENCES: UserPreferenceProfile = {
  riskTier: 'MODERATE',
  allowedAssets: ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE'],
  allowedStrategies: ['SNIPE', 'FLIP', 'SCALP'],
  allowedTimeframes: ['5m', '15m'],
  minConfidencePct: 58,
  minTargetPct: 0.9,
  maxStopPct: 1.5,
  minRiskReward: 1.4,
  minCompositeScore: 60,
  autoExecuteLoop: false,
  loopIntervalSec: 30,
  eventOverlaysEnabled: true,
};

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export { STORAGE_KEYS };

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`jarvis-obsidian-salt:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function'
  );
}

export async function registerWebAuthnPasskey(): Promise<{
  credentialId: string;
  label: string;
}> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Jarvis Enterprises Vault' },
      user: {
        id: userId,
        name: 'owner@jarvis-enterprises.local',
        displayName: 'Vault Owner',
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { userVerification: 'preferred' },
      timeout: 30_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric registration was cancelled.');
  }

  const rawIdBytes = new Uint8Array(credential.rawId);
  const credentialId = btoa(String.fromCharCode(...rawIdBytes));
  return { credentialId, label: 'Device Passkey / Biometric' };
}

export async function verifyWebAuthnPasskey(credentialId: string): Promise<boolean> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const binary = atob(credentialId);
  const rawId = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) rawId[i] = binary.charCodeAt(i);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ id: rawId, type: 'public-key' }],
      userVerification: 'preferred',
      timeout: 30_000,
    },
  });
  return Boolean(assertion);
}

export function buildBackupPayload(state: {
  historicalVotesCount: number;
  holdings: Holding[];
  alerts: PriceAlert[];
  botConfig: BotConfig;
  trades: PaperTrade[];
  skipLogs: SkipDecisionLog[];
  cashBalanceUsd: number;
  bestWinStreak: number;
  bestBankrollUsd: number;
}): JarvisBackupPayload {
  return {
    schema: 'jarvis-enterprises-3.0-backup',
    exportedAt: new Date().toISOString(),
    ...state,
  };
}

export function parseImportedBackup(rawText: string): {
  valid: boolean;
  payload?: Partial<JarvisBackupPayload>;
  summary?: string;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Backup must be a JSON object.' };
    }
    const payload: Partial<JarvisBackupPayload> = {};
    const parts: string[] = [];

    if (Array.isArray(parsed.holdings)) {
      payload.holdings = parsed.holdings as Holding[];
      parts.push(`${payload.holdings.length} holdings`);
    }
    if (Array.isArray(parsed.alerts)) {
      payload.alerts = parsed.alerts as PriceAlert[];
      parts.push(`${payload.alerts.length} alerts`);
    }
    if (Array.isArray(parsed.trades)) {
      payload.trades = parsed.trades as PaperTrade[];
      parts.push(`${payload.trades.length} paper trades`);
    }
    if (Array.isArray(parsed.skipLogs)) {
      payload.skipLogs = parsed.skipLogs as SkipDecisionLog[];
      parts.push(`${payload.skipLogs.length} stand-down logs`);
    }
    if (typeof parsed.historicalVotesCount === 'number' && parsed.historicalVotesCount > 0) {
      payload.historicalVotesCount = parsed.historicalVotesCount;
      parts.push(`${parsed.historicalVotesCount.toLocaleString()} historical votes preserved`);
    }
    if (parsed.botConfig && typeof parsed.botConfig === 'object') {
      payload.botConfig = parsed.botConfig as BotConfig;
      parts.push('bot rules');
    }
    if (typeof parsed.cashBalanceUsd === 'number') payload.cashBalanceUsd = parsed.cashBalanceUsd;
    if (typeof parsed.bestWinStreak === 'number') payload.bestWinStreak = parsed.bestWinStreak;
    if (typeof parsed.bestBankrollUsd === 'number') payload.bestBankrollUsd = parsed.bestBankrollUsd;

    if (parts.length === 0) {
      return {
        valid: false,
        error: 'No recognizable Jarvis backup fields found (expected holdings, alerts, trades, or botConfig).',
      };
    }

    return { valid: true, payload, summary: `Detected ${parts.join(', ')}.` };
  } catch {
    return { valid: false, error: 'Invalid JSON syntax.' };
  }
}
