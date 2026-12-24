import type { Story } from '../../lib/types';

export const EXTERNAL_STORY_PREFIX = 'bf:external-story:';

/** Persist a fetched (non-catalog) story so ReaderPage can read it directly. */
export function storeExternalStory(story: Story): void {
  try {
    sessionStorage.setItem(`${EXTERNAL_STORY_PREFIX}${story.id}`, JSON.stringify(story));
  } catch {
    /* storage unavailable — Link state still carries the payload */
  }
}

export function readExternalStory(id: number): Story | null {
  try {
    const raw = sessionStorage.getItem(`${EXTERNAL_STORY_PREFIX}${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as Story;
  } catch {
    return null;
  }
}
