import React, { useState } from 'react';
import { Check, Code2, Copy, Download, Loader2, Upload } from 'lucide-react';
import { BotConfig, GeneratedCodeArtifact, PaperTrade } from '../types/jarvis';
import { JARVIS_BLUEPRINTS } from '../lib/blueprints';
import { parseImportedBackup } from '../lib/storage';
import { JarvisBackupPayload } from '../types/jarvis';
import { RepositoryUploadView } from './RepositoryUploadView';

interface ArchitectViewProps {
  botConfig: BotConfig;
  trades: PaperTrade[];
  onExportBackup: () => void;
  onImportBackup: (payload: Partial<JarvisBackupPayload>) => void;
}

export const ArchitectView: React.FC<ArchitectViewProps> = ({
  botConfig,
  trades,
  onExportBackup,
  onImportBackup,
}) => {
  const [selectedId, setSelectedId] = useState(JARVIS_BLUEPRINTS[0].id);
  const [goal, setGoal] = useState('');
  const [targetType, setTargetType] = useState('typescript-module');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedCodeArtifact | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [backupText, setBackupText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const activeBlueprint = JARVIS_BLUEPRINTS.find((b) => b.id === selectedId) ?? JARVIS_BLUEPRINTS[0];

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard permission failures
    }
  };

  const handleDownload = (filename: string, code: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.split('/').pop() || 'jarvis-module.ts';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;
    setGenerating(true);
    setGenError(null);
    try {
      const recentLessons = trades
        .slice(0, 8)
        .map((t) => `${t.direction} ${t.symbol}: ${t.pnlUsd >= 0 ? 'WIN' : 'LOSS'} — ${t.userNote || t.postTradeAudit}`);

      const res = await fetch('/api/jarvis/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: goal.trim(),
          targetType,
          configSnapshot: botConfig,
          recentLessons,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate code upgrade.');
      }
      setGenerated({
        ...data.artifact,
        generatedAt: data.generatedAt,
        model: data.model,
      });
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Code generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleImportSubmit = (raw: string) => {
    setImportError(null);
    setImportStatus(null);
    const parsed = parseImportedBackup(raw);
    if (!parsed.valid || !parsed.payload) {
      setImportError(parsed.error || 'Could not read backup JSON.');
      return;
    }
    onImportBackup(parsed.payload);
    setImportStatus(`Restored successfully. ${parsed.summary ?? ''}`);
    setBackupText('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      handleImportSubmit(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* AI Code & Deployment Upgrade Generator */}
      <form
        onSubmit={handleGenerate}
        className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Jarvis Architecture &amp; Deployment Generator
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Ask Jarvis to write upgrade modules, sharper 5-candle filters, risk guards, or deployment scripts tailored to your current rules and journal lessons.
            </p>
          </div>
          <Code2 className="h-4 w-4 text-[#D4A853]" />
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            required
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="e.g., Write a volatility-adjusted position sizer with a 3-loss cooldown for Jarvis Enterprise"
            className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none sm:col-span-7"
          />
          <select
            value={targetType}
            onChange={(e) => setTargetType(e.target.value)}
            className="rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2.5 text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none sm:col-span-3"
          >
            <option value="typescript-module">TypeScript Module</option>
            <option value="risk-guard">Risk Guard / Circuit Breaker</option>
            <option value="deployment-script">Deployment Script (Bash/Docker)</option>
            <option value="strategy-spec">3-Brain Strategy Spec</option>
          </select>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#D4A853] px-4 py-2.5 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E] disabled:opacity-60 sm:col-span-2"
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>{generating ? 'Building...' : 'Generate'}</span>
          </button>
        </div>

        {genError && (
          <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {genError}
          </p>
        )}

        {generated && (
          <div className="mt-4 overflow-hidden rounded-lg border border-white/[0.1] bg-[#090B0E]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">{generated.title}</p>
                <p className="font-mono text-xs text-slate-400">{generated.filename}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(generated.code, 'generated')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08]"
                >
                  {copiedId === 'generated' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId === 'generated' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(generated.filename, generated.code)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
            <p className="border-b border-white/[0.06] px-4 py-2.5 text-xs text-slate-300">
              {generated.summary}
            </p>
            <pre className="max-h-96 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
              <code>{generated.code}</code>
            </pre>
            {generated.nextSteps?.length > 0 && (
              <div className="border-t border-white/[0.06] px-4 py-3 text-xs text-slate-400 space-y-1">
                <p className="font-medium text-slate-300">Integration Notes</p>
                {generated.nextSteps.map((s, i) => (
                  <p key={i}>· {s}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </form>

      <RepositoryUploadView />

      {/* Blueprints & Deployment Library */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <h3 className="font-display text-sm font-semibold text-slate-100 px-1">
            Architecture &amp; Deployment Scripts
          </h3>
          {JARVIS_BLUEPRINTS.map((bp) => (
            <button
              key={bp.id}
              type="button"
              onClick={() => setSelectedId(bp.id)}
              className={`w-full rounded-lg border px-4 py-3 text-left transition-colors ${
                bp.id === activeBlueprint.id
                  ? 'border-[#D4A853]/50 bg-[#D4A853]/[0.08] text-slate-100'
                  : 'border-white/[0.06] bg-[#0F1318] text-slate-300 hover:bg-white/[0.04]'
              }`}
            >
              <p className="text-xs font-medium text-[#E6C67E]">{bp.category}</p>
              <p className="mt-0.5 text-sm font-semibold">{bp.title}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">{bp.filename}</p>
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-lg border border-white/[0.07] bg-[#0F1318] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
            <div>
              <p className="font-display text-sm font-semibold text-slate-100">
                {activeBlueprint.title}
              </p>
              <p className="font-mono text-xs text-slate-500">{activeBlueprint.filename}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(activeBlueprint.code, activeBlueprint.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08]"
              >
                {copiedId === activeBlueprint.id ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedId === activeBlueprint.id ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload(activeBlueprint.filename, activeBlueprint.code)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
          <p className="border-b border-white/[0.06] px-4 py-2.5 text-xs text-slate-400">
            {activeBlueprint.description}
          </p>
          <pre className="max-h-[420px] overflow-auto bg-[#090B0E] p-4 font-mono text-xs leading-relaxed text-slate-200">
            <code>{activeBlueprint.code}</code>
          </pre>
        </div>
      </div>

      {/* Backup Import / Export (for Jarvis Enterprise backups) */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0F1318] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-100">
              Jarvis Enterprise / Obsidian Backup Vault
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Export your current holdings, alerts, rules, and learning journal — or paste/upload a backed-up JSON snapshot to restore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141921] px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload JSON</span>
              <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
            </label>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A853] px-3.5 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Backup</span>
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={backupText}
          onChange={(e) => setBackupText(e.target.value)}
          placeholder='Paste Jarvis Enterprise / Obsidian JSON backup here (holdings, alerts, trades, botConfig)...'
          className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {importStatus && <p className="text-xs text-emerald-400">{importStatus}</p>}
            {importError && <p className="text-xs text-rose-400">{importError}</p>}
          </div>
          <button
            type="button"
            disabled={!backupText.trim()}
            onClick={() => handleImportSubmit(backupText)}
            className="rounded-lg border border-white/[0.12] bg-[#141921] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08] disabled:opacity-40"
          >
            Restore from Pasted JSON
          </button>
        </div>
      </div>
    </div>
  );
};
