import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { defaultApiMock, renderApp } from '../../test/utils';
import { LARGE_PACK_BYTES } from './PackList';

vi.mock('../../lib/packs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/packs')>();
  return {
    ...actual,
    getMediaManifest: vi.fn(),
    listPackStatuses: vi.fn(),
    installPack: vi.fn(),
    removePack: vi.fn(),
    removeOrphanedCommunityPacks: vi.fn(),
  };
});

import {
  getMediaManifest,
  installPack,
  listPackStatuses,
  removeOrphanedCommunityPacks,
  removePack,
  type PackDescriptor,
  type PackStatus,
} from '../../lib/packs';

const byId = (id: string) => document.getElementById(id);

function makeDescriptor(packId: string, overrides: Partial<PackDescriptor> = {}): PackDescriptor {
  return {
    packId,
    type: packId === 'numbers' ? 'numbers' : 'community-story',
    title: packId === 'numbers' ? 'Number listening audio' : `Story ${packId}`,
    subtitle: 'Test pack',
    version: 1,
    totalBytes: 1024,
    fileCount: 2,
    files: [
      { key: `seed/audio/${packId}-1.mp3`, bytes: 512 },
      { key: `seed/audio/${packId}-2.mp3`, bytes: 512 },
    ],
    ...overrides,
  };
}

function makeStatus(
  descriptor: PackDescriptor,
  overrides: Partial<PackStatus> = {},
): PackStatus {
  return {
    packId: descriptor.packId,
    descriptor,
    record: null,
    installed: false,
    updateAvailable: false,
    installedFiles: 0,
    totalFiles: descriptor.fileCount,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMediaManifest).mockResolvedValue(null);
  vi.mocked(removeOrphanedCommunityPacks).mockResolvedValue([]);
  vi.mocked(removePack).mockResolvedValue(true);
});

afterEach(() => {
  try {
    delete (navigator as any).storage;
  } catch {
    /* ignore */
  }
});

describe('PackList UI', () => {
  it('shows empty state when no packs are available', async () => {
    vi.mocked(listPackStatuses).mockResolvedValue([]);
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('pack-list-empty')).toBeInTheDocument());
    expect(byId('pack-list-empty')).toHaveTextContent('No offline packs are available');
  });

  it('renders available, installed, and update pack states with metadata', async () => {
    const numbers = makeDescriptor('numbers');
    const installedDesc = makeDescriptor('community-story-1', {
      title: 'Installed Story',
      totalBytes: 2048,
    });
    const updateDesc = makeDescriptor('community-story-2', {
      title: 'Updatable Story',
      version: 2,
    });
    vi.mocked(listPackStatuses).mockResolvedValue([
      makeStatus(numbers),
      makeStatus(installedDesc, {
        installed: true,
        record: {
          packId: installedDesc.packId,
          type: 'community-story',
          version: 1,
          installedAt: '2026-01-01T00:00:00Z',
          bytes: 2048,
          files: installedDesc.files.map((file) => file.key),
        },
        installedFiles: 2,
      }),
      makeStatus(updateDesc, {
        installed: true,
        updateAvailable: true,
        record: {
          packId: updateDesc.packId,
          type: 'community-story',
          version: 1,
          installedAt: '2026-01-01T00:00:00Z',
          bytes: 1024,
          files: updateDesc.files.map((file) => file.key),
        },
      }),
    ]);
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('pack-numbers')).toBeInTheDocument());
    expect(byId('pack-numbers')).toHaveAttribute('data-pack-state', 'available');
    expect(byId('pack-numbers')).toHaveTextContent('2 files · 1 KB');
    expect(byId('pack-install-numbers')).toBeInTheDocument();
    expect(byId('pack-community-story-1')).toHaveAttribute('data-pack-state', 'installed');
    expect(byId('pack-community-story-1')).toHaveTextContent('2/2 files on device');
    expect(byId('pack-remove-community-story-1')).toBeInTheDocument();
    expect(byId('pack-community-story-2')).toHaveAttribute('data-pack-state', 'update');
    expect(byId('pack-update-community-story-2')).toBeInTheDocument();
    expect(byId('pack-remove-community-story-2')).toBeInTheDocument();
    expect(byId('pack-moderation-note')).toHaveTextContent('removed or');
    expect(byId('pack-moderation-note')).toHaveTextContent('reported');
  });

  it('shows download progress, supports cancel, and refreshes after remove', async () => {
    const descriptor = makeDescriptor('numbers', { totalBytes: 2048 });
    const descriptor2 = makeDescriptor('community-story-5', { title: 'Removable Story' });
    const installedStatus = makeStatus(descriptor2, {
      installed: true,
      record: {
        packId: descriptor2.packId,
        type: 'community-story',
        version: 1,
        installedAt: '2026-01-01T00:00:00Z',
        bytes: 1024,
        files: descriptor2.files.map((file) => file.key),
      },
      installedFiles: 2,
    });
    let statuses = [makeStatus(descriptor), installedStatus];
    vi.mocked(listPackStatuses).mockImplementation(async () => statuses);
    let resolveInstall: (value: any) => void = () => {};
    let capturedSignal: AbortSignal | undefined;
    let capturedProgress: ((p: any) => void) | undefined;
    vi.mocked(installPack).mockImplementation(
      (_descriptor, opts: any) =>
        new Promise((resolve) => {
          capturedSignal = opts?.signal;
          capturedProgress = opts?.onProgress;
          resolveInstall = resolve;
        }),
    );
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('pack-install-numbers')).toBeInTheDocument());
    fireEvent.click(byId('pack-install-numbers')!);
    await waitFor(() => expect(byId('pack-progress-numbers')).toBeInTheDocument());
    expect(byId('pack-numbers')).toHaveAttribute('data-pack-state', 'downloading');
    capturedProgress?.({
      packId: 'numbers',
      downloaded: 1,
      failed: 0,
      total: 2,
      bytes: 1024,
      fileCount: 2,
      totalBytes: 2048,
    });
    await waitFor(() =>
      expect(byId('pack-progress-numbers')).toHaveAttribute('aria-valuenow', '50'),
    );
    // Cancel aborts the active download controller.
    fireEvent.click(byId('pack-cancel-numbers')!);
    expect(capturedSignal?.aborted).toBe(true);
    resolveInstall({ status: 'aborted' });
    await waitFor(() => expect(byId('pack-progress-numbers')).toBeNull());

    // Remove calls removePack and reloads statuses.
    statuses = [makeStatus(descriptor)];
    fireEvent.click(byId('pack-remove-community-story-5')!);
    await waitFor(() => expect(removePack).toHaveBeenCalledWith('community-story-5'));
    await waitFor(() => expect(byId('pack-community-story-5')).toBeNull());
  });

  it('shows errors and quota warnings from install failures', async () => {
    const descriptor = makeDescriptor('numbers');
    vi.mocked(listPackStatuses).mockResolvedValue([makeStatus(descriptor)]);
    vi.mocked(installPack).mockResolvedValueOnce({
      status: 'error',
      error: '1 file failed to download. Please try again.',
    });
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('pack-install-numbers')).toBeInTheDocument());
    fireEvent.click(byId('pack-install-numbers')!);
    await waitFor(() =>
      expect(byId('pack-error-numbers')).toHaveTextContent('1 file failed to download'),
    );

    vi.mocked(installPack).mockResolvedValueOnce({
      status: 'quota',
      error: 'Not enough storage space on this device.',
    });
    fireEvent.click(byId('pack-install-numbers')!);
    await waitFor(() =>
      expect(byId('pack-quota-warning')).toHaveTextContent('Not enough storage space'),
    );
  });

  it('shows a low-storage quota warning and confirms large pack downloads', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: async () => ({ usage: 990, quota: 1000 }),
        persist: async () => true,
      },
    });
    const large = makeDescriptor('numbers', {
      totalBytes: LARGE_PACK_BYTES + 1024,
      fileCount: 5,
    });
    vi.mocked(listPackStatuses).mockResolvedValue([makeStatus(large)]);
    vi.mocked(installPack).mockResolvedValue({ status: 'installed', record: {} as any });
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('pack-install-numbers')).toBeInTheDocument());
    expect(byId('pack-quota-warning')).toBeInTheDocument();

    fireEvent.click(byId('pack-install-numbers')!);
    expect(byId('pack-confirm-dialog')).toBeInTheDocument();
    expect(installPack).not.toHaveBeenCalled();
    fireEvent.click(byId('pack-confirm-cancel')!);
    expect(byId('pack-confirm-dialog')).toBeNull();
    expect(installPack).not.toHaveBeenCalled();

    fireEvent.click(byId('pack-install-numbers')!);
    fireEvent.click(byId('pack-confirm-download')!);
    await waitFor(() => expect(installPack).toHaveBeenCalledTimes(1));
  });

  it('links number and community screens to the offline pack manager', async () => {
    vi.mocked(listPackStatuses).mockResolvedValue([]);
    const api = defaultApiMock({ signedIn: true });
    await renderApp({ route: '/vocab/listen/numbers', signedIn: true, api });
    expect(byId('numbers-offline-pack-link')).toHaveAttribute(
      'href',
      '/settings#offline-packs-section',
    );
    await renderApp({ route: '/vocab/listen/numbers/spot', signedIn: true, api });
    expect(byId('spot-offline-pack-link')).toHaveAttribute(
      'href',
      '/settings#offline-packs-section',
    );
    await renderApp({ route: '/community', signedIn: true, api });
    expect(byId('community-offline-packs-link')).toHaveAttribute(
      'href',
      '/settings#offline-packs-section',
    );
  });
});
