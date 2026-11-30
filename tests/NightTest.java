// SPDX-License-Identifier: Apache-2.0
package org.missing_foss.digitalrainclock;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import me.jxl.kiosk.plugins.PluginHost;

/** Night: the rule, the night look it picks, the fade between looks and the widget tint. */
public final class NightTest {
    /** A host with the night commands, answering at once. */
    static class Host implements PluginHost {
        final List<String> subscribed = new ArrayList<>();
        final List<String> commands = new ArrayList<>();
        Map<String, Object> light = map("present", true, "lux", 20.0);
        Map<String, Object> appearance = map("view", null, "night", false);
        Map<String, Object> options;
        int publications;

        public void publishScreensaverAsset(String key, String title, String entry, Map<String, Object> data) {
            options = new HashMap<>(data);
            publications++;
        }
        public void subscribe(String event) { subscribed.add(event); }
        public void executeCommand(String command, Map<String, Object> arguments, CommandCallback callback) {
            commands.add(arguments.isEmpty() ? command : command + " " + arguments.get("color"));
            if (command.equals("getLightLevel")) callback.onResult(light != null, light, light != null ? null : "failed");
            else if (command.equals("getScreensaverAppearance")) callback.onResult(true, appearance, null);
            else callback.onResult(true, null, null);
        }
        public void showWindow(String title, String message, String buttonLabel) { throw new AssertionError("no window"); }
        public void hideWindow() {}
        public void log(String message) {}

        String lastTint() {
            for (int i = commands.size() - 1; i >= 0; i--) {
                if (commands.get(i).contains("ScreensaverTint")) return commands.get(i);
            }
            return null;
        }
    }

    /** An app from before the night commands: SDK defaults throw. */
    static final class OldHost implements PluginHost {
        Map<String, Object> options;
        public void publishScreensaverAsset(String key, String title, String entry, Map<String, Object> data) {
            options = new HashMap<>(data);
        }
        public void showWindow(String title, String message, String buttonLabel) {}
        public void hideWindow() {}
        public void log(String message) {}
    }

    static Map<String, Object> map(Object... pairs) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
        return m;
    }

    static int clock = 14 * 60;

    static Map<String, Object> defaults() {
        return new HashMap<>();
    }

    static void rule() {
        NightRule.Sensor on = NightRule.Sensor.PRESENT;
        NightRule light = NightRule.from(defaults());
        assert light.enabled && light.byLight && light.darkBelow == 5 : "on, by the light sensor, 5 lux by default";
        assert light.night(on, 5.0, clock, false) && !light.night(on, 5.1, clock, false);
        assert light.night(on, 6.25, clock, true) && !light.night(on, 6.3, clock, true) : "the hysteresis";
        assert light.night(NightRule.Sensor.ABSENT, null, 23 * 60, false) : "no sensor: the time window";
        assert !NightRule.from(map("nightMode", false)).night(on, 0.0, 23 * 60, true) : "Night mode off: always day";
        NightRule window = NightRule.from(map("nightBy", "Time window"));
        assert window.night(on, 500.0, 23 * 60, false) && !window.night(on, 0.0, 7 * 60, false);
    }

    static void options() {
        Map<String, Object> day = ClockOptions.from(map("colour", "Amber", "speed", "Fast"), false);
        Map<String, Object> night = ClockOptions.from(map("colour", "Amber", "speed", "Fast"), true);
        assert Boolean.FALSE.equals(day.get("night")) && Boolean.TRUE.equals(night.get("night"));
        assert "Amber".equals(night.get("colour")) && "Fast".equals(night.get("speed")) : "the day settings pass as they are";
        assert "#822222".equals(night.get("nightColour")) : "the stock Clock's night red by default";
        assert "#123456".equals(ClockOptions.nightColour(map("nightColour", "#123456")));
        assert "#822222".equals(ClockOptions.nightColour(map("nightColour", "red"))) : "a bad colour falls back";
    }

    static boolean night(Host host) {
        return Boolean.TRUE.equals(host.options.get("night"));
    }

    static void plugin() {
        Host host = new Host();
        DigitalRainClockPlugin plugin = new DigitalRainClockPlugin(() -> clock, false);
        Map<String, Object> settings = defaults();
        plugin.start(host, settings);
        assert host.subscribed.contains("screensaver.view") && host.subscribed.contains("screensaver.appearance")
                && host.subscribed.contains("device.light") : host.subscribed;
        assert !night(host) : "20 lux: day";

        plugin.onEvent("ks.device.light", map("lux", 3.0));
        assert night(host) : "dark: night";
        assert !host.options.containsKey("fade") : "off screen, no fade: the next showing wears the new look";
        assert host.lastTint() == null : "no tint while the screensaver is not on screen";

        plugin.onEvent("ks.screensaver.view", map("view", DigitalRainClockPlugin.VIEW));
        assert "setScreensaverTint #822222".equals(host.lastTint()) : "on screen at night: the widgets in the night colour";

        plugin.onEvent("ks.device.light", map("lux", 7.0));
        assert !night(host) && Boolean.TRUE.equals(host.options.get("fade")) : "day on screen: a fade from the night look";
        assert "clearScreensaverTint".equals(host.lastTint());

        int published = host.publications;
        plugin.onEvent("ks.device.light", map("lux", 6.0));
        assert host.publications == published : "6 lux by day: still day, nothing published";

        settings = map("speed", "Fast");
        plugin.configure(settings);
        assert host.publications == published + 1 && !host.options.containsKey("fade")
                : "a settings change redraws at once, without a fade";

        plugin.onEvent("ks.device.light", map("lux", 1.0));
        assert night(host) && Boolean.TRUE.equals(host.options.get("fade"));
        published = host.publications;
        plugin.minute();
        assert host.publications == published : "the fade is not republished on its own";

        settings = map("speed", "Calm", "nightMode", false);
        plugin.configure(settings);
        assert !night(host) && !host.options.containsKey("fade") : "night and another setting changed together: no fade";
        assert "clearScreensaverTint".equals(host.lastTint()) : "Night mode off: the widgets keep their own colours";

        plugin.stop();
        published = host.publications;
        plugin.onEvent("ks.device.light", map("lux", 0.0));
        plugin.minute();
        assert host.publications == published : "nothing after stop";
    }

    static void hostNightIgnored() {
        // Kiosk Satellite's night is its Clock's alone: a night: true in the
        // appearance, even under this screensaver, doesn't make it night.
        Host host = new Host();
        host.light = map("present", true, "lux", 300.0);
        host.appearance = map("view", DigitalRainClockPlugin.VIEW, "night", true);
        DigitalRainClockPlugin plugin = new DigitalRainClockPlugin(() -> clock, false);
        plugin.start(host, defaults());
        assert !night(host) : "300 lux: day, whatever the host says";
        plugin.onEvent("ks.device.light", map("lux", 2.0));
        assert night(host) : "the room goes dark: night";
        plugin.stop();
    }

    static void withoutSensor() {
        Host host = new Host();
        host.light = map("present", false, "lux", null);
        clock = 23 * 60;
        DigitalRainClockPlugin plugin = new DigitalRainClockPlugin(() -> clock, false);
        plugin.start(host, defaults());
        assert night(host) : "no sensor, 23:00: night by the window";
        clock = 7 * 60;
        plugin.minute();
        assert !night(host) : "07:00: day, at the minute's check";
        plugin.stop();

        OldHost old = new OldHost();
        clock = 23 * 60;
        plugin = new DigitalRainClockPlugin(() -> clock, false);
        plugin.start(old, defaults());
        assert Boolean.TRUE.equals(old.options.get("night")) : "without the host's commands, the window decides";
        plugin.stop();
        clock = 14 * 60;
    }

    public static void main(String[] args) {
        rule();
        options();
        plugin();
        hostNightIgnored();
        withoutSensor();
        System.out.println("NightTest: ok");
    }
}
