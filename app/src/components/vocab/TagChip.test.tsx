import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { TagChip, tagChipClass } from './TagChip';

describe('TagChip', () => {
  it('matches the backend 8-tone palette keyed by rem(id, 8)', () => {
    const tones = Array.from({ length: 8 }, (_, id) => tagChipClass(id));
    expect(new Set(tones).size).toBe(8);
    expect(tagChipClass(8)).toBe(tagChipClass(0));
    expect(tagChipClass(10)).toBe(tagChipClass(2));
    expect(tagChipClass(-1)).toBe(tagChipClass(0));
    expect(tagChipClass({ id: 5 })).toBe(tagChipClass(5));
  });

  it('renders icon, truncated name, optional count and id', () => {
    const { container } = render(
      <TagChip tag={{ id: 2, name: 'Class 5' }} id="chip-2" count={3} />,
    );
    const chip = container.querySelector('#chip-2')!;
    expect(chip.textContent).toContain('Class 5');
    expect(chip.textContent).toContain('3');
    expect(chip.querySelector('[data-icon="hero-tag"]')).not.toBeNull();
    expect(chip.querySelector('span.truncate')?.className).toContain('max-w-[10rem]');
    expect(chip.className).toContain(tagChipClass(2));

    const { container: noIcon } = render(
      <TagChip tag={{ id: 4, name: 'No icon' }} showIcon={false} />,
    );
    expect(noIcon.querySelector('[data-icon]')).toBeNull();
  });
});
