// SPDX-License-Identifier: Apache-2.0
// The page script, clock.js, run against a stand-in canvas that records how
// it pre-draws its glyph atlases: the night look reaches the page, and a
// fade builds both looks.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'assets', 'clock');
const Rain = require(path.join(dir, 'rain.js'));
const script = fs.readFileSync(path.join(dir, 'clock.js'), 'utf8');

// A 2D context that records each fillText with the state it was drawn in.
function context(canvas) {
  const state = { fillStyle: '#000', globalAlpha: 1, shadowBlur: 0, shadowColor: '', font: '', textAlign: '', textBaseline: '' };
  const stack = [];
  const ctx = {
    canvas,
    texts: [],
    save() { stack.push({ ...state }); },
    restore() { Object.assign(state, stack.pop()); },
    fillText(text) { ctx.texts.push({ text, fillStyle: state.fillStyle, globalAlpha: state.globalAlpha, shadowBlur: state.shadowBlur }); },
    fillRect() {},
    translate() {},
    scale() {},
    draws: [],
    drawImage(img, sx, sy) { ctx.draws.push({ img, sx, sy }); },
    getImageData: () => ({ data: [] }),
  };
  for (const key of Object.keys(state)) {
    Object.defineProperty(ctx, key, { get: () => state[key], set: (v) => { state[key] = v; } });
  }
  return ctx;
}

function canvas() {
  const c = { width: 0, height: 0, style: {}, listeners: {}, addEventListener(name, fn) { c.listeners[name] = fn; } };
  c.ctx = context(c);
  c.getContext = () => c.ctx;
  return c;
}

// Runs the page with these options and returns every canvas it made.
function page(options) {
  const made = [];
  const screen = canvas();
  const context = {
    window: {
      innerWidth: 640, innerHeight: 400, devicePixelRatio: 1,
      matchMedia: () => ({ matches: false }),
      addEventListener() {},
    },
    document: { hidden: false, addEventListener() {},
      getElementById: (id) => (id === 'rain' ? screen : null),
      createElement: () => { const c = canvas(); made.push(c); return c; },
    },
    location: { hash: '#' + encodeURIComponent(JSON.stringify(options)) },
    performance: { now: () => 0 },
    setTimeout() {},
    clearTimeout() {},
    Date,
    Math,
    Rain,
  };
  vm.runInNewContext(script, context);
  // The atlases: every drawn canvas but the 24 by 24 ones of the font check.
  return made.filter((c) => c.ctx.texts.length > 0 && c.width !== 24);
}

const BASE = { glyphs: 'Digits only', colour: 'Green', speed: 'Fast', nightColour: '#822222', drift: false };
const hue = (style) => Number(/^hsl\((\d+)/.exec(style)[1]);
const rain = (atlas) => atlas.ctx.texts.filter((t) => t.shadowBlur === 0);
const lit = (atlas) => atlas.ctx.texts.filter((t) => t.shadowBlur > 0);

test('by day: one atlas, in the day colour', () => {
  const atlases = page({ ...BASE, night: false });
  assert.strictEqual(atlases.length, 1);
  assert.strictEqual(hue(rain(atlases[0])[0].fillStyle), Rain.PRESETS.Green[0]);
});

test("at night: the night colour, the rain as the night look says (lighter, at half the day's luminance), the time as bright as by day", () => {
  const [day] = page({ ...BASE, night: false });
  const atlases = page({ ...BASE, night: true });
  assert.strictEqual(atlases.length, 1, 'no fade asked: one atlas');
  const [night] = atlases;
  assert.strictEqual(hue(rain(night)[0].fillStyle), 0, 'the night red');
  const dayRain = rain(day), nightRain = rain(night);
  assert.strictEqual(nightRain.length, dayRain.length);
  const look = Rain.look({ ...BASE, night: true }, true);
  const light = (style) => Number(/,(\d+)%\)$/.exec(style)[1]);
  nightRain.forEach((t, i) => {
    assert.ok(Math.abs(t.globalAlpha - dayRain[i].globalAlpha * look.dim) < 1e-9, `rain glyph ${i}: the night dim`);
    // The trail's levels are lifted; a stream's head stays its near-white.
    const head = light(dayRain[i].fillStyle) === 92;
    assert.strictEqual(light(t.fillStyle), head ? 92 : Math.min(95, light(dayRain[i].fillStyle) + look.lift), `rain glyph ${i}: the night lift`);
  });
  assert.deepStrictEqual(lit(night).map((t) => t.globalAlpha), lit(day).map((t) => t.globalAlpha), 'the time unchanged');
});

test('a fade builds both looks: the one it replaces and its own', () => {
  const atlases = page({ ...BASE, night: true, fade: true });
  assert.strictEqual(atlases.length, 2);
  const hues = atlases.map((a) => hue(rain(a)[0].fillStyle)).sort((a, b) => a - b);
  assert.deepStrictEqual(hues, [0, Rain.PRESETS.Green[0]]);
});

// Runs the page as a new WebView does: laid out at 0 by 0 first, so its
// first frame has no cells, then resized to its real size.
function laidOutLate(options, w, h, reduced = false) {
  const screen = canvas();
  const listeners = {}, timers = [];
  const win = {
    innerWidth: 0, innerHeight: 0, devicePixelRatio: 1,
    matchMedia: () => ({ matches: reduced }),
    addEventListener(name, fn) { listeners[name] = fn; },
  };
  const context = {
    window: win,
    document: { hidden: false, addEventListener() {}, getElementById: (id) => (id === 'rain' ? screen : null), createElement: () => canvas() },
    location: { hash: '#' + encodeURIComponent(JSON.stringify(options)) },
    performance: { now: () => 0 },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout(id) { timers[id - 1] = () => {}; },
    Date, Math, Rain,
  };
  vm.runInNewContext(script, context);
  win.innerWidth = w; win.innerHeight = h;
  listeners.resize();
  screen.ctx.draws.length = 0;
  timers.shift()();   // the first frame at the real size
  return screen;
}

for (const reduced of [false, true]) test(`a page that replaces another keeps the time formed, also when laid out after its first frame${reduced ? ', with reduced motion (no cross-fade)' : ''}`, () => {
  const options = { ...BASE, glyphs: 'Digits only', night: true, fade: true };
  const screen = laidOutLate(options, 640, 400, reduced);
  // cell is 10 at 640 by 400: the lit time is the atlas's row LEVELS * 2 + 1.
  const litRow = (8 * 2 + 1) * 10;
  const litDraws = screen.ctx.draws.filter((d) => d.sy === litRow).length;
  const now = new Date();
  const stencil = Rain.stencil(Rain.timeText(now, false), 64, 40, 0, 0);
  const cells = stencil.filter(Boolean).length;
  // Drawn twice while fading (the look it replaces and its own).
  assert.ok(litDraws >= cells, `the whole time lit at once: ${litDraws} lit draws for ${cells} cells`);
});

// A GPU canvas whose context is lost comes back blank. The page must notice
// its atlases were wiped and draw them again, or it copies empty cells for good.
test('wiped atlases are drawn again within the check interval, and on a restored context', () => {
  const made = [];
  let now = 0;
  const timers = [];
  let wiped = false;
  const make = () => {
    const c = canvas();
    // A wiped canvas reads back transparent; a drawn one opaque.
    c.ctx.getImageData = () => ({ data: [0, 0, 0, wiped && c.ctx.texts.length && c.wipedAt === undefined ? 0 : 255] });
    made.push(c);
    return c;
  };
  const screen = canvas();
  const context = {
    window: { innerWidth: 640, innerHeight: 400, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener() {} },
    document: { hidden: false, addEventListener() {}, getElementById: (id) => (id === 'rain' ? screen : null), createElement: make },
    location: { hash: '#' + encodeURIComponent(JSON.stringify({ ...BASE, night: false })) },
    performance: { now: () => now },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout(id) { timers[id - 1] = () => {}; },
    Date, Math, Rain,
  };
  vm.runInNewContext(script, context);
  const atlases = () => made.filter((c) => c.ctx.texts.length > 0 && c.width !== 24).length;
  const before = atlases();
  assert.strictEqual(before, 1, 'one atlas by day');
  // Frames run, nothing wiped: no rebuild.
  for (let i = 0; i < 5; i++) { now += 1000; timers.shift()(); }
  assert.strictEqual(atlases(), before, 'an intact atlas is not drawn again');
  // The context is lost and restored: every canvas made so far reads blank.
  wiped = true;
  now += 2500; timers.shift()();
  assert.strictEqual(atlases(), before + 1, 'drawn again at the next check');
  // The restored-context event draws them again at once too.
  screen.listeners.contextrestored();
  assert.strictEqual(atlases(), before + 2, 'drawn again on contextrestored');
});

// A page whose window gets its size after the first frame, with no resize
// event to follow, or that starts hidden: it must still size its canvas and
// draw as soon as it is shown.
function bare(options) {
  const screen = canvas();
  const timers = [], doc = {};
  const win = { innerWidth: 0, innerHeight: 0, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener(name, fn) { win[name] = fn; } };
  const context = {
    window: win,
    document: { hidden: true, addEventListener(name, fn) { doc[name] = fn; }, getElementById: (id) => (id === 'rain' ? screen : null), createElement: () => canvas() },
    location: { hash: '#' + encodeURIComponent(JSON.stringify(options)) },
    performance: { now: () => 0 },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout(id) { timers[id - 1] = null; },
    Date, Math, Rain,
  };
  vm.runInNewContext(script, context);
  return { screen, timers, doc, win, context };
}

test('laid out after its start with no resize event: the next frame sizes the canvas', () => {
  const { screen, timers, win } = bare({ ...BASE, night: true });
  assert.deepStrictEqual([screen.width, screen.height], [0, 0], 'sized 0 by 0 at its start');
  win.innerWidth = 640; win.innerHeight = 400;
  timers.filter(Boolean).pop()();
  assert.deepStrictEqual([screen.width, screen.height], [640, 400]);
});

test('started hidden: shown, it draws at once, and only one frame loop runs', () => {
  const { screen, timers, doc, context } = bare({ ...BASE, night: true });
  context.window.innerWidth = 640; context.window.innerHeight = 400;
  screen.ctx.draws = [];
  screen.ctx.drawImage = () => screen.ctx.draws.push(1);
  context.document.hidden = false;
  doc.visibilitychange();
  assert.ok(screen.ctx.draws.length > 0, 'drawn on being shown, not at the next slowed timer');
  assert.strictEqual(timers.filter(Boolean).length, 1, 'the slowed timer is replaced, not doubled');
});
