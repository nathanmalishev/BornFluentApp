import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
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
    ).toBe("Couldn't sync");
    expect(
      syncStatusText(
        { status: 'idle', pendingCount: 0, lastSyncedAt: null, lastError: null },
        now,
      ),
    ).toBe('Not synced yet');
  });
});

describe('SyncStatusView', () => {
  function renderView(state: SyncStatusState) {
    render(<SyncStatusView state={state} />);
  }

  it('renders the error state with details and no manual sync button', () => {
    renderView({
      status: 'error',
      pendingCount: 2,
      lastSyncedAt: '2026-01-10T11:50:00.000Z',
      lastError: 'Please check your connection.',
    });
    expect(document.getElementById('sync-status')).toHaveTextContent("Couldn't sync");
    expect(document.getElementById('sync-pending-count')).toHaveTextContent('2');
    expect(document.getElementById('sync-last-error')).toHaveTextContent('Please check your connection.');
    expect(document.getElementById('sync-now-button')).toBeNull();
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
    expect(document.getElementById('sync-now-button')).toBeNull();
    cleanup();

    renderView({
      status: 'offline',
      pendingCount: 4,
      lastSyncedAt: null,
      lastError: null,
    });
    expect(document.getElementById('sync-status')).toHaveTextContent('Offline · 4 changes waiting');
    expect(document.getElementById('sync-now-button')).toBeNull();
    cleanup();

    renderView({
      status: 'syncing',
      pendingCount: 1,
      lastSyncedAt: null,
      lastError: null,
    });
    expect(document.getElementById('sync-status')).toHaveTextContent('Syncing…');
  });
});
