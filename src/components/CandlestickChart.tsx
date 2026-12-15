import React, { useEffect, useRef, useState } from 'react';
import { Candle, KingsFiveCandleAnalysis } from '../types/jarvis';
import { formatPriceRaw } from '../lib/marketEngine';

interface CandlestickChartProps {
  candles: Candle[];
  fiveCandle: KingsFiveCandleAnalysis;
  symbol: string;
  interval: string;
  height?: number;
  analysis?: any;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  fiveCandle,
  symbol,
  interval,
  height = 380,
  analysis,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 800, height });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        setSize({ width: w, height });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padLeft = 12;
    const padRight = 78;
    const padTop = 26;
    const padBottom = 34;
    const chartW = size.width - padLeft - padRight;
    const volH = 58;
    const priceH = size.height - padTop - padBottom - volH - 12;

    // Background
    ctx.fillStyle = '#070A11';
    ctx.fillRect(0, 0, size.width, size.height);

    const visible = candles.slice(-55);
    const count = visible.length;
    const minP = Math.min(...visible.map((c) => c.low));
    const maxP = Math.max(...visible.map((c) => c.high));
    const rawRange = Math.max(maxP - minP, maxP * 0.002, 1e-8);
    const lo = minP - rawRange * 0.09;
    const hi = maxP + rawRange * 0.09;
    const maxVol = Math.max(...visible.map((c) => c.volume), 1);

    const priceToY = (p: number) => padTop + (1 - (p - lo) / (hi - lo)) * priceH;
    const stepX = chartW / count;
    const bodyW = Math.max(3, Math.min(14, stepX * 0.64));

    // Horizontal hairline grid & price labels
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748B';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    const gridRows = 5;
    for (let i = 0; i <= gridRows; i++) {
      const y = Math.round(padTop + (priceH / gridRows) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(size.width - padRight, y);
      ctx.stroke();

      const pVal = hi - ((hi - lo) / gridRows) * i;
      ctx.fillText(formatPriceRaw(pVal), size.width - padRight + 8, y + 4);
    }

    // Highlight the 5-Candle Method window
    if (count >= 5) {
      const startX = padLeft + (count - 5) * stepX;
      const winW = 5 * stepX;
      ctx.fillStyle = 'rgba(212, 168, 83, 0.06)';
      ctx.fillRect(startX, padTop, winW, priceH + volH + 12);

      ctx.strokeStyle = 'rgba(212, 168, 83, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(startX + 0.5, padTop + 0.5, winW - 1, priceH + volH + 11);
      ctx.setLineDash([]);

      ctx.fillStyle = '#E6C67E';
      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText("King's 5 Candle Method", startX + winW - 4, padTop - 8);
    }

    // Support & Resistance lines from 5-candle structure
    if (fiveCandle.support > 0 && fiveCandle.resistance > 0) {
      const supY = Math.round(priceToY(fiveCandle.support)) + 0.5;
      const resY = Math.round(priceToY(fiveCandle.resistance)) + 0.5;

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
      ctx.beginPath();
      ctx.moveTo(padLeft, supY);
      ctx.lineTo(size.width - padRight, supY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.beginPath();
      ctx.moveTo(padLeft, resY);
      ctx.lineTo(size.width - padRight, resY);
      ctx.stroke();
      ctx.restore();
    }

    // Stop-Loss & Take-Profit guides if actionable call
    if (fiveCandle.call === 'BUY' || fiveCandle.call === 'SELL') {
      const slY = priceToY(fiveCandle.stopLossPrice);
      const tpY = priceToY(fiveCandle.takeProfitPrice);
      if (slY >= padTop && slY <= padTop + priceH) {
        ctx.fillStyle = '#EF4444';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`SL ${formatPriceRaw(fiveCandle.stopLossPrice)}`, padLeft + 6, slY - 4);
      }
      if (tpY >= padTop && tpY <= padTop + priceH) {
        ctx.fillStyle = '#22C55E';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`TP ${formatPriceRaw(fiveCandle.takeProfitPrice)}`, padLeft + 6, tpY - 4);
      }
    }

    // Draw candles & volume bars
    const volBaseY = padTop + priceH + 12 + volH;
    visible.forEach((c, i) => {
      const xCenter = padLeft + i * stepX + stepX / 2;
      const isUp = c.close >= c.open;
      const color = isUp ? '#22C55E' : '#EF4444';
      const inWindow = i >= count - 5;

      // Wick
      const highY = priceToY(c.high);
      const lowY = priceToY(c.low);
      ctx.strokeStyle = inWindow ? (isUp ? '#4ADE80' : '#F87171') : color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(Math.round(xCenter) + 0.5, highY);
      ctx.lineTo(Math.round(xCenter) + 0.5, lowY);
      ctx.stroke();

      // Body
      const openY = priceToY(c.open);
      const closeY = priceToY(c.close);
      const topY = Math.min(openY, closeY);
      const h = Math.max(1.5, Math.abs(closeY - openY));
      ctx.fillStyle = inWindow ? (isUp ? '#22C55E' : '#EF4444') : isUp ? 'rgba(34,197,94,0.82)' : 'rgba(239,68,68,0.82)';
      ctx.fillRect(xCenter - bodyW / 2, topY, bodyW, h);

      // Volume bar
      const vh = (c.volume / maxVol) * volH;
      ctx.fillStyle = inWindow
        ? isUp
          ? 'rgba(34, 197, 94, 0.48)'
          : 'rgba(239, 68, 68, 0.48)'
        : isUp
        ? 'rgba(34, 197, 94, 0.18)'
        : 'rgba(239, 68, 68, 0.18)';
      ctx.fillRect(xCenter - bodyW / 2, volBaseY - vh, bodyW, vh);
    });

    // Canonical analysis overlays: SMA 20, EMA 20 and cumulative VWAP.
    const visibleStartIndex = candles.length - count;
    const drawIndicatorLine = (values: Array<number | null> | undefined, color: string, dash: number[] = []) => {
      if (!Array.isArray(values)) return;
      const visibleValues = values.slice(visibleStartIndex, visibleStartIndex + count);
      let started = false;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.7;
      ctx.setLineDash(dash);
      ctx.beginPath();
      visibleValues.forEach((value, i) => {
        if (value === null || value === undefined || !Number.isFinite(value)) {
          started = false;
          return;
        }
        const x = padLeft + i * stepX + stepX / 2;
        const y = priceToY(value);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      ctx.restore();
    };
    drawIndicatorLine(analysis?.indicators?.sma20, '#F59E0B');
    drawIndicatorLine(analysis?.indicators?.ema20, '#38BDF8', [4, 3]);
    drawIndicatorLine(analysis?.indicators?.vwap, '#A78BFA', [2, 3]);

    // Overlay legend only appears when the canonical analysis is available.
    if (analysis?.indicators) {
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('SMA20', padLeft + 6, padTop + 12);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('EMA20', padLeft + 56, padTop + 12);
      ctx.fillStyle = '#A78BFA';
      ctx.fillText('VWAP', padLeft + 106, padTop + 12);
    }

    // Latest price tag on right axis
    const last = visible[visible.length - 1];
    const lastY = priceToY(last.close);
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(size.width - padRight, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#D4A853';
    ctx.fillRect(size.width - padRight + 2, lastY - 9, padRight - 6, 18);
    ctx.fillStyle = '#090B0E';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatPriceRaw(last.close), size.width - padRight + 6, lastY + 3.5);

    // X-axis timestamps
    ctx.fillStyle = '#64748B';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const timeStep = Math.max(1, Math.floor(count / 6));
    for (let i = 0; i < count; i += timeStep) {
      const c = visible[i];
      const dt = new Date(c.time);
      const label =
        interval === '1d'
          ? `${dt.getMonth() + 1}/${dt.getDate()}`
          : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      ctx.fillText(label, padLeft + i * stepX + stepX / 2, size.height - 10);
    }

    // Hover crosshair
    if (hoverIdx !== null && visible[hoverIdx]) {
      const hx = Math.round(padLeft + hoverIdx * stepX + stepX / 2) + 0.5;
      ctx.strokeStyle = 'rgba(241,245,249,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, volBaseY);
      ctx.stroke();
    }
  }, [candles, fiveCandle, analysis, size, hoverIdx, interval]);

  const visible = candles.slice(-55);
  const activeCandle = hoverIdx !== null && visible[hoverIdx] ? visible[hoverIdx] : visible[visible.length - 1];

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = 12;
    const padRight = 78;
    const chartW = size.width - padLeft - padRight;
    if (x < padLeft || x > size.width - padRight || visible.length === 0) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.floor(((x - padLeft) / chartW) * visible.length);
    setHoverIdx(Math.max(0, Math.min(visible.length - 1, idx)));
  };

  return (
    <div ref={containerRef} className="hud-glass relative w-full overflow-hidden rounded-xl">
      {activeCandle && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#00D4FF]/15 bg-black/25 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-semibold text-slate-100">
              {symbol}/USDT
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono text-slate-400">{interval}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400">
              {fiveCandle.trendLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-400">
            <span>
              O <strong className="text-slate-200 font-medium">{formatPriceRaw(activeCandle.open)}</strong>
            </span>
            <span>
              H <strong className="text-emerald-400 font-medium">{formatPriceRaw(activeCandle.high)}</strong>
            </span>
            <span>
              L <strong className="text-rose-400 font-medium">{formatPriceRaw(activeCandle.low)}</strong>
            </span>
            <span>
              C <strong className="text-slate-100 font-medium">{formatPriceRaw(activeCandle.close)}</strong>
            </span>
            <span>
              Vol <strong className="text-slate-300 font-medium">{activeCandle.volume.toFixed(1)}</strong>
            </span>
          </div>
        </div>
      )}

      {candles.length === 0 ? (
        <div
          style={{ height }}
          className="flex items-center justify-center text-sm text-slate-400"
        >
          Loading market candles...
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height }}
          className="block cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        />
      )}
    </div>
  );
};
