import { useRef, useState, type ChangeEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Icon } from './Icon';
import { useApp } from '../lib/store';
import { localDateKey } from '../lib/activity';
import { supportedLanguages } from '../lib/languages';
import {
  findCustomEntryIdCollisions,
  parseBackupJson,
  serializeBackup,
  type BackupMode,
  type BackupParseSuccess,
} from '../lib/backup';

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsText(file);
  });
}

function backupFilename(): string {
  return `bornfluent-backup-${localDateKey()}.json`;
}

function downloadOnWeb(filename: string, json: string): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Downloads are not available in this environment.');
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function BackupRestore() {
  const {
    getBackupSnapshot,
    applyBackupImport,
    dictionary,
    customDictionaryEntries,
    pushFlash,
  } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<BackupParseSuccess | null>(null);
  const [mode, setMode] = useState<BackupMode>('merge');

  async function handleExport() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    setExportPath(null);
    const filename = backupFilename();
    try {
      const json = serializeBackup(getBackupSnapshot());
      if (Capacitor.isNativePlatform()) {
        const written = await Filesystem.writeFile({
          path: filename,
          data: json,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        const uri =
          written.uri ||
          (await Filesystem.getUri({ path: filename, directory: Directory.Documents })).uri;
        setExportPath(uri);
        setStatus(`Saved backup to Documents/${filename}`);
        // Best-effort share sheet where the WebView supports file sharing.
        try {
          const nav = navigator as Navigator & {
            canShare?: (data: { files?: File[] }) => boolean;
            share?: (data: { files?: File[]; title?: string }) => Promise<void>;
          };
          if (typeof nav.share === 'function' && typeof File !== 'undefined') {
            const file = new File([json], filename, { type: 'application/json' });
            if (!nav.canShare || nav.canShare({ files: [file] })) {
              await nav.share({ files: [file], title: 'BornFluent backup' });
            }
          }
        } catch {
          /* share is optional */
        }
        pushFlash('info', 'Backup saved to Documents.');
      } else {
        downloadOnWeb(filename, json);
        setStatus(`Downloaded ${filename}`);
        pushFlash('info', 'Backup downloaded.');
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not export your backup.';
      setError(message);
      pushFlash('error', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setStatus(null);
    setPreview(null);
    try {
      const text = await readFileText(file);
      const parsed = parseBackupJson(text);
      if (!parsed.ok) {
        setError(parsed.message);
        pushFlash('error', parsed.message);
        return;
      }
      const currentCustomIds = new Set(
        customDictionaryEntries.map((entry) => entry.id),
      );
      const reservedIds = dictionary.entries
        .filter((entry) => !currentCustomIds.has(entry.id))
        .map((entry) => entry.id);
      const incomingCustomEntries = Object.values(
        parsed.envelope.data.languages ?? {},
      ).flatMap((bucket) => bucket?.customDictionaryEntries ?? []);
      const collisions = findCustomEntryIdCollisions(
        incomingCustomEntries,
        reservedIds,
      );
      if (collisions.length > 0) {
        const message = `This backup contains ${collisions.length} custom ${
          collisions.length === 1 ? 'word' : 'words'
        } whose ID conflicts with a built-in dictionary entry (${collisions
          .map((entry) => entry.simplified)
          .join(', ')}). The backup was not imported.`;
        setError(message);
        pushFlash('error', message);
        return;
      }
      setPreview(parsed);
      setMode('merge');
    } catch {
      const message = 'Could not read that backup file.';
      setError(message);
      pushFlash('error', message);
    }
  }

  function confirmImport() {
    if (!preview || busy) return;
    setBusy(true);
    setError(null);
    try {
      const summary = applyBackupImport(preview.envelope.data, mode);
      const words = summary.wordProgress.added + summary.wordProgress.updated;
      const stories = summary.storyProgress.added + summary.storyProgress.updated;
      const tagCount = summary.tags.added + summary.tags.updated;
      const message =
        mode === 'replace'
          ? `Restored backup: ${words} words, ${stories} stories, ${tagCount} tags.`
          : `Merged backup: ${words} words, ${stories} stories, ${tagCount} tags changed.`;
      setStatus(message);
      pushFlash('info', message);
      setPreview(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not apply this backup.';
      setError(message);
      pushFlash('error', message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="backup-restore" className="space-y-3 px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-sky-500/15 text-sky-500"
          aria-hidden="true"
        >
          <Icon name="hero-archive-box-arrow-down" className="size-[1.15rem]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.95rem] font-medium leading-snug">Backup &amp; restore</p>
          <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
            Save your settings and learning progress to a JSON file, or restore from a backup.
            Media downloads, account credentials, and sync history are not included.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          id="backup-export-button"
          type="button"
          onClick={() => void handleExport()}
          disabled={busy}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Icon name="hero-arrow-down-tray" className="size-4" />
          Export backup
        </button>
        <button
          id="backup-import-button"
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-base-300/70 px-3.5 py-1.5 text-xs font-semibold text-base-content transition-all duration-150 hover:bg-base-300 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Icon name="hero-arrow-up-tray" className="size-4" />
          Import backup
        </button>
        <input
          ref={fileInputRef}
          id="backup-import-input"
          type="file"
          accept=".json,application/json"
          onChange={(event) => void handleFileChange(event)}
          className="sr-only"
          aria-label="Choose backup file"
        />
      </div>

      {status && (
        <p
          id="backup-status"
          role="status"
          className="flex items-start gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          <Icon name="hero-check-circle" className="mt-0.5 size-4 shrink-0" />
          <span>
            {status}
            {exportPath && (
              <span id="backup-export-path" className="mt-0.5 block break-all text-[0.65rem] opacity-80">
                {exportPath}
              </span>
            )}
          </span>
        </p>
      )}

      {error && (
        <p
          id="backup-error"
          role="alert"
          className="flex items-start gap-1.5 rounded-xl bg-error/10 px-3 py-2 text-xs text-error"
        >
          <Icon name="hero-exclamation-circle" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {preview && (
        <div
          id="backup-preview"
          className="space-y-3 rounded-2xl border border-primary/25 bg-primary/[0.07] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Backup ready to restore</p>
              <p id="backup-preview-exported" className="text-xs text-base-content/55">
                Exported {preview.preview.exportedAt}
              </p>
            </div>
            <button
              id="backup-cancel-import"
              type="button"
              onClick={() => setPreview(null)}
              className="rounded-full px-2 py-1 text-xs font-semibold text-base-content/60 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Cancel
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-base-100/60 px-3 py-2">
              <dt className="text-base-content/55">Words</dt>
              <dd id="backup-preview-word-progress" className="font-semibold tabular-nums">
                {preview.preview.wordProgress}
              </dd>
            </div>
            <div className="rounded-xl bg-base-100/60 px-3 py-2">
              <dt className="text-base-content/55">Stories</dt>
              <dd id="backup-preview-story-progress" className="font-semibold tabular-nums">
                {preview.preview.storyProgress}
              </dd>
            </div>
            <div className="rounded-xl bg-base-100/60 px-3 py-2">
              <dt className="text-base-content/55">Tags</dt>
              <dd id="backup-preview-tags" className="font-semibold tabular-nums">
                {preview.preview.tags}
              </dd>
            </div>
            <div className="rounded-xl bg-base-100/60 px-3 py-2">
              <dt className="text-base-content/55">Custom words</dt>
              <dd id="backup-preview-custom-entries" className="font-semibold tabular-nums">
                {preview.preview.customDictionaryEntries}
              </dd>
            </div>
            <div className="rounded-xl bg-base-100/60 px-3 py-2">
              <dt className="text-base-content/55">Listening misses</dt>
              <dd id="backup-preview-listening-misses" className="font-semibold tabular-nums">
                {preview.preview.listeningMisses}
              </dd>
            </div>
          </dl>

          {preview.preview.languages && Object.keys(preview.preview.languages).length > 0 && (
            <div id="backup-preview-languages" className="space-y-1 rounded-xl bg-base-100/50 px-3 py-2 text-xs">
              <p className="font-semibold text-base-content/65">Languages included</p>
              {supportedLanguages().map((config) => {
                const code = config.code;
                const counts = preview.preview.languages[code];
                if (!counts) return null;
                return (
                  <p key={code} id={`backup-preview-${code}`} className="text-base-content/60">
                    {config.name}: {counts.wordProgress} words ·{' '}
                    {counts.storyProgress} stories · {counts.customDictionaryEntries} custom
                  </p>
                );
              })}
            </div>
          )}

          <div className="space-y-2">
            <p id="backup-mode-label" className="text-xs font-semibold uppercase tracking-[0.14em] text-base-content/55">
              How to apply
            </p>
            <div role="group" aria-labelledby="backup-mode-label" className="grid grid-cols-2 gap-2">
              <button
                id="backup-mode-merge"
                type="button"
                onClick={() => setMode('merge')}
                aria-pressed={mode === 'merge'}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  mode === 'merge'
                    ? 'border-primary/60 bg-primary/15 text-base-content'
                    : 'border-base-300/70 bg-base-100/40 text-base-content/65'
                }`}
              >
                <span className="block font-semibold">Merge</span>
                <span className="block text-[0.65rem] text-base-content/55">
                  Keep newer local progress per item
                </span>
              </button>
              <button
                id="backup-mode-replace"
                type="button"
                onClick={() => setMode('replace')}
                aria-pressed={mode === 'replace'}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  mode === 'replace'
                    ? 'border-error/50 bg-error/10 text-base-content'
                    : 'border-base-300/70 bg-base-100/40 text-base-content/65'
                }`}
              >
                <span className="block font-semibold">Replace</span>
                <span className="block text-[0.65rem] text-base-content/55">
                  Overwrite local data with this backup
                </span>
              </button>
            </div>
          </div>

          <button
            id="backup-confirm-import"
            type="button"
            onClick={confirmImport}
            disabled={busy}
            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-all duration-150 active:scale-[0.99] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              mode === 'replace'
                ? 'bg-error text-error-content hover:brightness-110'
                : 'bg-primary text-primary-content hover:brightness-110'
            }`}
          >
            <Icon name="hero-arrow-up-tray" className="size-4" />
            {mode === 'replace' ? 'Replace local data' : 'Merge backup'}
          </button>
        </div>
      )}
    </div>
  );
}
