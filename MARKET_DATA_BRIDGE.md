# Canonical market-data service

The existing `Jarvis-enterpris` web service owns the canonical public market feed. It polls Binance public 5m/15m OHLCV and 24-hour ticker data for the seven tracked assets, then fetches Binance depth and independent Coinbase public order-flow for the currently active dashboard asset.

## Single-source flow

1. `MarketDataHub` refreshes the seven-asset spot/candle cache on a 5-second cadence.
2. The hub computes RSI, Connors RSI, SMA/EMA, session-anchored VWAP, relative volume, pivot support/resistance, and double-top/bottom state once per accepted update.
3. The same enriched snapshot is broadcast through the existing dashboard `/ws/market` WebSocket.
4. The same snapshot is formatted into a compact multi-asset Discord chart-board embed and edited on a 15-second cadence.
5. Dashboard prices, klines, depth, Coinbase evidence, scanner rows, and Discord `/alert` all read from the same hub.

Polymarket and Kalshi contract odds remain separate venue-specific feeds because they represent prediction contracts rather than spot prices.

## Render configuration

No additional Render service, worker, secret, or paid upgrade is required. The chart board uses `DISCORD_MARKET_CHART_WEBHOOK_URL` if configured, and otherwise falls back to the existing `DISCORD_WEBHOOK_URL`.

The old `btc-safe-trader-v2` multi-asset worker is not required for this web feed. It remains separate and is not resumed or modified by this integration.

## Safety

The service uses public read-only market endpoints. It does not place orders, alter paper-trade history, or invent prices when feeds are unavailable. Missing exchange history remains warming/unavailable until a valid feed response arrives.
