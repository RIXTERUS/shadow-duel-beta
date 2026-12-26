// game.js v2 — rendering, input, networking (PeerJS), main loop
(function () {
'use strict';
const Sim = window.Sim, W = Sim.W, H = Sim.H, GY = Sim.GY, A = Sim.A, B = Sim.B;
const STEP = 1000 / 60, PI2 = Math.PI * 2;
const $ = function (id) { return document.getElementById(id); };
const cv = $('cv'), ctx = cv.getContext('2d');
const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
if (isTouch) document.body.classList.add('touch');

let mode = 'menu';          // menu | host | guest | bot | local2p | gallery
let S = null, V = null;     // S = simulation (host / local), V = snapshot to draw
let me = 0;
let acc = 0, last = performance.now(), shake = 0, flash = 0, ping = 0, lastRx = 0, debug = false;
let peer = null, conn = null, ai = null;
let rem = { h: 0, p: 0, ts: 0 }, lastInput = 0;
let fx = [], ghosts = [], embers = [];
const trails = [[], []];
let L = null;               // pre-rendered background layers
const PAD = 60;

// ------------------------------------------------------------------ canvas size / background
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const s = Math.min(vw / W, vh / H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.style.width = Math.round(W * s) + 'px';
  cv.style.height = Math.round(H * s) + 'px';
  cv.width = Math.max(2, Math.round(W * s * dpr));
  cv.height = Math.max(2, Math.round(H * s * dpr));
  makeLayers();
}
function layer(wWorld) {
  const sx = cv.width / W;
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(wWorld * sx)); c.height = cv.height;
  const g = c.getContext('2d');
  g.setTransform(sx, 0, 0, sx, 0, 0);
  return { c: c, g: g };
}
function poly(g, col, pts) {
  g.fillStyle = col; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath(); g.fill();
}
function ridge(g, base, amp, seed, step, col, top) {
  let s = seed; const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const pts = [[-PAD, GY]];
  let y = base;
  for (let x = -PAD; x <= W + PAD + step; x += step) {
    y = base - amp * (0.25 + 0.75 * rnd());
    pts.push([x, y]);
  }
  pts.push([W + PAD, GY]);
  const gr = g.createLinearGradient(0, base - amp, 0, GY);
  gr.addColorStop(0, top); gr.addColorStop(1, col);
  g.fillStyle = gr; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const m = pts[i], n = pts[i + 1];
    g.quadraticCurveTo(m[0], m[1], (m[0] + n[0]) / 2, (m[1] + n[1]) / 2);
  }
  g.lineTo(W + PAD, GY); g.closePath(); g.fill();
}
function torii(g, cx, base, hw, h, col) {
  const pw = 15, top = base - h;
  g.fillStyle = col;
  g.fillRect(cx - hw - pw / 2, top, pw, h); g.fillRect(cx + hw - pw / 2, top, pw, h);
  g.fillRect(cx - hw - pw / 2 - 8, top + 38, hw * 2 + pw + 16, 10);
  g.beginPath();
  g.moveTo(cx - hw - 62, top - 8); g.quadraticCurveTo(cx, top + 16, cx + hw + 62, top - 8);
  g.lineTo(cx + hw + 52, top + 7); g.quadraticCurveTo(cx, top + 30, cx - hw - 52, top + 7);
  g.closePath(); g.fill();
  g.fillRect(cx - hw - 40, top + 10, hw * 2 + 80, 8);
}
function pagoda(g, x, base, sc, col) {
  g.fillStyle = col;
  for (let i = 0; i < 4; i++) {
    const y = base - i * 26 * sc, w = (52 - i * 9) * sc;
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.5, y - 5 * sc, x, y - 14 * sc);
    g.quadraticCurveTo(x + w * 0.5, y - 5 * sc, x + w, y); g.closePath(); g.fill();
    g.fillRect(x - (w - 10 * sc) * 0.6, y, (w - 10 * sc) * 1.2, 12 * sc);
  }
  g.fillRect(x - 1.5 * sc, base - 4 * 26 * sc - 18 * sc, 3 * sc, 20 * sc);
}
function makeLayers() {
  const sx = cv.width / W;
  let seed = 11;
  const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // sky
  const sky = layer(W), g = sky.g;
  const sg = g.createLinearGradient(0, 0, 0, GY);
  sg.addColorStop(0, '#0d0620'); sg.addColorStop(0.35, '#3a1a4f'); sg.addColorStop(0.62, '#a3345a');
  sg.addColorStop(0.84, '#ee6a3e'); sg.addColorStop(1, '#ffc16a');
  g.fillStyle = sg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = 0.15 + rnd() * 0.6; const r = rnd() * 1.3 + 0.3;
    g.fillRect(rnd() * W, rnd() * GY * 0.5, r, r);
  }
  g.globalAlpha = 1;
  const glow = g.createRadialGradient(500, GY - 110, 10, 500, GY - 110, 300);
  glow.addColorStop(0, 'rgba(255,238,190,1)'); glow.addColorStop(0.2, 'rgba(255,196,120,.8)');
  glow.addColorStop(0.55, 'rgba(255,120,80,.25)'); glow.addColorStop(1, 'rgba(255,90,70,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, GY);
  g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(500, GY - 110, 70, 0, PI2); g.fill();
  g.fillStyle = 'rgba(255,170,110,.18)';
  for (let i = 0; i < 6; i++) g.fillRect(0, 70 + i * 38 + rnd() * 10, W, 2 + rnd() * 3);
  // far hills + pagoda
  const far = layer(W + PAD * 2), fg = far.g; fg.translate(PAD, 0);
  ridge(fg, GY - 120, 95, 5, 70, '#5a2a56', '#9a4560');
  pagoda(fg, 150, GY - 118, 0.8, '#47204f');
  ridge(fg, GY - 70, 80, 9, 55, '#33163f', '#5a2a56');
  // near layer: torii gate + mist + pines
  const near = layer(W + PAD * 2), ng = near.g; ng.translate(PAD, 0);
  ridge(ng, GY - 28, 50, 21, 45, '#1d0d2b', '#2b1239');
  torii(ng, 500, GY - 18, 118, 270, '#26102f');
  ng.fillStyle = 'rgba(255,255,255,.05)'; torii(ng, 500, GY - 18, 118, 270, 'rgba(255,200,170,.06)');
  const mist = ng.createLinearGradient(0, GY - 90, 0, GY);
  mist.addColorStop(0, 'rgba(255,170,120,0)'); mist.addColorStop(0.7, 'rgba(255,150,110,.22)'); mist.addColorStop(1, 'rgba(255,130,100,.1)');
  ng.fillStyle = mist; ng.fillRect(-PAD, GY - 90, W + PAD * 2, 90);
  ng.strokeStyle = '#10081a'; ng.lineCap = 'round';
  for (let s = 0; s < 2; s++) {                       // pine branches in the corners
    const dir = s ? -1 : 1, x0 = s ? W + PAD : -PAD;
    for (let b = 0; b < 3; b++) {
      ng.lineWidth = 7 - b * 1.6; ng.beginPath(); ng.moveTo(x0, 40 + b * 28);
      ng.quadraticCurveTo(x0 + dir * 90, 30 + b * 24, x0 + dir * (170 - b * 25), 60 + b * 38); ng.stroke();
      ng.lineWidth = 2;
      for (let k = 0; k < 14; k++) {
        const t = k / 13, px = x0 + dir * (20 + t * (150 - b * 25)), py = 40 + b * 28 + Math.sin(t * 3) * 14 + t * 30;
        ng.beginPath(); ng.moveTo(px, py); ng.lineTo(px + dir * 9, py + 14); ng.moveTo(px, py); ng.lineTo(px - dir * 3, py + 15); ng.stroke();
      }
    }
  }
  // floor
  const fl = layer(W), fg2 = fl.g;
  const gr = fg2.createLinearGradient(0, GY - 6, 0, H);
  gr.addColorStop(0, '#3a1c36'); gr.addColorStop(0.18, '#241226'); gr.addColorStop(1, '#07030a');
  fg2.fillStyle = gr; fg2.fillRect(0, GY - 6, W, H - GY + 6);
  const refl = fg2.createRadialGradient(500, GY + 6, 4, 500, GY + 6, 330);
  refl.addColorStop(0, 'rgba(255,190,120,.55)'); refl.addColorStop(0.4, 'rgba(255,120,90,.2)'); refl.addColorStop(1, 'rgba(255,100,80,0)');
  fg2.save(); fg2.beginPath(); fg2.rect(0, GY - 6, W, H); fg2.clip();
  fg2.translate(500, GY + 6); fg2.scale(1, 0.22); fg2.translate(-500, -(GY + 6));
  fg2.fillStyle = refl; fg2.fillRect(0, GY - 400, W, 800); fg2.restore();
  fg2.strokeStyle = 'rgba(0,0,0,.45)'; fg2.lineWidth = 1.2;
  for (let k = 0, y = GY + 7; y < H; k++, y += 7 * Math.pow(1.32, k)) { fg2.beginPath(); fg2.moveTo(0, y); fg2.lineTo(W, y); fg2.stroke(); }
  for (let x0 = -700; x0 <= W + 700; x0 += 82) {
    fg2.beginPath(); fg2.moveTo(480 + (x0 - 480) * 0.9, GY); fg2.lineTo(480 + (x0 - 480) * 3.4, H); fg2.stroke();
  }
  fg2.strokeStyle = 'rgba(255,190,130,.16)';
  for (let k = 0, y = GY + 8; y < H; k++, y += 7 * Math.pow(1.32, k)) { fg2.beginPath(); fg2.moveTo(0, y + 1); fg2.lineTo(W, y + 1); fg2.stroke(); }
  fg2.fillStyle = 'rgba(255,190,130,.5)'; fg2.fillRect(0, GY - 6, W, 2);
  // vignette
  const vg = layer(W), vgg = vg.g;
  const vr = vgg.createRadialGradient(W / 2, H * 0.5, H * 0.35, W / 2, H * 0.5, W * 0.62);
  vr.addColorStop(0, 'rgba(0,0,0,0)'); vr.addColorStop(1, 'rgba(5,0,12,.62)');
  vgg.fillStyle = vr; vgg.fillRect(0, 0, W, H);
  L = { sky: sky.c, far: far.c, near: near.c, floor: fl.c, vig: vg.c, sx: sx };
  if (!embers.length) for (let i = 0; i < 34; i++) embers.push({ x: Math.random() * W, y: Math.random() * H, vx: 0.2 + Math.random() * 0.5, vy: -0.15 - Math.random() * 0.35, r: 0.8 + Math.random() * 1.8, ph: Math.random() * 6 });
}

// ------------------------------------------------------------------ sound
let ac = null, nbuf = null;
function audioInit() {
  try {
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); }
    if (ac && ac.state === 'suspended') ac.resume();
  } catch (e) { /* no sound */ }
}
function tone(f0, f1, d, type, vol) {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
}
function noise(d, vol, f0, f1) {
  if (!ac || ac.state !== 'running') return;
  if (!nbuf) {
    nbuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.6), ac.sampleRate);
    const a = nbuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  }
  const t = ac.currentTime, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = nbuf; fl.type = 'bandpass'; fl.Q.value = 0.9;
  fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  s.connect(fl); fl.connect(g); g.connect(ac.destination); s.start(t); s.stop(t + d + 0.02);
}
function snd(k, big) {
  switch (k) {
    case 'hit': noise(big ? 0.2 : 0.12, big ? 0.55 : 0.38, 2200, 260); tone(big ? 170 : 220, 45, big ? 0.24 : 0.14, 'sawtooth', big ? 0.2 : 0.12); break;
    case 'blk': noise(0.07, 0.25, 3200, 1800); tone(520, 300, 0.07, 'square', 0.06); break;
    case 'ko': tone(170, 30, 0.7, 'sawtooth', 0.25); noise(0.4, 0.5, 1800, 120); break;
    case 'thud': tone(95, 35, 0.16, 'sine', 0.28); noise(0.08, 0.15, 500, 120); break;
    case 'sw': noise(0.09, 0.1, 900, 2600); break;
    case 'dash': noise(0.18, 0.14, 500, 2600); break;
    case 'cast': tone(260, 900, 0.3, 'sine', 0.14); noise(0.25, 0.14, 600, 3000); break;
    case 'throw': noise(0.1, 0.2, 2200, 6000); tone(900, 1500, 0.06, 'triangle', 0.05); break;
    case 'clash': noise(0.15, 0.4, 3000, 800); tone(700, 200, 0.14, 'square', 0.08); break;
  }
}

// ------------------------------------------------------------------ effects
function spark(x, y, n, col, spd) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * PI2, v = (1 + Math.random() * 3.2) * spd;
    fx.push({ t: 'p', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, l: 14 + Math.random() * 12, m: 26, c: col, r: 2 + Math.random() * 3 });
  }
}
function dust(x, n, big) {
  for (let i = 0; i < n; i++) {
    const d = i % 2 ? 1 : -1;
    fx.push({ t: 'd', x: x + (Math.random() - 0.5) * 16, y: GY + 2, vx: d * (0.5 + Math.random() * (big ? 2.6 : 1.4)), vy: -Math.random() * (big ? 1.2 : 0.7),
      l: 22 + Math.random() * 14, m: 36, r: (big ? 9 : 6) + Math.random() * 5 });
  }
}
function float(x, y, txt, col, size) { fx.push({ t: 'f', x: x, y: y, vy: -1.3, l: 46, m: 46, txt: txt, c: col, size: size || 22 }); }
function onEvents(ev) {
  if (!ev) return;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    switch (e.k) {
      case 'hit': {
        const big = e.big, d = e.dir || 1;
        fx.push({ t: 'b', x: e.x, y: e.y, dir: d, big: big, l: big ? 14 : 10, m: big ? 14 : 10 });
        spark(e.x, e.y, big ? 18 : 10, '#ffe9a8', big ? 1.7 : 1);
        fx.push({ t: 'r', x: e.x, y: e.y, r: 6, l: 11, m: 11, c: '#fff' });
        if (e.dmg) float(e.x, e.y - 24, '-' + e.dmg, big ? '#ffd24a' : '#fff', big ? 30 : 22);
        shake = Math.max(shake, big ? 10 : 5); if (big) flash = Math.max(flash, 0.35);
        snd('hit', big); break;
      }
      case 'blk': spark(e.x, e.y, 7, '#8fd8ff', 0.8); fx.push({ t: 'r', x: e.x, y: e.y, r: 8, l: 9, m: 9, c: '#8fd8ff' });
        float(e.x, e.y - 20, 'BLOCK', '#8fd8ff', 16); shake = Math.max(shake, 2); snd('blk'); break;
      case 'ko': spark(e.x, e.y, 34, '#ff7a5a', 2.2); shake = 16; flash = 0.7; snd('ko'); break;
      case 'thud': shake = Math.max(shake, 5); snd('thud'); break;
      case 'dust': dust(e.x, e.big ? 9 : 5, e.big); break;
      case 'dash': dust(e.x, 6, 0); snd('dash'); break;
      case 'sw': snd('sw'); break;
      case 'cast': spark(e.x, e.y, 14, '#bfe9ff', 1.2); fx.push({ t: 'r', x: e.x, y: e.y, r: 8, l: 14, m: 14, c: '#9fe0ff' }); snd('cast'); break;
      case 'throw': spark(e.x, e.y, 5, '#dfe8f5', 0.7); snd('throw'); break;
      case 'clash': spark(e.x, e.y, 26, '#fff', 2); fx.push({ t: 'r', x: e.x, y: e.y, r: 8, l: 16, m: 16, c: '#fff' }); shake = Math.max(shake, 6); snd('clash'); break;
    }
  }
}
function updateFx(k) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const p = fx[i];
    p.l -= k;
    if (p.l <= 0) { fx.splice(i, 1); continue; }
    if (p.t === 'r') p.r += 4.5 * k;
    else if (p.t === 'p') { p.x += p.vx * k; p.y += p.vy * k; p.vy += 0.2 * k; p.vx *= 0.97; }
    else if (p.t === 'd') { p.x += p.vx * k; p.y += p.vy * k; p.vx *= 0.94; p.r += 0.35 * k; }
    else if (p.t === 'f') p.y += p.vy * k;
  }
  for (let i = ghosts.length - 1; i >= 0; i--) { ghosts[i].l -= k; if (ghosts[i].l <= 0) ghosts.splice(i, 1); }
  for (let i = 0; i < embers.length; i++) {
    const e = embers[i]; e.x += e.vx * k + Math.sin(e.ph + e.y * 0.02) * 0.2; e.y += e.vy * k;
    if (e.y < -10 || e.x > W + 10) { e.y = H + 5; e.x = Math.random() * W; }
  }
  shake *= Math.pow(0.86, k); flash *= Math.pow(0.88, k);
}

// ------------------------------------------------------------------ input
const kb = [0, 0], pend = [0, 0];
let tc = 0;
const PUSH = B.P | B.K | B.U | B.M | B.S;
const MAP1 = { KeyA: B.L, ArrowLeft: B.L, KeyD: B.R, ArrowRight: B.R, KeyW: B.U, ArrowUp: B.U, Space: B.U,
  KeyS: B.D, ArrowDown: B.D, KeyF: B.P, KeyJ: B.P, KeyZ: B.P, KeyG: B.K, KeyK: B.K, KeyX: B.K, KeyE: B.M, KeyL: B.M, KeyC: B.M, KeyQ: B.S, KeyH: B.S };
const MAPA = { KeyA: B.L, KeyD: B.R, KeyW: B.U, KeyS: B.D, KeyF: B.P, KeyG: B.K, KeyR: B.M, KeyT: B.S };
const MAPB = { ArrowLeft: B.L, ArrowRight: B.R, ArrowUp: B.U, ArrowDown: B.D, KeyK: B.P, KeyL: B.K, KeyO: B.M, KeyP: B.S };

function clearInput() { kb[0] = kb[1] = 0; pend[0] = pend[1] = 0; tc = 0; releaseAll(); }
function key(e, down) {
  if (mode === 'menu' || mode === 'gallery') return;
  let hit = false;
  const apply = function (map, pl) {
    const b = map[e.code]; if (!b) return;
    hit = true;
    if (down) { if (!e.repeat) { kb[pl] |= b; pend[pl] |= (b & PUSH); } } else kb[pl] &= ~b;
  };
  if (mode === 'local2p') { apply(MAPA, 0); apply(MAPB, 1); } else apply(MAP1, me);
  if (down && e.code === 'KeyV') debug = !debug;
  if (e.key === 'Meta' || e.key === 'OS') clearInput();   // macOS swallows keyup while Cmd is held
  if (hit) e.preventDefault();
}
window.addEventListener('keydown', function (e) { key(e, true); });
window.addEventListener('keyup', function (e) { key(e, false); });
window.addEventListener('blur', clearInput);
document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
document.addEventListener('touchmove', function (e) { if (mode !== 'menu') e.preventDefault(); }, { passive: false });

const pad = $('pad'), knob = $('knob');
let padId = null;
const actEls = Array.prototype.slice.call(document.querySelectorAll('.act'));
const actId = {};
function padUpdate(e) {
  const r = pad.getBoundingClientRect();
  let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  let b = 0;
  if (dx < -0.32) b |= B.L; else if (dx > 0.32) b |= B.R;
  if (dy < -0.32) b |= B.U; else if (dy > 0.32) b |= B.D;
  if ((b & B.U) && !(tc & B.U)) pend[me] |= B.U;
  tc = (tc & ~(B.L | B.R | B.U | B.D)) | b;
  knob.style.transform = 'translate(' + (dx * r.width * 0.28) + 'px,' + (dy * r.height * 0.28) + 'px)';
}
function padRelease() { padId = null; tc &= ~(B.L | B.R | B.U | B.D); knob.style.transform = ''; }
function actRelease(el) { actId[el.id] = null; tc &= ~(+el.getAttribute('data-bit')); el.classList.remove('on'); }
// Releases every touch control. Called whenever a finger-up may have been lost (system gestures, tab switch...).
function releaseAll() { padRelease(); actEls.forEach(actRelease); }
// A new touch on the pad always takes over, so a stale "finger" can never lock the controls.
pad.addEventListener('pointerdown', function (e) {
  padId = e.pointerId;
  try { pad.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
  audioInit(); padUpdate(e); e.preventDefault();
});
pad.addEventListener('pointermove', function (e) { if (e.pointerId === padId) padUpdate(e); });
actEls.forEach(function (el) {
  const bit = +el.getAttribute('data-bit');
  el.addEventListener('pointerdown', function (e) {
    e.preventDefault(); actId[el.id] = e.pointerId;
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
    tc |= bit; pend[me] |= bit; el.classList.add('on'); audioInit();
  });
});
function ptrEnd(e) {
  if (e.pointerId === padId) padRelease();
  actEls.forEach(function (el) { if (actId[el.id] === e.pointerId) actRelease(el); });
}
window.addEventListener('pointerup', ptrEnd, true);
window.addEventListener('pointercancel', ptrEnd, true);
window.addEventListener('lostpointercapture', ptrEnd, true);
function touchSafety(e) { if (!e.touches || e.touches.length === 0) releaseAll(); }
document.addEventListener('touchend', touchSafety, { passive: true });
document.addEventListener('touchcancel', touchSafety, { passive: true });
document.addEventListener('visibilitychange', function () { if (document.hidden) clearInput(); });
window.addEventListener('pagehide', function () { clearInput(); });
function take(i) {
  const h = kb[i] | (i === me ? tc : 0);
  const p = pend[i]; pend[i] = 0;
  return { h: h, p: p };
}

// ------------------------------------------------------------------ poses
// [lean, frontArm up, frontArm elbow, backArm up, backArm elbow, frontLeg up, frontLeg knee, backLeg up, backLeg knee]
const IDLE = [0.12, 0.5, 1.5, 0.1, 1.9, 0.35, -0.5, -0.4, -0.4];
const PO = {
  jump:   [0.1, 0.8, 1.8, 0.3, 1.9, 0.9, -1.2, 0.2, -1.5],
  tuck:   [0.55, 0.9, 2.3, 0.9, 2.3, 2.0, -2.5, 1.7, -2.5],
  crouch: [0.25, 0.6, 1.7, 0.2, 2.0, 1.3, -1.8, 0.8, -1.7],
  guard:  [0.2, 0.6, 2.2, 0.4, 2.3, 0.4, -0.5, -0.4, -0.4],
  cguard: [0.3, 0.6, 2.2, 0.4, 2.3, 1.3, -1.8, 0.8, -1.7],
  hurt:   [-0.4, -0.2, 0.6, -0.5, 0.8, 0.2, -0.4, -0.5, -0.3],
  lie:    [0, 0.1, 0.3, -0.1, 0.3, 0.1, -0.1, -0.1, -0.1],
  win:    [0, 2.7, 0.3, 2.9, 0.2, 0.25, -0.3, -0.25, -0.2],
  dash:   [0.7, 1.1, 0.5, -0.8, -0.3, 1.2, -0.7, -1.3, -0.1],
  // punches
  jab:    [0.25, 1.55, 0.1, 0.1, 1.9, 0.35, -0.5, -0.4, -0.4],
  cross:  [0.5, 0.5, 1.9, 1.55, 0.05, 0.6, -0.7, -0.75, -0.3],
  hook:   [0.6, 0.5, 1.9, 1.15, 0.85, 0.7, -0.8, -0.8, -0.3],
  hp:     [0.6, 0.5, 1.8, 1.6, 0.05, 0.95, -0.9, -1.05, -0.2],
  rush:   [0.8, 1.5, 0.1, 1.6, 0.05, 1.05, -0.9, -1.2, -0.2],
  bf:     [0.3, 1.55, 0.05, -0.5, 0.6, 0.4, -0.5, -0.4, -0.4],
  lp:     [0.75, 1.3, 0.15, 0.5, 2.0, 1.5, -2.0, 0.9, -1.8],
  up:     [0.1, 2.75, 0.1, 0.1, 1.9, 0.9, -1.3, -0.3, -1.2],
  // kicks
  hk:     [-0.4, 0.4, 1.4, -0.2, 1.3, 1.95, -0.55, -0.1, -0.05],
  kk:     [-0.25, 0.5, 1.5, 0.1, 1.9, 1.5, 0.0, -0.1, -0.05],
  rh:     [-0.55, 0.3, 1.2, -0.4, 1.0, 2.15, 0.1, -0.1, -0.05],
  sk:     [-0.3, 1.2, 0.2, -1.0, 0.3, 1.9, -0.1, -0.1, -0.05],
  sw:     [0.55, 0.9, 1.4, -0.6, 1.0, 1.45, 0.0, -1.15, -1.6],
  sl:     [-1.25, -0.8, 0.2, -1.0, 0.3, 1.57, 0.0, 0.7, -1.9],
  cp:     [0.0, 3.0, 0.0, 3.0, 0.0, -1.2, 0.0, 1.0, 0.0],
  hs:     [0.0, 3.0, 0.0, 3.0, 0.0, -0.6, 0.0, 0.5, 0.0],
  // air
  ap:     [0.2, 1.6, 0.0, 0.1, 1.9, 0.9, -1.2, 0.3, -1.5],
  ak:     [-0.1, 0.5, 1.5, 0.1, 1.9, 1.5, 0.0, 0.2, -1.4],
  dk:     [-0.85, 1.0, 1.6, -0.9, 1.4, 0.75, 0.0, 0.5, -0.5],
  ru:     [0.0, 2.9, 0.05, 0.3, 1.9, 0.4, -0.9, -0.1, -1.2],
  tk:     [-0.3, 1.0, 0.3, -1.0, 0.3, 1.55, 0.0, 0.4, -1.4],
  fk:     [-0.5, 0.5, 1.5, 0.1, 1.9, 1.55, 0.0, 0.2, -1.5],
  jk:     [-0.65, 0.8, 0.8, -0.8, 0.5, 1.1, 0.0, 0.0, -1.5],
  bk:     [-0.6, 0.5, 1.4, -0.5, 1.0, 2.2, 0.1, -0.1, -0.5],
  // projectiles
  mg:     [0.3, 1.5, 0.05, 1.45, 0.1, 0.55, -0.6, -0.65, -0.3],
  th:     [0.2, 1.75, 0.0, 0.3, 1.9, 0.35, -0.5, -0.4, -0.4]
};
function mix(a, b, e) { const r = []; for (let i = 0; i < a.length; i++) r.push(a[i] + (b[i] - a[i]) * e); return r; }
function atkPose(f) {
  const a = A[f.atk], t = f.t;
  if (a.rot && Math.abs(a.rot[0]) >= 6.2 && t < a.rot[1]) return PO.tuck;     // somersault first, then kick
  const base = a.air ? PO.jump : (a.cr ? PO.crouch : IDLE);
  const ws = Math.max(1, Math.floor(a.s * 0.6));
  let e;
  if (t < ws) e = -0.3 * (t / ws);                         // wind-up (pull back)
  else if (t < a.s) e = -0.3 + 1.3 * ((t - ws) / Math.max(1, a.s - ws));
  else if (t < a.s + a.a) e = 1;
  else { const u = Math.max(0, 1 - (t - a.s - a.a) / Math.min(a.r, 13)); e = u * u * (3 - 2 * u); }
  return mix(base, PO[f.atk], e);
}
// whole-body rotation of an attack (handstand: +-180 deg, somersault: +-360 deg)
function atkPhi(f) {
  const a = A[f.atk]; if (!a.rot) return 0;
  const tot = a.rot[0], fin = a.rot[1], t = f.t;
  if (Math.abs(tot) >= 6.2) return t < fin ? f.face * tot * (t / fin) : 0;
  let u; if (t < fin) u = t / fin; else if (t < a.s + a.a) u = 1; else u = Math.max(0, 1 - (t - a.s - a.a) / 8);
  return f.face * tot * u * u * (3 - 2 * u);
}
// spinning around the vertical axis = squash the body horizontally
function atkSx(f) {
  const a = A[f.atk]; if (!a.spin) return 1;
  const span = a.air ? (a.s + a.a) : (a.s + a.a * 0.6), u = Math.min(1, f.t / span);
  let c = Math.cos(a.spin * PI2 * u);
  if (Math.abs(c) < 0.16) c = c < 0 ? -0.16 : 0.16;
  return c;
}
function poseOf(f, i, v, tm) {
  let p, th = 0, flip = 0, by = 0, sx = 1, phi = 0, custom = 0;
  const over = v.phase === 'over' || v.phase === 'match';
  switch (f.st) {
    case 'crouch': p = f.gd ? PO.cguard : PO.crouch; break;
    case 'jump':
      if (Math.abs(f.vx) > 1.5 && f.t > 3) { p = PO.tuck; flip = 1; } else p = PO.jump; break;
    case 'dash': p = PO.dash; break;
    case 'bflip': p = PO.tuck; flip = 1; phi = -f.face * PI2 * Math.min(1, f.t / 24); custom = 1; break;
    case 'atk': {
      const a = A[f.atk];
      p = atkPose(f); sx = atkSx(f);
      if (a.rot) { phi = atkPhi(f); custom = 1; flip = Math.abs(a.rot[0]) >= 6.2 ? 1 : 0; }
      break;
    }
    case 'hurt': p = PO.hurt; break;
    case 'block': p = f.cr ? PO.cguard : PO.guard; break;
    case 'fall': p = PO.hurt; th = Math.min(1.5, 0.25 + f.t * 0.1); break;
    case 'down': p = PO.lie; th = 1.5708; break;
    case 'getup': { const k = Math.min(1, f.t / 18); p = mix(PO.lie, PO.crouch, k); th = 1.5708 * (1 - k); break; }
    default: {
      if (over && v.w === i && f.hp > 0) { p = PO.win; break; }
      p = IDLE.slice();
      if (f.st === 'walk') {
        const ph = f.x * 0.075, c = Math.cos(ph), s = Math.sin(ph);
        p[5] = 0.3 + 0.6 * s; p[6] = -0.25 - 0.45 * Math.max(0, c);
        p[7] = -0.3 - 0.6 * s; p[8] = -0.25 - 0.45 * Math.max(0, -c);
        p[1] = 0.5 - 0.15 * s; p[3] = 0.1 + 0.15 * s;
        by = -Math.abs(s) * 3;
      } else {
        const b = Math.sin(tm * 0.006 + i * 2) * 0.05; p[1] += b; p[3] -= b; p[6] -= b; p[8] += b;
        by = Math.sin(tm * 0.006 + i * 2) * 1.6;
      }
      if (f.gd === 'S') { p[0] = 0.2; p[1] = 0.6; p[2] = 2.2; p[3] = 0.4; p[4] = 2.3; }
    }
  }
  if (!custom) {
    phi = -f.face * th;
    if (flip) { const u = Math.min(1, (f.t - 3) / 30); phi = (f.vx >= 0 ? 1 : -1) * u * PI2; }
  }
  return { p: p, phi: phi, flip: flip, by: by, sx: sx };
}
function rateOf(f) {
  if (f.st === 'atk') { const a = A[f.atk]; return f.t < a.s ? 0.5 : f.t < a.s + a.a ? 0.85 : 0.22; }
  if (f.st === 'hurt' || f.st === 'fall' || f.st === 'block') return 0.6;
  if (f.st === 'dash' || f.st === 'bflip') return 0.5;
  return 0.3;
}

// ------------------------------------------------------------------ fighter geometry
function skel(p, fc) {
  const lean = p[0], T = 52;
  const neck = { x: Math.sin(lean) * T * fc, y: -Math.cos(lean) * T };
  const sh = { x: neck.x * 0.92, y: neck.y * 0.92 };
  const head = { x: neck.x + Math.sin(lean) * 17 * fc, y: neck.y - Math.cos(lean) * 17 };
  const limb = function (o, a1, l1, a2, l2) {
    const m = { x: o.x + Math.sin(a1) * l1 * fc, y: o.y + Math.cos(a1) * l1 };
    const b = a1 + a2;
    return [o, m, { x: m.x + Math.sin(b) * l2 * fc, y: m.y + Math.cos(b) * l2 }];
  };
  const hip = { x: 0, y: 0 };
  return { hip: hip, neck: neck, sh: sh, head: head,
    fa: limb(sh, p[1], 27, p[2], 27), ba: limb(sh, p[3], 27, p[4], 27),
    fl: limb(hip, p[5], 38, p[6], 38), bl: limb(hip, p[7], 38, p[8], 38) };
}
function footOf(knee, ank, fc) {
  let dx = ank.x - knee.x, dy = ank.y - knee.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const fx2 = fc * dy, fy2 = -fc * dx;
  return { x: ank.x + fx2 * 15, y: ank.y + fy2 * 15 };
}
function layout(f, ps, fc) {
  const sk = skel(ps.p, fc), phi = ps.phi, cs = Math.cos(phi), sn = Math.sin(phi);
  const sxs = ps.sx || 1;
  const R = function (q) { const x = phi ? q.x * cs - q.y * sn : q.x, y = phi ? q.x * sn + q.y * cs : q.y; return { x: x * sxs, y: y }; };
  const P = { hip: R(sk.hip), sh: R(sk.sh), neck: R(sk.neck), head: R(sk.head),
    fa: sk.fa.map(R), ba: sk.ba.map(R), fl: sk.fl.map(R), bl: sk.bl.map(R) };
  P.ft = footOf(P.fl[1], P.fl[2], fc); P.bt = footOf(P.bl[1], P.bl[2], fc);
  let mY = P.head.y + 13;
  const chk = function (q, m) { if (q.y + m > mY) mY = q.y + m; };
  chk(P.fa[2], 6); chk(P.ba[2], 6); chk(P.fl[2], 6); chk(P.bl[2], 6); chk(P.ft, 4); chk(P.bt, 4); chk(P.hip, 8);
  const oyN = GY - f.y - mY, oyF = GY - f.y - 74 + 8;
  const oy = Math.min(oyN + (oyF - oyN) * ps.fl, oyN) + ps.by, ox = f.x;
  const T = function (q) { return { x: q.x + ox, y: q.y + oy }; };
  const Q = { hip: T(P.hip), sh: T(P.sh), neck: T(P.neck), head: T(P.head), fa: P.fa.map(T), ba: P.ba.map(T),
    fl: P.fl.map(T), bl: P.bl.map(T), ft: T(P.ft), bt: T(P.bt), fc: fc, phi: phi,
    eye: T(R({ x: sk.head.x + fc * 6, y: sk.head.y - 2 })), mid: null };
  Q.mid = { x: (Q.hip.x + Q.sh.x) / 2, y: (Q.hip.y + Q.sh.y) / 2 };
  return Q;
}
function seg(g, a, b, wa, wb) {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  g.beginPath();
  g.moveTo(a.x + nx * wa / 2, a.y + ny * wa / 2); g.lineTo(b.x + nx * wb / 2, b.y + ny * wb / 2);
  g.lineTo(b.x - nx * wb / 2, b.y - ny * wb / 2); g.lineTo(a.x - nx * wa / 2, a.y - ny * wa / 2);
  g.closePath(); g.fill();
  g.beginPath(); g.arc(a.x, a.y, wa / 2, 0, PI2); g.fill();
  g.beginPath(); g.arc(b.x, b.y, wb / 2, 0, PI2); g.fill();
}
function arm(g, q, ex) {
  seg(g, q[0], q[1], 11 + ex, 9 + ex); seg(g, q[1], q[2], 9 + ex, 7 + ex);
  g.beginPath(); g.arc(q[2].x, q[2].y, 6.6 + ex / 2, 0, PI2); g.fill();
}
function leg(g, q, ft, ex) {
  seg(g, q[0], q[1], 17 + ex, 12.5 + ex); seg(g, q[1], q[2], 12 + ex, 7.5 + ex);
  seg(g, q[2], ft, 8.5 + ex, 5.5 + ex);
}
function torso(g, Q, ex) {
  const m = { x: Q.hip.x + (Q.sh.x - Q.hip.x) * 0.42, y: Q.hip.y + (Q.sh.y - Q.hip.y) * 0.42 };
  seg(g, Q.hip, m, 18 + ex, 16 + ex); seg(g, m, Q.sh, 16 + ex, 23 + ex);
  seg(g, Q.sh, Q.head, 9 + ex, 8 + ex);
  g.beginPath(); g.arc(Q.head.x, Q.head.y, 11.5 + ex / 2, 0, PI2); g.fill();
  g.beginPath(); g.arc(Q.head.x + Q.fc * 9, Q.head.y + 3, 3 + ex / 2, 0, PI2); g.fill();
}
// all parts in one flat colour (glow / rim passes, afterimages)
function flat(g, Q, ex, swap) {
  arm(g, Q.ba, ex); leg(g, Q.bl, Q.bt, ex); torso(g, Q, ex); leg(g, Q.fl, Q.ft, ex); arm(g, Q.fa, ex);
}
function cloth(g, bx, by, dirx, len, n, tm, amp, col, w, ph) {
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(bx, by);
  for (let k = 1; k <= n; k++) {
    const u = k / n;
    g.lineTo(bx + dirx * len * u, by + Math.sin(tm * 0.011 + u * 4 + ph) * amp * u + u * u * len * 0.3);
  }
  g.stroke();
}
function bodyPaint(g, Q, f, i, tm, flashing) {
  const col = i ? '#ff5a4f' : '#46d2ff', fc = Q.fc;
  const top = Q.head.y - 14, bot = Q.hip.y + 82;
  let gr = null;
  if (!flashing) {
    gr = g.createLinearGradient(0, top, 0, bot);
    gr.addColorStop(0, '#2a2a3d'); gr.addColorStop(0.4, '#0f0f19'); gr.addColorStop(1, '#030306');
  }
  const cb = flashing ? '#fff' : '#08080e', cm = flashing ? '#fff' : gr, cf = flashing ? '#fff' : gr;
  const swap = f.st === 'atk' && (f.atk === 'cross' || f.atk === 'hook' || f.atk === 'hp');
  g.fillStyle = cb;
  if (!swap) arm(g, Q.ba, 0);
  leg(g, Q.bl, Q.bt, 0);
  g.fillStyle = cm; torso(g, Q, 0);
  // trousers shadow / belt
  if (!flashing) {
    g.fillStyle = 'rgba(0,0,0,.35)';
    seg(g, Q.hip, { x: Q.hip.x + (Q.fl[1].x - Q.hip.x) * 0.5, y: Q.hip.y + (Q.fl[1].y - Q.hip.y) * 0.5 }, 12, 10);
  }
  g.fillStyle = cf; leg(g, Q.fl, Q.ft, 0);
  if (swap) { g.fillStyle = cb; arm(g, Q.ba, 0); }
  g.fillStyle = cf; arm(g, Q.fa, 0);
  if (!flashing) {
    // cloth details: sash, wrist wraps, headband
    g.strokeStyle = col; g.lineCap = 'round';
    g.lineWidth = 5; g.beginPath(); g.moveTo(Q.hip.x - 8, Q.hip.y - 4); g.lineTo(Q.hip.x + 8, Q.hip.y - 4); g.stroke();
    const wr = function (q) {
      const t = 0.8, x = q[1].x + (q[2].x - q[1].x) * t, y = q[1].y + (q[2].y - q[1].y) * t;
      g.fillStyle = col; g.globalAlpha = 0.85; g.beginPath(); g.arc(x, y, 4.2, 0, PI2); g.fill(); g.globalAlpha = 1;
    };
    wr(Q.fa); wr(Q.ba);
    const vx = f.vx || 0, dr = -fc * 0.9 - vx * 0.07;
    cloth(g, Q.hip.x - fc * 4, Q.hip.y - 3, dr, 26, 4, tm, 4, col, 4, i);
    g.lineWidth = 4.5; g.strokeStyle = col;
    g.beginPath(); g.moveTo(Q.head.x - fc * 11, Q.head.y - 3); g.lineTo(Q.head.x + fc * 11, Q.head.y - 3); g.stroke();
    cloth(g, Q.head.x - fc * 11, Q.head.y - 3, dr * 1.1, 34, 5, tm, 6, col, 4, i + 1);
    cloth(g, Q.head.x - fc * 11, Q.head.y - 2, dr, 26, 4, tm, 5, col, 3, i + 2);
    g.fillStyle = col; g.fillRect(Q.eye.x - 3.5, Q.eye.y - 1.6, 7, 3);
  }
}
function drawFighter(g, f, i, v, tm, ps, k) {
  const tgt = poseOf(f, i, v, tm);
  if (!ps.p || ps.snap) { ps.p = tgt.p.slice(); ps.fl = tgt.flip; ps.snap = 0; }
  const r = 1 - Math.pow(1 - rateOf(f), k);
  for (let j = 0; j < 9; j++) ps.p[j] += (tgt.p[j] - ps.p[j]) * r;
  ps.phi = tgt.phi; ps.by = tgt.by; ps.sx = tgt.sx;
  ps.fl += (tgt.flip - ps.fl) * (1 - Math.pow(0.65, k));
  const fc = f.face, Q = layout(f, ps, fc);
  const flashing = (f.st === 'hurt' || f.st === 'fall') && f.t < 3;
  const col = i ? '#ff5a4f' : '#46d2ff';

  // ground shadow (shrinks with height)
  const hh = Math.min(f.y, 160);
  g.fillStyle = 'rgba(0,0,0,' + (0.38 - hh / 600) + ')';
  g.beginPath(); g.ellipse(f.x, GY + 5, (Math.abs(ps.phi) > 1 && ps.fl < 0.5 ? 78 : 42) * (1 - hh / 320), 8 * (1 - hh / 400), 0, 0, PI2); g.fill();

  // after-images while dashing
  if ((f.st === 'dash' || (f.st === 'atk' && A[f.atk].gh)) && ((Math.round(tm / 16) & 1) === 0)) ghosts.push({ Q: Q, c: col, l: 12, m: 12 });
  if (f.st === 'atk' && f.atk === 'sl' && Math.random() < 0.6) dust(f.x - f.face * 24, 1, 0);

  // glow + warm rim light from the sun, then the body
  g.globalAlpha = 0.3; g.fillStyle = col; flat(g, Q, 6); g.globalAlpha = 1;
  const lx = f.x < 500 ? 1 : -1;
  g.save(); g.translate(lx * 2.1, -0.4); g.fillStyle = 'rgba(255,170,100,.9)'; flat(g, Q, 0); g.restore();
  bodyPaint(g, Q, f, i, tm, flashing);

  // weapon trail: follow the farthest limb tip during an attack
  const tr = trails[i];
  if (f.st === 'atk' && (f.t >= A[f.atk].s - 2) && f.t < A[f.atk].s + A[f.atk].a + 5 && !A[f.atk].proj) {
    const cand = [Q.fa[2], Q.ba[2], Q.ft, Q.bt];
    let best = cand[0], bd = -1;
    for (let c = 0; c < 4; c++) { const d = Math.hypot(cand[c].x - Q.hip.x, cand[c].y - Q.hip.y); if (d > bd) { bd = d; best = cand[c]; } }
    tr.push({ x: best.x, y: best.y });
    if (tr.length > 9) tr.shift();
  } else if (tr.length) tr.shift();
  if (tr.length > 2) {
    for (let c = 1; c < tr.length; c++) {
      const u = c / tr.length;
      g.strokeStyle = 'rgba(255,255,255,' + (u * 0.7) + ')'; g.lineWidth = 2 + u * 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(tr[c - 1].x, tr[c - 1].y); g.lineTo(tr[c].x, tr[c].y); g.stroke();
      g.strokeStyle = col; g.globalAlpha = u * 0.4; g.lineWidth = 4 + u * 12;
      g.beginPath(); g.moveTo(tr[c - 1].x, tr[c - 1].y); g.lineTo(tr[c].x, tr[c].y); g.stroke(); g.globalAlpha = 1;
    }
  }
  if (debug) {
    g.lineWidth = 1; g.strokeStyle = '#0f0';
    g.strokeRect(f.x - 20, GY - f.y - (f.cr ? 95 : 160), 40, f.cr ? 95 : 160);
    if (f.st === 'atk') {
      const a = A[f.atk], on = f.t >= a.s && f.t < a.s + a.a;
      g.strokeStyle = on ? '#f33' : '#777';
      const x0 = fc > 0 ? f.x + a.x0 : f.x - a.x1;
      g.strokeRect(x0, GY - f.y - a.y1, a.x1 - a.x0, a.y1 - a.y0);
    }
  }
}
function starPath(g, x, y, r, rot) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + i * Math.PI / 4, rr = i % 2 ? r * 0.36 : r;
    if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}
function drawStar(g, p, tm) {
  const x = p.x, y = GY - p.y, d = p.vx > 0 ? 1 : -1, rot = tm * 0.05 * d, col = p.o ? '255,110,90' : '90,205,255';
  for (let k = 4; k >= 1; k--) {                       // motion blur
    g.globalAlpha = 0.07 * (5 - k); g.fillStyle = '#dfe8f5'; starPath(g, x - d * k * 13, y, 13, rot - k * 0.55); g.fill();
  }
  g.globalAlpha = 1;
  const gl = g.createRadialGradient(x, y, 2, x, y, 26);
  gl.addColorStop(0, 'rgba(' + col + ',.45)'); gl.addColorStop(1, 'rgba(' + col + ',0)');
  g.fillStyle = gl; g.beginPath(); g.arc(x, y, 26, 0, PI2); g.fill();
  const mg = g.createLinearGradient(x - 14, y - 14, x + 14, y + 14);
  mg.addColorStop(0, '#f4f8ff'); mg.addColorStop(0.5, '#8d98aa'); mg.addColorStop(1, '#3d4656');
  starPath(g, x, y, 15, rot); g.fillStyle = mg; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
  g.fillStyle = '#10141c'; g.beginPath(); g.arc(x, y, 3.4, 0, PI2); g.fill();
}
function drawProj(g, p, tm) {
  if (p.k === 's') { drawStar(g, p, tm); return; }
  const col = p.o ? [255, 110, 90] : [90, 205, 255], x = p.x, y = GY - p.y, d = p.vx > 0 ? 1 : -1;
  for (let k = 9; k >= 1; k--) {
    const a = (1 - k / 10) * 0.35, r = 14 - k * 0.9;
    g.fillStyle = 'rgba(' + col + ',' + a + ')'; g.beginPath(); g.arc(x - d * k * 9, y + Math.sin(tm * 0.02 + k) * 2, Math.max(2, r), 0, PI2); g.fill();
  }
  const gr = g.createRadialGradient(x, y, 2, x, y, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(' + col + ',.9)'); gr.addColorStop(1, 'rgba(' + col + ',0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, 30, 0, PI2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.arc(x, y, 14, tm * 0.02, tm * 0.02 + 3.6); g.stroke();
  if (Math.random() < 0.7) fx.push({ t: 'p', x: x - d * 10, y: y + (Math.random() - 0.5) * 20, vx: -d * Math.random(), vy: (Math.random() - 0.5), l: 10, m: 14, c: 'rgb(' + col + ')', r: 2 });
}
function drawFxWorld(g) {
  for (let k = 0; k < fx.length; k++) {
    const p = fx[k], a = Math.max(0, Math.min(1, p.l / (p.m || 20)));
    if (p.t === 'p') { g.globalAlpha = a; g.fillStyle = p.c; g.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r); }
    else if (p.t === 'r') { g.globalAlpha = a; g.strokeStyle = p.c; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, p.r, 0, PI2); g.stroke(); }
    else if (p.t === 'd') { g.globalAlpha = a * 0.4; g.fillStyle = '#c9a48c'; g.beginPath(); g.arc(p.x, p.y, p.r, 0, PI2); g.fill(); }
    else if (p.t === 'b') {
      const u = 1 - a, n = p.big ? 11 : 8, R0 = (p.big ? 12 : 8) + u * (p.big ? 46 : 30), R1 = R0 + (p.big ? 24 : 15) * a;
      g.globalAlpha = a; g.strokeStyle = '#fff6c8'; g.lineCap = 'round';
      g.lineWidth = p.big ? 4 : 3;
      for (let s = 0; s < n; s++) {
        const an = s / n * PI2 + p.x * 0.01;
        g.beginPath(); g.moveTo(p.x + Math.cos(an) * R0, p.y + Math.sin(an) * R0); g.lineTo(p.x + Math.cos(an) * R1, p.y + Math.sin(an) * R1); g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.beginPath(); g.arc(p.x, p.y, (p.big ? 20 : 13) * a, 0, PI2); g.fill();
      g.strokeStyle = 'rgba(255,200,120,' + a + ')'; g.lineWidth = 5;                      // directional slash
      g.beginPath(); g.moveTo(p.x - p.dir * (20 + u * 30), p.y - 10); g.lineTo(p.x + p.dir * (20 + u * 30), p.y + 10); g.stroke();
    } else if (p.t === 'f') {
      g.globalAlpha = Math.min(1, a * 1.6);
      const sc = p.l > p.m - 6 ? 1 + (p.l - (p.m - 6)) * 0.12 : 1;
      g.font = '900 ' + Math.round(p.size * sc) + 'px system-ui, sans-serif'; g.textAlign = 'center';
      g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(p.txt, p.x, p.y); g.fillStyle = p.c; g.fillText(p.txt, p.x, p.y);
    }
  }
  g.globalAlpha = 1;
}

// ------------------------------------------------------------------ HUD
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function nameOf(i) {
  let n = mode === 'bot' ? (i ? 'BOT' : 'YOU') : 'PLAYER ' + (i + 1);
  if ((mode === 'host' || mode === 'guest') && i === me) n += ' (YOU)';
  return n;
}
function ctext(g, t, y, size, col, sc) {
  g.save(); g.translate(W / 2, y); if (sc && sc !== 1) g.scale(sc, sc);
  g.font = '900 ' + size + 'px system-ui, -apple-system, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.lineJoin = 'round'; g.lineWidth = size / 6; g.strokeStyle = 'rgba(0,0,0,.8)';
  g.strokeText(t, 0, 0); g.fillStyle = col; g.fillText(t, 0, 0); g.restore();
}
const HS = [{}, {}], CB = [{}, {}], hudFl = [];
function initHud() {
  for (let i = 0; i < 2; i++) {
    HS[i] = { prev: 100, before: 100, shown: 100, ghost: 100, hold: 0, shake: 0, flash: 0, pe: 25, ef: 0 };
    CB[i] = { pc: 0, n: 0, dmg: 0, fade: 0, pop: 0, start: 100 };
  }
  hudFl.length = 0;
}
initHud();
function hudUpdate(v, k) {
  if (v.phase === 'intro' && v.pt < 2) {
    for (let i = 0; i < 2; i++) { const s = HS[i]; s.prev = s.before = s.shown = s.ghost = v.f[i].hp; s.pe = v.f[i].en; s.hold = 0; CB[i].pc = 0; CB[i].n = 0; CB[i].fade = 0; }
  }
  for (let i = 0; i < 2; i++) {
    const f = v.f[i], s = HS[i];
    s.before = s.prev;
    if (f.hp < s.prev - 0.01) {
      const d = s.prev - f.hp;
      s.hold = 26; s.shake = Math.min(18, 7 + d); s.flash = 9;
      hudFl.push({ x: i ? 924 - 3.6 * f.hp : 36 + 3.6 * f.hp, y: 62, txt: '-' + Math.round(d), l: 44, m: 44 });
    } else if (f.hp > s.prev + 0.01) { s.shown = s.ghost = f.hp; }
    s.prev = f.hp;
    s.shown += (f.hp - s.shown) * (1 - Math.pow(0.72, k));
    if (s.hold > 0) s.hold -= k; else if (s.ghost > s.shown) s.ghost = Math.max(s.shown, s.ghost - 0.5 * k);
    if (s.ghost < s.shown) s.ghost = s.shown;
    s.shake *= Math.pow(0.88, k); s.flash = Math.max(0, s.flash - k);
    if (f.en > s.pe) s.ef = 10;
    if ((s.cdp || 0) > 0 && f.cd === 0) s.rf = 12;
    s.cdp = f.cd; s.rf = Math.max(0, (s.rf || 0) - k);
    s.pe += (f.en - s.pe) * (1 - Math.pow(0.8, k)); s.ef = Math.max(0, s.ef - k);
  }
  for (let i = 0; i < 2; i++) {
    const o = v.f[1 - i], c = CB[i], oc = o.combo;
    if (oc > c.pc) { if (c.pc === 0) c.start = HS[1 - i].before; if (oc >= 2) c.pop = 1; }
    if (oc > 0) { c.n = oc; c.dmg = Math.max(0, Math.round(c.start - o.hp)); c.fade = 70; } else c.fade = Math.max(0, c.fade - k);
    c.pc = oc; c.pop = Math.max(0, c.pop - 0.08 * k);
  }
  if (isTouch && V) $('bS').classList.toggle('cool', v.f[me].cd > 0);
  for (let j = hudFl.length - 1; j >= 0; j--) { hudFl[j].l -= k; hudFl[j].y -= 0.7 * k; if (hudFl[j].l <= 0) hudFl.splice(j, 1); }
}
function drawBar(g, i, v, tm) {
  const s = HS[i], x = i ? 564 : 36, w = 360, y = 22, h = 22;
  const ox = s.shake > 0.4 ? (Math.random() - 0.5) * s.shake : 0, oy = s.shake > 0.4 ? (Math.random() - 0.5) * s.shake * 0.7 : 0;
  g.save(); g.translate(ox, oy);
  g.fillStyle = 'rgba(8,3,16,.8)'; rr(g, x - 4, y - 4, w + 8, h + 8, 8); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.5; g.stroke();
  g.save(); rr(g, x, y, w, h, 5); g.clip();
  const gw = w * Math.max(0, s.ghost) / 100, mw = w * Math.max(0, s.shown) / 100;
  g.fillStyle = s.hold > 18 ? '#fff' : '#e0341f';
  if (i === 0) g.fillRect(x, y, gw, h); else g.fillRect(x + w - gw, y, gw, h);
  const hpf = s.shown / 100;
  const c0 = hpf > 0.5 ? '#ffe36a' : hpf > 0.25 ? '#ffb347' : '#ff5a3c', c1 = hpf > 0.5 ? '#e8a415' : hpf > 0.25 ? '#e0701a' : '#b8200f';
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  g.fillStyle = gr; if (i === 0) g.fillRect(x, y, mw, h); else g.fillRect(x + w - mw, y, mw, h);
  g.fillStyle = 'rgba(255,255,255,.28)'; if (i === 0) g.fillRect(x, y + 2, mw, 4); else g.fillRect(x + w - mw, y + 2, mw, 4);
  if (s.flash > 0) { g.fillStyle = 'rgba(255,255,255,' + (s.flash / 9 * 0.8) + ')'; if (i === 0) g.fillRect(x, y, mw, h); else g.fillRect(x + w - mw, y, mw, h); }
  if (hpf < 0.25 && hpf > 0) { g.fillStyle = 'rgba(255,60,40,' + (0.18 + 0.18 * Math.sin(tm * 0.015)) + ')'; g.fillRect(x, y, w, h); }
  g.fillStyle = 'rgba(0,0,0,.35)'; for (let q = 1; q < 4; q++) g.fillRect(x + w * q / 4 - 1, y, 2, h);
  g.restore();
  g.restore();
  g.font = '800 14px system-ui, sans-serif'; g.textBaseline = 'alphabetic';
  g.textAlign = i ? 'right' : 'left'; g.fillStyle = '#fff';
  g.fillText(nameOf(i), i ? x + w : x, y + h + 20);
  // round-win pips
  for (let k = 0; k < 2; k++) {
    const px = i ? x + 8 + k * 20 : x + w - 8 - k * 20, on = k < v.wins[i];
    g.fillStyle = on ? '#ffd24a' : 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(px, y + h + 15, 6.5, 0, PI2); g.fill();
    if (on) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
  }
  // magic energy bar
  const ex = i ? x + w - 200 : x, ey = y + h + 28, ew = 200, eh = 8, en = Math.max(0, Math.min(100, s.pe)) / 100, ready = en >= 0.5;
  g.fillStyle = 'rgba(8,3,16,.8)'; rr(g, ex - 2, ey - 2, ew + 4, eh + 4, 4); g.fill();
  g.save(); rr(g, ex, ey, ew, eh, 3); g.clip();
  const eg = g.createLinearGradient(0, ey, 0, ey + eh); eg.addColorStop(0, ready ? '#a8ecff' : '#5fa8e8'); eg.addColorStop(1, ready ? '#2aa4e8' : '#2a5fb0');
  g.fillStyle = eg; if (i === 0) g.fillRect(ex, ey, ew * en, eh); else g.fillRect(ex + ew - ew * en, ey, ew * en, eh);
  if (s.ef > 0) { g.fillStyle = 'rgba(255,255,255,' + s.ef / 14 + ')'; g.fillRect(ex, ey, ew, eh); }
  if (ready) { g.fillStyle = 'rgba(160,230,255,' + (0.2 + 0.2 * Math.sin(tm * 0.012)) + ')'; g.fillRect(ex, ey, ew, eh); }
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(ex + ew / 2 - 1, ey, 2, eh);
  g.restore();
  {   // shuriken icon with cooldown pie
    const cx = i ? ex - 20 : ex + ew + 20, cy = ey + eh / 2, cd = v.f[i].cd || 0, fr = cd / Sim.STAR_CD, R0 = 12;
    g.fillStyle = 'rgba(8,3,16,.85)'; g.beginPath(); g.arc(cx, cy, R0 + 3, 0, PI2); g.fill();
    const pulse = s.rf > 0 ? 1 + s.rf / 12 * 0.4 : 1;
    g.save(); g.translate(cx, cy); g.scale(pulse, pulse); g.translate(-cx, -cy);
    starPath(g, cx, cy, R0, Math.PI / 8); g.fillStyle = cd > 0 ? '#6c7586' : '#e6eef9'; g.fill();
    g.fillStyle = '#10141c'; g.beginPath(); g.arc(cx, cy, 2.6, 0, PI2); g.fill();
    if (cd > 0) {
      g.fillStyle = 'rgba(0,0,0,.62)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R0 + 2, -Math.PI / 2, -Math.PI / 2 + PI2 * fr); g.closePath(); g.fill();
    } else if (s.rf > 0) { g.strokeStyle = 'rgba(255,255,255,' + s.rf / 12 + ')'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R0 + 4, 0, PI2); g.stroke(); }
    g.restore();
  }
  if (ready) {
    g.font = '800 10px system-ui, sans-serif'; g.textAlign = i ? 'right' : 'left'; g.fillStyle = '#a8ecff';
    g.fillText('MAGIC READY', i ? ex + ew : ex, ey + eh + 12);
  }
}
function hud(g, v, tm) {
  for (let i = 0; i < 2; i++) drawBar(g, i, v, tm);
  for (let j = 0; j < hudFl.length; j++) {
    const q = hudFl[j], a = Math.min(1, q.l / 20);
    g.globalAlpha = a; g.font = '900 20px system-ui, sans-serif'; g.textAlign = 'center';
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(q.txt, q.x, q.y); g.fillStyle = '#ff6a4a'; g.fillText(q.txt, q.x, q.y);
  }
  g.globalAlpha = 1;
  // timer
  g.fillStyle = 'rgba(8,3,16,.8)'; rr(g, W / 2 - 34, 14, 68, 46, 10); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.5; g.stroke();
  const tsec = Math.max(0, Math.ceil(v.time / 60));
  g.font = '900 30px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = tsec <= 10 && (Math.floor(tm / 300) & 1) ? '#ff6a4a' : '#fff';
  g.fillText(String(tsec), W / 2, 48);
  g.font = '700 12px system-ui, sans-serif'; g.fillStyle = '#e8d9ff'; g.fillText('ROUND ' + v.round, W / 2, 78);
  // combo counters
  for (let i = 0; i < 2; i++) {
    const c = CB[i]; if (c.n < 2 || c.fade <= 0) continue;
    const a = Math.min(1, c.fade / 25), sc = 1 + c.pop * 0.5, side = i ? W - 40 : 40;
    g.save(); g.globalAlpha = a; g.translate(side, 150); g.scale(sc, sc);
    g.textAlign = i ? 'right' : 'left';
    g.font = '900 34px system-ui, sans-serif'; g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.75)';
    const t = c.n + ' HITS'; g.strokeText(t, 0, 0); g.fillStyle = '#ffd24a'; g.fillText(t, 0, 0);
    g.font = '800 16px system-ui, sans-serif'; g.lineWidth = 4; g.strokeText('DAMAGE ' + c.dmg, 0, 22); g.fillStyle = '#fff'; g.fillText('DAMAGE ' + c.dmg, 0, 22);
    g.restore();
  }
  // banners
  const pt = v.pt;
  if (v.phase === 'intro') {
    if (pt < 60) { const e = Math.min(1, pt / 10); ctext(g, 'ROUND ' + v.round, 250, 66, '#ffd89a', 1 + (1 - e) * 1.4); }
    else { const e = Math.min(1, (pt - 60) / 8); ctext(g, 'FIGHT!', 255, 92, '#ff8a47', 1 + (1 - e) * 1.8 + Math.sin(e * 3.14) * 0.15); }
  } else if (v.phase === 'over') {
    const ko = v.f[0].hp <= 0 || v.f[1].hp <= 0, e = Math.min(1, pt / 10);
    ctext(g, ko ? 'K.O.' : 'TIME UP', 245, ko ? 120 : 84, '#ff6a4a', 1 + (1 - e) * 1.6);
    if (pt > 30) ctext(g, v.w >= 0 ? nameOf(v.w) + ' WINS THE ROUND' : 'DRAW', 295, 26, '#fff');
  } else if (v.phase === 'match') {
    const e = Math.min(1, pt / 12);
    ctext(g, nameOf(v.w) + ' WINS!', 245, 56, '#ffd89a', 1 + (1 - e) * 1.2);
    ctext(g, 'Next match in ' + Math.max(0, Math.ceil((360 - pt) / 60)) + 's', 292, 22, '#fff');
  }
  if (mode === 'guest' && ping) {
    g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.55)';
    g.fillText('ping ' + Math.round(ping) + ' ms', W / 2, H - 8);
  }
}

// ------------------------------------------------------------------ frame render
const PS = [{ snap: 1 }, { snap: 1 }];
function drawBackdrop(g, tm, mid) {
  const cx = (mid - 480);
  g.drawImage(L.sky, 0, 0, W, H);
  g.globalAlpha = 0.13; g.fillStyle = '#ffb48a';
  for (let c = 0; c < 4; c++) {
    const x = ((c * 330 + tm * (0.006 + c * 0.003)) % (W + 500)) - 250, y = 90 + c * 58;
    g.beginPath(); g.ellipse(x, y, 150 + c * 30, 9 + c * 2, 0, 0, PI2); g.fill();
  }
  g.globalAlpha = 1;
  g.drawImage(L.far, -PAD - cx * 0.025, 0, W + PAD * 2, H);
  g.drawImage(L.near, -PAD - cx * 0.06, 0, W + PAD * 2, H);
  g.drawImage(L.floor, 0, 0, W, H);
}
function render(tm, k) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0b0714'; g.fillRect(0, 0, cv.width, cv.height);
  if (!L) return;
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  if (mode === 'gallery') { renderGallery(g, tm); return; }
  if (mode === 'menu') { drawBackdrop(g, tm, 480); g.drawImage(L.vig, 0, 0, W, H); return; }
  if (!V) { drawBackdrop(g, tm, 480); ctext(g, 'Waiting for host…', 270, 34, '#fff'); return; }
  const mid = (V.f[0].x + V.f[1].x) / 2;
  drawBackdrop(g, tm, mid);
  g.save();
  if (shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  const order = (V.f[0].st === 'atk' && V.f[1].st !== 'atk') ? [1, 0] : [0, 1];
  if (V.phase === 'intro' && V.pt < 2) { PS[0].snap = PS[1].snap = 1; ghosts.length = 0; trails[0].length = trails[1].length = 0; }
  for (let q = 0; q < ghosts.length; q++) {
    const gh = ghosts[q]; g.globalAlpha = (gh.l / gh.m) * 0.32; g.fillStyle = gh.c; flat(g, gh.Q, 0);
  }
  g.globalAlpha = 1;
  for (let q = 0; q < 2; q++) drawFighter(g, V.f[order[q]], order[q], V, tm, PS[order[q]], k);
  if (V.pj) for (let q = 0; q < V.pj.length; q++) drawProj(g, V.pj[q], tm);
  drawFxWorld(g);
  g.restore();
  // drifting embers / petals
  g.fillStyle = '#ffc68a';
  for (let q = 0; q < embers.length; q++) {
    const e = embers[q]; g.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(tm * 0.002 + e.ph)); g.fillRect(e.x, e.y, e.r, e.r);
  }
  g.globalAlpha = 1;
  g.drawImage(L.vig, 0, 0, W, H);
  if (flash > 0.02) { g.fillStyle = 'rgba(255,255,255,' + Math.min(0.6, flash) + ')'; g.fillRect(0, 0, W, H); }
  hud(g, V, tm);
}

// pose gallery (open index.html#gallery) — used for tuning animations
const GAL = [
  ['idle'], ['walk'], ['crouch'], ['block'], ['cblock'], ['jab'], ['cross'], ['hook'], ['hp'], ['rush'],
  ['bf'], ['bf', 'bf', 5], ['lp'], ['up'], ['hk'], ['kk'], ['rh'], ['sk'], ['sk', 'sk', 6], ['sw'],
  ['sw', 'sw', 3], ['sl'], ['cp'], ['cp', 'cp', 5], ['hs'], ['ap'], ['ak'], ['dk'], ['ru'], ['tk'],
  ['tk', 'tk', 4], ['fk'], ['fk', 'fk', 5], ['jk'], ['bk'], ['bk', 'bk', 4], ['mg'], ['th'], ['dash'], ['bflip'],
  ['flip'], ['hurt'], ['fall'], ['down'], ['win']];
const PSG = GAL.map(function () { return { snap: 1 }; });
function galFighter(n, id, t) {
  const f = { x: 0, y: 0, vx: 0, vy: 0, face: 1, hp: 100, en: 25, st: 'idle', t: 0, atk: '', gd: '', cr: 0, combo: 0, ko: 0, ch: 0, cd: 0 };
  const key = id || n;
  if (A[key]) {
    f.st = 'atk'; f.atk = key; f.t = (t !== undefined) ? t : A[key].s + 1; f.cr = A[key].cr ? 1 : 0;
    if (A[key].air) f.y = 60;
  }
  else if (n === 'walk') { f.st = 'walk'; f.vx = 3; }
  else if (n === 'crouch') { f.st = 'crouch'; f.cr = 1; }
  else if (n === 'block') { f.st = 'block'; }
  else if (n === 'cblock') { f.st = 'block'; f.cr = 1; }
  else if (n === 'dash') { f.st = 'dash'; f.vx = 8; f.t = 4; }
  else if (n === 'bflip') { f.st = 'bflip'; f.vx = -5; f.t = 10; f.y = 70; }
  else if (n === 'flip') { f.st = 'jump'; f.vx = 4; f.t = 14; f.y = 100; }
  else if (n === 'hurt') { f.st = 'hurt'; f.t = 5; }
  else if (n === 'fall') { f.st = 'fall'; f.t = 8; f.y = 40; }
  else if (n === 'down') { f.st = 'down'; f.t = 10; }
  return f;
}
function renderGallery(g, tm) {
  const bgc = g.createLinearGradient(0, 0, 0, H); bgc.addColorStop(0, '#5d2458'); bgc.addColorStop(1, '#e0653f');
  g.fillStyle = bgc; g.fillRect(0, 0, W, H);
  const fake = { phase: 'fight', w: 0, f: [{ hp: 100 }, { hp: 100 }] };
  for (let n = 0; n < GAL.length; n++) {
    const col = n % 10, row = Math.floor(n / 10);
    g.save(); g.scale(0.4, 0.4); g.translate(0, row * 236 - 240);
    const f = galFighter(GAL[n][0], GAL[n][1], GAL[n][2]); f.x = 120 + col * 235;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(f.x - 90, GY + 2, 180, 3);
    PSG[n].snap = 1; trails[0].length = trails[1].length = 0; drawFighter(g, f, n & 1, fake, 1000, PSG[n], 100);
    g.font = '700 26px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(GAL[n][0] + (GAL[n][2] !== undefined ? '@' + GAL[n][2] : ''), f.x, GY + 34);
    g.restore();
  }
  fx.length = 0; ghosts.length = 0; trails[0].length = trails[1].length = 0;
}

// ------------------------------------------------------------------ networking
const PREFIX = 'shduel-';
const ICE = { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
] };
function loadPeer() {
  return new Promise(function (res, rej) {
    if (window.Peer) return res();
    const urls = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];
    let i = 0;
    const next = function () {
      if (i >= urls.length) return rej(new Error('peerjs'));
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = function () { if (window.Peer) res(); else next(); };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  });
}
function randCode() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r = '';
  for (let i = 0; i < 4; i++) r += c.charAt(Math.floor(Math.random() * c.length));
  return r;
}
function status(t) { $('status').textContent = t || ''; }
function toast(t) {
  const el = $('toast'); el.textContent = t; el.classList.add('show');
  setTimeout(function () { el.classList.remove('show'); }, 2600);
}
function showMenu() {
  document.body.classList.remove('ingame');
  $('menu').hidden = false; $('mMain').hidden = false; $('mWait').hidden = true; $('mMoves').hidden = true;
}
function enterGame(m) {
  mode = m; $('menu').hidden = true; document.body.classList.add('ingame');
  fx.length = 0; ghosts.length = 0; trails[0].length = trails[1].length = 0; shake = 0; flash = 0; ping = 0; acc = 0; last = performance.now();
  PS[0].snap = PS[1].snap = 1; initHud(); clearInput();
}
function cleanup() {
  const c = conn, p = peer; conn = null; peer = null;
  try { if (c) c.close(); } catch (e) { /* ok */ }
  try { if (p) p.destroy(); } catch (e) { /* ok */ }
}
function toMenu(msg) {
  cleanup(); mode = 'menu'; S = null; V = null; clearInput(); showMenu(); status(msg || '');
}
function onData(m) {
  if (!m) return;
  lastRx = performance.now();
  if (m.t === 'i' && mode === 'host') { lastInput = performance.now(); rem.h = m.h | 0; rem.p |= (m.p | 0); rem.ts = m.ts || 0; }
  else if (m.t === 's' && mode === 'guest') {
    V = m;
    if (m.ack) { const r = performance.now() - m.ack; ping = ping ? ping * 0.9 + r * 0.1 : r; }
    onEvents(m.ev);
  }
}
function wire(c) {
  c.on('data', onData);
  c.on('close', function () { if (c === conn) toMenu('Connection closed'); });
  c.on('error', function () { if (c === conn) toMenu('Connection error'); });
}
async function hostRoom() {
  audioInit(); status('Connecting to server…');
  try { await loadPeer(); } catch (e) { status('Could not load PeerJS. Internet is required.'); return; }
  let tries = 0;
  const make = function () {
    const code = randCode();
    const p = new window.Peer(PREFIX + code, { config: ICE, debug: 0 });
    peer = p;
    p.on('open', function () {
      $('mMain').hidden = true; $('mWait').hidden = false; $('roomCode').textContent = code; status('');
    });
    p.on('connection', function (c) {
      if (conn) { c.on('open', function () { c.close(); }); return; }
      conn = c; wire(c);
      c.on('open', function () {
        rem = { h: 0, p: 0, ts: 0 }; me = 0; S = Sim.newSim(); V = Sim.snap(S); lastRx = performance.now();
        enterGame('host');
      });
    });
    p.on('error', function (err) {
      if (err && err.type === 'unavailable-id' && tries++ < 5) { try { p.destroy(); } catch (e) { /* ok */ } make(); }
      else toMenu('Network error: ' + ((err && err.type) || err));
    });
  };
  make();
}
async function joinRoom() {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { status('Enter the 4-character code'); return; }
  audioInit(); status('Connecting…');
  try { await loadPeer(); } catch (e) { status('Could not load PeerJS. Internet is required.'); return; }
  const p = new window.Peer({ config: ICE, debug: 0 });
  peer = p;
  const to = setTimeout(function () { if (mode === 'menu') toMenu('Could not connect. Check the code.'); }, 15000);
  p.on('open', function () {
    const c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    conn = c; wire(c);
    c.on('open', function () {
      clearTimeout(to); me = 1; V = null; lastRx = performance.now(); enterGame('guest');
    });
  });
  p.on('error', function (err) {
    clearTimeout(to);
    toMenu(err && err.type === 'peer-unavailable' ? 'No room with that code' : 'Network error: ' + ((err && err.type) || err));
  });
}

// ------------------------------------------------------------------ main loop
let lastSend = 0;
function sendInput(ts) {
  if (!conn || !conn.open) return;
  const p = pend[me];
  if (p || ts - lastSend >= 14) {
    conn.send({ t: 'i', h: kb[me] | tc, p: p, ts: performance.now() });
    pend[me] = 0; lastSend = ts;
  }
}
function tick() {
  const i0 = take(0);
  let i1;
  if (mode === 'host') { i1 = { h: (performance.now() - lastInput > 300) ? 0 : rem.h, p: rem.p }; rem.p = 0; }   // no input for 0.3 s = hands off
  else if (mode === 'bot') i1 = Sim.aiStep(ai, S, 1);
  else i1 = take(1);
  Sim.step(S, i0, i1);
  if (S.ev.length) onEvents(S.ev);
  if (mode === 'host' && conn && conn.open) {
    const dc = conn.dataChannel;
    if (!dc || dc.bufferedAmount < 65536) {
      const m = Sim.snap(S); m.t = 's'; m.ack = rem.ts; conn.send(m);
    }
  }
}
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(100, Math.max(0, ts - last)); last = ts;
  const k = dt / 16.667;
  if (mode === 'host' || mode === 'bot' || mode === 'local2p') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 6) { acc -= STEP; n++; tick(); }
    if (n >= 6) acc = 0;
    V = Sim.snap(S);
    V.ev = [];
  } else if (mode === 'guest') sendInput(ts);
  if ((mode === 'host' || mode === 'guest') && performance.now() - lastRx > 4000) toMenu('Connection lost');
  if (V && (mode === 'host' || mode === 'guest' || mode === 'bot' || mode === 'local2p')) hudUpdate(V, k);
  updateFx(k);
  render(ts, k);
}

// ------------------------------------------------------------------ menu
$('bHost').addEventListener('click', hostRoom);
$('bJoin').addEventListener('click', joinRoom);
$('bCancel').addEventListener('click', function () { toMenu(''); });
$('bBot').addEventListener('click', function () {
  audioInit(); me = 0; S = Sim.newSim(); ai = Sim.mkAI(); enterGame('bot');
});
$('bLocal').addEventListener('click', function () {
  audioInit(); me = 0; S = Sim.newSim(); enterGame('local2p');
  toast('P1: WASD + F/G, R magic, T star   P2: arrows + K/L, O magic, P star');
});
$('quit').addEventListener('click', function () { toMenu(''); });
$('bMovesBtn').addEventListener('click', function () { $('mMain').hidden = true; $('mMoves').hidden = false; });
$('bMovesBack').addEventListener('click', function () { $('mMoves').hidden = true; $('mMain').hidden = false; });
$('code').addEventListener('input', function () {
  this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});
$('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinRoom(); });

window.__dbg = { tc: function () { return tc; }, kb: function () { return kb.slice(); }, padId: function () { return padId; }, S: function () { return S; }, mode: function () { return mode; } };
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
resize();
if (typeof location !== 'undefined' && location.hash === '#gallery') { mode = 'gallery'; $('menu').hidden = true; }
requestAnimationFrame(frame);
})();
