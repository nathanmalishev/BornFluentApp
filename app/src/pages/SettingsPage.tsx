import { useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { validateSettings, type UserSettings } from '../lib/settings';
import { pausePreset, formatPauseSeconds, formatSpeed } from '../lib/readerHelpers';
import { cachedSizeBytes } from '../lib/mediaStore';

const PINYIN_OPTIONS = [
  { value: 'off', label: 'Off', subtitle: 'No pinyin', icon: 'hero-eye-slash' },
  { value: 'smart', label: 'Smart', subtitle: 'Tap to reveal', icon: 'hero-light-bulb' },
  { value: 'full', label: 'Full', subtitle: 'Always shown', icon: 'hero-language' },
] as const;

const THEME_OPTIONS = [
  { value: 'dark', label: 'Dark', subtitle: 'Low light', swatch: 'bg-neutral-800' },
  { value: 'warm', label: 'Warm', subtitle: 'Paper', swatch: 'bg-amber-200' },
  { value: 'light', label: 'Light', subtitle: 'Daylight', swatch: 'bg-stone-100' },
] as const;

const FONT_SIZE_OPTIONS = [
  { value: 'small', label: 'Small', subtitle: 'Compact' },
  { value: 'medium', label: 'Medium', subtitle: 'Default' },
  { value: 'large', label: 'Large', subtitle: 'Comfortable' },
  { value: 'xlarge', label: 'XL', subtitle: 'Largest' },
] as const;

const SPEED_PRESETS = ['0.5', '0.75', '1.0', '1.25', '1.5', '2.0'];
const PAUSE_PRESETS = ['2.0', '3.0', '5.0', '8.0'];

const CHIP_ACTIVE =
  'border-primary/60 bg-primary/15 text-primary shadow-sm ring-1 ring-primary/25';
const CHIP_INACTIVE =
  'border-base-300/70 bg-base-100/40 text-base-content/70 hover:border-primary/30 hover:bg-base-200/70 hover:text-base-content';

function speedActive(current: number | string, preset: string): boolean {
  const a = typeof current === 'number' ? current : parseFloat(String(current));
  const b = parseFloat(preset);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.001;
}

function speedLabel(value: number | string): string {
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return '1×';
  const formatted = n === Math.round(n) ? String(Math.trunc(n)) : String(Number(n.toFixed(2)));
  return `${formatted}×`;
}

function pauseLabel(value: number | string): string {
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return '3s';
  const formatted = n === Math.round(n) ? String(Math.trunc(n)) : String(Number(n.toFixed(2)));
  return `${formatted}s`;
}

function OptionChip({
  id,
  label,
  subtitle,
  icon,
  swatch,
  active,
  onClick,
  field,
  value,
}: {
  id: string;
  label: string;
  subtitle?: string;
  icon?: string;
  swatch?: string;
  active: boolean;
  onClick: () => void;
  field?: string;
  value?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      data-phx-theme={field === 'theme' ? value : undefined}
      data-field={field}
      data-setting={value}
      aria-pressed={active}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl border px-3 py-2 text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98] ${
        active ? CHIP_ACTIVE : CHIP_INACTIVE
      }`}
    >
      <span className="inline-flex items-center gap-1.5">
        {swatch && <span className={`size-3 rounded-full ring-1 ring-base-content/25 ${swatch}`} aria-hidden="true" />}
        {icon && <Icon name={icon} className="size-4" />}
        {label}
      </span>
      {subtitle && (
        <span className="text-[0.68rem] font-normal leading-tight text-base-content/55">{subtitle}</span>
      )}
    </button>
  );
}

function ToggleInput({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="fieldset mb-2">
      <label htmlFor={id}>
        <span className="label">
          <input
            type="checkbox"
            id={id}
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="toggle toggle-primary"
          />
          {label}
        </span>
      </label>
    </div>
  );
}

export function SettingsPage() {
  const app = useApp();
  const { settings, updateSettings, pushFlash } = app;
  const [pending, setPending] = useState<UserSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [shadowPauseCustom, setShadowPauseCustom] = useState(() => !pausePreset(settings.shadowPauseSeconds));
  const [repeatPauseCustom, setRepeatPauseCustom] = useState(() => !pausePreset(settings.repeatPauseSeconds));

  const errors = useMemo(() => validateSettings(pending), [pending]);
  const hasErrors = Object.keys(errors).length > 0;

  function patch(p: Partial<UserSettings>, opts: { previewTheme?: boolean } = {}) {
    const next = { ...pending, ...p };
    setPending(next);
    if (opts.previewTheme && p.theme) app.applyThemeChoice(p.theme);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (hasErrors) return;
    setSaving(true);
    updateSettings(pending);
    pushFlash('info', 'Settings saved.');
    setTimeout(() => setSaving(false), 150);
  }

  // Offline section state
  const {
    offline,
    catalog,
    startVocabDownload,
    cancelVocabDownload,
    startOfflineDownload,
    setOfflineMode,
    clearOfflineDownloads,
    setAutoCacheStories,
  } = app;
  const dl = offline.vocabDownload;
  const ol = offline.offlineLibrary;
  const vocabPercent = dl.total > 0 ? Math.min(100, Math.round((dl.downloaded / dl.total) * 100)) : 0;
  const offlinePercent =
    ol.total > 0 ? Math.min(100, Math.round((ol.downloaded / ol.total) * 100)) : 0;
  const cachedStoriesCount = useMemo(
    () => catalog.officialStories.filter((s) => app.isStoryCachedNow(s.id)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, app.mediaVersion, app.flashingStories],
  );
  const cacheBytes = useMemo(
    () => cachedSizeBytes(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [app.mediaVersion],
  );

  return (
    <AppShell activeNav="settings">
      <div id="settings-page" className="space-y-6 py-2">
        <header className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Preferences</p>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-base-content/70">Tune how stories look and play while you read.</p>
        </header>

        <form id="settings-form" onSubmit={onSubmit} className="space-y-5">
          <section className="space-y-2.5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
                Display
              </h2>
              <p className="text-xs text-base-content/55">
                How Chinese text and translations appear in the reader.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <div className="space-y-2">
                <p id="pinyin-mode-label" className="text-sm font-medium">
                  Pinyin mode
                </p>
                <div role="group" aria-labelledby="pinyin-mode-label" className="flex gap-2">
                  {PINYIN_OPTIONS.map((option) => (
                    <OptionChip
                      key={option.value}
                      id={`pinyin-mode-${option.value}`}
                      field="pinyin_mode"
                      value={option.value}
                      label={option.label}
                      subtitle={option.subtitle}
                      icon={option.icon}
                      active={pending.pinyinMode === option.value}
                      onClick={() => patch({ pinyinMode: option.value })}
                    />
                  ))}
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
                  <ToggleInput
                    id="show-english-input"
                    label="Show English by default"
                    checked={pending.showEnglish}
                    onChange={(v) => patch({ showEnglish: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Display English translations beneath each sentence.
                  </p>
                </div>
                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
                  <ToggleInput
                    id="tone-colors-input"
                    label="Tone colors"
                    checked={pending.toneColors}
                    onChange={(v) => patch({ toneColors: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Color pinyin syllables by tone (mā, má, mǎ, mà).
                  </p>
                </div>
                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
                  <ToggleInput
                    id="auto-scroll-input"
                    label="Auto-scroll while playing"
                    checked={pending.autoScroll}
                    onChange={(v) => patch({ autoScroll: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Scroll the page to follow the highlighted word.
                  </p>
                </div>
                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3 sm:col-span-2">
                  <ToggleInput
                    id="continuous-reading-input"
                    label="Read the whole story on one page"
                    checked={pending.continuousReading}
                    onChange={(v) => patch({ continuousReading: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Show all chapters together instead of one chapter at a time, and play the audio
                    straight through.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
                Appearance
              </h2>
              <p className="text-xs text-base-content/55">
                Choose a reading surface and text size that feels comfortable.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <div className="space-y-2">
                <p id="theme-label" className="text-sm font-medium">
                  Theme
                </p>
                <div role="group" aria-labelledby="theme-label" className="flex gap-2">
                  {THEME_OPTIONS.map((option) => (
                    <OptionChip
                      key={option.value}
                      id={`theme-${option.value}`}
                      field="theme"
                      value={option.value}
                      label={option.label}
                      subtitle={option.subtitle}
                      swatch={option.swatch}
                      active={pending.theme === option.value}
                      onClick={() => patch({ theme: option.value }, { previewTheme: true })}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p id="font-size-label" className="text-sm font-medium">
                  Font size
                </p>
                <div role="group" aria-labelledby="font-size-label" className="flex gap-2">
                  {FONT_SIZE_OPTIONS.map((option) => (
                    <OptionChip
                      key={option.value}
                      id={`font-size-${option.value}`}
                      field="font_size"
                      value={option.value}
                      label={option.label}
                      subtitle={option.subtitle}
                      active={pending.fontSize === option.value}
                      onClick={() => patch({ fontSize: option.value })}
                    />
                  ))}
                </div>
              </div>

              <div
                id="traditional-note"
                className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-base-300/80 bg-base-100/30 p-3"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-base-content/75">
                    Traditional Chinese
                    <span className="inline-flex items-center rounded-full bg-base-300/60 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-base-content/60">
                      Phase 2
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-base-content/55">
                    Simplified Chinese only for now. Traditional character display is coming later.
                  </p>
                </div>
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-base-300/50 text-base-content/40"
                  aria-hidden="true"
                >
                  <Icon name="hero-lock-closed" className="size-4" />
                </span>
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
                Playback
              </h2>
              <p className="text-xs text-base-content/55">
                Control narration speed and shadow-reading pauses in the story reader.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Audio speed</p>
                  <p className="text-xs text-base-content/55">
                    Presets cover the most common listening speeds.
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                  {speedLabel(pending.playbackSpeed)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {SPEED_PRESETS.map((preset) => (
                  <OptionChip
                    key={preset}
                    id={`playback-speed-preset-${preset.replace('.', '-')}`}
                    field="playback_speed"
                    value={preset}
                    label={speedLabel(preset)}
                    active={speedActive(pending.playbackSpeed, preset)}
                    onClick={() => patch({ playbackSpeed: parseFloat(preset) })}
                  />
                ))}
              </div>

              <div className="fieldset mb-2">
                <label htmlFor="playback-speed">
                  <span className="label mb-1">Custom speed (0.5–2.0)</span>
                  <input
                    type="number"
                    id="playback-speed"
                    min="0.5"
                    max="2"
                    step="0.25"
                    inputMode="decimal"
                    value={String(pending.playbackSpeed)}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value);
                      patch({ playbackSpeed: Number.isFinite(n) ? n : pending.playbackSpeed });
                    }}
                    className={`w-full input bg-base-100/60 font-medium tabular-nums ${
                      errors.playbackSpeed ? 'input-error' : ''
                    }`}
                  />
                </label>
                {errors.playbackSpeed?.map((m, i) => (
                  <p key={i} className="mt-1.5 flex gap-2 items-center text-sm text-error">
                    <Icon name="hero-exclamation-circle" className="size-5" />
                    {m}
                  </p>
                ))}
              </div>

              <div className="space-y-3 border-t border-base-300/60 pt-4">
                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
                  <ToggleInput
                    id="shadow-reading-input"
                    label="Shadow reading"
                    checked={pending.shadowReading}
                    onChange={(v) => patch({ shadowReading: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Pause after each sentence so you can read it aloud.
                  </p>
                </div>

                <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
                  <ToggleInput
                    id="repeat-sentence-input"
                    label="Repeat sentence"
                    checked={pending.repeatSentence}
                    onChange={(v) => patch({ repeatSentence: v })}
                  />
                  <p className="text-xs leading-relaxed text-base-content/55">
                    Play each sentence twice before moving on.
                  </p>
                </div>

                {/* Repeat pause */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Pause before repeating</p>
                      <p className="text-xs text-base-content/55">
                        How long the player waits before replaying the sentence.
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                      {pauseLabel(pending.repeatPauseSeconds)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {PAUSE_PRESETS.map((preset) => (
                      <OptionChip
                        key={preset}
                        id={`repeat-pause-preset-${preset.replace('.', '-')}`}
                        field="repeat_pause_seconds"
                        value={preset}
                        label={pauseLabel(preset)}
                        active={
                          !repeatPauseCustom && speedActive(pending.repeatPauseSeconds, preset)
                        }
                        onClick={() => {
                          setRepeatPauseCustom(false);
                          patch({ repeatPauseSeconds: parseFloat(preset) });
                        }}
                      />
                    ))}
                    <OptionChip
                      id="repeat-pause-preset-custom"
                      field="repeat_pause_seconds"
                      value="custom"
                      label="Custom"
                      active={repeatPauseCustom}
                      onClick={() => setRepeatPauseCustom(true)}
                    />
                  </div>
                  {repeatPauseCustom && (
                    <div className="fieldset mb-2">
                      <label htmlFor="repeat-pause-seconds">
                        <span className="label mb-1">Custom pause (1–30 seconds)</span>
                        <input
                          type="number"
                          id="repeat-pause-seconds"
                          min="1"
                          max="30"
                          step="any"
                          inputMode="decimal"
                          value={String(pending.repeatPauseSeconds)}
                          onChange={(e) => {
                            const n = parseFloat(e.target.value);
                            patch({
                              repeatPauseSeconds: Number.isFinite(n) ? n : pending.repeatPauseSeconds,
                            });
                          }}
                          className={`w-full input bg-base-100/60 font-medium tabular-nums ${
                            errors.repeatPauseSeconds ? 'input-error' : ''
                          }`}
                        />
                      </label>
                      {errors.repeatPauseSeconds?.map((m, i) => (
                        <p key={i} className="mt-1.5 flex gap-2 items-center text-sm text-error">
                          <Icon name="hero-exclamation-circle" className="size-5" />
                          {m}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Shadow pause */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Pause after each sentence</p>
                      <p className="text-xs text-base-content/55">
                        How long the player waits before continuing.
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                      {pauseLabel(pending.shadowPauseSeconds)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {PAUSE_PRESETS.map((preset) => (
                      <OptionChip
                        key={preset}
                        id={`shadow-pause-preset-${preset.replace('.', '-')}`}
                        field="shadow_pause_seconds"
                        value={preset}
                        label={pauseLabel(preset)}
                        active={
                          !shadowPauseCustom && speedActive(pending.shadowPauseSeconds, preset)
                        }
                        onClick={() => {
                          setShadowPauseCustom(false);
                          patch({ shadowPauseSeconds: parseFloat(preset) });
                        }}
                      />
                    ))}
                    <OptionChip
                      id="shadow-pause-preset-custom"
                      field="shadow_pause_seconds"
                      value="custom"
                      label="Custom"
                      active={shadowPauseCustom}
                      onClick={() => setShadowPauseCustom(true)}
                    />
                  </div>
                  {shadowPauseCustom && (
                    <div className="fieldset mb-2">
                      <label htmlFor="shadow-pause-seconds">
                        <span className="label mb-1">Custom pause (1–30 seconds)</span>
                        <input
                          type="number"
                          id="shadow-pause-seconds"
                          min="1"
                          max="30"
                          step="any"
                          inputMode="decimal"
                          value={String(pending.shadowPauseSeconds)}
                          onChange={(e) => {
                            const n = parseFloat(e.target.value);
                            patch({
                              shadowPauseSeconds: Number.isFinite(n) ? n : pending.shadowPauseSeconds,
                            });
                          }}
                          className={`w-full input bg-base-100/60 font-medium tabular-nums ${
                            errors.shadowPauseSeconds ? 'input-error' : ''
                          }`}
                        />
                      </label>
                      {errors.shadowPauseSeconds?.map((m, i) => (
                        <p key={i} className="mt-1.5 flex gap-2 items-center text-sm text-error">
                          <Icon name="hero-exclamation-circle" className="size-5" />
                          {m}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          <div id="settings-save" className="space-y-2 pt-1">
            <button
              type="submit"
              id="save-settings-button"
              disabled={saving || hasErrors}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
            >
              <Icon name="hero-check" className="size-5" />
              {saving ? 'Saving...' : 'Save settings'}
            </button>
            <p className="text-center text-xs text-base-content/50">
              Saving applies your theme and reader preferences right away.
            </p>
          </div>
        </form>

        {/* Offline & downloads (mobile app extension) */}
        <section className="space-y-2.5" id="offline-section">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Offline &amp; downloads
            </h2>
            <p className="text-xs text-base-content/55">
              Listen without a connection. Downloaded media stays on this device.
            </p>
          </div>
          <div className="space-y-4 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm">
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
              <div className="fieldset mb-2">
                <label htmlFor="offline-mode-input">
                  <span className="label">
                    <input
                      type="checkbox"
                      id="offline-mode-input"
                      checked={offline.offlineMode}
                      disabled={!app.online && !offline.offlineMode}
                      onChange={(e) => void setOfflineMode(e.target.checked)}
                      className="toggle toggle-primary"
                    />
                    Offline mode
                  </span>
                </label>
              </div>
              <p className="text-xs leading-relaxed text-base-content/55">
                Downloads every official story and all vocabulary words to this device, and enables
                vocabulary mode, the tone guesser, sentence guessing, and the listening game without
                internet. Community stories and speaking practice still need a connection.
              </p>

              {(offline.offlineMode ||
                ol.status !== 'idle' ||
                ol.total > 0) && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <p id="offline-mode-status" className="text-xs text-base-content/65">
                      {ol.status === 'downloading'
                        ? `Downloading ${ol.downloaded} of ${ol.total} files…${ol.failed > 0 ? ` (${ol.failed} failed)` : ''}`
                        : ol.status === 'complete'
                          ? `Offline ready · ${ol.total} files on device`
                          : ol.status === 'error'
                            ? ol.error || `Downloaded ${ol.downloaded} of ${ol.total} files`
                            : ol.status === 'paused'
                              ? `Paused · ${ol.downloaded} of ${ol.total} files downloaded`
                              : 'Offline mode is on'}
                    </p>
                    {offline.offlineMode && ol.status === 'complete' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        <Icon name="hero-check" className="size-3.5" />
                        Offline
                      </span>
                    ) : null}
                  </div>
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={offlinePercent}
                    className="h-2 w-full overflow-hidden rounded-full bg-base-300/60"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-200"
                      style={{ width: `${offlinePercent}%` }}
                    />
                  </div>
                  <p id="offline-mode-details" className="text-[0.68rem] leading-relaxed text-base-content/50">
                    {ol.vocabTotal > 0 ? `${ol.vocabDownloaded}/${ol.vocabTotal} words` : `${dl.downloaded}/${dl.total} words`}
                    {' · '}
                    {ol.storyTotal > 0 ? `${ol.storyDownloaded}/${ol.storyTotal} story files` : 'Official stories'}
                    {' · '}
                    {cachedStoriesCount}/{catalog.officialStories.length} official stories cached
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {offline.offlineMode && ol.status === 'downloading' ? (
                      <button
                        type="button"
                        id="pause-offline-download-button"
                        className="btn btn-soft"
                        onClick={() => cancelVocabDownload()}
                      >
                        <Icon name="hero-pause" className="size-4" />
                        Pause download
                      </button>
                    ) : null}
                    {offline.offlineMode &&
                    (ol.status === 'paused' || ol.status === 'error' || ol.status === 'idle') ? (
                      <button
                        type="button"
                        id="start-offline-download-button"
                        className="btn btn-primary"
                        disabled={!app.online}
                        onClick={() => void startOfflineDownload()}
                      >
                        <Icon name="hero-arrow-down-tray" className="size-4" />
                        {ol.status === 'paused' ? 'Resume offline download' : 'Retry offline download'}
                      </button>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
              <div className="fieldset mb-2">
                <label htmlFor="auto-cache-stories-input">
                  <span className="label">
                    <input
                      type="checkbox"
                      id="auto-cache-stories-input"
                      checked={offline.autoCacheStories}
                      onChange={(e) => setAutoCacheStories(e.target.checked)}
                      className="toggle toggle-primary"
                    />
                    Cache stories after listening
                  </span>
                </label>
              </div>
              <p className="text-xs leading-relaxed text-base-content/55">
                Once you have listened to a story, its audio is saved so you can replay it offline.
              </p>
            </div>

            <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Vocabulary audio</p>
                  <p id="vocab-download-status" className="text-xs text-base-content/55">
                    {dl.downloaded} of {dl.total} words downloaded
                    {dl.status === 'downloading' ? '…' : ''}
                    {dl.failed > 0 ? ` (${dl.failed} failed)` : ''}
                  </p>
                </div>
                {dl.status === 'complete' && dl.downloaded >= dl.total && dl.total > 0 ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <Icon name="hero-check" className="size-3.5" />
                    Offline
                  </span>
                ) : null}
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={vocabPercent}
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-base-300/60"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200"
                  style={{ width: `${vocabPercent}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {dl.status === 'downloading' ? (
                  <button
                    type="button"
                    id="cancel-vocab-download-button"
                    className="btn btn-soft"
                    onClick={() => cancelVocabDownload()}
                  >
                    <Icon name="hero-pause" className="size-4" />
                    Pause download
                  </button>
                ) : (
                  <button
                    type="button"
                    id="download-vocab-button"
                    className="btn btn-primary"
                    disabled={!app.online && dl.status !== 'paused'}
                    onClick={() => void startVocabDownload()}
                  >
                    <Icon name="hero-arrow-down-tray" className="size-4" />
                    {dl.status === 'complete' && dl.downloaded >= dl.total ? 'Verify all words' : dl.downloaded > 0 ? 'Resume download' : 'Download all vocabulary audio'}
                  </button>
                )}
              </div>
              {dl.error && (
                <p className="mt-2 flex items-center gap-2 text-xs text-error">
                  <Icon name="hero-exclamation-circle" className="size-4" />
                  {dl.error}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-base-300/60 bg-base-100/40 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Cached stories</p>
                  <p id="cached-stories-status" className="text-xs text-base-content/55">
                    {cachedStoriesCount} {cachedStoriesCount === 1 ? 'story' : 'stories'} cached ·{' '}
                    {(cacheBytes / (1024 * 1024)).toFixed(1)} MB on device
                  </p>
                </div>
                <Icon name="hero-circle-stack" className="size-5 shrink-0 text-base-content/40" />
              </div>
              <div className="mt-3">
                <button
                  type="button"
                  id="clear-offline-button"
                  className="btn btn-soft"
                  disabled={dl.status === 'downloading' && cacheBytes === 0}
                  onClick={() => void clearOfflineDownloads()}
                >
                  <Icon name="hero-trash" className="size-4" />
                  Clear downloaded media
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-base-content/55">
                Vocabulary audio lets flashcards and games play every word offline. Cached stories
                keep their narration on device.
              </p>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
