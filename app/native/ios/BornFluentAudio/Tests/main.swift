import Foundation

var failures = 0
var checks = 0

func check(_ condition: Bool, _ message: String, file: StaticString = #file, line: UInt = #line) {
    checks += 1
    if !condition {
        failures += 1
        print("FAIL: \(message) (line \(line))")
    }
}

func checkEqual<T: Equatable>(_ actual: T, _ expected: T, _ message: String, line: UInt = #line) {
    checks += 1
    if actual != expected {
        failures += 1
        print("FAIL: \(message): expected \(expected), got \(actual) (line \(line))")
    }
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------
let json = """
[
  {"id":"a","url":"file:///tmp/a.mp3","startMs":1000,"endMs":5000,"gapAfterMs":1500,"title":"One","artist":"Ann","album":"Alb","artworkUrl":"https://x/a.jpg"},
  {"id":"b","url":"https://example.com/b.mp3","startMs":0,"endMs":0,"gapAfterMs":0,"title":"Two","artist":"","album":"","artworkUrl":""}
]
"""
let entries = AudioQueuePlanner.parseEntries(json: json)
checkEqual(entries.count, 2, "parses two entries")
checkEqual(entries[0].id, "a", "entry id")
checkEqual(entries[0].url, "file:///tmp/a.mp3", "entry url")
checkEqual(entries[0].startMs, 1000, "startMs")
checkEqual(entries[0].endMs, 5000, "endMs")
checkEqual(entries[0].gapAfterMs, 1500, "gapAfterMs")
checkEqual(entries[0].title, "One", "title")
checkEqual(entries[0].artworkUrl, "https://x/a.jpg", "artworkUrl")
checkEqual(entries[1].url, "https://example.com/b.mp3", "remote url")
check(AudioQueuePlanner.parseEntries(json: "not json").isEmpty, "invalid json -> empty")
check(AudioQueuePlanner.parseEntries(json: "[]").isEmpty, "empty array -> empty")

// Defaults when fields are missing / negative
let defaults = AudioQueuePlanner.parseEntry(["url": "file:///x.mp3", "startMs": -50, "gapAfterMs": -5])
checkEqual(defaults.startMs, 0, "negative startMs clamped")
checkEqual(defaults.gapAfterMs, 0, "negative gapAfterMs clamped")
checkEqual(defaults.title, "", "missing title defaults empty")

// ---------------------------------------------------------------------------
// Clamping / navigation
// ---------------------------------------------------------------------------
checkEqual(AudioQueuePlanner.clampedIndex(-3, count: 3), 0, "clamp negative index")
checkEqual(AudioQueuePlanner.clampedIndex(9, count: 3), 2, "clamp high index")
checkEqual(AudioQueuePlanner.clampedIndex(1, count: 3), 1, "clamp in range")
checkEqual(AudioQueuePlanner.clampedIndex(4, count: 0), 0, "clamp empty count")
checkEqual(AudioQueuePlanner.restartIndex(currentIndex: 2, count: 3), 2, "restart current")
checkEqual(AudioQueuePlanner.restartIndex(currentIndex: 7, count: 3), 2, "restart clamps")
checkEqual(AudioQueuePlanner.restartIndex(currentIndex: 2, count: 0), 0, "restart empty")

checkEqual(AudioQueuePlanner.nextIndex(after: 0, count: 3), 1, "next from 0")
checkEqual(AudioQueuePlanner.nextIndex(after: 1, count: 3), 2, "next from 1")
check(AudioQueuePlanner.nextIndex(after: 2, count: 3) == nil, "no next at end")
check(AudioQueuePlanner.nextIndex(after: -1, count: 3) == nil, "no next from negative")
check(AudioQueuePlanner.nextIndex(after: 0, count: 0) == nil, "no next in empty queue")

check(AudioQueuePlanner.previousIndex(before: 0, count: 3) == nil, "no previous at 0")
checkEqual(AudioQueuePlanner.previousIndex(before: 1, count: 3), 0, "previous from 1")
checkEqual(AudioQueuePlanner.previousIndex(before: 2, count: 3), 1, "previous from 2")
check(AudioQueuePlanner.previousIndex(before: 0, count: 0) == nil, "no previous in empty queue")

// ---------------------------------------------------------------------------
// Car Mode group navigation (lock-screen / headset next & previous)
// ---------------------------------------------------------------------------
let groupedJSON = """
[
  {"id":"s1-zh","url":"file:///s1-zh.mp3","groupKey":"s1"},
  {"id":"s1-en","url":"file:///s1-en.mp3","groupKey":"s1"},
  {"id":"s1-replay","url":"file:///s1-replay.mp3","groupKey":"s1"},
  {"id":"s2-zh","url":"file:///s2-zh.mp3","groupKey":"s2"},
  {"id":"s2-en","url":"file:///s2-en.mp3","groupKey":"s2"}
]
"""
let grouped = AudioQueuePlanner.parseEntries(json: groupedJSON)
checkEqual(grouped[0].groupKey, "s1", "parses groupKey")
checkEqual(AudioQueuePlanner.nextGroupStartIndex(after: 0, entries: grouped), 3, "next from first clip jumps to next sentence")
checkEqual(AudioQueuePlanner.nextGroupStartIndex(after: 1, entries: grouped), 3, "next from English clip jumps to next sentence")
checkEqual(AudioQueuePlanner.nextGroupStartIndex(after: 2, entries: grouped), 3, "next from replay jumps to next sentence")
check(AudioQueuePlanner.nextGroupStartIndex(after: 3, entries: grouped) == nil, "next skips rest of final group -> nil")
checkEqual(AudioQueuePlanner.previousGroupStartIndex(before: 4, entries: grouped), 0, "previous from mid-group jumps to previous sentence start")
checkEqual(AudioQueuePlanner.previousGroupStartIndex(before: 3, entries: grouped), 0, "previous from sentence start jumps to previous sentence start")
check(AudioQueuePlanner.previousGroupStartIndex(before: 0, entries: grouped) == nil, "no previous before first group")
check(AudioQueuePlanner.previousGroupStartIndex(before: 2, entries: grouped) == nil, "no previous inside first group")

// Story-level navigation (Car Mode car transport next/back).
let storyJSON = """
[
  {"id":"s1-zh","url":"file:///s1-zh.mp3","groupKey":"s1","storyKey":"story1"},
  {"id":"s1-en","url":"file:///s1-en.mp3","groupKey":"s1","storyKey":"story1"},
  {"id":"s2-zh","url":"file:///s2-zh.mp3","groupKey":"s2","storyKey":"story1"},
  {"id":"t1-zh","url":"file:///t1-zh.mp3","groupKey":"t1","storyKey":"story2"},
  {"id":"t1-en","url":"file:///t1-en.mp3","groupKey":"t1","storyKey":"story2"}
]
"""
let storyEntries = AudioQueuePlanner.parseEntries(json: storyJSON)
checkEqual(storyEntries[0].storyKey, "story1", "parses storyKey")
checkEqual(AudioQueuePlanner.nextStoryStartIndex(after: 0, entries: storyEntries), 3, "next story from first clip")
checkEqual(AudioQueuePlanner.nextStoryStartIndex(after: 2, entries: storyEntries), 3, "next story skips rest of story")
check(AudioQueuePlanner.nextStoryStartIndex(after: 3, entries: storyEntries) == nil, "no next story after last")
checkEqual(AudioQueuePlanner.previousStoryStartIndex(before: 4, entries: storyEntries), 0, "previous story from mid-group")
checkEqual(AudioQueuePlanner.previousStoryStartIndex(before: 3, entries: storyEntries), 0, "previous story from story start")
check(AudioQueuePlanner.previousStoryStartIndex(before: 2, entries: storyEntries) == nil, "no previous story inside first story")
// Queue with group keys but no story keys falls back to sentence groups.
checkEqual(AudioQueuePlanner.nextStoryStartIndex(after: 0, entries: grouped), 3, "story next falls back to sentence group")
checkEqual(AudioQueuePlanner.previousStoryStartIndex(before: 4, entries: grouped), 0, "story previous falls back to sentence group")

// Without group keys entries advance one by one (reader chapter queue).
checkEqual(AudioQueuePlanner.nextGroupStartIndex(after: 0, entries: entries), 1, "ungrouped next falls back to adjacent entry")
checkEqual(AudioQueuePlanner.previousGroupStartIndex(before: 1, entries: entries), 0, "ungrouped previous falls back to adjacent entry")
check(AudioQueuePlanner.nextGroupStartIndex(after: 1, entries: entries) == nil, "ungrouped next at end -> nil")
check(AudioQueuePlanner.previousGroupStartIndex(before: 0, entries: entries) == nil, "ungrouped previous at start -> nil")

// ---------------------------------------------------------------------------
// Segment bounds / duration / positions
// ---------------------------------------------------------------------------
let segEntry = AudioQueueEntry(url: "file:///a.mp3", startMs: 2000, endMs: 6500)
checkEqual(AudioQueuePlanner.durationMs(for: segEntry, assetDurationMs: 20000), 4500, "explicit segment duration")

let openEntry = AudioQueueEntry(url: "file:///b.mp3", startMs: 3000, endMs: 0)
checkEqual(AudioQueuePlanner.durationMs(for: openEntry, assetDurationMs: 12000), 9000, "duration from asset minus start")
checkEqual(AudioQueuePlanner.durationMs(for: openEntry, assetDurationMs: 1000), 0, "duration never negative")
checkEqual(AudioQueuePlanner.durationMs(for: openEntry, assetDurationMs: .nan), 0, "nan asset duration -> 0")

let invalidEndEntry = AudioQueueEntry(url: "file:///c.mp3", startMs: 4000, endMs: 4000)
checkEqual(AudioQueuePlanner.durationMs(for: invalidEndEntry, assetDurationMs: 10000), 6000, "endMs == startMs falls back to asset")
let endBeforeStart = AudioQueueEntry(url: "file:///c.mp3", startMs: 4000, endMs: 1000)
checkEqual(AudioQueuePlanner.durationMs(for: endBeforeStart, assetDurationMs: 10000), 6000, "endMs < startMs falls back to asset")

// Relative position (0 at entry start, clamped to duration)
checkEqual(AudioQueuePlanner.relativePositionMs(absoluteMs: 2000, entry: segEntry, durationMs: 4500), 0, "relative pos at start")
checkEqual(AudioQueuePlanner.relativePositionMs(absoluteMs: 3500, entry: segEntry, durationMs: 4500), 1500, "relative pos mid")
checkEqual(AudioQueuePlanner.relativePositionMs(absoluteMs: 6500, entry: segEntry, durationMs: 4500), 4500, "relative pos at end")
checkEqual(AudioQueuePlanner.relativePositionMs(absoluteMs: 9000, entry: segEntry, durationMs: 4500), 4500, "relative pos clamps to duration")
checkEqual(AudioQueuePlanner.relativePositionMs(absoluteMs: 1000, entry: segEntry, durationMs: 4500), 0, "relative pos before start clamps to 0")

// Seek clamping
checkEqual(AudioQueuePlanner.clampedRelativePositionMs(-100, durationMs: 4500), 0, "seek clamp negative")
checkEqual(AudioQueuePlanner.clampedRelativePositionMs(2000, durationMs: 4500), 2000, "seek clamp in range")
checkEqual(AudioQueuePlanner.clampedRelativePositionMs(9999, durationMs: 4500), 4500, "seek clamp above duration")
checkEqual(AudioQueuePlanner.clampedRelativePositionMs(9999, durationMs: 0), 9999, "seek with unknown duration only clamps negative")
checkEqual(AudioQueuePlanner.clampedRelativePositionMs(-5, durationMs: 0), 0, "seek unknown duration clamps negative")

// Absolute = startMs + relative
checkEqual(AudioQueuePlanner.absolutePositionMs(relativeMs: 0, entry: segEntry, durationMs: 4500), 2000, "absolute at start")
checkEqual(AudioQueuePlanner.absolutePositionMs(relativeMs: 1500, entry: segEntry, durationMs: 4500), 3500, "absolute mid")
checkEqual(AudioQueuePlanner.absolutePositionMs(relativeMs: 9999, entry: segEntry, durationMs: 4500), 6500, "absolute clamps to segment end")
checkEqual(AudioQueuePlanner.absolutePositionMs(relativeMs: -10, entry: segEntry, durationMs: 4500), 2000, "absolute clamps negative")

// Rate sanitizing
checkEqual(AudioQueuePlanner.sanitizedRate(1.5), 1.5, "valid rate kept")
checkEqual(AudioQueuePlanner.sanitizedRate(0), 1, "zero rate -> 1")
checkEqual(AudioQueuePlanner.sanitizedRate(-2), 1, "negative rate -> 1")
checkEqual(AudioQueuePlanner.sanitizedRate(.nan), 1, "nan rate -> 1")

// ---------------------------------------------------------------------------
// Gap / finish decisions
// ---------------------------------------------------------------------------
check(AudioQueuePlanner.shouldStartGap(gapAfterMs: 1500, wasPlaying: true), "gap starts while playing")
check(!AudioQueuePlanner.shouldStartGap(gapAfterMs: 0, wasPlaying: true), "zero gap does not start gap")
check(!AudioQueuePlanner.shouldStartGap(gapAfterMs: 1500, wasPlaying: false), "gap does not start when paused")

checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 0, count: 3, gapAfterMs: 1200, wasPlaying: true),
    .startGap(ms: 1200),
    "gap after entry"
)
checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 0, count: 3, gapAfterMs: 0, wasPlaying: true),
    .advance(index: 1, autoPlay: true),
    "advance to next without gap"
)
checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 2, count: 3, gapAfterMs: 0, wasPlaying: true),
    .finishQueue,
    "finish after last entry"
)
checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 2, count: 3, gapAfterMs: 500, wasPlaying: true),
    .startGap(ms: 500),
    "gap on last entry still waits then finishes"
)
checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 0, count: 3, gapAfterMs: 1200, wasPlaying: false),
    .stay,
    "paused finish stays on entry"
)
checkEqual(
    AudioQueuePlanner.entryFinishedAction(index: 5, count: 0, gapAfterMs: 0, wasPlaying: true),
    .finishQueue,
    "empty queue finishes"
)

// ---------------------------------------------------------------------------
// Snapshot dictionary shape
// ---------------------------------------------------------------------------
let snap = QueueSnapshot(
    playing: true,
    buffering: false,
    index: 1,
    positionMs: 1500,
    durationMs: 4500,
    rate: 1.25,
    queueLength: 3,
    ended: false
)
let dict = snap.dictionary
checkEqual(dict["playing"] as? Bool, true, "snapshot playing key")
checkEqual(dict["buffering"] as? Bool, false, "snapshot buffering key")
checkEqual(dict["index"] as? Int, 1, "snapshot index key")
checkEqual(dict["positionMs"] as? Double, 1500, "snapshot positionMs key")
checkEqual(dict["durationMs"] as? Double, 4500, "snapshot durationMs key")
checkEqual(dict["gapRemainingMs"] as? Double, 0, "snapshot gapRemainingMs key")
checkEqual(dict["rate"] as? Double, 1.25, "snapshot rate key")
checkEqual(dict["queueLength"] as? Int, 3, "snapshot queueLength key")
checkEqual(dict["ended"] as? Bool, false, "snapshot ended key")

if failures > 0 {
    print("\(failures) of \(checks) checks FAILED")
    exit(1)
} else {
    print("All \(checks) checks passed")
    exit(0)
}
