import { describe, expect, it } from 'vitest';
import { setApiBaseUrl } from './api';
import { numberAudioKey, numberAudioUrl } from './numberAudio';

describe('number audio keys', () => {
  it('matches the reference NumberAudio.key/1 vectors', () => {
    expect(numberAudioKey('四十六')).toBe(
      'seed/audio/numbers/a7f2f24462207da9fa2411c889e3dec0.mp3',
    );
    expect(numberAudioKey('一百零五')).toBe(
      'seed/audio/numbers/1ac7a6e2a16b031bc59a7a1a133ab501.mp3',
    );
    expect(numberAudioKey('一千二')).toBe(
      'seed/audio/numbers/2c8328a560b9fdc1771e60ca116432ed.mp3',
    );
    expect(numberAudioKey('七万三千二百一十')).toBe(
      'seed/audio/numbers/3b06cdb877c4045e493f63a6a32f5fb2.mp3',
    );
  });

  it('uses the media endpoint for playback URLs', () => {
    setApiBaseUrl('http://api.test');
    expect(numberAudioUrl('一百零五')).toBe(
      'http://api.test/api/v1/media/seed/audio/numbers/1ac7a6e2a16b031bc59a7a1a133ab501.mp3',
    );
  });

  it('rejects empty text', () => {
    expect(() => numberAudioKey('   ')).toThrow();
  });
});
