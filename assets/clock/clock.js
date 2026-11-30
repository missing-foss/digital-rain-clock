// SPDX-License-Identifier: Apache-2.0
// The screensaver: draws the rain on a canvas, with the time forming out of
// it. rain.js decides what lights; this draws it, from glyphs pre-drawn once
// into an atlas, at 30, 20 or 15 frames a second as the device allows. At
// night it wears the night look (rain.js, look); when night starts or ends
// on screen, the new page cross-fades from the other look.
// Kiosk Satellite passes the settings in the URL fragment and recreates the
// page when they change.
(function () {
  'use strict';
  var options = {};
  try { options = JSON.parse(decodeURIComponent(location.hash.slice(1) || '%7B%7D')); } catch (_) {}

  var night = options.night === true;
  var showTime = options.time !== 'Rain only';
  var twelve = options.clock === '12-hour';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var slow = reduced ? 0.4 : 1;
  // The look this page wears, and while fading the one it replaces.
  var to = Rain.look(options, night);
  var from = options.fade === true && !reduced ? Rain.look(options, !night) : null;
  var fadeStart = null;
  // A page that replaces another on screen keeps the time formed through
  // the switch: its cells are lit at once, and again after any resize while
  // the fade runs. A new WebView is laid out after the first frame, and the
  // resize rebuilds the rain, which otherwise lost the time and formed it
  // again from the rain, slowly (a minute and more at night's Calm).
  // With reduced motion there is no cross-fade, but the time is kept all the same.
  var formTime = options.fade === true;

  var canvas = document.getElementById('rain');
  var ctx = canvas.getContext('2d');
  var GLYPH_FONT = '"Noto Sans Mono CJK JP", "Noto Sans CJK JP", "Droid Sans Fallback", monospace';

  // Whether the device's fonts draw every katakana: each glyph's pixels
  // against those of a codepoint no font has, and against nothing.
  function render(ch) {
    var c = document.createElement('canvas');
    c.width = 24; c.height = 24;
    var x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.font = '20px ' + GLYPH_FONT;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(ch, 12, 12);
    return Array.prototype.join.call(x.getImageData(0, 0, 24, 24).data, ',');
  }
  var kana = options.glyphs !== 'Digits only' && Rain.kanaDraws(render);
  var glyphs = Rain.pool(kana);

  var W, H, cell, cols, rows, state, mask = null, maskKey = '';
  var atlasTo, atlasFrom = null, slots = {};
  var LEVELS = 8;     // brightness steps of the rain
  var CHECK_MS = 2000;    // how often the atlases are checked for a wipe

  // Every glyph pre-drawn once: the rain in LEVELS brightness steps, mirrored
  // and not, plus a near-white head and the lit time with its glow. A frame
  // then only copies from here: no text drawing, no live blur.
  function buildAtlas(l) {
    var HUE = l.hue, SAT = l.sat;
    var kinds = LEVELS * 2 + 2;    // rain levels, mirrored rain levels, head, lit
    var atlas = document.createElement('canvas');
    atlas.width = cell * glyphs.length;
    atlas.height = cell * kinds;
    var a = atlas.getContext('2d');
    a.font = '500 ' + Math.round(cell * 0.86) + 'px ' + GLYPH_FONT;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    glyphs.forEach(function (g, gi) {
      slots[g] = gi;
      var cx = gi * cell + cell / 2;
      for (var k = 0; k < kinds; k++) {
        var cy = k * cell + cell / 2;
        a.save();
        a.shadowBlur = 0;
        if (k < LEVELS * 2) {
          var b = ((k % LEVELS) + 1) / LEVELS;
          a.globalAlpha = Math.min(1, 0.15 + b) * (showTime ? 0.55 : 1) * l.dim;
          a.fillStyle = 'hsl(' + HUE + ',' + SAT + '%,' + Math.min(95, Math.round(18 + 42 * b) + l.lift) + '%)';
          if (k >= LEVELS && g > '9') { a.translate(cx, cy); a.scale(-1, 1); a.fillText(g, 0, 0); a.restore(); continue; }
        } else if (k === LEVELS * 2) {
          a.globalAlpha = (showTime ? 0.7 : 1) * l.dim;
          a.fillStyle = 'hsl(' + HUE + ',40%,92%)';
        } else {
          // The time: a soft block behind a near-white, glowing glyph.
          a.globalAlpha = 0.34;
          a.fillStyle = 'hsl(' + HUE + ',' + SAT + '%,32%)';
          a.fillRect(gi * cell, k * cell, cell, cell);
          a.globalAlpha = 1;
          a.shadowColor = 'hsl(' + HUE + ',' + SAT + '%,55%)';
          a.shadowBlur = cell * 0.45;
          a.fillStyle = 'hsl(' + HUE + ',' + Math.round(SAT * 0.5) + '%,92%)';
        }
        a.fillText(g, cx, cy);
        a.restore();
      }
    });
    return atlas;
  }

  // Whether an atlas still holds its glyphs. A GPU canvas whose context is
  // lost comes back empty: every atlas is wiped, and the page would go on
  // copying blank cells, with no rain and no time. One pixel answers: the
  // corner of the first glyph's lit cell, always filled by its soft block.
  function atlasOk(atlas) {
    var d = atlas.getContext('2d').getImageData(1, (LEVELS * 2 + 1) * cell + 1, 1, 1).data;
    return d.length < 4 || d[3] > 0;
  }
  var checked = 0;
  function rebuildAtlases() {
    atlasTo = buildAtlas(to);
    atlasFrom = from ? buildAtlas(from) : null;
  }

  // About 64 columns on a landscape tablet; whole cells, whole pixels.
  function resize() {
    var dpr = window.devicePixelRatio || 1;
    W = canvas.width = Math.round(window.innerWidth * dpr);
    H = canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    cell = Math.max(10, Math.round(Math.min(window.innerWidth / 64, window.innerHeight / 38))) * dpr;
    cols = Math.ceil(W / cell);
    rows = Math.ceil(H / cell);
    state = Rain.create(cols, rows, glyphs, Math.random);
    maskKey = '';
    atlasTo = buildAtlas(to);
    atlasFrom = from ? buildAtlas(from) : null;
  }

  function draw(p) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (atlasFrom && p < 1) {
      cells(atlasFrom, 1 - p);
      cells(atlasTo, p);
    } else {
      cells(atlasTo, 1);
    }
    ctx.globalAlpha = 1;
  }

  // Every cell from this atlas, at this share of its brightness.
  function cells(atlas, share) {
    for (var x = 0; x < cols; x++) {
      var mirror = state.drops[x].mirror;
      for (var y = 0; y < rows; y++) {
        var i = y * cols + x, lit = state.lit[i], t = Rain.trail(state, x, y);
        if (t.b < 0.02 && lit < 0.02) continue;     // dark: nothing to draw
        var row;
        if (lit > 0.3 || (lit >= t.b && lit > 0.02)) { row = LEVELS * 2 + 1; ctx.globalAlpha = Math.min(1, 0.35 + lit) * share; }
        else if (t.head) { row = LEVELS * 2; ctx.globalAlpha = share; }
        else { row = (mirror ? LEVELS : 0) + Math.min(LEVELS - 1, Math.floor(t.b * LEVELS)); ctx.globalAlpha = share; }
        ctx.drawImage(atlas, slots[state.glyph[i]] * cell, row * cell, cell, cell, x * cell, y * cell, cell, cell);
      }
    }
  }

  // The frame loop: work out the stencil once a minute, step the rain by
  // the real time passed, draw, and adapt the frame rate to what the device
  // manages. The median of the last frames' work decides.
  var fps = Rain.RATES[0], work = [], last = performance.now(), timer = null;
  function frame() {
    timer = null;
    var start = performance.now();
    // The canvas must match the window: a page laid out after its start, with
    // no resize event to follow, drew on a 0 by 0 canvas and showed nothing.
    var dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(window.innerWidth * dpr) || canvas.height !== Math.round(window.innerHeight * dpr)) resize();
    var dt = Math.min(0.1, (start - last) / 1000);
    last = start;
    var now = new Date();
    var key = showTime ? Rain.timeText(now, twelve) + (options.drift === false ? '' : Rain.drift(now).join(',')) : '';
    if (key !== maskKey) {
      maskKey = key;
      var d = options.drift === false ? [0, 0] : Rain.drift(now);
      mask = showTime ? Rain.stencil(Rain.timeText(now, twelve), cols, rows, d[0], d[1]) : null;
      if (formTime && mask) mask.forEach(function (on, i) { if (on) state.lit[i] = 1; });
    }
    if (fadeStart === null) fadeStart = start;
    var p = from ? Rain.fadeProgress(start - fadeStart, reduced) : 1;
    if (from && p >= 1) from = atlasFrom = null;    // done: one atlas again
    if (start - checked >= CHECK_MS) {
      checked = start;
      if (!atlasOk(atlasTo) || (atlasFrom && !atlasOk(atlasFrom))) rebuildAtlases();
    }
    if (formTime && start - fadeStart >= Rain.FADE_MS) formTime = false;
    var speed = (from ? from.speed + (to.speed - from.speed) * p : to.speed) * slow;
    Rain.step(state, dt, speed, mask, Math.random);
    draw(p);
    work.push(performance.now() - start);
    if (work.length > 30) work.shift();
    var next = Rain.adaptRate(fps, work);
    if (next !== fps) { fps = next; work = []; }
    timer = setTimeout(frame, Math.max(0, 1000 / fps - (performance.now() - start)));
  }

  // A page started hidden has its timers slowed by the browser, a frame a
  // second or one a minute. Shown, it draws at once and runs at its rate.
  function wake() {
    if (document.hidden) return;
    if (timer !== null) clearTimeout(timer);
    last = performance.now();
    frame();
  }
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);

  window.addEventListener('resize', resize);
  // A lost context is restored blank: draw the glyphs again at once.
  canvas.addEventListener('contextrestored', rebuildAtlases);
  resize();
  frame();
}());
