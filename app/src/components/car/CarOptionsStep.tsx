import { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  formatPauseSeconds,
  formatSpeed,
  parsePauseSeconds,
  shadowPausePresets,
} from '../../lib/readerHelpers';
import type { CarOptionsState } from './carUrl';
import { languageConfig, type LanguageCode } from '../../lib/languages';
import { carPauseId, carPillClass, selectedCountLabel, speedClose } from './carStories';
import {
  MAX_REPEAT_STORY_COUNT,
  MIN_REPEAT_STORY_COUNT,
} from './queue';
import { parseIntegerStrict } from './carUrl';

export interface CarOptionsStepProps {
  options: CarOptionsState;
  selectedCount: number;
  onBack: () => void;
  onChange: (patch: Partial<CarOptionsState>) => void;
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

function RepeatCountInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (count: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(value));
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  return (
    <input
      type="number"
      id="car-repeat-story-count"
      name="count"
      value={draft}
      min={String(MIN_REPEAT_STORY_COUNT)}
      max={String(MAX_REPEAT_STORY_COUNT)}
      step="1"
      inputMode="numeric"
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') {
          setDraft(raw);
          return;
        }
        const parsed = parseIntegerStrict(raw);
        if (
          parsed != null &&
          parsed >= MIN_REPEAT_STORY_COUNT &&
          parsed <= MAX_REPEAT_STORY_COUNT
        ) {
          setDraft(raw);
          onCommit(parsed);
          return;
        }
        setDraft(String(value));
      }}
      onBlur={() => setDraft(String(value))}
      className="w-full input min-h-11 bg-base-100/60 font-medium tabular-nums"
    />
  );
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
  const inputId = `${idPrefix}-seconds`;
  const labelId = `${idPrefix}-label`;
  const isPresetActive = (seconds: number) =>
    !custom && speedClose(value, seconds);
  return (
    <div id={controlsId} className="space-y-2 border-t border-base-300/60 pt-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="text-xs font-medium text-base-content/65">
          {labelText}
        </label>
        <span id={labelId} className="text-xs font-semibold text-primary">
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
              id={`${idPrefix}-option-${carPauseId(seconds)}`}
              onClick={() => onSelectPreset(seconds)}
              aria-pressed={active}
              className={carPillClass(active)}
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
          className={carPillClass(custom)}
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
            id={inputId}
            value={value}
            ariaLabel={inputAriaLabel}
            onCommit={onCommitValue}
          />
        </form>
      )}
    </div>
  );
}

export function CarOptionsStep({
  options,
  selectedCount,
  onBack,
  onChange,
  onStart,
  language = 'zh',
}: CarOptionsStepProps) {
  const targetLabel = languageConfig(language).ui.carModeTargetLabel;
  return (
    <section id="car-mode-options" className="space-y-4">
      <button
        type="button"
        id="car-options-back"
        onClick={onBack}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3.5 py-2 text-xs font-semibold text-base-content/70 transition-colors hover:bg-base-200"
      >
        <Icon name="hero-arrow-left" className="size-4" />
        Change stories
      </button>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-base-300/70 bg-base-200/40 px-4 py-3">
        <p id="car-options-selected-count" className="text-sm font-medium text-base-content/75">
          {selectedCountLabel(selectedCount)}
        </p>
        <span className="text-xs font-semibold text-primary">Auto-play queue</span>
      </div>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">English mode</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Play each sentence in {targetLabel}, play English, then play {targetLabel} again.
              Shadow mode controls the pauses around the English segment.
            </p>
          </div>
          <Toggle
            id="car-english-mode-toggle"
            checked={options.shadowEnabled}
            label="English mode"
            onClick={() => onChange({ shadowEnabled: !options.shadowEnabled })}
          />
        </div>

        {options.shadowEnabled && (
          <PauseControls
            idPrefix="car-english-mode-pause"
            controlsId="car-english-mode-pause-controls"
            labelText="Pause length"
            groupAriaLabel="Pause after each sentence"
            value={options.englishPauseSeconds}
            custom={options.englishPauseCustom}
            inputAriaLabel="Custom pause in seconds"
            onSelectPreset={(seconds) =>
              onChange({ englishPauseSeconds: seconds, englishPauseCustom: false })
            }
            onSelectCustom={() => onChange({ englishPauseCustom: true })}
            onCommitValue={(seconds) => onChange({ englishPauseSeconds: seconds })}
          />
        )}
      </section>

      <section
        id="car-shadow-mode-section"
        className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Shadow mode</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Pause after each sentence before moving on. In English mode this pauses before
              English and again after the {targetLabel} replay.
            </p>
          </div>
          <Toggle
            id="car-shadow-mode-toggle"
            checked={options.shadowMode}
            label="Shadow mode"
            onClick={() => onChange({ shadowMode: !options.shadowMode })}
          />
        </div>

        {options.shadowMode && (
          <PauseControls
            idPrefix="car-shadow-pause"
            controlsId="car-shadow-pause-controls"
            labelText="Pause length"
            groupAriaLabel="Pause after each sentence"
            value={options.shadowPauseSeconds}
            custom={options.shadowPauseCustom}
            inputAriaLabel="Custom pause in seconds"
            onSelectPreset={(seconds) =>
              onChange({ shadowPauseSeconds: seconds, shadowPauseCustom: false })
            }
            onSelectCustom={() => onChange({ shadowPauseCustom: true })}
            onCommitValue={(seconds) => onChange({ shadowPauseSeconds: seconds })}
          />
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Repeat sentence</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Always add one extra replay of each {targetLabel} sentence. In English mode this plays
              once more after the {targetLabel} replay.
            </p>
          </div>
          <Toggle
            id="car-repeat-sentence-toggle"
            checked={options.repeatSentence}
            label="Repeat sentence"
            onClick={() => onChange({ repeatSentence: !options.repeatSentence })}
          />
        </div>

        {options.repeatSentence && (
          <PauseControls
            idPrefix="car-repeat-pause"
            controlsId="car-repeat-pause-controls"
            labelText="Repeat pause"
            groupAriaLabel={`Pause after the repeated ${targetLabel} sentence`}
            value={options.repeatPauseSeconds}
            custom={options.repeatPauseCustom}
            inputAriaLabel="Custom repeat pause in seconds"
            onSelectPreset={(seconds) =>
              onChange({ repeatPauseSeconds: seconds, repeatPauseCustom: false })
            }
            onSelectCustom={() => onChange({ repeatPauseCustom: true })}
            onCommitValue={(seconds) => onChange({ repeatPauseSeconds: seconds })}
          />
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-100/50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Repeat story</h2>
            <p className="text-xs leading-relaxed text-base-content/55">
              Play each story several times before moving to the next one.
            </p>
          </div>
          <Toggle
            id="car-repeat-story-toggle"
            checked={options.repeatStory}
            label="Repeat story"
            onClick={() => onChange({ repeatStory: !options.repeatStory })}
          />
        </div>

        {options.repeatStory && (
          <div
            id="car-repeat-story-controls"
            className="space-y-2 border-t border-base-300/60 pt-3"
          >
            <label
              htmlFor="car-repeat-story-count"
              className="text-xs font-medium text-base-content/65"
            >
              Times to play each story
            </label>
            <form
              id="car-repeat-story-form"
              onSubmit={(e) => {
                e.preventDefault();
              }}
            >
              <RepeatCountInput
                value={options.repeatStoryCount}
                onCommit={(count) => onChange({ repeatStoryCount: count })}
              />
            </form>
          </div>
        )}
      </section>

      <button
        type="button"
        id="car-start-button"
        onClick={onStart}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-105 active:scale-[0.99]"
      >
        <Icon name="hero-play" className="size-5" />
        Start car mode
      </button>
    </section>
  );
}
