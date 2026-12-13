import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Download,
  Lock,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  BibleLesson,
  computeMarketProfiles,
  CROSS_MARKET_TRANSFERS,
  HISTORICAL_BOT_INVENTORY,
  VerificationStatus,
} from '../lib/knowledgeBible';
import { PaperTrade } from '../types/jarvis';

interface KnowledgeBibleViewProps {
  lessons: BibleLesson[];
  trades5m: PaperTrade[];
  trades15m: PaperTrade[];
  onImportLessons: (imported: BibleLesson[], sourceLabel: string) => void;
  onExportBible: () => void;
  onNotify: (msg: string, severity: 'info' | 'warning' | 'critical' | 'success') => void;
}

type LessonFilter = 'ALL' | 'CORE_RULE' | 'WIN' | 'LOSS' | 'FLIP';

const STATUS_STYLE: Record<VerificationStatus, { label: string; className: string }> = {
  LIVE_VERIFIED: {
    label: 'LIVE VERIFIED',
    className: 'text-[#00F090]',
  },
  IMPLEMENTED_IN_CODE: {
    label: 'IN CODE',
    className: 'text-[#00D4FF]',
  },
  USER_REPORTED_UNVERIFIED: {
    label: 'UNVERIFIED',
    className: 'text-[#FFB800]',
  },
  PENDING_RECOVERY: {
    label: 'PENDING RECOVERY',
    className: 'text-[#FF5C77]',
  },
};

function parseCsvLessons(rawText: string, filename: string): BibleLesson[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const titleIdx = headers.findIndex((h) => h.includes('title') || h.includes('reason') || h.includes('summary'));
  const detailIdx = headers.findIndex((h) => h.includes('detail') || h.includes('note') || h.includes('audit'));
  const symIdx = headers.findIndex((h) => h.includes('symbol') || h.includes('market') || h.includes('coin'));
  const tfIdx = headers.findIndex((h) => h.includes('timeframe') || h.includes('interval') || h === 'tf');
  const outcomeIdx = headers.findIndex((h) => h.includes('outcome') || h.includes('result') || h.includes('status'));

  const results: BibleLesson[] = [];
  for (let i = 1; i < Math.min(lines.length, 201); i++) {
    const cols = splitLine(lines[i]);
    const rawTitle = (titleIdx >= 0 ? cols[titleIdx] : cols[0]) ?? '';
    if (!rawTitle) continue;
    const rawOutcome = String(outcomeIdx >= 0 ? cols[outcomeIdx] : '').toUpperCase();
    const outcome: BibleLesson['outcome'] = rawOutcome.includes('WIN')
      ? 'WIN'
      : rawOutcome.includes('LOSS') || rawOutcome.includes('LOSE')
      ? 'LOSS'
      : rawOutcome.includes('WAIT') || rawOutcome.includes('SKIP')
      ? 'PROTECTED_WAIT'
      : 'CORE_RULE';
    const rawTf = String(tfIdx >= 0 ? cols[tfIdx] : '').toLowerCase();
    const timeframe: BibleLesson['timeframe'] = rawTf.includes('15')
      ? '15m'
      : rawTf.includes('5')
      ? '5m'
      : 'ALL';

    results.push({
      id: `imp-csv-${Date.now()}-${i}`,
      timestamp: Date.now(),
      sourceBot: `Imported (${filename.slice(0, 28)})`,
      symbol: (symIdx >= 0 && cols[symIdx] ? cols[symIdx].toUpperCase() : 'ALL').slice(0, 10),
      timeframe,
      regime: 'All Regimes',
      category: rawOutcome.includes('FLIP') ? 'FLIP' : 'RULE',
      outcome,
      title: rawTitle.slice(0, 140),
      detail: (detailIdx >= 0 && cols[detailIdx] ? cols[detailIdx] : 'Imported legacy record — verify against raw trade ledger.').slice(0, 400),
      verified: false,
    });
  }
  return results;
}

export const KnowledgeBibleView: React.FC<KnowledgeBibleViewProps> = ({
  lessons,
  trades5m,
  trades15m,
  onImportLessons,
  onExportBible,
  onNotify,
}) => {
  const [filter, setFilter] = useState<LessonFilter>('ALL');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const profiles = useMemo(
    () => computeMarketProfiles(trades5m, trades15m),
    [trades5m, trades15m]
  );

  const filteredLessons = useMemo(() => {
    const sorted = [...lessons].sort((a, b) => b.timestamp - a.timestamp);
    if (filter === 'ALL') return sorted;
    if (filter === 'FLIP') return sorted.filter((l) => l.category === 'FLIP');
    return sorted.filter((l) => l.outcome === filter);
  }, [lessons, filter]);

  const counts = useMemo(() => {
    return {
      total: lessons.length,
      core: lessons.filter((l) => l.outcome === 'CORE_RULE').length,
      wins: lessons.filter((l) => l.outcome === 'WIN').length,
      losses: lessons.filter((l) => l.outcome === 'LOSS').length,
      flips: lessons.filter((l) => l.category === 'FLIP').length,
    };
  }, [lessons]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (
      lowerName.includes('.env') ||
      lowerName.includes('secret') ||
      lowerName.includes('credential') ||
      lowerName.endsWith('.pem') ||
      lowerName.endsWith('.key')
    ) {
      onNotify(
        'Blocked for security: never upload .env files, private keys, or credentials to the Knowledge Bible.',
        'critical'
      );
      return;
    }

    try {
      const text = await file.text();
      if (/GEMINI_API_KEY|OPENAI_API_KEY|PRIVATE_KEY|PASSWORD=|SECRET_KEY/i.test(text)) {
        onNotify(
          'Blocked: file appears to contain API keys or passwords. Strip all secrets before importing.',
          'critical'
        );
        return;
      }

      if (lowerName.endsWith('.json')) {
        const parsed = JSON.parse(text) as unknown;
        const arr = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { lessons?: unknown }).lessons)
          ? (parsed as { lessons: unknown[] }).lessons
          : [];

        const valid: BibleLesson[] = arr
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `imp-json-${Date.now()}-${idx}`,
            timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
            sourceBot: typeof item.sourceBot === 'string' ? item.sourceBot : `Imported (${file.name.slice(0, 24)})`,
            symbol: typeof item.symbol === 'string' ? item.symbol.toUpperCase().slice(0, 10) : 'ALL',
            timeframe: item.timeframe === '5m' || item.timeframe === '15m' ? item.timeframe : 'ALL',
            regime: 'All Regimes',
            category:
              item.category === 'ENTRY' ||
              item.category === 'EXIT' ||
              item.category === 'FLIP' ||
              item.category === 'VETO' ||
              item.category === 'TRANSFER' ||
              item.category === 'SECURITY' ||
              item.category === 'RULE'
                ? item.category
                : 'RULE',
            outcome:
              item.outcome === 'WIN' ||
              item.outcome === 'LOSS' ||
              item.outcome === 'PROTECTED_WAIT' ||
              item.outcome === 'CORE_RULE'
                ? item.outcome
                : 'CORE_RULE',
            title: String(item.title ?? 'Imported Lesson').slice(0, 160),
            detail: String(item.detail ?? 'No detail provided.').slice(0, 500),
            verified: Boolean(item.verified),
          }));

        if (valid.length === 0) {
          onNotify('No valid lesson records found in JSON file.', 'warning');
          return;
        }
        onImportLessons(valid, file.name);
        return;
      }

      if (lowerName.endsWith('.csv')) {
        const parsedCsv = parseCsvLessons(text, file.name);
        if (parsedCsv.length === 0) {
          onNotify('No readable rows found in CSV file.', 'warning');
          return;
        }
        onImportLessons(parsedCsv, file.name);
        return;
      }

      onNotify('Unsupported file type. Use recovered .json or .csv trade/lesson exports only.', 'warning');
    } catch {
      onNotify('Could not parse file. Ensure valid JSON or CSV formatting.', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="neon-crimson-panel relative overflow-hidden rounded-xl p-6 space-y-4">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/[0.06]">
          <div className="signal-scan-line h-full w-1/2 bg-gradient-to-r from-transparent via-[#FF2A4D] to-transparent" />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5C77]">
              <BookOpen className="h-4 w-4" />
              <span>PERMANENT EVIDENCE MEMORY · ZERO FABRICATED CLAIMS</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              The Jarvis Knowledge Bible
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Separates verified live paper outcomes from unrecovered legacy bot records, tracks cross-market transfer candidates, and permanently records every resolved trade and thesis flip so Jarvis never repeats an avoidable mistake.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,application/json,text/csv"
              className="hidden"
              onChange={(e) => void handleFileSelected(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-black/50 px-3.5 py-2 text-xs font-semibold text-white hover:border-[#00D4FF]/60"
            >
              <Upload className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span>Import Recovered JSON/CSV</span>
            </button>
            <button
              type="button"
              onClick={onExportBible}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2A4D] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#FF4766]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Bible JSON</span>
            </button>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-5 font-mono tabular-nums text-xs">
          <div>
            <p className="text-[10px] text-slate-500">Total Records</p>
            <p className="text-lg font-bold text-white">{counts.total}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Core Rules</p>
            <p className="text-lg font-bold text-[#00D4FF]">{counts.core}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Verified Wins</p>
            <p className="text-lg font-bold text-[#00F090]">{counts.wins}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Verified Losses</p>
            <p className="text-lg font-bold text-[#FF2A4D]">{counts.losses}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Logged Flips</p>
            <p className="text-lg font-bold text-[#FFB800]">{counts.flips}</p>
          </div>
        </div>
      </div>

      {/* Security Reminder */}
      <div className="flex items-start gap-3 rounded-xl border border-[#FF2A4D]/45 bg-[#FF2A4D]/[0.08] p-4 text-xs text-slate-200">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#FF2A4D]" />
        <div className="space-y-1">
          <p className="font-bold text-[#FF99AA]">
            Security Reminder — Rotate Previously Exposed Credentials
          </p>
          <p className="leading-relaxed text-slate-300">
            If any old <code className="font-mono text-white">.env</code> file, API key, Discord webhook, or database password was ever pasted or uploaded during recovery, rotate it immediately. Never import <code className="font-mono text-white">.env</code> files or secrets into the Knowledge Bible; the importer automatically blocks files containing secret key patterns.
          </p>
        </div>
      </div>

      {/* Previous Bot & System Inventory */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="border-b border-white/[0.06] px-5 py-4">
          <h3 className="font-display text-sm font-bold text-white">
            Previous Bot &amp; System Inventory (Honest Audit)
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Historical win-rate claims remain marked unverified until raw databases such as <code className="font-mono text-slate-200">btc_poly_v2.sqlite3</code> (~245 KB) are manually exported and audited.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                <th className="px-5 py-2.5">System / Bot</th>
                <th className="px-4 py-2.5">Markets / TF</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Reported Claim (Unverified)</th>
                <th className="px-5 py-2.5">Inherited Lesson &amp; Missing Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {HISTORICAL_BOT_INVENTORY.map((bot) => {
                const st = STATUS_STYLE[bot.verification];
                return (
                  <tr key={bot.id} className="align-top hover:bg-white/[0.02]">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-white">{bot.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400 max-w-xs">{bot.specialty}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                      <p>{bot.markets}</p>
                      <p className="text-slate-500">{bot.timeframes}</p>
                    </td>
                    <td className={`px-4 py-3 font-mono text-[11px] font-bold whitespace-nowrap ${st.className}`}>
                      {st.label}
                    </td>
                    <td className="px-4 py-3 text-slate-300 max-w-xs leading-relaxed">
                      {bot.reportedClaim}
                    </td>
                    <td className="px-5 py-3 max-w-sm leading-relaxed">
                      <p className="text-slate-200">{bot.inheritedLesson}</p>
                      <p className="mt-1 text-[11px] text-[#FFB800]">
                        Missing: {bot.missingData}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Market Independent Profiles */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-4">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Per-Market Independent Intelligence Profiles
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              5m and 15m outcomes are strictly isolated per symbol. Preliminary benchmark requires n = 100; Real-Money lock stays active until n = 200.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#FFB800]">
            <Lock className="h-3.5 w-3.5" />
            REAL-MONEY LOCKED (n &lt; 200)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-white/[0.06] font-sans text-[11px] font-medium text-slate-500">
                <th className="px-5 py-2.5">Market</th>
                <th className="px-4 py-2.5">Timeframe</th>
                <th className="px-4 py-2.5 text-right">Sample (n/100)</th>
                <th className="px-4 py-2.5 text-right">W / L</th>
                <th className="px-4 py-2.5 text-right">Win Rate</th>
                <th className="px-4 py-2.5 text-right">Flips</th>
                <th className="px-4 py-2.5 text-right">Avg Net %</th>
                <th className="px-5 py-2.5 font-sans">Benchmark Gap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {profiles.map((p) => (
                <tr key={`${p.symbol}-${p.timeframe}`} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-2.5 font-sans font-semibold text-white">{p.symbol}</td>
                  <td className="px-4 py-2.5 text-slate-300">{p.timeframe}</td>
                  <td className="px-4 py-2.5 text-right text-slate-200">{p.totalResolved}/100</td>
                  <td className="px-4 py-2.5 text-right">
                    <span className="text-[#00F090]">{p.wins}</span>
                    <span className="text-slate-600"> / </span>
                    <span className="text-[#FF2A4D]">{p.losses}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right text-white">
                    {p.totalResolved > 0 ? `${p.winRatePct.toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right text-[#FFB800]">{p.flipsCount}</td>
                  <td
                    className={`px-4 py-2.5 text-right ${
                      p.avgPnlPct > 0
                        ? 'text-[#00F090]'
                        : p.avgPnlPct < 0
                        ? 'text-[#FF2A4D]'
                        : 'text-slate-500'
                    }`}
                  >
                    {p.totalResolved > 0
                      ? `${p.avgPnlPct >= 0 ? '+' : ''}${p.avgPnlPct.toFixed(2)}%`
                      : '—'}
                  </td>
                  <td className="px-5 py-2.5 font-sans text-slate-400">{p.targetGapNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cross-Market Transfer Learning */}
      <div className="obsidian-panel rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-sm font-bold text-white">
            Cross-Market Transfer Learning Candidates
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Proven structural rules adapted carefully across markets — every transfer candidate must earn live outcomes independently on the target market.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {CROSS_MARKET_TRANSFERS.map((rule) => {
            const confClass =
              rule.transferConfidence === 'HIGH'
                ? 'text-[#00F090]'
                : rule.transferConfidence === 'MEDIUM'
                ? 'text-[#00D4FF]'
                : 'text-[#FFB800]';
            return (
              <div
                key={rule.id}
                className="rounded-lg border border-white/[0.08] bg-black/45 p-4 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono font-bold text-white">
                    <span>{rule.sourceMarket}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#FF2A4D]" />
                    <span>{rule.targetMarket}</span>
                  </span>
                  <span className={`font-mono text-[11px] font-bold ${confClass}`}>
                    {rule.transferConfidence}
                  </span>
                </div>
                <p className="font-semibold text-slate-100">{rule.pattern}</p>
                <p className="text-[11px] text-slate-400">
                  Source: {rule.sourceBot} · Status:{' '}
                  <strong className="text-slate-200">{rule.validationStatus}</strong>
                </p>
                <p className="text-[11px] leading-relaxed text-slate-400">{rule.caveat}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Permanent Lessons Log */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Permanent Lessons &amp; Core Rules Log
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Every closed paper trade and thesis flip is auto-recorded here and supplied to the AI Chief Justice.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'CORE_RULE', 'WIN', 'LOSS', 'FLIP'] as LessonFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold ${
                  filter === key
                    ? 'bg-[#FF2A4D] text-white'
                    : 'border border-white/[0.1] bg-black/40 text-slate-400 hover:text-white'
                }`}
              >
                {key === 'CORE_RULE' ? 'CORE RULES' : key}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-white/[0.04]">
          {filteredLessons.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">
              No records match this filter yet.
            </p>
          ) : (
            filteredLessons.slice(0, 60).map((lesson) => {
              const outcomeColor =
                lesson.outcome === 'WIN'
                  ? 'text-[#00F090]'
                  : lesson.outcome === 'LOSS'
                  ? 'text-[#FF2A4D]'
                  : lesson.outcome === 'PROTECTED_WAIT'
                  ? 'text-[#FFB800]'
                  : 'text-[#00D4FF]';
              return (
                <div key={lesson.id} className="px-5 py-3.5 hover:bg-white/[0.02] space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className={`font-bold ${outcomeColor}`}>{lesson.outcome}</span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-300">
                        {lesson.symbol} {lesson.timeframe}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-500">{lesson.category}</span>
                      {!lesson.verified && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="text-[#FFB800]">UNVERIFIED IMPORT</span>
                        </>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      {lesson.sourceBot} · {new Date(lesson.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="font-semibold text-white">{lesson.title}</p>
                  <p className="leading-relaxed text-slate-400">{lesson.detail}</p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
