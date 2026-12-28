import { describe, expect, it } from 'vitest';
import { plecoSearchUrl, plecoWordUrl } from './pleco';

describe('pleco deep links', () => {
  it('builds a definition-screen URL with headword and pinyin', () => {
    expect(plecoWordUrl('苹果', 'píngguǒ')).toBe(
      'plecoapi://x-callback-url/df?hw=%E8%8B%B9%E6%9E%9C&py=p%C3%ADnggu%C7%92&sec=dict',
    );
    expect(plecoWordUrl('书', null)).toBe(
      'plecoapi://x-callback-url/df?hw=%E4%B9%A6&sec=dict',
    );
  });

  it('builds a search URL fallback', () => {
    expect(plecoSearchUrl('你好')).toBe(
      'plecoapi://x-callback-url/s?q=%E4%BD%A0%E5%A5%BD',
    );
  });
});
