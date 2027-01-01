import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { useApp } from '../../lib/store';
import { api } from '../../lib/api';
import { getAllPackRecords } from '../../lib/db';
import { cachedKeysForPack } from '../../lib/mediaStore';
import {
  getMediaManifest,
  installPack,
  listPackStatuses,
  removeOrphanedCommunityPacks,
  removePack,
  type PackDescriptor,
  type PackInstallProgress,
  type PackStatus,
} from '../../lib/packs';
import type { CommunityStory } from '../../lib/types';

/** Packs at/above this estimated size ask for confirmation first. */
export const LARGE_PACK_BYTES = 20 * 1024 * 1024;

function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return 'Size unknown';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusForRecord(record: Awaited<ReturnType<typeof getAllPackRecords>>[number]): PackStatus {
  const descriptor: PackDescriptor = {
    packId: record.packId,
    type: record.type === 'numbers' ? 'numbers' : 'community-story',
    title: String(record.meta?.titleEn || record.meta?.titleZh || record.packId),
    subtitle: 'Installed offline pack',
    version: record.version,
    totalBytes: record.bytes,
    fileCount: record.files.length,
    files: record.files.map((key) => ({ key })),
    meta: record.meta,
  };
  return {
    packId: record.packId,
    descriptor,
    record,
    installed: true,
    updateAvailable: false,
    installedFiles: cachedKeysForPack(record.files).length,
    totalFiles: record.files.length,
  };
}

export function PackList() {
  const { online, mediaVersion, bumpMediaVersion, pushFlash, language, features } = useApp();
  const [statuses, setStatuses] = useState<PackStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [installing, setInstalling] = useState<Record<string, PackInstallProgress>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmPack, setConfirmPack] = useState<PackDescriptor | null>(null);
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const abortRefs = useRef<Record<string, AbortController>>({});

  const load = useCallback(async () => {
    let cancelled = false;
    setLoading(true);
    try {
      const manifest = await getMediaManifest();
      let stories: CommunityStory[] = [];
      if (online) {
        try {
          const res = await api.communityStories();
          if (Array.isArray(res?.stories)) {
            stories = res.stories;
            // Moderation: remove offline copies of stories no longer listed.
            const ids = stories
              .map((entry) => entry?.story?.id)
              .filter((id): id is number => typeof id === 'number');
            await removeOrphanedCommunityPacks(ids);
          }
        } catch {
          /* offline / API failure: keep existing installed pack descriptors below */
        }
      }
      const available = await listPackStatuses({ stories, manifest });
      const records = await getAllPackRecords();
      const known = new Set(available.map((status) => status.packId));
      const extra = records
        .filter((record) => !known.has(record.packId))
        .map((record) => statusForRecord(record));
      const visible = [...available, ...extra]
        .filter((status) => status.installed || status.descriptor.fileCount > 0)
        .filter((status) => {
          if (status.descriptor.type === 'numbers') {
            const metaLanguage =
              typeof status.descriptor.meta?.language === 'string' &&
              status.descriptor.meta.language !== ''
                ? status.descriptor.meta.language
                : null;
            const packLanguage =
              metaLanguage ??
              (status.packId === 'numbers'
                ? 'zh'
                : status.packId.startsWith('numbers-')
                  ? status.packId.slice('numbers-'.length)
                  : language);
            return features.numberGames && packLanguage === language;
          }
          if (status.descriptor.type === 'community-story') {
            return (status.descriptor.meta?.language ?? language) === language;
          }
          return true;
        });
      if (!cancelled) setStatuses(visible);
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        try {
          const estimate = await navigator.storage.estimate();
          if (!cancelled) {
            setStorageInfo({
              usage: typeof estimate.usage === 'number' ? estimate.usage : 0,
              quota: typeof estimate.quota === 'number' ? estimate.quota : 0,
            });
          }
        } catch {
          /* ignore estimate failures */
        }
      }
    } finally {
      if (!cancelled) setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [online, language, features.numberGames]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void load().then((fn) => {
      cleanup = fn;
    });
    return () => cleanup?.();
  }, [load, mediaVersion]);

  async function startInstall(descriptor: PackDescriptor) {
    const packId = descriptor.packId;
    setErrors((prev) => {
      const next = { ...prev };
      delete next[packId];
      return next;
    });
    setQuotaWarning(null);
    const controller = new AbortController();
    abortRefs.current[packId] = controller;
    setInstalling((prev) => ({
      ...prev,
      [packId]: {
        packId,
        downloaded: 0,
        failed: 0,
        total: descriptor.fileCount,
        bytes: 0,
        fileCount: descriptor.fileCount,
        totalBytes: descriptor.totalBytes,
      },
    }));
    try {
      const result = await installPack(descriptor, {
        signal: controller.signal,
        onProgress: (progress) => {
          setInstalling((prev) =>
            prev[packId] ? { ...prev, [packId]: progress } : prev,
          );
        },
      });
      if (result.status === 'installed') {
        pushFlash('info', `${descriptor.title} is ready offline.`);
        bumpMediaVersion();
      } else if (result.status === 'aborted') {
        pushFlash('info', 'Pack download cancelled.');
      } else if (result.status === 'quota') {
        const message = result.error || 'Not enough storage space on this device.';
        setQuotaWarning(message);
        setErrors((prev) => ({ ...prev, [packId]: message }));
      } else {
        setErrors((prev) => ({
          ...prev,
          [packId]: result.error || 'Download failed. Please try again.',
        }));
      }
    } catch (err: any) {
      setErrors((prev) => ({
        ...prev,
        [packId]: err?.message || 'Download failed. Please try again.',
      }));
    } finally {
      delete abortRefs.current[packId];
      setInstalling((prev) => {
        const next = { ...prev };
        delete next[packId];
        return next;
      });
    }
  }

  function onInstallClick(status: PackStatus) {
    if (!online) return;
    if (status.descriptor.totalBytes >= LARGE_PACK_BYTES) {
      setConfirmPack(status.descriptor);
      return;
    }
    void startInstall(status.descriptor);
  }

  function onCancel(packId: string) {
    abortRefs.current[packId]?.abort();
  }

  async function onRemove(status: PackStatus) {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[status.packId];
      return next;
    });
    const removed = await removePack(status.packId);
    if (removed) {
      pushFlash('info', `${status.descriptor.title} removed from this device.`);
      bumpMediaVersion();
    }
  }

  const storageLow =
    storageInfo && storageInfo.quota > 0
      ? storageInfo.quota - storageInfo.usage < LARGE_PACK_BYTES
      : false;

  return (
    <div id="pack-list" className="space-y-3">
      <div className="rounded-3xl border border-base-300/55 bg-base-200/45 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-sky-500/15 text-sky-500">
            <Icon name="hero-archive-box" className="size-[1.15rem]" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-medium">Optional offline packs</p>
            <p className="text-xs leading-relaxed text-base-content/55">
              {features.numberGames
                ? 'Download number audio or community stories explicitly. Packs are never downloaded automatically, including when Offline mode is on.'
                : 'Download community stories explicitly. Packs are never downloaded automatically, including when Offline mode is on.'}
            </p>
            <p id="pack-storage-info" className="text-[0.68rem] leading-relaxed text-base-content/50">
              {storageInfo && storageInfo.quota > 0
                ? `On-device storage: ${formatBytes(storageInfo.usage)} used of ${formatBytes(storageInfo.quota)} available.`
                : 'Storage use is managed by your device.'}
            </p>
            {(storageLow || quotaWarning) && (
              <p
                id="pack-quota-warning"
                role="status"
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
              >
                {quotaWarning ||
                  'Storage is getting full. Remove a pack or free space before downloading more.'}
              </p>
            )}
            <p id="pack-moderation-note" className="text-[0.68rem] leading-relaxed text-base-content/45">
              Community packs refresh with the community catalog: stories that are removed or
              reported are deleted from this device.
            </p>
          </div>
        </div>
      </div>

      {loading && statuses.length === 0 && (
        <p id="pack-list-loading" className="px-1 text-xs text-base-content/50">
          Checking available packs…
        </p>
      )}

      {!loading && statuses.length === 0 && (
        <p
          id="pack-list-empty"
          className="rounded-2xl border border-dashed border-base-300/70 bg-base-200/30 p-4 text-xs text-base-content/55"
        >
          No offline packs are available right now. Connect to the internet and check again.
        </p>
      )}

      {statuses.map((status) => {
        const { descriptor, packId } = status;
        const progress = installing[packId];
        const error = errors[packId];
        const percent = progress
          ? progress.totalBytes > 0
            ? Math.min(100, Math.round(((progress.bytes || 0) / progress.totalBytes) * 100))
            : progress.total > 0
              ? Math.min(100, Math.round(((progress.downloaded || 0) / progress.total) * 100))
              : 0
          : 0;
        const stateLabel = progress
          ? 'Downloading…'
          : status.updateAvailable
            ? 'Update available'
            : status.installed
              ? 'Installed'
              : 'Available';
        return (
          <article
            key={packId}
            id={`pack-${packId}`}
            data-pack-state={
              progress
                ? 'downloading'
                : status.updateAvailable
                  ? 'update'
                  : status.installed
                    ? 'installed'
                    : 'available'
            }
            className="rounded-2xl border border-base-300/65 bg-base-200/40 p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug">{descriptor.title}</p>
                {descriptor.subtitle && (
                  <p className="mt-0.5 text-xs text-base-content/55">{descriptor.subtitle}</p>
                )}
                <p className="mt-1 text-[0.7rem] text-base-content/50">
                  {`${descriptor.fileCount} ${descriptor.fileCount === 1 ? 'file' : 'files'} · ${formatBytes(descriptor.totalBytes)}`}
                  {status.installed
                    ? ` · ${status.installedFiles}/${status.totalFiles} files on device`
                    : ''}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider ${
                  status.installed
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-base-300/70 text-base-content/55'
                }`}
              >
                {stateLabel}
              </span>
            </div>

            {progress && (
              <div className="mt-3 space-y-1.5">
                <div
                  id={`pack-progress-${packId}`}
                  role="progressbar"
                  aria-label={`${descriptor.title} download progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  className="h-2 w-full overflow-hidden rounded-full bg-base-300/70"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-200"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="text-[0.68rem] text-base-content/55">
                  {`Downloading ${progress.downloaded} of ${progress.total} files · ${formatBytes(progress.bytes)}`}
                </p>
              </div>
            )}

            {error && (
              <p
                id={`pack-error-${packId}`}
                role="alert"
                className="mt-2 flex items-center gap-1.5 text-xs text-error"
              >
                <Icon name="hero-exclamation-circle" className="size-4 shrink-0" />
                {error}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {progress ? (
                <button
                  type="button"
                  id={`pack-cancel-${packId}`}
                  onClick={() => onCancel(packId)}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-base-300/70 px-3.5 py-1.5 text-xs font-semibold text-base-content transition-colors hover:bg-base-300"
                >
                  <Icon name="hero-x-mark" className="size-4" />
                  Cancel download
                </button>
              ) : (
                <>
                  {(!status.installed || status.updateAvailable) && (
                    <button
                      type="button"
                      id={status.installed ? `pack-update-${packId}` : `pack-install-${packId}`}
                      disabled={!online}
                      onClick={() => onInstallClick(status)}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-content shadow-sm transition-all hover:brightness-110 disabled:opacity-50"
                    >
                      <Icon name="hero-arrow-down-tray" className="size-4" />
                      {status.installed ? 'Update pack' : 'Download for offline'}
                    </button>
                  )}
                  {status.installed && (
                    <button
                      type="button"
                      id={`pack-remove-${packId}`}
                      onClick={() => void onRemove(status)}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-error/10 px-3.5 py-1.5 text-xs font-semibold text-error transition-colors hover:bg-error/15"
                    >
                      <Icon name="hero-trash" className="size-4" />
                      Remove
                    </button>
                  )}
                </>
              )}
              {!online && !status.installed && (
                <span className="text-[0.68rem] text-base-content/45">
                  Connect to the internet to download.
                </span>
              )}
            </div>
          </article>
        );
      })}

      {confirmPack && (
        <div
          id="pack-confirm-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm offline pack download"
          className="rounded-2xl border border-primary/30 bg-base-200 p-4 shadow-lg"
        >
          <p className="text-sm font-semibold">Download {confirmPack.title}?</p>
          <p className="mt-1 text-xs leading-relaxed text-base-content/60">
            {`${confirmPack.fileCount} files · about ${formatBytes(confirmPack.totalBytes)}. Downloads are best on Wi-Fi and can be cancelled while in progress.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              id="pack-confirm-download"
              onClick={() => {
                const pack = confirmPack;
                setConfirmPack(null);
                void startInstall(pack);
              }}
              className="inline-flex min-h-9 items-center justify-center rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-content"
            >
              Download pack
            </button>
            <button
              type="button"
              id="pack-confirm-cancel"
              onClick={() => setConfirmPack(null)}
              className="inline-flex min-h-9 items-center justify-center rounded-full bg-base-300/70 px-3.5 py-1.5 text-xs font-semibold text-base-content"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
