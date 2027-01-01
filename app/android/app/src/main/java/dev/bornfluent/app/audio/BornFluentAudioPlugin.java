package dev.bornfluent.app.audio;

import android.Manifest;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;

import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Capacitor plugin exposing the native Android audio queue to the JS
 * NativeAudioEngine. Commands are forwarded to {@link AudioPlaybackService}
 * (which owns playback) and service events are forwarded to JS via
 * notifyListeners on the main thread.
 */
@CapacitorPlugin(name = "BornFluentAudio")
public class BornFluentAudioPlugin extends Plugin implements AudioPlaybackService.Listener {

    private static final String TAG = "BornFluentAudioPlugin";

    private interface ServiceAction {
        void run(AudioPlaybackService service, PluginCall call);
    }

    private static final class PendingAction {
        final ServiceAction action;
        final PluginCall call;

        PendingAction(ServiceAction action, PluginCall call) {
            this.action = action;
            this.call = call;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ArrayDeque<PendingAction> pending = new ArrayDeque<>();

    private Context appContext;
    private AudioPlaybackService service;
    private ServiceConnection connection;
    private boolean bound = false;
    private boolean listenerAttached = false;
    private boolean pluginDestroyed = false;
    private boolean notificationPermissionRequested = false;

    // Text-to-speech synthesis for queue entries without a stored audio clip
    // (e.g. vocab car mode's English meanings).
    private TextToSpeech tts;
    /** 0 = not initialised, 1 = initialising, 2 = ready, 3 = unavailable. */
    private int ttsStatus = 0;
    private final List<Runnable> ttsWaiters = new ArrayList<>();
    private final Map<String, PluginCall> speechCalls = new HashMap<>();
    private final Map<String, File> speechFiles = new HashMap<>();
    private final Map<String, File> speechTargets = new HashMap<>();

    @Override
    public void load() {
        ensureAppContext();
        runOnMain(
            new Runnable() {
                @Override
                public void run() {
                    ensureService();
                }
            }
        );
    }

    @Override
    public void handleOnDestroy() {
        runOnMain(
            new Runnable() {
                @Override
                public void run() {
                    pluginDestroyed = true;
                    if (service != null && listenerAttached) {
                        service.removeListener(BornFluentAudioPlugin.this);
                        listenerAttached = false;
                    }
                    service = null;
                    shutdownTts();
                    // Unbind only; playback intentionally continues in the
                    // started foreground service when the activity is gone.
                    if (bound && appContext != null && connection != null) {
                        try {
                            appContext.unbindService(connection);
                        } catch (Exception ignored) {}
                    }
                    bound = false;
                    pending.clear();
                }
            }
        );
    }

    // -----------------------------------------------------------------------
    // Capacitor methods
    // -----------------------------------------------------------------------

    @PluginMethod
    public void loadQueue(final PluginCall call) {
        String entriesJson = call.getString("entries");
        final List<AudioQueueState.Entry> entries = new ArrayList<>();
        try {
            if (entriesJson != null && !entriesJson.trim().isEmpty()) {
                JSONArray arr = new JSONArray(entriesJson);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    entries.add(
                        new AudioQueueState.Entry(
                            o.optString("id", ""),
                            o.optString("url", ""),
                            o.optLong("startMs", 0),
                            o.optLong("endMs", 0),
                            o.optLong("gapAfterMs", 0),
                            o.optString("title", ""),
                            o.optString("artist", "BornFluent"),
                            o.optString("album", "BornFluent"),
                            o.optString("artworkUrl", ""),
                            o.optString("groupKey", ""),
                            o.optString("storyKey", "")
                        )
                    );
                }
            }
        } catch (Exception e) {
            call.reject("Invalid queue entries: " + e.getMessage());
            return;
        }

        Double startDouble = call.getDouble("startIndex", 0.0);
        final int startIndex = startDouble != null ? startDouble.intValue() : 0;
        Double rateDouble = call.getDouble("rate", 1.0);
        final double rate = rateDouble != null && rateDouble > 0 ? rateDouble : 1.0;

        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    requestForegroundStart();
                    c.resolve(snapshotResult(svc.loadQueue(entries, startIndex, rate)));
                }
            },
            call
        );
    }

    @PluginMethod
    public void play(final PluginCall call) {
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    requestForegroundStart();
                    c.resolve(snapshotResult(svc.play()));
                }
            },
            call
        );
    }

    @PluginMethod
    public void pause(final PluginCall call) {
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    c.resolve(snapshotResult(svc.pause()));
                }
            },
            call
        );
    }

    @PluginMethod
    public void seek(final PluginCall call) {
        Double posDouble = call.getDouble("positionMs", 0.0);
        final long positionMs = posDouble != null ? posDouble.longValue() : 0L;
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    c.resolve(snapshotResult(svc.seek(positionMs)));
                }
            },
            call
        );
    }

    @PluginMethod
    public void setRate(final PluginCall call) {
        Double rateDouble = call.getDouble("rate", 1.0);
        double parsed = rateDouble != null ? rateDouble : 1.0;
        final double rate = parsed > 0 ? parsed : 1.0;
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    c.resolve(snapshotResult(svc.setRate(rate)));
                }
            },
            call
        );
    }

    @PluginMethod
    public void next(final PluginCall call) {
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    boolean playing = svc.getState().playing;
                    c.resolve(snapshotResult(svc.skipNext(playing)));
                }
            },
            call
        );
    }

    @PluginMethod
    public void previous(final PluginCall call) {
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    c.resolve(snapshotResult(svc.skipPrevious()));
                }
            },
            call
        );
    }

    /** Reports the system bar / cutout insets in CSS pixels (edge-to-edge layout). */
    @PluginMethod
    public void getSafeAreaInsets(final PluginCall call) {
        if (getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("top", 0);
            ret.put("bottom", 0);
            call.resolve(ret);
            return;
        }
        getActivity().runOnUiThread(
            new Runnable() {
                @Override
                public void run() {
                    JSObject ret = new JSObject();
                    try {
                        View decor = getActivity().getWindow().getDecorView();
                        WindowInsets wi = decor.getRootWindowInsets();
                        float density = getContext().getResources().getDisplayMetrics().density;
                        int top = 0;
                        int bottom = 0;
                        if (wi != null) {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                Insets insets = wi.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                                top = insets.top;
                                bottom = insets.bottom;
                            } else {
                                top = wi.getSystemWindowInsetTop();
                                bottom = wi.getSystemWindowInsetBottom();
                            }
                        }
                        ret.put("top", top / density);
                        ret.put("bottom", bottom / density);
                    } catch (Exception e) {
                        ret.put("top", 0);
                        ret.put("bottom", 0);
                    }
                    call.resolve(ret);
                }
            }
        );
    }

    @PluginMethod
    public void excludeMediaFromBackup(final PluginCall call) {
        // Android Auto Backup / device transfer rules exclude the app-private
        // media directory (see res/xml/backup_rules.xml + data_extraction_rules.xml).
        try {
            JSObject res = new JSObject();
            res.put("excluded", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to update backup exclusion", e);
        }
    }

    @PluginMethod
    public void synthesizeSpeech(final PluginCall call) {
        final String text = call.getString("text");
        final String lang = call.getString("lang", "en-US");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Missing speech text");
            return;
        }
        ensureAppContext();
        if (appContext == null) {
            call.reject("Text-to-speech context unavailable");
            return;
        }
        final String safeLang = lang != null && !lang.trim().isEmpty() ? lang.trim() : "en-US";
        final File dir = new File(appContext.getCacheDir(), "speech");
        if (!dir.exists() && !dir.mkdirs()) {
            call.reject("Unable to create speech cache directory");
            return;
        }
        String key = speechCacheKey(text.trim(), safeLang);
        final File target = new File(dir, key + ".wav");
        if (target.exists() && target.length() > 0) {
            JSObject res = new JSObject();
            res.put("url", Uri.fromFile(target).toString());
            call.resolve(res);
            return;
        }
        runOnMain(
            new Runnable() {
                @Override
                public void run() {
                    synthesizeSpeechOnMain(call, text.trim(), safeLang, target);
                }
            }
        );
    }

    private static String speechCacheKey(String text, String lang) {
        String raw = lang + "|" + text;
        long hash = 1469598103934665603L;
        for (int i = 0; i < raw.length(); i++) {
            hash ^= raw.charAt(i);
            hash *= 1099511628211L;
        }
        return Long.toHexString(hash);
    }

    private void synthesizeSpeechOnMain(
        final PluginCall call,
        final String text,
        final String lang,
        final File target
    ) {
        if (ttsStatus == 2 && tts != null) {
            startSynthesis(call, text, lang, target);
            return;
        }
        if (ttsStatus == 3) {
            call.reject("Text-to-speech unavailable");
            return;
        }
        final Runnable waiter =
            new Runnable() {
                @Override
                public void run() {
                    if (ttsStatus == 2 && tts != null) {
                        startSynthesis(call, text, lang, target);
                    } else {
                        call.reject("Text-to-speech unavailable");
                    }
                }
            };
        ttsWaiters.add(waiter);
        if (ttsStatus == 0) {
            ttsStatus = 1;
            tts =
                new TextToSpeech(
                    appContext,
                    new TextToSpeech.OnInitListener() {
                        @Override
                        public void onInit(final int status) {
                            runOnMain(
                                new Runnable() {
                                    @Override
                                    public void run() {
                                        if (status == TextToSpeech.SUCCESS && tts != null) {
                                            ttsStatus = 2;
                                            tts.setOnUtteranceProgressListener(
                                                new UtteranceProgressListener() {
                                                    @Override
                                                    public void onStart(String utteranceId) {}

                                                    @Override
                                                    public void onDone(String utteranceId) {
                                                        finishSynthesis(utteranceId);
                                                    }

                                                    @Override
                                                    public void onError(String utteranceId) {
                                                        failSynthesis(utteranceId);
                                                    }

                                                    @Override
                                                    public void onError(String utteranceId, int errorCode) {
                                                        failSynthesis(utteranceId);
                                                    }
                                                }
                                            );
                                        } else {
                                            ttsStatus = 3;
                                        }
                                        List<Runnable> waiters = new ArrayList<>(ttsWaiters);
                                        ttsWaiters.clear();
                                        for (Runnable r : waiters) r.run();
                                    }
                                }
                            );
                        }
                    }
                );
        }
    }

    private void startSynthesis(
        final PluginCall call,
        final String text,
        final String lang,
        final File target
    ) {
        if (tts == null) {
            call.reject("Text-to-speech unavailable");
            return;
        }
        final String utteranceId = "speech-" + System.nanoTime();
        File temp = new File(target.getParentFile(), target.getName() + "." + utteranceId + ".wav");
        try {
            Locale locale = Locale.forLanguageTag(lang);
            int available = tts.isLanguageAvailable(locale);
            if (available < TextToSpeech.LANG_AVAILABLE) {
                locale = Locale.US;
            }
            tts.setLanguage(locale);
            speechCalls.put(utteranceId, call);
            speechFiles.put(utteranceId, temp);
            speechTargets.put(utteranceId, target);
            int result = tts.synthesizeToFile(text, null, temp, utteranceId);
            if (result != TextToSpeech.SUCCESS) {
                cleanupSynthesis(utteranceId, false);
                call.reject("Failed to start speech synthesis");
            }
        } catch (Exception e) {
            cleanupSynthesis(utteranceId, false);
            call.reject(e.getMessage() != null ? e.getMessage() : "Speech synthesis failed");
        }
    }

    private void finishSynthesis(String utteranceId) {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (utteranceId == null) return;
                    PluginCall call = speechCalls.get(utteranceId);
                    File temp = speechFiles.get(utteranceId);
                    File target = speechTargets.get(utteranceId);
                    speechCalls.remove(utteranceId);
                    speechTargets.remove(utteranceId);
                    speechFiles.remove(utteranceId);
                    if (call == null || temp == null || target == null) {
                        if (temp != null && temp.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            temp.delete();
                        }
                        return;
                    }
                    boolean ok = temp.exists() && temp.length() > 0;
                    if (ok && target.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        target.delete();
                    }
                    if (ok && !temp.renameTo(target)) {
                        target = temp;
                    } else if (!ok) {
                        try {
                            call.reject("Speech synthesis produced no audio");
                        } catch (Exception ignored) {}
                        return;
                    }
                    try {
                        JSObject res = new JSObject();
                        res.put("url", Uri.fromFile(target).toString());
                        call.resolve(res);
                    } catch (Exception e) {
                        try {
                            call.reject("Speech synthesis failed");
                        } catch (Exception ignored) {}
                    }
                }
            }
        );
    }

    private void failSynthesis(String utteranceId) {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (utteranceId == null) return;
                    PluginCall call = speechCalls.get(utteranceId);
                    cleanupSynthesis(utteranceId, false);
                    if (call == null) return;
                    try {
                        call.reject("Speech synthesis failed");
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    private void cleanupSynthesis(String utteranceId, boolean rejectCall) {
        PluginCall call = speechCalls.remove(utteranceId);
        File temp = speechFiles.remove(utteranceId);
        speechTargets.remove(utteranceId);
        if (temp != null && temp.exists()) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
        }
        if (rejectCall && call != null) {
            try {
                call.reject("Speech synthesis cancelled");
            } catch (Exception ignored) {}
        }
    }

    private void shutdownTts() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
        ttsStatus = 0;
        List<Runnable> waiters = new ArrayList<>(ttsWaiters);
        ttsWaiters.clear();
        for (Runnable r : waiters) r.run();
        for (String id : new ArrayList<>(speechCalls.keySet())) {
            failSynthesis(id);
        }
    }

    @PluginMethod
    public void openUrl(final PluginCall call) {
        final String raw = call.getString("url");
        JSObject ret = new JSObject();
        if (raw == null || raw.trim().isEmpty()) {
            ret.put("opened", false);
            call.resolve(ret);
            return;
        }
        ensureAppContext();
        if (appContext == null) {
            ret.put("opened", false);
            call.resolve(ret);
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(raw.trim()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appContext.startActivity(intent);
            ret.put("opened", true);
        } catch (Exception e) {
            ret.put("opened", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void setSystemBarsLight(final PluginCall call) {
        final boolean light = Boolean.TRUE.equals(call.getBoolean("light", true));
        runOnMain(
            new Runnable() {
                @Override
                public void run() {
                    if (getActivity() == null) {
                        call.resolve();
                        return;
                    }
                    try {
                        WindowCompat.getInsetsController(
                                getActivity().getWindow(),
                                getActivity().getWindow().getDecorView()
                            )
                            .setAppearanceLightStatusBars(light);
                        WindowCompat.getInsetsController(
                                getActivity().getWindow(),
                                getActivity().getWindow().getDecorView()
                            )
                            .setAppearanceLightNavigationBars(light);
                    } catch (Exception ignored) {}
                    call.resolve();
                }
            }
        );
    }

    @PluginMethod
    public void getState(final PluginCall call) {
        runWithService(
            new ServiceAction() {
                @Override
                public void run(AudioPlaybackService svc, PluginCall c) {
                    c.resolve(snapshotResult(svc.getState()));
                }
            },
            call
        );
    }

    // -----------------------------------------------------------------------
    // Service binding / command queue
    // -----------------------------------------------------------------------

    private void runOnMain(Runnable runnable) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            runnable.run();
        } else {
            mainHandler.post(runnable);
        }
    }

    private void ensureAppContext() {
        if (appContext != null) return;
        Context ctx = null;
        try {
            ctx = getContext();
        } catch (Exception ignored) {}
        if (ctx == null) {
            try {
                ctx = getActivity();
            } catch (Exception ignored) {}
        }
        if (ctx != null) {
            appContext = ctx.getApplicationContext();
        }
    }

    private void requestForegroundStart() {
        ensureAppContext();
        if (appContext == null) return;
        ensureNotificationPermission();
        try {
            ContextCompat.startForegroundService(appContext, new Intent(appContext, AudioPlaybackService.class));
        } catch (Exception e) {
            Log.w(TAG, "startForegroundService failed", e);
        }
    }

    private void ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33 || notificationPermissionRequested) return;
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        notificationPermissionRequested = true;
        final android.app.Activity activity = getActivity();
        if (activity == null) return;
        runOnMain(
            new Runnable() {
                @Override
                public void run() {
                    try {
                        activity.requestPermissions(
                            new String[] {Manifest.permission.POST_NOTIFICATIONS},
                            4107
                        );
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    private void runWithService(final ServiceAction action, final PluginCall call) {
        Runnable task = new Runnable() {
            @Override
            public void run() {
                ensureAppContext();
                if (appContext == null) {
                    call.reject("Audio service context unavailable");
                    return;
                }
                if (service != null) {
                    try {
                        action.run(service, call);
                    } catch (Exception e) {
                        Log.w(TAG, "Audio command failed", e);
                        call.reject(e.getMessage() != null ? e.getMessage() : "Audio command failed");
                    }
                    return;
                }
                pending.add(new PendingAction(action, call));
                ensureService();
            }
        };
        runOnMain(task);
    }

    private void ensureService() {
        ensureAppContext();
        if (appContext == null) return;

        if (service == null) {
            AudioPlaybackService existing = AudioPlaybackService.getInstance();
            if (existing != null) {
                attachService(existing);
            }
        }
        if (service != null) {
            flushPending();
        }

        if (!bound && service == null) {
            if (connection == null) {
                connection = new ServiceConnection() {
                    @Override
                    public void onServiceConnected(ComponentName name, IBinder binder) {
                        bound = true;
                        if (binder instanceof AudioPlaybackService.LocalBinder) {
                            AudioPlaybackService svc = ((AudioPlaybackService.LocalBinder) binder).getService();
                            attachService(svc);
                            flushPending();
                        }
                    }

                    @Override
                    public void onServiceDisconnected(ComponentName name) {
                        if (service != null && listenerAttached) {
                            service.removeListener(BornFluentAudioPlugin.this);
                        }
                        listenerAttached = false;
                        service = null;
                    }

                    @Override
                    public void onBindingDied(ComponentName name) {
                        if (service != null && listenerAttached) {
                            service.removeListener(BornFluentAudioPlugin.this);
                        }
                        listenerAttached = false;
                        service = null;
                        bound = false;
                    }

                    @Override
                    public void onNullBinding(ComponentName name) {
                        bound = false;
                    }
                };
            }
            Intent bindIntent = new Intent(appContext, AudioPlaybackService.class);
            try {
                bound = appContext.bindService(bindIntent, connection, Context.BIND_AUTO_CREATE);
            } catch (Exception e) {
                Log.w(TAG, "bindService failed", e);
                bound = false;
            }
        }

        try {
            ContextCompat.startForegroundService(appContext, new Intent(appContext, AudioPlaybackService.class));
        } catch (Exception e) {
            Log.w(TAG, "startForegroundService failed", e);
        }

        // Fallback in case bindService returned false but the started service
        // instance came up anyway: attach and flush pending commands shortly.
        if (service == null) {
            mainHandler.postDelayed(
                new Runnable() {
                    @Override
                    public void run() {
                        if (service == null) {
                            AudioPlaybackService existing = AudioPlaybackService.getInstance();
                            if (existing != null) {
                                attachService(existing);
                                flushPending();
                            }
                        }
                    }
                },
                100
            );
        }
    }

    private void attachService(AudioPlaybackService svc) {
        if (svc == null) return;
        if (service != svc) {
            if (service != null && listenerAttached) {
                service.removeListener(this);
            }
            service = svc;
            listenerAttached = false;
        }
        if (!listenerAttached) {
            service.addListener(this);
            listenerAttached = true;
        }
    }

    private void flushPending() {
        if (service == null) return;
        while (!pending.isEmpty()) {
            PendingAction p = pending.poll();
            if (p == null) continue;
            try {
                p.action.run(service, p.call);
            } catch (Exception e) {
                Log.w(TAG, "Pending audio command failed", e);
                try {
                    p.call.reject(e.getMessage() != null ? e.getMessage() : "Audio command failed");
                } catch (Exception ignored) {}
            }
        }
    }

    // -----------------------------------------------------------------------
    // Service events -> JS listeners (main thread)
    // -----------------------------------------------------------------------

    @Override
    public void onStateChange(AudioQueueState.Snapshot snapshot) {
        postSnapshotEvent("stateChange", snapshot);
    }

    @Override
    public void onProgress(AudioQueueState.Snapshot snapshot) {
        postSnapshotEvent("progress", snapshot);
    }

    @Override
    public void onEntryChange(final int index) {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (pluginDestroyed) return;
                    try {
                        JSObject data = new JSObject();
                        data.put("index", index);
                        notifyListeners("entryChange", data);
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    @Override
    public void onEnded() {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (pluginDestroyed) return;
                    try {
                        notifyListeners("ended", new JSObject());
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    @Override
    public void onError(final String message, final int index) {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (pluginDestroyed) return;
                    try {
                        JSObject data = new JSObject();
                        data.put("message", message);
                        data.put("index", index);
                        notifyListeners("error", data);
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    private void postSnapshotEvent(final String eventName, final AudioQueueState.Snapshot snapshot) {
        mainHandler.post(
            new Runnable() {
                @Override
                public void run() {
                    if (pluginDestroyed) return;
                    try {
                        JSObject data = new JSObject();
                        data.put("snapshot", snapshotToJS(snapshot));
                        notifyListeners(eventName, data);
                    } catch (Exception ignored) {}
                }
            }
        );
    }

    private static JSObject snapshotToJS(AudioQueueState.Snapshot s) {
        JSObject o = new JSObject();
        o.put("playing", s.playing);
        o.put("buffering", s.buffering);
        o.put("index", s.index);
        o.put("positionMs", s.positionMs);
        o.put("durationMs", s.durationMs);
        o.put("gapRemainingMs", s.gapRemainingMs);
        o.put("rate", s.rate);
        o.put("queueLength", s.queueLength);
        o.put("ended", s.ended);
        return o;
    }

    private static JSObject snapshotResult(AudioQueueState.Snapshot s) {
        JSObject res = new JSObject();
        res.put("snapshot", snapshotToJS(s));
        return res;
    }
}
