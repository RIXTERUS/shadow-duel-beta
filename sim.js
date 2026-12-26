// sim.js — game logic (runs on the host / locally). No DOM.
(function (root) {
'use strict';
const W = 960, H = 540, GY = 452, G = 0.85, TAU = Math.PI * 2;
const L = 1, R = 2, U = 4, D = 8, P = 16, K = 32, M = 64, SB = 128;

// Attacks. s = startup frames, a = active frames, r = recovery.
// Hitbox: x0..x1 forward from centre, y0..y1 height above feet. lvl: H high, M mid, L low.
// lunge/lt: forward speed during the first lt frames. mvx: set horizontal speed (x facing) at start.
// spin: body turns around its vertical axis N times. rot: [radians (+forward), frames] body rotation.
// gh: leave after-images. air: air attack (ends on landing). fly: knocks the victim down.
const A = {
  // --- punches
  jab:   { s: 3,  a: 3,  r: 9,  dmg: 5,  x0: 20, x1: 88,  y0: 100, y1: 140, lvl: 'M', kb: 3,  stun: 13, hs: 3 },
  cross: { s: 4,  a: 3,  r: 11, dmg: 7,  x0: 20, x1: 98,  y0: 98,  y1: 138, lvl: 'M', kb: 5,  stun: 15, hs: 4, lunge: 1.5 },
  hook:  { s: 6,  a: 3,  r: 14, dmg: 9,  x0: 20, x1: 92,  y0: 105, y1: 152, lvl: 'H', kb: 7,  stun: 18, hs: 5, lunge: 1.5 },
  hp:    { s: 8,  a: 3,  r: 15, dmg: 11, x0: 20, x1: 100, y0: 95,  y1: 135, lvl: 'M', kb: 8,  stun: 20, hs: 5, lunge: 3.2 },
  rush:  { s: 5,  a: 6,  r: 18, dmg: 14, x0: 20, x1: 118, y0: 85,  y1: 150, lvl: 'M', kb: 10, stun: 22, hs: 6, lunge: 7.5, lt: 11, gh: 1 },
  bf:    { s: 10, a: 4,  r: 16, dmg: 12, x0: 20, x1: 105, y0: 95,  y1: 160, lvl: 'H', kb: 9,  stun: 20, hs: 5, spin: 1 },
  lp:    { s: 4,  a: 3,  r: 11, dmg: 6,  x0: 20, x1: 95,  y0: 15,  y1: 70,  lvl: 'L', kb: 3,  stun: 13, hs: 3, cr: 1 },
  up:    { s: 6,  a: 4,  r: 18, dmg: 10, x0: 15, x1: 70,  y0: 60,  y1: 175, lvl: 'M', kb: 4,  stun: 0,  hs: 6, fly: 1, cr: 1 },
  // --- kicks
  hk:    { s: 7,  a: 3,  r: 15, dmg: 9,  x0: 20, x1: 108, y0: 100, y1: 170, lvl: 'H', kb: 6,  stun: 17, hs: 4 },
  kk:    { s: 7,  a: 3,  r: 13, dmg: 9,  x0: 20, x1: 130, y0: 60,  y1: 108, lvl: 'M', kb: 7,  stun: 18, hs: 4, lunge: 3 },
  rh:    { s: 10, a: 4,  r: 17, dmg: 13, x0: 20, x1: 130, y0: 105, y1: 155, lvl: 'H', kb: 10, stun: 22, hs: 6, lunge: 2 },
  sk:    { s: 11, a: 4,  r: 18, dmg: 12, x0: 20, x1: 128, y0: 95,  y1: 165, lvl: 'H', kb: 9,  stun: 21, hs: 5, spin: 1 },
  sw:    { s: 7,  a: 4,  r: 18, dmg: 9,  x0: 20, x1: 120, y0: 0,   y1: 28,  lvl: 'L', kb: 3,  stun: 0,  hs: 5, fly: 1, cr: 1, spin: 1 },
  sl:    { s: 6,  a: 12, r: 16, dmg: 10, x0: 20, x1: 140, y0: 0,   y1: 28,  lvl: 'L', kb: 4,  stun: 0,  hs: 5, fly: 1, cr: 1, lunge: 8, lt: 18, gh: 1 },
  cp:    { s: 12, a: 5,  r: 18, dmg: 12, x0: 15, x1: 118, y0: 30,  y1: 135, lvl: 'M', kb: 8,  stun: 0,  hs: 5, fly: 1, lunge: 4, lt: 17, rot: [Math.PI, 10] },
  hs:    { s: 10, a: 6,  r: 20, dmg: 11, x0: 5,  x1: 100, y0: 80,  y1: 215, lvl: 'M', kb: 4,  stun: 0,  hs: 6, fly: 1, rot: [Math.PI, 8] },
  // --- air attacks
  ap:    { s: 3,  a: 10, r: 60, dmg: 7,  x0: 15, x1: 80,  y0: 60,  y1: 120, lvl: 'M', kb: 5,  stun: 15, hs: 3, air: 1 },
  ak:    { s: 4,  a: 10, r: 60, dmg: 9,  x0: 15, x1: 105, y0: 0,   y1: 70,  lvl: 'M', kb: 6,  stun: 17, hs: 4, air: 1 },
  dk:    { s: 2,  a: 40, r: 12, dmg: 11, x0: 10, x1: 80,  y0: -45, y1: 45,  lvl: 'M', kb: 7,  stun: 18, hs: 5, air: 1, dive: 1 },
  ru:    { s: 3,  a: 10, r: 30, dmg: 12, x0: 5,  x1: 62,  y0: 60,  y1: 215, lvl: 'M', kb: 3,  stun: 0,  hs: 6, air: 1, fly: 1, mvx: 1.2 },
  tk:    { s: 4,  a: 12, r: 40, dmg: 11, x0: 10, x1: 105, y0: 50,  y1: 140, lvl: 'M', kb: 7,  stun: 19, hs: 5, air: 1, spin: 2, mvx: 0 },
  fk:    { s: 2,  a: 14, r: 40, dmg: 13, x0: 10, x1: 118, y0: 20,  y1: 120, lvl: 'M', kb: 9,  stun: 0,  hs: 6, air: 1, fly: 1, gh: 1, mvx: 4.5, rot: [TAU, 12] },
  jk:    { s: 3,  a: 14, r: 40, dmg: 10, x0: 10, x1: 112, y0: 0,   y1: 95,  lvl: 'M', kb: 7,  stun: 18, hs: 5, air: 1, mvx: 5 },
  bk:    { s: 10, a: 5,  r: 40, dmg: 11, x0: 15, x1: 122, y0: -110, y1: 30, lvl: 'H', kb: 6,  stun: 0,  hs: 5, air: 1, fly: 1, mvx: -3.5, rot: [-TAU, 9] },
  // --- projectiles
  mg:    { s: 16, a: 1,  r: 22, dmg: 0,  x0: 0,  x1: 0,   y0: 0,   y1: 0,   lvl: 'M', kb: 0,  stun: 0,  hs: 0, proj: 1 },
  th:    { s: 5,  a: 1,  r: 12, dmg: 0,  x0: 0,  x1: 0,   y0: 0,   y1: 0,   lvl: 'M', kb: 0,  stun: 0,  hs: 0, proj: 1, star: 1 }
};
const PJ = { f: { dmg: 14, kb: 7, stun: 20, hs: 5, lvl: 'M', rx: 36, ry: 16 },
             s: { dmg: 6,  kb: 3, stun: 13, hs: 2, lvl: 'H', rx: 28, ry: 9 } };
const STAR_CD = 90;   // 1.5 s at 60 fps
// Combo chains: after a connected hit, press the next button to continue.
const CH = {
  jab:   { P: 'cross', K: 'hk' },
  cross: { P: 'hook',  K: 'rh' },
  hk:    { P: 'cross', K: 'rh' },
  kk:    { P: 'cross', K: 'rh' },
  hook:  { K: 'rh' },
  hp:    { K: 'rh' }
};
// Extra press upgrades (no hit needed): F+P,P = rush; D+K,K = slide; U+K,K = flying kick
const XT = { hp: { P: 'rush' }, sw: { K: 'sl' }, tk: { K: 'fk' } };

function newF(x, face) {
  return { x: x, y: 0, vx: 0, vy: 0, face: face, hp: 100, en: 25, st: 'idle', t: 0, atk: '', hit: 0, canc: 0,
    chain: 0, stun: 0, buf: 0, bt: 0, combo: 0, inv: 0, gd: '', bg: '', ko: 0, cr: 0, h: 0, p: 0, ph: 0,
    tapD: 0, tapT: 99, cd: 0 };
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

// direction relative to facing
function dirOf(f) {
  const h = f.h, r = !!(h & R), l = !!(h & L);
  const F = f.face > 0 ? r : l, B2 = f.face > 0 ? l : r;
  return { F: F && !B2, B: B2 && !F, U: !!(h & U), D: !!(h & D) };
}
function pickGround(d, kick) {
  if (!kick) {
    if (d.D && d.B) return 'up';
    if (d.D) return 'lp';
    if (d.B) return 'bf';
    if (d.F) return 'hp';
    return 'jab';
  }
  if (d.D && d.B) return 'hs';
  if (d.D && d.F) return 'cp';
  if (d.D) return 'sw';
  if (d.B) return 'sk';
  if (d.F) return 'kk';
  return 'hk';
}
function pickLaunch(d, kick) {
  if (!kick) return 'ru';
  return d.F ? 'jk' : d.B ? 'bk' : 'tk';
}
function pickAir(d, kick) { return kick ? (d.D ? 'dk' : 'ak') : 'ap'; }

function startAtk(S, f, id) {
  const a = A[id];
  f.st = 'atk'; f.atk = id; f.t = 0; f.hit = 0; f.canc = 0; f.cr = a.cr ? 1 : 0;
  if (!a.air) f.vx = 0;
  if (a.mvx !== undefined) f.vx = f.face * a.mvx;
  if (a.dive) { f.vy = -9; f.vx = f.face * 3.5; }
  S.ev.push({ k: 'sw', x: f.x });
}
function launch(S, f, id) {
  f.vy = 15.5; f.y = 0.01; f.cr = 0;
  S.ev.push({ k: 'dust', x: f.x, big: 0 });
  startAtk(S, f, id);
}

function land(S, f) {
  if (f.st === 'fall') { go(f, 'down'); f.vx = 0; S.ev.push({ k: 'thud', x: f.x }); S.ev.push({ k: 'dust', x: f.x, big: 1 }); }
  else if (f.st === 'jump' || f.st === 'bflip' || (f.st === 'atk' && A[f.atk].air)) {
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
  if (f.cd > 0) f.cd--;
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
        if (f.en >= 50) { f.en -= 50; startAtk(S, f, 'mg'); }
      } else if (f.buf === SB) {
        f.buf = 0; f.bt = 0;
        if (f.cd <= 0) { f.cd = STAR_CD; startAtk(S, f, 'th'); }
      } else if (f.buf) {
        const kick = f.buf === K, d = dirOf(f);
        f.buf = 0; f.bt = 0;
        if (d.U) launch(S, f, pickLaunch(d, kick));
        else startAtk(S, f, pickGround(d, kick));
      } else if ((f.p & U) || (Ub && !(f.ph & U))) {
        f.vy = 15.5; f.vx = ((Rb ? 1 : 0) - (Lb ? 1 : 0)) * 4; f.cr = 0; go(f, 'jump');
        S.ev.push({ k: 'dust', x: f.x, big: 0 });
      } else if (dashNow) {
        const dir = dashNow === R ? 1 : -1;
        f.cr = 0;
        if (dir === f.face) {
          f.vx = dir * 9; go(f, 'dash');
          S.ev.push({ k: 'dash', x: f.x, dir: dir });
        } else {                                   // back-flip: short jump away, invulnerable at first
          f.vx = dir * 5.5; f.vy = 11; f.inv = 16; go(f, 'bflip');
          S.ev.push({ k: 'dust', x: f.x, big: 0 }); S.ev.push({ k: 'dash', x: f.x, dir: dir });
        }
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
      if (f.t >= 7 && (f.buf === P || f.buf === K)) {
        const kick = f.buf === K; f.buf = 0; f.bt = 0;
        startAtk(S, f, pickGround(dirOf(f), kick));
      } else if (f.t >= 16) { go(f, 'idle'); f.vx = 0; }
      break;
    case 'bflip':
      if (f.buf) { f.buf = 0; f.bt = 0; }
      break;
    case 'jump':
      if (f.buf === M || f.buf === SB) { f.buf = 0; f.bt = 0; }
      else if (f.buf) {
        const kick = f.buf === K, d = dirOf(f);
        f.buf = 0; f.bt = 0;
        // button pressed right after take-off = launch move (U+punch, U+kick, UF+kick, UB+kick)
        if (f.t <= 8 && f.vy > 5) startAtk(S, f, pickLaunch(d, kick));
        else startAtk(S, f, pickAir(d, kick));
      }
      break;
    case 'atk': {
      const a = A[f.atk], t = f.t;
      if (!a.air) { const lt = a.lt || a.s; if (a.lunge && t < lt) f.vx = f.face * a.lunge; else f.vx = 0; }
      if (a.proj && t === a.s) {
        if (a.star) {
          S.pj.push({ x: f.x + f.face * 40, y: 122, vx: f.face * 12, o: k, t: 0, k: 's' });
          S.ev.push({ k: 'throw', x: f.x + f.face * 40, y: GY - 122 });
        } else {
          S.pj.push({ x: f.x + f.face * 55, y: 118, vx: f.face * 9, o: k, t: 0, k: 'f' });
          S.ev.push({ k: 'cast', x: f.x + f.face * 55, y: GY - 118 });
        }
      }
      let nx = null;
      if (!a.proj && (f.buf === P || f.buf === K)) {
        const b = f.buf === K ? 'K' : 'P';
        if (XT[f.atk] && XT[f.atk][b] && t >= 2 && t < a.s + a.a + 3) nx = XT[f.atk][b];
        else if (!a.air && t >= a.s + a.a && f.canc && f.chain < 3 && CH[f.atk]) nx = CH[f.atk][b] || null;
      }
      if (nx) { if (!A[nx].air) f.chain++; startAtk(S, f, nx); f.buf = 0; f.bt = 0; }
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
    S.ev.push({ k: 'hit', x: cx, y: cy, dir: dir, dmg: dmg, big: (a.dmg >= 11 || a.fly) ? 1 : 0 });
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
    const p = pj[i], kind = PJ[p.k];
    p.x += p.vx; p.t++;
    if (p.x < -40 || p.x > W + 40) { pj.splice(i, 1); continue; }
    const o = S.f[1 - p.o];
    if (o.st === 'fall' || o.st === 'down' || o.st === 'getup' || o.inv > 0) continue;
    if (Math.abs(p.x - o.x) < kind.rx) {
      const top = o.y + (o.cr ? 95 : 160);
      if (p.y + kind.ry > o.y && p.y - kind.ry < top) {
        hitDo(S, S.f[p.o], o, kind, p.vx > 0 ? 1 : -1, p.x, GY - p.y, true);
        pj.splice(i, 1);
      }
    }
  }
  // fireball vs fireball: both vanish; fireball vs star: the star is destroyed; stars pass each other
  const dead = [];
  for (let i = 0; i < pj.length; i++) {
    for (let j = i + 1; j < pj.length; j++) {
      const a = pj[i], b = pj[j];
      if (a.o === b.o || Math.abs(a.x - b.x) >= 34) continue;
      if (a.k === 'f' && b.k === 'f') { dead.push(i, j); S.ev.push({ k: 'clash', x: (a.x + b.x) / 2, y: GY - 118 }); }
      else if (a.k === 'f' && b.k === 's') dead.push(j);
      else if (a.k === 's' && b.k === 'f') dead.push(i);
    }
  }
  dead.sort(function (x, y) { return y - x; });
  for (let i = 0; i < dead.length; i++) if (i === 0 || dead[i] !== dead[i - 1]) pj.splice(dead[i], 1);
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
    if (inp.p & (P | K | M | SB)) { f.buf = (inp.p & SB) ? SB : (inp.p & M) ? M : (inp.p & K) ? K : P; f.bt = 8; }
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
        st: f.st, t: f.t, atk: f.atk, gd: f.gd, combo: f.combo, cr: f.cr, ko: f.ko, ch: f.chain, cd: f.cd };
    }),
    pj: S.pj.map(function (p) { return { x: r1(p.x), y: p.y, vx: p.vx, o: p.o, t: p.t, k: p.k }; }),
    phase: S.phase, pt: S.pt, round: S.round, wins: S.wins, time: S.time, w: S.w, stop: S.stop, ev: S.ev
  };
}

// ---------------------------------------------------------------- bot
// recipes: direction letters relative to the bot's facing (F forward, B back, U up, D down) + button
const RECIPES = [['', P], ['F', P], ['B', P], ['D', P], ['DB', P], ['', K], ['F', K], ['B', K], ['D', K], ['DF', K], ['DB', K],
  ['U', P], ['U', K], ['UF', K], ['UB', K]];
function mkAI() { return { t: 0, mode: 'app', press: 0, sub: 0, q: [], script: [] }; }
function bits(str, toward, away) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charAt(i);
    if (c === 'F') h |= toward; else if (c === 'B') h |= away; else if (c === 'U') h |= U; else if (c === 'D') h |= D;
  }
  return h;
}
function aiStep(ai, S, k) {
  const me = S.f[k], op = S.f[1 - k];
  const d = Math.abs(op.x - me.x);
  const toward = op.x > me.x ? R : L, away = op.x > me.x ? L : R;
  if (ai.script.length) { const s = ai.script.shift(); return { h: s.d === 'T' ? toward : s.d === 'A' ? away : 0, p: s.p || 0 }; }
  let h = 0, p = 0;
  ai.t--;
  if (ai.t <= 0) {
    ai.t = 10 + Math.floor(Math.random() * 18);
    ai.press = 0; ai.sub = Math.random();
    if (d > 170) ai.mode = 'app';
    else {
      const r = Math.random();
      ai.mode = r < 0.5 ? 'atk' : r < 0.7 ? 'grd' : r < 0.85 ? 'bck' : 'jmp';
    }
  }
  if (op.st === 'atk' && d < 150 && Math.random() < 0.06) ai.mode = 'grd';
  switch (ai.mode) {
    case 'app':
      h = toward; if (d <= 170) ai.t = 0;
      if (me.st === 'idle' || me.st === 'walk') {
        if (d > 260 && me.en >= 50 && Math.random() < 0.03) { p = M; h = 0; }
        else if (d > 190 && me.cd <= 0 && Math.random() < 0.03) { p = SB; h = 0; }
        else if (d > 220 && Math.random() < 0.01) ai.script = [{ d: 'T' }, { d: 0 }, { d: 0 }, { d: 'T' }, { d: 'T' }, { d: 'T' }, { d: 'T' }, { d: 'T' }, { d: 'T' }];
      }
      break;
    case 'atk':
      if (d > 130) h = toward;
      if (!ai.press && d < 135 && me.st !== 'atk') {
        const rc = RECIPES[Math.floor(Math.random() * RECIPES.length)];
        ai.press = 1; p = rc[1]; h |= bits(rc[0], toward, away);
        if (Math.random() < 0.35) ai.q.push({ n: 5 + Math.floor(Math.random() * 4), h: bits(rc[0], toward, away), p: rc[1] });
      } else if (me.st === 'atk' && me.canc && ai.press > 0 && ai.press < 3 && Math.random() < 0.25) {
        ai.press++; p = Math.random() < 0.6 ? P : K;
      }
      break;
    case 'grd': h = away | (ai.sub < 0.3 ? D : 0); break;
    case 'bck':
      h = away;
      if (!ai.press && ai.sub < 0.12 && (me.st === 'idle' || me.st === 'walk')) { ai.press = 1; ai.script = [{ d: 'A' }, { d: 0 }, { d: 0 }, { d: 'A' }, { d: 'A' }, { d: 'A' }]; }
      break;
    case 'jmp':
      if (!ai.press) { ai.press = 1; p = U; h = U | toward; }
      break;
  }
  for (let i = ai.q.length - 1; i >= 0; i--) {
    const e = ai.q[i];
    if (--e.n <= 0) { h |= e.h; p |= e.p; ai.q.splice(i, 1); }
  }
  return { h: h, p: p };
}

const Sim = { W: W, H: H, GY: GY, A: A, STAR_CD: STAR_CD, B: { L: L, R: R, U: U, D: D, P: P, K: K, M: M, S: SB },
  newSim: newSim, step: step, snap: snap, mkAI: mkAI, aiStep: aiStep };
if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
