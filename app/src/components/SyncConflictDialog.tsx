import { useApp } from '../lib/store';
import type { SyncConflict } from '../lib/syncQueue';
import { Icon } from './Icon';

function conflictTitle(conflict: SyncConflict): string {
  switch (conflict.recordType) {
    case 'wordProgress':
      return 'Word review progress';
    case 'category':
      return 'Vocabulary category';
    case 'settings':
      return 'Settings';
    case 'listeningMiss':
      return 'Listening practice';
    default:
      return 'Saved change';
  }
}

function summarizeValue(conflict: SyncConflict, value: any): string {
  if (!value || typeof value !== 'object') return String(value ?? '—');
  switch (conflict.recordType) {
    case 'wordProgress':
      return [value.status, value.updatedAt].filter(Boolean).join(' · ') || 'updated';
    case 'category':
      return value.name ? `"${value.name}"` : 'category';
    case 'listeningMiss':
      return `missed ${value.missCount ?? 1}${typeof value.lastScore === 'number' ? ` · ${value.lastScore}/100` : ''}`;
    case 'settings':
      return Object.keys(value).slice(0, 6).join(', ') || 'settings';
    default:
      return 'updated';
  }
}

export function SyncConflictDialog() {
  const { syncConflicts, resolveSyncConflict } = useApp();
  if (syncConflicts.length === 0) return null;

  return (
    <div
      id="sync-conflict-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Sync conflict"
      className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-4"
    >
      <div className="w-full max-w-md space-y-3 rounded-3xl border border-amber-500/40 bg-base-100 p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Icon name="hero-exclamation-triangle" className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-snug">
              You changed this on another device
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-base-content/55">
              Your local change has not been overwritten. Choose which version to keep.
            </p>
          </div>
        </div>

        <ul className="space-y-2">
          {syncConflicts.map((conflict, index) => (
            <li
              key={conflict.id}
              id={`sync-conflict-${index}`}
              data-conflict-id={conflict.id}
              className="space-y-2 rounded-2xl border border-base-300/70 bg-base-200/50 p-3"
            >
              <p className="text-xs font-semibold">{conflictTitle(conflict)}</p>
              <div className="space-y-1 text-[0.7rem] leading-relaxed text-base-content/65">
                <p data-side="local">
                  <span className="font-semibold text-base-content/80">Your version:</span>{' '}
                  {summarizeValue(conflict, conflict.local)}
                </p>
                <p data-side="remote">
                  <span className="font-semibold text-base-content/80">Other device:</span>{' '}
                  {summarizeValue(conflict, conflict.remote)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  id={`sync-conflict-keep-mine-${index}`}
                  data-choice="mine"
                  onClick={() => resolveSyncConflict(conflict.id, 'mine')}
                  className="inline-flex min-h-9 items-center justify-center rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-content"
                >
                  Keep mine
                </button>
                <button
                  type="button"
                  id={`sync-conflict-keep-theirs-${index}`}
                  data-choice="theirs"
                  onClick={() => resolveSyncConflict(conflict.id, 'theirs')}
                  className="inline-flex min-h-9 items-center justify-center rounded-full bg-base-300/70 px-3.5 py-1.5 text-xs font-semibold text-base-content"
                >
                  Use other device's version
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
