// sim.js — game logic (runs on the host / locally). No DOM.
(function (root) {
'use strict';
const W = 960, H = 540, GY = 452, G = 0.85;
const L = 1, R = 2, U = 4, D = 8, P = 16, K = 32, M = 64;

// Attacks. s = startup frames, a = active frames, r = recovery.
// Hitbox: x0..x1 forward from centre, y0..y1 height above feet. lvl: H high, M mid, L low.
const A = {
  jab:   { s: 3,  a: 3,  r: 9,  dmg: 5,  x0: 20, x1: 88,  y0: 100, y1: 140, lvl: 'M', kb: 3,  stun: 13, hs: 3, lunge: 0 },
  cross: { s: 4,  a: 3,  r: 11, dmg: 7,  x0: 20, x1: 98,  y0: 98,  y1: 138, lvl: 'M', kb: 5,  stun: 15, hs: 4, lunge: 1.5 },
  hook:  { s: 6,  a: 3,  r: 14, dmg: 9,  x0: 20, x1: 92,  y0: 105, y1: 152, lvl: 'H', kb: 7,  stun: 18, hs: 5, lunge: 1.5 },
  hp:    { s: 8,  a: 3,  r: 15, dmg: 11, x0: 20, x1: 100, y0: 95,  y1: 135, lvl: 'M', kb: 8,  stun: 20, hs: 5, lunge: 3.2 },
  kk:    { s: 5,  a: 3,  r: 11, dmg: 7,  x0: 20, x1: 115, y0: 55,  y1: 110, lvl: 'M', kb: 5,  stun: 16, hs: 4, lunge: 0 },
  rh:    { s: 10, a: 4,  r: 17, dmg: 13, x0: 20, x1: 130, y0: 105, y1: 155, lvl: 'H', kb: 10, stun: 22, hs: 6, lunge: 2 },
  up:    { s: 6,  a: 4,  r: 18, dmg: 9,  x0: 15, x1: 70,  y0: 60,  y1: 165, lvl: 'M', kb: 4,  stun: 0,  hs: 6, lunge: 0, fly: 1, cr: 1 },
  sw:    { s: 7,  a: 4,  r: 18, dmg: 9,  x0: 20, x1: 120, y0: 0,   y1: 28,  lvl: 'L', kb: 3,  stun: 0,  hs: 5, lunge: 0, fly: 1, cr: 1 },
  ap:    { s: 3,  a: 10, r: 60, dmg: 7,  x0: 15, x1: 80,  y0: 60,  y1: 120, lvl: 'M', kb: 5,  stun: 15, hs: 3, air: 1 },
  ak:    { s: 4,  a: 10, r: 60, dmg: 9,  x0: 15, x1: 105, y0: 0,   y1: 70,  lvl: 'M', kb: 6,  stun: 17, hs: 4, air: 1 },
  dk:    { s: 2,  a: 40, r: 12, dmg: 11, x0: 10, x1: 80,  y0: -45, y1: 45,  lvl: 'M', kb: 7,  stun: 18, hs: 5, air: 1, dive: 1 },
  mg:    { s: 16, a: 1,  r: 22, dmg: 0,  x0: 0,  x1: 0,   y0: 0,   y1: 0,   lvl: 'M', kb: 0,  stun: 0,  hs: 0, proj: 1 }
};
const PJ = { dmg: 14, kb: 7, stun: 20, hs: 5, lvl: 'M' };
// Combo chains: after a connected hit, press the next button to continue.
const CH = {
  jab:   { P: 'cross', K: 'kk' },
  cross: { P: 'hook',  K: 'rh' },
  kk:    { P: 'cross', K: 'rh' },
  hook:  { K: 'rh' },
  hp:    { K: 'rh' }
};

function newF(x, face) {
  return { x: x, y: 0, vx: 0, vy: 0, face: face, hp: 100, en: 25, st: 'idle', t: 0, atk: '', hit: 0, canc: 0,
    chain: 0, stun: 0, buf: 0, bt: 0, combo: 0, inv: 0, gd: '', bg: '', ko: 0, cr: 0, h: 0, p: 0, ph: 0,
    tapD: 0, tapT: 99 };
}
function go(f, st) { f.st = st; f.t = 0; }
function set(f, st) { if (f.st !== st) go(f, st); }

function resetRound(S) {
  S.f = [newF(300, 1), newF(660, -1)];
  S.pj = [];
  S.time = 3600; S.phase = 'intro'; S.pt = 0; S.w = -1; S.stop = 0;
}
function newSim() {
  const S = { f: [], pj: [], wins: [0, 0], round: 1, time: 3600, phase: 'intro', pt: 0, w: -1, stop: 0, ev: [] };
  resetRound(S);
  return S;
}

function pick(f, air) {
  const h = f.h, fwd = f.face > 0 ? (h & R) : (h & L), kick = f.buf === K;
  if (air) return kick ? ((h & D) ? 'dk' : 'ak') : 'ap';
  if (h & D) return kick ? 'sw' : 'up';
  if (fwd) return kick ? 'rh' : 'hp';
  return kick ? 'kk' : 'jab';
}
function startAtk(S, f, id, k) {
  const a = A[id];
  f.st = 'atk'; f.atk = id; f.t = 0; f.hit = 0; f.canc = 0; f.cr = a.cr ? 1 : 0;
  if (!a.air) f.vx = 0;
  if (a.dive) { f.vy = -9; f.vx = f.face * 3.5; }
  S.ev.push({ k: 'sw', x: f.x });
}

function land(S, f) {
  if (f.st === 'fall') { go(f, 'down'); f.vx = 0; S.ev.push({ k: 'thud', x: f.x }); S.ev.push({ k: 'dust', x: f.x, big: 1 }); }
  else if (f.st === 'jump' || (f.st === 'atk' && A[f.atk].air)) {
    S.ev.push({ k: 'dust', x: f.x, big: f.atk === 'dk' ? 1 : 0 });
    go(f, 'idle'); f.vx = 0; f.chain = 0; f.cr = 0;
  }
}

function upd(S, f, o, k) {
  const free = f.st === 'idle' || f.st === 'walk' || f.st === 'crouch';
  if (free && o.x !== f.x) f.face = o.x > f.x ? 1 : -1;
  const h = f.h, Lb = h & L, Rb = h & R, Ub = h & U, Db = h & D;
  const back = f.face > 0 ? Lb : Rb;
  if (f.bt > 0) { f.bt--; if (!f.bt) f.buf = 0; }
  if (f.inv > 0) f.inv--;
  if (f.tapT < 99) f.tapT++;
  f.t++;
  f.gd = '';
  let dashNow = 0;
  if (free) {
    const nd = (h & ~f.ph) & (L | R);
    if (nd) {
      if (f.tapD === nd && f.tapT <= 18) { dashNow = nd; f.tapD = 0; f.tapT = 99; }
      else { f.tapD = nd; f.tapT = 0; }
    }
  }
  switch (f.st) {
    case 'idle': case 'walk': case 'crouch':
      if (f.buf === M) {
        f.buf = 0; f.bt = 0;
        if (f.en >= 50) { f.en -= 50; startAtk(S, f, 'mg', k); }
      } else if (f.buf) { startAtk(S, f, pick(f, false), k); f.buf = 0; f.bt = 0; }
      else if ((f.p & U) || (Ub && !(f.ph & U))) {
        f.vy = 15.5; f.vx = ((Rb ? 1 : 0) - (Lb ? 1 : 0)) * 4; f.cr = 0; go(f, 'jump');
        S.ev.push({ k: 'dust', x: f.x, big: 0 });
      } else if (dashNow) {
        const dir = dashNow === R ? 1 : -1;
        f.vx = dir * (dir === f.face ? 9 : 8); f.cr = 0;
        if (dir !== f.face) f.inv = 8;
        go(f, 'dash');
        S.ev.push({ k: 'dash', x: f.x, dir: dir });
      } else if (Db) {
        set(f, 'crouch'); f.vx = 0; f.cr = 1; if (back) f.gd = 'C';
      } else {
        f.cr = 0;
        const dx = (Rb ? 1 : 0) - (Lb ? 1 : 0);
        if (dx) { f.vx = dx * (dx === f.face ? 3.6 : 2.6); set(f, 'walk'); }
        else { f.vx = 0; set(f, 'idle'); }
        if (back) f.gd = 'S';
      }
      break;
    case 'dash':
      f.vx *= 0.9;
      if (f.t >= 7 && f.buf && f.buf !== M) { startAtk(S, f, pick(f, false), k); f.buf = 0; f.bt = 0; }
      else if (f.t >= 16) { go(f, 'idle'); f.vx = 0; }
      break;
    case 'jump':
      if (f.buf === M) { f.buf = 0; f.bt = 0; }
      else if (f.buf) { startAtk(S, f, pick(f, true), k); f.buf = 0; f.bt = 0; }
      break;
    case 'atk': {
      const a = A[f.atk], t = f.t;
      if (!a.air) { if (a.lunge && t < a.s) f.vx = f.face * a.lunge; else f.vx = 0; }
      if (a.proj && t === a.s) {
        S.pj.push({ x: f.x + f.face * 55, y: 118, vx: f.face * 9, o: k, t: 0 });
        S.ev.push({ k: 'cast', x: f.x + f.face * 55, y: GY - 118 });
      }
      let nx = null;
      if (!a.air && !a.proj && t >= a.s + a.a && f.canc && f.buf && f.chain < 3 && CH[f.atk]) {
        nx = CH[f.atk][f.buf === K ? 'K' : 'P'] || null;
      }
      if (nx) { f.chain++; startAtk(S, f, nx, k); f.buf = 0; f.bt = 0; }
      else if (t >= a.s + a.a + a.r) {
        f.chain = 0;
        if (a.air) go(f, 'jump'); else go(f, 'idle');
      }
      break;
    }
    case 'hurt': case 'block':
      f.vx *= 0.85; if (Math.abs(f.vx) < 0.2) f.vx = 0;
      if (f.t >= f.stun) { go(f, 'idle'); f.combo = 0; f.chain = 0; }
      break;
    case 'down':
      f.vx = 0;
      if (!f.ko && f.t >= 36) { go(f, 'getup'); f.inv = 18; }
      break;
    case 'getup':
      f.vx = 0;
      if (f.t >= 18) { go(f, 'idle'); f.combo = 0; f.chain = 0; }
      break;
  }
  f.x += f.vx;
  if (f.x < 40) { f.x = 40; f.vx = 0; } else if (f.x > W - 40) { f.x = W - 40; f.vx = 0; }
  if (f.vy !== 0 || f.y > 0) {
    f.vy -= G; f.y += f.vy;
    if (f.y <= 0) { f.y = 0; f.vy = 0; land(S, f); }
  }
}

function pushApart(S) {
  const a = S.f[0], b = S.f[1];
  const ok = function (f) { return f.y < 45 && f.st !== 'fall' && f.st !== 'down'; };
  if (ok(a) && ok(b)) {
    const d = b.x - a.x, ad = Math.abs(d);
    if (ad < 52) {
      const s = d >= 0 ? 1 : -1, push = (52 - ad) / 2;
      a.x -= s * push; b.x += s * push;
    }
  }
  a.x = Math.max(40, Math.min(W - 40, a.x));
  b.x = Math.max(40, Math.min(W - 40, b.x));
}

// Apply a hit (melee or projectile). f = attacker, o = defender, dir = push direction (+1 right).
function hitDo(S, f, o, a, dir, cx, cy, proj) {
  if (!proj) f.hit = 1;
  const front = (dir > 0 && o.face < 0) || (dir < 0 && o.face > 0);
  const gtype = o.gd || (o.st === 'block' ? o.bg : '');
  let blocked = false;
  if (gtype && o.y === 0 && front) {
    if (gtype === 'S' && (a.lvl === 'H' || a.lvl === 'M')) blocked = true;
    if (gtype === 'C' && (a.lvl === 'M' || a.lvl === 'L')) blocked = true;
  }
  if (blocked) {
    const chip = Math.max(1, Math.round(a.dmg * 0.15));
    o.hp = Math.max(1, o.hp - chip);
    go(o, 'block'); o.stun = 11; o.vx = dir * a.kb * 0.8; o.bg = gtype; o.cr = gtype === 'C' ? 1 : 0;
    if (!proj) f.canc = 1;
    f.en = Math.min(100, f.en + 3);
    S.ev.push({ k: 'blk', x: cx, y: cy, dmg: chip });
    S.stop = Math.max(S.stop, 2);
  } else {
    o.combo++;
    const sc = Math.max(0.5, 1 - 0.1 * (o.combo - 1));
    const dmg = Math.max(1, Math.round(a.dmg * sc));
    o.hp -= dmg;
    if (!proj) f.canc = 1;
    f.en = Math.min(100, f.en + 8); o.en = Math.min(100, o.en + 4);
    o.chain = 0; o.cr = 0; o.buf = 0; o.bt = 0;
    const air = o.y > 0;
    if (o.hp <= 0) { o.hp = 0; o.ko = 1; }
    if (a.fly || air || o.ko) {
      go(o, 'fall');
      o.vy = o.ko ? 10 : (a.fly ? 9 : 7);
      o.vx = dir * (a.fly ? 4 : a.kb * 0.7);
    } else {
      go(o, 'hurt'); o.stun = a.stun; o.vx = dir * a.kb;
    }
    S.ev.push({ k: 'hit', x: cx, y: cy, dir: dir, dmg: dmg, big: (a.dmg >= 11 || a.fly || proj) ? 1 : 0 });
    S.stop = Math.max(S.stop, a.hs);
    if (o.ko) { S.ev.push({ k: 'ko', x: o.x, y: GY - 80 }); S.stop = 14; }
  }
}

function resolveHits(S) {
  const res = [];
  for (let i = 0; i < 2; i++) {
    const f = S.f[i], o = S.f[1 - i];
    if (f.st !== 'atk' || f.hit) continue;
    const a = A[f.atk];
    if (a.proj) continue;
    if (f.t < a.s || f.t >= a.s + a.a) continue;
    if (o.st === 'fall' || o.st === 'down' || o.st === 'getup' || o.inv > 0) continue;
    const ax0 = f.face > 0 ? f.x + a.x0 : f.x - a.x1, ax1 = f.face > 0 ? f.x + a.x1 : f.x - a.x0;
    const ay0 = f.y + a.y0, ay1 = f.y + a.y1;
    const top = o.y + (o.cr ? 95 : 160);
    if (ax1 > o.x - 20 && ax0 < o.x + 20 && ay1 > o.y && ay0 < top) res.push(i);
  }
  for (let j = 0; j < res.length; j++) {
    const f = S.f[res[j]], o = S.f[1 - res[j]], a = A[f.atk];
    const dir = o.x >= f.x ? 1 : -1;
    hitDo(S, f, o, a, dir, f.x + f.face * (a.x1 - 10), GY - (f.y + (a.y0 + a.y1) / 2), false);
  }
}

function stepProj(S) {
  const pj = S.pj;
  for (let i = pj.length - 1; i >= 0; i--) {
    const p = pj[i];
    p.x += p.vx; p.t++;
    if (p.x < -40 || p.x > W + 40) { pj.splice(i, 1); continue; }
    const o = S.f[1 - p.o];
    if (o.st === 'fall' || o.st === 'down' || o.st === 'getup' || o.inv > 0) continue;
    if (Math.abs(p.x - o.x) < 36) {
      const top = o.y + (o.cr ? 95 : 160);
      if (p.y + 16 > o.y && p.y - 16 < top) {
        hitDo(S, S.f[p.o], o, PJ, p.vx > 0 ? 1 : -1, p.x, GY - p.y, true);
        pj.splice(i, 1);
      }
    }
  }
  for (let i = pj.length - 1; i >= 0; i--) {
    for (let j = i - 1; j >= 0; j--) {
      if (pj[i] && pj[j] && pj[i].o !== pj[j].o && Math.abs(pj[i].x - pj[j].x) < 34) {
        S.ev.push({ k: 'clash', x: (pj[i].x + pj[j].x) / 2, y: GY - 118 });
        pj.splice(i, 1); pj.splice(j, 1);
        break;
      }
    }
  }
}

function endRound(S) {
  const a = S.f[0], b = S.f[1];
  let w = -1;
  if (a.hp > b.hp) w = 0; else if (b.hp > a.hp) w = 1;
  S.w = w; if (w >= 0) S.wins[w]++;
  S.phase = 'over'; S.pt = 0;
}

function step(S, i0, i1) {
  S.ev = [];
  const ins = [i0, i1], live = S.phase === 'fight';
  for (let k = 0; k < 2; k++) {
    const f = S.f[k], inp = live ? ins[k] : { h: 0, p: 0 };
    f.h = inp.h | 0; f.p |= inp.p | 0;
    if (inp.p & (P | K | M)) { f.buf = (inp.p & M) ? M : (inp.p & K) ? K : P; f.bt = 8; }
  }
  if (S.stop > 0) { S.stop--; return; }
  upd(S, S.f[0], S.f[1], 0);
  upd(S, S.f[1], S.f[0], 1);
  pushApart(S);
  stepProj(S);
  resolveHits(S);
  for (let k = 0; k < 2; k++) { S.f[k].ph = S.f[k].h; S.f[k].p = 0; }
  S.pt++;
  if (S.phase === 'intro') {
    if (S.pt >= 110) { S.phase = 'fight'; S.pt = 0; }
  } else if (S.phase === 'fight') {
    S.time--;
    if (S.f[0].hp <= 0 || S.f[1].hp <= 0 || S.time <= 0) endRound(S);
  } else if (S.phase === 'over') {
    if (S.pt >= 170) {
      if (S.wins[0] >= 2 || S.wins[1] >= 2) { S.phase = 'match'; S.pt = 0; }
      else { S.round++; resetRound(S); }
    }
  } else if (S.phase === 'match') {
    if (S.pt >= 360) { S.wins = [0, 0]; S.round = 1; resetRound(S); }
  }
}

function r1(n) { return Math.round(n * 10) / 10; }
function snap(S) {
  return {
    f: S.f.map(function (f) {
      return { x: r1(f.x), y: r1(f.y), vx: r1(f.vx), vy: r1(f.vy), face: f.face, hp: f.hp, en: Math.round(f.en),
        st: f.st, t: f.t, atk: f.atk, gd: f.gd, combo: f.combo, cr: f.cr, ko: f.ko, ch: f.chain };
    }),
    pj: S.pj.map(function (p) { return { x: r1(p.x), y: p.y, vx: p.vx, o: p.o, t: p.t }; }),
    phase: S.phase, pt: S.pt, round: S.round, wins: S.wins, time: S.time, w: S.w, stop: S.stop, ev: S.ev
  };
}

// Simple bot
function mkAI() { return { t: 0, mode: 'app', press: 0, sub: 0 }; }
function aiStep(ai, S, k) {
  const me = S.f[k], op = S.f[1 - k];
  const d = Math.abs(op.x - me.x);
  const toward = op.x > me.x ? R : L, away = op.x > me.x ? L : R;
  let h = 0, p = 0;
  ai.t--;
  if (ai.t <= 0) {
    ai.t = 10 + Math.floor(Math.random() * 18);
    ai.press = 0; ai.sub = Math.random();
    if (d > 170) ai.mode = 'app';
    else {
      const r = Math.random();
      ai.mode = r < 0.45 ? 'atk' : r < 0.7 ? 'grd' : r < 0.85 ? 'bck' : 'jmp';
    }
  }
  if (op.st === 'atk' && d < 150 && Math.random() < 0.06) ai.mode = 'grd';
  switch (ai.mode) {
    case 'app':
      h = toward; if (d <= 170) ai.t = 0;
      if (d > 260 && me.en >= 50 && me.st === 'idle' && Math.random() < 0.03) { p = M; h = 0; }
      break;
    case 'atk':
      if (d > 130) h = toward;
      if (!ai.press && d < 135 && me.st !== 'atk') {
        ai.press = 1; p = ai.sub < 0.5 ? P : K;
        if (ai.sub < 0.15) h |= toward; else if (ai.sub > 0.88) h |= D;
      } else if (me.st === 'atk' && me.canc && ai.press > 0 && ai.press < 3 && Math.random() < 0.25) {
        ai.press++; p = Math.random() < 0.6 ? P : K;
      }
      break;
    case 'grd': h = away | (ai.sub < 0.3 ? D : 0); break;
    case 'bck': h = away; break;
    case 'jmp':
      if (!ai.press) { ai.press = 1; p = U; h = U | toward; }
      break;
  }
  return { h: h, p: p };
}

const Sim = { W: W, H: H, GY: GY, A: A, B: { L: L, R: R, U: U, D: D, P: P, K: K, M: M },
  newSim: newSim, step: step, snap: snap, mkAI: mkAI, aiStep: aiStep };
if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
