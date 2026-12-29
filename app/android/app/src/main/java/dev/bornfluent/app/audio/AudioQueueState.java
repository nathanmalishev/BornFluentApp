package dev.bornfluent.app.audio;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Pure Java queue / segment state logic for the native audio player.
 *
 * <p>This class intentionally has no Android dependencies so that navigation,
 * segment bounds, relative positions/durations and gap decisions can be unit
 * tested on the JVM.</p>
 */
public class AudioQueueState {

    /** A single queue entry (clip) as delivered by the JS audio engine. */
    public static final class Entry {
        public final String id;
        public final String url;
        public final long startMs;
        public final long endMs;
        public final long gapAfterMs;
        public final String title;
        public final String artist;
        public final String album;
        public final String artworkUrl;
        /** Navigation group shared by clips of one Car Mode sentence (zh/en/replay). */
        public final String groupKey;
        /** Navigation group shared by every clip of one story (including repeats). */
        public final String storyKey;

        public Entry(
            String id,
            String url,
            long startMs,
            long endMs,
            long gapAfterMs,
            String title,
            String artist,
            String album,
            String artworkUrl
        ) {
            this(id, url, startMs, endMs, gapAfterMs, title, artist, album, artworkUrl, "", "");
        }

        public Entry(
            String id,
            String url,
            long startMs,
            long endMs,
            long gapAfterMs,
            String title,
            String artist,
            String album,
            String artworkUrl,
            String groupKey
        ) {
            this(id, url, startMs, endMs, gapAfterMs, title, artist, album, artworkUrl, groupKey, "");
        }

        public Entry(
            String id,
            String url,
            long startMs,
            long endMs,
            long gapAfterMs,
            String title,
            String artist,
            String album,
            String artworkUrl,
            String groupKey,
            String storyKey
        ) {
            this.id = id == null ? "" : id;
            this.url = url == null ? "" : url;
            this.startMs = startMs;
            this.endMs = endMs;
            this.gapAfterMs = gapAfterMs;
            this.title = title == null ? "" : title;
            this.artist = artist == null || artist.isEmpty() ? "BornFluent" : artist;
            this.album = album == null || album.isEmpty() ? "BornFluent" : album;
            this.artworkUrl = artworkUrl == null ? "" : artworkUrl;
            this.groupKey = groupKey == null ? "" : groupKey;
            this.storyKey = storyKey == null ? "" : storyKey;
        }
    }

    /** Snapshot sent back to the JS engine and listeners. */
    public static final class Snapshot {
        public boolean playing;
        public boolean buffering;
        public int index;
        public long positionMs;
        public long durationMs;
        public long gapRemainingMs;
        public double rate;
        public int queueLength;
        public boolean ended;
    }

    private List<Entry> entries = new ArrayList<>();
    private int index = 0;
    private double rate = 1.0;
    private boolean ended = true;

    public void setQueue(List<Entry> entries, int startIndex, double rate) {
        this.entries = entries == null ? new ArrayList<Entry>() : new ArrayList<Entry>(entries);
        this.index = clampIndex(startIndex, this.entries.size());
        this.rate = rate > 0 ? rate : 1.0;
        this.ended = this.entries.isEmpty();
    }

    public static int clampIndex(int index, int size) {
        if (size <= 0) return 0;
        if (index < 0) return 0;
        if (index >= size) return size - 1;
        return index;
    }

    public int clampIndex(int index) {
        return clampIndex(index, entries.size());
    }

    public int size() {
        return entries.size();
    }

    public boolean isEmpty() {
        return entries.isEmpty();
    }

    public List<Entry> getEntries() {
        return Collections.unmodifiableList(entries);
    }

    public int getIndex() {
        return index;
    }

    public void setIndex(int index) {
        this.index = clampIndex(index, entries.size());
    }

    public Entry getCurrentEntry() {
        if (entries.isEmpty()) return null;
        return entries.get(clampIndex(index, entries.size()));
    }

    public Entry getEntry(int i) {
        if (i < 0 || i >= entries.size()) return null;
        return entries.get(i);
    }

    public boolean hasNext() {
        return index + 1 < entries.size();
    }

    public boolean hasPrevious() {
        return index > 0;
    }

    /** Move to the next entry if one exists. Returns true when index changed. */
    public boolean moveNext() {
        if (!hasNext()) return false;
        index++;
        ended = false;
        return true;
    }

    /** Move to the previous entry if one exists. Returns true when index changed. */
    public boolean movePrevious() {
        if (!hasPrevious()) return false;
        index--;
        ended = false;
        return true;
    }

    /**
     * Index of the first entry in the navigation group after `from` (or the
     * adjacent entry when group keys are absent). Returns -1 when at the end.
     */
    public int nextGroupStart(int from) {
        if (from < 0 || from + 1 >= entries.size()) return -1;
        String currentGroup = entries.get(from).groupKey;
        if (currentGroup == null || currentGroup.isEmpty()) return from + 1;
        int next = from + 1;
        while (next < entries.size() && currentGroup.equals(entries.get(next).groupKey)) {
            next++;
        }
        return next < entries.size() ? next : -1;
    }

    /**
     * Index of the first entry in the navigation group before `from` (or the
     * adjacent entry when group keys are absent). Returns -1 before the start.
     */
    public int previousGroupStart(int from) {
        if (from <= 0 || from >= entries.size()) return -1;
        String currentGroup = entries.get(from).groupKey;
        if (currentGroup == null || currentGroup.isEmpty()) return from - 1;
        int start = from;
        while (start > 0 && currentGroup.equals(entries.get(start - 1).groupKey)) {
            start--;
        }
        if (start == 0) return -1;
        int previous = start - 1;
        String previousGroup = entries.get(previous).groupKey;
        if (previousGroup != null && !previousGroup.isEmpty()) {
            while (previous > 0 && previousGroup.equals(entries.get(previous - 1).groupKey)) {
                previous--;
            }
        }
        return previous;
    }

    /** Jump to the start of the next navigation group. */
    public boolean moveNextGroup() {
        int next = nextGroupStart(index);
        if (next < 0) return false;
        index = next;
        ended = false;
        return true;
    }

    /** Jump to the start of the previous navigation group. */
    public boolean movePreviousGroup() {
        int previous = previousGroupStart(index);
        if (previous < 0) return false;
        index = previous;
        ended = false;
        return true;
    }

    /**
     * Index of the first entry of the next story (or falls back to sentence
     * group / adjacent entry when entries have no story key).
     */
    public int nextStoryStart(int from) {
        if (from < 0 || from + 1 >= entries.size()) return -1;
        String currentStory = entries.get(from).storyKey;
        if (currentStory == null || currentStory.isEmpty()) return nextGroupStart(from);
        int next = from + 1;
        while (next < entries.size() && currentStory.equals(entries.get(next).storyKey)) {
            next++;
        }
        return next < entries.size() ? next : -1;
    }

    /**
     * Index of the first entry of the previous story (or falls back to
     * sentence group / adjacent entry when entries have no story key).
     */
    public int previousStoryStart(int from) {
        if (from <= 0 || from >= entries.size()) return -1;
        String currentStory = entries.get(from).storyKey;
        if (currentStory == null || currentStory.isEmpty()) return previousGroupStart(from);
        int start = from;
        while (start > 0 && currentStory.equals(entries.get(start - 1).storyKey)) {
            start--;
        }
        if (start == 0) return -1;
        int previous = start - 1;
        String previousStory = entries.get(previous).storyKey;
        if (previousStory != null && !previousStory.isEmpty()) {
            while (previous > 0 && previousStory.equals(entries.get(previous - 1).storyKey)) {
                previous--;
            }
        }
        return previous;
    }

    /** Jump to the start of the next story (Car Mode next-story transport). */
    public boolean moveNextStory() {
        int next = nextStoryStart(index);
        if (next < 0) return false;
        index = next;
        ended = false;
        return true;
    }

    /** Jump to the start of the previous story. */
    public boolean movePreviousStory() {
        int previous = previousStoryStart(index);
        if (previous < 0) return false;
        index = previous;
        ended = false;
        return true;
    }

    public boolean isEnded() {
        return ended;
    }

    public void setEnded(boolean ended) {
        this.ended = ended;
    }

    public double getRate() {
        return rate;
    }

    public void setRate(double rate) {
        if (rate > 0) {
            this.rate = rate;
        }
    }

    public long getGapAfterCurrentMs() {
        Entry e = getCurrentEntry();
        return e == null ? 0 : Math.max(0, e.gapAfterMs);
    }

    /** Whether finishing the current entry should enter an inter-entry gap. */
    public boolean shouldEnterGap(boolean wasPlaying) {
        return shouldEnterGap(getCurrentEntry(), wasPlaying);
    }

    public static boolean shouldEnterGap(Entry entry, boolean wasPlaying) {
        return wasPlaying && entry != null && entry.gapAfterMs > 0;
    }

    /** Clip start offset in the source file, in ms. */
    public static long segmentStartMs(Entry entry) {
        if (entry == null) return 0;
        return Math.max(0, entry.startMs);
    }

    /** An explicit end exists when endMs is greater than startMs. */
    public static boolean hasExplicitEnd(Entry entry) {
        return entry != null && entry.endMs > entry.startMs;
    }

    /**
     * Clip duration in ms. If an explicit end is given it is endMs - startMs,
     * otherwise it is fileDurationMs - startMs clamped at zero.
     */
    public static long durationMs(Entry entry, long fileDurationMs) {
        if (entry == null) return 0;
        if (hasExplicitEnd(entry)) {
            return Math.max(0, entry.endMs - entry.startMs);
        }
        return Math.max(0, fileDurationMs - segmentStartMs(entry));
    }

    /**
     * Absolute end position (in source file ms) for an entry. With an explicit
     * end this is endMs; otherwise the file duration (never before startMs).
     */
    public static long segmentEndMs(Entry entry, long fileDurationMs) {
        if (entry == null) return 0;
        if (hasExplicitEnd(entry)) return entry.endMs;
        return Math.max(segmentStartMs(entry), fileDurationMs);
    }

    /**
     * Convert an absolute source position into a position relative to the
     * entry start, clamped to [0, duration] when duration is known.
     */
    public static long relativePositionMs(Entry entry, long absolutePositionMs, long fileDurationMs) {
        if (entry == null) return 0;
        long start = segmentStartMs(entry);
        long pos = Math.max(0, absolutePositionMs - start);
        long dur = durationMs(entry, fileDurationMs);
        return dur > 0 ? Math.min(pos, dur) : pos;
    }

    /**
     * Convert a position relative to the entry start into an absolute source
     * file position, clamped to the entry's duration when known.
     */
    public static long absolutePositionMs(Entry entry, long relativePositionMs, long fileDurationMs) {
        if (entry == null) return 0;
        long rel = Math.max(0, relativePositionMs);
        long dur = durationMs(entry, fileDurationMs);
        if (dur > 0) {
            rel = Math.min(rel, dur);
        }
        return segmentStartMs(entry) + rel;
    }

    /** Whether an absolute position has reached the end of this entry. */
    public static boolean isAtOrPastEnd(Entry entry, long absolutePositionMs, long fileDurationMs) {
        if (entry == null) return true;
        if (hasExplicitEnd(entry)) {
            return absolutePositionMs >= entry.endMs;
        }
        return fileDurationMs > 0 && absolutePositionMs >= fileDurationMs;
    }
}
