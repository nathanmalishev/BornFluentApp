import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultApiMock, renderApp, waitFor } from '../../test/utils';
import type { PackDescriptor, PackStatus } from '../../lib/packs';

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
  listPackStatuses,
  removeOrphanedCommunityPacks,
  removePack,
} from '../../lib/packs';

const byId = (id: string) => document.getElementById(id);

function descriptor(packId: string, type: PackDescriptor['type'], language?: string): PackDescriptor {
  return {
    packId,
    type,
    title: type === 'numbers' ? 'Number listening audio' : 'Community story',
    subtitle: 'Test pack',
    version: 1,
    totalBytes: 1024,
    fileCount: 2,
    files: [
      { key: `${language ?? 'zh'}/seed/audio/${packId}-1.mp3`, bytes: 512 },
      { key: `${language ?? 'zh'}/seed/audio/${packId}-2.mp3`, bytes: 512 },
    ],
    meta: language ? { language } : undefined,
  };
}

function status(pack: PackDescriptor): PackStatus {
  return {
    packId: pack.packId,
    descriptor: pack,
    record: null,
    installed: false,
    updateAvailable: false,
    installedFiles: 0,
    totalFiles: pack.fileCount,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMediaManifest).mockResolvedValue(null);
  vi.mocked(removeOrphanedCommunityPacks).mockResolvedValue([]);
  vi.mocked(removePack).mockResolvedValue(true);
});

afterEach(() => {
  localStorage.clear();
});

function mockPacks() {
  vi.mocked(listPackStatuses).mockResolvedValue([
    status(descriptor('numbers', 'numbers')),
    status(descriptor('numbers-es', 'numbers', 'es')),
    status(descriptor('numbers-fr', 'numbers', 'fr')),
    status(descriptor('community-es', 'community-story', 'es')),
    status(descriptor('community-fr', 'community-story', 'fr')),
    status(descriptor('community-zh', 'community-story', 'zh')),
    status(descriptor('community-ru', 'community-story', 'ru')),
  ]);
}

describe('PackList French language filtering', () => {
  it('shows only the French numbers pack and French community packs for fr', async () => {
    mockPacks();
    await renderApp({
      route: '/fr/settings',
      signedIn: true,
      language: 'fr',
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('pack-numbers-fr')).toBeInTheDocument());
    expect(byId('pack-numbers')).toBeNull();
    expect(byId('pack-numbers-es')).toBeNull();
    expect(byId('pack-community-fr')).toBeInTheDocument();
    expect(byId('pack-community-es')).toBeNull();
    expect(byId('pack-community-zh')).toBeNull();
    expect(byId('pack-community-ru')).toBeNull();
    expect(byId('pack-list')).toHaveTextContent(
      'Download number audio or community stories explicitly.',
    );
  });

  it('keeps legacy numbers and Chinese community packs for zh', async () => {
    mockPacks();
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('pack-numbers')).toBeInTheDocument());
    expect(byId('pack-numbers-fr')).toBeNull();
    expect(byId('pack-community-zh')).toBeInTheDocument();
    expect(byId('pack-community-fr')).toBeNull();
  });
});
