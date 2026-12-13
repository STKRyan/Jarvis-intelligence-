import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Holding, MarketPrice, TRACKED_MARKETS } from '../types/jarvis';
import { formatUsd } from '../lib/marketEngine';

interface PortfolioViewProps {
  holdings: Holding[];
  prices: Record<string, MarketPrice>;
  onAddHolding: (h: Holding) => void;
  onRemoveHolding: (id: string) => void;
  onSelectSymbol: (symbol: string) => void;
}

const ALLOC_COLORS = ['#D4A853', '#22C55E', '#64748B', '#94A3B8', '#EAB308', '#475569'];

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  holdings,
  prices,
  onAddHolding,
  onRemoveHolding,
  onSelectSymbol,
}) => {
  const [symbol, setSymbol] = useState('BTC');
  const [amount, setAmount] = useState('');
  const [avgBuyPrice, setAvgBuyPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const enriched = useMemo(() => {
    const rows = holdings.map((h) => {
      const live = prices[h.symbol];
      const currentPrice = live?.price ?? h.avgBuyPrice;
      const value = currentPrice * h.amount;
      const cost = h.avgBuyPrice * h.amount;
      const pnl = value - cost;
      const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
      const change24h = live?.change24h ?? 0;
      return { ...h, currentPrice, value, cost, pnl, pnlPct, change24h };
    });
    const totalValue = rows.reduce((s, r) => s + r.value, 0);
    const totalCost = rows.reduce((s, r) => s + r.cost, 0);
    const totalPnl = totalValue - totalCost;
    const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
    const dayChangeUsd = rows.reduce(
      (s, r) => s + (r.value * (r.change24h / 100)) / (1 + r.change24h / 100 || 1),
      0
    );
    return {
      rows: rows.sort((a, b) => b.value - a.value),
      totalValue,
      totalCost,
      totalPnl,
      totalPnlPct,
      dayChangeUsd,
    };
  }, [holdings, prices]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    const avg = Number(avgBuyPrice);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const fallbackPrice = prices[symbol]?.price ?? 0;
    onAddHolding({
      id: `h-${Date.now()}`,
      symbol,
      amount: amt,
      avgBuyPrice: Number.isFinite(avg) && avg > 0 ? avg : fallbackPrice,
      notes: notes.trim() || undefined,
    });
    setAmount('');
    setAvgBuyPrice('');
    setNotes('');
    setFormOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Summary metrics strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Portfolio Value</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatUsd(enriched.totalValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{holdings.length} active positions</p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Total Cost Basis</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatUsd(enriched.totalCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tracked locally on device</p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Unrealized P&amp;L</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              enriched.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {enriched.totalPnl >= 0 ? '+' : ''}
            {formatUsd(enriched.totalPnl)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
            {enriched.totalPnlPct >= 0 ? '+' : ''}
            {enriched.totalPnlPct.toFixed(2)}% vs basis
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <p className="text-xs text-slate-400">Estimated 24h Move</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              enriched.dayChangeUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {enriched.dayChangeUsd >= 0 ? '+' : ''}
            {formatUsd(enriched.dayChangeUsd)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Based on 24h spot delta</p>
        </div>
      </div>

      {/* Allocation bar */}
      {enriched.totalValue > 0 && (
        <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-100">Asset Allocation</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              {enriched.rows.slice(0, 6).map((row, idx) => (
                <span key={row.id} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ backgroundColor: ALLOC_COLORS[idx % ALLOC_COLORS.length] }}
                  />
                  <span>{row.symbol}</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {((row.value / enriched.totalValue) * 100).toFixed(1)}%
                  </span>
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
            {enriched.rows.map((row, idx) => (
              <div
                key={row.id}
                style={{
                  width: `${(row.value / enriched.totalValue) * 100}%`,
                  backgroundColor: ALLOC_COLORS[idx % ALLOC_COLORS.length],
                }}
                className="h-full transition-all duration-300"
              />
            ))}
          </div>
        </div>
      )}

      {/* Holdings table */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0F1318]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">Holdings Ledger</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Click any asset row to open its 5-Candle scanner and live order book.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-[#E6C67E]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{formOpen ? 'Cancel' : 'Add Position'}</span>
          </button>
        </div>

        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="grid gap-3 border-b border-white/[0.06] bg-[#090B0E]/60 px-5 py-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
            >
              {TRACKED_MARKETS.map((m) => (
                <option key={m.symbol} value={m.symbol}>
                  {m.symbol} — {m.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Quantity (e.g. 0.25)"
              className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
            />
            <input
              type="number"
              step="any"
              value={avgBuyPrice}
              onChange={(e) => setAvgBuyPrice(e.target.value)}
              placeholder="Avg buy price (optional)"
              className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Note (optional)"
              className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E]"
            >
              Save Position
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Asset</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Spot Price</th>
                <th className="px-4 py-3 text-right">Avg Entry</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3 text-right">Unrealized P&amp;L</th>
                <th className="px-4 py-3 text-right">24h</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {enriched.rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No holdings recorded yet. Click Add Position to start tracking your crypto portfolio.
                  </td>
                </tr>
              ) : (
                enriched.rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onSelectSymbol(row.symbol)}
                    className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-3.5">
                      <span className="font-medium text-slate-100">{row.symbol}</span>
                      {row.notes && (
                        <span className="ml-2 text-xs text-slate-500">· {row.notes}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300">
                      {row.amount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-100">
                      {formatUsd(row.currentPrice)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-400">
                      {formatUsd(row.avgBuyPrice)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-medium tabular-nums text-slate-100">
                      {formatUsd(row.value)}
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-mono tabular-nums ${
                        row.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {row.pnl >= 0 ? '+' : ''}
                      {formatUsd(row.pnl)} ({row.pnlPct >= 0 ? '+' : ''}
                      {row.pnlPct.toFixed(1)}%)
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-mono tabular-nums ${
                        row.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {row.change24h >= 0 ? '+' : ''}
                      {row.change24h.toFixed(2)}%
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${row.symbol}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveHolding(row.id);
                        }}
                        className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
