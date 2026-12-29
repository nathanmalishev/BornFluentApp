package dev.bornfluent.app.audio;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.Test;

public class AudioQueueStateTest {

    private static AudioQueueState.Entry entry(String id, long startMs, long endMs, long gapAfterMs) {
        return new AudioQueueState.Entry(id, "https://example.test/" + id + ".mp3", startMs, endMs, gapAfterMs, id, "Artist", "Album", "");
    }

    private static List<AudioQueueState.Entry> threeEntries() {
        return new ArrayList<>(
            Arrays.asList(
                entry("a", 0, 1000, 0),
                entry("b", 1000, 3000, 500),
                entry("c", 5000, 8000, 0)
            )
        );
    }

    @Test
    public void setQueueClampsIndexAndRate() {
        AudioQueueState state = new AudioQueueState();
        state.setQueue(threeEntries(), 99, 1.5);
        assertEquals(2, state.getIndex());
        assertEquals("c", state.getCurrentEntry().id);
        assertEquals(1.5, state.getRate(), 0.0001);
        assertEquals(3, state.size());
        assertFalse(state.isEnded());

        state.setQueue(threeEntries(), -5, -1.0);
        assertEquals(0, state.getIndex());
        assertEquals(1.0, state.getRate(), 0.0001);

        state.setQueue(new ArrayList<AudioQueueState.Entry>(), 7, 1.0);
        assertEquals(0, state.size());
        assertEquals(0, state.getIndex());
        assertNull(state.getCurrentEntry());
        assertTrue(state.isEnded());
        assertFalse(state.hasNext());
        assertFalse(state.hasPrevious());
    }

    @Test
    public void nextAndPreviousRespectBoundsAndLastEntry() {
        AudioQueueState state = new AudioQueueState();
        state.setQueue(threeEntries(), 0, 1.0);
        assertFalse(state.hasPrevious());
        assertFalse(state.movePrevious());
        assertEquals(0, state.getIndex());

        assertTrue(state.hasNext());
        assertTrue(state.moveNext());
        assertEquals(1, state.getIndex());
        assertEquals("b", state.getCurrentEntry().id);

        assertTrue(state.moveNext());
        assertEquals(2, state.getIndex());
        assertFalse(state.hasNext());
        // Last entry cannot advance further; caller marks queue ended.
        assertFalse(state.moveNext());
        assertEquals(2, state.getIndex());
        state.setEnded(true);
        assertTrue(state.isEnded());

        assertTrue(state.movePrevious());
        assertEquals(1, state.getIndex());
        assertFalse(state.isEnded());
    }

    private static AudioQueueState.Entry groupedEntry(String id, String groupKey) {
        return new AudioQueueState.Entry(
            id, "https://example.test/" + id + ".mp3", 0, 1000, 0, id, "Artist", "Album", "", groupKey
        );
    }

    @Test
    public void nextAndPreviousGroupsSkipClipsOfSameSentence() {
        List<AudioQueueState.Entry> grouped = new ArrayList<>(
            Arrays.asList(
                groupedEntry("s1-zh", "s1"),
                groupedEntry("s1-en", "s1"),
                groupedEntry("s1-replay", "s1"),
                groupedEntry("s2-zh", "s2"),
                groupedEntry("s2-en", "s2")
            )
        );
        AudioQueueState state = new AudioQueueState();
        state.setQueue(grouped, 0, 1.0);

        assertEquals(3, state.nextGroupStart(0));
        assertEquals(3, state.nextGroupStart(1));
        assertEquals(3, state.nextGroupStart(2));
        assertEquals(-1, state.nextGroupStart(3));
        assertEquals(0, state.previousGroupStart(4));
        assertEquals(0, state.previousGroupStart(3));
        assertEquals(-1, state.previousGroupStart(0));
        assertEquals(-1, state.previousGroupStart(2));

        assertTrue(state.moveNextGroup());
        assertEquals(3, state.getIndex());
        assertEquals("s2-zh", state.getCurrentEntry().id);
        // No next group after the last group starts.
        assertTrue(state.moveNext()); // still supports sequential entry moves
        assertEquals(4, state.getIndex());

        assertTrue(state.movePreviousGroup());
        assertEquals(0, state.getIndex());
        assertEquals("s1-zh", state.getCurrentEntry().id);
        assertFalse(state.movePreviousGroup());
    }

    private static AudioQueueState.Entry storyEntry(String id, String groupKey, String storyKey) {
        return new AudioQueueState.Entry(
            id, "https://example.test/" + id + ".mp3", 0, 1000, 0, id, "Artist", "Album", "", groupKey, storyKey
        );
    }

    @Test
    public void nextAndPreviousStoriesSkipWholeStory() {
        List<AudioQueueState.Entry> entries = new ArrayList<>(
            Arrays.asList(
                storyEntry("s1-zh", "s1", "story1"),
                storyEntry("s1-en", "s1", "story1"),
                storyEntry("s2-zh", "s2", "story1"),
                storyEntry("t1-zh", "t1", "story2"),
                storyEntry("t1-en", "t1", "story2")
            )
        );
        AudioQueueState state = new AudioQueueState();
        state.setQueue(entries, 0, 1.0);

        assertEquals(3, state.nextStoryStart(0));
        assertEquals(3, state.nextStoryStart(2));
        assertEquals(-1, state.nextStoryStart(3));
        assertEquals(0, state.previousStoryStart(4));
        assertEquals(0, state.previousStoryStart(3));
        assertEquals(-1, state.previousStoryStart(2));

        assertTrue(state.moveNextStory());
        assertEquals(3, state.getIndex());
        assertEquals("t1-zh", state.getCurrentEntry().id);
        assertTrue(state.movePreviousStory());
        assertEquals(0, state.getIndex());
        assertEquals("s1-zh", state.getCurrentEntry().id);
        assertFalse(state.movePreviousStory());
    }

    @Test
    public void storyNavigationFallsBackToGroupsWithoutStoryKeys() {
        List<AudioQueueState.Entry> grouped = new ArrayList<>(
            Arrays.asList(
                groupedEntry("s1-zh", "s1"),
                groupedEntry("s1-en", "s1"),
                groupedEntry("s1-replay", "s1"),
                groupedEntry("s2-zh", "s2"),
                groupedEntry("s2-en", "s2")
            )
        );
        AudioQueueState state = new AudioQueueState();
        state.setQueue(grouped, 0, 1.0);
        assertTrue(state.moveNextStory());
        assertEquals(3, state.getIndex());
        assertTrue(state.movePreviousStory());
        assertEquals(0, state.getIndex());
    }

    @Test
    public void nextAndPreviousGroupsFallBackToAdjacentUngroupedEntries() {
        AudioQueueState state = new AudioQueueState();
        state.setQueue(threeEntries(), 0, 1.0);
        assertTrue(state.moveNextGroup());
        assertEquals(1, state.getIndex());
        assertTrue(state.moveNextGroup());
        assertEquals(2, state.getIndex());
        assertFalse(state.moveNextGroup());
        assertTrue(state.movePreviousGroup());
        assertEquals(1, state.getIndex());
        assertTrue(state.movePreviousGroup());
        assertEquals(0, state.getIndex());
        assertFalse(state.movePreviousGroup());
    }

    @Test
    public void previousFromSecondReturnsToFirst() {
        AudioQueueState state = new AudioQueueState();
        state.setQueue(threeEntries(), 1, 1.0);
        assertTrue(state.movePrevious());
        assertEquals(0, state.getIndex());
        assertEquals("a", state.getCurrentEntry().id);
        assertFalse(state.movePrevious());
    }

    @Test
    public void segmentBoundsAndDuration() {
        AudioQueueState.Entry explicit = entry("x", 2000, 5000, 0);
        assertEquals(2000, AudioQueueState.segmentStartMs(explicit));
        assertTrue(AudioQueueState.hasExplicitEnd(explicit));
        assertEquals(3000, AudioQueueState.durationMs(explicit, 9000));
        assertEquals(5000, AudioQueueState.segmentEndMs(explicit, 9000));

        AudioQueueState.Entry implicit = entry("y", 1000, 0, 0);
        assertFalse(AudioQueueState.hasExplicitEnd(implicit));
        assertEquals(1000, AudioQueueState.segmentStartMs(implicit));
        assertEquals(4000, AudioQueueState.durationMs(implicit, 5000));
        assertEquals(5000, AudioQueueState.segmentEndMs(implicit, 5000));

        // Implicit end with unknown/too-short file duration clamps at zero.
        assertEquals(0, AudioQueueState.durationMs(implicit, 0));
        assertEquals(0, AudioQueueState.durationMs(implicit, 500));
        assertEquals(1000, AudioQueueState.segmentEndMs(implicit, 0));

        // Negative start is clamped to zero; explicit end is still end > start.
        AudioQueueState.Entry negative = entry("z", -500, 1500, 0);
        assertEquals(0, AudioQueueState.segmentStartMs(negative));
        assertTrue(AudioQueueState.hasExplicitEnd(negative));
        assertEquals(2000, AudioQueueState.durationMs(negative, 9999));
    }

    @Test
    public void relativeAndAbsolutePositionConversions() {
        AudioQueueState.Entry explicit = entry("x", 2000, 5000, 0);
        assertEquals(0, AudioQueueState.relativePositionMs(explicit, 1000, 9000));
        assertEquals(0, AudioQueueState.relativePositionMs(explicit, 2000, 9000));
        assertEquals(1250, AudioQueueState.relativePositionMs(explicit, 3250, 9000));
        // Clamped to clip duration (3000ms).
        assertEquals(3000, AudioQueueState.relativePositionMs(explicit, 6500, 9000));
        assertEquals(3000, AudioQueueState.relativePositionMs(explicit, 5000, 9000));

        AudioQueueState.Entry implicit = entry("y", 1000, 0, 0);
        assertEquals(0, AudioQueueState.relativePositionMs(implicit, 500, 5000));
        assertEquals(2500, AudioQueueState.relativePositionMs(implicit, 3500, 5000));
        assertEquals(4000, AudioQueueState.relativePositionMs(implicit, 9000, 5000));

        // Absolute conversion clamps relative position to segment and adds start.
        assertEquals(2000, AudioQueueState.absolutePositionMs(explicit, -100, 9000));
        assertEquals(4000, AudioQueueState.absolutePositionMs(explicit, 2000, 9000));
        assertEquals(5000, AudioQueueState.absolutePositionMs(explicit, 9000, 9000));
        assertEquals(2500, AudioQueueState.absolutePositionMs(implicit, 1500, 5000));
        assertEquals(5000, AudioQueueState.absolutePositionMs(implicit, 9000, 5000));
    }

    @Test
    public void endDetection() {
        AudioQueueState.Entry explicit = entry("x", 2000, 5000, 0);
        assertFalse(AudioQueueState.isAtOrPastEnd(explicit, 4999, 9000));
        assertTrue(AudioQueueState.isAtOrPastEnd(explicit, 5000, 9000));
        assertTrue(AudioQueueState.isAtOrPastEnd(explicit, 6000, 9000));

        AudioQueueState.Entry implicit = entry("y", 1000, 0, 0);
        assertFalse(AudioQueueState.isAtOrPastEnd(implicit, 3000, 5000));
        assertTrue(AudioQueueState.isAtOrPastEnd(implicit, 5000, 5000));
        // Unknown file duration is never considered past the end by position.
        assertFalse(AudioQueueState.isAtOrPastEnd(implicit, 5000, 0));
    }

    @Test
    public void gapDecisions() {
        AudioQueueState.Entry withGap = entry("g", 0, 1000, 750);
        AudioQueueState.Entry noGap = entry("n", 0, 1000, 0);

        assertTrue(AudioQueueState.shouldEnterGap(withGap, true));
        assertFalse(AudioQueueState.shouldEnterGap(withGap, false));
        assertFalse(AudioQueueState.shouldEnterGap(noGap, true));
        assertFalse(AudioQueueState.shouldEnterGap(null, true));

        AudioQueueState state = new AudioQueueState();
        state.setQueue(Arrays.asList(withGap, noGap), 0, 1.0);
        assertEquals(750, state.getGapAfterCurrentMs());
        assertTrue(state.shouldEnterGap(true));
        assertFalse(state.shouldEnterGap(false));
        state.moveNext();
        assertEquals(0, state.getGapAfterCurrentMs());
        assertFalse(state.shouldEnterGap(true));
    }
}
