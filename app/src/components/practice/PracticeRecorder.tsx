import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiError, api } from '../../lib/api';
import { Icon } from '../Icon';
import { extractContourFromBlob, type F0Contour } from './f0';
import {
  baseAudioConstraints,
  enumerateAudioInputs,
  mediaDevicesAvailable,
  micErrorMessage,
  readSavedMicDeviceId,
  startAudioMeter,
  stopMediaStream,
  writeSavedMicDeviceId,
  type AudioInputDevice,
  type AudioMeterHandle,
} from './mic';
import type { PracticeResult } from './practiceTypes';
import type { RecordingDetail } from './PitchChart';

type RecorderPhase = 'idle' | 'starting' | 'recording' | 'processing' | 'uploading';

const MIME_CANDIDATES: Array<{ mime: string; ext: string }> = [
  { mime: 'audio/webm;codecs=opus', ext: 'webm' },
  { mime: 'audio/webm', ext: 'webm' },
  { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
  { mime: 'audio/ogg', ext: 'ogg' },
  { mime: 'audio/mp4', ext: 'm4a' },
];

function chooseMime(MediaRecorderCtor: any): { mime: string; ext: string } {
  if (!MediaRecorderCtor) return { mime: '', ext: 'webm' };
  for (const candidate of MIME_CANDIDATES) {
    if (
      typeof MediaRecorderCtor.isTypeSupported === 'function' &&
      MediaRecorderCtor.isTypeSupported(candidate.mime)
    ) {
      return candidate;
    }
  }
  return { mime: '', ext: 'webm' };
}

function extForMime(mime: string | undefined): string {
  const value = (mime || '').toLowerCase();
  if (value.includes('webm')) return 'webm';
  if (value.includes('ogg')) return 'ogg';
  if (value.includes('mp4') || value.includes('m4a')) return 'm4a';
  if (value.includes('wav')) return 'wav';
  if (value.includes('mpeg') || value.includes('mp3')) return 'mp3';
  return 'webm';
}

export interface PracticeRecorderProps {
  kind: 'word' | 'sentence';
  targetId: number | null;
  maxDurationMs: number;
  assessmentEnabled: boolean;
  onAttempt: (attemptId: number, result: PracticeResult) => void;
  onRecording?: (detail: RecordingDetail | null) => void;
  onContour?: (contour: F0Contour | null) => void;
}

export function PracticeRecorder({
  kind,
  targetId,
  maxDurationMs,
  assessmentEnabled,
  onAttempt,
  onRecording,
  onContour,
}: PracticeRecorderProps) {
  const [phaseState, setPhaseState] = useState<RecorderPhase>('idle');
  const [status, setStatus] = useState('Ready');
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');

  const mountedRef = useRef(false);
  const phaseRef = useRef<RecorderPhase>('idle');
  const propsRef = useRef({ onAttempt, onRecording, onContour });
  propsRef.current = { onAttempt, onRecording, onContour };
  const currentKeyRef = useRef(`${kind}:${targetId ?? ''}`);
  currentKeyRef.current = `${kind}:${targetId ?? ''}`;
  const selectedDeviceIdRef = useRef(readSavedMicDeviceId());
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordedMimeRef = useRef('audio/webm');
  const recordedExtRef = useRef('webm');
  const extractionTokenRef = useRef(0);
  const recordingContextRef = useRef<{ kind: 'word' | 'sentence'; targetId: number } | null>(null);
  const detectedSoundRef = useRef(false);
  const maxMeterRmsRef = useRef(0);
  const silenceWarnedRef = useRef(false);
  const meterRef = useRef<AudioMeterHandle | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const uploadTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setPhase(next: RecorderPhase) {
    phaseRef.current = next;
    if (mountedRef.current) setPhaseState(next);
  }

  function setStatusSafe(text: string) {
    if (mountedRef.current) setStatus(text);
  }

  function setErrorSafe(message: string | null) {
    if (mountedRef.current) setError(message);
  }

  function clearTimers() {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }

  function teardownMeter() {
    if (meterRef.current) {
      meterRef.current.stop();
      meterRef.current = null;
    }
    if (mountedRef.current) setLevel(0);
  }

  function revokeBlobUrl() {
    if (blobUrlRef.current) {
      try {
        if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(blobUrlRef.current);
      } catch {
        /* ignore */
      }
      blobUrlRef.current = null;
    }
  }

  function cleanupRecorder() {
    clearTimers();
    teardownMeter();
    if (mediaRecorderRef.current) {
      const recorder = mediaRecorderRef.current;
      recorder.onstop = null;
      recorder.onerror = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        /* ignore */
      }
      mediaRecorderRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    chunksRef.current = [];
  }

  async function refreshMicDevices() {
    if (!mountedRef.current) return;
    try {
      const inputs = await enumerateAudioInputs();
      if (!mountedRef.current) return;
      setDevices(inputs);
      const previous = selectedDeviceIdRef.current;
      const persisted = readSavedMicDeviceId();
      const preferred = previous || persisted;
      if (preferred && inputs.some((device) => device.deviceId === preferred)) {
        selectedDeviceIdRef.current = preferred;
        setDeviceId(preferred);
      } else {
        selectedDeviceIdRef.current = '';
        setDeviceId('');
      }
    } catch {
      // ignore enumerateDevices failures; default microphone remains available
    }
  }

  function setupMeter(stream: MediaStream) {
    teardownMeter();
    detectedSoundRef.current = false;
    maxMeterRmsRef.current = 0;
    silenceWarnedRef.current = false;
    const meter = startAudioMeter(stream, (rms, width) => {
      if (!mountedRef.current) return;
      maxMeterRmsRef.current = Math.max(maxMeterRmsRef.current, rms);
      setLevel(width);
      if (rms > 0.003) {
        detectedSoundRef.current = true;
        if (silenceWarnedRef.current) {
          silenceWarnedRef.current = false;
          setErrorSafe(null);
        }
      } else if (
        phaseRef.current === 'recording' &&
        !detectedSoundRef.current &&
        !silenceWarnedRef.current &&
        startedAtRef.current &&
        performance.now() - startedAtRef.current > 1200
      ) {
        silenceWarnedRef.current = true;
        setErrorSafe('No sound detected yet — check your microphone and selected input device.');
      }
    });
    meterRef.current = meter;
  }

  function startPitchExtraction(blob: Blob) {
    const token = ++extractionTokenRef.current;
    extractContourFromBlob(blob, { targetSampleRate: 16000 })
      .then((result) => {
        if (!mountedRef.current || token !== extractionTokenRef.current) return;
        propsRef.current.onContour?.(result);
        const success =
          result &&
          Array.isArray(result.points) &&
          result.points.some((point) => point.voiced) &&
          !result.error;
        setStatusSafe(success ? 'Result ready.' : 'Result ready — pitch curve unavailable.');
      })
      .catch(() => {
        if (!mountedRef.current || token !== extractionTokenRef.current) return;
        const failed: F0Contour = {
          points: [],
          medianHz: null,
          voicedRatio: 0,
          error: 'extraction_failed',
        };
        propsRef.current.onContour?.(failed);
        setStatusSafe('Result ready — pitch curve unavailable.');
      });
  }

  async function uploadRecording(blob: Blob, _durationMs: number) {
    const cfg = recordingContextRef.current || { kind, targetId };
    const contextKey = `${cfg.kind}:${cfg.targetId ?? ''}`;
    if (!cfg.targetId) {
      setPhase('idle');
      setErrorSafe('Practice item is missing — please pick a word and try again.');
      revokeBlobUrl();
      propsRef.current.onRecording?.(null);
      return;
    }

    setPhase('uploading');
    setStatusSafe('Checking your pronunciation…');

    let timedOut = false;
    const timeoutPromise = new Promise<never>((_, reject) => {
      uploadTimeoutRef.current = setTimeout(() => {
        timedOut = true;
        reject(new Error('timeout'));
      }, 45_000);
    });

    try {
      const response = await Promise.race([
        api.assessPractice({
          kind: cfg.kind,
          targetId: cfg.targetId,
          audio: blob,
          filename: `practice.${recordedExtRef.current}`,
        }),
        timeoutPromise,
      ]);

      if (!mountedRef.current || currentKeyRef.current !== contextKey) {
        revokeBlobUrl();
        propsRef.current.onRecording?.(null);
        return;
      }

      if (!response || typeof response.attempt_id !== 'number') {
        throw new Error('invalid_response');
      }

      setPhase('idle');
      setStatusSafe('Result ready — drawing pitch…');
      propsRef.current.onAttempt?.(response.attempt_id, response.result as PracticeResult);
      startPitchExtraction(blob);
    } catch (caught: any) {
      if (!mountedRef.current || currentKeyRef.current !== contextKey) {
        revokeBlobUrl();
        propsRef.current.onRecording?.(null);
        return;
      }
      let message = 'Assessment failed — please try again.';
      if (timedOut) {
        message = 'Scoring timed out — please try again.';
      } else if (caught instanceof ApiError) {
        if (caught.code === 'assessment_unavailable' || caught.status === 503) {
          message = caught.message || 'Speaking assessment is not configured right now.';
        } else if (caught.status === 0 || caught.code === 'network_error') {
          message = 'Could not reach practice scoring — check your connection and try again.';
        } else {
          message = caught.message || 'Assessment failed — please try again.';
        }
      } else if (caught && caught.name === 'AbortError') {
        message = 'Scoring timed out — please try again.';
      }
      setPhase('idle');
      setErrorSafe(message);
      revokeBlobUrl();
      propsRef.current.onRecording?.(null);
      propsRef.current.onContour?.(null);
    } finally {
      if (uploadTimeoutRef.current) {
        clearTimeout(uploadTimeoutRef.current);
        uploadTimeoutRef.current = null;
      }
    }
  }

  function finalizeRecording() {
    clearTimers();
    if (!mountedRef.current) {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      chunksRef.current = [];
      return;
    }

    const durationMs = Math.max(0, Math.round(performance.now() - startedAtRef.current));
    teardownMeter();
    stopMediaStream(streamRef.current);
    streamRef.current = null;

    const blob = new Blob(chunksRef.current, { type: recordedMimeRef.current || 'audio/webm' });
    chunksRef.current = [];
    const soundDetected = detectedSoundRef.current || maxMeterRmsRef.current > 0.001;

    if (blob.size === 0) {
      setPhase('idle');
      setErrorSafe('Recording was empty — please try again.');
      return;
    }

    if (durationMs < 150) {
      setPhase('idle');
      setErrorSafe('Recording was too short — hold for at least a moment and try again.');
      return;
    }

    if (!soundDetected) {
      setPhase('idle');
      setErrorSafe(
        'No sound was detected in that recording — choose another microphone input or check system mic permissions and try again.',
      );
      return;
    }

    revokeBlobUrl();
    let blobUrl = '';
    try {
      if (typeof URL.createObjectURL === 'function') blobUrl = URL.createObjectURL(blob);
    } catch {
      blobUrl = '';
    }
    blobUrlRef.current = blobUrl || null;

    const detail: RecordingDetail = {
      blobUrl,
      mime: blob.type,
      size: blob.size,
      durationMs,
    };
    propsRef.current.onRecording?.(detail);
    void uploadRecording(blob, durationMs);
  }

  function stopRecording() {
    if (phaseRef.current !== 'recording' || !mediaRecorderRef.current) return;
    setPhase('processing');
    clearTimers();
    setStatusSafe('Processing recording…');
    try {
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      } else {
        finalizeRecording();
      }
    } catch {
      cleanupRecorder();
      setPhase('idle');
      setErrorSafe('Could not finish recording — please try again.');
    }
  }

  function cancelRecording() {
    if (phaseRef.current !== 'recording') return;
    setPhase('idle');
    recordingContextRef.current = null;
    extractionTokenRef.current += 1;
    cleanupRecorder();
    setErrorSafe(null);
    setStatusSafe('Ready');
  }

  async function startRecording() {
    if (phaseRef.current !== 'idle') return;
    if (!assessmentEnabled || targetId == null) {
      setErrorSafe('Practice is not available right now.');
      return;
    }

    setErrorSafe(null);

    if (!mediaDevicesAvailable()) {
      setErrorSafe('Microphone access is not available in this browser.');
      return;
    }

    if (
      typeof window !== 'undefined' &&
      (window as unknown as { isSecureContext?: boolean }).isSecureContext === false
    ) {
      setErrorSafe('Microphone access requires HTTPS or localhost.');
      return;
    }

    const requestedDeviceId = selectedDeviceIdRef.current || '';
    const audioConstraints: MediaTrackConstraints = requestedDeviceId
      ? { ...baseAudioConstraints, deviceId: { exact: requestedDeviceId } }
      : baseAudioConstraints;

    setPhase('starting');

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    } catch (caught) {
      if ((phaseRef.current as RecorderPhase) !== 'starting' || !mountedRef.current) {
        stopMediaStream(stream);
        return;
      }

      const name =
        caught && typeof caught === 'object' && typeof (caught as { name?: unknown }).name === 'string'
          ? (caught as { name: string }).name
          : '';
      if (
        requestedDeviceId &&
        ['OverconstrainedError', 'NotFoundError', 'DevicesNotFoundError'].includes(name)
      ) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudioConstraints });
          selectedDeviceIdRef.current = '';
          writeSavedMicDeviceId('');
        } catch (fallbackError) {
          setPhase('idle');
          setErrorSafe(micErrorMessage(fallbackError));
          return;
        }
      } else {
        setPhase('idle');
        setErrorSafe(micErrorMessage(caught));
        return;
      }
    }

    if ((phaseRef.current as RecorderPhase) !== 'starting' || !mountedRef.current) {
      stopMediaStream(stream);
      return;
    }
    if (!stream) {
      setPhase('idle');
      setErrorSafe('Could not access the microphone — please try again.');
      return;
    }

    recordingContextRef.current = { kind, targetId };
    void refreshMicDevices();

    const MediaRecorderCtor =
      (globalThis as unknown as { MediaRecorder?: any }).MediaRecorder ||
      (typeof window !== 'undefined' ? (window as unknown as { MediaRecorder?: any }).MediaRecorder : undefined);
    if (!MediaRecorderCtor) {
      stopMediaStream(stream);
      setPhase('idle');
      setErrorSafe('Recording is not supported in this browser.');
      return;
    }

    const choice = chooseMime(MediaRecorderCtor);
    let recorder: MediaRecorder;
    try {
      recorder = choice.mime
        ? new MediaRecorderCtor(stream, { mimeType: choice.mime })
        : new MediaRecorderCtor(stream);
    } catch {
      try {
        recorder = new MediaRecorderCtor(stream);
      } catch {
        stopMediaStream(stream);
        setPhase('idle');
        setErrorSafe('Recording is not supported in this browser.');
        return;
      }
    }

    extractionTokenRef.current += 1;
    detectedSoundRef.current = false;
    silenceWarnedRef.current = false;
    maxMeterRmsRef.current = 0;
    streamRef.current = stream;
    mediaRecorderRef.current = recorder;
    chunksRef.current = [];
    recordedMimeRef.current = recorder.mimeType || choice.mime || 'audio/webm';
    recordedExtRef.current = extForMime(recordedMimeRef.current);
    startedAtRef.current = performance.now();

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => finalizeRecording();
    recorder.onerror = () => {
      setErrorSafe('Recording failed — please try again.');
      cleanupRecorder();
      setPhase('idle');
    };

    try {
      recorder.start();
    } catch {
      cleanupRecorder();
      setPhase('idle');
      setErrorSafe('Could not start recording — please try again.');
      return;
    }

    setPhase('recording');
    setupMeter(stream);
    setStatusSafe('Recording… 0.0s');

    tickTimerRef.current = setInterval(() => {
      const elapsed = (performance.now() - startedAtRef.current) / 1000;
      setStatusSafe(`Recording… ${elapsed.toFixed(1)}s`);
    }, 100);

    const maxMs = maxDurationMs > 0 ? maxDurationMs : 15000;
    maxTimerRef.current = setTimeout(() => {
      if (phaseRef.current === 'recording') stopRecording();
    }, maxMs);
  }

  function handlePrimaryClick() {
    if (phaseRef.current === 'recording') stopRecording();
    else void startRecording();
  }

  function handleCancelClick() {
    cancelRecording();
  }

  function handleMicChange(event: ChangeEvent<HTMLSelectElement>) {
    const value = event.target.value || '';
    selectedDeviceIdRef.current = value;
    setDeviceId(value);
    writeSavedMicDeviceId(value);
  }

  useEffect(() => {
    mountedRef.current = true;
    void refreshMicDevices();
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const onDeviceChange = () => void refreshMicDevices();
    if (mediaDevices && typeof (mediaDevices as any).addEventListener === 'function') {
      (mediaDevices as any).addEventListener('devicechange', onDeviceChange);
    }
    return () => {
      mountedRef.current = false;
      extractionTokenRef.current += 1;
      cleanupRecorder();
      revokeBlobUrl();
      if (uploadTimeoutRef.current) {
        clearTimeout(uploadTimeoutRef.current);
        uploadTimeoutRef.current = null;
      }
      if (mediaDevices && typeof (mediaDevices as any).removeEventListener === 'function') {
        (mediaDevices as any).removeEventListener('devicechange', onDeviceChange);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recording = phaseState === 'recording';
  const busy = phaseState === 'starting' || phaseState === 'processing' || phaseState === 'uploading';
  const disabledConfig = !assessmentEnabled || targetId == null;
  const buttonDisabled = busy || (disabledConfig && !recording);
  const dataState = recording
    ? 'recording'
    : phaseState === 'starting'
      ? 'starting'
      : phaseState === 'processing' || phaseState === 'uploading'
        ? 'processing'
        : 'idle';

  return (
    <section className="shrink-0">
      <div
        id="practice-recorder"
        data-kind={kind}
        data-target-id={targetId ?? undefined}
        data-max-duration-ms={maxDurationMs}
        data-context-id="practice-recorder-context"
        className="rounded-2xl border border-base-300/70 bg-base-100 p-2 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <button
            id="practice-record-button"
            type="button"
            onClick={handlePrimaryClick}
            disabled={buttonDisabled}
            data-state={dataState}
            aria-label={recording ? 'Stop recording' : 'Record'}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-base font-semibold text-primary-content transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span
              id="practice-record-idle-content"
              className="inline-flex items-center gap-1.5"
              hidden={recording}
            >
              <Icon name="hero-microphone" className="size-5" />
              Record
            </span>
            <span
              id="practice-record-stop-content"
              className="inline-flex items-center gap-1.5"
              hidden={!recording}
            >
              <Icon name="hero-stop" className="size-5" />
              Stop
            </span>
          </button>
          <button
            id="practice-cancel-button"
            type="button"
            onClick={handleCancelClick}
            hidden={!recording}
            disabled={!recording}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 dark:text-rose-300"
          >
            <Icon name="hero-x-mark" className="size-4" />
            Cancel
          </button>
        </div>

        <div className="mt-1 flex items-center gap-2 px-1">
          <p id="practice-recorder-status" className="text-xs text-base-content/60" aria-live="polite">
            {status}
          </p>
          <p
            id="practice-recorder-error"
            className={
              error
                ? 'text-xs text-rose-600 dark:text-rose-400'
                : 'hidden text-xs text-rose-600 dark:text-rose-400'
            }
            role="alert"
          >
            {error || ''}
          </p>
        </div>

        <div className="mt-2 flex items-center gap-2 px-1">
          <select
            id="practice-mic-select"
            value={deviceId}
            onChange={handleMicChange}
            disabled={disabledConfig || recording || busy}
            aria-label="Choose microphone input device"
            className="min-h-9 min-w-0 flex-1 rounded-xl border border-base-300 bg-base-100 px-2 py-1 text-xs font-medium text-base-content"
          >
            <option value="">Default microphone</option>
            {devices.map((device, index) => (
              <option key={`${device.deviceId}-${index}`} value={device.deviceId}>
                {device.label}
              </option>
            ))}
          </select>
          <div
            id="practice-mic-level"
            className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-base-200"
            aria-hidden="true"
          >
            <div
              id="practice-mic-level-bar"
              className="h-full w-0 rounded-full bg-primary transition-[width] duration-75"
              style={{ width: `${level}%` }}
            />
          </div>
        </div>
      </div>

      <div
        id="practice-recorder-context"
        hidden
        data-kind={kind}
        data-target-id={targetId ?? undefined}
        data-max-duration-ms={maxDurationMs}
        data-disabled={String(!assessmentEnabled || targetId == null)}
      />
    </section>
  );
}
