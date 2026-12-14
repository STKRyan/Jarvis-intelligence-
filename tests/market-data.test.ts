import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MarketDataHub } from '../src/server/market-data-hub.ts';

function makeCandles(minutes: number) {
  return Array.from({ length: 140 }, (_, i) => {
    const close = 100 + i * 0.08 + Math.sin(i / 4);
    const time = Date.UTC(2026, 11, 1, 0, i * minutes);
    return {
      time,
      open: close - 0.12,
      high: close + 0.45,
      low: close - 0.4,
      close,
      volume: 100 + (i % 9) * 15,
      closeTime: time + minutes * 60_000 - 1,
      closed: true,
    };
  });
}

test('canonical market hub computes analysis once and emits a dashboard snapshot', () => {
  const hub = new MarketDataHub();
  let emitted: any = null;
  hub.once('snapshot', (snapshot) => { emitted = snapshot; });
  const snapshot = hub.ingest({
    event_type: 'market_data_snapshot',
    schema_version: 1,
    asset: 'BTC',
    timestamp: Date.now(),
    source: 'btc-safe-trader-v2/binance-live-tape',
    timeframes: {
      '5m': { candles: makeCandles(5) },
      '15m': { candles: makeCandles(15) },
    },
    exchange: { last_price: 111.2, top5_bid_levels: [], top5_ask_levels: [] },
    coinbase: { available: true, bid: 111.1, ask: 111.3 },
  });

  assert.equal(emitted.asset, 'BTC');
  assert.equal(snapshot.price, 111.2);
  assert.equal(snapshot.timeframes['5m'].candles.length, 140);
  assert.equal(typeof snapshot.timeframes['5m'].analysis.latest.rsi, 'number');
  assert.equal(typeof snapshot.timeframes['5m'].analysis.latest.connorsRsi, 'number');
  assert.equal(snapshot.timeframes['15m'].chartDatasets.length, 6);
  assert.equal(typeof snapshot.timeframes['15m'].analysis.latest.vwap, 'number');
  assert.equal(snapshot.discordEmbeds.length, 1);
  assert.equal(hub.getPrices().BTC.price, 111.2);
});

test('canonical market hub rejects unsupported assets and incomplete timeframe payloads', () => {
  const hub = new MarketDataHub();
  assert.throws(() => hub.ingest({
    asset: 'GOLD',
    timeframes: { '5m': { candles: makeCandles(5) }, '15m': { candles: makeCandles(15) } },
  } as any), /Unsupported market asset/);
  assert.throws(() => hub.ingest({
    asset: 'BTC',
    timeframes: { '5m': { candles: makeCandles(5) } },
  } as any), /Both 5m and 15m/);
});
