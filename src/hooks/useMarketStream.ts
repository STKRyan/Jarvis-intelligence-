import { useEffect, useRef, useState } from 'react';
import type { CoinbaseFlowSnapshot, Candle, MarketInterval, MarketPrice } from '../types/jarvis';

export interface MarketStreamSnapshot {
  asset: string;
  timestamp: number;
  source: string;
  price: number;
  exchange: Record<string, unknown>;
  coinbase: Record<string, unknown> & Partial<CoinbaseFlowSnapshot>;
  timeframes: Record<MarketInterval, { candles: Candle[]; analysis: any; chartDatasets: unknown[] }>;
  discordEmbeds: Array<Record<string, unknown>>;
}

type MarketStreamMessage =
  | { type: 'connection'; connected: boolean; source: string; timestamp: number }
  | { type: 'market-ticker'; source: string; timestamp: number; prices: Record<string, MarketPrice> }
  | { type: 'market-snapshot'; timestamp: number; snapshot: MarketStreamSnapshot };

export function useMarketStream() {
  const [prices, setPrices] = useState<Record<string, MarketPrice>>({});
  const [snapshots, setSnapshots] = useState<Record<string, MarketStreamSnapshot>>({});
  const [connected, setConnected] = useState(false);
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null);
  const retryDelay = useRef(1_000);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws/market`);

      socket.onopen = () => {
        retryDelay.current = 1_000;
        setConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as MarketStreamMessage;
          setLastMessageAt(typeof message.timestamp === 'number' ? message.timestamp : Date.now());
          if (message.type === 'connection') {
            setConnected(message.connected);
            return;
          }
          if (message.type === 'market-ticker' && message.prices) {
            setPrices((current) => ({ ...current, ...message.prices }));
            setConnected(true);
            return;
          }
          if (message.type === 'market-snapshot' && message.snapshot?.asset) {
            setSnapshots((current) => ({ ...current, [message.snapshot.asset]: message.snapshot }));
            setConnected(true);
          }
        } catch {
          // Ignore malformed frames; the next valid exchange tick will recover state.
        }
      };

      socket.onerror = () => {
        setConnected(false);
        socket?.close();
      };

      socket.onclose = () => {
        setConnected(false);
        if (disposed) return;
        retryTimer = window.setTimeout(connect, retryDelay.current);
        retryDelay.current = Math.min(retryDelay.current * 2, 30_000);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, []);

  return { prices, snapshots, connected, lastMessageAt };
}
