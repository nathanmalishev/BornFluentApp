import { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  formatPauseSeconds,
  formatSpeed,
  parsePauseSeconds,
  shadowPausePresets,
} from '../../lib/readerHelpers';
import type { UserSettings } from '../../lib/settings';
import { languageConfig, type LanguageCode } from '../../lib/languages';

const SPEEDS: readonly number[] = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

function speedId(speed: number): string {
  switch (speed) {
    case 0.5:
      return '0-5';
    case 0.75:
      return '0-75';
    case 1.0:
      return '1-0';
    case 1.25:
      return '1-25';
    case 1.5:
      return '1-5';
    case 2.0:
      return '2-0';
    default:
      return String(speed).replace('.', '-');
  }
}

function pauseId(seconds: number): string {
  switch (seconds) {
    case 2.0:
      return '2';
    case 3.0:
      return '3';
    case 5.0:
      return '5';
    case 8.0:
      return '8';
    default:
      return formatSpeed(seconds);
  }
}

function speedClose(a: unknown, b: unknown): boolean {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.001;
}

function pinyinModeLabel(mode: string, language: LanguageCode = 'zh'): string {
  const labels = languageConfig(language).ui.readingAidModeLabels;
  return labels[mode as keyof typeof labels] ?? 'Smart';
}

function fontSizeLabel(size: string): string {
  switch (size) {
    case 'small':
      return 'Small';
    case 'medium':
      return 'Medium';
    case 'large':
      return 'Large';
    case 'xlarge':
      return 'Extra large';
    default:
      return 'Medium';
  }
}

function themeLabel(theme: string): string {
  switch (theme) {
    case 'light':
      return 'White';
    case 'warm':
      return 'Warm';
    case 'dark':
      return 'Dark';
    default:
      return 'White';
  }
}

function segmentClass(active: boolean): string {
  return active
    ? 'min-h-11 rounded-lg bg-base-100 px-2 py-2 text-xs font-semibold text-base-content shadow-sm transition-all duration-150'
    : 'min-h-11 rounded-lg px-2 py-2 text-xs font-medium text-base-content/60 transition-colors hover:text-base-content';
}

function toggleClass(on: boolean): string {
  return [
    'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200',
    on ? 'bg-primary' : 'bg-base-300',
  ].join(' ');
}

function toggleKnobClass(on: boolean): string {
  return [
    'inline-block size-5 rounded-full shadow-sm transition-transform duration-200',
    on ? 'translate-x-6 bg-primary-content' : 'translate-x-1 bg-base-100',
  ].join(' ');
}

function pillClass(active: boolean): string {
  return active
    ? 'min-h-11 rounded-xl border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-content transition-colors'
    : 'min-h-11 rounded-xl border border-base-300/70 bg-base-200/50 px-3 py-2 text-xs font-medium text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content';
}

export interface SettingsSheetProps {
  settings: UserSettings;
  signedIn: boolean;
  shadowPauseCustom: boolean;
  repeatPauseCustom: boolean;
  language?: LanguageCode;
  onShadowPauseCustomChange: (value: boolean) => void;
  onRepeatPauseCustomChange: (value: boolean) => void;
  onUpdate: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

/** Port of `ReaderComponents.settings_sheet/1`. */
export function SettingsSheet({
  settings,
  signedIn,
  shadowPauseCustom,
  repeatPauseCustom,
  language = 'zh',
  onShadowPauseCustomChange,
  onRepeatPauseCustomChange,
  onUpdate,
  onClose,
}: SettingsSheetProps) {
  const [shadowInput, setShadowInput] = useState(() => formatSpeed(settings.shadowPauseSeconds));
  const [repeatInput, setRepeatInput] = useState(() => formatSpeed(settings.repeatPauseSeconds));

  useEffect(() => {
    if (parsePauseSeconds(shadowInput) !== settings.shadowPauseSeconds) {
      setShadowInput(formatSpeed(settings.shadowPauseSeconds));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.shadowPauseSeconds]);

  useEffect(() => {
    if (parsePauseSeconds(repeatInput) !== settings.repeatPauseSeconds) {
      setRepeatInput(formatSpeed(settings.repeatPauseSeconds));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.repeatPauseSeconds]);

  const toggle = (field: keyof UserSettings) => {
    const current = settings[field];
    if (typeof current === 'boolean') onUpdate({ [field]: !current } as Partial<UserSettings>);
  };

  const presets = shadowPausePresets();
  const config = languageConfig(language);

  return (
    <div
      id="reader-settings-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Reading settings"
      className="fixed inset-0 z-40 flex items-end justify-center"
    >
      <button
        type="button"
        id="reader-settings-backdrop"
        onClick={onClose}
        aria-label="Close"
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      ></button>

      <div className="relative max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border-t border-base-300/70 bg-base-100 px-5 pb-[max(1.25rem,var(--bf-safe-bottom))] pt-3 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-base-300"></div>

        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold">Reading settings</h2>
          <button
            type="button"
            id="reader-settings-close"
            onClick={onClose}
            aria-label="Close settings"
            className="flex size-10 items-center justify-center rounded-full bg-base-200/70 text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content"
          >
            <Icon name="hero-x-mark" className="size-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {config.features.readingAid && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">{config.features.readingAidLabel}</h3>
                <span className="text-xs text-base-content/50">
                  {pinyinModeLabel(settings.pinyinMode, language)}
                </span>
              </div>
              <div
                className="grid grid-cols-3 gap-1 rounded-xl bg-base-200/70 p-1"
                role="group"
                aria-label={`${config.features.readingAidLabel} mode`}
              >
                {(['off', 'smart', 'full'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    id={`pinyin-mode-${mode}`}
                    onClick={() => onUpdate({ pinyinMode: mode })}
                    aria-pressed={settings.pinyinMode === mode ? 'true' : 'false'}
                    className={segmentClass(settings.pinyinMode === mode)}
                  >
                    {mode === 'off' ? 'Off' : mode === 'smart' ? 'Smart' : 'Full'}
                  </button>
                ))}
              </div>
            </section>
          )}

          {config.features.tones && (
            <section className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium">Tone colors</h3>
                <p className="text-xs text-base-content/50">Color words by tone</p>
              </div>
              <button
                type="button"
                id="tone-colors-toggle"
                role="switch"
                aria-checked={settings.toneColors ? 'true' : 'false'}
                aria-label="Tone colors"
                onClick={() => toggle('toneColors')}
                className={toggleClass(settings.toneColors)}
              >
                <span className={toggleKnobClass(settings.toneColors)}></span>
              </button>
            </section>
          )}

          <section className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-medium">Show English</h3>
              <p className="text-xs text-base-content/50">Translation below each sentence</p>
            </div>
            <button
              type="button"
              id="show-english-toggle"
              role="switch"
              aria-checked={settings.showEnglish ? 'true' : 'false'}
              aria-label="Show English translation"
              onClick={() => toggle('showEnglish')}
              className={toggleClass(settings.showEnglish)}
            >
              <span className={toggleKnobClass(settings.showEnglish)}></span>
            </button>
          </section>

          <section className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-medium">Auto-scroll</h3>
              <p className="text-xs text-base-content/50">
                Follow the highlighted word while audio plays
              </p>
            </div>
            <button
              type="button"
              id="auto-scroll-toggle"
              role="switch"
              aria-checked={settings.autoScroll ? 'true' : 'false'}
              aria-label="Auto-scroll while playing"
              onClick={() => toggle('autoScroll')}
              className={toggleClass(settings.autoScroll)}
            >
              <span className={toggleKnobClass(settings.autoScroll)}></span>
            </button>
          </section>

          <section className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-medium">Whole story</h3>
              <p className="text-xs text-base-content/50">
                Read all chapters together and play straight through
              </p>
            </div>
            <button
              type="button"
              id="continuous-reading-toggle"
              role="switch"
              aria-checked={settings.continuousReading ? 'true' : 'false'}
              aria-label="Read whole story on one page"
              onClick={() => toggle('continuousReading')}
              className={toggleClass(settings.continuousReading)}
            >
              <span className={toggleKnobClass(settings.continuousReading)}></span>
            </button>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Text size</h3>
              <span className="text-xs text-base-content/50">{fontSizeLabel(settings.fontSize)}</span>
            </div>
            <div
              className="grid grid-cols-4 gap-1 rounded-xl bg-base-200/70 p-1"
              role="group"
              aria-label="Font size"
            >
              {(
                [
                  ['small', 'S'],
                  ['medium', 'M'],
                  ['large', 'L'],
                  ['xlarge', 'XL'],
                ] as const
              ).map(([size, label]) => (
                <button
                  key={size}
                  type="button"
                  id={`font-size-${size}`}
                  onClick={() => onUpdate({ fontSize: size })}
                  aria-pressed={settings.fontSize === size ? 'true' : 'false'}
                  className={segmentClass(settings.fontSize === size)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Theme</h3>
              <span className="text-xs text-base-content/50">{themeLabel(settings.theme)}</span>
            </div>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl bg-base-200/70 p-1"
              role="group"
              aria-label="Theme"
            >
              {(['light', 'warm', 'dark'] as const).map((theme) => (
                <button
                  key={theme}
                  type="button"
                  id={`theme-${theme}`}
                  onClick={() => onUpdate({ theme })}
                  data-phx-theme={theme}
                  aria-pressed={settings.theme === theme ? 'true' : 'false'}
                  className={segmentClass(settings.theme === theme)}
                >
                  {theme === 'light' ? 'White' : theme === 'warm' ? 'Warm' : 'Dark'}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Playback speed</h3>
              <span id="settings-speed-label" className="text-xs font-semibold text-primary">
                {formatSpeed(settings.playbackSpeed)}×
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Playback speed">
              {SPEEDS.map((speed) => {
                const active = speedClose(settings.playbackSpeed, speed);
                return (
                  <button
                    key={speed}
                    type="button"
                    id={`speed-option-${speedId(speed)}`}
                    onClick={() => onUpdate({ playbackSpeed: speed })}
                    aria-pressed={active ? 'true' : 'false'}
                    className={pillClass(active)}
                  >
                    {formatSpeed(speed)}×
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium">Repeat sentence</h3>
                <p className="text-xs text-base-content/50">
                  Play each sentence twice before moving on
                </p>
              </div>
              <button
                type="button"
                id="repeat-sentence-toggle"
                role="switch"
                aria-checked={settings.repeatSentence ? 'true' : 'false'}
                aria-label="Repeat sentence"
                onClick={() => toggle('repeatSentence')}
                className={toggleClass(settings.repeatSentence)}
              >
                <span className={toggleKnobClass(settings.repeatSentence)}></span>
              </button>
            </div>

            {settings.repeatSentence && (
              <div id="repeat-pause-controls" className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="repeat-pause-seconds" className="text-xs font-medium text-base-content/65">
                    Pause before repeat
                  </label>
                  <span id="settings-repeat-pause-label" className="text-xs font-semibold text-primary">
                    {formatPauseSeconds(settings.repeatPauseSeconds)}
                  </span>
                </div>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Pause before repeating each sentence"
                >
                  {presets.map((seconds) => {
                    const active =
                      !repeatPauseCustom && speedClose(settings.repeatPauseSeconds, seconds);
                    return (
                      <button
                        key={seconds}
                        type="button"
                        id={`repeat-pause-option-${pauseId(seconds)}`}
                        onClick={() => {
                          onRepeatPauseCustomChange(false);
                          onUpdate({ repeatPauseSeconds: seconds });
                        }}
                        aria-pressed={active ? 'true' : 'false'}
                        className={pillClass(active)}
                      >
                        {formatSpeed(seconds)}s
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    id="repeat-pause-option-custom"
                    onClick={() => onRepeatPauseCustomChange(true)}
                    aria-pressed={repeatPauseCustom ? 'true' : 'false'}
                    className={pillClass(repeatPauseCustom)}
                  >
                    Custom
                  </button>
                </div>
                {repeatPauseCustom && (
                  <form
                    id="repeat-pause-form"
                    onChange={(event) => event.preventDefault()}
                    onSubmit={(event) => event.preventDefault()}
                  >
                    <input
                      type="number"
                      id="repeat-pause-seconds"
                      name="seconds"
                      value={repeatInput}
                      onChange={(event) => {
                        const value = event.target.value;
                        setRepeatInput(value);
                        const parsed = parsePauseSeconds(value);
                        if (parsed !== null) {
                          if (parsed !== settings.repeatPauseSeconds) {
                            onUpdate({ repeatPauseSeconds: parsed });
                          }
                        }
                      }}
                      onBlur={() => {
                        if (parsePauseSeconds(repeatInput) === null) {
                          setRepeatInput(formatSpeed(settings.repeatPauseSeconds));
                        }
                      }}
                      min="1"
                      max="30"
                      step="any"
                      inputMode="decimal"
                      aria-label="Custom pause before repeat in seconds"
                      className="w-full input min-h-11 bg-base-100/60 font-medium tabular-nums"
                    />
                  </form>
                )}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium">Shadow reading</h3>
                <p className="text-xs text-base-content/50">
                  Pause after each sentence so you can say it aloud
                </p>
              </div>
              <button
                type="button"
                id="shadow-reading-toggle"
                role="switch"
                aria-checked={settings.shadowReading ? 'true' : 'false'}
                aria-label="Shadow reading"
                onClick={() => toggle('shadowReading')}
                className={toggleClass(settings.shadowReading)}
              >
                <span className={toggleKnobClass(settings.shadowReading)}></span>
              </button>
            </div>

            {settings.shadowReading && (
              <div id="shadow-pause-controls" className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="shadow-pause-seconds" className="text-xs font-medium text-base-content/65">
                    Pause length
                  </label>
                  <span id="settings-shadow-pause-label" className="text-xs font-semibold text-primary">
                    {formatPauseSeconds(settings.shadowPauseSeconds)}
                  </span>
                </div>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Pause after each sentence"
                >
                  {presets.map((seconds) => {
                    const active =
                      !shadowPauseCustom && speedClose(settings.shadowPauseSeconds, seconds);
                    return (
                      <button
                        key={seconds}
                        type="button"
                        id={`shadow-pause-option-${pauseId(seconds)}`}
                        onClick={() => {
                          onShadowPauseCustomChange(false);
                          onUpdate({ shadowPauseSeconds: seconds });
                        }}
                        aria-pressed={active ? 'true' : 'false'}
                        className={pillClass(active)}
                      >
                        {formatSpeed(seconds)}s
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    id="shadow-pause-option-custom"
                    onClick={() => onShadowPauseCustomChange(true)}
                    aria-pressed={shadowPauseCustom ? 'true' : 'false'}
                    className={pillClass(shadowPauseCustom)}
                  >
                    Custom
                  </button>
                </div>
                {shadowPauseCustom && (
                  <form
                    id="shadow-pause-form"
                    onChange={(event) => event.preventDefault()}
                    onSubmit={(event) => event.preventDefault()}
                  >
                    <input
                      type="number"
                      id="shadow-pause-seconds"
                      name="seconds"
                      value={shadowInput}
                      onChange={(event) => {
                        const value = event.target.value;
                        setShadowInput(value);
                        const parsed = parsePauseSeconds(value);
                        if (parsed !== null && parsed !== settings.shadowPauseSeconds) {
                          onUpdate({ shadowPauseSeconds: parsed });
                        }
                      }}
                      onBlur={() => {
                        if (parsePauseSeconds(shadowInput) === null) {
                          setShadowInput(formatSpeed(settings.shadowPauseSeconds));
                        }
                      }}
                      min="1"
                      max="30"
                      step="any"
                      inputMode="decimal"
                      aria-label="Custom pause in seconds"
                      className="w-full input min-h-11 bg-base-100/60 font-medium tabular-nums"
                    />
                  </form>
                )}
              </div>
            )}
          </section>

          {!signedIn && (
            <p
              id="reader-settings-guest-note"
              className="text-xs leading-relaxed text-base-content/50"
            >
              Sign in to save these reading preferences.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

