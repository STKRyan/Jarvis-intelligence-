# Canonical market-data service

The website is a consumer of the existing `btc-safe-trader-v2` market-data producer. It does not poll a second spot-price provider for its dashboard market state.

## Ingress

The existing `multi-asset-paper-scanner` worker posts authenticated JSON snapshots to:

`POST /api/internal/market-data`

Authentication header:

`x-jarvis-market-token: <JARVIS_MARKET_DATA_TOKEN>`

The token must be identical on the scanner worker and this web service. The payload contains the asset, source timestamp, separate 5m and 15m OHLCV candles, Binance live-tape order-flow/book evidence, and independent Coinbase order-flow evidence.

## Fan-out

- `GET /api/market/snapshot?symbol=BTC` returns the latest enriched snapshot.
- `GET /api/market/discord-preview?symbol=BTC` returns Discord embed formatting and Chart.js-compatible datasets.
- `/ws/market` streams `market-ticker` and `market-snapshot` frames to the dashboard.
- Existing market prices, klines, depth, Coinbase evidence, and scanner routes read from the same in-memory hub.
- A dedicated `DISCORD_MARKET_CHART_WEBHOOK_URL` publishes one edited multi-asset chart-board message on a 15-second cadence. The existing `DISCORD_BTC_CHART_WEBHOOK_URL` may be used as a fallback.

Polymarket and Kalshi contract quotes remain separate venue-specific data because they represent prediction-market contracts, not spot prices.

## Analysis

Each accepted snapshot is analyzed once for RSI, Connors RSI, SMA/EMA, relative volume, pivot support/resistance, and double-top/bottom patterns. The same enriched result is sent to the web dashboard and Discord formatter. Missing or stale evidence is not replaced with invented prices. This service remains paper-only and does not execute trades.
