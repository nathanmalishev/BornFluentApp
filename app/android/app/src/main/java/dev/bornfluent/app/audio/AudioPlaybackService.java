package dev.bornfluent.app.audio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.browse.MediaBrowser;
import android.media.PlaybackParams;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.service.media.MediaBrowserService;
import android.util.Log;

import dev.bornfluent.app.MainActivity;
import dev.bornfluent.app.R;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Foreground service that owns native audio playback for the BornFluent
 * Capacitor audio queue.
 *
 * <p>Playback state, the single MediaPlayer and the Handler-driven queue state
 * machine all live here so audio keeps playing when the WebView/Activity is
 * paused or destroyed. The service exposes commands through a Binder (and a
 * process-wide singleton instance) and broadcasts state changes to registered
 * {@link Listener}s. Lock-screen / headset controls are routed through a
 * platform MediaSession and the foreground notification.</p>
 */
public class AudioPlaybackService extends MediaBrowserService {

    private static final String TAG = "BornFluentAudio";

    private static final String MEDIA_BROWSER_SERVICE_ACTION = "android.media.browse.MediaBrowserService";
    private static final String BROWSER_ROOT_ID = "bornfluent_root";
    private static final String MEDIA_ID_RESUME = "bornfluent:resume";
    private static final String MEDIA_ID_EMPTY = "bornfluent:empty";

    public static final String ACTION_PLAY = "dev.bornfluent.app.audio.action.PLAY";
    public static final String ACTION_PAUSE = "dev.bornfluent.app.audio.action.PAUSE";
    public static final String ACTION_TOGGLE = "dev.bornfluent.app.audio.action.TOGGLE";
    public static final String ACTION_NEXT = "dev.bornfluent.app.audio.action.NEXT";
    public static final String ACTION_PREV = "dev.bornfluent.app.audio.action.PREV";

    private static final String CHANNEL_ID = "bornfluent_audio_playback";
    private static final int NOTIFICATION_ID = 4107;
    private static final long PROGRESS_INTERVAL_MS = 100;

    /** Callback interface for consumers (the Capacitor plugin). */
    public interface Listener {
        void onStateChange(AudioQueueState.Snapshot snapshot);
        void onProgress(AudioQueueState.Snapshot snapshot);
        void onEntryChange(int index);
        void onEnded();
        void onError(String message, int index);
    }

    public class LocalBinder extends Binder {
        public AudioPlaybackService getService() {
            return AudioPlaybackService.this;
        }
    }

    private static AudioPlaybackService instance;

    public static AudioPlaybackService getInstance() {
        return instance;
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AudioQueueState state = new AudioQueueState();
    private final CopyOnWriteArrayList<Listener> listeners = new CopyOnWriteArrayList<>();
    private final LocalBinder binder = new LocalBinder();

    private MediaPlayer mediaPlayer;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private BroadcastReceiver noisyReceiver;

    private boolean hasAudioFocus = false;
    private boolean prepared = false;
    private boolean buffering = false;
    private boolean playingIntent = false;
    private boolean gapActive = false;
    private boolean finishedAtEnd = false;
    private boolean inForeground = false;
    private boolean destroyed = false;
    private int loadToken = 0;
    private int knownFileDurationMs = -1;
    private Long pendingSeekRelativeMs = null;
    private boolean startAfterSeek = false;
    private long gapRemainingMs = 0;
    private long gapEndUptimeMs = 0;

    private final Runnable progressRunnable = new Runnable() {
        @Override
        public void run() {
            if (destroyed || !prepared || mediaPlayer == null || gapActive || !playingIntent) {
                return;
            }
            AudioQueueState.Entry entry = state.getCurrentEntry();
            if (entry == null) return;
            long fileDur = getFileDurationMs();
            long abs = safeGetCurrentPosition();
            if (AudioQueueState.isAtOrPastEnd(entry, abs, fileDur)) {
                handleEntryFinished();
                return;
            }
            updateMediaSessionState();
            emitProgress();
            if (playingIntent && prepared && !gapActive) {
                handler.postDelayed(this, PROGRESS_INTERVAL_MS);
            }
        }
    };

    private final Runnable gapRunnable = new Runnable() {
        @Override
        public void run() {
            if (destroyed || !gapActive) return;
            gapRemainingMs = 0;
            if (!playingIntent) {
                // Paused during the gap; wait for play() to resume it.
                return;
            }
            gapActive = false;
            if (state.moveNext()) {
                loadCurrent(true);
            } else {
                finishQueue();
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusChangeListener =
        new AudioManager.OnAudioFocusChangeListener() {
            @Override
            public void onAudioFocusChange(final int focusChange) {
                handler.post(
                    new Runnable() {
                        @Override
                        public void run() {
                            handleAudioFocusChange(focusChange);
                        }
                    }
                );
            }
        };

    // -----------------------------------------------------------------------
    // Lifecycle
    // -----------------------------------------------------------------------

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createNotificationChannel();
        createMediaSession();
        try {
            if (mediaSession != null) {
                setSessionToken(mediaSession.getSessionToken());
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to publish MediaBrowserService session token", e);
        }
        registerNoisyReceiver();
        // A service started via startForegroundService must enter the
        // foreground promptly. This also shows the paused/idle notification.
        promoteToForeground();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!inForeground) {
            promoteToForeground();
        } else {
            updateNotification();
        }
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_PLAY.equals(action)) {
            play();
        } else if (ACTION_PAUSE.equals(action)) {
            pause();
        } else if (ACTION_TOGGLE.equals(action)) {
            if (playingIntent) {
                pause();
            } else {
                play();
            }
        } else if (ACTION_NEXT.equals(action)) {
            skipNext(true);
        } else if (ACTION_PREV.equals(action)) {
            skipPrevious();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        if (intent != null && MEDIA_BROWSER_SERVICE_ACTION.equals(intent.getAction())) {
            return super.onBind(intent);
        }
        return binder;
    }

    // -----------------------------------------------------------------------
    // Android Auto media browser (minimal: current Car Mode item)
    // -----------------------------------------------------------------------

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        if (!isTrustedBrowserClient(clientPackageName, clientUid)) {
            return null;
        }
        return new BrowserRoot(BROWSER_ROOT_ID, null);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        if (BROWSER_ROOT_ID.equals(parentId)) {
            result.sendResult(buildBrowseItems());
        } else {
            result.sendResult(Collections.<MediaBrowser.MediaItem>emptyList());
        }
    }

    private boolean isTrustedBrowserClient(String clientPackageName, int clientUid) {
        if (clientPackageName == null || clientPackageName.isEmpty()) return false;
        if (getPackageName().equals(clientPackageName)) return true;
        if (clientUid == 0 || clientUid == Process.SYSTEM_UID) return true;
        return "com.google.android.projection.gearhead".equals(clientPackageName)
            || "com.google.android.gms".equals(clientPackageName)
            || "com.google.android.googlequicksearchbox".equals(clientPackageName)
            || "com.android.systemui".equals(clientPackageName);
    }

    private List<MediaBrowser.MediaItem> buildBrowseItems() {
        List<MediaBrowser.MediaItem> items = new ArrayList<>();
        AudioQueueState.Entry current = state.getCurrentEntry();
        if (current == null || state.isEnded()) {
            MediaDescription empty = new MediaDescription.Builder()
                .setMediaId(MEDIA_ID_EMPTY)
                .setTitle("Car Mode")
                .setSubtitle("Start Car Mode in BornFluent on your phone")
                .build();
            items.add(new MediaBrowser.MediaItem(empty, 0));
            return items;
        }
        String title = nonEmpty(current.title, "BornFluent");
        String artist = nonEmpty(current.artist, "Car mode");
        boolean playing = playingIntent && !state.isEnded();
        String subtitle = (playing ? "Playing" : "Paused") + " \u00b7 " + artist;
        String description = nonEmpty(current.album, "BornFluent");
        int nextStory = state.nextStoryStart(state.getIndex());
        if (nextStory >= 0) {
            AudioQueueState.Entry nextEntry = state.getEntry(nextStory);
            if (nextEntry != null && nextEntry.title != null && !nextEntry.title.isEmpty()
                    && !nextEntry.title.equals(title)) {
                description = description + " \u00b7 Next: " + nextEntry.title;
            }
        }
        MediaDescription desc = new MediaDescription.Builder()
            .setMediaId(MEDIA_ID_RESUME)
            .setTitle(title)
            .setSubtitle(subtitle)
            .setDescription(description)
            .build();
        items.add(new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_PLAYABLE));
        return items;
    }

    private void handlePlayFromMediaId(String mediaId) {
        if (MEDIA_ID_RESUME.equals(mediaId) && !state.isEmpty()) {
            play();
        }
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        if (instance == this) {
            instance = null;
        }
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        abandonAudioFocus();
        unregisterNoisyReceiver();
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
            } catch (Exception ignored) {}
            try {
                mediaSession.release();
            } catch (Exception ignored) {}
            mediaSession = null;
        }
        inForeground = false;
        try {
            stopForeground(true);
        } catch (Exception ignored) {}
        listeners.clear();
        super.onDestroy();
    }

    public boolean isForeground() {
        return inForeground;
    }

    public void addListener(Listener listener) {
        if (listener != null && !listeners.contains(listener)) {
            listeners.add(listener);
        }
    }

    public void removeListener(Listener listener) {
        if (listener != null) {
            listeners.remove(listener);
        }
    }

    // -----------------------------------------------------------------------
    // Commands exposed to the plugin (main thread)
    // -----------------------------------------------------------------------

    public AudioQueueState.Snapshot loadQueue(List<AudioQueueState.Entry> entries, int startIndex, double rate) {
        cancelGap();
        stopProgressLoop();
        loadToken++;
        playingIntent = false;
        buffering = false;
        prepared = false;
        gapActive = false;
        finishedAtEnd = false;
        pendingSeekRelativeMs = null;
        startAfterSeek = false;
        knownFileDurationMs = -1;
        releasePlayer();
        state.setQueue(entries, startIndex, rate);
        state.setEnded(entries == null || entries.isEmpty());
        ensureForeground();
        updateMediaSessionMetadata();
        updateMediaSessionActive();
        if (entries == null || entries.isEmpty()) {
            updateMediaSessionState();
            updateNotification();
            emitStateChange();
            return buildSnapshot();
        }
        loadCurrent(false);
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot play() {
        if (state.isEmpty()) {
            return buildSnapshot();
        }
        ensureForeground();
        if (state.isEnded()) {
            state.setEnded(false);
            playingIntent = true;
            if (!requestAudioFocus()) {
                playingIntent = false;
                emitStateChange();
                return buildSnapshot();
            }
            loadCurrent(true);
            return buildSnapshot();
        }
        playingIntent = true;
        if (gapActive) {
            scheduleGap(gapRemainingMs);
            updateMediaSessionState();
            updateNotification();
            emitStateChange();
            return buildSnapshot();
        }
        if (!requestAudioFocus()) {
            playingIntent = false;
            updateMediaSessionState();
            emitStateChange();
            return buildSnapshot();
        }
        if (prepared && mediaPlayer != null) {
            if (startAfterSeek) {
                updateMediaSessionState();
                updateNotification();
                emitStateChange();
            } else {
                startPlaybackInternal();
            }
        } else if (!buffering) {
            loadCurrent(true);
        } else {
            // Preparing; onPrepared() will start playback because intent is true.
            updateMediaSessionState();
            updateNotification();
            emitStateChange();
        }
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot pause() {
        playingIntent = false;
        stopProgressLoop();
        if (gapActive) {
            long now = SystemClock.uptimeMillis();
            gapRemainingMs = Math.max(0, gapEndUptimeMs - now);
            handler.removeCallbacks(gapRunnable);
        } else if (mediaPlayer != null && prepared) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.pause();
                }
            } catch (Exception ignored) {}
        }
        abandonAudioFocus();
        updateMediaSessionState();
        updateNotification();
        emitStateChange();
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot seek(long positionMs) {
        AudioQueueState.Entry entry = state.getCurrentEntry();
        if (entry == null) {
            emitProgress();
            return buildSnapshot();
        }
        boolean wasGap = gapActive;
        if (gapActive) {
            cancelGap();
        }
        if (finishedAtEnd) {
            finishedAtEnd = false;
        }
        if (state.isEnded()) {
            state.setEnded(false);
            updateMediaSessionActive();
        }
        long duration = currentDurationMs(entry);
        long rel = Math.max(0, positionMs);
        if (duration > 0) {
            rel = Math.min(rel, duration);
        }
        long abs = AudioQueueState.segmentStartMs(entry) + rel;
        if (prepared && mediaPlayer != null) {
            pendingSeekRelativeMs = rel;
            startAfterSeek = playingIntent && !isPlayingSafe();
            try {
                mediaPlayer.seekTo((int) Math.min(Integer.MAX_VALUE, abs));
            } catch (Exception e) {
                startAfterSeek = false;
                pendingSeekRelativeMs = null;
            }
        } else {
            pendingSeekRelativeMs = rel;
        }
        updateMediaSessionState();
        emitProgress();
        if (wasGap) {
            updateNotification();
            emitStateChange();
        }
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot setRate(double rate) {
        state.setRate(rate);
        if (playingIntent && prepared && mediaPlayer != null && isPlayingSafe()) {
            applyRate();
        }
        updateMediaSessionState();
        updateNotification();
        emitStateChange();
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot getState() {
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot skipNext(boolean autoPlay) {
        if (state.isEmpty()) {
            return buildSnapshot();
        }
        cancelGap();
        stopProgressLoop();
        if (state.moveNextStory()) {
            if (autoPlay) {
                playingIntent = true;
            }
            if (playingIntent) {
                if (!requestAudioFocus()) {
                    playingIntent = false;
                    updateMediaSessionState();
                    updateNotification();
                    emitStateChange();
                    return buildSnapshot();
                }
            }
            loadCurrent(playingIntent);
        } else if (autoPlay || playingIntent) {
            finishQueue();
        } else {
            updateMediaSessionState();
            updateNotification();
            emitStateChange();
        }
        return buildSnapshot();
    }

    public AudioQueueState.Snapshot skipPrevious() {
        if (state.isEmpty()) {
            return buildSnapshot();
        }
        cancelGap();
        stopProgressLoop();
        if (!state.movePreviousStory()) {
            return seek(0);
        }
        if (playingIntent) {
            requestAudioFocus();
        }
        loadCurrent(playingIntent);
        return buildSnapshot();
    }

    // -----------------------------------------------------------------------
    // Internal playback state machine
    // -----------------------------------------------------------------------

    private void loadCurrent(boolean autoPlay) {
        cancelGap();
        stopProgressLoop();
        loadToken++;
        final int token = loadToken;
        releasePlayer();
        prepared = false;
        buffering = false;
        finishedAtEnd = false;
        pendingSeekRelativeMs = null;
        startAfterSeek = false;
        knownFileDurationMs = -1;
        state.setEnded(false);
        AudioQueueState.Entry entry = state.getCurrentEntry();
        if (autoPlay) {
            playingIntent = true;
        }
        if (entry == null) {
            state.setEnded(true);
            playingIntent = false;
            buffering = false;
            updateMediaSessionActive();
            updateMediaSessionState();
            updateNotification();
            emitStateChange();
            return;
        }
        buffering = true;
        final int entryIndex = state.getIndex();
        emitEntryChange(entryIndex);
        updateMediaSessionMetadata();
        updateMediaSessionState();
        updateNotification();
        emitStateChange();
        try {
            final MediaPlayer mp = new MediaPlayer();
            mediaPlayer = mp;
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
            mp.setAudioAttributes(attrs);
            mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            mp.setOnPreparedListener(
                new MediaPlayer.OnPreparedListener() {
                    @Override
                    public void onPrepared(MediaPlayer player) {
                        if (token == loadToken) {
                            handlePrepared(token);
                        }
                    }
                }
            );
            mp.setOnCompletionListener(
                new MediaPlayer.OnCompletionListener() {
                    @Override
                    public void onCompletion(MediaPlayer player) {
                        if (token == loadToken) {
                            handleEntryFinished();
                        }
                    }
                }
            );
            mp.setOnErrorListener(
                new MediaPlayer.OnErrorListener() {
                    @Override
                    public boolean onError(MediaPlayer player, int what, int extra) {
                        if (token == loadToken) {
                            handlePlayerError(token, "Playback error (what=" + what + ", extra=" + extra + ")");
                        }
                        return true;
                    }
                }
            );
            mp.setOnSeekCompleteListener(
                new MediaPlayer.OnSeekCompleteListener() {
                    @Override
                    public void onSeekComplete(MediaPlayer player) {
                        if (token == loadToken) {
                            handleSeekComplete(token);
                        }
                    }
                }
            );
            mp.setOnInfoListener(
                new MediaPlayer.OnInfoListener() {
                    @Override
                    public boolean onInfo(MediaPlayer player, int what, int extra) {
                        if (token != loadToken) return false;
                        if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
                            buffering = true;
                            updateMediaSessionState();
                            emitStateChange();
                        } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) {
                            buffering = false;
                            updateMediaSessionState();
                            emitStateChange();
                        }
                        return false;
                    }
                }
            );
            setDataSource(mp, entry.url);
            mp.prepareAsync();
        } catch (Exception e) {
            handlePlayerError(token, e.getMessage() != null ? e.getMessage() : "Failed to load audio");
        }
    }

    private void setDataSource(MediaPlayer mp, String url) throws IOException {
        if (url == null || url.isEmpty()) {
            throw new IOException("Empty audio URL");
        }
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme();
        if (scheme == null || scheme.isEmpty()) {
            mp.setDataSource(url);
        } else if ("file".equalsIgnoreCase(scheme)) {
            String path = uri.getPath();
            if (path == null || path.isEmpty()) {
                throw new IOException("Invalid file URI: " + url);
            }
            mp.setDataSource(path);
        } else if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            mp.setDataSource(url);
        } else {
            mp.setDataSource(getApplicationContext(), uri);
        }
    }

    private void handlePrepared(final int token) {
        if (destroyed || token != loadToken || mediaPlayer == null) return;
        prepared = true;
        buffering = false;
        AudioQueueState.Entry entry = state.getCurrentEntry();
        if (entry == null) return;
        try {
            knownFileDurationMs = Math.max(0, mediaPlayer.getDuration());
        } catch (Exception e) {
            knownFileDurationMs = 0;
        }
        long fileDur = knownFileDurationMs;
        long targetAbs;
        if (pendingSeekRelativeMs != null) {
            long rel = pendingSeekRelativeMs;
            long dur = AudioQueueState.durationMs(entry, fileDur);
            if (dur > 0) {
                rel = Math.min(Math.max(0, rel), dur);
            } else {
                rel = Math.max(0, rel);
            }
            pendingSeekRelativeMs = rel;
            targetAbs = AudioQueueState.absolutePositionMs(entry, rel, fileDur);
        } else {
            targetAbs = AudioQueueState.segmentStartMs(entry);
        }
        updateMediaSessionMetadata();
        updateMediaSessionState();
        updateNotification();
        if (targetAbs > 0) {
            startAfterSeek = true;
            try {
                mediaPlayer.seekTo((int) Math.min(Integer.MAX_VALUE, targetAbs));
            } catch (Exception e) {
                startAfterSeek = false;
                pendingSeekRelativeMs = null;
                if (playingIntent) {
                    startPlaybackInternal();
                } else {
                    emitProgress();
                    emitStateChange();
                }
                return;
            }
            emitProgress();
            emitStateChange();
        } else {
            pendingSeekRelativeMs = null;
            if (playingIntent) {
                startPlaybackInternal();
            } else {
                emitProgress();
                emitStateChange();
            }
        }
    }

    private void handleSeekComplete(int token) {
        if (destroyed || token != loadToken || mediaPlayer == null) return;
        pendingSeekRelativeMs = null;
        boolean shouldStart = startAfterSeek && playingIntent;
        startAfterSeek = false;
        if (shouldStart) {
            startPlaybackInternal();
        } else {
            updateMediaSessionState();
            emitProgress();
        }
    }

    private void startPlaybackInternal() {
        if (mediaPlayer == null || !prepared || state.getCurrentEntry() == null) {
            return;
        }
        try {
            if (!mediaPlayer.isPlaying()) {
                mediaPlayer.start();
            }
        } catch (Exception e) {
            handlePlayerError(loadToken, "Failed to start playback: " + e.getMessage());
            return;
        }
        applyRate();
        startProgressLoop();
        updateMediaSessionState();
        updateNotification();
        emitStateChange();
    }

    private void applyRate() {
        if (mediaPlayer == null || !prepared) return;
        try {
            PlaybackParams params = mediaPlayer.getPlaybackParams();
            params.setSpeed((float) state.getRate());
            params.setPitch(1f);
            mediaPlayer.setPlaybackParams(params);
        } catch (Exception e) {
            Log.w(TAG, "Unable to apply playback rate", e);
        }
    }

    private void handleEntryFinished() {
        if (destroyed) return;
        AudioQueueState.Entry entry = state.getCurrentEntry();
        if (entry == null) return;
        if (finishedAtEnd || gapActive) return;
        stopProgressLoop();
        finishedAtEnd = true;
        if (mediaPlayer != null && prepared) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.pause();
                }
            } catch (Exception ignored) {}
        }
        boolean wasPlaying = playingIntent;
        if (wasPlaying && AudioQueueState.shouldEnterGap(entry, true)) {
            playingIntent = true;
            gapActive = true;
            gapRemainingMs = entry.gapAfterMs;
            updateMediaSessionState();
            updateNotification();
            emitProgress();
            emitStateChange();
            scheduleGap(gapRemainingMs);
            return;
        }
        if (wasPlaying) {
            emitProgress();
            if (state.moveNext()) {
                loadCurrent(true);
            } else {
                finishQueue();
            }
            return;
        }
        updateMediaSessionState();
        updateNotification();
        emitProgress();
        emitStateChange();
    }

    private void scheduleGap(long delayMs) {
        handler.removeCallbacks(gapRunnable);
        gapRemainingMs = Math.max(0, delayMs);
        gapEndUptimeMs = SystemClock.uptimeMillis() + gapRemainingMs;
        handler.postDelayed(gapRunnable, gapRemainingMs);
    }

    private void cancelGap() {
        handler.removeCallbacks(gapRunnable);
        gapActive = false;
        gapRemainingMs = 0;
    }

    private void finishQueue() {
        cancelGap();
        stopProgressLoop();
        loadToken++;
        playingIntent = false;
        buffering = false;
        gapActive = false;
        finishedAtEnd = false;
        state.setEnded(true);
        releasePlayer();
        prepared = false;
        abandonAudioFocus();
        updateMediaSessionActive();
        updateMediaSessionState();
        emitProgress();
        emitEnded();
        emitStateChange();
        inForeground = false;
        try {
            stopForeground(true);
        } catch (Exception ignored) {}
        try {
            stopSelf();
        } catch (Exception ignored) {}
    }

    private void handlePlayerError(int token, String message) {
        if (destroyed || token != loadToken) return;
        stopProgressLoop();
        cancelGap();
        buffering = false;
        prepared = false;
        playingIntent = false;
        finishedAtEnd = false;
        pendingSeekRelativeMs = null;
        startAfterSeek = false;
        releasePlayer();
        int idx = state.getIndex();
        updateMediaSessionState();
        updateNotification();
        emitError(message != null ? message : "Playback failed", idx);
        emitStateChange();
    }

    private void handleAudioFocusChange(int focusChange) {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            abandonAudioFocus();
            if (playingIntent) {
                pause();
            }
        } else if (
            focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT ||
            focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK
        ) {
            hasAudioFocus = false;
            if (playingIntent) {
                pause();
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            hasAudioFocus = true;
        }
    }

    private boolean requestAudioFocus() {
        if (audioManager == null) {
            audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        }
        if (audioManager == null) return true;
        if (hasAudioFocus) return true;
        int result;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest == null) {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(attrs)
                        .setWillPauseWhenDucked(false)
                        .setOnAudioFocusChangeListener(focusChangeListener, handler)
                        .build();
                }
                result = audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                result = audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "requestAudioFocus failed", e);
            result = AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }
        hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return hasAudioFocus;
    }

    private void abandonAudioFocus() {
        if (!hasAudioFocus || audioManager == null) {
            hasAudioFocus = false;
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                }
            } else {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        } catch (Exception ignored) {}
        hasAudioFocus = false;
    }

    private void registerNoisyReceiver() {
        if (noisyReceiver != null) return;
        noisyReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                    if (playingIntent) {
                        pause();
                    }
                }
            }
        };
        try {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(noisyReceiver, filter);
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to register noisy receiver", e);
            noisyReceiver = null;
        }
    }

    private void unregisterNoisyReceiver() {
        if (noisyReceiver == null) return;
        try {
            unregisterReceiver(noisyReceiver);
        } catch (Exception ignored) {}
        noisyReceiver = null;
    }

    private void releasePlayer() {
        if (mediaPlayer != null) {
            try {
                mediaPlayer.reset();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
        prepared = false;
    }

    private long safeGetCurrentPosition() {
        if (mediaPlayer == null) return 0;
        try {
            return Math.max(0, mediaPlayer.getCurrentPosition());
        } catch (Exception e) {
            return 0;
        }
    }

    private boolean isPlayingSafe() {
        if (mediaPlayer == null || !prepared) return false;
        try {
            return mediaPlayer.isPlaying();
        } catch (Exception e) {
            return false;
        }
    }

    private long getFileDurationMs() {
        if (prepared && mediaPlayer != null) {
            try {
                int d = mediaPlayer.getDuration();
                if (d > 0) {
                    knownFileDurationMs = d;
                    return d;
                }
            } catch (Exception ignored) {}
        }
        return knownFileDurationMs > 0 ? knownFileDurationMs : 0;
    }

    private long currentDurationMs(AudioQueueState.Entry entry) {
        if (entry == null) return 0;
        if (AudioQueueState.hasExplicitEnd(entry)) {
            return Math.max(0, entry.endMs - entry.startMs);
        }
        return Math.max(0, getFileDurationMs() - AudioQueueState.segmentStartMs(entry));
    }

    private long currentRelativePositionMs(AudioQueueState.Entry entry, long durationMs) {
        if (entry == null) return 0;
        if (gapActive || finishedAtEnd || state.isEnded()) {
            return durationMs;
        }
        if (pendingSeekRelativeMs != null) {
            long rel = Math.max(0, pendingSeekRelativeMs);
            return durationMs > 0 ? Math.min(rel, durationMs) : rel;
        }
        if (prepared && mediaPlayer != null) {
            long fileDur = getFileDurationMs();
            return AudioQueueState.relativePositionMs(entry, safeGetCurrentPosition(), fileDur);
        }
        return 0;
    }

    private AudioQueueState.Snapshot buildSnapshot() {
        AudioQueueState.Snapshot snap = new AudioQueueState.Snapshot();
        AudioQueueState.Entry entry = state.getCurrentEntry();
        long duration = currentDurationMs(entry);
        snap.playing = playingIntent && !state.isEnded() && !state.isEmpty();
        snap.buffering = buffering;
        snap.index = state.getIndex();
        snap.durationMs = duration;
        snap.positionMs = currentRelativePositionMs(entry, duration);
        if (gapActive) {
            if (playingIntent && gapEndUptimeMs > 0) {
                snap.gapRemainingMs = Math.max(0, gapEndUptimeMs - SystemClock.uptimeMillis());
            } else {
                snap.gapRemainingMs = Math.max(0, gapRemainingMs);
            }
        } else {
            snap.gapRemainingMs = 0;
        }
        snap.rate = state.getRate();
        snap.queueLength = state.size();
        snap.ended = state.isEnded();
        return snap;
    }

    private void startProgressLoop() {
        handler.removeCallbacks(progressRunnable);
        if (!destroyed && prepared && mediaPlayer != null && playingIntent && !gapActive) {
            handler.postDelayed(progressRunnable, PROGRESS_INTERVAL_MS);
        }
    }

    private void stopProgressLoop() {
        handler.removeCallbacks(progressRunnable);
    }

    // -----------------------------------------------------------------------
    // MediaSession
    // -----------------------------------------------------------------------

    private void createMediaSession() {
        mediaSession = new MediaSession(this, "BornFluentAudio");
        mediaSession.setFlags(
            MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
        );
        mediaSession.setCallback(
            new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    play();
                }

                @Override
                public void onPlayFromMediaId(String mediaId, Bundle extras) {
                    handlePlayFromMediaId(mediaId);
                }

                @Override
                public void onPause() {
                    pause();
                }

                @Override
                public void onStop() {
                    pause();
                }

                @Override
                public void onSkipToNext() {
                    skipNext(playingIntent);
                }

                @Override
                public void onSkipToPrevious() {
                    skipPrevious();
                }

                @Override
                public void onSeekTo(long pos) {
                    seek(pos);
                }
            }
        );
        try {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            mediaSession.setSessionActivity(createContentIntent(flags));
        } catch (Exception ignored) {}
    }

    private void updateMediaSessionActive() {
        if (mediaSession == null) return;
        try {
            mediaSession.setActive(!state.isEmpty() && !state.isEnded());
        } catch (Exception ignored) {}
    }

    private void updateMediaSessionMetadata() {
        if (mediaSession == null) return;
        try {
            AudioQueueState.Entry entry = state.getCurrentEntry();
            if (entry == null) {
                mediaSession.setMetadata(
                    new MediaMetadata.Builder()
                        .putString(MediaMetadata.METADATA_KEY_TITLE, "BornFluent")
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, "BornFluent")
                        .putString(MediaMetadata.METADATA_KEY_ALBUM, "BornFluent")
                        .putLong(MediaMetadata.METADATA_KEY_DURATION, 0)
                        .build()
                );
                return;
            }
            long duration = currentDurationMs(entry);
            mediaSession.setMetadata(
                new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, nonEmpty(entry.title, "BornFluent"))
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, nonEmpty(entry.artist, "BornFluent"))
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, nonEmpty(entry.album, "BornFluent"))
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, duration)
                    .build()
            );
        } catch (Exception e) {
            Log.w(TAG, "Unable to update media metadata", e);
        }
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        try {
            AudioQueueState.Snapshot s = buildSnapshot();
            int playbackState;
            if (state.isEnded() || state.isEmpty()) {
                playbackState = PlaybackState.STATE_STOPPED;
            } else if (s.buffering && s.playing) {
                playbackState = PlaybackState.STATE_BUFFERING;
            } else if (s.playing) {
                playbackState = PlaybackState.STATE_PLAYING;
            } else {
                playbackState = PlaybackState.STATE_PAUSED;
            }
            long actions =
                PlaybackState.ACTION_PLAY |
                PlaybackState.ACTION_PAUSE |
                PlaybackState.ACTION_PLAY_PAUSE |
                PlaybackState.ACTION_STOP |
                PlaybackState.ACTION_SEEK_TO |
                PlaybackState.ACTION_SKIP_TO_NEXT |
                PlaybackState.ACTION_SKIP_TO_PREVIOUS;
            PlaybackState.Builder builder = new PlaybackState.Builder()
                .setActions(actions)
                .setState(playbackState, s.positionMs, s.playing ? (float) s.rate : 0f);
            mediaSession.setPlaybackState(builder.build());
        } catch (Exception e) {
            Log.w(TAG, "Unable to update playback state", e);
        }
    }

    // -----------------------------------------------------------------------
    // Foreground notification
    // -----------------------------------------------------------------------

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Audio playback",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("BornFluent audio playback controls");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        } catch (Exception e) {
            Log.w(TAG, "Unable to create notification channel", e);
        }
    }

    private void promoteToForeground() {
        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            inForeground = true;
        } catch (Exception e) {
            Log.e(TAG, "startForeground failed", e);
            inForeground = false;
        }
    }

    private void ensureForeground() {
        if (!inForeground && !destroyed) {
            promoteToForeground();
        }
    }

    private void updateNotification() {
        if (!inForeground || destroyed) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, buildNotification());
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to update notification", e);
        }
    }

    private Notification buildNotification() {
        AudioQueueState.Entry entry = state.getCurrentEntry();
        String title;
        String text;
        if (entry != null) {
            title = nonEmpty(entry.title, "BornFluent");
            String artist = nonEmpty(entry.artist, "BornFluent");
            String album = nonEmpty(entry.album, "");
            text = album.isEmpty() || album.equals(artist) ? artist : artist + " \u00b7 " + album;
        } else {
            title = "BornFluent";
            text = "Audio playback";
        }
        boolean playing = playingIntent && !state.isEnded() && !state.isEmpty();

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(this, CHANNEL_ID);
        } else {
            builder = new Notification.Builder(this);
            builder.setPriority(Notification.PRIORITY_LOW);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = createContentIntent(flags);
        PendingIntent prevIntent = createActionIntent(ACTION_PREV, 1, flags);
        PendingIntent toggleIntent = createActionIntent(playing ? ACTION_PAUSE : ACTION_PLAY, 2, flags);
        PendingIntent nextIntent = createActionIntent(ACTION_NEXT, 3, flags);
        int toggleIcon = playing ? R.drawable.ic_pause : R.drawable.ic_play;
        String toggleLabel = playing ? "Pause" : "Play";

        builder
            .setSmallIcon(R.drawable.ic_stat_audio)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(contentIntent)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(
                new Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_skip_previous),
                    "Previous",
                    prevIntent
                ).build()
            )
            .addAction(
                new Notification.Action.Builder(
                    Icon.createWithResource(this, toggleIcon),
                    toggleLabel,
                    toggleIntent
                ).build()
            )
            .addAction(
                new Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_skip_next),
                    "Next",
                    nextIntent
                ).build()
            );

        if (mediaSession != null) {
            builder.setStyle(
                new Notification.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            );
        }
        return builder.build();
    }

    private PendingIntent createContentIntent(int flags) {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) {
            launch = new Intent(this, MainActivity.class);
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, launch, flags);
    }

    private PendingIntent createActionIntent(String action, int requestCode, int flags) {
        Intent intent = new Intent(this, AudioPlaybackService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent, flags);
    }

    private static String nonEmpty(String value, String fallback) {
        return value == null || value.isEmpty() ? fallback : value;
    }

    // -----------------------------------------------------------------------
    // Listener dispatch
    // -----------------------------------------------------------------------

    private void emitStateChange() {
        AudioQueueState.Snapshot snap = buildSnapshot();
        for (Listener l : listeners) {
            try {
                l.onStateChange(snap);
            } catch (Exception e) {
                Log.w(TAG, "Listener onStateChange failed", e);
            }
        }
    }

    private void emitProgress() {
        AudioQueueState.Snapshot snap = buildSnapshot();
        for (Listener l : listeners) {
            try {
                l.onProgress(snap);
            } catch (Exception e) {
                Log.w(TAG, "Listener onProgress failed", e);
            }
        }
    }

    private void emitEntryChange(int index) {
        for (Listener l : listeners) {
            try {
                l.onEntryChange(index);
            } catch (Exception e) {
                Log.w(TAG, "Listener onEntryChange failed", e);
            }
        }
    }

    private void emitEnded() {
        for (Listener l : listeners) {
            try {
                l.onEnded();
            } catch (Exception e) {
                Log.w(TAG, "Listener onEnded failed", e);
            }
        }
    }

    private void emitError(String message, int index) {
        for (Listener l : listeners) {
            try {
                l.onError(message, index);
            } catch (Exception e) {
                Log.w(TAG, "Listener onError failed", e);
            }
        }
    }
}
