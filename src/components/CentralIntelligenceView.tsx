import React from 'react';
import { Activity, Brain, Database, Globe2, Radio, ShieldCheck, Waves } from 'lucide-react';
import type { AnomalyAlert, BrainReport, MarketPrice, PaperTrade } from '../types/jarvis';

type Props = {
  connected: boolean; lastMessageAt: number | null; prices: Record<string, MarketPrice>;
  brains: BrainReport[]; confidencePct: number; vetoCount: number;
  anomalies: AnomalyAlert[]; trades: PaperTrade[]; knowledgeCount: number;
};
function ageLabel(timestamp: number | null) {
  if (!timestamp) return 'Awaiting first tick';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  return seconds < 2 ? 'Just now' : `${seconds}s ago`;
}
/** Observability over Jarvis's existing feed and consensus engine; no synthetic crawler/training claims. */
export const CentralIntelligenceView: React.FC<Props> = (props) => {
  const { connected, lastMessageAt, prices, brains, confidencePct, vetoCount, anomalies, trades, knowledgeCount } = props;
  const closed = trades.filter(t => ['CLOSED_WIN','CLOSED_LOSS','CLOSED_MANUAL','FLIPPED'].includes(t.status));
  const wins = closed.filter(t => t.pnlUsd > 0).length;
  const winRate = closed.length ? wins / closed.length * 100 : null;
  const markets = Object.entries(prices).filter(([, q]) => Number.isFinite(q.price) && q.price > 0);
  return <section className="space-y-5 text-slate-100">
    <header className="relative overflow-hidden rounded-2xl border border-cyan-300/20 bg-slate-950/65 p-5 shadow-[0_0_55px_rgba(34,211,238,0.08)] sm:p-7">
      <div className="pointer-events-none absolute inset-0 opacity-40" style={{backgroundImage:'radial-gradient(circle at 50% 45%, rgba(34,211,238,.20), transparent 34%), linear-gradient(rgba(34,211,238,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,.05) 1px, transparent 1px)',backgroundSize:'auto,28px 28px,28px 28px'}} />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)] lg:items-center">
        <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] text-cyan-300"><Brain className="h-4 w-4"/>Jarvis Central Intelligence</div>
          <h1 className="mt-3 font-display text-3xl font-black sm:text-4xl">Neural Core</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">One intelligence layer coordinating market telemetry, technical evidence, order flow, and strategy consensus.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-mono">
            <span className={`rounded-full border px-3 py-1.5 ${connected?'border-emerald-400/40 bg-emerald-400/10 text-emerald-300':'border-amber-400/40 bg-amber-400/10 text-amber-200'}`}>● {connected?'MARKET STREAM CONNECTED':'STREAM RECONNECTING'}</span>
            <span className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-slate-300">TICK {ageLabel(lastMessageAt)}</span>
            <span className="rounded-full border border-cyan-300/20 bg-cyan-300/[.06] px-3 py-1.5 text-cyan-200">PAPER MODE</span>
          </div>
        </div>
        <div className="relative mx-auto flex aspect-square w-full max-w-[270px] items-center justify-center">
          <div className="absolute inset-3 rounded-full border border-cyan-300/20 animate-[spin_28s_linear_infinite]"/>
          <div className="absolute inset-8 rounded-full border border-dashed border-blue-300/30 animate-[spin_22s_linear_infinite_reverse]"/>
          <div className="absolute inset-[3.4rem] rounded-full bg-cyan-400/[.07] blur-xl animate-pulse"/>
          <div className="relative flex h-32 w-32 items-center justify-center rounded-full border border-cyan-200/40 bg-slate-950/90 shadow-[0_0_45px_rgba(34,211,238,.24),inset_0_0_35px_rgba(34,211,238,.12)]"><Brain className="h-14 w-14 text-cyan-200" strokeWidth={1.1}/></div>
          <span className="absolute left-0 top-1/2 text-[9px] font-mono tracking-widest text-cyan-200/70">INGEST</span><span className="absolute right-0 top-1/2 text-[9px] font-mono tracking-widest text-blue-200/70">ANALYZE</span><span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[9px] font-mono tracking-widest text-emerald-200/70">EVALUATE</span>
        </div>
      </div>
    </header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric icon={<Activity className="h-4 w-4"/>} label="Evidence alignment" value={`${Math.round(confidencePct)}%`} detail="Not a calibrated win probability"/>
      <Metric icon={<ShieldCheck className="h-4 w-4"/>} label="Active vetoes" value={String(vetoCount)} detail="Risk controls from current consensus"/>
      <Metric icon={<Database className="h-4 w-4"/>} label="Knowledge records" value={knowledgeCount.toLocaleString()} detail="Retained vote count plus saved lessons"/>
      <Metric icon={<Waves className="h-4 w-4"/>} label="Settled paper win rate" value={winRate===null?'—':`${winRate.toFixed(1)}%`} detail={`${closed.length} closed outcomes · ${wins} positive P&L`}/>
    </div>
    <div className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-xl border border-white/10 bg-slate-950/65 p-4"><div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-bold">Sub-brain activity</h2><span className="text-[10px] font-mono text-slate-500">{brains.length} REPORTS</span></div>
        {brains.length?<div className="grid gap-2 sm:grid-cols-2">{brains.map(b=><div key={b.id} className="rounded-lg border border-cyan-200/10 bg-white/[.025] p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold">{b.brainName}</p><span className={`text-[9px] font-bold ${b.vetoIssued?'text-rose-300':b.agreement==='AGREE'?'text-emerald-300':'text-amber-200'}`}>{b.vetoIssued?'VETO':b.agreement}</span></div><div className="mt-2 flex justify-between text-[10px] text-slate-400"><span>{b.direction} · {b.confidence}</span><span>{b.dataFreshness}</span></div>{b.vetoReason&&<p className="mt-2 text-[10px] text-rose-200/80">{b.vetoReason}</p>}</div>)}</div>:<p className="text-xs text-slate-500">Sub-brain reports appear when the consensus engine has sufficient evidence.</p>}
      </section>
      <section className="rounded-xl border border-white/10 bg-slate-950/65 p-4"><div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-bold">Connected market domains</h2><Globe2 className="h-4 w-4 text-cyan-300"/></div>
        {markets.length?<div className="space-y-2">{markets.map(([symbol,q])=><div key={symbol} className="flex items-center justify-between rounded-lg bg-white/[.025] px-3 py-2"><span className="text-xs font-semibold">{symbol}</span><span className="font-mono text-xs">{q.price.toLocaleString(undefined,{maximumFractionDigits:6})}</span><span className={`text-[10px] font-mono ${q.change24h>=0?'text-emerald-300':'text-rose-300'}`}>{q.change24h>=0?'+':''}{q.change24h.toFixed(2)}%</span></div>)}</div>:<p className="text-xs text-slate-500">Waiting for prices from the configured feed.</p>}
        <div className="mt-4 border-t border-white/10 pt-3 text-[10px] leading-5 text-slate-500"><Radio className="mr-1 inline h-3 w-3"/>This page reports connected market telemetry and existing analysis. External web crawling and autonomous model retraining are not enabled.</div>
      </section>
    </div>
    <section className="rounded-xl border border-white/10 bg-slate-950/65 p-4"><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold">Recent risk signals</h2><span className="text-[10px] font-mono text-slate-500">{anomalies.length} CURRENT</span></div>
      {anomalies.length?<div className="grid gap-2 md:grid-cols-2">{anomalies.slice(0,8).map(a=><div key={a.id} className="rounded-lg border border-rose-300/10 bg-rose-400/[.035] p-3"><div className="flex justify-between gap-3"><span className="text-xs font-semibold">{a.title}</span><span className="text-[9px] uppercase text-rose-300">{a.severity}</span></div><p className="mt-1 text-[11px] leading-5 text-slate-400">{a.detail}</p></div>)}</div>:<p className="text-xs text-slate-500">No active anomaly alerts in this analysis snapshot.</p>}
    </section>
  </section>;
};
function Metric({icon,label,value,detail}:{icon:React.ReactNode;label:string;value:string;detail:string}) {
 return <div className="rounded-xl border border-cyan-200/10 bg-slate-950/60 p-4"><div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-400">{icon}{label}</div><p className="mt-3 font-mono text-2xl font-bold text-cyan-100">{value}</p><p className="mt-1 text-[10px] text-slate-500">{detail}</p></div>;
}
