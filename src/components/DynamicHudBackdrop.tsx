import React, { useEffect, useRef } from 'react';
import { HudOverlayEvent } from '../types/jarvis';

interface DynamicHudBackdropProps {
  enabled: boolean;
  volatilityPct?: number;
  trendBias?: 'UP' | 'DOWN' | 'NEUTRAL';
  activeEvent: HudOverlayEvent | null;
  onDismissEvent: () => void;
}

const EVENT_THEME: Record<
  HudOverlayEvent['kind'],
  {
    label: string;
    hex: string;
    borderClass: string;
    beamGradient: string;
  }
> = {
  SWEEP: {
    label: 'Liquidity Sweep Wave',
    hex: '#FFB800',
    borderClass: 'border-[#FFB800]/65 shadow-[0_0_44px_rgba(255,184,0,0.34)]',
    beamGradient: 'linear-gradient(180deg, transparent, rgba(255,184,0,0.28), transparent)',
  },
  FLIP: {
    label: '3D Polarity Flip / Reversal',
    hex: '#FF2A4D',
    borderClass: 'border-[#FF2A4D]/70 shadow-[0_0_48px_rgba(255,42,77,0.38)]',
    beamGradient: 'linear-gradient(180deg, transparent, rgba(255,42,77,0.26), transparent)',
  },
  REVERSAL: {
    label: 'Reversal / Snipe Lock',
    hex: '#00F090',
    borderClass: 'border-[#00F090]/65 shadow-[0_0_44px_rgba(0,240,144,0.34)]',
    beamGradient: 'linear-gradient(180deg, transparent, rgba(0,240,144,0.24), transparent)',
  },
  WHALE: {
    label: 'Cyber Whale Alert',
    hex: '#B388FF',
    borderClass: 'border-[#B388FF]/70 shadow-[0_0_48px_rgba(179,136,255,0.38)]',
    beamGradient: 'linear-gradient(180deg, transparent, rgba(179,136,255,0.26), transparent)',
  },
};

export const DynamicHudBackdrop: React.FC<DynamicHudBackdropProps> = ({
  enabled,
  volatilityPct = 0.5,
  trendBias = 'NEUTRAL',
  activeEvent,
  onDismissEvent,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const marketRef = useRef({ volatilityPct, trendBias });

  useEffect(() => {
    marketRef.current = { volatilityPct, trendBias };
  }, [volatilityPct, trendBias]);

  // Persistent 3D-projected Cybernetic Bitcoin Whale + fluttering fins + volatility wake particles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Ambient cyber wake particles
    const wakeParticles = Array.from({ length: 34 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: -0.4 - Math.random() * 0.7,
      vy: (Math.random() - 0.5) * 0.25,
      size: 1 + Math.random() * 1.8,
      alpha: 0.14 + Math.random() * 0.26,
    }));

    let phase = 0;
    const segments = 18;

    const drawCyberWhale = (t: number) => {
      const { volatilityPct: vol, trendBias: bias } = marketRef.current;
      const volFactor = Math.max(0.6, Math.min(2.6, 0.85 + vol * 1.4));
      const primaryRgb =
        bias === 'UP'
          ? '0, 240, 144'
          : bias === 'DOWN'
          ? '255, 42, 77'
          : '0, 212, 255';
      const secondaryRgb = bias === 'DOWN' ? '255, 184, 0' : '179, 136, 255';

      // Smooth figure-8 swim trajectory in the mid-upper obsidian field
      const cx = width * 0.56 + Math.sin(t * 0.22) * (width * 0.14);
      const cy = height * 0.44 + Math.sin(t * 0.44) * (height * 0.08);
      const scale = Math.min(width, height) * 0.00145;
      const bodyLen = 300 * scale;

      ctx.save();
      ctx.translate(cx, cy);
      const yaw = Math.sin(t * 0.22) * 0.12;
      ctx.rotate(yaw);

      // Soft core halo behind the cybernetic whale
      const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 240 * scale);
      halo.addColorStop(0, `rgba(${primaryRgb}, 0.10)`);
      halo.addColorStop(0.55, `rgba(${secondaryRgb}, 0.04)`);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 240 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Articulated 3D wireframe ribcage & undulating spine (head at +x, tail at -x)
      const spinePts: Array<{ x: number; y: number; rx: number; ry: number }> = [];
      for (let i = 0; i <= segments; i++) {
        const u = i / segments; // 0 = head, 1 = tail
        const x = bodyLen * (0.48 - u);
        const undulate = Math.sin(t * 2.1 * volFactor - u * 4.4) * (8 + u * 26) * scale * (0.65 + volFactor * 0.3);
        // Classic whale silhouette envelope
        const profile =
          u < 0.25
            ? Math.sin((u / 0.25) * (Math.PI / 2))
            : Math.pow(1 - (u - 0.25) / 0.75, 1.35);
        const ry = Math.max(4 * scale, profile * 62 * scale);
        const rx = Math.max(3 * scale, profile * 28 * scale);
        spinePts.push({ x, y: undulate, rx, ry });
      }

      // Draw longitudinal neon wireframe meridians
      const rings = [-0.8, -0.38, 0, 0.38, 0.8];
      for (const m of rings) {
        ctx.beginPath();
        spinePts.forEach((p, idx) => {
          const py = p.y + p.ry * m;
          if (idx === 0) ctx.moveTo(p.x, py);
          else ctx.lineTo(p.x, py);
        });
        ctx.strokeStyle = `rgba(${primaryRgb}, ${m === 0 ? 0.34 : 0.16})`;
        ctx.lineWidth = m === 0 ? 1.4 : 0.9;
        ctx.stroke();
      }

      // Draw 3D elliptical cyber rib rings
      for (let i = 1; i < spinePts.length - 1; i += 2) {
        const p = spinePts[i];
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx * 0.68, p.ry, 0.12, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${primaryRgb}, ${0.22 - (i / segments) * 0.11})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Fluttering cybernetic pectoral fins (layered translucent ribbons)
      const finAnchor = spinePts[5];
      if (finAnchor) {
        for (const side of [-1, 1]) {
          const flutter = Math.sin(t * 3.1 * volFactor + (side === 1 ? 0.4 : 0)) * 22 * scale;
          const tipX = finAnchor.x - 68 * scale;
          const tipY = finAnchor.y + side * (88 * scale + flutter);
          const ctrlX = finAnchor.x - 16 * scale;
          const ctrlY = finAnchor.y + side * (62 * scale + flutter * 0.5);

          ctx.beginPath();
          ctx.moveTo(finAnchor.x + 14 * scale, finAnchor.y + side * 18 * scale);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.quadraticCurveTo(finAnchor.x - 52 * scale, finAnchor.y + side * 26 * scale, finAnchor.x - 22 * scale, finAnchor.y + side * 12 * scale);
          ctx.closePath();
          ctx.fillStyle = `rgba(${primaryRgb}, 0.08)`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${primaryRgb}, 0.34)`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }

      // Fluttering cybernetic tail flukes
      const tail = spinePts[spinePts.length - 1];
      if (tail) {
        const flukeBeat = Math.sin(t * 3.6 * volFactor - 4.4) * 18 * scale;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.quadraticCurveTo(tail.x - 36 * scale, tail.y - 46 * scale + flukeBeat, tail.x - 66 * scale, tail.y - 52 * scale + flukeBeat);
        ctx.quadraticCurveTo(tail.x - 38 * scale, tail.y + flukeBeat * 0.3, tail.x - 66 * scale, tail.y + 52 * scale + flukeBeat);
        ctx.quadraticCurveTo(tail.x - 36 * scale, tail.y + 46 * scale + flukeBeat, tail.x, tail.y);
        ctx.fillStyle = `rgba(${secondaryRgb}, 0.09)`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${secondaryRgb}, 0.36)`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Glowing rotating 3D Bitcoin Core Emblem inside the whale thorax
      const corePt = spinePts[4];
      if (corePt) {
        const ringR = 24 * scale;
        ctx.save();
        ctx.translate(corePt.x, corePt.y);

        // Tilted orbiting 3D data rings
        ctx.strokeStyle = 'rgba(255, 184, 0, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, ringR * 1.45, ringR * 0.55, t * 0.85, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${primaryRgb}, 0.48)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, ringR * 1.2, ringR * 0.45, -t * 1.15, 0, Math.PI * 2);
        ctx.stroke();

        // Bitcoin ₿ glyph core
        ctx.fillStyle = 'rgba(255, 200, 72, 0.72)';
        ctx.font = `700 ${Math.round(24 * scale)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('₿', 0, 1);

        ctx.restore();
      }

      ctx.restore();
    };

    const tick = () => {
      phase += 0.016;
      ctx.clearRect(0, 0, width, height);

      const { volatilityPct: vol, trendBias: bias } = marketRef.current;
      const speedMult = Math.max(0.7, Math.min(2.8, 0.9 + vol * 1.2));
      const pColor =
        bias === 'UP'
          ? 'rgba(0, 240, 144,'
          : bias === 'DOWN'
          ? 'rgba(255, 42, 77,'
          : 'rgba(0, 212, 255,';

      // Ambient wake & data flow particles
      for (const p of wakeParticles) {
        p.x += p.vx * speedMult;
        p.y += p.vy * speedMult;
        if (p.x < -10) {
          p.x = width + 10;
          p.y = Math.random() * height;
        }
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `${pColor}${p.alpha})`;
        ctx.fill();
      }

      drawCyberWhale(phase);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Auto-dismiss event overlay after animation completes
  useEffect(() => {
    if (!activeEvent) return;
    const t = window.setTimeout(onDismissEvent, 4300);
    return () => window.clearTimeout(t);
  }, [activeEvent, onDismissEvent]);

  const theme = activeEvent ? EVENT_THEME[activeEvent.kind] : null;

  return (
    <>
      {/* Persistent Dynamic Background Layer with 3D Cybernetic Bitcoin Whale */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="hud-ambient-grid absolute inset-0 opacity-65" />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-90" />
      </div>

      {/* Animated Event Overlay Trigger (Sweep / 3D Flip / Whale Alert / Reversal) */}
      {enabled && activeEvent && theme && (
        <div
          key={activeEvent.id}
          className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
        >
          {/* Neon Liquidity Wave Sweep Beam */}
          <div
            className="hud-sweep-beam absolute inset-x-0 top-0 h-48"
            style={{ background: theme.beamGradient }}
          />

          {/* 3D Polarity Flip Overlay for Full Flips / Reversals */}
          {activeEvent.kind === 'FLIP' ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div
                className="hud-polarity-flip flex h-44 w-44 flex-col items-center justify-center rounded-2xl border-2 bg-black/50 backdrop-blur-md"
                style={{
                  borderColor: theme.hex,
                  boxShadow: `0 0 60px ${theme.hex}55`,
                }}
              >
                <span className="font-mono text-xs font-bold tracking-widest" style={{ color: theme.hex }}>
                  POLARITY
                </span>
                <span className="font-display text-3xl font-bold text-white">FLIP</span>
                <span className="font-mono text-[11px] text-slate-300">{activeEvent.symbol}</span>
              </div>
            </div>
          ) : activeEvent.kind === 'WHALE' ? (
            /* Cybernetic Whale Silhouette Glide for Whale Alerts */
            <div className="hud-whale-glide absolute left-0 top-1/2 w-[52vw] max-w-[540px] opacity-50">
              <svg viewBox="0 0 520 200" fill="none" className="w-full">
                <path
                  d="M40 100 C95 65, 190 42, 315 58 C395 68, 455 86, 488 106 C452 126, 392 142, 310 144 C210 148, 125 130, 82 118 L24 156 L50 102 L18 52 L82 90 Z"
                  fill="rgba(179,136,255,0.18)"
                  stroke="#B388FF"
                  strokeWidth="2.5"
                />
                <circle cx="395" cy="96" r="14" stroke="#FFB800" strokeWidth="2" />
                <text x="395" y="101" textAnchor="middle" fill="#FFB800" fontSize="14" fontFamily="monospace" fontWeight="bold">
                  ₿
                </text>
              </svg>
            </div>
          ) : (
            /* Expanding Shockwave Reticle Ring for Liquidity Sweep / Reversal */
            <div className="absolute inset-0 flex items-center justify-center">
              <div
                className="hud-shockwave h-64 w-64 rounded-full border-2"
                style={{ borderColor: theme.hex }}
              />
            </div>
          )}

          {/* Subtle Perimeter Energy Flash */}
          <div
            className="absolute inset-0 border-2 opacity-35"
            style={{ borderColor: theme.hex }}
          />

          {/* Compact Event Banner */}
          <div
            className={`hud-event-banner pointer-events-auto absolute left-1/2 top-20 flex w-[92vw] max-w-md items-center justify-between gap-4 rounded-xl border bg-[#06090F]/92 px-5 py-3.5 backdrop-blur-xl ${theme.borderClass}`}
          >
            <div className="min-w-0">
              <p
                className="font-mono text-[10px] font-bold uppercase tracking-widest"
                style={{ color: theme.hex }}
              >
                {theme.label} · {activeEvent.symbol}
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-white">
                {activeEvent.title}
              </p>
              <p className="truncate text-xs text-slate-300">
                {activeEvent.detail}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissEvent}
              className="shrink-0 rounded-lg border border-white/[0.12] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </>
  );
};
