import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  UTCTimestamp,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { Activity, Compass, PlusCircle, Target } from 'lucide-react';
import {
  Candle,
  ChartTimeframe,
  IndicatorToggles,
  MarketPrice,
  TRACKED_MARKETS,
} from '../types/jarvis';
import { computeAllIndicators } from '../lib/indicators';
import { formatPriceRaw } from '../lib/marketEngine';

interface InstitutionalChartProps {
  symbol: string;
  prices: Record<string, MarketPrice>;
  candles5m: Candle[];
  candles15m: Candle[];
  onSelectSymbol: (sym: string) => void;
  onSendSignalToParlay?: (sym: string, dir: 'UP' | 'DOWN', tf: '5m' | '15m') => void;
  onIndicatorTested?: () => void;
}

const CHART_TIMEFRAMES: ChartTimeframe[] = ['1s', '5s', '15s', '30s', '1m', '5m', '15m'];

const SUB_MINUTE_MS: Record<string, number> = {
  '1s': 1000,
  '5s': 5000,
  '15s': 15000,
  '30s': 30000,
};

function toUniqueAscTimeSeries<T extends { time: UTCTimestamp }>(rows: T[]): T[] {
  const map = new Map<number, T>();
  for (const r of rows) {
    if (!Number.isFinite(r.time)) continue;
    map.set(r.time, r);
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

export const InstitutionalChart: React.FC<InstitutionalChartProps> = ({
  symbol,
  prices,
  candles5m,
  candles15m,
  onSelectSymbol,
  onSendSignalToParlay,
  onIndicatorTested,
}) => {
  const [chartTf, setChartTf] = useState<ChartTimeframe>('5m');
  const [candles1m, setCandles1m] = useState<Candle[]>([]);
  const [tickCandles, setTickCandles] = useState<Candle[]>([]);
  const [loading1m, setLoading1m] = useState(false);

  const [toggles, setToggles] = useState<IndicatorToggles>({
    ema9: true,
    ema21: true,
    sma50: false,
    vwap: true,
    bollinger: false,
    volume: true,
    rsi: true,
    crsi: true,
    sr: true,
    patterns: true,
    macd: false,
    signals: true,
  });

  const [tooltip, setTooltip] = useState<{
    timeLabel: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    rsi: number | null;
    crsi: number | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema9Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma50Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const patternUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const patternLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const crsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const dynamicPriceLinesRef = useRef<IPriceLine[]>([]);

  const liveSpot = prices[symbol]?.price ?? 0;

  // Fetch real exchange 1m klines when viewing 1m or seeding sub-minute tick bars
  useEffect(() => {
    const needs1m = chartTf === '1m' || Boolean(SUB_MINUTE_MS[chartTf]);
    if (!needs1m) return;
    let cancelled = false;
    setLoading1m(true);
    const load = async () => {
      try {
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=1m&limit=90`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { candles?: Candle[] };
        if (!cancelled && Array.isArray(data.candles) && data.candles.length > 0) {
          setCandles1m(data.candles);
        }
      } catch {
        // Keep last good candles
      } finally {
        if (!cancelled) setLoading1m(false);
      }
    };
    void load();
    const id = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [symbol, chartTf]);

  useEffect(() => {
    setTickCandles([]);
  }, [symbol, chartTf]);

  // Real-time live tick aggregation for 1s, 5s, 15s, 30s timeframes
  useEffect(() => {
    const bucketMs = SUB_MINUTE_MS[chartTf];
    if (!bucketMs || liveSpot <= 0) return;

    const tick = () => {
      const now = Date.now();
      const bucketStart = Math.floor(now / bucketMs) * bucketMs;
      setTickCandles((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.time === bucketStart) {
          const updated: Candle = {
            ...last,
            high: Math.max(last.high, liveSpot),
            low: Math.min(last.low, liveSpot),
            close: liveSpot,
            volume: last.volume + Math.max(0.05, Math.abs(liveSpot - last.close) * 10 + 0.12),
          };
          return [...prev.slice(0, -1), updated];
        }
        const openPx = last ? last.close : liveSpot;
        return [
          ...prev.slice(-119),
          {
            time: bucketStart,
            open: openPx,
            high: Math.max(openPx, liveSpot),
            low: Math.min(openPx, liveSpot),
            close: liveSpot,
            volume: 0.25,
            closeTime: bucketStart + bucketMs - 1,
          },
        ];
      });
    };

    tick();
    const id = window.setInterval(tick, Math.min(1000, bucketMs));
    return () => window.clearInterval(id);
  }, [chartTf, liveSpot]);

  const activeCandles = useMemo(() => {
    const raw = SUB_MINUTE_MS[chartTf]
      ? [...candles1m.slice(-Math.max(0, 48 - tickCandles.length)), ...tickCandles]
      : chartTf === '1m'
      ? candles1m.length
        ? candles1m
        : candles5m
      : chartTf === '15m'
      ? candles15m
      : candles5m;

    const bySec = new Map<number, Candle>();
    for (const c of raw) {
      if (!Number.isFinite(c.time) || !Number.isFinite(c.close)) continue;
      const sec = Math.floor(c.time / 1000);
      bySec.set(sec, { ...c, time: sec * 1000 });
    }
    return Array.from(bySec.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c);
  }, [chartTf, candles1m, candles5m, candles15m, tickCandles]);

  const indicators = useMemo(() => computeAllIndicators(activeCandles), [activeCandles]);
  const meter = indicators.meter;
  const activeCandlesRef = useRef<Candle[]>(activeCandles);
  const indicatorsRef = useRef(indicators);
  activeCandlesRef.current = activeCandles;
  indicatorsRef.current = indicators;

  // Create TradingView Lightweight Charts v5 instance ONCE with fixed 3-pane zero-shift layout
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height: 520,
      layout: {
        background: { type: ColorType.Solid, color: '#06080E' },
        textColor: '#94A3B8',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
        panes: {
          separatorColor: 'rgba(0, 212, 255, 0.22)',
          separatorHoverColor: 'rgba(0, 212, 255, 0.5)',
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.045)' },
        horzLines: { color: 'rgba(255,255,255,0.045)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(0, 212, 255, 0.45)', style: LineStyle.Dashed },
        horzLine: { color: 'rgba(0, 212, 255, 0.45)', style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: 'rgba(255,255,255,0.1)',
      },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.1)',
        timeVisible: true,
        secondsVisible: true,
      },
    });

    // Pane 0: Candlesticks + Overlays + Geometric Pattern Trendlines + Auto S/R + Markers
    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor: '#00F090',
        downColor: '#FF2A4D',
        borderUpColor: '#00F090',
        borderDownColor: '#FF2A4D',
        wickUpColor: '#00F090',
        wickDownColor: '#FF2A4D',
      },
      0
    );
    const ema9 = chart.addSeries(
      LineSeries,
      { color: '#00D4FF', lineWidth: 2, priceLineVisible: false, lastValueVisible: false },
      0
    );
    const ema21 = chart.addSeries(
      LineSeries,
      { color: '#FF6A00', lineWidth: 2, priceLineVisible: false, lastValueVisible: false },
      0
    );
    const sma50 = chart.addSeries(
      LineSeries,
      { color: '#B388FF', lineWidth: 1, priceLineVisible: false, lastValueVisible: false },
      0
    );
    const vwap = chart.addSeries(
      LineSeries,
      {
        color: '#FFB800',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    );
    const bbUpper = chart.addSeries(
      LineSeries,
      {
        color: 'rgba(0,212,255,0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    );
    const bbLower = chart.addSeries(
      LineSeries,
      {
        color: 'rgba(0,212,255,0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    );
    // Custom geometric pattern trendline overlays (mapped directly on Pane 0 canvas)
    const patternUpper = chart.addSeries(
      LineSeries,
      {
        color: '#E6C67E',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      },
      0
    );
    const patternLower = chart.addSeries(
      LineSeries,
      {
        color: '#E6C67E',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      },
      0
    );

    const markersPlugin = createSeriesMarkers(candleSeries, []);

    // Pane 1: Dedicated Dual Oscillator Pane (RSI 14 + Connors RSI with 90/70/30/10 bands)
    const rsiSeries = chart.addSeries(
      LineSeries,
      { color: '#B388FF', lineWidth: 2, priceLineVisible: false, title: 'RSI' },
      1
    );
    const crsiSeries = chart.addSeries(
      LineSeries,
      {
        color: '#00D4FF',
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        priceLineVisible: false,
        title: 'CRSI',
      },
      1
    );
    [
      { price: 90, color: 'rgba(255, 42, 77, 0.7)', title: '90' },
      { price: 70, color: 'rgba(255, 184, 0, 0.45)', title: '70' },
      { price: 30, color: 'rgba(0, 212, 255, 0.45)', title: '30' },
      { price: 10, color: 'rgba(0, 240, 144, 0.7)', title: '10' },
    ].forEach((lvl) => {
      rsiSeries.createPriceLine({
        price: lvl.price,
        color: lvl.color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: lvl.price === 90 || lvl.price === 10,
        title: lvl.title,
      });
    });

    // Pane 2: Dedicated Volume Histogram Pane
    const volumeSeries = chart.addSeries(
      HistogramSeries,
      { priceFormat: { type: 'volume' }, priceLineVisible: false },
      2
    );

    const panes = chart.panes();
    if (panes[0]) panes[0].setStretchFactor(3.3);
    if (panes[1]) panes[1].setStretchFactor(1.15);
    if (panes[2]) panes[2].setStretchFactor(0.9);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setTooltip(null);
        return;
      }
      const list = activeCandlesRef.current;
      const idx = list.findIndex((c) => Math.floor(c.time / 1000) === param.time);
      if (idx < 0) return;
      const bar = list[idx];
      setTooltip({
        timeLabel: new Date(bar.time).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        rsi: indicatorsRef.current.rsi14[idx] ?? null,
        crsi: indicatorsRef.current.connorsRsi[idx] ?? null,
      });
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        chart.applyOptions({ width: w });
      }
    });
    resizeObserver.observe(el);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema9Ref.current = ema9;
    ema21Ref.current = ema21;
    sma50Ref.current = sma50;
    vwapRef.current = vwap;
    bbUpperRef.current = bbUpper;
    bbLowerRef.current = bbLower;
    patternUpperRef.current = patternUpper;
    patternLowerRef.current = patternLower;
    rsiSeriesRef.current = rsiSeries;
    crsiSeriesRef.current = crsiSeries;
    volumeSeriesRef.current = volumeSeries;
    markersPluginRef.current = markersPlugin;

    return () => {
      resizeObserver.disconnect();
      dynamicPriceLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Sync live data, geometric pattern lines, Auto S/R lines, Exit lines & Connors RSI cleanly in-place
  useEffect(() => {
    const cs = candleSeriesRef.current;
    if (!cs) return;

    const candleData = toUniqueAscTimeSeries(
      activeCandles.map((c) => ({
        time: Math.floor(c.time / 1000) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );
    cs.setData(candleData);

    const buildLine = (arr: Array<number | null>) =>
      toUniqueAscTimeSeries(
        activeCandles
          .map((c, idx) =>
            arr[idx] !== null && Number.isFinite(arr[idx])
              ? { time: Math.floor(c.time / 1000) as UTCTimestamp, value: arr[idx] as number }
              : null
          )
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );

    ema9Ref.current?.setData(toggles.ema9 ? buildLine(indicators.ema9) : []);
    ema21Ref.current?.setData(toggles.ema21 ? buildLine(indicators.ema21) : []);
    sma50Ref.current?.setData(toggles.sma50 ? buildLine(indicators.sma50) : []);
    vwapRef.current?.setData(toggles.vwap ? buildLine(indicators.vwap) : []);
    bbUpperRef.current?.setData(toggles.bollinger ? buildLine(indicators.bbUpper) : []);
    bbLowerRef.current?.setData(toggles.bollinger ? buildLine(indicators.bbLower) : []);

    // Geometric pattern upper & lower trendline overlays
    if (toggles.patterns && indicators.pattern) {
      const pColor =
        indicators.pattern.bias === 'BULLISH'
          ? '#00F090'
          : indicators.pattern.bias === 'BEARISH'
          ? '#FF2A4D'
          : '#E6C67E';
      patternUpperRef.current?.applyOptions({ color: pColor });
      patternLowerRef.current?.applyOptions({ color: pColor });
      patternUpperRef.current?.setData(
        toUniqueAscTimeSeries(
          indicators.pattern.upperLine.map((pt) => ({
            time: Math.floor(pt.time / 1000) as UTCTimestamp,
            value: pt.value,
          }))
        )
      );
      patternLowerRef.current?.setData(
        toUniqueAscTimeSeries(
          indicators.pattern.lowerLine.map((pt) => ({
            time: Math.floor(pt.time / 1000) as UTCTimestamp,
            value: pt.value,
          }))
        )
      );
    } else {
      patternUpperRef.current?.setData([]);
      patternLowerRef.current?.setData([]);
    }

    // Clear previous Auto S/R + Exact Exit/Stop lines cleanly before redrawing
    for (const line of dynamicPriceLinesRef.current) {
      try {
        cs.removePriceLine(line);
      } catch {
        // Already removed
      }
    }
    const nextLines: IPriceLine[] = [];

    if (toggles.sr) {
      for (const lvl of indicators.srLevels) {
        nextLines.push(
          cs.createPriceLine({
            price: lvl.price,
            color:
              lvl.kind === 'RESISTANCE'
                ? 'rgba(255, 42, 77, 0.55)'
                : 'rgba(0, 240, 144, 0.55)',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: lvl.label,
          })
        );
      }
    }

    if (toggles.signals && indicators.meter) {
      nextLines.push(
        cs.createPriceLine({
          price: indicators.meter.exitTargetPrice,
          color: '#00F090',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'EXIT TP',
        })
      );
      nextLines.push(
        cs.createPriceLine({
          price: indicators.meter.stopLossPrice,
          color: '#FF2A4D',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'STOP',
        })
      );
    }
    dynamicPriceLinesRef.current = nextLines;

    rsiSeriesRef.current?.setData(toggles.rsi ? buildLine(indicators.rsi14) : []);
    crsiSeriesRef.current?.setData(toggles.crsi ? buildLine(indicators.connorsRsi) : []);
    volumeSeriesRef.current?.setData(
      toggles.volume
        ? toUniqueAscTimeSeries(
            activeCandles.map((c) => ({
              time: Math.floor(c.time / 1000) as UTCTimestamp,
              value: Math.max(0.01, c.volume || 0),
              color: c.close >= c.open ? 'rgba(0,240,144,0.52)' : 'rgba(255,42,77,0.52)',
            }))
          )
        : []
    );

    if (markersPluginRef.current) {
      if (toggles.signals) {
        const markers: SeriesMarker<Time>[] = indicators.signals
          .map((sig) => ({
            time: Math.floor(sig.time / 1000) as UTCTimestamp,
            position:
              sig.side === 'BUY'
                ? ('belowBar' as const)
                : sig.side === 'SELL'
                ? ('aboveBar' as const)
                : ('inBar' as const),
            color:
              sig.side === 'BUY'
                ? '#00F090'
                : sig.side === 'SELL'
                ? '#FF2A4D'
                : '#FFB800',
            shape:
              sig.side === 'BUY'
                ? ('arrowUp' as const)
                : sig.side === 'SELL'
                ? ('arrowDown' as const)
                : ('circle' as const),
            text: sig.label,
          }))
          .sort((a, b) => Number(a.time) - Number(b.time));
        markersPluginRef.current.setMarkers(markers);
      } else {
        markersPluginRef.current.setMarkers([]);
      }
    }

    if (candleData.length > 0 && chartRef.current) {
      chartRef.current.timeScale().fitContent();
    }
  }, [activeCandles, indicators, toggles]);

  const toggleIndicator = (key: keyof IndicatorToggles) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
    onIndicatorTested?.();
  };

  const isTickTf = Boolean(SUB_MINUTE_MS[chartTf]);
  const lastBar = activeCandles[activeCandles.length - 1] ?? null;
  const displayTip =
    tooltip ??
    (lastBar
      ? {
          timeLabel: new Date(lastBar.time).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
          volume: lastBar.volume,
          rsi: indicators.rsi14[indicators.rsi14.length - 1] ?? null,
          crsi: indicators.connorsRsi[indicators.connorsRsi.length - 1] ?? null,
        }
      : null);

  const needlePct = meter ? Math.max(2, Math.min(98, (meter.score + 100) / 2)) : 50;

  return (
    <div className="hud-glass hud-corner-frame rounded-xl p-4 sm:p-5 space-y-3">
      {/* Header: Multi-Asset Switcher + 1s–15m Timeframes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 mr-1 font-mono text-xs font-bold text-[#00D4FF]">
            <Activity className="h-4 w-4" />
            <span>TRADINGVIEW HUD</span>
          </span>
          {TRACKED_MARKETS.map((m) => (
            <button
              key={m.symbol}
              type="button"
              onClick={() => onSelectSymbol(m.symbol)}
              className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                symbol === m.symbol
                  ? 'bg-[#FF2A4D] text-white shadow-[0_0_14px_rgba(255,42,77,0.4)]'
                  : 'border border-white/[0.08] bg-black/45 text-slate-400 hover:text-white'
              }`}
            >
              {m.symbol}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {CHART_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setChartTf(tf)}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                chartTf === tf
                  ? 'bg-[#00D4FF] text-[#040508]'
                  : 'border border-white/[0.08] bg-black/45 text-slate-400 hover:text-white'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* CONSOLIDATED DYNAMIC SIGNAL METER (Fixed-height slot -> zero layout shift) */}
      <div className="rounded-lg border border-white/[0.09] bg-black/50 p-3 space-y-2.5 min-h-[112px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-extrabold whitespace-nowrap"
              style={{
                borderColor: meter?.accentHex ?? '#00D4FF',
                color: meter?.accentHex ?? '#00D4FF',
                backgroundColor: 'rgba(255,255,255,0.04)',
              }}
            >
              <Target className="h-3.5 w-3.5" />
              <span>{meter?.phaseLabel ?? 'CALIBRATING'}</span>
            </span>
            {meter && (
              <span className="font-mono text-xs font-bold text-white tabular-nums">
                {meter.confidencePct}%
              </span>
            )}
            {indicators.pattern && (
              <span className="inline-flex items-center gap-1 rounded border border-[#E6C67E]/40 bg-[#E6C67E]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#E6C67E] whitespace-nowrap">
                <Compass className="h-3 w-3" />
                <span>{indicators.pattern.name}</span>
              </span>
            )}
          </div>

          {onSendSignalToParlay && (
            <button
              type="button"
              onClick={() =>
                onSendSignalToParlay(
                  symbol,
                  meter?.direction ?? 'UP',
                  chartTf === '15m' ? '15m' : '5m'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D4FF]/45 bg-[#00D4FF]/12 px-2.5 py-1 font-mono text-[10px] font-bold text-[#7CE8FF] hover:bg-[#00D4FF]/22 whitespace-nowrap"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Add {symbol} {meter?.direction ?? 'UP'} to Parlay</span>
            </button>
          )}
        </div>

        {/* Dynamic Gradient Bar (Sell -> Hold -> Buy) with Live Glowing Marker */}
        <div className="space-y-1">
          <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-gradient-to-r from-[#FF2A4D] via-[#FFB800] to-[#00F090]">
            <div className="absolute inset-y-0 left-1/2 w-px bg-black/60" />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-2 rounded-sm border border-white bg-[#040508] shadow-[0_0_12px_rgba(255,255,255,0.9)] transition-all duration-300"
              style={{ left: `${needlePct}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[9px] text-slate-500">
            <span>STRONG SELL</span>
            <span>HOLD / EXIT</span>
            <span>STRONG BUY</span>
          </div>
        </div>

        {/* Exact Entry / Exit Target / Stop Loss + Live Coaching Directive */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <p className="text-slate-300 truncate max-w-[560px]">
            {meter?.directive ?? `Monitoring ${symbol} ${chartTf} price structure...`}
          </p>
          {meter && (
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] tabular-nums">
              <span className="text-slate-400">
                IN <strong className="text-white">{formatPriceRaw(meter.entryPrice)}</strong>
              </span>
              <span className="text-slate-400">
                EXIT <strong className="text-[#00F090]">{formatPriceRaw(meter.exitTargetPrice)}</strong>
              </span>
              <span className="text-slate-400">
                SL <strong className="text-[#FF4766]">{formatPriceRaw(meter.stopLossPrice)}</strong>
              </span>
              <span className="text-[#00D4FF]">R:R {meter.riskReward}x</span>
            </div>
          )}
        </div>
      </div>

      {/* Indicator Chips + Responsive Live OHLCV / RSI / Connors RSI Tooltip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.06] py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ema9', 'EMA 9', '#00D4FF'],
              ['ema21', 'EMA 21', '#FF6A00'],
              ['sma50', 'SMA 50', '#B388FF'],
              ['vwap', 'VWAP', '#FFB800'],
              ['bollinger', 'BB', '#00D4FF'],
              ['sr', 'Auto S/R', '#00F090'],
              ['patterns', 'Patterns', '#E6C67E'],
              ['rsi', 'RSI 14', '#B388FF'],
              ['crsi', 'Connors RSI', '#00D4FF'],
              ['volume', 'Vol', '#94A3B8'],
              ['signals', 'Markers & Exits', '#00F090'],
            ] as Array<[keyof IndicatorToggles, string, string]>
          ).map(([key, label, hex]) => {
            const on = toggles[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleIndicator(key)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                  on
                    ? 'bg-white/[0.08] text-white'
                    : 'border-white/[0.07] text-slate-500 hover:text-slate-300'
                }`}
                style={on ? { borderColor: hex, color: hex } : undefined}
              >
                {label}
              </button>
            );
          })}
        </div>

        {displayTip && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tabular-nums text-slate-300">
            <span className={isTickTf ? 'text-[#FFB800]' : 'text-[#00F090]'}>
              {loading1m ? 'Syncing...' : isTickTf ? `Tick ${chartTf}` : `Live ${chartTf}`}
            </span>
            <span>O {formatPriceRaw(displayTip.open)}</span>
            <span>H {formatPriceRaw(displayTip.high)}</span>
            <span>L {formatPriceRaw(displayTip.low)}</span>
            <span className={displayTip.close >= displayTip.open ? 'text-[#00F090]' : 'text-[#FF2A4D]'}>
              C {formatPriceRaw(displayTip.close)}
            </span>
            {displayTip.rsi !== null && (
              <span className="text-[#B388FF]">RSI {displayTip.rsi.toFixed(1)}</span>
            )}
            {displayTip.crsi !== null && (
              <span className="text-[#00D4FF]">CRSI {displayTip.crsi.toFixed(1)}</span>
            )}
          </div>
        )}
      </div>

      {/* TradingView Lightweight Charts 3-Pane Fixed-Height Responsive Container */}
      <div className="relative overflow-hidden rounded-lg border border-[#00D4FF]/20 bg-[#06080E]">
        <div ref={containerRef} className="w-full" style={{ height: 520 }} />
        <div className="pointer-events-none absolute left-3 top-2 font-mono text-[10px] text-slate-400">
          {symbol} · {chartTf} · Patterns + Auto S/R + Exact Exits + RSI/Connors RSI
        </div>
      </div>
    </div>
  );
};
