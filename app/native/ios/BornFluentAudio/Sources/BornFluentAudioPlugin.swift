import Foundation
import AVFoundation
import MediaPlayer
import UIKit
import Capacitor

/// Native iOS background audio queue plugin for BornFluent.
///
/// Mirrors the JS `NativeAudioEngine` interface (see app/src/lib/audio/engine.ts).
/// A single AVPlayer plays a queue of clip entries. Inter-entry gaps are kept
/// alive in the background with a looping silent AVAudioPlayer while the audio
/// session is active. Lock-screen metadata and remote controls are wired through
/// MediaPlayer.
private final class SpeechWriteState {
    var file: AVAudioFile?
    var failed = false
}

@objc(BornFluentAudioPlugin)
public class BornFluentAudioPlugin: CAPPlugin, CAPBridgedPlugin {

    public let identifier = "BornFluentAudioPlugin"
    public let jsName = "BornFluentAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "loadQueue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "next", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "previous", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "synthesizeSpeech", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getScreenshotUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "excludeMediaFromBackup", returnType: CAPPluginReturnPromise)
    ]

    /// Screenshot-harness helper: returns the launch URL passed via the
    /// BF_SCREENSHOT_URL environment variable (screenshot builds only).
    @objc func getScreenshotUrl(_ call: CAPPluginCall) {
        let url = ProcessInfo.processInfo.environment["BF_SCREENSHOT_URL"] ?? ""
        call.resolve(["url": url])
    }

    /// Marks the app-private media cache/packs directory as excluded from
    /// iCloud/iTunes backup (re-downloadable offline audio).
    @objc func excludeMediaFromBackup(_ call: CAPPluginCall) {
        let fm = FileManager.default
        guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else {
            call.resolve(["excluded": false])
            return
        }
        let mediaDir = docs.appendingPathComponent("media", isDirectory: true)
        do {
            if !fm.fileExists(atPath: mediaDir.path) {
                try fm.createDirectory(at: mediaDir, withIntermediateDirectories: true)
            }
            var url = mediaDir
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try url.setResourceValues(values)
            call.resolve(["excluded": true])
        } catch {
            call.reject("Failed to exclude media from backup", nil, error)
        }
    }

    // MARK: - Queue / transport state (main thread only)

    private var entries: [AudioQueueEntry] = []
    private var index = 0
    private var rate: Double = 1
    private var ended = false
    private var playIntent = false
    private var buffering = false
    private var loadToken = 0

    // MARK: - AVPlayer state

    private let player = AVPlayer()
    private var currentItem: AVPlayerItem?
    private var itemReady = false
    private var assetDurationMs: Double = 0
    private var pendingSeekRelativeMs: Double = 0
    private var timeObserver: Any?
    private var statusObservation: NSKeyValueObservation?
    private var durationObservation: NSKeyValueObservation?
    private var timeControlObservation: NSKeyValueObservation?
    private var itemNotificationTokens: [NSObjectProtocol] = []
    private var handlingFinish = false

    // MARK: - Gap / silent keep-alive state

    private var gapActive = false
    private var gapRemainingMs: Double = 0
    private var gapStartTime: Date?
    private var gapWorkItem: DispatchWorkItem?
    private var silencePlayer: AVAudioPlayer?

    // MARK: - Progress timer

    private var progressTimer: Timer?

    // MARK: - Session / remote control state

    private var wasPlayingBeforeInterruption = false
    private var sessionNotificationTokens: [NSObjectProtocol] = []
    private var remoteCommandTargets: [(MPRemoteCommand, Any)] = []
    private var artworkCache: [String: MPMediaItemArtwork] = [:]
    private var artworkTasks: [String: URLSessionDataTask] = [:]
    private var lastNowPlayingUpdate = Date.distantPast
    private var didSetup = false
    private var speechSynthesizers: [String: AVSpeechSynthesizer] = [:]

    // MARK: - Capacitor lifecycle

    override public func load() {
        super.load()
        guard !didSetup else { return }
        didSetup = true
        installPeriodicTimeObserver()
        installPlayerObservers()
        installSessionObservers()
        installRemoteCommands()
        UIApplication.shared.beginReceivingRemoteControlEvents()
    }

    deinit {
        if let token = timeObserver {
            player.removeTimeObserver(token)
            timeObserver = nil
        }
        statusObservation?.invalidate()
        statusObservation = nil
        durationObservation?.invalidate()
        durationObservation = nil
        timeControlObservation?.invalidate()
        timeControlObservation = nil
        for token in itemNotificationTokens {
            NotificationCenter.default.removeObserver(token)
        }
        itemNotificationTokens.removeAll()
        for token in sessionNotificationTokens {
            NotificationCenter.default.removeObserver(token)
        }
        sessionNotificationTokens.removeAll()
        for (command, token) in remoteCommandTargets {
            command.removeTarget(token)
        }
        remoteCommandTargets.removeAll()
        for (_, task) in artworkTasks {
            task.cancel()
        }
        artworkTasks.removeAll()
        progressTimer?.invalidate()
        progressTimer = nil
        gapWorkItem?.cancel()
        gapWorkItem = nil
        silencePlayer?.stop()
        silencePlayer = nil
        player.pause()
        UIApplication.shared.endReceivingRemoteControlEvents()
    }

    // MARK: - Plugin methods

    @objc public func loadQueue(_ call: CAPPluginCall) {
        let entriesJson = call.getString("entries") ?? "[]"
        let startIndex = call.getInt("startIndex") ?? 0
        let requestedRate = call.getDouble("rate") ?? 1
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.handleLoadQueue(entriesJson: entriesJson, startIndex: startIndex, rate: requestedRate)
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func synthesizeSpeech(_ call: CAPPluginCall) {
        guard let text = call.getString("text"),
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else {
            call.reject("Missing speech text")
            return
        }
        let lang = call.getString("lang") ?? "en-US"
        let fm = FileManager.default
        guard let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else {
            call.reject("Text-to-speech cache unavailable")
            return
        }
        let dir = caches.appendingPathComponent("speech", isDirectory: true)
        do {
            try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        } catch {
            call.reject("Unable to create speech cache directory", nil, error)
            return
        }
        let key = Self.speechCacheKey(text: text, lang: lang)
        let target = dir.appendingPathComponent(key + ".caf")
        let existingSize = (try? target.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if fm.fileExists(atPath: target.path), existingSize > 0 {
            call.resolve(["url": target.absoluteString])
            return
        }
        let utterance = AVSpeechUtterance(string: text.trimmingCharacters(in: .whitespacesAndNewlines))
        utterance.voice = AVSpeechSynthesisVoice(language: lang) ?? AVSpeechSynthesisVoice(language: "en-US")
        let synthesizer = AVSpeechSynthesizer()
        let id = UUID().uuidString
        speechSynthesizers[id] = synthesizer
        let temp = dir.appendingPathComponent(key + "." + id + ".caf")
        let state = SpeechWriteState()
        synthesizer.write(utterance) { buffer in
            guard let pcm = buffer as? AVAudioPCMBuffer else { return }
            if pcm.frameLength == 0 {
                DispatchQueue.main.async {
                    self.speechSynthesizers.removeValue(forKey: id)
                    let file = state.file
                    state.file = nil
                    if state.failed || file == nil {
                        try? fm.removeItem(at: temp)
                        call.reject("Speech synthesis failed")
                        return
                    }
                    if fm.fileExists(atPath: target.path) {
                        try? fm.removeItem(at: target)
                    }
                    do {
                        if fm.fileExists(atPath: temp.path) {
                            try fm.moveItem(at: temp, to: target)
                            call.resolve(["url": target.absoluteString])
                        } else {
                            call.reject("Speech synthesis produced no audio")
                        }
                    } catch {
                        call.reject("Speech synthesis failed", nil, error)
                    }
                }
                return
            }
            if state.failed { return }
            do {
                if state.file == nil {
                    state.file = try AVAudioFile(forWriting: temp, settings: pcm.format.settings)
                }
                try state.file?.write(from: pcm)
            } catch {
                state.failed = true
            }
        }
    }

    private static func speechCacheKey(text: String, lang: String) -> String {
        let raw = lang + "|" + text.trimmingCharacters(in: .whitespacesAndNewlines)
        var hash: UInt64 = 1469598103934665603
        for byte in raw.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 1099511628211
        }
        return String(format: "%016llx", hash)
    }

    @objc public func play(_ call: CAPPluginCall) {
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.wasPlayingBeforeInterruption = false
            self.handlePlay()
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func pause(_ call: CAPPluginCall) {
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.wasPlayingBeforeInterruption = false
            self.handlePause()
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func seek(_ call: CAPPluginCall) {
        let positionMs = call.getDouble("positionMs") ?? 0
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.handleSeek(positionMs: positionMs)
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func setRate(_ call: CAPPluginCall) {
        let requestedRate = call.getDouble("rate") ?? 1
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.handleSetRate(requestedRate)
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func next(_ call: CAPPluginCall) {
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.handleNext()
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func previous(_ call: CAPPluginCall) {
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            self.handlePrevious()
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    @objc public func openUrl(_ call: CAPPluginCall) {
        let raw = call.getString("url") ?? ""
        guard let url = URL(string: raw), !raw.isEmpty else {
            call.resolve(["opened": false])
            return
        }
        onMain {
            if UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url, options: [:]) { success in
                    call.resolve(["opened": success])
                }
            } else {
                call.resolve(["opened": false])
            }
        }
    }

    @objc public func getState(_ call: CAPPluginCall) {
        onMain { [weak self] in
            guard let self = self else {
                call.reject("Plugin deallocated")
                return
            }
            call.resolve(["snapshot": self.snapshotDict()])
        }
    }

    // MARK: - Threading helpers

    private func onMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }

    private func onMainSync(_ block: () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.sync(execute: block)
        }
    }

    // MARK: - Transport implementation

    private func handleLoadQueue(entriesJson: String, startIndex: Int, rate requestedRate: Double) {
        loadToken += 1
        stopProgressTimer()
        cancelGapTimer()
        gapActive = false
        gapRemainingMs = 0
        stopSilence()
        teardownItemObservers()
        player.pause()
        player.replaceCurrentItem(with: nil)
        currentItem = nil
        itemReady = false
        assetDurationMs = 0
        pendingSeekRelativeMs = 0
        buffering = false
        handlingFinish = false

        let parsed = AudioQueuePlanner.parseEntries(json: entriesJson)
        entries = parsed
        index = AudioQueuePlanner.clampedIndex(startIndex, count: parsed.count)
        self.rate = AudioQueuePlanner.sanitizedRate(requestedRate)
        playIntent = false
        ended = parsed.isEmpty

        updateNowPlaying()
        emitEntryChange(index: index)
        emitProgress()
        emitStateChange()
    }

    private func handlePlay() {
        guard !entries.isEmpty else { return }
        ended = false

        if gapActive {
            playIntent = true
            configureAudioSession()
            if gapRemainingMs > 0 {
                gapStartTime = Date()
                startSilence()
                ensureProgressTimer()
                scheduleGap(after: gapRemainingMs)
                updateNowPlaying()
                emitProgress()
                emitStateChange()
            } else {
                cancelGapTimer()
                gapActive = false
                gapRemainingMs = 0
                stopSilence()
                advanceToNext(autoPlay: true)
            }
            return
        }

        playIntent = true
        configureAudioSession()

        if currentItem == nil {
            loadCurrent(
                autoPlay: true,
                seekToRelativeMs: pendingSeekRelativeMs,
                notifyEntryChange: false
            )
            return
        }

        ensureProgressTimer()
        if itemReady {
            startPlayer()
        }
        updateNowPlaying()
        emitStateChange()
    }

    private func handlePause() {
        playIntent = false
        buffering = false
        if gapActive {
            if let started = gapStartTime {
                let elapsedMs = Date().timeIntervalSince(started) * 1000.0
                gapRemainingMs = max(0, gapRemainingMs - elapsedMs)
            }
            cancelGapTimer()
            stopSilence()
        }
        player.pause()
        stopProgressTimer()
        updateNowPlaying()
        emitStateChange()
    }

    private func handleSeek(positionMs: Double) {
        guard !entries.isEmpty, index >= 0, index < entries.count else { return }
        let entry = entries[index]
        let duration = currentDurationMs()
        let clampedRelative = AudioQueuePlanner.clampedRelativePositionMs(positionMs, durationMs: duration)

        if gapActive {
            cancelGapTimer()
            gapActive = false
            gapRemainingMs = 0
            stopSilence()
        }

        pendingSeekRelativeMs = clampedRelative

        guard let item = currentItem, itemReady else {
            if playIntent {
                ensureProgressTimer()
            }
            updateNowPlaying()
            emitProgress()
            return
        }

        let absoluteMs = AudioQueuePlanner.absolutePositionMs(
            relativeMs: clampedRelative,
            entry: entry,
            durationMs: duration
        )
        let target = CMTime(seconds: max(0, absoluteMs / 1000.0), preferredTimescale: 1000)
        let token = loadToken
        player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, token == self.loadToken, item === self.currentItem else { return }
                self.pendingSeekRelativeMs = 0
                if self.playIntent && !self.ended && !self.gapActive {
                    self.startPlayer()
                }
                self.updateNowPlaying()
                self.emitProgress()
            }
        }
    }

    private func handleNext() {
        guard !entries.isEmpty else { return }
        cancelGapTimer()
        gapActive = false
        gapRemainingMs = 0
        stopSilence()
        if let next = AudioQueuePlanner.nextStoryStartIndex(after: index, entries: entries) {
            index = next
            loadCurrent(autoPlay: playIntent, seekToRelativeMs: 0, notifyEntryChange: true)
        } else if playIntent {
            finishQueue()
        } else {
            updateNowPlaying()
            emitStateChange()
        }
    }

    private func handlePrevious() {
        guard !entries.isEmpty else { return }
        cancelGapTimer()
        gapActive = false
        gapRemainingMs = 0
        stopSilence()
        if let previous = AudioQueuePlanner.previousStoryStartIndex(before: index, entries: entries) {
            index = previous
            loadCurrent(autoPlay: playIntent, seekToRelativeMs: 0, notifyEntryChange: true)
        } else {
            handleSeek(positionMs: 0)
        }
    }

    private func handleSetRate(_ requestedRate: Double) {
        self.rate = AudioQueuePlanner.sanitizedRate(requestedRate)
        if playIntent && !gapActive && itemReady && !ended && currentItem != nil {
            configureAudioSession()
            player.rate = Float(rate)
        }
        updateNowPlaying()
        emitStateChange()
    }

    // MARK: - Current entry loading

    private func loadCurrent(
        autoPlay: Bool,
        seekToRelativeMs: Double = 0,
        notifyEntryChange: Bool = false
    ) {
        loadToken += 1
        let token = loadToken

        cancelGapTimer()
        gapActive = false
        gapRemainingMs = 0
        stopSilence()
        teardownItemObservers()
        player.pause()
        player.replaceCurrentItem(with: nil)
        currentItem = nil
        itemReady = false
        assetDurationMs = 0
        pendingSeekRelativeMs = seekToRelativeMs
        buffering = true
        ended = false

        guard index >= 0, index < entries.count else {
            buffering = false
            ended = true
            playIntent = false
            stopProgressTimer()
            updateNowPlaying()
            emitProgress()
            emitStateChange()
            return
        }

        if autoPlay { playIntent = true }
        configureAudioSession()

        if notifyEntryChange {
            emitEntryChange(index: index)
        }
        updateNowPlaying()
        emitStateChange()

        if autoPlay {
            ensureProgressTimer()
        } else {
            stopProgressTimer()
        }

        let entry = entries[index]
        guard let url = Self.makeURL(entry.url) else {
            handleItemFailure(message: "Invalid audio URL", index: index, token: token)
            return
        }

        let asset = AVURLAsset(
            url: url,
            options: [AVURLAssetPreferPreciseDurationAndTimingKey: true]
        )
        let item = AVPlayerItem(asset: asset)
        item.audioTimePitchAlgorithm = .timeDomain
        if entry.endMs > entry.startMs {
            item.forwardPlaybackEndTime = CMTime(seconds: entry.endMs / 1000.0, preferredTimescale: 1000)
        }

        currentItem = item
        observeItem(item, token: token)
        player.replaceCurrentItem(with: item)

        if item.status == .readyToPlay {
            handleItemReady(item, token: token)
        } else if item.status == .failed {
            let message = item.error?.localizedDescription ?? "Audio failed to load"
            handleItemFailure(message: message, index: index, token: token)
        }
    }

    private func startPlayer() {
        guard currentItem != nil, itemReady else { return }
        configureAudioSession()
        player.playImmediately(atRate: Float(max(0.01, rate)))
        updateNowPlaying()
    }

    private func advanceToNext(autoPlay: Bool) {
        if let next = AudioQueuePlanner.nextIndex(after: index, count: entries.count) {
            index = next
            loadCurrent(autoPlay: autoPlay, seekToRelativeMs: 0, notifyEntryChange: true)
        } else if autoPlay {
            finishQueue()
        } else {
            updateNowPlaying()
            emitStateChange()
        }
    }

    private func handleEntryFinished() {
        guard !handlingFinish else { return }
        guard !entries.isEmpty, index >= 0, index < entries.count else { return }
        handlingFinish = true
        defer { handlingFinish = false }

        let entry = entries[index]
        let wasPlaying = playIntent
        player.pause()
        buffering = false

        let action = AudioQueuePlanner.entryFinishedAction(
            index: index,
            count: entries.count,
            gapAfterMs: entry.gapAfterMs,
            wasPlaying: wasPlaying
        )

        emitProgress()

        switch action {
        case .stay:
            updateNowPlaying()
            emitStateChange()
        case .startGap(let ms):
            startGap(ms: ms)
        case .advance(let next, let autoPlay):
            index = next
            loadCurrent(autoPlay: autoPlay, seekToRelativeMs: 0, notifyEntryChange: true)
        case .finishQueue:
            finishQueue()
        }
    }

    private func finishQueue() {
        stopProgressTimer()
        cancelGapTimer()
        gapActive = false
        gapRemainingMs = 0
        stopSilence()
        player.pause()
        teardownItemObservers()
        player.replaceCurrentItem(with: nil)
        currentItem = nil
        itemReady = false
        pendingSeekRelativeMs = 0
        ended = true
        playIntent = false
        buffering = false
        updateNowPlaying()
        emitProgress()
        emit("ended")
        emitStateChange()
    }

    private func handleItemFailure(message: String, index failedIndex: Int, token: Int) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard token == self.loadToken, failedIndex == self.index else { return }
            let wasPlaying = self.playIntent
            self.buffering = false
            self.player.pause()
            self.teardownItemObservers()
            self.player.replaceCurrentItem(with: nil)
            self.currentItem = nil
            self.itemReady = false
            self.emitError(message: message, index: failedIndex)

            if wasPlaying, let next = AudioQueuePlanner.nextIndex(after: failedIndex, count: self.entries.count) {
                self.index = next
                self.loadCurrent(autoPlay: true, seekToRelativeMs: 0, notifyEntryChange: true)
            } else {
                self.playIntent = false
                self.stopProgressTimer()
                self.updateNowPlaying()
                self.emitStateChange()
            }
        }
    }

    // MARK: - Item loading / observation

    private func handleItemReady(_ item: AVPlayerItem, token: Int) {
        guard token == loadToken, item === currentItem, !itemReady else { return }
        guard index >= 0, index < entries.count else { return }
        let entry = entries[index]

        let seconds = item.duration.seconds
        if seconds.isFinite && seconds > 0 {
            assetDurationMs = seconds * 1000.0
        }

        let duration = AudioQueuePlanner.durationMs(for: entry, assetDurationMs: assetDurationMs)
        let relative = AudioQueuePlanner.clampedRelativePositionMs(
            pendingSeekRelativeMs,
            durationMs: duration
        )
        let absoluteMs = entry.startMs + relative
        let target = CMTime(seconds: max(0, absoluteMs / 1000.0), preferredTimescale: 1000)

        player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self, weak item] _ in
            DispatchQueue.main.async {
                guard let self = self, token == self.loadToken else { return }
                guard let item = item, item === self.currentItem else { return }
                self.itemReady = true
                self.pendingSeekRelativeMs = 0
                self.buffering = false
                if self.playIntent && !self.ended && !self.gapActive {
                    self.startPlayer()
                }
                self.updateNowPlaying()
                self.emitProgress()
                self.emitStateChange()
            }
        }
    }

    private func handleItemStatusChange(_ item: AVPlayerItem, token: Int) {
        guard token == loadToken, item === currentItem else { return }
        switch item.status {
        case .readyToPlay:
            handleItemReady(item, token: token)
        case .failed:
            let message = item.error?.localizedDescription ?? "Audio failed to load"
            handleItemFailure(message: message, index: index, token: token)
        default:
            break
        }
    }

    private func observeItem(_ item: AVPlayerItem, token: Int) {
        teardownItemObservers()

        statusObservation = item.observe(\.status, options: [.new]) { [weak self, weak item] _, _ in
            DispatchQueue.main.async {
                guard let self = self, token == self.loadToken, let item = item, item === self.currentItem else { return }
                self.handleItemStatusChange(item, token: token)
            }
        }

        durationObservation = item.observe(\.duration, options: [.new]) { [weak self, weak item] _, _ in
            DispatchQueue.main.async {
                guard let self = self, token == self.loadToken, let item = item, item === self.currentItem else { return }
                let seconds = item.duration.seconds
                if seconds.isFinite && seconds > 0 {
                    let newMs = seconds * 1000.0
                    if abs(newMs - self.assetDurationMs) > 1 {
                        self.assetDurationMs = newMs
                        if self.itemReady {
                            self.updateNowPlaying()
                            self.emitProgress()
                        }
                    }
                }
            }
        }

        let endToken = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification,
            object: item,
            queue: .main
        ) { [weak self, weak item] _ in
            guard let self = self, let item = item, item === self.currentItem else { return }
            if self.gapActive { return }
            self.handleEntryFinished()
        }

        let failToken = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.failedToPlayToEndTimeNotification,
            object: item,
            queue: .main
        ) { [weak self, weak item] note in
            guard let self = self, let item = item, item === self.currentItem else { return }
            let error = note.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? NSError
            let failedIndex = self.index
            self.handleItemFailure(
                message: error?.localizedDescription ?? "Playback failed",
                index: failedIndex,
                token: token
            )
        }

        itemNotificationTokens = [endToken, failToken]
    }

    private func teardownItemObservers() {
        statusObservation?.invalidate()
        statusObservation = nil
        durationObservation?.invalidate()
        durationObservation = nil
        for token in itemNotificationTokens {
            NotificationCenter.default.removeObserver(token)
        }
        itemNotificationTokens.removeAll()
    }

    private func installPeriodicTimeObserver() {
        guard timeObserver == nil else { return }
        let interval = CMTime(seconds: 0.05, preferredTimescale: 1000)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self] time in
            guard let self = self else { return }
            self.handlePeriodicTime(time)
        }
    }

    private func handlePeriodicTime(_ time: CMTime) {
        guard !gapActive, !ended, playIntent, itemReady, !handlingFinish else { return }
        guard !entries.isEmpty, index >= 0, index < entries.count else { return }
        let entry = entries[index]
        let seconds = time.seconds
        guard seconds.isFinite else { return }
        let absoluteMs = seconds * 1000.0
        if entry.endMs > entry.startMs {
            if absoluteMs >= entry.endMs - 20 {
                handleEntryFinished()
                return
            }
        } else if assetDurationMs > 0 && absoluteMs >= assetDurationMs - 20 {
            handleEntryFinished()
        }
    }

    private func installPlayerObservers() {
        timeControlObservation = player.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
            DispatchQueue.main.async {
                self?.handleTimeControlStatusChange(player.timeControlStatus)
            }
        }
    }

    private func handleTimeControlStatusChange(_ status: AVPlayer.TimeControlStatus) {
        guard playIntent, !ended, !gapActive, itemReady else { return }
        let waiting = (status == .waitingToPlayAtSpecifiedRate)
        if waiting != buffering {
            buffering = waiting
            updateNowPlaying()
            emitStateChange()
        }
    }

    // MARK: - Progress timer / snapshots

    private func ensureProgressTimer() {
        if progressTimer != nil { return }
        let timer = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
            self?.progressTick()
        }
        RunLoop.main.add(timer, forMode: .common)
        progressTimer = timer
    }

    private func stopProgressTimer() {
        progressTimer?.invalidate()
        progressTimer = nil
    }

    private func progressTick() {
        guard !entries.isEmpty else {
            stopProgressTimer()
            return
        }
        if gapActive {
            emitProgress()
            updateNowPlayingElapsedIfNeeded(force: false)
            return
        }
        guard playIntent else {
            stopProgressTimer()
            return
        }
        guard currentItem != nil, itemReady else {
            emitProgress()
            return
        }
        guard index >= 0, index < entries.count else { return }
        let entry = entries[index]
        let absoluteMs = currentAbsoluteMs()
        if entry.endMs > entry.startMs {
            if absoluteMs >= entry.endMs - 20 {
                handleEntryFinished()
                return
            }
        } else if assetDurationMs > 0 && absoluteMs >= assetDurationMs - 20 {
            handleEntryFinished()
            return
        }
        emitProgress()
        updateNowPlayingElapsedIfNeeded(force: false)
    }

    private func currentAbsoluteMs() -> Double {
        guard currentItem != nil, itemReady else { return 0 }
        let seconds = player.currentTime().seconds
        guard seconds.isFinite, seconds > 0 else { return 0 }
        return seconds * 1000.0
    }

    private func currentDurationMs() -> Double {
        guard index >= 0, index < entries.count else { return 0 }
        return AudioQueuePlanner.durationMs(for: entries[index], assetDurationMs: assetDurationMs)
    }

    private func currentPositionMs() -> Double {
        guard index >= 0, index < entries.count else { return 0 }
        let entry = entries[index]
        let duration = currentDurationMs()
        if gapActive || ended {
            return duration
        }
        guard currentItem != nil, itemReady else {
            return AudioQueuePlanner.clampedRelativePositionMs(pendingSeekRelativeMs, durationMs: duration)
        }
        let absoluteMs = currentAbsoluteMs()
        return AudioQueuePlanner.relativePositionMs(
            absoluteMs: absoluteMs,
            entry: entry,
            durationMs: duration
        )
    }

    private func currentSnapshot() -> QueueSnapshot {
        let duration = currentDurationMs()
        let position = currentPositionMs()
        var gapRemaining = 0.0
        if gapActive {
            if playIntent, let started = gapStartTime {
                let elapsedMs = max(0, Date().timeIntervalSince(started) * 1000.0)
                gapRemaining = max(0, gapRemainingMs - elapsedMs)
            } else {
                gapRemaining = max(0, gapRemainingMs)
            }
        }
        return QueueSnapshot(
            playing: playIntent && !ended,
            buffering: buffering,
            index: index,
            positionMs: position,
            durationMs: duration,
            gapRemainingMs: gapRemaining,
            rate: rate,
            queueLength: entries.count,
            ended: ended
        )
    }

    private func snapshotDict() -> [String: Any] {
        return currentSnapshot().dictionary
    }

    // MARK: - Events

    private func emit(_ eventName: String, _ data: [String: Any] = [:]) {
        if Thread.isMainThread {
            notifyListeners(eventName, data: data)
        } else {
            DispatchQueue.main.async { [weak self] in
                self?.notifyListeners(eventName, data: data)
            }
        }
    }

    private func emitStateChange() {
        emit("stateChange", ["snapshot": snapshotDict()])
    }

    private func emitProgress() {
        emit("progress", ["snapshot": snapshotDict()])
    }

    private func emitEntryChange(index: Int) {
        emit("entryChange", ["index": index])
    }

    private func emitError(message: String, index: Int) {
        emit("error", ["message": message, "index": index])
    }

    // MARK: - Audio session / silent gap player

    @discardableResult
    private func configureAudioSession() -> Bool {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
            return true
        } catch {
            emitError(message: "Audio session error: \(error.localizedDescription)", index: index)
            return false
        }
    }

    private func startGap(ms: Double) {
        guard ms > 0 else {
            if playIntent {
                advanceToNext(autoPlay: true)
            } else {
                emitStateChange()
            }
            return
        }
        configureAudioSession()
        gapActive = true
        gapRemainingMs = ms
        gapStartTime = Date()
        startSilence()
        ensureProgressTimer()
        updateNowPlaying()
        emitProgress()
        emitStateChange()
        scheduleGap(after: ms)
    }

    private func scheduleGap(after ms: Double) {
        gapWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.gapWorkItem = nil
            self.gapStartTime = nil
            guard self.gapActive else { return }
            self.gapActive = false
            self.gapRemainingMs = 0
            self.stopSilence()
            if self.playIntent {
                self.advanceToNext(autoPlay: true)
            } else {
                self.updateNowPlaying()
                self.emitStateChange()
            }
        }
        gapWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, ms) / 1000.0, execute: item)
    }

    private func cancelGapTimer() {
        gapWorkItem?.cancel()
        gapWorkItem = nil
        gapStartTime = nil
    }

    private func startSilence() {
        if let existing = silencePlayer, existing.isPlaying { return }
        guard let player = try? AVAudioPlayer(data: Self.silentWAVData) else { return }
        player.numberOfLoops = -1
        player.volume = 0.0001
        player.prepareToPlay()
        player.play()
        silencePlayer = player
    }

    private func stopSilence() {
        silencePlayer?.stop()
        silencePlayer = nil
    }

    private static let silentWAVData: Data = makeSilentWAVData()

    private static func makeSilentWAVData(durationSeconds: Double = 1.0, sampleRate: UInt32 = 8000) -> Data {
        let sampleCount = Int(max(0.1, durationSeconds) * Double(sampleRate))
        let dataSize = UInt32(sampleCount * 2)
        var data = Data()

        func appendASCII(_ string: String) {
            data.append(contentsOf: Array(string.utf8))
        }
        func appendUInt32(_ value: UInt32) {
            data.append(UInt8(value & 0xff))
            data.append(UInt8((value >> 8) & 0xff))
            data.append(UInt8((value >> 16) & 0xff))
            data.append(UInt8((value >> 24) & 0xff))
        }
        func appendUInt16(_ value: UInt16) {
            data.append(UInt8(value & 0xff))
            data.append(UInt8((value >> 8) & 0xff))
        }

        appendASCII("RIFF")
        appendUInt32(36 + dataSize)
        appendASCII("WAVE")
        appendASCII("fmt ")
        appendUInt32(16)
        appendUInt16(1) // PCM
        appendUInt16(1) // mono
        appendUInt32(sampleRate)
        appendUInt32(sampleRate * 2) // byte rate
        appendUInt16(2) // block align
        appendUInt16(16) // bits per sample
        appendASCII("data")
        appendUInt32(dataSize)
        data.append(Data(count: Int(dataSize)))
        return data
    }

    private func installSessionObservers() {
        let center = NotificationCenter.default
        let interruption = center.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            self?.handleInterruption(note)
        }
        let routeChange = center.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            self?.handleRouteChange(note)
        }
        sessionNotificationTokens = [interruption, routeChange]
    }

    private func handleInterruption(_ note: Notification) {
        guard let info = note.userInfo,
              let rawType = Self.uintValue(info[AVAudioSessionInterruptionTypeKey]),
              let type = AVAudioSession.InterruptionType(rawValue: rawType) else {
            return
        }
        switch type {
        case .began:
            wasPlayingBeforeInterruption = playIntent
            if playIntent {
                handlePause()
            }
        case .ended:
            let shouldResume = wasPlayingBeforeInterruption
            wasPlayingBeforeInterruption = false
            if shouldResume {
                handlePlay()
            }
        @unknown default:
            break
        }
    }

    private func handleRouteChange(_ note: Notification) {
        guard let info = note.userInfo,
              let rawReason = Self.uintValue(info[AVAudioSessionRouteChangeReasonKey]),
              let reason = AVAudioSession.RouteChangeReason(rawValue: rawReason) else {
            return
        }
        if reason == .oldDeviceUnavailable {
            wasPlayingBeforeInterruption = false
            if playIntent {
                handlePause()
            }
        }
    }

    private static func uintValue(_ value: Any?) -> UInt? {
        if let number = value as? NSNumber { return number.uintValue }
        if let raw = value as? UInt { return raw }
        if let intValue = value as? Int, intValue >= 0 { return UInt(intValue) }
        return nil
    }

    // MARK: - Now Playing / remote controls

    private func installRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()

        addRemoteTarget(center.playCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.wasPlayingBeforeInterruption = false
                self.handlePlay()
            }
            return handled ? .success : .noActionableNowPlayingItem
        }

        addRemoteTarget(center.pauseCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.onMainSync {
                self.wasPlayingBeforeInterruption = false
                self.handlePause()
            }
            return .success
        }

        addRemoteTarget(center.togglePlayPauseCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.wasPlayingBeforeInterruption = false
                if self.playIntent {
                    self.handlePause()
                } else {
                    self.handlePlay()
                }
            }
            return handled ? .success : .noActionableNowPlayingItem
        }

        addRemoteTarget(center.stopCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.wasPlayingBeforeInterruption = false
                self.handlePause()
            }
            return handled ? .success : .noActionableNowPlayingItem
        }

        addRemoteTarget(center.nextTrackCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.handleNext()
            }
            return handled ? .success : .noActionableNowPlayingItem
        }

        addRemoteTarget(center.previousTrackCommand) { [weak self] _ in
            guard let self = self else { return .commandFailed }
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.handlePrevious()
            }
            return handled ? .success : .noActionableNowPlayingItem
        }

        addRemoteTarget(center.changePlaybackPositionCommand) { [weak self] event in
            guard let self = self else { return .commandFailed }
            guard let positionEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            let positionMs = max(0, positionEvent.positionTime * 1000.0)
            var handled = false
            self.onMainSync {
                guard !self.entries.isEmpty else { return }
                handled = true
                self.handleSeek(positionMs: positionMs)
            }
            return handled ? .success : .noActionableNowPlayingItem
        }
    }

    private func addRemoteTarget(
        _ command: MPRemoteCommand,
        handler: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus
    ) {
        command.isEnabled = true
        let token = command.addTarget(handler: handler)
        remoteCommandTargets.append((command, token))
    }

    private func updateNowPlaying() {
        guard !entries.isEmpty, index >= 0, index < entries.count else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            MPNowPlayingInfoCenter.default().playbackState = .stopped
            lastNowPlayingUpdate = Date()
            return
        }
        let entry = entries[index]
        let duration = currentDurationMs()
        let position = currentPositionMs()
        let isPlaying = playIntent && !ended
        let title = entry.title.isEmpty ? "BornFluent" : entry.title
        let artist = entry.artist.isEmpty ? "BornFluent" : entry.artist
        let album = entry.album.isEmpty ? "BornFluent" : entry.album

        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: artist,
            MPMediaItemPropertyAlbumTitle: album,
            MPMediaItemPropertyPlaybackDuration: duration / 1000.0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position / 1000.0,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? rate : 0.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: rate,
            MPNowPlayingInfoPropertyIsLiveStream: false,
            MPNowPlayingInfoPropertyMediaType: NSNumber(value: MPNowPlayingInfoMediaType.audio.rawValue)
        ]
        if let artwork = artworkCache[entry.artworkUrl] {
            info[MPMediaItemPropertyArtwork] = artwork
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        if ended {
            MPNowPlayingInfoCenter.default().playbackState = .stopped
        } else {
            MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused
        }
        lastNowPlayingUpdate = Date()

        if !entry.artworkUrl.isEmpty && artworkCache[entry.artworkUrl] == nil {
            loadArtwork(urlString: entry.artworkUrl)
        }
    }

    private func updateNowPlayingElapsedIfNeeded(force: Bool) {
        let now = Date()
        if !force && now.timeIntervalSince(lastNowPlayingUpdate) < 0.5 { return }
        guard !entries.isEmpty, let existing = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
        lastNowPlayingUpdate = now
        var info = existing
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentPositionMs() / 1000.0
        info[MPMediaItemPropertyPlaybackDuration] = currentDurationMs() / 1000.0
        info[MPNowPlayingInfoPropertyPlaybackRate] = (playIntent && !ended) ? rate : 0.0
        info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = rate
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func loadArtwork(urlString: String) {
        guard let url = Self.makeURL(urlString) else { return }
        if artworkTasks[urlString] != nil { return }
        if url.isFileURL {
            DispatchQueue.global(qos: .utility).async { [weak self] in
                let image = UIImage(contentsOfFile: url.path)
                DispatchQueue.main.async {
                    self?.applyArtwork(image, key: urlString)
                }
            }
            return
        }
        let task = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            let image = data.flatMap { UIImage(data: $0) }
            DispatchQueue.main.async {
                self?.artworkTasks[urlString] = nil
                self?.applyArtwork(image, key: urlString)
            }
        }
        artworkTasks[urlString] = task
        task.resume()
    }

    private func applyArtwork(_ image: UIImage?, key: String) {
        guard let image = image else { return }
        let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
        if artworkCache.count > 32 {
            artworkCache.removeAll()
        }
        artworkCache[key] = artwork
        guard index >= 0, index < entries.count, entries[index].artworkUrl == key else { return }
        updateNowPlaying()
    }

    // MARK: - URL helpers

    private static func makeURL(_ string: String) -> URL? {
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if let url = URL(string: trimmed), let scheme = url.scheme, !scheme.isEmpty {
            return url
        }
        if trimmed.hasPrefix("file://") {
            let rawPath = String(trimmed.dropFirst("file://".count))
            let path = rawPath.removingPercentEncoding ?? rawPath
            return URL(fileURLWithPath: path)
        }
        if trimmed.hasPrefix("/") {
            return URL(fileURLWithPath: trimmed)
        }
        return URL(string: trimmed)
    }
}
