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

  it('matches the reference Spanish NumberAudio vectors with the es seed prefix', () => {
    expect(numberAudioKey('uno', 'es')).toBe(
      'es/seed/audio/numbers/e237a9019e44983486ff210fcc126175.mp3',
    );
    expect(numberAudioKey('uno', 'es')).toMatch(/^es\/seed\/audio\/numbers\//);
    expect(numberAudioKey('uno', 'es')).not.toBe(numberAudioKey('uno'));

    const esKey = numberAudioKey('ciento cinco', 'es');
    expect(esKey).toMatch(/^es\/seed\/audio\/numbers\/[0-9a-f]{32}\.mp3$/);
    expect(numberAudioKey('ciento cinco', 'es')).toBe(
      numberAudioKey('ciento cinco', 'spanish'),
    );
    expect(esKey).not.toBe(numberAudioKey('ciento cinco'));
  });

  it('matches the reference French NumberAudio vectors with the fr seed prefix', () => {
    expect(numberAudioKey('un', 'fr')).toBe(
      'fr/seed/audio/numbers/365683ddc9574180894555e608c29d0d.mp3',
    );
    expect(numberAudioKey('cent cinq', 'fr')).toBe(
      'fr/seed/audio/numbers/c077eb0ba39b523606567945386a8e0c.mp3',
    );
    expect(numberAudioKey('un', 'fr')).toBe(numberAudioKey('un', 'french'));
    expect(numberAudioKey('un', 'fr')).not.toBe(numberAudioKey('un', 'es'));
    expect(numberAudioKey('un', 'fr-FR-DeniseNeural')).toBe(
      'fr/seed/audio/numbers/365683ddc9574180894555e608c29d0d.mp3',
    );
  });

  it('supports legacy explicit voice arguments and Spanish URLs', () => {
    expect(numberAudioKey('一百零五', 'zh-CN-XiaoxiaoNeural')).toBe(numberAudioKey('一百零五'));
    expect(numberAudioKey('uno', 'es-ES-ElviraNeural')).toBe(
      'es/seed/audio/numbers/e237a9019e44983486ff210fcc126175.mp3',
    );
    setApiBaseUrl('http://api.test');
    expect(numberAudioUrl('uno', 'es')).toBe(
      'http://api.test/api/v1/media/es/seed/audio/numbers/e237a9019e44983486ff210fcc126175.mp3',
    );
  });
});
