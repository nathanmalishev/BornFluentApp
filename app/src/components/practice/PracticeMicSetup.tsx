import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../Icon';
import {
  baseAudioConstraints,
  enumerateAudioInputs,
  mediaDevicesAvailable,
  readSavedMicDeviceId,
  startAudioMeter,
  stopMediaStream,
  writeSavedMicDeviceId,
  type AudioInputDevice,
  type AudioMeterHandle,
} from './mic';

const DEFAULT_STATUS =
  'Saved on this device. Recording on the practice page uses this microphone.';

/** Microphone setup card with device picker + live test meter (reference `.PracticeMicSetup`). */
export function PracticeMicSetup() {
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [deviceId, setDeviceId] = useState<string>(() => readSavedMicDeviceId());
  const [status, setStatus] = useState(DEFAULT_STATUS);
  const [level, setLevel] = useState(0);
  const [buttonText, setButtonText] = useState<'Test' | 'Stop'>('Test');

  const destroyedRef = useRef(false);
  const testingRef = useRef(false);
  const pendingRef = useRef(false);
  const tokenRef = useRef(0);
  const deviceIdRef = useRef(deviceId);
  const streamRef = useRef<MediaStream | null>(null);
  const meterRef = useRef<AudioMeterHandle | null>(null);

  const setStatusSafe = useCallback((text: string) => {
    if (!destroyedRef.current) setStatus(text);
  }, []);

  const setButtonTextSafe = useCallback((text: 'Test' | 'Stop') => {
    if (!destroyedRef.current) setButtonText(text);
  }, []);

  const refreshDevices = useCallback(async () => {
    const inputs = await enumerateAudioInputs();
    if (destroyedRef.current) return;
    setDevices(inputs);
  }, []);

  const stopTest = useCallback(() => {
    tokenRef.current += 1;
    testingRef.current = false;
    pendingRef.current = false;
    if (meterRef.current) {
      meterRef.current.stop();
      meterRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (!destroyedRef.current) {
      setLevel(0);
      setButtonText('Test');
      setStatus(DEFAULT_STATUS);
    }
  }, []);

  const startTest = useCallback(async () => {
    if (!mediaDevicesAvailable()) {
      setStatusSafe('Microphone access is not available in this browser.');
      return;
    }

    if (typeof window !== 'undefined' && (window as unknown as { isSecureContext?: boolean }).isSecureContext === false) {
      setStatusSafe('Microphone access requires HTTPS or localhost.');
      return;
    }

    const token = ++tokenRef.current;
    pendingRef.current = true;
    setButtonTextSafe('Stop');

    const requestedDeviceId = deviceIdRef.current || '';
    const constraints: MediaTrackConstraints = requestedDeviceId
      ? { ...baseAudioConstraints, deviceId: { exact: requestedDeviceId } }
      : baseAudioConstraints;

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
    } catch (error) {
      if (token !== tokenRef.current || destroyedRef.current) return;

      const name =
        error && typeof error === 'object' && typeof (error as { name?: unknown }).name === 'string'
          ? (error as { name: string }).name
          : '';
      if (
        requestedDeviceId &&
        ['OverconstrainedError', 'NotFoundError', 'DevicesNotFoundError'].includes(name)
      ) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudioConstraints });
        } catch {
          if (token !== tokenRef.current || destroyedRef.current) return;
          pendingRef.current = false;
          setButtonTextSafe('Test');
          setStatusSafe('Could not access a microphone — choose another input and try again.');
          return;
        }

        if (token !== tokenRef.current || destroyedRef.current) {
          stopMediaStream(stream);
          return;
        }

        deviceIdRef.current = '';
        setDeviceId('');
        writeSavedMicDeviceId('');
        void refreshDevices();
        setStatusSafe('Saved microphone was unavailable — using the default microphone.');
      } else {
        pendingRef.current = false;
        setButtonTextSafe('Test');
        setStatusSafe('Could not access that microphone — choose another input and try again.');
        return;
      }
    }

    if (token !== tokenRef.current || destroyedRef.current) {
      stopMediaStream(stream);
      return;
    }

    streamRef.current = stream;
    pendingRef.current = false;
    testingRef.current = true;
    setButtonTextSafe('Stop');
    setStatusSafe('Testing microphone — say something.');
    void refreshDevices();

    const meter = stream
      ? startAudioMeter(stream, (_rms, width) => {
          if (!destroyedRef.current) setLevel(width);
        })
      : null;
    if (!meter) {
      setStatusSafe('Microphone is active.');
      return;
    }
    meterRef.current = meter;
  }, [refreshDevices, setButtonTextSafe, setStatusSafe]);

  useEffect(() => {
    destroyedRef.current = false;
    void refreshDevices();
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const onDeviceChange = () => void refreshDevices();
    if (mediaDevices && typeof (mediaDevices as any).addEventListener === 'function') {
      (mediaDevices as any).addEventListener('devicechange', onDeviceChange);
    }
    return () => {
      destroyedRef.current = true;
      tokenRef.current += 1;
      testingRef.current = false;
      pendingRef.current = false;
      if (meterRef.current) {
        meterRef.current.stop();
        meterRef.current = null;
      }
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (mediaDevices && typeof (mediaDevices as any).removeEventListener === 'function') {
        (mediaDevices as any).removeEventListener('devicechange', onDeviceChange);
      }
    };
  }, [refreshDevices]);

  function handleTestClick() {
    if (testingRef.current || pendingRef.current) stopTest();
    else void startTest();
  }

  function handleSelectChange(event: ChangeEvent<HTMLSelectElement>) {
    const value = event.target.value || '';
    deviceIdRef.current = value;
    setDeviceId(value);
    writeSavedMicDeviceId(value);
    if (testingRef.current) {
      stopTest();
      void startTest();
    }
  }

  const savedMissing = Boolean(deviceId) && !devices.some((device) => device.deviceId === deviceId);

  return (
    <section
      id="practice-mic-setup"
      className="space-y-2 rounded-2xl border border-base-300/70 bg-base-100 p-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="practice-mic-select" className="text-sm font-semibold text-base-content/85">
          Microphone
        </label>
        <button
          id="practice-mic-test-button"
          type="button"
          onClick={handleTestClick}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Icon name="hero-speaker-wave" className="size-4" />
          {buttonText}
        </button>
      </div>

      <select
        id="practice-mic-select"
        value={deviceId}
        onChange={handleSelectChange}
        className="min-h-10 w-full rounded-xl border border-base-300 bg-base-100 px-2.5 py-1 text-sm font-medium text-base-content"
        aria-label="Choose microphone input device"
      >
        <option value="">Default microphone</option>
        {savedMissing && <option value={deviceId}>Saved microphone</option>}
        {devices.map((device, index) => (
          <option key={`${device.deviceId}-${index}`} value={device.deviceId}>
            {device.label}
          </option>
        ))}
      </select>

      <div
        id="practice-mic-level"
        className="h-1.5 w-full overflow-hidden rounded-full bg-base-200"
        aria-hidden="true"
      >
        <div
          id="practice-mic-level-bar"
          className="h-full w-0 rounded-full bg-primary transition-[width] duration-75"
          style={{ width: `${level}%` }}
        />
      </div>

      <p
        id="practice-mic-setup-status"
        className="text-xs leading-snug text-base-content/60"
        aria-live="polite"
      >
        {status}
      </p>

      <p className="text-[11px] leading-snug text-base-content/45">
        Recording is sent to our scoring processor (TonePerfect) for scoring; we do not store the
        audio on our servers. TonePerfect deletes audio after scoring and keeps results up to 24
        hours for retries. We store scores, syllable feedback, and attempt metadata for your
        practice progress.
      </p>
    </section>
  );
}
