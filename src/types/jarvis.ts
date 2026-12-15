export type MarketInterval = '5m' | '15m';

export type FeedSource =
  | 'binance'
  | 'binance-us'
  | 'kraken'
  | 'coingecko'
  | 'simulated-replay'
  | 'loading';

export interface SymbolMeta {
  symbol: string;
  pair: string;
  name: string;
  category: string;
  priority: number;
}

// Exact 7 intended markets with BTC prioritized #1
export const TRACKED_MARKETS: SymbolMeta[] = [
  { symbol: 'BTC', pair: 'BTCUSDT', name: 'Bitcoin', category: 'Primary Anchor', priority: 1 },
  { symbol: 'ETH', pair: 'ETHUSDT', name: 'Ethereum', category: 'Layer 1', priority: 2 },
  { symbol: 'SOL', pair: 'SOLUSDT', name: 'Solana', category: 'Layer 1', priority: 3 },
  { symbol: 'XRP', pair: 'XRPUSDT', name: 'XRP', category: 'Payments', priority: 4 },
  { symbol: 'DOGE', pair: 'DOGEUSDT', name: 'Dogecoin', category: 'Meme', priority: 5 },
  { symbol: 'BNB', pair: 'BNBUSDT', name: 'BNB', category: 'Exchange L1', priority: 6 },
  { symbol: 'HYPE', pair: 'HYPEUSDT', name: 'Hyperliquid', category: 'Perps L1', priority: 7 },
];

export type CallAction =
  | 'BUY'
  | 'SELL'
  | 'WAIT'
  | 'HOLD'
  | 'WATCH'
  | 'FLIP'
  | 'EXIT'
  | 'INVALIDATED';

export type StrategyTag = 'KINGS_5C' | 'SNIPE' | 'SCALP' | 'FLIP';

export type MarketQuality = 'Favorable' | 'Caution' | 'Unfavorable' | 'No-Trade';

export type MarketRegime =
  | 'Trending Up'
  | 'Trending Down'
  | 'Ranging / Chop'
  | 'Volatility Expansion'
  | 'Low Liquidity';

export interface MarketPrice {
  price: number;
  change24h: number;
  volume24h: number;
  high24h?: number;
  low24h?: number;
  secondaryPrice?: number;
  disagreementBps?: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  takerBuyVolume?: number;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  total: number;
  isWall: boolean;
}

export interface OrderBookMetrics {
  bestBid: number;
  bestAsk: number;
  spreadUsd: number;
  spreadBps: number;
  totalBidNotional: number;
  totalAskNotional: number;
  imbalanceRatio: number;
  pressureLabel: 'Bid Dominant' | 'Ask Dominant' | 'Balanced';
  largestBidWall: { price: number; multiple: number } | null;
  largestAskWall: { price: number; multiple: number } | null;
  thinBookWarning: boolean;
}

export interface AnomalyAlert {
  id: string;
  type:
    | 'SWEEP_HIGH'
    | 'SWEEP_LOW'
    | 'WALL_BID'
    | 'WALL_ASK'
    | 'THIN_BOOK'
    | 'RUG_RISK'
    | 'VOL_SPIKE'
    | 'ABSORPTION'
    | 'FEED_DISAGREEMENT';
  severity: 'info' | 'warning' | 'critical';
  symbol: string;
  title: string;
  detail: string;
  timestamp: number;
}

export interface TechnicalMetrics {
  rsi14: number;
  atr14: number;
  atrPct: number;
  structure: 'HH/HL Bullish' | 'LH/LL Bearish' | 'Mixed / Range';
  bosEvent: 'Bullish BOS' | 'Bearish BOS' | 'None';
  chochEvent: 'Bullish CHoCH' | 'Bearish CHoCH' | 'None';
  fvgZone: { type: 'Bullish FVG' | 'Bearish FVG'; low: number; high: number } | null;
  regime: MarketRegime;
}

export interface KingsCandleStory {
  index: number;
  time: number;
  direction: 'Bull' | 'Bear' | 'Doji';
  deltaPct: number;
  bodyPct: number;
  upperWickPct: number;
  lowerWickPct: number;
  tag: string;
}

export interface KingsFiveCandleAnalysis {
  candles: Candle[];
  stories: KingsCandleStory[];
  bullishCount: number;
  bearishCount: number;
  netReturnPct: number;
  avgBodyRatio: number;
  upperWickAvg: number;
  lowerWickAvg: number;
  volumeExpansion: number;
  overlapRatio: number;
  acceptanceState: 'Price Acceptance' | 'Rejection at Highs' | 'Rejection at Lows' | 'Indecision';
  trappedSide: 'Trapped Buyers' | 'Trapped Sellers' | 'None';
  patternName: string;
  trendLabel:
    | 'Strong Uptrend'
    | 'Weak Uptrend'
    | 'Chop / Indecision'
    | 'Weak Downtrend'
    | 'Strong Downtrend';
  call: CallAction;
  setupType: 'SNIPE' | 'SCALP' | 'NONE';
  confirmed: boolean;
  actionSummary: string;
  supportingEvidence: string[];
  opposingEvidence: string[];
  whatWouldChangeView: string[];
  support: number;
  resistance: number;
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  riskReward: number;
}

export type BreathingPhase =
  | 'INHALE_COIL'
  | 'EXHALE_EXPANSION'
  | 'GASP_EXHAUSTION'
  | 'STEADY_TREND'
  | 'CHOP_SHALLOW';

export interface MarketBreathingState {
  phase: BreathingPhase;
  phaseLabel: string;
  energyScore: number; // 0-100 how loaded/coiled the move is
  compressionRatio: number; // recent range / baseline range
  volumePulse: number; // recent vol / baseline vol
  takerDeltaPct: number; // aggressive buy% - sell% (-100..+100)
  fluctuationBps: number; // avg candle range in bps
  earlyMoveBias: 'UP' | 'DOWN' | 'NEUTRAL';
  headline: string;
  earlyWarningSignals: string[];
}

export interface ConfidenceFactor {
  label: string;
  delta: number;
}

export interface BrainReport {
  id: 'kings5c' | 'breathing' | 'prosecution' | 'defense' | 'odds' | 'judge' | 'orderflow' | 'technical' | 'intelligence';
  brainName: string;
  roleLabel?: string;
  direction: 'BUY' | 'SELL' | 'WAIT' | 'ABSTAIN';
  agreement: 'AGREE' | 'DISAGREE' | 'ABSTAIN';
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  scorePct?: number; // 0-100 individual evidence strength
  dataFreshness: string;
  supportingEvidence: string[];
  opposingEvidence: string[];
  vetoIssued: boolean;
  vetoReason: string | null;
}

export interface CoinbaseFlowSnapshot {
  available: boolean;
  symbol: string;
  product?: string;
  timestamp: number;
  freshnessSec?: number;
  bestBid?: number;
  bestAsk?: number;
  spreadBps?: number;
  takerBuyUsd?: number;
  takerSellUsd?: number;
  tradeBuyPct?: number;
  takerBuyCount?: number;
  takerSellCount?: number;
  top3BidUsd?: number;
  top3AskUsd?: number;
  top3Imbalance?: number;
  flowSupportsWall?: 'BID_CONFIRMED' | 'ASK_CONFIRMED' | 'UNCONFIRMED';
  reason?: string;
}

export interface ConsensusEvaluation {
  finalCall: CallAction;
  verdictLabel?: string;
  setupType: StrategyTag | 'NONE';
  marketQuality: MarketQuality;
  vetoCount: number;
  vetoSummary: string;
  confidencePct: number; // 0-94 transparent evidence alignment score (NOT calibrated win probability)
  flipRiskPct: number; // 0-100 risk of thesis reversal (snipe gate requires < 50)
  snipeGatePassed: boolean; // >=2 supporting brains, score >=78, flipRisk <50, live liquidity, zero vetoes
  supportingBrainCount: number;
  confidenceBreakdown: ConfidenceFactor[];
  breathing: MarketBreathingState;
  bullStrengthPct: number; // Prosecution strength 0-100
  bearStrengthPct: number; // Defense strength 0-100
  brains: BrainReport[];
  whatWouldChangeView: string[];
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  riskReward: number;
}

export interface Holding {
  id: string;
  symbol: string;
  amount: number;
  avgBuyPrice: number;
  notes?: string;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: 'above' | 'below';
  targetPrice: number;
  note: string;
  enabled: boolean;
  triggeredAt: number | null;
  createdAt: number;
}

export interface FlipRecord {
  flippedAt: number;
  flipPrice: number;
  originalDirection: 'LONG' | 'SHORT';
  originalOutcomePct: number;
  newDirection: 'LONG' | 'SHORT';
  reason: string;
  newEvidence: string;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  timeframe: MarketInterval;
  strategy: StrategyTag;
  direction: 'LONG' | 'SHORT';
  status: 'OPEN' | 'CLOSED_WIN' | 'CLOSED_LOSS' | 'CLOSED_MANUAL' | 'FLIPPED';
  thesisState: 'HOLD' | 'WATCH' | 'FLIP' | 'EXIT' | 'INVALIDATED';
  marketRegime: MarketRegime;
  entryPrice: number;
  exitPrice: number | null;
  stopLossPrice: number;
  takeProfitPrice: number;
  positionUsd: number;
  feesPaidUsd: number;
  slippageUsd: number;
  pnlUsd: number;
  pnlPct: number;
  rMultiple: number;
  openedAt: number;
  closedAt: number | null;
  entryReason: string;
  supportingEvidence: string[];
  opposingEvidence: string[];
  postTradeAudit: string;
  userRating: 'up' | 'down' | null;
  userNote: string;
  flipRecord?: FlipRecord;
  originalPredictionWon?: boolean; // Never erased when flipped!
}

export interface SkipDecisionLog {
  id: string;
  symbol: string;
  timeframe: MarketInterval;
  strategy: StrategyTag;
  marketQuality: MarketQuality;
  reason: string;
  timestamp: number;
}

export interface BotConfig {
  enabled: boolean;
  startingBankrollUsd: number;
  targetBankrollUsd: number;
  preferredStakeUsd: number; // $1–$10 default preferred range
  profitOnlyAllocationPct?: number; // Profit-only position allocation, constrained to 2–5%
  roundTripFeePct: number; // e.g., 0.10%
  slippagePct: number; // e.g., 0.05%
  maxDailyLossPct: number;
  stopLossPct: number;
  takeProfitRR: number;
  maxConcurrentEntries?: number;
  strictStandDown: boolean;
  avoidHighSlippage: boolean;
  routineBriefing30s: boolean;
  btcPriorityOnly: boolean;
}

export interface PredictionMarketVenuePoly {
  available: boolean;
  title: string;
  slug: string;
  upPct: number;
  downPct: number;
  bestBidCents?: number | null;
  bestAskCents?: number | null;
  lastCents?: number | null;
  oddsSource?: 'clob-live' | 'gamma-book' | 'gamma-outcome';
  updatedAt?: string;
  volumeUsd: number;
  liquidityUsd: number;
  endTime: string;
}

export interface PredictionMarketVenueKalshi {
  available: boolean;
  ticker: string;
  floorStrike: number;
  yesPct: number;
  noPct: number;
  yesBidCents: number;
  yesAskCents: number;
  lastCents: number;
  closeTime: string;
}

export interface PredictionMarketRow {
  symbol: string;
  interval: MarketInterval;
  roundStartMs: number;
  roundEndMs: number;
  polymarket: PredictionMarketVenuePoly | null;
  kalshi: PredictionMarketVenueKalshi | null;
  crossVenueGapPts: number | null;
}

export interface PlayByPlayEvent {
  id: string;
  timestamp: number;
  symbol: string;
  timeframe: MarketInterval;
  tag: 'SNIPE' | 'SCALP' | 'FLIP' | 'HOLD' | 'EXIT' | 'SKIP' | 'ODDS' | 'GOAL';
  headline: string;
  detail: string;
  pnlUsd?: number;
  pnlPct?: number;
}

export interface CalloutPreferences {
  bigPriorityOnly: boolean; // Default true — major calls/flips/sweeps
  btcPriorityAlerts: boolean; // Default true — prioritize BTC 5m/15m
  smallUpdates: boolean; // Optional micro updates / odds moves
  tradePlayByPlay: boolean; // Paper trade entry/exit callouts
  oddsShiftAlerts: boolean; // Polymarket/Kalshi big swings
  desktopNotifications: boolean; // Browser background tab notifications
}

export interface ThreeBrainAuditResult {
  call: CallAction;
  setupType: string;
  status: string;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  confidencePct?: number;
  marketQuality: MarketQuality;
  headline: string;
  voiceAlert: string;
  breathingRead?: string;
  entryZone: string;
  takeProfitLevel: string;
  stopLossLevel: string;
  riskRewardRatio: string;
  whatWouldChangeView: string[];
  vetoSummary: string;
  brains: Array<{
    brainName: string;
    direction: string;
    agreement: string;
    confidence: string;
    dataFreshness: string;
    supportingEvidence: string[];
    opposingEvidence: string[];
    vetoIssued: boolean;
    vetoReason: string;
  }>;
  kingsStory: string;
  evolutionLesson: string;
  statisticalNote: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface VoiceLogEntry {
  id: string;
  text: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  timestamp: number;
}

export interface VaultSecurityConfig {
  enabled: boolean;
  pinHash: string | null;
  credentialId: string | null;
  biometricLabel: string | null;
}

export interface GeneratedCodeArtifact {
  title: string;
  filename: string;
  language: string;
  summary: string;
  explanation: string;
  code: string;
  nextSteps: string[];
  generatedAt: number;
  model: string;
}

export interface JarvisBackupPayload {
  schema: 'jarvis-enterprises-3.0-backup';
  exportedAt: string;
  historicalVotesCount: number;
  holdings: Holding[];
  alerts: PriceAlert[];
  botConfig: BotConfig;
  trades: PaperTrade[];
  skipLogs: SkipDecisionLog[];
  cashBalanceUsd: number;
  bestWinStreak: number;
  bestBankrollUsd: number;
}

export type ExecutionMode = 'PAPER' | 'REAL';

export type CallCategory =
  | 'SNIPE'
  | 'WHALE'
  | 'LIQUIDITY_SWEEP'
  | 'SCALP'
  | 'INITIAL_CALL';

export type CallOutcome = 'OPEN' | 'WIN' | 'LOSS' | 'VOID';

export interface TrackedCallEntry {
  id: string;
  category: CallCategory;
  mode?: ExecutionMode;
  symbol: string;
  timeframe: MarketInterval;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  targetPrice: number;
  stopPrice: number;
  exitPrice: number | null;
  confidencePct: number;
  headline: string;
  detail: string;
  source: string;
  outcome: CallOutcome;
  pnlPct: number | null;
  createdAt: number;
  resolvedAt: number | null;
}

export interface CategoryAccuracyStats {
  category: CallCategory;
  total: number;
  open: number;
  resolved: number;
  wins: number;
  losses: number;
  voids: number;
  accuracyPct: number;
  avgPnlPct: number;
  ciLowPct: number;
  ciHighPct: number;
}

export interface AccuracySummary {
  total: number;
  open: number;
  resolved: number;
  wins: number;
  losses: number;
  voids: number;
  accuracyPct: number;
  avgPnlPct: number;
  ciLowPct: number;
  ciHighPct: number;
  byCategory: Record<CallCategory, CategoryAccuracyStats>;
}

export type RiskTier = 'SAFE' | 'MODERATE' | 'RISKY';

export type StrategyFilterTag = 'SNIPE' | 'FLIP' | 'SCALP';

export interface UserPreferenceProfile {
  riskTier: RiskTier;
  allowedAssets: string[];
  allowedStrategies: StrategyFilterTag[];
  allowedTimeframes: MarketInterval[];
  minConfidencePct: number;
  minTargetPct: number;
  maxStopPct: number;
  minRiskReward: number;
  minCompositeScore: number;
  autoExecuteLoop: boolean;
  loopIntervalSec: number;
  eventOverlaysEnabled: boolean;
}

export interface SetupRiskScore {
  compositeScore: number; // 0-100
  grade: 'A+' | 'A' | 'B' | 'C' | 'SKIP';
  tierFit: RiskTier;
  passed: boolean;
  recommendedStakeMultiplier: number; // e.g., 0.5x to 1.5x
  breakdown: {
    targetScore: number; // 0-100
    stopScore: number; // 0-100
    confidenceScore: number; // 0-100
    riskRewardScore: number; // 0-100
  };
  reasons: string[];
}

export interface InitialCallMeterState {
  buyPct: number;
  sellPct: number;
  holdPct: number;
  verdict: 'BUY' | 'SELL' | 'HOLD';
  intentionalDirection: 'UP' | 'DOWN';
  convictionLabel: string;
  strengthLabel: string;
  snipePct: number;
  flipPct: number;
  fullFlipPct: number;
  scalpPct: number;
}

export interface StrategySetupCandidate {
  id: string;
  symbol: string;
  timeframe: MarketInterval;
  strategy: StrategyFilterTag;
  direction: 'BUY' | 'SELL';
  price: number;
  targetPct: number;
  stopPct: number;
  riskReward: number;
  confidencePct: number;
  flipRiskPct: number;
  headline: string;
  reason: string;
  evaluation: SetupRiskScore;
}

export interface HudOverlayEvent {
  id: string;
  kind: 'SWEEP' | 'FLIP' | 'REVERSAL' | 'WHALE';
  symbol: string;
  title: string;
  detail: string;
  triggeredAt: number;
}

export type ChartTimeframe = '1s' | '5s' | '15s' | '30s' | '1m' | '5m' | '15m';

export interface IndicatorToggles {
  ema9: boolean;
  ema21: boolean;
  sma50: boolean;
  vwap: boolean;
  bollinger: boolean;
  volume: boolean;
  rsi: boolean;
  crsi: boolean;
  sr: boolean;
  patterns: boolean;
  macd: boolean;
  signals: boolean;
}

export type ParlayFactorId = 'TREND_EMA' | 'MOMENTUM_RSI' | 'ORDERBOOK' | 'KINGS_5C' | 'SWEEP_VOL';

export interface ParlayFactorStats {
  weight: number; // Adaptive weight (0.05..0.55), normalized to sum 1.0
  correct: number;
  total: number;
  lastDelta: number;
}

export interface ParlayBrainState {
  epoch: number;
  totalResolved: number;
  wins: number;
  losses: number;
  brierSum: number;
  learningRate: number;
  factors: Record<ParlayFactorId, ParlayFactorStats>;
  lastUpdatedAt: number;
}

export interface ParlayLeg {
  id: string;
  symbol: string;
  timeframe: MarketInterval;
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  exitPrice: number | null;
  probabilityPct: number;
  impliedMultiplier: number;
  isEdgeBooster: boolean;
  factorSignals: Record<ParlayFactorId, 'UP' | 'DOWN'>;
  rationale: string;
  status: 'OPEN' | 'WIN' | 'LOSS' | 'VOID';
}

export interface ParlaySlip {
  id: string;
  title: string;
  stakeCoins: number;
  mode: ExecutionMode;
  legs: ParlayLeg[];
  combinedProbPct: number;
  correlationPenaltyPct: number;
  fairMultiplier: number;
  potentialPayoutCoins: number;
  edgeBoosterUsed: boolean;
  safetyTier: 'SHIELD' | 'BALANCED' | 'BOOSTED';
  outcome: 'OPEN' | 'WIN' | 'LOSS' | 'VOID' | 'CASHOUT';
  settledPnlCoins?: number;
  cashoutValueCoins?: number;
  isDirectBet?: boolean;
  resolutionKind?: 'FULL_PAYOUT' | 'CASHOUT' | 'LOSS' | 'VOID';
  xpAwarded: number;
  createdAt: number;
  resolvedAt: number | null;
}

export interface PromoCodeEntry {
  id: string;
  code: string;
  discountPct: number; // 0..90% preview discount on subscription tiers
  bonusCoins: number; // Instant Arcade Coins reward on redeem
  maxUses: number;
  uses: number;
  active: boolean;
  createdAt: number;
}

export interface RiskTierTuningMetrics {
  tier: RiskTier;
  wins: number;
  losses: number;
  netPnlPct: number;
  minConfidencePct: number;
  tpMultiplier: number;
  slMultiplier: number;
  volatilityCeilingPct: number;
  lastTunedAt: number;
}

export interface AdaptiveRiskTunerState {
  epoch: number;
  stressTestEnabled: boolean;
  totalAdapted: number;
  tiers: Record<RiskTier, RiskTierTuningMetrics>;
  lastDirectiveLabel: string;
}

export interface ArcadeProfileState {
  arcadeCoins: number;
  xp: number;
  currentStreak: number;
  bestStreak: number;
  slipsPlayed: number;
  slipsWon: number;
  chartSignalsTested: number;
  unlockedBadges: string[];
  dailyClaimedDate: string | null;
  waitlistEmail: string | null;
  activePromoCode?: string | null;
  activeDiscountPct?: number;
}

export interface PublicChannelAlert {
  id: string;
  kind: 'SIGNAL' | 'WHALE' | 'SWEEP' | 'SNIPE' | 'ANNOUNCEMENT' | 'SYSTEM';
  author: string;
  symbol?: string;
  timeframe?: MarketInterval;
  direction?: 'BUY' | 'SELL' | 'HOLD';
  confidencePct?: number;
  text: string;
  timestamp: number;
}

export interface CopilotSignalEvent {
  id: string;
  symbol: string;
  timeframe: MarketInterval;
  direction: 'BUY' | 'SELL' | 'HOLD';
  confidencePct: number;
  entryNote: string;
  stopLossNote: string;
  takeProfitNote: string;
  rationale: string;
  source: 'SCREEN_VISION' | 'VOICE_LIVE';
  timestamp: number;
}

export type ActiveTab =
  | 'overview'
  | 'initial-calls'
  | 'strategies'
  | 'parlays'
  | 'accuracy'
  | 'arena'
  | 'pro'
  | 'live5m'
  | 'live15m'
  | 'terminal'
  | 'kings5c'
  | 'council'
  | 'bible'
  | 'bot'
  | 'chat'
  | 'portfolio'
  | 'alerts'
  | 'review'
  | 'architect';
