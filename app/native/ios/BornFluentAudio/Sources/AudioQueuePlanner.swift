import Foundation

/// A single entry in the native audio queue. Pure value type (no AVFoundation /
/// Capacitor dependencies) so the navigation and timing rules can be unit tested
/// with a plain `swiftc` executable.
public struct AudioQueueEntry: Equatable {
    public let id: String
    public let url: String
    public let startMs: Double
    public let endMs: Double
    public let gapAfterMs: Double
    public let title: String
    public let artist: String
    public let album: String
    public let artworkUrl: String
    /// Navigation group shared by clips of one Car Mode sentence (zh/en/replay).
    public let groupKey: String
    /// Navigation group shared by every clip of one story (including repeats).
    public let storyKey: String

    public init(
        id: String = "",
        url: String = "",
        startMs: Double = 0,
        endMs: Double = 0,
        gapAfterMs: Double = 0,
        title: String = "",
        artist: String = "",
        album: String = "",
        artworkUrl: String = "",
        groupKey: String = "",
        storyKey: String = ""
    ) {
        self.id = id
        self.url = url
        self.startMs = startMs.isFinite ? max(0, startMs) : 0
        self.endMs = endMs.isFinite ? max(0, endMs) : 0
        self.gapAfterMs = gapAfterMs.isFinite ? max(0, gapAfterMs) : 0
        self.title = title
        self.artist = artist
        self.album = album
        self.artworkUrl = artworkUrl
        self.groupKey = groupKey
        self.storyKey = storyKey
    }
}

/// Snapshot emitted to JS and returned from every plugin method.
public struct QueueSnapshot: Equatable {
    public let playing: Bool
    public let buffering: Bool
    public let index: Int
    public let positionMs: Double
    public let durationMs: Double
    public let gapRemainingMs: Double
    public let rate: Double
    public let queueLength: Int
    public let ended: Bool

    public init(
        playing: Bool,
        buffering: Bool,
        index: Int,
        positionMs: Double,
        durationMs: Double,
        gapRemainingMs: Double = 0,
        rate: Double,
        queueLength: Int,
        ended: Bool
    ) {
        self.playing = playing
        self.buffering = buffering
        self.index = index
        self.positionMs = positionMs
        self.durationMs = durationMs
        self.gapRemainingMs = gapRemainingMs
        self.rate = rate
        self.queueLength = queueLength
        self.ended = ended
    }

    public var dictionary: [String: Any] {
        return [
            "playing": playing,
            "buffering": buffering,
            "index": index,
            "positionMs": positionMs,
            "durationMs": durationMs,
            "gapRemainingMs": gapRemainingMs,
            "rate": rate,
            "queueLength": queueLength,
            "ended": ended
        ]
    }
}

/// What should happen after the current entry reaches its end.
public enum QueueEntryFinishAction: Equatable {
    /// Playback was not active; stay on the current entry.
    case stay
    /// Wait for the requested gap, then advance.
    case startGap(ms: Double)
    /// Advance to `index` (and auto-play if requested).
    case advance(index: Int, autoPlay: Bool)
    /// No more entries: the queue is finished.
    case finishQueue
}

/// Pure queue navigation / timing rules shared with the plugin and tests.
public enum AudioQueuePlanner {

    // MARK: - Parsing

    public static func parseEntries(json: String) -> [AudioQueueEntry] {
        guard let data = json.data(using: .utf8),
              let raw = try? JSONSerialization.jsonObject(with: data, options: []),
              let array = raw as? [[String: Any]] else {
            return []
        }
        return array.map { parseEntry($0) }
    }

    public static func parseEntry(_ dict: [String: Any]) -> AudioQueueEntry {
        let id = stringValue(dict["id"])
        let url = stringValue(dict["url"])
        let startMs = doubleValue(dict["startMs"], default: 0)
        let endMs = doubleValue(dict["endMs"], default: 0)
        let gapAfterMs = doubleValue(dict["gapAfterMs"], default: 0)
        let title = stringValue(dict["title"])
        let artist = stringValue(dict["artist"])
        let album = stringValue(dict["album"])
        let artworkUrl = stringValue(dict["artworkUrl"])
        let groupKey = stringValue(dict["groupKey"])
        let storyKey = stringValue(dict["storyKey"])
        return AudioQueueEntry(
            id: id,
            url: url,
            startMs: startMs,
            endMs: endMs,
            gapAfterMs: gapAfterMs,
            title: title,
            artist: artist,
            album: album,
            artworkUrl: artworkUrl,
            groupKey: groupKey,
            storyKey: storyKey
        )
    }

    private static func stringValue(_ value: Any?) -> String {
        if let s = value as? String { return s }
        if let n = value as? NSNumber { return n.stringValue }
        return ""
    }

    private static func doubleValue(_ value: Any?, default defaultValue: Double) -> Double {
        if let n = value as? NSNumber { return n.doubleValue }
        if let d = value as? Double { return d }
        if let s = value as? String, let d = Double(s) { return d }
        return defaultValue
    }

    // MARK: - Index / navigation

    public static func clampedIndex(_ index: Int, count: Int) -> Int {
        guard count > 0 else { return 0 }
        return max(0, min(index, count - 1))
    }

    /// Index to use when `play()` is called after the queue has ended:
    /// restart the current entry (or 0 for an empty queue).
    public static func restartIndex(currentIndex: Int, count: Int) -> Int {
        return clampedIndex(currentIndex, count: count)
    }

    public static func nextIndex(after index: Int, count: Int) -> Int? {
        guard count > 0, index >= 0 else { return nil }
        let next = index + 1
        return next < count ? next : nil
    }

    public static func previousIndex(before index: Int, count: Int) -> Int? {
        guard count > 0, index > 0, index <= count else { return nil }
        return index - 1
    }

    /// Entry to play for a user-initiated "next" within a sentence group.
    /// Skips the rest of the current navigation group instead of stepping
    /// through individual clips. Falls back to the adjacent entry when entries
    /// have no group key (e.g. the chapter queue used by the reader).
    public static func nextGroupStartIndex(after index: Int, entries: [AudioQueueEntry]) -> Int? {
        guard index >= 0, index < entries.count, index + 1 < entries.count else { return nil }
        let currentGroup = entries[index].groupKey
        if currentGroup.isEmpty { return index + 1 }
        var next = index + 1
        while next < entries.count && entries[next].groupKey == currentGroup {
            next += 1
        }
        return next < entries.count ? next : nil
    }

    /// Entry to play for a user-initiated "next story". Skips every remaining
    /// clip/repeat of the current story; falls back to sentence groups or the
    /// adjacent entry when entries have no story key.
    public static func nextStoryStartIndex(after index: Int, entries: [AudioQueueEntry]) -> Int? {
        guard index >= 0, index < entries.count, index + 1 < entries.count else { return nil }
        let currentStory = entries[index].storyKey
        if currentStory.isEmpty { return nextGroupStartIndex(after: index, entries: entries) }
        var next = index + 1
        while next < entries.count && entries[next].storyKey == currentStory {
            next += 1
        }
        return next < entries.count ? next : nil
    }

    /// Entry to play for a user-initiated "previous story". Goes to the first
    /// clip of the previous story (falling back to sentence groups/adjacent).
    public static func previousStoryStartIndex(before index: Int, entries: [AudioQueueEntry]) -> Int? {
        guard index > 0, index < entries.count else { return nil }
        let currentStory = entries[index].storyKey
        if currentStory.isEmpty { return previousGroupStartIndex(before: index, entries: entries) }
        var start = index
        while start > 0 && entries[start - 1].storyKey == currentStory {
            start -= 1
        }
        if start == 0 { return nil }
        var previous = start - 1
        let previousStory = entries[previous].storyKey
        if !previousStory.isEmpty {
            while previous > 0 && entries[previous - 1].storyKey == previousStory {
                previous -= 1
            }
        }
        return previous
    }

    /// Entry to play for a user-initiated "previous". Goes to the first clip of
    /// the previous navigation group (or adjacent entry without groups).
    public static func previousGroupStartIndex(before index: Int, entries: [AudioQueueEntry]) -> Int? {
        guard index > 0, index < entries.count else { return nil }
        let currentGroup = entries[index].groupKey
        if currentGroup.isEmpty { return index - 1 }
        var start = index
        while start > 0 && entries[start - 1].groupKey == currentGroup {
            start -= 1
        }
        if start == 0 { return nil }
        var previous = start - 1
        let previousGroup = entries[previous].groupKey
        if !previousGroup.isEmpty {
            while previous > 0 && entries[previous - 1].groupKey == previousGroup {
                previous -= 1
            }
        }
        return previous
    }

    // MARK: - Timing / segment bounds

    public static func sanitizedRate(_ rate: Double) -> Double {
        guard rate.isFinite, rate > 0 else { return 1 }
        return rate
    }

    /// Clip duration: (endMs - startMs) when endMs > startMs, otherwise the
    /// asset duration minus startMs (clamped to >= 0).
    public static func durationMs(for entry: AudioQueueEntry, assetDurationMs: Double) -> Double {
        if entry.endMs > entry.startMs {
            return max(0, entry.endMs - entry.startMs)
        }
        let asset = assetDurationMs.isFinite ? max(0, assetDurationMs) : 0
        return max(0, asset - entry.startMs)
    }

    /// Clamp a seek position (relative to the clip start) to the clip duration.
    /// When the duration is not known yet (0), only clamp to >= 0.
    public static func clampedRelativePositionMs(_ positionMs: Double, durationMs: Double) -> Double {
        let pos = positionMs.isFinite ? positionMs : 0
        if durationMs.isFinite && durationMs > 0 {
            return max(0, min(pos, durationMs))
        }
        return max(0, pos)
    }

    /// Position relative to the current entry's start, clamped to its duration.
    public static func relativePositionMs(
        absoluteMs: Double,
        entry: AudioQueueEntry,
        durationMs: Double
    ) -> Double {
        let abs = absoluteMs.isFinite ? absoluteMs : 0
        let rel = abs - entry.startMs
        let dur = durationMs.isFinite ? max(0, durationMs) : 0
        return max(0, min(rel, dur))
    }

    /// Absolute asset position for a clip-relative position.
    public static func absolutePositionMs(
        relativeMs: Double,
        entry: AudioQueueEntry,
        durationMs: Double
    ) -> Double {
        let rel = clampedRelativePositionMs(relativeMs, durationMs: durationMs)
        return entry.startMs + rel
    }

    // MARK: - Gap / finish decisions

    public static func shouldStartGap(gapAfterMs: Double, wasPlaying: Bool) -> Bool {
        return wasPlaying && gapAfterMs.isFinite && gapAfterMs > 0
    }

    public static func entryFinishedAction(
        index: Int,
        count: Int,
        gapAfterMs: Double,
        wasPlaying: Bool
    ) -> QueueEntryFinishAction {
        guard wasPlaying else { return .stay }
        if shouldStartGap(gapAfterMs: gapAfterMs, wasPlaying: wasPlaying) {
            return .startGap(ms: gapAfterMs)
        }
        if let next = nextIndex(after: index, count: count) {
            return .advance(index: next, autoPlay: true)
        }
        return .finishQueue
    }
}
