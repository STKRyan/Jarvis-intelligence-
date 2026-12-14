import { useEffect, useState } from 'react';
import type { Candle, MarketPrice } from '../types/jarvis';

export interface BtcMarketSnapshot {
  eventId: string;
  timestamp: number;
  symbol: 'BTC';
  price: number;
  candles5m?: Candle[];
  candles15m?: Candle[];
  orderBook?: { bids?: Array<[number, number]>; asks?: Array<[number, number]> };
  exchange?: Record<string, unknown>;
  coinbase?: Record<string, unknown>;
  analysis?: Record<string, unknown>;
}

type MarketStreamConnection = {
  connected: boolean;
  source?: string;
  timestamp?: number;
};

export function useMarketStream() {
  const [prices, setPrices] = useState<Record<string, MarketPrice>>({});
  const [connected, setConnected] = useState(false);
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null);
  const [btcSnapshot, setBtcSnapshot] = useState<BtcMarketSnapshot | null>(null);

  useEffect(() => {
    const source = new EventSource('/api/market/stream');
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    source.addEventListener('connection', (rawEvent) => {
      try {
        const message = JSON.parse((rawEvent as MessageEvent).data) as MarketStreamConnection;
        setConnected(Boolean(message.connected));
      } catch {
        setConnected(false);
      }
    });

    source.addEventListener('btc-market-snapshot', (rawEvent) => {
      try {
        const snapshot = JSON.parse((rawEvent as MessageEvent).data) as BtcMarketSnapshot;
        if (snapshot.symbol !== 'BTC' || !Number.isFinite(snapshot.price) ||
            !Number.isFinite(snapshot.timestamp)) return;
        setBtcSnapshot(snapshot);
        setPrices((current) => ({
          ...current,
          BTC: {
            price: snapshot.price,
            change24h: current.BTC?.change24h ?? 0,
            volume24h: current.BTC?.volume24h ?? 0,
          },
        }));
        setLastMessageAt(snapshot.timestamp);
        setConnected(true);
      } catch {
        // Ignore malformed publisher events; EventSource remains available for the next frame.
      }
    });

    return () => source.close();
  }, []);

  return { prices, connected, lastMessageAt, btcSnapshot };
}
