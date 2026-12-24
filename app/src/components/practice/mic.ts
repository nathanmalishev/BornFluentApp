// Shared microphone helpers for Practice Setup + Practice Recorder.
// Uses navigator.mediaDevices when available and degrades gracefully in jsdom
// / unsupported browsers.

export const MIC_STORAGE_KEY = 'practice_mic_device_id';

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface AudioMeterHandle {
  stop(): void;
  getDetectedSound(): boolean;
  getMaxRms(): number;
}

export const baseAudioConstraints: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
};

export function readSavedMicDeviceId(): string {
  try {
    return window.localStorage.getItem(MIC_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function writeSavedMicDeviceId(deviceId: string): void {
  try {
    if (deviceId) window.localStorage.setItem(MIC_STORAGE_KEY, deviceId);
    else window.localStorage.removeItem(MIC_STORAGE_KEY);
  } catch {
    /* ignore storage failures */
  }
}

export function mediaDevicesAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export function enumerateDevicesAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.enumerateDevices === 'function'
  );
}

export async function enumerateAudioInputs(): Promise<AudioInputDevice[]> {
  if (!enumerateDevicesAvailable()) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({
        deviceId: device.deviceId || '',
        label: device.label || `Microphone ${index + 1}`,
      }));
  } catch {
    // keep the default microphone option when enumeration is unavailable
    return [];
  }
}

export function micErrorMessage(error: unknown): string {
  const name = (error && typeof error === 'object' && (error as { name?: string }).name) || '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Microphone permission was denied. Allow microphone access in your browser and try again.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No microphone was found. Connect a microphone and try again.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'The microphone is busy or unavailable. Close other recording apps and try again.';
    case 'OverconstrainedError':
      return 'The selected microphone is not available — choose another microphone and try again.';
    case 'SecurityError':
      return 'Microphone access is blocked in this browser context.';
    default:
      return 'Could not access the microphone — please try again.';
  }
}

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }
}

/**
 * Live RMS meter using Web Audio. Returns null when AudioContext is not
 * available (e.g. jsdom); callers still allow recording, matching the web
 * reference where the meter is optional.
 */
export function startAudioMeter(
  stream: MediaStream,
  onSample: (rms: number, widthPercent: number) => void,
): AudioMeterHandle | null {
  const w = window as unknown as {
    AudioContext?: new () => any;
    webkitAudioContext?: new () => any;
  };
  const AudioContextCtor = w.AudioContext || w.webkitAudioContext;
  if (!AudioContextCtor) return null;

  try {
    const audioContext = new AudioContextCtor();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const meterData = new Float32Array(analyser.fftSize);
    let stopped = false;
    let detectedSound = false;
    let maxRms = 0;

    const timer = setInterval(() => {
      if (stopped) return;
      try {
        analyser.getFloatTimeDomainData(meterData);
        let sum = 0;
        for (let i = 0; i < meterData.length; i++) {
          const value = meterData[i];
          sum += value * value;
        }
        const rms = Math.sqrt(sum / meterData.length);
        maxRms = Math.max(maxRms, rms);
        if (rms > 0.003) detectedSound = true;
        const width = Math.min(100, Math.round(Math.sqrt(Math.max(rms, 0)) * 220));
        onSample(rms, width);
      } catch {
        /* ignore meter sample failures */
      }
    }, 80);

    if (audioContext.state === 'suspended') {
      try {
        const resume = audioContext.resume();
        if (resume && typeof resume.catch === 'function') resume.catch(() => undefined);
      } catch {
        /* ignore */
      }
    }

    return {
      stop() {
        if (stopped) return;
        stopped = true;
        clearInterval(timer);
        try {
          source.disconnect();
        } catch {
          /* ignore */
        }
        try {
          if (analyser && typeof analyser.disconnect === 'function') analyser.disconnect();
        } catch {
          /* ignore */
        }
        try {
          if (audioContext && typeof audioContext.close === 'function') {
            const closePromise = audioContext.close();
            if (closePromise && typeof closePromise.catch === 'function') {
              closePromise.catch(() => undefined);
            }
          }
        } catch {
          /* ignore */
        }
      },
      getDetectedSound() {
        return detectedSound;
      },
      getMaxRms() {
        return maxRms;
      },
    };
  } catch {
    return null;
  }
}
