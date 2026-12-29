import { useEffect, useState } from 'react';
import { useApp, type SyncStatusKind, type SyncStatusState } from '../lib/store';
import { Icon } from './Icon';

export function formatRelativeSyncTime(iso: string | null, now: number = Date.now()): string {
  if (!iso) return 'never';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'never';
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}${diffHours === 1 ? ' hour' : ' hours'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}${diffDays === 1 ? ' day' : ' days'} ago`;
}

export function syncStatusText(state: SyncStatusState, now: number = Date.now()): string {
  const pending = state.pendingCount;
  switch (state.status) {
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return pending > 0
        ? `Offline · ${pending} ${pending === 1 ? 'change' : 'changes'} waiting`
        : 'Offline';
    case 'error':
      return "Couldn't sync · Retry";
    case 'synced':
      return `Synced ${formatRelativeSyncTime(state.lastSyncedAt, now)}`;
    default:
      if (pending > 0) {
        return `${pending} ${pending === 1 ? 'change' : 'changes'} waiting`;
      }
      return state.lastSyncedAt
        ? `Synced ${formatRelativeSyncTime(state.lastSyncedAt, now)}`
        : 'Not synced yet';
  }
}

export function syncStatusIcon(state: SyncStatusState): string {
  switch (state.status) {
    case 'offline':
      return 'hero-cloud';
    case 'error':
      return 'hero-exclamation-circle';
    case 'synced':
      return 'hero-check-circle';
    case 'syncing':
      return 'hero-arrow-path';
    default:
      return 'hero-cloud-arrow-up';
  }
}

export interface SyncStatusViewProps {
  state: SyncStatusState;
  online?: boolean;
  busy?: boolean;
  onSyncNow: () => void;
}

export function SyncStatusView({ state, online = true, busy = false, onSyncNow }: SyncStatusViewProps) {
  const label = syncStatusText(state);
  const disabled = busy || !online || state.status === 'syncing';
  const buttonLabel = state.status === 'error' ? 'Retry' : busy ? 'Syncing…' : 'Sync now';
  return (
    <div
      id="sync-status-card"
      className="rounded-3xl border border-base-300/55 bg-base-200/45 p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] ${
              state.status === 'error'
                ? 'bg-error/15 text-error'
                : state.status === 'offline'
                  ? 'bg-base-300/70 text-base-content/55'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
            }`}
            aria-hidden="true"
          >
            <Icon name={syncStatusIcon(state)} className="size-[1.15rem]" />
          </span>
          <div className="min-w-0">
            <p
              id="sync-status"
              role="status"
              aria-live="polite"
              className="text-sm font-semibold leading-snug"
            >
              {label}
            </p>
            <p id="sync-last-synced" className="mt-0.5 text-xs text-base-content/50">
              {`Last synced ${formatRelativeSyncTime(state.lastSyncedAt)} · Changes waiting: `}
              <span id="sync-pending-count" className="font-semibold tabular-nums">
                {state.pendingCount}
              </span>
            </p>
            {state.status === 'error' && state.lastError && (
              <p id="sync-last-error" className="mt-1 text-xs leading-relaxed text-error">
                {state.lastError}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          id="sync-now-button"
          disabled={disabled}
          onClick={onSyncNow}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-content shadow-sm transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
        >
          <Icon name="hero-arrow-path" className="size-4" />
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}

/** Live sync status chip + manual sync/retry button. */
export function SyncStatus() {
  const { syncStatus, syncNow, signedIn, online } = useApp();
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  // Keep relative time copy fresh without creating background sync work.
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!signedIn) return null;

  async function handleSyncNow() {
    if (busy) return;
    setBusy(true);
    try {
      await syncNow();
    } finally {
      setBusy(false);
    }
  }

  return (
    <SyncStatusView
      state={syncStatus}
      online={online}
      busy={busy}
      onSyncNow={() => void handleSyncNow()}
    />
  );
}
