import { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  formatPauseSeconds,
  formatSpeed,
  parsePauseSeconds,
  parseSpeed,
  shadowPausePresets,
} from '../../lib/readerHelpers';
import { languageConfig, type LanguageCode } from '../../lib/languages';
import {
  VOCAB_CAR_SPEED_PRESETS,
  vocabCarPauseId,
  vocabCarSelectedCountLabel,
  type VocabCarOptionsState,
} from './vocabCarQueue';

export interface VocabCarOptionsStepProps {
  options: VocabCarOptionsState;
  selectedCount: number;
  onBack: () => void;
  onChange: (patch: Partial<VocabCarOptionsState>) => void;
  onStart: () => void;
  language?: LanguageCode;
}

function Toggle({
  id,
  checked,
  label,
  onClick,
}: {
  id: string;
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={[
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200',
        checked ? 'bg-primary' : 'bg-base-300',
      ].join(' ')}
    >
      <span
        className={[
          'inline-block size-5 rounded-full bg-base-100 shadow-sm transition-transform duration-200',
          checked ? 'translate-x-6' : 'translate-x-1',
        ].join(' ')}
      ></span>
    </button>
  );
}

function PauseNumberInput({
  id,
  value,
  ariaLabel,
  onCommit,
}: {
  id: string;
  value: number;
  ariaLabel: string;
  onCommit: (seconds: number) => void;
}) {
  const [draft, setDraft] = useState(() => formatSpeed(value));
  useEffect(() => {
    setDraft(formatSpeed(value));
  }, [value]);

  return (
    <input
      type="number"
      id={id}
      name="seconds"
      value={draft}
      min="1"
      max="30"
      step="any"
      inputMode="decimal"
      aria-label={ariaLabel}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') {
          setDraft(raw);
          return;
        }
        const parsed = parsePauseSeconds(raw);
        if (parsed != null) {
          setDraft(raw);
          onCommit(parsed);
          return;
        }
        if (/^\d*\.$/.test(raw)) {
          setDraft(raw);
          return;
        }
        setDraft(formatSpeed(value));
      }}
      onBlur={() => setDraft(formatSpeed(value))}
      className="w-full input min-h-11 bg-base-100/60 font-medium tabular-nums"
    />
  );
}

function pillClass(active: boolean): string {
  return active
    ? 'min-h-11 rounded-xl border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-content transition-colors'
    : 'min-h-11 rounded-xl border border-base-300/70 bg-base-200/50 px-3 py-2 text-xs font-medium text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content';
}

function speedClose(a: number, b: number): boolean {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.001;
}

function PauseControls({
  idPrefix,
  controlsId,
  labelText,
  groupAriaLabel,
  value,
  custom,
  inputAriaLabel,
  onSelectPreset,
  onSelectCustom,
  onCommitValue,
}: {
  idPrefix: string;
  controlsId: string;
  labelText: string;
  groupAriaLabel: string;
  value: number;
  custom: boolean;
  inputAriaLabel: string;
  onSelectPreset: (seconds: number) => void;
  onSelectCustom: () => void;
  onCommitValue: (seconds: number) => void;
}) {
  const isPresetActive = (seconds: number) => !custom && speedClose(value, seconds);
  return (
    <div id={controlsId} className="space-y-2 border-t border-base-300/60 pt-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={`${idPrefix}-seconds`} className="text-xs font-medium text-base-content/65">
          {labelText}
        </label>
        <span id={`${idPrefix}-label`} className="text-xs font-semibold text-primary">
          {formatPauseSeconds(value)}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={groupAriaLabel}>
        {shadowPausePresets().map((seconds) => {
          const active = isPresetActive(seconds);
          return (
            <button
              key={seconds}
              type="button"
              id={`${idPrefix}-option-${vocabCarPauseId(seconds)}`}
              onClick={() => onSelectPreset(seconds)}
              aria-pressed={active}
              className={pillClass(active)}
            >
              {formatSpeed(seconds)}s
            </button>
          );
        })}
        <button
          type="button"
          id={`${idPrefix}-option-custom`}
          onClick={onSelectCustom}
          aria-pressed={custom}
          className={pillClass(custom)}
        >
          Custom
        </button>
      </div>
      {custom && (
        <form
          id={`${idPrefix}-form`}
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <PauseNumberInput
            id={`${idPrefix}-seconds`}
            value={value}
            ariaLabel={inputAriaLabel}
            onCommit={onCommitValue}
          />
        </form>
      )}
    </div>
  );
}

export function VocabCarOptionsStep({
  options,
  selectedCount,
  onBack,
  onChange,
  onStart,
  language = 'zh',
}: VocabCarOptionsStepProps) {
  const targetLabel = languageConfig(language).ui.carModeTargetLabel;
  const isPresetActive = (seconds: number) =>
    !options.pauseCustom && speedClose(options.pauseSeconds, seconds);

  return (
    <section id="vocab-car-options" className="space-y-4">
      <button
        type="button"
        id="vocab-car-options-back"
        onClick={onBack}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3.5 py-2 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
      >
        <Icon name="hero-arrow-left" className="size-4" />
        Change words
      </button>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-base-300/70 bg-base-200/40 px-4 py-3">
        <p id="vocab-car-options-selected-count" className="text-sm font-medium text-base-content/75">
          {vocabCarSelectedCountLabel(selectedCount)}
        </p>
        <span className="text-xs font-semibold text-primary">Auto-play queue</span>
      </div>

      <section
        id="vocab-car-english-mode-section"
        className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">English mode</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Play each word in {targetLabel}, play the English meaning, then play {targetLabel}{' '}
              again. Recall pause controls the pauses around the English segment.
            </p>
          </div>
          <Toggle
            id="vocab-car-english-mode-toggle"
            checked={options.englishMode}
            label="English mode"
            onClick={() => onChange({ englishMode: !options.englishMode })}
          />
        </div>

        {options.englishMode && (
          <PauseControls
            idPrefix="vocab-car-english-pause"
            controlsId="vocab-car-english-pause-controls"
            labelText="Pause before English"
            groupAriaLabel="Pause before each English meaning"
            value={options.englishPauseSeconds}
            custom={options.englishPauseCustom}
            inputAriaLabel="Custom English pause in seconds"
            onSelectPreset={(seconds) =>
              onChange({ englishPauseSeconds: seconds, englishPauseCustom: false })
            }
            onSelectCustom={() => onChange({ englishPauseCustom: true })}
            onCommitValue={(seconds) => onChange({ englishPauseSeconds: seconds })}
          />
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Recall pause</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-base-content/55">
            Wait this long after each word before moving on, so there is time to recall the
            meaning.
          </p>
        </div>
        <div id="vocab-car-pause-controls" className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="vocab-car-pause-seconds" className="text-xs font-medium text-base-content/65">
              Pause length
            </label>
            <span id="vocab-car-pause-label" className="text-xs font-semibold text-primary">
              {formatPauseSeconds(options.pauseSeconds)}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pause after each word">
            {shadowPausePresets().map((seconds) => {
              const active = isPresetActive(seconds);
              return (
                <button
                  key={seconds}
                  type="button"
                  id={`vocab-car-pause-option-${vocabCarPauseId(seconds)}`}
                  onClick={() => onChange({ pauseSeconds: seconds, pauseCustom: false })}
                  aria-pressed={active}
                  className={pillClass(active)}
                >
                  {formatSpeed(seconds)}s
                </button>
              );
            })}
            <button
              type="button"
              id="vocab-car-pause-option-custom"
              onClick={() => onChange({ pauseCustom: true })}
              aria-pressed={options.pauseCustom}
              className={pillClass(options.pauseCustom)}
            >
              Custom
            </button>
          </div>
          {options.pauseCustom && (
            <form
              id="vocab-car-pause-form"
              onSubmit={(e) => {
                e.preventDefault();
              }}
            >
              <PauseNumberInput
                id="vocab-car-pause-seconds"
                value={options.pauseSeconds}
                ariaLabel="Custom pause in seconds"
                onCommit={(seconds) => onChange({ pauseSeconds: seconds })}
              />
            </form>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Repeat each word</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Play each {targetLabel} word twice before the recall pause. In English mode this
              plays once more after the {targetLabel} replay.
            </p>
          </div>
          <Toggle
            id="vocab-car-repeat-toggle"
            checked={options.repeatWord}
            label="Repeat each word"
            onClick={() => onChange({ repeatWord: !options.repeatWord })}
          />
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Shuffle words</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Mix up the selected words instead of playing them in saved order.
            </p>
          </div>
          <Toggle
            id="vocab-car-shuffle-toggle"
            checked={options.shuffle}
            label="Shuffle words"
            onClick={() => onChange({ shuffle: !options.shuffle })}
          />
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Playback speed</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-base-content/55">
            Slow down or speed up word playback.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Playback speed">
          {VOCAB_CAR_SPEED_PRESETS.map((speed) => {
            const active = speedClose(options.playbackSpeed, speed);
            return (
              <button
                key={speed}
                type="button"
                id={`vocab-car-speed-${String(speed).replace('.', '-')}`}
                onClick={() => {
                  const parsed = parseSpeed(speed);
                  if (parsed != null) onChange({ playbackSpeed: parsed });
                }}
                aria-pressed={active}
                className={pillClass(active)}
              >
                {formatSpeed(speed)}×
              </button>
            );
          })}
        </div>
      </section>

      <button
        type="button"
        id="vocab-car-start-button"
        onClick={onStart}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-105 active:scale-[0.99]"
      >
        <Icon name="hero-play" className="size-5" />
        Start vocab car mode
      </button>
    </section>
  );
}
