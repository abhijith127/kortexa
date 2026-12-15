// film.js — Kortexa intro ("One box, many verbs"). Dark Tech Keynote style; engine.js draws, this file directs.
// Every scene is a pure function of t. Times come from TL (seconds, 120 bpm: beat = 0.5 s).
import * as E from './engine.js';
const { clamp, lerp, seg, ss, eo, ei, eio, back, mulberry, hash, W, H, PAL } = E;

const ACC = '#8B7CFF';
E.setAccent(ACC);
export const DUR = 56;

// ───────────────────────── timeline ─────────────────────────
const TL = {
  freeze: 4.0, reveal: 5.2, hero: 6.0, glide: 6.0,
  // prompts typed into the box: [id, text, start, end, chars per second]
  prompts: [
    ['p1', 'Explain recursion simply', 9.6, 14.3, 16],
    ['p2', '∫ x² dx from 0 to 3', 14.45, 17.3, 16],
    ['p3', 'Research free GPUs for ML', 21.5, 27.3, 16],
    ['p4', '/deck Photosynthesis', 27.4, 33.2, 16],
    ['p5', 'Quiz me, then plan my week', 33.3, 39.1, 24],
    ['p6', '@studio Add a dark mode toggle', 39.2, 45.0, 16],
    ['p7', 'Ask anything.', 51.1, 55.2, 16],
  ],
  submits: [11.45, 15.6, 23.0, 28.6, 34.5, 41.2],
  headlines: [
    ['h1', 'Your day, sorted.', 6.9, 9.45, 230],
    ['h2', 'Ask anything.', 12.0, 14.45, 200],
    ['h3', 'Research, with sources.', 24.0, 27.25, 200],
    ['h4', 'Decks, docs, images, video.', 29.9, 33.2, 170],
    ['h5', 'Study tools. Zero tokens.', 36.1, 39.1, 250],
    ['h6', 'Build in Studio, on your laptop.', 41.6, 45.0, 40],
    ['h7', 'Every device. One account.', 45.7, 49.0, 150],
  ],
  number: { cut: 17.3, lock: 17.95, label: 18.1, end: 21.0 },
  wordmark: 51.2, end: 55.2,
};

// ───────────────────────── helpers ─────────────────────────
const mono = (px, wt = 500) => E.font(px, wt, 'mono');
const R4 = (x, y, w, h) => ({ x, y, w, h });                 // top-left rect
const C4 = (cx, cy, w, h) => ({ x: cx - w / 2, y: cy - h / 2, w, h }); // centre rect
const lerpRect = (a, b, p) => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: lerp(a.w, b.w, p), h: lerp(a.h, b.h, p) });
const blink = t => (t * 2) % 1 < 0.55 ? 1 : 0.12;
function text(g, s, x, y, { f = E.font(28, 500), c = PAL.text, a = 1, align = 'left', base = 'alphabetic' } = {}) {
  if (a <= 0) return; g.save(); g.globalAlpha *= a; g.font = f; g.fillStyle = c; g.textAlign = align; g.textBaseline = base; g.fillText(s, x, y); g.restore();
}

// ───────────────────────── the box ─────────────────────────
const HERO = C4(960, 540, 980, 96), LOW = C4(960, 912, 1080, 92);
function boxRect(t) {
  if (t < TL.glide) return HERO;
  if (t < 49.6) return lerpRect(HERO, LOW, eio(seg(t, TL.glide, TL.glide + 0.55)));
  return lerpRect(LOW, HERO, eio(seg(t, 50.4, 51.0)));
}
function boxAlpha(t) {
  if (t < TL.reveal) return 0;
  if (t >= TL.number.cut && t < TL.number.end) return 0;                  // the number owns the screen
  if (t >= 45.0 && t < 50.4) return 1 - ss(seg(t, 45.0, 45.3));             // hidden while laptop + phone are shown
  if (t >= 50.4 && t < 51.0) return ss(seg(t, 50.4, 50.8));
  if (t >= TL.end) return 1 - seg(t, TL.end + 0.45, TL.end + 0.6);
  return 1;
}
function promptAt(t) {
  for (const [id, s, t0, t1, cps] of TL.prompts) if (t >= t0 && t < t1) return { id, s, t0, t1, n: Math.min([...s].length, Math.floor((t - t0) * cps)) };
  return null;
}
function drawBox(g, t, rect = boxRect(t), opts = {}) {
  const { glowK = 1, squash = 1 } = opts;
  let { x, y, w, h } = rect; const cx = x + w / 2, cy = y + h / 2;
  h *= squash; y = cy - h / 2;
  const press = TL.submits.reduce((m, s) => Math.max(m, 1 - Math.abs(t - s - 0.04) / 0.08), 0);
  const pk = 1 - 0.018 * clamp(press);
  g.save(); g.translate(cx, cy); g.scale(pk, pk); g.translate(-cx, -cy);
  // halo (wide ellipse of the accent) + ring
  const pulse = 1 + 0.6 * clamp(press) + 0.25 * Math.sin(t * Math.PI);
  g.save(); g.translate(cx, cy); g.scale(1, (h / w) * 2.4); E.glow(g, 0, 0, w * 0.62, ACC, 0.12 * glowK * pulse); g.restore();
  g.save(); g.shadowColor = E.rgba(ACC, 0.7 * glowK); g.shadowBlur = 30 * glowK; g.fillStyle = '#13151D'; E.rr(g, x, y, w, h, h * 0.42); g.fill(); g.restore();
  g.lineWidth = 1.5; g.strokeStyle = E.rgba(ACC, 0.85 * glowK); E.rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, h * 0.42); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + h * 0.5, y + 2); g.lineTo(x + w - h * 0.5, y + 2); g.stroke();
  if (squash > 0.35) {
    // left icons (mic, plus) and the send button
    const r = h * 0.21;
    for (const [i, gl] of [[0, 'mic'], [1, '+']]) {
      const ix = x + h * 0.55 + i * r * 2.5; g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.arc(ix, cy, r, 0, E.TAU); g.fill();
      text(g, gl === '+' ? '+' : '•', ix, cy + 1, { f: E.font(r * 1.3, 500), c: PAL.dim, align: 'center', base: 'middle' });
    }
    g.save(); g.shadowColor = E.rgba(ACC, 0.8); g.shadowBlur = 18; g.fillStyle = ACC; g.beginPath(); g.arc(x + w - h * 0.5, cy, r * 1.05, 0, E.TAU); g.fill(); g.restore();
    g.strokeStyle = '#0B0B12'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
    g.moveTo(x + w - h * 0.5, cy + r * 0.5); g.lineTo(x + w - h * 0.5, cy - r * 0.5); g.moveTo(x + w - h * 0.5 - r * 0.42, cy - r * 0.08); g.lineTo(x + w - h * 0.5, cy - r * 0.5); g.lineTo(x + w - h * 0.5 + r * 0.42, cy - r * 0.08); g.stroke();
    // text + caret
    const tx = x + h * 0.55 + r * 2.5 + r * 2.2, p = opts.noText ? null : promptAt(t);
    g.font = E.font(h * 0.32, 500);
    const typed = p ? [...p.s].slice(0, p.n).join('') : '';
    if (typed) text(g, typed, tx, cy + h * 0.11, { f: E.font(h * 0.32, 500) });
    else text(g, 'Ask Kortexa…', tx, cy + h * 0.11, { f: E.font(h * 0.32, 400), c: PAL.mute });
    const tw = typed ? g.measureText(typed).width : 0, typing = p && p.n < [...p.s].length;
    E.caret(g, typed ? tx + tw + 4 : tx - 8, cy, h * 0.4, { on: typing ? 1 : blink(t), glow: 0.5 });
  }
  g.restore();
}

// ───────────────────────── storm (0–4 s) and the snap (6–7.6 s) ─────────────────────────
const KINDS = [
  ['exam', 'Exam in 2 days', 'DBMS · units 3 to 5', '9:02'], ['att', 'Attendance 71%', 'Below the 75% line', '9:10'],
  ['due', 'Lab report due', 'Tonight, 11:59 pm', '9:15'], ['due', 'Group chat', '48 new messages', '9:21'],
  ['exam', 'Quiz tomorrow', 'Operating systems', '9:30'], ['due', 'Lab code', '3 errors in main.c', '9:41'],
  ['att', 'Missed class', 'Computer networks', '9:44'], ['due', '14 tabs open', 'Lecture notes, PDFs', '9:50'],
];
const CAT = { exam: 0, att: 1, due: 2 };
const N = 64;
const ITEMS = (() => {
  const R = mulberry(20261215), out = [];
  for (let i = 0; i < N; i++) {
    const k = KINDS[i % KINDS.length];
    out.push({ i, cat: CAT[k[0]], title: k[1], body: k[2], time: k[3], app: i % 7, spawn: 3.75 * Math.pow((i + 1) / N, 0.55) - 0.12,
      x: 160 + R() * 1600, y: 110 + R() * 860, z: -0.5 + R() * 0.9, rot: (R() - 0.5) * 0.12, sc: 0.8 + R() * 0.35, badge: R() < 0.45 ? String(1 + Math.floor(R() * 40)) : null });
  }
  out.sort((a, b) => a.z - b.z);
  return out;
})();
const NW = 430, NH = 86;
function stormCam(t) {
  const u = Math.min(t, TL.freeze - 0.01), sh = seg(u, 2.4, 4) * 5;
  return E.camera({ zoom: 1 + 0.12 * ss(seg(u, 0, 4)), rot: 0.05 * ss(seg(u, 1.4, 4)), sx: (hash(Math.floor(u * 24) * 1.7) - 0.5) * sh, sy: (hash(Math.floor(u * 24) * 3.1) - 0.5) * sh });
}
function stormPose(it, t) {
  const c = stormCam(t), P = c.proj(it.x, it.y, it.z * 0.35); if (!P) return null;
  const p = seg(Math.min(t, TL.freeze), it.spawn, it.spawn + 0.25);
  return { x: P.x, y: P.y - 40 * (1 - back(p, 1.3)), rot: c.rot + it.rot, s: P.s * it.sc, a: clamp(p * 3) };
}
const CARDS = [{ cx: 530, cy: 470 }, { cx: 960, cy: 470 }, { cx: 1390, cy: 470 }];
const SNAP = (() => {  // start times: grouped by card, left to right, one every ~17 ms
  const order = [...ITEMS].sort((a, b) => a.cat - b.cat || a.x - b.x), m = new Map();
  order.forEach((it, r) => m.set(it, 6.05 + r * 0.0175)); return m;
})();
function drawNotif(g, pose, it, alpha, withBadge) {
  g.save(); const cs = Math.cos(pose.rot) * pose.s, sn = Math.sin(pose.rot) * pose.s;
  g.setTransform(cs, sn, -sn, cs, pose.x, pose.y);
  E.notif(g, -NW / 2, -NH / 2, NW, NH, { app: it.app, title: it.title, body: it.body, time: it.time, badge: withBadge ? it.badge : null, alpha });
  g.restore();
}
function drawStorm(g, t) {
  const dim = t < TL.freeze ? 0 : 0.55 + 0.15 * seg(t, TL.reveal, TL.hero);
  for (const it of ITEMS) {
    const pose = stormPose(it, t); if (!pose || pose.a <= 0) continue;
    const st = SNAP.get(it);
    if (t >= TL.hero && t >= st) {   // flying into its Today card
      const p = seg(t, st, st + 0.45), card = CARDS[it.cat];
      if (p >= 1) continue;
      const f = E.flyPose({ x: pose.x, y: pose.y, rot: pose.rot, s: pose.s }, { x: card.cx, y: card.cy, rot: 0, s: 0.18 }, p, { over: 1.3 });
      drawNotif(g, f, it, (1 - seg(p, 0.7, 1)) * lerp(0.4, 1, seg(p, 0, 0.3)), false);
      continue;
    }
    drawNotif(g, pose, it, pose.a * (1 - dim), t < TL.hero);
  }
}

// ───────────────────────── panels that grow out of the box ─────────────────────────
// A feature is a rect that expands from the box (back easing) and collapses into it at the end.
function grown(t, t0, t1, target, dur = 0.32) {
  if (t < t0 || t >= t1) return null;
  const box = boxRect(t), pin = seg(t, t0, t0 + dur), pout = seg(t, t1 - 0.28, t1);
  const r = pout > 0 ? lerpRect(target, box, ei(pout)) : lerpRect(box, target, back(pin, 1.3));
  return { r, a: Math.min(seg(pin, 0.5, 1), 1 - seg(pout, 0, 0.5)), pin, pout };
}
function card(g, G, draw, o = {}) {
  if (!G) return; const { r } = G;
  E.panel(g, r.x, r.y, r.w, r.h, { r: o.radius ?? 18, fill: PAL.surf2, shadow: 1 });
  if (G.a > 0 && draw) { g.save(); E.rr(g, r.x, r.y, r.w, r.h, 18); g.clip(); g.globalAlpha *= G.a; draw(r); g.restore(); }
}
const label = (g, s, x, y, a = 1, c = PAL.dim) => text(g, s, x, y, { f: mono(17, 600), c, a });
function bars(g, x, y, w, n, seed, a = 1, gap = 22) {
  const R = mulberry(seed); g.save(); g.globalAlpha *= a;
  for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(255,255,255,.10)'; E.rr(g, x, y + i * gap, w * (0.55 + R() * 0.45) * (i === n - 1 ? 0.6 : 1), 8, 4); g.fill(); }
  g.restore();
}

// Today cards (6.0–9.7)
const TODAY = [['NEXT EXAM', 'DBMS · Thursday', '3 sessions of 25 min'], ['ATTENDANCE', '71% → 75%', 'Attend the next 4 classes'], ['DUE TODAY', 'Lab report', '11:59 pm · draft ready']];
function drawToday(g, t) {
  if (t < TL.hero || t >= 9.7) return;
  TODAY.forEach(([k, v, d], i) => {
    const c = CARDS[i], pop = back(seg(t, 6.05 + i * 0.08, 6.35 + i * 0.08), 1.3), out = ei(seg(t, 9.4 + i * 0.03, 9.7));
    if (pop <= 0) return;
    const full = C4(c.cx, c.cy, 400 * pop, 150 * pop), r = lerpRect(full, boxRect(t), out);
    E.panel(g, r.x, r.y, r.w, r.h, { r: 18, fill: PAL.surf2 });
    const a = seg(t, 7.0 + i * 0.1, 7.3 + i * 0.1) * (1 - seg(out, 0, 0.4));
    g.save(); E.rr(g, r.x, r.y, r.w, r.h, 18); g.clip();
    label(g, k, r.x + 28, r.y + 42, a);
    text(g, v, r.x + 28, r.y + 88, { f: E.font(34, 600), a });
    text(g, d, r.x + 28, r.y + 124, { f: E.font(21, 400), c: PAL.dim, a });
    g.restore();
  });
}

// Ask (11.5–14.3)
const ASK = [['DEFINITION', 'A function that calls itself', 'on a smaller piece of the problem.'], ['RULE', 'Always stop at a base case,', 'or it never ends.'], ['EXAMPLE', 'fact(n) = n × fact(n − 1)', 'fact(0) = 1']];
function drawAsk(g, t) {
  ASK.forEach(([k, l1, l2], i) => {
    const G = grown(t, 11.5 + i * 0.25, 14.3, C4(960 + (i - 1) * 560, 560, 520, 210));
    card(g, G, r => { label(g, k, r.x + 30, r.y + 46); text(g, l1, r.x + 30, r.y + 104, { f: E.font(i === 2 ? 26 : 27, 600, i === 2 ? 'mono' : 'ui') }); text(g, l2, r.x + 30, r.y + 146, { f: E.font(24, 400, i === 2 ? 'mono' : 'ui'), c: PAL.dim }); });
  });
  const chip = seg(t, 11.45, 11.6) * (1 - seg(t, 14.0, 14.3));
  if (chip > 0) { const b = boxRect(t); g.save(); g.globalAlpha = chip; E.panel(g, b.x + 24, b.y - 58, 380, 40, { r: 20, fill: PAL.surf3, shadow: 0.4 });
    g.fillStyle = ACC; g.beginPath(); g.arc(b.x + 46, b.y - 38, 5, 0, E.TAU); g.fill(); label(g, 'ROUTED · kortexa-fast · 0.4 s', b.x + 62, b.y - 32, 1, PAL.text); g.restore(); }
}

// Solve (15.6–17.1) and the number (17.1–21.0)
const SOLVE = C4(960, 560, 760, 230), CHIP = { x: SOLVE.x + SOLVE.w - 120, y: SOLVE.y + SOLVE.h - 62, w: 92, h: 38 };
function drawSolve(g, t) {
  const G = grown(t, 15.65, TL.number.cut + 0.3, SOLVE);
  card(g, G, r => {
    label(g, 'MATHS ENGINE', r.x + 32, r.y + 46);
    text(g, '= 9', r.x + 32, r.y + 150, { f: E.font(96, 600, 'disp') });
    text(g, '[ x³ / 3 ] from 0 to 3', r.x + 250, r.y + 140, { f: mono(26, 500), c: PAL.dim });
    E.panel(g, CHIP.x, CHIP.y, CHIP.w, CHIP.h, { r: 19, fill: PAL.surf3, shadow: 0 });
    text(g, '0 t', CHIP.x + CHIP.w / 2, CHIP.y + 26, { f: mono(19, 700), c: ACC, align: 'center' });
  });
}
function drawNumber(g, t) {
  const { cut, lock, label: lt, end } = TL.number; if (t < cut || t >= end + 0.35) return;
  const out = ei(seg(t, end, end + 0.35)), sc = lerp(1, 0.05, out), b = boxRect(t);
  const cx = lerp(960, b.x + b.w / 2, out), cy = lerp(560, b.y + b.h / 2, out);
  g.save(); g.translate(cx, cy); g.scale(sc, sc); g.translate(-960, -560);
  E.glow(g, 960, 470, 520, ACC, 0.16 * (1 - out));
  g.save(); g.shadowColor = E.rgba(ACC, 0.8); g.shadowBlur = 60;
  E.scramble(g, '0', 960, 700, t, [lock], { px: 560, fam: 'disp', color: ACC, align: 'center', tracking: -0.045 });
  g.restore();
  const la = seg(t, lt, lt + 0.16);
  text(g, 'TOKENS SPENT ON MATHS', 960, 830 + (1 - eo(la)) * 10, { f: mono(30, 600), c: PAL.dim, a: la, align: 'center' });
  g.restore();
}

// Research (23.0–27.3)
const SOURCES = [['[1]', 'cloud-notebooks.dev/gpu'], ['[2]', 'ml-handbook.org/free-tiers'], ['[3]', 'forum.datasci.net/t/4412']];
function drawResearch(g, t) {
  const G = grown(t, 23.05, 27.3, R4(200, 330, 960, 250));
  card(g, G, r => {
    label(g, 'RESEARCH · 3 SOURCES', r.x + 32, r.y + 46);
    text(g, 'Free notebook GPUs give a few hours', r.x + 32, r.y + 108, { f: E.font(30, 600) });
    text(g, 'a week: enough to learn and test.', r.x + 32, r.y + 150, { f: E.font(30, 600) });
    text(g, '[1]  [2]  [3]', r.x + 32, r.y + 205, { f: mono(22, 600), c: PAL.dim });
  });
  SOURCES.forEach(([n, d], i) => {
    const t0 = 23.5 + i * 0.5, p = seg(t, t0 - 0.45, t0), out = seg(t, 27.0, 27.3);
    if (p <= 0 || out >= 1) return;
    const to = { x: 1240, y: 330 + i * 125 }, from = { x: 2100, y: 150 + i * 60 };
    const q = back(p, 1.25), bend = Math.sin(p * Math.PI) * -120;
    let x = lerp(from.x, to.x, q), y = lerp(from.y, to.y, q) + bend;
    if (out > 0) { const b = boxRect(t); x = lerp(to.x, b.x + b.w * 0.7, ei(out)); y = lerp(to.y, b.y, ei(out)); }
    if (p < 1) { const pts = []; for (let k = 0; k <= 16; k++) { const u = Math.max(0, p - 0.35) + (p - Math.max(0, p - 0.35)) * k / 16, qq = back(u, 1.25); pts.push([lerp(from.x, to.x, qq) + 30, lerp(from.y, to.y, qq) + Math.sin(u * Math.PI) * -120 + 50]); } E.trail(g, pts, { color: '#9C93C9', width: 5, alpha: 0.7 }); }
    g.save(); g.globalAlpha = 1 - out; E.panel(g, x, y, 470, 104, { r: 16, fill: PAL.surf2 });
    text(g, n, x + 24, y + 44, { f: mono(20, 700), c: PAL.text }); text(g, d, x + 24, y + 78, { f: mono(19, 500), c: PAL.dim }); g.restore();
  });
}

// Create (28.6–33.2)
function drawCreate(g, t) {
  const tiles = [[690, 390, 'Deck', 'Photosynthesis · 8 slides'], [1230, 390, 'Doc', 'Lab report · 4 pages'], [690, 650, 'Image', 'Leaf cell, labelled'], [1230, 650, 'Video', '60 s explainer']];
  tiles.forEach(([cx, cy, k, d], i) => {
    const G = grown(t, 28.65 + i * 0.5, 33.2, C4(cx, cy, 520, 230));
    card(g, G, r => {
      const ix = r.x + 24, iy = r.y + 24, iw = 200, ih = r.h - 48;
      if (k === 'Deck') for (let s = 2; s >= 0; s--) { E.panel(g, ix + s * 16, iy + s * 12, iw - 32, ih - 24, { r: 8, fill: PAL.surf3, shadow: 0.4 }); bars(g, ix + s * 16 + 16, iy + s * 12 + 22, 120, 3, 11 + s, 1, 18); }
      if (k === 'Doc') { E.panel(g, ix, iy, iw - 40, ih, { r: 8, fill: '#E8EAF0', shadow: 0.3 }); g.save(); g.fillStyle = 'rgba(30,34,46,.35)'; for (let l = 0; l < 7; l++) g.fillRect(ix + 16, iy + 20 + l * 20, (iw - 80) * (l % 3 === 2 ? 0.6 : 1), 7); g.restore(); }
      if (k === 'Image') E.photo(g, ix, iy, iw, ih, 7, { cheap: false });
      if (k === 'Video') { E.panel(g, ix, iy, iw, ih, { r: 8, fill: '#08090D', shadow: 0.3 }); g.fillStyle = PAL.text; g.beginPath(); g.moveTo(ix + iw / 2 - 16, iy + ih / 2 - 22); g.lineTo(ix + iw / 2 + 22, iy + ih / 2); g.lineTo(ix + iw / 2 - 16, iy + ih / 2 + 22); g.fill(); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(ix + 12, iy + ih - 18, iw - 24, 4); g.fillStyle = PAL.text; g.fillRect(ix + 12, iy + ih - 18, (iw - 24) * 0.35, 4); }
      text(g, k, r.x + 250, r.y + 92, { f: E.font(36, 600) }); text(g, d, r.x + 250, r.y + 132, { f: E.font(21, 400), c: PAL.dim });
      label(g, 'CREATE', r.x + 250, r.y + 52);
    });
  });
}

// Study inserts (34.5–39.1)
const STUDY = [
  ['FLASHCARD · DUE IN 3 DAYS', 'ATP', 'Adenosine triphosphate'],
  ['ATTENDANCE GUARD · 0 t', 'Attend the next 4', 'classes to reach 75%'],
  ['CGPA ENGINE · 0 t', 'Target 8.5', 'Need 8.9 this semester'],
  ['PYQ RANKER', 'Normalisation · 6×', 'ER diagrams · 5×   SQL joins · 5×'],
];
function drawStudy(g, t) {
  STUDY.forEach(([k, big, small], i) => {
    const t0 = 34.5 + i * 0.5, center = C4(960, 470, 900, 300), slot = C4(960 + (i - 1.5) * 430, 520, 400, 150);
    const G = grown(t, t0, 39.1, center, 0.2); if (!G) return;
    const toSlot = back(seg(t, t0 + 0.45, t0 + 0.75), 1.25);
    const inPlace = lerpRect(lerpRect(boxRect(t), center, back(G.pin, 1.3)), slot, toSlot);
    const r = G.pout > 0 ? lerpRect(slot, boxRect(t), ei(G.pout)) : inPlace, s = r.w / 900;
    E.panel(g, r.x, r.y, r.w, r.h, { r: 18 * Math.max(s, 0.6), fill: PAL.surf2 });
    if (G.a <= 0) return;
    g.save(); E.rr(g, r.x, r.y, r.w, r.h, 18); g.clip(); g.translate(r.x, r.y); g.scale(s, r.h / 300); g.globalAlpha *= G.a;
    text(g, k, 48, 70, { f: mono(24, 600), c: PAL.dim }); text(g, big, 48, 170, { f: E.font(64, 600) }); text(g, small, 48, 232, { f: E.font(32, 400), c: PAL.dim });
    g.restore();
  });
}

// Studio (41.2–49.0) — the window, then the laptop and the phone
const WIN = R4(210, 150, 1500, 670);
function drawWindow(g, t, a = 1) {
  const G = grown(t, 41.2, 50.5, WIN, 0.38); if (!G) return null;
  const sq = seg(t, 50.0, 50.5);                   // put-away: squash into a line
  let r = G.r; if (sq > 0) { const cy = WIN.y + WIN.h / 2, h = WIN.h * (1 - ei(sq)) + 4; r = R4(WIN.x + WIN.w * 0.5 * ei(seg(sq, 0.6, 1)), cy - h / 2, WIN.w * (1 - ei(seg(sq, 0.6, 1))), h); }
  g.save(); g.globalAlpha *= a;
  const inner = E.windowBox(g, r.x, r.y, r.w, r.h, { title: 'Studio · orbit-console', app: 1 });
  if (sq > 0 || G.a <= 0) { g.restore(); return r; }
  const [x, y, w, h] = inner; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.globalAlpha *= G.a;
  // chips: Plan → Build → Verify
  ['Plan', 'Build', 'Verify'].forEach((c, i) => { const on = seg(t, 41.8 + i * 0.4, 41.9 + i * 0.4), cx = r.x + r.w - 330 + i * 106;
    E.panel(g, cx, r.y + 7, 96, 26, { r: 13, fill: on > 0.5 ? PAL.surf3 : PAL.surf, shadow: 0 }); text(g, (on > 0.5 ? '✓ ' : '') + c, cx + 48, r.y + 25, { f: mono(14, 600), c: on > 0.5 ? PAL.text : PAL.mute, align: 'center' }); });
  // files
  g.fillStyle = 'rgba(255,255,255,.025)'; g.fillRect(x, y, 260, h); g.fillStyle = PAL.line; g.fillRect(x + 260, y, 1, h);
  [['src/', 0], ['App.tsx', 1], ['Toggle.tsx   +', 1], ['theme.css    M', 1], ['main.tsx', 1]].forEach(([f, ind], i) => text(g, f, x + 24 + ind * 18, y + 44 + i * 34, { f: mono(17, 500), c: i === 2 ? PAL.text : PAL.dim }));
  // diff
  const dx = x + 290, R = mulberry(5);
  for (let i = 0; i < 14; i++) { const add = i >= 4 && i <= 9, del = i === 3, ind = Math.floor(R() * 3) * 20, lw = (360 - ind) * (0.4 + R() * 0.6);
    if (add) { g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(dx - 10, y + 22 + i * 30, 640, 28); }
    text(g, add ? '+' : del ? '−' : ' ', dx, y + 42 + i * 30, { f: mono(17, 700), c: add ? PAL.text : PAL.mute });
    g.fillStyle = add ? 'rgba(232,234,240,.45)' : del ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.12)'; E.rr(g, dx + 30 + ind, y + 32 + i * 30, lw, 9, 4); g.fill();
    if (del) { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(dx + 30 + ind, y + 36 + i * 30, lw, 1); } }
  // build button (pressed at 43.0)
  const pr = 1 - 0.06 * clamp(1 - Math.abs(t - 43.04) / 0.08), bx = dx + 10, by = y + h - 70;
  g.save(); g.translate(bx + 110, by + 22); g.scale(pr, pr); E.panel(g, -110, -22, 220, 44, { r: 12, fill: PAL.surf3, shadow: 0.5 }); text(g, 'Build next file', 0, 7, { f: E.font(18, 600), align: 'center' }); g.restore();
  // live preview (light reveal at 43.1)
  const px = x + w - 560, pw = 540, py = y + 20, ph = h - 40;
  const [pc, pg] = E.buf('preview', pw, ph); pg.fillStyle = '#0F1117'; E.rr(pg, 0, 0, pw, ph, 12); pg.fill();
  E.panel(pg, 60, 110, pw - 120, 240, { r: 18, fill: '#1A1E28' }); text(pg, 'Orbit Console', 96, 170, { f: E.font(30, 600) }); text(pg, 'Dark mode', 96, 250, { f: E.font(24, 500), c: PAL.dim });
  const on = ss(seg(t, 43.9, 44.15)); pg.fillStyle = on > 0.5 ? '#E8EAF0' : 'rgba(255,255,255,.12)'; E.rr(pg, pw - 190, 224, 76, 40, 20); pg.fill(); pg.fillStyle = on > 0.5 ? '#0F1117' : PAL.dim; pg.beginPath(); pg.arc(pw - 170 + 36 * on, 244, 15, 0, E.TAU); pg.fill();
  text(pg, 'LIVE PREVIEW', 24, 42, { f: mono(15, 600), c: PAL.mute });
  E.lightReveal(g, pc, px, py, pw, ph, seg(t, 43.1, 43.9), { base: 0.1, glint: 0.18 });
  g.restore(); g.restore();
  return r;
}
function drawLaptopPhone(g, t) {
  if (t < 45.0 || t >= 50.5) return;
  // laptop base under the window (retracts at 50.0)
  const lb = 1 - ei(seg(t, 50.0, 50.3)); if (lb > 0) { g.save(); g.globalAlpha = seg(t, 45.0, 45.4) * lb; g.fillStyle = '#1A1E28'; g.beginPath(); g.moveTo(WIN.x - 70, WIN.y + WIN.h + 8); g.lineTo(WIN.x + WIN.w + 70, WIN.y + WIN.h + 8); g.lineTo(WIN.x + WIN.w + 150, WIN.y + WIN.h + 58); g.lineTo(WIN.x - 150, WIN.y + WIN.h + 58); g.closePath(); g.fill(); g.strokeStyle = PAL.line; g.stroke(); g.restore(); }
  // phone (pops in at 45.5, retracts at 49.0)
  const pp = back(seg(t, 45.45, 45.8), 1.3) * (1 - ei(seg(t, 49.0, 49.25))); if (pp <= 0.01) return;
  const P = C4(2350, 500, 560 * pp, 1100 * pp);
  E.panel(g, P.x, P.y, P.w, P.h, { r: 70 * pp, fill: '#0C0D12', shadow: 1 });
  g.save(); E.rr(g, P.x + 18 * pp, P.y + 18 * pp, P.w - 36 * pp, P.h - 36 * pp, 54 * pp); g.clip(); g.fillStyle = '#12141B'; g.fillRect(P.x, P.y, P.w, P.h);
  g.translate(P.x, P.y); g.scale(pp, pp);
  text(g, 'Chat', 60, 110, { f: E.font(34, 600) });
  [[0, 300, 'Explain recursion simply'], [1, 420, 'A function that calls itself…']].forEach(([me, by, s]) => { g.fillStyle = me ? 'rgba(255,255,255,.06)' : E.rgba(ACC, 0.22); E.rr(g, me ? 60 : 160, by, 340, 80, 26); g.fill(); text(g, s, me ? 84 : 184, by + 48, { f: E.font(20, 500), c: PAL.text }); });
  const land = seg(t, 46.8, 47.0); if (land > 0) { g.globalAlpha = land; E.panel(g, 60, 560, 440, 120, { r: 22, fill: PAL.surf3 }); text(g, 'Dark mode toggle · built', 90, 610, { f: E.font(22, 600) }); text(g, 'from your laptop, 2 s ago', 90, 648, { f: E.font(18, 400), c: PAL.dim }); }
  g.restore();
  // the synced card flies laptop → phone along a light trail (46.0–46.8); retracts at 49.5
  const f = seg(t, 46.0, 46.8);
  if (f > 0 && f < 1) { const pts = []; for (let k = 0; k <= 20; k++) { const u = f * k / 20, q = eio(u); pts.push([lerp(1100, 2150, q), lerp(480, 600, q) - Math.sin(u * Math.PI) * 260]); } E.trail(g, pts, { width: 10 }); const [lx, ly] = pts[pts.length - 1]; E.panel(g, lx - 110, ly - 30, 220, 60, { r: 18, fill: PAL.surf3 }); }
}

// ───────────────────────── camera ─────────────────────────
function cam(t) {
  if (t < 6.0) return E.camera({});
  if (t < 9.6) return E.camera({});
  if (t < 14.3) return E.camera({ zoom: 1 + 0.03 * ss(seg(t, 9.6, 14.3)) });
  if (t >= 16.9 && t < TL.number.cut) { // dive into the token chip (log zoom)
    const p = eio(seg(t, 16.9, TL.number.cut)), cx = CHIP.x + CHIP.w / 2, cy = CHIP.y + CHIP.h / 2;
    return E.camera({ x: lerp(960, cx, p), y: lerp(540, cy, p), zoom: Math.exp(lerp(0, Math.log(14), p)) });
  }
  if (t >= 21.3 && t < 27.3) return E.camera({ x: lerp(1000, 925, ss(seg(t, 21.3, 27.3))) });
  if (t >= 41.2 && t < 45.0) return E.camera({ y: 500, zoom: 1 + 0.05 * ss(seg(t, 41.2, 45.0)) });
  if (t >= 45.0 && t < 51.0) {           // whip pull-out to laptop + phone, then back for the end card
    const w = eo(seg(t, 45.0, 45.5)), back_ = eio(seg(t, 50.5, 51.0)), drift = 0.02 * ss(seg(t, 45.5, 50.5));
    const zoom = lerp(lerp(1.05, 0.6, w) + drift, 1, back_);
    return E.camera({ x: lerp(lerp(960, 1300, w), 960, back_), y: lerp(lerp(500, 520, w), 540, back_), zoom });
  }
  return E.camera({});
}

// ───────────────────────── headlines (screen space) ─────────────────────────
function drawHeadlines(g, t) {
  for (const [, s, t0, t1, y] of TL.headlines) {
    if (t < t0 || t >= t1 + 0.2) continue;
    const a = eo(seg(t, t0, t0 + 0.16)), wipe = seg(t, t1, t1 + 0.2);
    g.save(); g.font = E.font(64, 600); const tw = g.measureText(s).width;
    if (wipe > 0) { g.beginPath(); g.rect(960 - tw / 2 + tw * ei(wipe), 0, W, H); g.clip(); }   // retracts left → right, never just fades
    if (g.letterSpacing !== undefined) g.letterSpacing = '-1.2px';
    text(g, s, 960, y + 52 + (1 - a) * 12, { f: E.font(64, 600), a, align: 'center' });
    g.restore();
  }
}

// ───────────────────────── end card ─────────────────────────
function drawEnd(g, t) {
  if (t < TL.wordmark) return;
  const p = seg(t, TL.wordmark, TL.wordmark + 0.8), out = seg(t, TL.end, TL.end + 0.3);
  const [c, cg] = E.buf('mark', 760, 200); cg.font = E.font(118, 700); cg.textAlign = 'center'; cg.textBaseline = 'alphabetic';
  if (cg.letterSpacing !== undefined) cg.letterSpacing = '-4px'; cg.fillStyle = PAL.text; cg.fillText('kortexa', 380, 140);
  g.save(); g.globalAlpha = 1 - ei(out); E.lightReveal(g, c, 580, 640, 760, 200, p, { base: 0.04, glint: 0.2 }); g.restore();
  text(g, 'Free to start · on your phone and laptop', 960, 880, { f: mono(22, 500), c: PAL.mute, a: seg(t, 52.0, 52.3) * (1 - out), align: 'center' });
}

// ───────────────────────── frame ─────────────────────────
export function renderFilm(g, t) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  E.bg(g, { lift: t < TL.freeze ? 1 : 0.85 });
  const c = cam(t);
  // grid follows the camera; hidden in the storm until the snap reveals order
  const gp = c.proj(0, 0); E.grid(g, { ox: gp.x, oy: gp.y, scale: gp.s, alpha: t < TL.hero ? 0.25 : t < 6.6 ? lerp(0.25, 1, seg(t, 6.0, 6.6)) : 1 });
  if (t < 7.7) drawStorm(g, t);
  if (t >= TL.number.cut && t < TL.number.end + 0.35) { drawNumber(g, t); }
  c.apply(g, 0);
  drawToday(g, t); drawAsk(g, t); drawSolve(g, t); drawResearch(g, t); drawCreate(g, t); drawStudy(g, t);
  drawLaptopPhone(g, t); drawWindow(g, t);
  // the caret alone (freeze), the light reveal of the box, then the box
  if (t >= TL.freeze && t < TL.reveal) { g.setTransform(1, 0, 0, 1, 0, 0); E.caret(g, 960, 540, 46, { on: (t >= 4.5 && t < 4.75) || (t >= 5.0) ? 1 : 0.1 }); }
  else if (t >= TL.reveal && t < TL.hero) {
    g.setTransform(1, 0, 0, 1, 0, 0); const [bc, bg2] = E.buf('boxsrc'); bg2.clearRect(0, 0, W, H); drawBox(bg2, t, HERO, { glowK: 0.6 });
    E.lightReveal(g, bc, 0, 0, W, H, seg(t, TL.reveal, TL.hero), { base: 0.0, glint: 0.2, soft: 200 });
  } else {
    const a = boxAlpha(t);
    if (a > 0) {
      const squash = t >= TL.end ? 1 - ei(seg(t, TL.end, TL.end + 0.45)) : 1;
      g.save(); g.globalAlpha = a;
      if (squash < 1) { const b = boxRect(t), cw = lerp(10, b.w, squash); drawBox(g, t, C4(960, 540, cw, b.h * Math.max(squash, 0.4)), { squash, noText: true }); }
      else drawBox(g, t);
      g.restore();
    }
    if (t >= TL.end + 0.45) { g.setTransform(1, 0, 0, 1, 0, 0); E.caret(g, 960, 540, 46, { on: blink(t) }); }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  drawEnd(g, t);
  drawHeadlines(g, t);
  E.vignette(g, 0.52);
}

// ───────────────────────── sound events (for mix.py) ─────────────────────────
export function buildEvents() {
  const ev = [];
  for (const it of ITEMS) if (it.spawn > 0) ev.push({ t: +it.spawn.toFixed(3), type: 'ping', pan: +((it.x - 960) / 960).toFixed(2), det: +((hash(it.i * 9.1) - 0.5) * 60).toFixed(1), app: it.app });
  ev.push({ t: TL.freeze, type: 'freeze' }, { t: 4.5, type: 'tick' }, { t: 5.0, type: 'tick' }, { t: 5.0, type: 'shimmer' }, { t: TL.hero, type: 'hero' });
  for (const [it, st] of SNAP) ev.push({ t: +(st + 0.3).toFixed(3), type: 'land', n: it.cat });
  [6.05, 6.13, 6.21].forEach(t => ev.push({ t, type: 'pop' }));
  for (const [, s, t0, , cps] of TL.prompts) for (let k = 0; k < [...s].length; k++) if ([...s][k] !== ' ') ev.push({ t: +(t0 + k / cps).toFixed(3), type: 'key' });
  for (const t of TL.submits) ev.push({ t, type: 'press' });
  for (const t of [11.5, 11.75, 12.0, 15.65, 23.05, 28.65, 29.15, 29.65, 30.15, 34.5, 35.0, 35.5, 36.0, 41.2]) ev.push({ t, type: 'expand' });
  for (const t of [9.4, 14.02, 21.0, 27.02, 32.92, 38.82]) ev.push({ t, type: 'collapse' });
  ev.push({ t: 16.9, type: 'dive' }, { t: TL.number.cut, type: 'digits', dur: TL.number.lock - TL.number.cut }, { t: TL.number.lock, type: 'lock' });
  [23.5, 24.0, 24.5].forEach(t => ev.push({ t, type: 'land', n: 1 }));
  [41.85, 42.25, 42.65].forEach(t => ev.push({ t, type: 'tick' }));
  ev.push({ t: 43.04, type: 'press' }, { t: 43.1, type: 'shimmer' }, { t: 43.95, type: 'tick' });
  ev.push({ t: 45.0, type: 'whip' }, { t: 45.5, type: 'pop' }, { t: 46.0, type: 'sync' }, { t: 46.8, type: 'land', n: 2 });
  [49.0, 49.5, 50.0, 50.5].forEach(t => ev.push({ t, type: 'retract' }));
  ev.push({ t: TL.wordmark, type: 'shimmer' }, { t: TL.end, type: 'crt' });
  return ev.sort((a, b) => a.t - b.t);
}

// ───────────────────────── texts (for readcheck) ─────────────────────────
export function texts(t) {
  const out = [];
  for (const [id, s, t0, t1, y] of TL.headlines) if (t >= t0 && t < t1) out.push({ id, text: s, x0: 300, y0: y, x1: 1620, y1: y + 80 });
  for (const [id, s, t0, t1] of TL.prompts) if (t >= t0 && t < t1 && boxAlpha(t) > 0.99 && !(t >= 16.9 && t < TL.number.cut)) { const b = boxRect(t); out.push({ id, text: s, x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h }); }
  if (t >= TL.number.label && t < TL.number.end) out.push({ id: 'n', text: 'TOKENS SPENT ON MATHS', x0: 700, y0: 790, x1: 1220, y1: 845 });
  if (t >= TL.wordmark && t < TL.end) out.push({ id: 'w', text: 'kortexa', x0: 760, y0: 660, x1: 1160, y1: 800 });
  return out;
}
