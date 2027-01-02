import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { validateSettings, type UserSettings } from '../lib/settings';
import { pausePreset } from '../lib/readerHelpers';
import { languageConfig, languagePath, supportedLanguages, type LanguageCode } from '../lib/languages';
import { cachedSizeBytes } from '../lib/mediaStore';
import { RetentionSettings } from '../components/retention/RetentionSettings';
import { PackList } from '../components/offline/PackList';
import { SyncStatus } from '../components/SyncStatus';
import { BackupRestore } from '../components/BackupRestore';

const PINYIN_OPTIONS = [
  { value: 'off', label: 'Off', subtitle: 'No pinyin', icon: 'hero-eye-slash' },
  { value: 'smart', label: 'Smart', subtitle: 'Tap to reveal', icon: 'hero-light-bulb' },
  { value: 'full', label: 'Full', subtitle: 'Always shown', icon: 'hero-language' },
] as const;

const THEME_OPTIONS = [
  { value: 'light', label: 'White', subtitle: 'Blush', swatch: 'bg-rose-100' },
  { value: 'warm', label: 'Warm', subtitle: 'Paper', swatch: 'bg-amber-200' },
  { value: 'dark', label: 'Dark', subtitle: 'Low light', swatch: 'bg-neutral-800' },
] as const;

const FONT_SIZE_OPTIONS = [
  { value: 'small', label: 'Small', subtitle: 'Compact' },
  { value: 'medium', label: 'Medium', subtitle: 'Default' },
  { value: 'large', label: 'Large', subtitle: 'Comfortable' },
  { value: 'xlarge', label: 'XL', subtitle: 'Largest' },
] as const;

const SCRIPT_OPTIONS = [
  { value: 'simplified', label: 'Simplified', subtitle: '简体' },
  { value: 'traditional', label: 'Traditional', subtitle: '繁體' },
] as const;

const SPEED_PRESETS = ['0.5', '0.75', '1.0', '1.25', '1.5', '2.0'];
const PAUSE_PRESETS = ['2.0', '3.0', '5.0', '8.0'];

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

function rulesLinkCopy(language: LanguageCode): { title: string; subtitle: string } {
  if (language === 'ru') {
    return {
      title: 'Russian rules',
      subtitle: 'Cases, verb aspect, spelling and stress traps.',
    };
  }
  if (language === 'es') {
    return {
      title: 'Spanish rules',
      subtitle: 'Pronunciation, gender, verbs and spelling traps.',
    };
  }
  if (language === 'fr') {
    return {
      title: 'French rules',
      subtitle: 'Pronunciation, gender, verbs and spelling traps.',
    };
  }
  return {
    title: 'Chinese rules',
    subtitle: 'Tones, tone changes, pinyin, measure words and grammar.',
  };
}

function SectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="space-y-0.5 px-1">
      <h2 className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
        {title}
      </h2>
      {description && (
        <p className="text-xs leading-relaxed text-base-content/50">{description}</p>
      )}
    </div>
  );
}

function SettingsCard({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <div
      id={id}
      className="overflow-hidden rounded-3xl border border-base-300/55 bg-base-200/45 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset,0_10px_30px_-24px_rgb(0_0_0/0.7)] divide-y divide-base-300/45"
    >
      {children}
    </div>
  );
}

function IconTile({
  name,
  tone = 'bg-primary/15 text-primary',
}: {
  name: string;
  tone?: string;
}) {
  return (
    <span
      className={`flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] ${tone}`}
      aria-hidden="true"
    >
      <Icon name={name} className="size-[1.15rem]" />
    </span>
  );
}

function SwitchRow({
  id,
  label,
  description,
  icon,
  tone,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  tone?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex items-center gap-3 px-4 py-3.5 transition-colors ${
        disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer hover:bg-base-100/25'
      }`}
    >
      {icon && <IconTile name={icon} tone={tone} />}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.95rem] font-medium leading-snug">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs leading-relaxed text-base-content/50">
            {description}
          </span>
        )}
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          id={id}
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="h-[31px] w-[51px] rounded-full bg-base-300 transition-colors duration-200 peer-checked:bg-emerald-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-60"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_5px_rgb(0_0_0/0.3)] transition-transform duration-200 peer-checked:translate-x-5"
        />
      </span>
    </label>
  );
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
      className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-2 text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.97] ${
        active
          ? 'bg-base-100 text-base-content shadow-sm ring-1 ring-base-300/70'
          : 'text-base-content/55 hover:text-base-content'
      }`}
    >
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {swatch && (
          <span
            className={`size-3.5 rounded-full ring-1 ring-base-content/20 ${swatch}`}
            aria-hidden="true"
          />
        )}
        {icon && <Icon name={icon} className="size-4" />}
        {label}
      </span>
      {subtitle && (
        <span
          className={`text-[0.65rem] font-normal leading-tight ${
            active ? 'text-base-content/50' : 'text-base-content/40'
          }`}
        >
          {subtitle}
        </span>
      )}
    </button>
  );
}

function SegmentedGroup({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex w-full gap-1 rounded-2xl bg-base-300/55 p-1 ${className}`}
      role="presentation"
    >
      {children}
    </div>
  );
}

function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <>
      {messages.map((m, i) => (
        <p key={i} className="mt-1.5 flex items-center gap-2 text-xs text-error">
          <Icon name="hero-exclamation-circle" className="size-4" />
          {m}
        </p>
      ))}
    </>
  );
}

function pillButtonPrimary() {
  return 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.97] disabled:opacity-50';
}

function pillButtonSoft() {
  return 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-base-300/70 px-3.5 py-1.5 text-xs font-semibold text-base-content transition-all duration-150 hover:bg-base-300 active:scale-[0.97] disabled:opacity-50';
}

export function SettingsPage() {
  const app = useApp();
  const navigate = useNavigate();
  const { settings, updateSettings, language, setLanguage } = app;
  const config = languageConfig(language);
  const [pending, setPending] = useState<UserSettings>({ ...settings });
  const [shadowPauseCustom, setShadowPauseCustom] = useState(() => !pausePreset(settings.shadowPauseSeconds));
  const [repeatPauseCustom, setRepeatPauseCustom] = useState(() => !pausePreset(settings.repeatPauseSeconds));
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const lastSettingsRef = useRef(settings);

  // External settings updates (backup import, sync hydration) should refresh
  // the visible controls without requiring a remount. Preserve any invalid
  // in-progress numeric input locally until the user finishes editing it.
  useEffect(() => {
    if (settings === lastSettingsRef.current) return;
    lastSettingsRef.current = settings;
    const previousPending = pendingRef.current;
    const pendingErrors = validateSettings(previousPending);
    const nextPending: UserSettings = { ...settings };
    if (pendingErrors.playbackSpeed) {
      nextPending.playbackSpeed = previousPending.playbackSpeed;
    }
    if (pendingErrors.shadowPauseSeconds) {
      nextPending.shadowPauseSeconds = previousPending.shadowPauseSeconds;
    }
    if (pendingErrors.repeatPauseSeconds) {
      nextPending.repeatPauseSeconds = previousPending.repeatPauseSeconds;
    }
    pendingRef.current = nextPending;
    setPending(nextPending);
    setShadowPauseCustom(
      pendingErrors.shadowPauseSeconds
        ? true
        : !pausePreset(settings.shadowPauseSeconds),
    );
    setRepeatPauseCustom(
      pendingErrors.repeatPauseSeconds
        ? true
        : !pausePreset(settings.repeatPauseSeconds),
    );
  }, [settings]);

  const errors = useMemo(() => validateSettings(pending), [pending]);

  function patch(p: Partial<UserSettings>) {
    const next = { ...pending, ...p };
    setPending(next);
    // Auto-save each changed setting as soon as its value is valid. Invalid
    // in-progress number input stays local and shows its validation error.
    if (Object.keys(validateSettings({ ...settings, ...p })).length === 0) {
      updateSettings(p);
    }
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
      <div id="settings-page" className="space-y-6 pb-4 pt-1">
        <header className="space-y-1 px-1">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
            Preferences
          </p>
          <h1 className="text-[2rem] font-bold leading-tight tracking-tight">Settings</h1>
          <p className="text-sm leading-relaxed text-base-content/55">
            Reading, audio and offline downloads.
          </p>
        </header>

        <div id="settings-form" className="space-y-6">
          {/* Study language */}
          <section id="settings-language-section" className="space-y-2.5">
            <SectionHeader
              title="Study language"
              description="Choose what you are learning. This switches the app and saves your default language."
            />
            <div
              role="group"
              aria-label="Study language"
              className="grid grid-cols-2 gap-2 sm:gap-2.5"
            >
              {supportedLanguages().map((option) => {
                const selected = language === option.code;
                return (
                  <button
                    key={option.code}
                    id={`settings-language-${option.code}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (language === option.code) return;
                      setLanguage(option.code);
                      navigate(languagePath(option.code, '/settings'), { replace: true });
                    }}
                    className={[
                      'flex min-h-[6.5rem] min-w-0 flex-col items-start gap-1 rounded-2xl border p-2.5 text-left transition-all duration-150 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-3.5',
                      selected
                        ? 'border-primary/60 bg-primary/10 shadow-sm'
                        : 'border-base-300/60 bg-base-200/45 hover:border-primary/35 hover:bg-base-200',
                    ].join(' ')}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold leading-tight sm:text-base">
                        {option.nativeName}
                      </span>
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? 'border-primary bg-primary text-primary-content'
                            : 'border-base-300 bg-transparent text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon name="hero-check" className="size-3" />
                      </span>
                    </span>
                    <span className="text-[0.58rem] font-semibold uppercase tracking-[0.12em] text-base-content/45 sm:text-[0.62rem] sm:tracking-[0.16em]">
                      {option.name}
                    </span>
                    <span className="text-[0.68rem] leading-snug text-base-content/55 sm:text-xs sm:leading-relaxed">
                      {option.ui.languageCard.detail}
                    </span>
                  </button>
                );
              })}
            </div>
            <Link
              id="settings-rules-link"
              to={languagePath(language, '/rules')}
              className="flex items-center justify-between gap-3 rounded-2xl border border-base-300/60 bg-base-200/45 p-3.5 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon name="hero-academic-cap" className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tracking-tight">
                    {rulesLinkCopy(language).title}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                    {rulesLinkCopy(language).subtitle}
                  </span>
                </span>
              </span>
              <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
            </Link>
          </section>

          {/* Reading */}
          <section className="space-y-2.5">
            <SectionHeader
              title="Reading"
              description={`How ${config.name} text and translations appear in the reader.`}
            />
            <SettingsCard>
              {config.features.readingAid && (
                <div className="space-y-3 px-4 py-3.5">
                  <div className="space-y-0.5">
                    <p id="pinyin-mode-label" className="text-[0.95rem] font-medium leading-snug">
                      {config.features.readingAidLabel} mode
                    </p>
                    <p className="text-xs leading-relaxed text-base-content/50">
                      {config.features.tones
                        ? 'Show pronunciation above characters as you read.'
                        : 'Show stress marks above words as you read.'}
                    </p>
                  </div>
                  <div role="group" aria-labelledby="pinyin-mode-label">
                    <SegmentedGroup>
                      {PINYIN_OPTIONS.map((option) => (
                        <OptionChip
                          key={option.value}
                          id={`pinyin-mode-${option.value}`}
                          field="pinyin_mode"
                          value={option.value}
                          label={option.label}
                          subtitle={config.ui.readingAidOptionSubtitles[option.value]}
                          icon={option.icon}
                          active={pending.pinyinMode === option.value}
                          onClick={() => patch({ pinyinMode: option.value })}
                        />
                      ))}
                    </SegmentedGroup>
                  </div>
                </div>
              )}

              <SwitchRow
                id="show-english-input"
                label="Show English by default"
                description="Display English translations beneath each sentence."
                icon="hero-document-text"
                tone="bg-sky-500/15 text-sky-500"
                checked={pending.showEnglish}
                onChange={(v) => patch({ showEnglish: v })}
              />
              {config.features.tones && (
                <SwitchRow
                  id="tone-colors-input"
                  label="Tone colors"
                  description="Color pinyin syllables by tone (mā, má, mǎ, mà)."
                  icon="hero-swatch"
                  tone="bg-violet-500/15 text-violet-500"
                  checked={pending.toneColors}
                  onChange={(v) => patch({ toneColors: v })}
                />
              )}
              <SwitchRow
                id="auto-scroll-input"
                label="Auto-scroll while playing"
                description="Scroll the page to follow the highlighted word."
                icon="hero-arrow-path"
                tone="bg-emerald-500/15 text-emerald-500"
                checked={pending.autoScroll}
                onChange={(v) => patch({ autoScroll: v })}
              />
              <SwitchRow
                id="continuous-reading-input"
                label="Read the whole story on one page"
                description="Show all chapters together instead of one at a time, and play the audio straight through."
                icon="hero-book-open"
                tone="bg-amber-500/15 text-amber-500"
                checked={pending.continuousReading}
                onChange={(v) => patch({ continuousReading: v })}
              />
            </SettingsCard>
          </section>

          {/* Appearance */}
          <section className="space-y-2.5">
            <SectionHeader
              title="Appearance"
              description="Choose a reading surface and text size that feels comfortable."
            />
            <SettingsCard>
              <div className="space-y-3 px-4 py-3.5">
                <p id="theme-label" className="text-[0.95rem] font-medium leading-snug">
                  Theme
                </p>
                <div role="group" aria-labelledby="theme-label">
                  <SegmentedGroup className="grid grid-cols-3">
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
                        onClick={() => patch({ theme: option.value })}
                      />
                    ))}
                  </SegmentedGroup>
                </div>
              </div>

              <div className="space-y-3 px-4 py-3.5">
                <p id="font-size-label" className="text-[0.95rem] font-medium leading-snug">
                  Font size
                </p>
                <div role="group" aria-labelledby="font-size-label">
                  <SegmentedGroup>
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
                  </SegmentedGroup>
                </div>
              </div>

              {config.features.tones && (
                <div className="space-y-3 px-4 py-3.5">
                  <div className="space-y-0.5">
                    <p id="script-label" className="text-[0.95rem] font-medium leading-snug">
                      Chinese characters
                    </p>
                    <p className="text-xs leading-relaxed text-base-content/50">
                      Choose how Chinese text is displayed. This changes the display only — audio and saved words stay the same.
                    </p>
                  </div>
                  <div role="group" aria-labelledby="script-label">
                    <SegmentedGroup>
                      {SCRIPT_OPTIONS.map((option) => (
                        <OptionChip
                          key={option.value}
                          id={`script-${option.value}`}
                          field="script"
                          value={option.value}
                          label={option.label}
                          subtitle={option.subtitle}
                          active={pending.script === option.value}
                          onClick={() => patch({ script: option.value })}
                        />
                      ))}
                    </SegmentedGroup>
                  </div>
                </div>
              )}
            </SettingsCard>
          </section>

          {/* Playback */}
          <section className="space-y-2.5">
            <SectionHeader
              title="Playback"
              description="Control narration speed and shadow-reading pauses in the story reader."
            />
            <SettingsCard>
              <div className="space-y-3 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.95rem] font-medium leading-snug">Audio speed</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
                      Presets cover the most common listening speeds.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-primary/15 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                    {speedLabel(pending.playbackSpeed)}
                  </span>
                </div>

                <div role="presentation">
                  <SegmentedGroup className="grid grid-cols-3 sm:grid-cols-6">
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
                  </SegmentedGroup>
                </div>

                <div>
                  <label htmlFor="playback-speed" className="mb-1.5 block text-xs font-medium text-base-content/60">
                    Custom speed (0.5–2.0)
                  </label>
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
                    className={`w-full rounded-xl border bg-base-100/60 px-3.5 py-2.5 text-sm font-medium tabular-nums outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/25 ${
                      errors.playbackSpeed ? 'border-error/70' : 'border-base-300/70'
                    }`}
                  />
                  <FieldError messages={errors.playbackSpeed} />
                </div>
              </div>

              <SwitchRow
                id="shadow-reading-input"
                label="Shadow reading"
                description="Pause after each sentence so you can read it aloud."
                icon="hero-speaker-wave"
                tone="bg-primary/15 text-primary"
                checked={pending.shadowReading}
                onChange={(v) => patch({ shadowReading: v })}
              />
              <SwitchRow
                id="repeat-sentence-input"
                label="Repeat sentence"
                description="Play each sentence twice before moving on."
                icon="hero-forward"
                tone="bg-sky-500/15 text-sky-500"
                checked={pending.repeatSentence}
                onChange={(v) => patch({ repeatSentence: v })}
              />

              {/* Repeat pause */}
              <div className="space-y-3 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.95rem] font-medium leading-snug">Pause before repeating</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
                      How long the player waits before replaying the sentence.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-primary/15 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                    {pauseLabel(pending.repeatPauseSeconds)}
                  </span>
                </div>
                <SegmentedGroup className="grid grid-cols-3 sm:grid-cols-5">
                  {PAUSE_PRESETS.map((preset) => (
                    <OptionChip
                      key={preset}
                      id={`repeat-pause-preset-${preset.replace('.', '-')}`}
                      field="repeat_pause_seconds"
                      value={preset}
                      label={pauseLabel(preset)}
                      active={!repeatPauseCustom && speedActive(pending.repeatPauseSeconds, preset)}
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
                </SegmentedGroup>
                {repeatPauseCustom && (
                  <div>
                    <label htmlFor="repeat-pause-seconds" className="mb-1.5 block text-xs font-medium text-base-content/60">
                      Custom pause (1–30 seconds)
                    </label>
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
                      className={`w-full rounded-xl border bg-base-100/60 px-3.5 py-2.5 text-sm font-medium tabular-nums outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/25 ${
                        errors.repeatPauseSeconds ? 'border-error/70' : 'border-base-300/70'
                      }`}
                    />
                    <FieldError messages={errors.repeatPauseSeconds} />
                  </div>
                )}
              </div>

              {/* Shadow pause */}
              <div className="space-y-3 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.95rem] font-medium leading-snug">Pause after each sentence</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-base-content/50">
                      How long the player waits before continuing.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-primary/15 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">
                    {pauseLabel(pending.shadowPauseSeconds)}
                  </span>
                </div>
                <SegmentedGroup className="grid grid-cols-3 sm:grid-cols-5">
                  {PAUSE_PRESETS.map((preset) => (
                    <OptionChip
                      key={preset}
                      id={`shadow-pause-preset-${preset.replace('.', '-')}`}
                      field="shadow_pause_seconds"
                      value={preset}
                      label={pauseLabel(preset)}
                      active={!shadowPauseCustom && speedActive(pending.shadowPauseSeconds, preset)}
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
                </SegmentedGroup>
                {shadowPauseCustom && (
                  <div>
                    <label htmlFor="shadow-pause-seconds" className="mb-1.5 block text-xs font-medium text-base-content/60">
                      Custom pause (1–30 seconds)
                    </label>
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
                      className={`w-full rounded-xl border bg-base-100/60 px-3.5 py-2.5 text-sm font-medium tabular-nums outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/25 ${
                        errors.shadowPauseSeconds ? 'border-error/70' : 'border-base-300/70'
                      }`}
                    />
                    <FieldError messages={errors.shadowPauseSeconds} />
                  </div>
                )}
              </div>
            </SettingsCard>
          </section>

        </div>

        {/* Sync */}
        <section className="space-y-2.5" id="settings-sync-section">
          <SectionHeader
            title="Sync"
            description="Keep your progress in step across devices. Changes are saved on this device first."
          />
          <SyncStatus />
        </section>

        {/* Goals & reminders */}
        <section className="space-y-2.5" id="goals-reminders-section">
          <SectionHeader
            title="Goals & reminders"
            description="Local-only goals, streaks, and reminders. Everything stays on this device."
          />
          <RetentionSettings />
        </section>

        {/* Offline & downloads */}
        <section className="space-y-2.5" id="offline-section">
          <SectionHeader
            title="Offline & downloads"
            description="Listen without a connection. Downloaded media stays on this device."
          />
          <SettingsCard>
            <div>
              <SwitchRow
                id="offline-mode-input"
                label="Offline mode"
                description="Downloads every official story and all vocabulary words to this device so they are ready when you have no connection. It does not change how the app works while you are online."
                icon="hero-cloud-arrow-down"
                tone="bg-sky-500/15 text-sky-500"
                checked={offline.offlineMode}
                disabled={!app.online && !offline.offlineMode}
                onChange={(e) => void setOfflineMode(e)}
              />

              {(offline.offlineMode || ol.status !== 'idle' || ol.total > 0) && (
                <div className="mx-4 mb-4 space-y-2.5 rounded-2xl border border-primary/25 bg-primary/[0.07] p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <p id="offline-mode-status" className="text-xs leading-relaxed text-base-content/70">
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
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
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
                    className="h-2 w-full overflow-hidden rounded-full bg-base-300/70"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-200"
                      style={{ width: `${offlinePercent}%` }}
                    />
                  </div>
                  <p id="offline-mode-details" className="text-[0.68rem] leading-relaxed text-base-content/50">
                    {ol.vocabTotal > 0
                      ? `${ol.vocabDownloaded}/${ol.vocabTotal} words`
                      : `${dl.downloaded}/${dl.total} words`}
                    {' · '}
                    {ol.storyTotal > 0
                      ? `${ol.storyDownloaded}/${ol.storyTotal} story files`
                      : 'Official stories'}
                    {' · '}
                    {cachedStoriesCount}/{catalog.officialStories.length} official stories cached
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {offline.offlineMode && ol.status === 'downloading' ? (
                      <button
                        type="button"
                        id="pause-offline-download-button"
                        className={pillButtonSoft()}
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
                        className={pillButtonPrimary()}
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

            <SwitchRow
              id="auto-cache-stories-input"
              label="Cache stories after listening"
              description="Once you have listened to a story, its audio is saved so you can replay it offline."
              icon="hero-circle-stack"
              tone="bg-amber-500/15 text-amber-500"
              checked={offline.autoCacheStories}
              onChange={setAutoCacheStories}
            />

            <div className="space-y-3 px-4 py-3.5">
              <div className="flex items-start gap-3">
                <IconTile name="hero-speaker-wave" tone="bg-violet-500/15 text-violet-500" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[0.95rem] font-medium leading-snug">Vocabulary audio</p>
                      <p id="vocab-download-status" className="mt-0.5 text-xs leading-relaxed text-base-content/50">
                        {dl.downloaded} of {dl.total} words downloaded
                        {dl.status === 'downloading' ? '…' : ''}
                        {dl.failed > 0 ? ` (${dl.failed} failed)` : ''}
                      </p>
                    </div>
                    {dl.status === 'complete' && dl.downloaded >= dl.total && dl.total > 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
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
                    className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-base-300/70"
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
                        className={pillButtonSoft()}
                        onClick={() => cancelVocabDownload()}
                      >
                        <Icon name="hero-pause" className="size-4" />
                        Pause download
                      </button>
                    ) : (
                      <button
                        type="button"
                        id="download-vocab-button"
                        className={pillButtonPrimary()}
                        disabled={!app.online && dl.status !== 'paused'}
                        onClick={() => void startVocabDownload()}
                      >
                        <Icon name="hero-arrow-down-tray" className="size-4" />
                        {dl.status === 'complete' && dl.downloaded >= dl.total
                          ? 'Verify all words'
                          : dl.downloaded > 0
                            ? 'Resume download'
                            : 'Download all vocabulary audio'}
                      </button>
                    )}
                  </div>
                  {dl.error && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-error">
                      <Icon name="hero-exclamation-circle" className="size-4 shrink-0" />
                      {dl.error}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3 px-4 py-3.5">
              <div className="flex items-start gap-3">
                <IconTile name="hero-circle-stack" tone="bg-emerald-500/15 text-emerald-500" />
                <div className="min-w-0 flex-1">
                  <p className="text-[0.95rem] font-medium leading-snug">Cached stories</p>
                  <p id="cached-stories-status" className="mt-0.5 text-xs leading-relaxed text-base-content/50">
                    {cachedStoriesCount} {cachedStoriesCount === 1 ? 'story' : 'stories'} cached ·{' '}
                    {(cacheBytes / (1024 * 1024)).toFixed(1)} MB on device
                  </p>
                  <div className="mt-3">
                    <button
                      type="button"
                      id="clear-offline-button"
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-error/10 px-3.5 py-1.5 text-xs font-semibold text-error transition-all duration-150 hover:bg-error/15 active:scale-[0.97] disabled:opacity-50"
                      disabled={dl.status === 'downloading' && cacheBytes === 0}
                      onClick={() => void clearOfflineDownloads()}
                    >
                      <Icon name="hero-trash" className="size-4" />
                      Clear downloaded media
                    </button>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-base-content/45">
                    {config.features.numberGames
                      ? 'Vocabulary audio lets flashcards and games play every word offline. Cached stories keep their narration on device.'
                      : 'Vocabulary audio lets flashcards and reviews play every word offline. Cached stories keep their narration on device.'}
                  </p>
                </div>
              </div>
            </div>
          </SettingsCard>
          <div id="offline-packs-section" className="space-y-2.5 pt-2">
            <SectionHeader
              title="Offline packs"
              description={
                config.features.numberGames
                  ? 'Extra offline downloads for number audio and community stories.'
                  : 'Extra offline downloads for community stories.'
              }
            />
            <PackList />
          </div>
        </section>

        <section id="backup-section" className="space-y-2.5">
          <SectionHeader
            title="Backup & restore"
            description="Export your local settings and learning progress, or restore from a file."
          />
          <SettingsCard>
            <BackupRestore />
          </SettingsCard>
        </section>

        <section id="settings-feedback-section" className="space-y-2.5">
          <SectionHeader
            title="Feedback"
            description="Tell us what to improve or request a feature."
          />
          <Link
            id="settings-feedback-link"
            to={languagePath(language, '/feedback')}
            className="flex items-center justify-between gap-3 rounded-3xl border border-base-300/55 bg-base-200/45 p-4 shadow-sm transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Icon name="hero-chat-bubble-left-right" className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold tracking-tight">Send feedback</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                  Share feedback, report a bug, or request a feature.
                </span>
              </span>
            </span>
            <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
