import React, { useMemo, useState } from 'react';
import { Code2, GitCommit, Loader2, Shield, Upload, X } from 'lucide-react';

interface UploadStatus {
  message: string;
  url?: string;
}

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 1_000_000;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export const RepositoryUploadView: React.FC = () => {
  const [accessToken, setAccessToken] = useState('');
  const [folder, setFolder] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [codePath, setCodePath] = useState('src/new-module.ts');
  const [code, setCode] = useState('');
  const [commitMessage, setCommitMessage] = useState('Upload files from Jarvis Architect');
  const [confirmed, setConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<UploadStatus | null>(null);

  const selectedSize = useMemo(
    () => files.reduce((total, file) => total + file.size, 0) + new TextEncoder().encode(code).byteLength,
    [files, code]
  );
  const selectedCount = files.length + (code ? 1 : 0);

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatus(null);

    if (!accessToken.trim()) {
      setError('Enter the repository upload access token configured by the administrator.');
      return;
    }

    const hasCode = code.length > 0;
    if (files.length === 0 && !hasCode) {
      setError('Choose files or paste code to upload.');
      return;
    }
    if (selectedCount > MAX_FILES) {
      setError(`Upload no more than ${MAX_FILES} files at a time.`);
      return;
    }
    if (selectedSize > MAX_TOTAL_BYTES) {
      setError('The combined upload size cannot exceed 1 MB.');
      return;
    }
    if (hasCode && !codePath.trim()) {
      setError('Enter a destination path for the pasted code.');
      return;
    }
    if (commitMessage.trim().length === 0 || commitMessage.trim().length > 120) {
      setError('Commit message must contain between 1 and 120 characters.');
      return;
    }
    if (!confirmed) {
      setError('Confirm that you reviewed the files and intend to write directly to main.');
      return;
    }

    setUploading(true);
    try {
      const prefix = folder.trim().replace(/^\/+|\/+$/g, '');
      const payloadFiles = await Promise.all(files.map(async (file) => ({
        path: [prefix, file.name].filter(Boolean).join('/'),
        contentBase64: arrayBufferToBase64(await file.arrayBuffer()),
      })));

      if (hasCode) {
        const codeBytes = new TextEncoder().encode(code);
        payloadFiles.push({
          path: codePath.trim(),
          contentBase64: arrayBufferToBase64(codeBytes.buffer),
        });
      }

      const response = await fetch('/api/repository-upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: commitMessage.trim(), files: payloadFiles }),
      });
      const result = await response.json() as { error?: string; commit?: { sha: string; url: string } };
      if (!response.ok) {
        throw new Error(result.error || `Repository upload failed (HTTP ${response.status}).`);
      }
      if (!result.commit?.sha || !result.commit.url) {
        throw new Error('The repository responded without a commit reference.');
      }

      setStatus({
        message: `Committed ${payloadFiles.length} file(s) as ${result.commit.sha.slice(0, 7)}.`,
        url: result.commit.url,
      });
      setAccessToken('');
      setFiles([]);
      setCode('');
      setConfirmed(false);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Repository upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <form
      onSubmit={handleUpload}
      className="rounded-lg border border-[#D4A853]/25 bg-[#0F1318] p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg border border-[#D4A853]/25 bg-[#D4A853]/[0.08] p-2 text-[#E6C67E]">
          <GitCommit className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">Push Code &amp; Files to GitHub</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Create one direct commit on <code className="text-slate-200">main</code> in
            {' '}<code className="text-slate-200">STKRyan/Jarvis-intelligence-</code>. Matching paths are overwritten.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs text-slate-400">
          <span>Upload access token</span>
          <input
            type="password"
            autoComplete="off"
            value={accessToken}
            onChange={(event) => setAccessToken(event.target.value)}
            placeholder="Configured by the administrator"
            className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
          />
        </label>
        <label className="space-y-1.5 text-xs text-slate-400">
          <span>Destination folder for selected files (optional)</span>
          <input
            type="text"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            placeholder="e.g. src/components"
            className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
          />
        </label>
      </div>

      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/[0.14] bg-[#090B0E] px-4 py-4 text-sm text-slate-300 hover:border-[#D4A853]/50">
        <Upload className="h-4 w-4 text-[#E6C67E]" />
        <span>{files.length ? `${files.length} file(s) selected` : 'Choose files to upload'}</span>
        <input
          type="file"
          multiple
          onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
          className="sr-only"
        />
      </label>

      {files.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-[#090B0E] px-3 py-2 text-xs text-slate-400">
          <span className="truncate">{files.map((file) => file.name).join(', ')}</span>
          <button
            type="button"
            onClick={() => setFiles([])}
            aria-label="Remove selected files"
            className="shrink-0 rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#090B0E] p-3">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
          <Code2 className="h-3.5 w-3.5 text-[#E6C67E]" />
          <span>Or paste code</span>
        </div>
        <input
          type="text"
          value={codePath}
          onChange={(event) => setCodePath(event.target.value)}
          aria-label="Destination path for pasted code"
          className="w-full rounded border border-white/[0.1] bg-[#0F1318] px-3 py-2 font-mono text-xs text-slate-200 focus:border-[#D4A853] focus:outline-none"
        />
        <textarea
          rows={5}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Paste source code here..."
          className="w-full resize-y rounded border border-white/[0.1] bg-[#0F1318] p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <label className="space-y-1.5 text-xs text-slate-400">
          <span>Commit message</span>
          <input
            type="text"
            maxLength={120}
            value={commitMessage}
            onChange={(event) => setCommitMessage(event.target.value)}
            className="w-full rounded-lg border border-white/[0.1] bg-[#090B0E] px-3 py-2.5 text-sm text-slate-100 focus:border-[#D4A853] focus:outline-none"
          />
        </label>
        <label className="flex items-start gap-2 self-end rounded-lg border border-amber-500/20 bg-amber-500/[0.05] p-3 text-xs leading-relaxed text-amber-200/90">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5 accent-[#D4A853]"
          />
          <span>I reviewed these files. This writes directly to <code>main</code> and may trigger repository automation.</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
          <Shield className="h-3.5 w-3.5" />
          <span>Secrets and credentials are blocked server-side. Max {MAX_FILES} files / 1 MB per commit.</span>
        </p>
        <button
          type="submit"
          disabled={uploading || selectedCount === 0 || selectedCount > MAX_FILES || selectedSize > MAX_TOTAL_BYTES}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4A853] px-4 py-2.5 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitCommit className="h-3.5 w-3.5" />}
          <span>{uploading ? 'Committing...' : 'Commit to main'}</span>
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">{error}</p>}
      {status && (
        <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-2.5 text-xs text-emerald-300">
          {status.message}{' '}
          {status.url && <a href={status.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">View commit</a>}
        </p>
      )}
    </form>
  );
};
