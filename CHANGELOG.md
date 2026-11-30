# Changelog

## 0.2.0

- Night mode, on by default: when the room goes dark the rain turns a dim red (#822222), half as bright and at Calm speed, while the time stays clear. The corner widgets and At a Glance row turn the same red. Day and night cross-fade over three seconds, and the rain never stops.
- The light sensor decides, at 5 lux like the stock Clock, or a time window (22:00 to 07:00) if you prefer. A tablet without a light sensor uses the window. Everything is in the new **Night** settings.
- The clock now asks for the **host.read** permission, to read the light sensor and which screensaver is on screen. It reads nothing else.
- Needs Kiosk Satellite 2026.11.6 or newer.
