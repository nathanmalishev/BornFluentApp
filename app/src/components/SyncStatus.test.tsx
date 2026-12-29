import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SyncStatusView, syncStatusText } from './SyncStatus';
import type { SyncStatusState } from '../lib/store';

afterEach(cleanup);

const now = Date.parse('2026-01-10T12:00:00.000Z');

describe('sync status copy', () => {
  it('renders human labels for every sync state', () => {
    expect(
      syncStatusText(
        { status: 'synced', pendingCount: 0, lastSyncedAt: '2026-01-10T11:59:40.000Z', lastError: null },
        now,
      ),
    ).toBe('Synced just now');
    expect(
      syncStatusText(
        { status: 'synced', pendingCount: 0, lastSyncedAt: '2026-01-10T11:55:00.000Z', lastError: null },
        now,
      ),
    ).toBe('Synced 5 min ago');
    expect(
      syncStatusText(
        { status: 'syncing', pendingCount: 2, lastSyncedAt: null, lastError: null },
        now,
      ),
    ).toBe('Syncing…');
    expect(
      syncStatusText(
        { status: 'offline', pendingCount: 3, lastSyncedAt: null, lastError: null },
        now,
      ),
    ).toBe('Offline · 3 changes waiting');
    expect(
      syncStatusText(
        { status: 'offline', pendingCount: 1, lastSyncedAt: null, lastError: null },
        now,
      ),
    ).toBe('Offline · 1 change waiting');
    expect(
      syncStatusText(
        { status: 'error', pendingCount: 1, lastSyncedAt: null, lastError: 'Invalid' },
        now,
      ),
    ).toBe("Couldn't sync · Retry");
    expect(
      syncStatusText(
        { status: 'idle', pendingCount: 0, lastSyncedAt: null, lastError: null },
        now,
      ),
    ).toBe('Not synced yet');
  });
});

describe('SyncStatusView', () => {
  function renderView(state: SyncStatusState, opts: { online?: boolean; busy?: boolean; onSyncNow?: () => void } = {}) {
    const onSyncNow = opts.onSyncNow ?? vi.fn();
    render(
      <SyncStatusView
        state={state}
        online={opts.online ?? true}
        busy={opts.busy}
        onSyncNow={onSyncNow}
      />,
    );
    return onSyncNow;
  }

  it('renders the error/retry state and calls sync when Retry is clicked', () => {
    const onSyncNow = renderView({
      status: 'error',
      pendingCount: 2,
      lastSyncedAt: '2026-01-10T11:50:00.000Z',
      lastError: 'Please check your connection.',
    });
    expect(document.getElementById('sync-status')).toHaveTextContent("Couldn't sync · Retry");
    expect(document.getElementById('sync-pending-count')).toHaveTextContent('2');
    expect(document.getElementById('sync-last-error')).toHaveTextContent('Please check your connection.');
    const button = document.getElementById('sync-now-button')!;
    expect(button).toHaveTextContent('Retry');
    fireEvent.click(button);
    expect(onSyncNow).toHaveBeenCalledTimes(1);
  });

  it('renders synced/offline/syncing states and accessible ids', () => {
    renderView({
      status: 'synced',
      pendingCount: 0,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    });
    expect(document.getElementById('sync-status')).toHaveTextContent('Synced just now');
    expect(document.getElementById('sync-pending-count')).toHaveTextContent('0');
    expect(document.getElementById('sync-now-button')).not.toBeDisabled();
    cleanup();

    renderView({
      status: 'offline',
      pendingCount: 4,
      lastSyncedAt: null,
      lastError: null,
    }, { online: false });
    expect(document.getElementById('sync-status')).toHaveTextContent('Offline · 4 changes waiting');
    expect(document.getElementById('sync-now-button')).toBeDisabled();
    cleanup();

    renderView({
      status: 'syncing',
      pendingCount: 1,
      lastSyncedAt: null,
      lastError: null,
    });
    expect(document.getElementById('sync-status')).toHaveTextContent('Syncing…');
    expect(document.getElementById('sync-now-button')).toBeDisabled();
  });
});
