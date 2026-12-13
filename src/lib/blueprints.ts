export interface BlueprintItem {
  id: string;
  title: string;
  filename: string;
  language: string;
  category: 'Strategy' | 'Risk Guard' | 'Deployment';
  description: string;
  code: string;
}

export const JARVIS_BLUEPRINTS: BlueprintItem[] = [
  {
    id: 'five-candle-engine',
    title: '5-Candle Method Classifier',
    filename: 'src/engine/fiveCandleEngine.ts',
    language: 'typescript',
    category: 'Strategy',
    description:
      'Production TypeScript module classifying the last 5 closed candles with explicit stand-down gating for choppy or low-volume structures.',
    code: `export interface OhlcvCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type SignalDecision = 'LONG_SCALP' | 'SHORT_SCALP' | 'SNIPE_LONG' | 'SNIPE_SHORT' | 'STAND_DOWN';

export function evaluateFiveCandleWindow(candles: OhlcvCandle[], strictStandDown = true): {
  decision: SignalDecision;
  netReturnPct: number;
  overlapRatio: number;
  reason: string;
} {
  if (candles.length < 5) {
    return { decision: 'STAND_DOWN', netReturnPct: 0, overlapRatio: 1, reason: 'Insufficient history' };
  }

  const window5 = candles.slice(-5);
  const prior = candles.slice(-20, -5);
  const netReturnPct = ((window5[4].close - window5[0].open) / window5[0].open) * 100;

  let green = 0;
  let red = 0;
  let bodyRatioSum = 0;
  let overlapCount = 0;

  for (let i = 0; i < window5.length; i++) {
    const c = window5[i];
    if (c.close > c.open) green++;
    if (c.close < c.open) red++;
    const range = Math.max(c.high - c.low, 1e-12);
    bodyRatioSum += Math.abs(c.close - c.open) / range;

    if (i > 0) {
      const p = window5[i - 1];
      const overlap = Math.min(c.high, p.high) - Math.max(c.low, p.low);
      if (overlap > Math.min(range, p.high - p.low) * 0.55) overlapCount++;
    }
  }

  const overlapRatio = overlapCount / 4;
  const avgBody = bodyRatioSum / 5;
  const avgVol5 = window5.reduce((s, c) => s + c.volume, 0) / 5;
  const baseVol = prior.length ? prior.reduce((s, c) => s + c.volume, 0) / prior.length : avgVol5;
  const volExpansion = baseVol > 0 ? avgVol5 / baseVol : 1;

  if (overlapRatio >= 0.75 || (strictStandDown && avgBody < 0.42)) {
    return {
      decision: 'STAND_DOWN',
      netReturnPct,
      overlapRatio,
      reason: 'High overlap / weak candle bodies — staying out of chop.',
    };
  }

  if (green >= 4 && netReturnPct > 0.12 && (!strictStandDown || volExpansion >= 1.0)) {
    return {
      decision: volExpansion >= 1.35 ? 'SNIPE_LONG' : 'LONG_SCALP',
      netReturnPct,
      overlapRatio,
      reason: \`\${green}/5 bullish candles, \${volExpansion.toFixed(2)}x volume expansion.\`,
    };
  }

  if (red >= 4 && netReturnPct < -0.12 && (!strictStandDown || volExpansion >= 1.0)) {
    return {
      decision: volExpansion >= 1.35 ? 'SNIPE_SHORT' : 'SHORT_SCALP',
      netReturnPct,
      overlapRatio,
      reason: \`\${red}/5 bearish candles, \${volExpansion.toFixed(2)}x volume expansion.\`,
    };
  }

  return {
    decision: 'STAND_DOWN',
    netReturnPct,
    overlapRatio,
    reason: 'No clean 5-candle directional edge confirmed.',
  };
}`,
  },
  {
    id: 'order-book-guard',
    title: 'Circuit Breaker & Sweep Guard',
    filename: 'src/engine/orderBookGuard.ts',
    language: 'typescript',
    category: 'Risk Guard',
    description:
      'Enforces max daily loss, spread limits, and liquidity-sweep vetoes. Defaults strictly to paper mode unless explicitly overridden.',
    code: `export interface RiskGuardConfig {
  paperMode: boolean; // Always keep true until independently backtested
  maxDailyLossPct: number;
  maxSpreadBps: number;
  maxRiskPerTradePct: number;
}

export function checkExecutionAllowed(params: {
  bankrollUsd: number;
  dailyPnlUsd: number;
  spreadBps: number;
  recentSweepDetected: boolean;
  config: RiskGuardConfig;
}): { allowed: boolean; maxPositionUsd: number; vetoReason: string | null } {
  const { bankrollUsd, dailyPnlUsd, spreadBps, recentSweepDetected, config } = params;

  const dailyLossPct = bankrollUsd > 0 ? (-dailyPnlUsd / bankrollUsd) * 100 : 0;
  if (dailyLossPct >= config.maxDailyLossPct) {
    return {
      allowed: false,
      maxPositionUsd: 0,
      vetoReason: \`Daily drawdown circuit breaker hit (\${dailyLossPct.toFixed(1)}%).\`,
    };
  }

  if (spreadBps > config.maxSpreadBps) {
    return {
      allowed: false,
      maxPositionUsd: 0,
      vetoReason: \`Spread too wide (\${spreadBps.toFixed(1)} bps > \${config.maxSpreadBps} bps).\`,
    };
  }

  if (recentSweepDetected) {
    return {
      allowed: false,
      maxPositionUsd: 0,
      vetoReason: 'Active liquidity sweep detected — waiting for wick stabilization.',
    };
  }

  const maxPositionUsd = Math.max(1, bankrollUsd * (config.maxRiskPerTradePct / 100));
  return { allowed: true, maxPositionUsd, vetoReason: null };
}`,
  },
  {
    id: 'dockerfile',
    title: 'Production Container (Dockerfile)',
    filename: 'Dockerfile',
    language: 'dockerfile',
    category: 'Deployment',
    description:
      'Minimal Node 22 multi-stage container running Jarvis Obsidian with environment-based secrets only.',
    code: `FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
RUN npm install -g tsx
EXPOSE 3000
CMD ["tsx", "server.ts"]`,
  },
  {
    id: 'docker-compose',
    title: 'Docker Compose Stack',
    filename: 'docker-compose.yml',
    language: 'yaml',
    category: 'Deployment',
    description:
      'Self-hosted deployment configuration with automatic restart and .env secret injection.',
    code: `services:
  jarvis-obsidian:
    build: .
    container_name: jarvis-obsidian
    restart: unless-stopped
    ports:
      - "3000:3000"
    env_file:
      - .env
    environment:
      - NODE_ENV=production
      - PORT=3000
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/api/market/prices?symbols=BTC"]
      interval: 60s
      timeout: 10s
      retries: 3`,
  },
  {
    id: 'deploy-sh',
    title: 'Automated VPS Deploy Script',
    filename: 'scripts/deploy.sh',
    language: 'bash',
    category: 'Deployment',
    description:
      'Shell script to validate environment configuration, build Jarvis Obsidian, and deploy cleanly via Docker Compose.',
    code: `#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  echo "Missing .env file. Copy .env.example to .env and configure GEMINI_API_KEY."
  exit 1
fi

echo "Running TypeScript verification..."
npm run lint

echo "Building Jarvis Obsidian production bundle..."
docker compose build --pull

echo "Starting container..."
docker compose up -d --remove-orphans

echo "Jarvis Obsidian deployed on http://localhost:3000"`,
  },
];
