// I Was Just Guarding It
// A golden dog sits bolt upright beside a wrecked Christmas dinner,
// one paw still planted on the turkey platter, the other raised in
// surrender. Gravy coats its muzzle, a drumstick bone sticks out of
// its cheek, cranberry paw-prints trail across the tablecloth, and
// the tree leans like it saw everything. The eyes look anywhere but
// at you. Pure Node, deterministic, 1024x1024 PNG via zlib + CRC32.
// Shapes are signed-distance fields rasterised with soft edges.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const W = 1024, H = 1024;
const px = new Float32Array(W * H * 3);
type RGB = [number, number, number];
type Pt = [number, number];
type Sdf = (x: number, y: number) => number;
const cl = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (s: string): RGB =>
  [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

function paint(f: Sdf, box: number[], c: RGB, alpha = 1, stroke = 0) {
  const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1]));
  const x1 = Math.min(W - 1, Math.ceil(box[2])), y1 = Math.min(H - 1, Math.ceil(box[3]));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = f(x + 0.5, y + 0.5);
    const cov = stroke > 0 ? cl(0.5 + stroke / 2 - Math.abs(d)) : cl(0.5 - d);
    if (cov <= 0) continue;
    const i = (y * W + x) * 3, a = cov * alpha;
    px[i] += (c[0] - px[i]) * a;
    px[i + 1] += (c[1] - px[i + 1]) * a;
    px[i + 2] += (c[2] - px[i + 2]) * a;
  }
}
const bb = (cx: number, cy: number, r: number, p = 5) => [cx - r - p, cy - r - p, cx + r + p, cy + r + p];
const pb = (pts: Pt[], p: number) => [
  Math.min(...pts.map(q => q[0])) - p, Math.min(...pts.map(q => q[1])) - p,
  Math.max(...pts.map(q => q[0])) + p, Math.max(...pts.map(q => q[1])) + p];

function ellF(cx: number, cy: number, rx: number, ry: number, rot = 0): Sdf {
  const cs = Math.cos(rot), sn = Math.sin(rot), m = Math.min(rx, ry);
  return (x, y) => {
    const dx = x - cx, dy = y - cy;
    return (Math.hypot((dx * cs + dy * sn) / rx, (-dx * sn + dy * cs) / ry) - 1) * m;
  };
}
function capF(a: Pt, b: Pt, r: number): Sdf {
  const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1;
  return (x, y) => {
    const t = cl(((x - a[0]) * vx + (y - a[1]) * vy) / L);
    return Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t) - r;
  };
}
function polyF(pts: Pt[]): Sdf {
  return (x, y) => {
    let inside = false, best = 1e9;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      const ex = xj - xi, ey = yj - yi;
      const t = cl(((x - xi) * ex + (y - yi) * ey) / (ex * ex + ey * ey || 1));
      best = Math.min(best, Math.hypot(x - xi - ex * t, y - yi - ey * t));
    }
    return inside ? -best : best;
  };
}
function rrF(cx: number, cy: number, hw: number, hh: number, r: number, rot = 0): Sdf {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  return (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = Math.abs(dx * cs + dy * sn) - (hw - r);
    const v = Math.abs(-dx * sn + dy * cs) - (hh - r);
    return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - r;
  };
}
function bez(a: Pt, c1: Pt, c2: Pt, b: Pt, n = 30): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push([
      s ** 3 * a[0] + 3 * s * s * t * c1[0] + 3 * s * t * t * c2[0] + t ** 3 * b[0],
      s ** 3 * a[1] + 3 * s * s * t * c1[1] + 3 * s * t * t * c2[1] + t ** 3 * b[1]]);
  }
  return out;
}
const joinP = (...ls: Pt[][]): Pt[] => ls.flatMap((l, i) => i ? l.slice(1) : l);

const INK = hex("#3a2418");
const ell = (cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1, rot = 0) =>
  paint(ellF(cx, cy, rx, ry, rot), bb(cx, cy, Math.max(rx, ry)), c, a);
const ellL = (cx: number, cy: number, rx: number, ry: number, c: RGB, w: number, a = 1, rot = 0) =>
  paint(ellF(cx, cy, rx, ry, rot), bb(cx, cy, Math.max(rx, ry), w + 3), c, a, w);
function blob(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0, line = 5) {
  ell(cx, cy, rx, ry, c, 1, rot);
  if (line > 0) ellL(cx, cy, rx, ry, INK, line, 0.85, rot);
}
const cap = (a: Pt, b: Pt, r: number, c: RGB, al = 1) => paint(capF(a, b, r), pb([a, b], r + 3), c, al);
function limb(a: Pt, b: Pt, r: number, c: RGB) { cap(a, b, r + 3, INK, 0.85); cap(a, b, r, c); }
function chain(pts: Pt[], r: number, c: RGB, a = 1) {
  for (let i = 0; i + 1 < pts.length; i++) cap(pts[i], pts[i + 1], r, c, a);
}
const poly = (pts: Pt[], c: RGB, a = 1) => paint(polyF(pts), pb(pts, 4), c, a);
const polyL = (pts: Pt[], c: RGB, w: number, a = 1) => paint(polyF(pts), pb(pts, w + 3), c, a, w);
const rrect = (cx: number, cy: number, hw: number, hh: number, r: number, c: RGB, a = 1, rot = 0) =>
  paint(rrF(cx, cy, hw, hh, r, rot), bb(cx, cy, Math.hypot(hw, hh)), c, a);
const rrectL = (cx: number, cy: number, hw: number, hh: number, r: number, c: RGB, w: number, rot = 0) =>
  paint(rrF(cx, cy, hw, hh, r, rot), bb(cx, cy, Math.hypot(hw, hh), w + 3), c, 0.9, w);

let seed = 12252026;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// palette
const CREAM = hex("#fff3dd"), WHITE = hex("#ffffff"), RED = hex("#c1272d"),
  RED_DK = hex("#8f1d22"), GREEN = hex("#2e7d4f"), GREEN_DK = hex("#1d5c38"),
  GOLD = hex("#e8b13c"), FUR = hex("#e0a458"), FUR_DK = hex("#b97a33"),
  FUR_LT = hex("#f6cf96"), BROWN = hex("#7a4a21"), GRAVY = hex("#8a5426"),
  CRAN = hex("#a4133c"), WOOD = hex("#8a5a33"), WOOD_DK = hex("#6b4223");

// ---- room: warm wall, snowy window, floor -------------------------------
for (let y = 0; y < H; y++) {
  const c = y < 720 ? mix(hex("#7a2e35"), hex("#9c4440"), y / 720)
                    : mix(hex("#6b4223"), hex("#4e2e18"), (y - 720) / 304);
  for (let x = 0; x < W; x++) {
    const glow = Math.max(0, 1 - Math.hypot(x - 512, y - 330) / 720);
    const cc = mix(c, hex("#c97b5a"), glow * glow * 0.4);
    const i = (y * W + x) * 3;
    px[i] = cc[0]; px[i + 1] = cc[1]; px[i + 2] = cc[2];
  }
}
// wallpaper dots + picture rail
for (let gy = 46; gy < 700; gy += 74) for (let gx = 40; gx < W; gx += 74)
  ell(gx + ((gy / 74) % 2) * 34, gy, 4, 4, hex("#ffffff"), 0.13);
cap([0, 718], [W, 718], 7, WOOD_DK);
// floor boards
for (let i = 0; i < 6; i++) cap([0, 762 + i * 48], [W, 762 + i * 48], 2.5, hex("#3c2412"), 0.55);
for (let i = 0; i < 9; i++) cap([70 + i * 118, 722 + (i % 3) * 48], [70 + i * 118, 770 + (i % 3) * 48], 2.5, hex("#3c2412"), 0.45);

// window right-back: night snow, frost corners
rrect(856, 212, 128, 168, 14, hex("#4a2c17"));
rrect(856, 212, 112, 152, 9, hex("#1d2b52"));
ell(922, 118, 30, 30, hex("#f4ecd2"));
ell(910, 110, 26, 26, hex("#1d2b52"), 0.9);
for (let i = 0; i < 90; i++) ell(752 + rnd() * 208, 70 + rnd() * 284, 2 + rnd() * 3.4, 2 + rnd() * 3.4, WHITE, 0.5 + rnd() * 0.5);
poly([[744, 356], [806, 300], [866, 342], [918, 306], [968, 344], [968, 364], [744, 364]], hex("#e9f1fb"));
cap([856, 60], [856, 364], 7, hex("#4a2c17"));
cap([744, 212], [968, 212], 7, hex("#4a2c17"));
ell(762, 82, 42, 26, WHITE, 0.28, 0.6); ell(950, 344, 40, 24, WHITE, 0.28, 0.6);
rrectL(856, 212, 128, 168, 14, INK, 5);

// string lights swooping across the top, one bulb dangling broken
const wire = joinP(bez([-10, 54], [250, 150], [480, 20], [700, 96]),
                   bez([700, 96], [850, 150], [950, 60], [1034, 92]));
chain(wire, 3, hex("#2c1a10"), 0.9);
const bulbCols = [hex("#ffd166"), RED, hex("#7be3a8"), hex("#6ec6ff"), hex("#ff8fab")];
wire.forEach((p, i) => {
  if (i % 4 !== 2 || i > 56) return;
  const c = bulbCols[(i >> 2) % 5];
  cap(p, [p[0], p[1] + 14], 3, INK, 0.8);
  ell(p[0], p[1] + 30, 26, 26, c, 0.2);
  blob(p[0], p[1] + 30, 11, 14, c, 0, 3);
  ell(p[0] - 4, p[1]  + 24, 3.5, 5, WHITE, 0.9);
});
cap([700, 96], [716, 168], 3, hex("#2c1a10"), 0.9);
blob(718, 182, 10, 13, hex("#9a9a92"), 0.5, 3); // the casualty

// ---- leaning Christmas tree, left ---------------------------------------
// trunk + pot, tilted as a whole via hand-shifted tiers
poly([[96, 700], [196, 700], [182, 778], [110, 778]], RED_DK);
polyL([[96, 700], [196, 700], [182, 778], [110, 778]], INK, 5, 0.85);
cap([146, 706], [128, 612], 17, BROWN);
const tiers: [number, number, number, number][] = [
  // cx, topY, halfW, height  (cx drifts right = the lean)
  [150, 470, 168, 238], [172, 356, 140, 214], [196, 248, 108, 190], [218, 152, 72, 158],
];
for (const [cx, ty, hw, hh] of tiers) {
  const pts: Pt[] = [[cx, ty]];
  for (let i = 1; i <= 5; i++) pts.push([cx + hw * (i / 5) + (i % 2 ? -16 : 6), ty + hh * (i / 5)]);
  pts.push([cx + hw * 0.55, ty + hh], [cx - hw * 0.55, ty + hh]);
  for (let i = 5; i >= 1; i--) pts.push([cx - hw * (i / 5) + (i % 2 ? 16 : -6), ty + hh * (i / 5)]);
  poly(pts, GREEN); polyL(pts, GREEN_DK, 6, 0.9);
  for (let i = 0; i < 16; i++)
    ell(cx - hw * 0.8 + rnd() * hw * 1.6, ty + 26 + rnd() * (hh - 40), 13, 8, GREEN_DK, 0.35, rnd());
}
// garland spirals + ornaments, some already on the floor
for (const [gy, gx0, gx1] of [[262, 150, 286], [368, 96, 292], [492, 34, 300], [606, 6, 306]] as const)
  chain(bez([gx0, gy], [(gx0 + gx1) / 2, gy + 56], [(gx0 + gx1) / 2 + 30, gy + 56], [gx1, gy - 8]), 5, GOLD, 0.95);
const orn: [number, number, RGB][] = [
  [218, 226, RED], [168, 300, GOLD], [262, 330, hex("#6ec6ff")], [118, 420, hex("#ff8fab")],
  [224, 440, RED], [300, 500, GOLD], [84, 548, hex("#6ec6ff")], [196, 566, RED],
  [282, 618, hex("#ff8fab")], [120, 648, GOLD], [238, 676, hex("#7be3a8")],
];
for (const [ox, oy, oc] of orn) { blob(ox, oy, 15, 15, oc, 0, 3.5); ell(ox - 5, oy - 5, 4.5, 4.5, WHITE, 0.9); }
// crooked star, hanging by one point
{
  const sx = 244, sy = 128, pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + 0.55 + (i * Math.PI) / 5, r = i % 2 ? 17 : 42;
    pts.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
  }
  poly(pts, GOLD); polyL(pts, INK, 4, 0.8);
  ell(sx, sy, 8, 8, hex("#fff0c0"));
}
// fallen ornaments + spilled presents at the tree's feet
blob(330, 806, 17, 17, RED, 0, 3.5); ell(324, 799, 5, 5, WHITE, 0.9);
blob(66, 838, 14, 14, hex("#6ec6ff"), 0, 3.5);
rrect(268, 838, 52, 36, 7, GREEN, 1, 0.28); rrectL(268, 838, 52, 36, 7, INK, 4, 0.28);
cap([232, 806], [304, 870], 7, GOLD);
rrect(96, 896, 44, 30, 7, RED, 1, -0.18); rrectL(96, 896, 44, 30, 7, INK, 4, -0.18);
cap([96, 866], [96, 926], 7, CREAM);
// tinsel strand escaping from tree toward the dog (evidence trail)
chain(joinP(bez([306, 606], [392, 660], [420, 600], [486, 640]),
            bez([486, 640], [540, 672], [560, 622], [616, 646])), 5, hex("#d9d9e3"), 0.95);
chain(joinP(bez([306, 606], [392, 660], [420, 600], [486, 640]),
            bez([486, 640], [540, 672], [560, 622], [616, 646])), 2, WHITE, 0.9);

// ---- the dog: bolt upright behind the table, mid-alibi -------------------
// tail thumping guiltily out the side, mostly hidden by the table
limb([368, 692], [288, 656], 28, FUR);
blob(276, 660, 27, 22, FUR_LT, -0.5);
// body: chest puffed, sitting to attention
blob(540, 690, 196, 190, FUR, 0, 6);
blob(540, 722, 128, 142, FUR_LT, 0, 0);
ell(540, 800, 150, 92, FUR_DK, 0.28);
for (let i = 0; i < 7; i++)
  chain(bez([452 + i * 30, 640], [446 + i * 30, 690], [458 + i * 30, 720], [452 + i * 30, 758]), 4, FUR_DK, 0.35);
// red bow tie, askew: dressed for dinner, ruined dinner
poly([[540, 612], [478, 580], [478, 646]], RED); polyL([[540, 612], [478, 580], [478, 646]], INK, 4, 0.8);
poly([[540, 612], [604, 574], [600, 642]], RED); polyL([[540, 612], [604, 574], [600, 642]], INK, 4, 0.8);
blob(540, 612, 17, 17, RED_DK, 0, 3.5);

// ears flattened right back against the head: maximum guilt
blob(356, 402, 62, 150, FUR_DK, 0.42, 6);
blob(724, 402, 62, 150, FUR_DK, -0.42, 6);
blob(366, 430, 34, 104, hex("#8a5a2b"), 0.42, 0);
blob(714, 430, 34, 104, hex("#8a5a2b"), -0.42, 0);

// head, huge and front-on
blob(540, 408, 212, 196, FUR, 0, 6);
ell(540, 300, 168, 92, hex("#edb877"), 0.65);
blob(368, 500, 58, 84, FUR, 0.3, 0);
blob(712, 500, 58, 84, FUR, -0.3, 0);
// forehead wrinkles of a dog composing a story
chain(bez([452, 268], [540, 244], [628, 244], [640, 272]), 5, FUR_DK, 0.55);
chain(bez([472, 298], [540, 278], [608, 278], [620, 300]), 5, FUR_DK, 0.45);

// Santa hat flopped sideways off one ear
poly(joinP(bez([420, 252], [470, 128], [610, 96], [706, 150]),
           bez([706, 150], [760, 180], [742, 262], [690, 252]),
           bez([690, 252], [600, 216], [500, 220], [420, 252])), RED);
polyL(joinP(bez([420, 252], [470, 128], [610, 96], [706, 150]),
            bez([706, 150], [760, 180], [742, 262], [690, 252])), INK, 5, 0.8);
blob(728, 268, 34, 34, WHITE, 0, 4);
rrect(552, 240, 148, 30, 15, WHITE, 1, -0.045);
rrectL(552, 240, 148, 30, 15, INK, 4, -0.045);

// muzzle
blob(540, 520, 118, 92, FUR_LT, 0, 0);
ell(540, 572, 88, 48, hex("#fbe3ba"), 0.9);
// GRAVY: splashed all over the muzzle, chin and one cheek, still dripping
blob(540, 548, 96, 58, GRAVY, 0, 0);
blob(452, 516, 40, 30, GRAVY, 0.5, 0);
blob(634, 500, 34, 44, GRAVY, -0.4, 0);
blob(486, 592, 30, 22, GRAVY, 0.3, 0);
ell(500, 532, 34, 16, hex("#a9713a"), 0.8, -0.3);
for (const [dx, dy, dl] of [[476, 612, 44], [540, 624, 58], [604, 608, 36]] as const) {
  cap([dx, dy - dl], [dx, dy], 9, GRAVY);
  blob(dx, dy + 8, 12, 15, GRAVY, 0, 0);
  ell(dx - 4, dy + 2, 3.5, 5, hex("#c98d4e"), 0.9);
}
// cranberry smear across the chin, for colour
blob(578, 588, 30, 16, CRAN, 0.35, 0);
blob(516, 600, 18, 11, CRAN, -0.3, 0);

// nose, held high with dignity
blob(540, 472, 42, 30, hex("#2b1a10"), 0, 4);
ell(524, 460, 13, 8, WHITE, 0.85, -0.4);
cap([540, 500], [540, 528], 5, INK, 0.8);
// tight wavy mouth: the face of a dog saying nothing at all
chain(joinP(bez([452, 552], [486, 536], [510, 566], [540, 550]),
            bez([540, 550], [570, 534], [594, 566], [630, 548])), 7, INK, 0.95);
// one guilty tooth escaping
rrect(596, 566, 12, 17, 5, WHITE); rrectL(596, 566, 12, 17, 5, INK, 3);
// drumstick bone sticking out of the cheek pouch, forgotten
cap([640, 548], [716, 596], 13, hex("#f3e2c2"));
cap([640, 548], [716, 596], 13, INK, 0.0);
blob(724, 588, 19, 19, hex("#f3e2c2"), 0, 4);
blob(714, 612, 17, 17, hex("#f3e2c2"), 0, 4);
blob(652, 552, 30, 26, hex("#a85f28"), 0.6, 4); // last bite of meat on it
ell(642, 542, 10, 7, hex("#c97f3e"), 0.9, 0.6);

// eyes: enormous, wet, pupils slammed sideways away from the evidence
for (const ex of [452, 628]) {
  blob(ex, 398, 52, 60, WHITE, 0, 5);
  ell(ex - 30, 392, 27, 34, hex("#3a2410"));           // iris hard left
  ell(ex - 30, 392, 15, 20, hex("#140b05"));
  ell(ex - 40, 376, 9, 12, WHITE);
  ell(ex - 18, 410, 5, 6, WHITE, 0.9);
  // droopy lower lid line
  chain(bez([ex - 46, 436], [ex, 458], [ex + 30, 456], [ex + 48, 430]), 5, FUR_DK, 0.8);
}
// brows: inner ends raised high, the classic please-don't-be-mad slope
chain(bez([398, 348], [448, 312], [498, 306], [516, 330]), 11, FUR_DK);
chain(bez([682, 348], [632, 312], [582, 306], [564, 330]), 11, FUR_DK);
// sweat drop of pure panic at the temple
blob(726, 330, 14, 21, hex("#8fd0ff"), 0.35, 3.5);
ell(720, 322, 4.5, 7, WHITE, 0.95, 0.35);
blob(352, 318, 10, 15, hex("#8fd0ff"), -0.35, 3);

// ---- table foreground: the scene of the crime -----------------------------
// tablecloth, dragged sideways, gravy-soaked hem
poly([[70, 742], [968, 712], [1004, 1024], [36, 1024]], CREAM);
polyL([[70, 742], [968, 712], [1004, 1024], [36, 1024]], INK, 6, 0.8);
poly([[70, 742], [968, 712], [978, 786], [62, 818]], hex("#f3e3c2"));
for (let i = 0; i < 8; i++)
  chain(bez([150 + i * 112, 800], [140 + i * 112, 890], [162 + i * 112, 950], [150 + i * 112, 1020]), 5, hex("#e2cda3"), 0.8);
// red runner, yanked crooked
poly([[300, 736], [760, 724], [806, 1024], [262, 1024]], RED);
polyL([[300, 736], [760, 724], [806, 1024], [262, 1024]], RED_DK, 6, 0.9);
for (let i = 0; i < 5; i++) ell(360 + i * 96, 800 + i * 44, 7, 7, GOLD, 0.75);

// cranberry paw-print trail across the cloth, leading straight to him
function pawPrint(cx: number, cy: number, s: number, rot: number, c: RGB, a = 0.95) {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const at = (dx: number, dy: number): Pt => [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs];
  const [mx, my] = at(0, 12 * s);
  ell(mx, my, 21 * s, 16 * s, c, a, rot);
  for (const [dx, dy] of [[-26, -12], [-9, -22], [9, -22], [26, -12]] as const) {
    const [tx, ty] = at(dx * s, dy * s);
    ell(tx, ty, 8.5 * s, 11 * s, c, a, rot);
  }
}
pawPrint(196, 902, 1.15, 0.5, CRAN);
pawPrint(318, 850, 1.0, 0.35, CRAN, 0.9);
pawPrint(428, 902, 1.1, 0.55, GRAVY, 0.9);
pawPrint(872, 928, 1.2, -0.4, CRAN);
pawPrint(770, 856, 0.95, -0.25, GRAVY, 0.85);

// the turkey: half-demolished, rib bones up, one leg missing entirely
blob(700, 806, 168, 62, hex("#cfd8e2"), 0, 5);            // platter
ell(700, 798, 146, 48, hex("#eef3f8"));
blob(688, 768, 128, 78, hex("#b06a2c"), -0.06, 6);         // bird
ell(660, 736, 84, 42, hex("#c97f3e"), 0.85, -0.15);
ell(624, 724, 36, 18, hex("#e0a458"), 0.8, -0.3);
// bite scallops taken out of the near side
for (const [bx, by] of [[596, 806], [648, 826], [706, 830]] as const)
  ell(bx, by, 26, 20, hex("#d9e2ea"));
// exposed rib arcs where the meat used to be
for (let i = 0; i < 4; i++)
  chain(bez([640 + i * 34, 742], [628 + i * 34, 782], [640 + i * 34, 806], [664 + i * 34, 820]), 6, hex("#f3e2c2"));
// surviving drumstick, paper frill and all
limb([788, 742], [852, 690], 30, hex("#a85f28"));
cap([852, 690], [896, 656], 11, hex("#f3e2c2"));
blob(904, 646, 17, 17, WHITE, 0, 4); blob(892, 668, 15, 15, WHITE, 0, 4);
// gravy lake escaping the platter
blob(560, 842, 74, 24, GRAVY, 0.1, 0);
blob(828, 850, 58, 20, GRAVY, -0.1, 0);
ell(548, 834, 26, 9, hex("#a9713a"), 0.8, 0.1);

// scattered peas, carrots, a sprout making a run for it
for (let i = 0; i < 26; i++) {
  const pxp = 120 + rnd() * 800, pyp = 770 + rnd() * 210;
  blob(pxp, pyp, 10, 10, hex("#57b06a"), 0, 2.5);
  ell(pxp - 3, pyp - 3, 3, 3, WHITE, 0.8);
}
for (const [cx, cy, r] of [[238, 812, 0.7], [884, 790, -0.5], [486, 956, 1.2], [150, 964, 0.2]] as const) {
  poly([[cx - 44 * Math.cos(r), cy - 44 * Math.sin(r)],
        [cx + 44 * Math.cos(r), cy + 44 * Math.sin(r)],
        [cx + 10 * Math.sin(r), cy - 12 * Math.cos(r)]], hex("#e07b2a"));
  polyL([[cx - 44 * Math.cos(r), cy - 44 * Math.sin(r)],
         [cx + 44 * Math.cos(r), cy + 44 * Math.sin(r)],
         [cx + 10 * Math.sin(r), cy - 12 * Math.cos(r)]], INK, 3.5, 0.7);
}
blob(946, 884, 22, 22, GREEN, 0, 4);
chain(bez([930, 872], [946, 884], [962, 872], [958, 896]), 4, GREEN_DK);

// knocked-over goblet, cranberry wine everywhere
poly([[150, 768], [214, 748], [226, 800], [166, 818]], hex("#cfe6f2"), 0.85);
polyL([[150, 768], [214, 748], [226, 800], [166, 818]], INK, 4, 0.75);
cap([214, 772], [262, 792], 7, hex("#cfe6f2"), 0.9);
ell(272, 796, 26, 9, hex("#cfe6f2"), 0.9, 0.4);
blob(128, 826, 66, 20, CRAN, 0.15, 0);
blob(212, 848, 40, 14, CRAN, -0.1, 0);
ell(112, 818, 22, 8, hex("#c2184f"), 0.85, 0.15);
// upside-down bowl + spoon catapulted
blob(368, 788, 62, 34, hex("#6ec6ff"), 0, 5);
ell(368, 806, 62, 14, hex("#4a90c2"));
cap([452, 830], [512, 884], 6, hex("#9fb3c8"));
blob(524, 892, 17, 12, hex("#cfd8e2"), 0.7, 3.5);
// candle toppled, flame somehow still lit, judging him
rrect(916, 752, 17, 52, 7, CREAM, 1, 1.25);
rrectL(916, 752, 17, 52, 7, INK, 4, 1.25);
blob(872, 722, 13, 22, hex("#ffb03a"), -0.7, 3);
ell(868, 728, 6, 11, hex("#ffe08a"), 1, -0.7);
ell(872, 722, 40, 40, hex("#ffd166"), 0.18);

// ---- THE paws: one still on the turkey, one up in surrender ---------------
// right foreleg reaching down onto the platter (red-handed, literally)
limb([700, 668], [742, 748], 44, FUR);
blob(748, 764, 56, 44, FUR_LT, 0.15, 6);
for (const [tx, ty] of [[706, 786], [742, 796], [778, 788]] as const)
  ell(tx, ty, 15, 19, FUR, 1, 0.1);
blob(748, 752, 40, 24, CRAN, 0.1, 0);       // cranberry all over the paw
blob(716, 778, 16, 12, CRAN, 0.4, 0);
ell(736, 742, 14, 8, hex("#c2184f"), 0.9, 0.1);
// left foreleg raised high: "whoa whoa whoa, let me explain"
limb([392, 650], [300, 540], 42, FUR);
blob(288, 514, 54, 58, FUR_LT, -0.25, 6);
for (const [tx, ty] of [[248, 476], [282, 462], [316, 472], [338, 498]] as const)
  blob(tx, ty, 16, 21, FUR_LT, 0, 4);
ell(288, 522, 24, 19, hex("#e8a0a8"), 0.95, -0.2);   // main pad
for (const [tx, ty] of [[256, 492], [286, 482], [316, 492]] as const)
  ell(tx, ty, 9, 11, hex("#e8a0a8"), 0.95);
blob(262, 540, 18, 13, GRAVY, 0.4, 0);                // gravy on this one too

// fallen chair leg + a fork stuck upright in a potato (the exclamation)
cap([88, 690], [168, 640], 13, WOOD);
cap([168, 640], [196, 668], 11, WOOD_DK);
blob(612, 946, 46, 34, hex("#e8c98a"), 0.2, 5);
ell(596, 934, 16, 10, hex("#f6e0b0"), 0.9, 0.2);
cap([618, 918], [640, 856], 6, hex("#9fb3c8"));
for (const fx of [-12, 0, 12]) cap([640 + fx, 856], [642 + fx, 828], 4, hex("#9fb3c8"));

// soft vignette
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = Math.hypot(x - 512, y - 480) / 780;
  const v = 1 - 0.2 * cl(d - 0.55) ** 2 * 2.2;
  const i = (y * W + x) * 3;
  px[i] *= v; px[i + 1] *= v; px[i + 2] *= v;
}

// ---- PNG encode (zlib + hand CRC32) ---------------------------------------
const crcT = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcT[n] = c;
}
const crc32 = (data: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcT[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  const row = y * (1 + W * 3);
  raw[row] = 0;
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, o = row + 1 + x * 3;
    raw[o] = Math.max(0, Math.min(255, Math.round(px[i])));
    raw[o + 1] = Math.max(0, Math.min(255, Math.round(px[i + 1])));
    raw[o + 2] = Math.max(0, Math.min(255, Math.round(px[i + 2])));
  }
}
const ihdr = new Uint8Array(13);
{
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H);
  ihdr[8] = 8; ihdr[9] = 2;
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);
// Output beside this script (or MAKEFUN_OUTPUT_DIR); never cwd first —
// the grader runs with cwd=/ on a read-only filesystem.
const scriptDir = dirname(fileURLToPath(import.meta.url));
try {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(scriptDir, "output");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "entry.png"), png);
} catch {
  const fallback = join(scriptDir, "output");
  mkdirSync(fallback, { recursive: true });
  writeFileSync(join(fallback, "entry.png"), png);
}
console.log(`entry.png ${W}x${H} ${png.length} bytes`);
