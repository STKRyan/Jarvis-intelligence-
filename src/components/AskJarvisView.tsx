import React, { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { ChatMessage } from '../types/jarvis';

interface AskJarvisViewProps {
  activeSymbol: string;
  timeframe: string;
  messages: ChatMessage[];
  loading: boolean;
  error: string | null;
  onSendMessage: (text: string) => void;
}

const STARTER_PROMPTS = [
  'Why is the current BTC setup a BUY, SELL, or WAIT?',
  'Which brains disagree right now and what would flip the thesis?',
  'Audit my last completed trades honestly — am I overfitting?',
  'What evidence is needed before 70–80% win rate is statistically credible?',
];

export const AskJarvisView: React.FC<AskJarvisViewProps> = ({
  activeSymbol,
  timeframe,
  messages,
  loading,
  error,
  onSendMessage,
}) => {
  const [input, setInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    onSendMessage(text);
  };

  return (
    <div className="flex h-[calc(100vh-140px)] min-h-[520px] flex-col rounded-lg border border-white/[0.08] bg-[#0F1318] overflow-hidden">
      <div className="border-b border-white/[0.06] px-5 py-4">
        <h2 className="font-display text-base font-semibold text-slate-100">
          Ask Jarvis — Quantitative Research &amp; Strategy Chat
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Grounded in live {activeSymbol} ({timeframe}) structure, King’s 5C story, order-book risk, and your paper-trading record.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-5 py-6">
            <p className="max-w-xl text-sm leading-relaxed text-slate-300">
              “Accuracy before activity. Protection before profit. Evidence before confidence.” Ask about the active setup, veto reasoning, flip criteria, or statistical validity of your strategy.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSendMessage(q)}
                  className="rounded-lg border border-white/[0.08] bg-[#090B0E] px-4 py-3 text-left text-xs text-slate-300 transition-colors hover:border-[#D4A853]/40 hover:text-slate-100"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-3xl rounded-lg border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'ml-auto border-[#D4A853]/30 bg-[#D4A853]/[0.08] text-slate-100'
                  : 'border-white/[0.07] bg-[#090B0E] text-slate-200'
              }`}
            >
              <p className="mb-1 text-[11px] font-medium text-slate-500">
                {m.role === 'user' ? 'You' : 'Jarvis Enterprises'} ·{' '}
                {new Date(m.timestamp).toLocaleTimeString()}
              </p>
              {m.text}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A853]" />
            <span>Evaluating live evidence with high thinking...</span>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-3 border-t border-white/[0.06] bg-[#0B0E13] px-4 py-3.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask Jarvis about ${activeSymbol} (${timeframe}), flips, risk, or strategy tests...`}
          className="flex-1 rounded-lg border border-white/[0.1] bg-[#090B0E] px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#D4A853] px-4 py-2.5 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E] disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
};
