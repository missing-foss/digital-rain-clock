// SPDX-License-Identifier: Apache-2.0
package org.missing_foss.digitalrainclock;

import java.util.Calendar;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.IntSupplier;
import me.jxl.kiosk.plugins.KioskPlugin;
import me.jxl.kiosk.plugins.PluginHost;

/**
 * The falling-glyph clock screensaver. Kiosk Satellite owns when it shows;
 * this publishes the renderer, again when a setting that changes it does,
 * and again when night starts or ends, when it also tints the widgets.
 */
public final class DigitalRainClockPlugin implements KioskPlugin {
    static final String KEY = "digital_rain_clock";
    static final String TITLE = "Digital Rain Clock";
    static final String ENTRY = "clock/index.html";
    /** How Kiosk Satellite names this screensaver while it is on screen. */
    static final String VIEW = "plugin:digital-rain-clock:" + KEY;

    private final IntSupplier minuteOfDay;
    private final boolean tick;
    private PluginHost host;
    private Map<String, Object> settings;
    private Map<String, Object> published;
    private ScheduledExecutorService ticker;

    // What the host has told us, and the last decision.
    private NightRule.Sensor sensor = NightRule.Sensor.UNKNOWN;
    private Double lux;
    private boolean onScreen;
    private boolean night;
    // Where the last light reading came from, as the host names it, for the log.
    private String source = "";
    private String via = "";
    private boolean decided;
    private String tint;

    public DigitalRainClockPlugin() {
        this(() -> {
            Calendar now = Calendar.getInstance();
            return now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        }, true);
    }

    /** For the tests: a clock of their own, and no ticker thread. */
    DigitalRainClockPlugin(IntSupplier minuteOfDay, boolean tick) {
        this.minuteOfDay = minuteOfDay;
        this.tick = tick;
    }

    @Override
    public synchronized void start(PluginHost host, Map<String, Object> settings) {
        this.host = host;
        this.settings = settings;
        update();
        // Subscribe first, then read the current state, so no change falls between.
        try {
            host.subscribe("screensaver.view");
            host.subscribe("screensaver.appearance");
            host.subscribe("device.light");
            host.executeCommand("getLightLevel", Collections.emptyMap(), (ok, data, error) -> light(ok, data));
            host.executeCommand("getScreensaverAppearance", Collections.emptyMap(), (ok, data, error) -> {
                if (ok && data instanceof Map) appearance((Map<?, ?>) data);
            });
        } catch (RuntimeException | LinkageError e) {
            // An app without them: the time window decides, and nothing is tinted.
            log("night: host state unavailable, using the time window: " + e);
            sensor = NightRule.Sensor.ABSENT;
            update();
        }
        if (tick) {
            ticker = Executors.newSingleThreadScheduledExecutor(runnable -> {
                Thread thread = new Thread(runnable, "digital-rain-clock-night");
                thread.setDaemon(true);
                return thread;
            });
            // The rule is read every minute, for the time window.
            ticker.scheduleAtFixedRate(this::minute, 60, 60, TimeUnit.SECONDS);
        }
    }

    @Override
    public synchronized void configure(Map<String, Object> settings) {
        this.settings = settings;
        update();
    }

    /** The minute's check. */
    synchronized void minute() {
        update();
    }

    private synchronized void light(boolean ok, Object data) {
        if (host == null) return;
        Map<?, ?> reading = ok && data instanceof Map ? (Map<?, ?>) data : null;
        if (reading == null || !Boolean.TRUE.equals(reading.get("present"))) {
            sensor = NightRule.Sensor.ABSENT;
        } else {
            sensor = NightRule.Sensor.PRESENT;
            if (reading.get("lux") instanceof Number) lux = ((Number) reading.get("lux")).doubleValue();
        }
        source = reading != null && reading.get("source") != null ? String.valueOf(reading.get("source")) : "";
        via = "getLightLevel";
        update();
    }

    private synchronized void appearance(Map<?, ?> appearance) {
        if (host == null) return;
        // Only which screensaver is on screen, for the tint: the host's
        // night is its Clock's alone, never reported under this one.
        onScreen = VIEW.equals(appearance.get("view"));
        if (!onScreen) tint = null;
        update();
    }

    @Override
    public synchronized void execute(String command, Map<String, Object> arguments) {}

    @Override
    public synchronized void onEvent(String event, Map<String, Object> payload) {
        if (host == null || payload == null) return;
        if ("ks.device.light".equals(event) && payload.get("lux") instanceof Number) {
            sensor = NightRule.Sensor.PRESENT;
            lux = ((Number) payload.get("lux")).doubleValue();
            source = payload.get("source") != null ? String.valueOf(payload.get("source")) : "";
            via = "device.light";
            update();
        } else if ("ks.screensaver.appearance".equals(event)) {
            appearance(payload);
        } else if ("ks.screensaver.view".equals(event)) {
            boolean shown = VIEW.equals(payload.get("view"));
            // The host drops the tint when the screensaver leaves the screen,
            // so it is set again each time it comes back.
            if (!shown) tint = null;
            onScreen = shown;
            update();
        }
    }

    private void update() {
        if (host == null || settings == null) return;
        boolean was = night;
        night = NightRule.from(settings).night(sensor, lux, minuteOfDay.getAsInt(), night);
        // Each change, and the first decision: what decided it, so the plugin
        // log shows why the page turned night or day.
        if (!decided || night != was) {
            decided = true;
            log("night: " + (night ? "on" : "off") + " (sensor " + sensor.name().toLowerCase()
                    + (sensor == NightRule.Sensor.PRESENT ? ", " + lux + " lux" : "")
                    + (source.isEmpty() ? "" : ", source " + source)
                    + (via.isEmpty() ? "" : ", from " + via)
                    + (onScreen ? ", on screen" : ", off screen") + ")");
        }
        Map<String, Object> options = ClockOptions.from(settings, night);
        // Publishing recreates the page, so only on a change.
        if (!options.equals(published)) {
            Map<String, Object> page = options;
            Object before = published == null ? null : published.get("night");
            // Night starting or ending on screen: the new page fades from the
            // look it replaces. Off screen the next showing just wears the new one.
            if (onScreen && before != null && !before.equals(options.get("night")) && sameButNight(published, options)) {
                page = new LinkedHashMap<>(options);
                page.put("fade", true);
            }
            host.publishScreensaverAsset(KEY, TITLE, ENTRY, page);
            published = options;
        }
        String wanted = night ? ClockOptions.nightColour(settings) : null;
        if (!onScreen || (wanted == null ? tint == null : wanted.equals(tint))) return;
        try {
            if (wanted != null) {
                host.executeCommand("setScreensaverTint", Collections.singletonMap("color", wanted), (ok, data, error) -> {
                    if (!ok) log("night: tint refused: " + error);
                });
            } else {
                host.executeCommand("clearScreensaverTint", Collections.emptyMap(), (ok, data, error) -> {});
            }
            tint = wanted;
        } catch (RuntimeException | LinkageError e) {
            log("night: tint unavailable: " + e);
            onScreen = false;
        }
    }

    /** Whether two option sets differ in night alone. Any other change redraws at once, without a fade. */
    private static boolean sameButNight(Map<String, Object> a, Map<String, Object> b) {
        Map<String, Object> x = new LinkedHashMap<>(a);
        Map<String, Object> y = new LinkedHashMap<>(b);
        x.remove("night");
        y.remove("night");
        return x.equals(y);
    }

    private void log(String message) {
        try {
            host.log(message);
        } catch (RuntimeException e) {
            // Logging must never stop the clock.
        }
    }

    @Override
    public synchronized void stop() {
        // Kiosk Satellite removes the renderer, the tint and the subscriptions when the session ends.
        if (ticker != null) ticker.shutdownNow();
        ticker = null;
        host = null;
        published = null;
        tint = null;
    }
}
