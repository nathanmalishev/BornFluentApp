import { beforeEach, describe, expect, it, vi } from 'vitest';

const { native, impact, selectionChanged, notification } = vi.hoisted(() => ({
  native: { value: false },
  impact: vi.fn(),
  selectionChanged: vi.fn(),
  notification: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.value,
  },
}));

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    impact,
    selectionChanged,
    notification,
  },
  ImpactStyle: { Light: 'LIGHT' },
  NotificationType: { Success: 'SUCCESS', Error: 'ERROR' },
}));

import {
  hapticError,
  hapticForScore,
  hapticLightImpact,
  hapticSelection,
  hapticSuccess,
} from './haptics';

beforeEach(() => {
  vi.clearAllMocks();
  native.value = false;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as any;
});

describe('haptics wrapper', () => {
  it('is a safe no-op on web', () => {
    hapticLightImpact();
    hapticSelection();
    hapticSuccess();
    hapticError();
    hapticForScore(90);
    expect(impact).not.toHaveBeenCalled();
    expect(selectionChanged).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
  });

  it('uses light impact, selection, and success/error notifications on native', () => {
    native.value = true;
    hapticLightImpact();
    hapticSelection();
    hapticSuccess();
    hapticError();
    hapticForScore(80);
    hapticForScore(20);
    expect(impact).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(selectionChanged).toHaveBeenCalledTimes(1);
    expect(notification.mock.calls.map((call) => call[0].type)).toEqual([
      'SUCCESS',
      'ERROR',
      'SUCCESS',
      'ERROR',
    ]);
  });

  it('respects prefers-reduced-motion', () => {
    native.value = true;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as any;
    hapticLightImpact();
    hapticSelection();
    hapticSuccess();
    expect(impact).not.toHaveBeenCalled();
    expect(selectionChanged).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
  });
});
