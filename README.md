<p align="center"><img src="assets/icon.png" width="128" alt="Digital Rain Clock icon"></p>

<p align="center"><a href="https://ko-fi.com/missingfoss"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a></p>

# Digital Rain Clock

A falling-glyph screensaver for [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite). Columns of half-width katakana and digits rain down a black screen, and the current time forms out of the rain: a cell inside a digit lights up when a stream passes through it, so each new minute builds itself in a few seconds.


<!-- screenshots:start -->
## Screenshots

<p align="center"><img src="docs/screenshots/green.webp" alt="Digital Rain Clock at 22:47. Every setting at its default"><br><sub>Every setting at its default</sub></p>

<table>
<tr><td width="50%" valign="top"><img src="docs/screenshots/amber.webp" alt="Digital Rain Clock at 22:47. Colour: Amber"><br><sub>Colour: Amber</sub></td><td width="50%" valign="top"><img src="docs/screenshots/ice.webp" alt="Digital Rain Clock at 22:47. Colour: Ice"><br><sub>Colour: Ice</sub></td></tr>
<tr><td width="50%" valign="top"><img src="docs/screenshots/custom-colour.webp" alt="Digital Rain Clock at 22:47. Colour: Custom · Custom colour: #C77DFF"><br><sub>Colour: Custom · Custom colour: #C77DFF</sub></td><td width="50%" valign="top"><img src="docs/screenshots/rain-only.webp" alt="Digital Rain Clock at 22:47. Time: Rain only"><br><sub>Time: Rain only</sub></td></tr>
<tr><td width="50%" valign="top"><img src="docs/screenshots/digits-only.webp" alt="Digital Rain Clock at 22:47. Glyphs: Digits only"><br><sub>Glyphs: Digits only</sub></td><td width="50%" valign="top"><img src="docs/screenshots/twelve-hour.webp" alt="Digital Rain Clock at 22:47. Clock: 12-hour"><br><sub>Clock: 12-hour</sub></td></tr>
<tr><td width="50%" valign="top"><img src="docs/screenshots/forming.webp" alt="Digital Rain Clock, animated. Every setting at its default"><br><sub>Every setting at its default</sub></td></tr>
<tr><td colspan="2" align="center"><img src="docs/screenshots/small-screen.webp" width="480" alt="Digital Rain Clock at 22:47. 960 × 480 screen · Every setting at its default"><br><sub>960 × 480 screen · Every setting at its default</sub></td></tr>
</table>

All at 22:47, with Slow drift off; every other setting at its default. Regenerate with `python3 tools/screenshots.py`.
<!-- screenshots:end -->

## Requirements

Android 7.0 or newer, on any device where Kiosk Satellite can show a screensaver. (An Echo Dot running Kiosk Satellite has no screen, so no screensaver.) Kiosk Satellite 2026.11.6 or newer.

## Settings

Under **Plugin Manager → Digital Rain Clock**:

- **Time**: formed in the rain (the default), or rain only;
- **Colour**: green, amber, ice, or a **Custom colour** of your own. The time itself stays a pale near-white, so any colour reads;
- **Speed**: calm, normal or fast;
- **Glyphs**: katakana and digits, or digits only. A device whose fonts lack the katakana gets digits only by itself, rather than empty boxes;
- **Clock**: 24-hour, or 12-hour (no AM/PM);
- **Slow drift**: moves the time by a cell each minute, so it never sits on the same spot for long.

Under **Night**:

- **Night mode**, on by default: at night the rain takes the **Night: colour** (#822222 by default), half as bright and at Calm speed, while the time keeps its brightness. The corner widgets and At a Glance row take the same colour. Day and night cross-fade over three seconds;
- **Decide by**: **Light sensor** (night at or below **Dark below**, 5 lux by default, and day again above it by a quarter, as the stock Clock does) or **Time window** (**From** 22:00 **To** 07:00 by default). A tablet without a light sensor uses the time window.

Kiosk Satellite's own Night mode belongs to its Clock screensaver alone, by design: it isn't reported to plugin screensavers, so **Decide by** is what decides.

Choose **Digital Rain Clock** under **Screensaver → Screensaver mode**. The glyphs come from the system's fonts; nothing is shipped. The rain is drawn from glyphs prepared once, at 30 frames a second, falling to 20 or 15 by itself on a device that can't keep up, and climbing back when it can.

## Installation

### Community Plugins (Recommended)

Digital Rain Clock is listed in [Community Plugins](https://kiosksatellite.com/plugins/). Use the button below to open it in your Kiosk Satellite and install it.

[![Install in Kiosk Satellite](https://kiosksatellite.com/img/badges/plugin-add.svg)](https://kiosksatellite.com/redirect/plugin/?repository=missing-foss/digital-rain-clock)

Or search for `Digital Rain Clock` in **Settings > Plugin Manager > Browse plugins** in Kiosk Satellite.

### Manual

1. Open **Settings > Plugin Manager** in Kiosk Satellite and turn on **Enable Plugins**.
2. Choose **Add plugin**, paste `https://github.com/missing-foss/digital-rain-clock` and choose **Preview**.
3. Review the plugin and choose **Trust and install**.

### From a ZIP

For testing, build the ZIP (below) and use **Plugin Manager → Developer Tools → Install from ZIP**. Each CI run also keeps the package as its `digital-rain-clock-plugin` artifact; the downloaded file installs as it is, without unzipping.

## Data

Digital Rain Clock sends no data anywhere and makes no network request. Besides its own files, it reads the light sensor and which screensaver is on screen, for Night mode; that is why it asks for the **host.read** permission. It reads nothing else through it.

## Develop

You need Python 3, JDK 17 or newer, Node.js 18 or newer, and an Android SDK with a platform and build-tools (`ANDROID_HOME` set).

```sh
python3 tools/test.py                            # every test
python3 tools/build.py --android-platform 35     # dist/digital-rain-clock-<version>.zip
```

`tools/test.py` runs:

- the plugin against the SDK without a device;
- the rain's own logic (`assets/clock/rain.js`: the digits, the stencil, the lighting, the frame-rate rule, the katakana check) in Node;
- the build tools' own tests.

`tools/screenshots.py` renders the Screenshots above from `assets/clock/` at a fixed time, and rewrites their captions from the settings each shot uses. It needs Chromium (or Chrome) and ffmpeg with libwebp; run it again when the face changes.

The icon's source is `art/icon.svg`. Render it with `rsvg-convert -w 256 -h 256 art/icon.svg -o assets/icon.png`.

## Support

Digital Rain Clock is free. If you enjoy the rain and you'd like to support its development, you can on [Ko-fi](https://ko-fi.com/missingfoss).

## Licence

[Apache-2.0](LICENSE), as the plugin template and SDK it builds on.
