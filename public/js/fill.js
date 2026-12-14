/* Muster ausfüllen: n Bausteine teilen die Fläche einer Form lückenlos unter sich auf (Voronoi-Zellen, gleichmäßig gerundet).
   Koordinaten in „Einheiten“: die längere Seite der Form ist 100 Einheiten lang. */
const CACHE = new Map();
const rng = s => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;

const star = (n, ro, ri) => { const o = []; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, t = -Math.PI / 2 + i * Math.PI / n; o.push([50 + r * Math.cos(t), 50 + r * Math.sin(t)]); } return o; };
const heart = () => { const o = []; for (let i = 0; i < 80; i++) { const t = i / 80 * 2 * Math.PI; o.push([50 + 16 * Math.pow(Math.sin(t), 3) * 2.9, 46 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 2.9]); } return o; };
const pilz = () => { const o = []; for (let i = 0; i <= 24; i++) { const x = 5 + i * 90 / 24; o.push([x, 55 - 50 * Math.sqrt(Math.max(0, 1 - Math.pow((x - 50) / 45, 2)))]); } o.push([95, 56], [64, 56], [64, 97], [36, 97], [36, 56], [5, 56]); return o; };
/** Glatte Umrisse für die beliebtesten Formen; alle anderen folgen ihrem Feldraster. */
const POLY = {
  tannenbaum: [[50,2],[72,30],[60,30],[82,58],[66,58],[93,88],[56,88],[56,99],[44,99],[44,88],[7,88],[34,58],[18,58],[40,30],[28,30]],
  herz: heart(), stern: star(5, 50, 22), sonne: star(12, 50, 36), pilz: pilz()
};
const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/** Beschreibt eine Form: Größe (w,h), Innen-Test, Umriss-Pfad (clip) in Formkoordinaten und Skalierung u auf 100 Einheiten. */
function describe(shape) {
  if (POLY[shape.id]) { const p = POLY[shape.id], xs = p.map(t => t[0]), ys = p.map(t => t[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, q = p.map(t => [t[0] - x0, t[1] - y0]);
    return {w, h, u: 100 / Math.max(w, h), S: 1, inside: (x, y) => inPoly(x, y, q), clip: 'M' + q.map(t => t[0].toFixed(2) + ' ' + t[1].toFixed(2)).join('L') + 'z'}; }
  const {m, w, h} = shape, inside = (x, y) => { const i = Math.floor(x), j = Math.floor(y); return i >= 0 && j >= 0 && i < w && j < h && m[j][i] === 'X'; };
  let open = new Map(), rects = [];
  for (let j = 0; j <= h; j++) { const runs = []; let st = -1;
    for (let i = 0; i <= w; i++) { const on = j < h && i < w && m[j][i] === 'X'; if (on && st < 0) st = i; if (!on && st >= 0) { runs.push(st + ',' + i); st = -1; } }
    const next = new Map(); for (const r of runs) { if (open.has(r)) { next.set(r, open.get(r)); open.delete(r); } else next.set(r, j); }
    for (const [r, j0] of open) { const [a, b] = r.split(',').map(Number); rects.push([a, j0, b - a, j - j0]); } open = next; }
  return {w, h, u: 100 / Math.max(w, h), S: 4, inside, clip: rects.map(([x, y, a, b]) => `M${x} ${y}h${a}v${b}h${-a}z`).join('')};
}

function clipHalf(poly, a, b, c) {
  const o = [];
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) o.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const t = dp / (dp - dq); o.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } }
  return o;
}

export function layoutFill(shape, n) {
  const key = shape.id + ':' + n; if (CACHE.has(key)) return CACHE.get(key);
  const D = describe(shape), {w, h, u, S} = D, f = (x, y) => D.inside(x, y) ? 1 : 0, W = w * u, H = h * u, TH = .5;
  const pts = [];
  for (let y = 0; y < h * S; y++) for (let x = 0; x < w * S; x++) { const px = (x + .5) / S, py = (y + .5) / S; if (f(px, py) >= TH) pts.push([px, py]); }
  const clip = D.clip, cs = u;
  const cells = [];
  if (n > 0 && pts.length) {
    const rd = rng(11 + n * 17); let seeds = [pts[Math.floor(rd() * pts.length)]];
    while (seeds.length < n) { let best = null, bd = -1; for (let k = 0; k < 60; k++) { const q = pts[Math.floor(rd() * pts.length)]; let d = 1e9; for (const s of seeds) d = Math.min(d, (q[0] - s[0]) ** 2 + (q[1] - s[1]) ** 2); if (d > bd) { bd = d; best = q; } } seeds.push(best); }
    const nearest = (x, y) => { let bi = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = (x - seeds[i][0]) ** 2 + (y - seeds[i][1]) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
    for (let it = 0; it < 25; it++) { const sum = seeds.map(() => [0, 0, 0]); for (const q of pts) { const s = sum[nearest(q[0], q[1])]; s[0] += q[0]; s[1] += q[1]; s[2]++; } seeds = seeds.map((s, i) => sum[i][2] ? [sum[i][0] / sum[i][2], sum[i][1] / sum[i][2]] : s); }
    const owner = pts.map(q => nearest(q[0], q[1]));
    seeds.forEach((s, i) => {
      let c = [[-5, -5], [w + 5, -5], [w + 5, h + 5], [-5, h + 5]];
      seeds.forEach((t, j) => { if (j !== i) c = clipHalf(c, t[0] - s[0], t[1] - s[1], (t[0] ** 2 + t[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2); });
      // Größe des größten Kreises um den Schwerpunkt, der noch in der Zelle liegt
      let r = 1e9;
      const st = 1 / S, pad = POLY[shape.id] ? 3 : 1;
      for (let y = -pad; y < h + pad; y += st) for (let x = -pad; x < w + pad; x += st) { const mine = f(x, y) >= TH && nearest(x, y) === i; if (!mine) r = Math.min(r, Math.hypot(x - s[0], y - s[1])); }
      cells.push({pts: c.map(p => [p[0] * u, p[1] * u]), x: s[0] * u, y: s[1] * u, r: Math.min(r * u, 60)});
    });
    cells.sort((a, b) => Math.round(a.y / 16) - Math.round(b.y / 16) || a.x - b.x);
  }
  const out = {W, H, u, clip, cs, cells, inside: (X, Y) => f(X / u, Y / u)}; CACHE.set(key, out); return out;
}

/** Text in Zeilen umbrechen; sehr lange Wörter werden mit Bindestrich geteilt. */
export function wrapText(t, f, Wd) {
  const cw = f * .56, max = Math.max(3, Math.floor(Wd / cw)), L = []; let cur = '';
  const words = []; for (const w of t.replace('Kalenderspruch', 'Kalender- spruch').split(/\s+/)) { if (w.endsWith('-')) { words.push(w); continue; } if (w.length > 10 && w.length > max) { const k = Math.ceil(w.length / 2); words.push(w.slice(0, k) + '-', w.slice(k)); } else words.push(w); }
  for (const x of words) { const tr = cur ? (cur.endsWith('-') ? cur.slice(0, -1) + x : cur + ' ' + x) : x; if (tr.length > max && cur) { L.push(cur); cur = x; } else cur = tr; }
  if (cur) L.push(cur); return L;
}
const inConvex = (p, x, y) => { let sg = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c !== 0) { if (!sg) sg = Math.sign(c); else if (Math.sign(c) !== sg) return false; } } return true; };
const boxIn = (cell, w, h, inside) => { const x0 = cell.x - w / 2, x1 = cell.x + w / 2, y0 = cell.y - h / 2, y1 = cell.y + h / 2;
  for (let k = 0; k <= 8; k++) { const x = x0 + (x1 - x0) * k / 8, y = y0 + (y1 - y0) * k / 8; for (const [px, py] of [[x, y0], [x, y1], [x0, y], [x1, y]]) if (!inConvex(cell.pts, px, py) || !inside(px, py)) return false; } return true; };
/** Passt der Name mit Schriftgröße f in die Zelle? Gibt Zeilen und Symbolgröße zurück, sonst null. */
export function labelAt(cell, name, f, inside) {
  for (const k of [3.2, 2.5, 2, 1.6, 1.3, 1.05]) { const lines = wrapText(name, f, cell.r * k), w = Math.max(...lines.map(l => l.length)) * f * .56 + f * .5, ic = f >= 3.2 && cell.r > 9 ? f * 2.2 : 0;
    if (boxIn(cell, w, lines.length * f * 1.2 + ic, inside)) return {lines, ic}; }
  return null;
}
export function fitFont(cell, name, inside) { for (let f = 5.4; f >= 2.2; f -= .2) if (labelAt(cell, name, f, inside)) return f; return 2.2; }
export const labelOf = (cell, name, f, inside) => labelAt(cell, name, f, inside) || {lines: wrapText(name, f, cell.r * 1.5), ic: 0};
