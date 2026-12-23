/* Picture matching. Used by the web page, the index builder and the tests, so all three agree.
   Each picture is stored as a W x H brightness grid plus a CW x CH colour grid of its non-black area. */
(function (root) {
'use strict';
const W = 24, H = 18, N = W * H, CW = 8, CH = 6, C = CW * CH, REC = N + 2 * C;

// Summed-area tables make the average of any rectangle cheap. px: RGBA or RGB bytes.
function prepare(px, w, h, ch) {
  const S = w + 1, Y = new Float64Array(S * (h + 1)), U = new Float64Array(S * (h + 1)), V = new Float64Array(S * (h + 1));
  for (let y = 0; y < h; y++) {
    let a = 0, b = 0, c = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch, k = ch === 4 ? px[i + 3] / 255 : 1, r = px[i] * k, g = px[i + 1] * k, l = px[i + 2] * k;
      const q = .299 * r + .587 * g + .114 * l, j = (y + 1) * S + x + 1;
      a += q; b += l - q; c += r - q;
      Y[j] = Y[j - S] + a; U[j] = U[j - S] + b; V[j] = V[j - S] + c;
    }
  }
  return {w, h, S, Y, U, V};
}
function mean(p, T, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.min(p.w - 1, Math.round(x0))); y0 = Math.max(0, Math.min(p.h - 1, Math.round(y0)));
  x1 = Math.max(x0 + 1, Math.min(p.w, Math.round(x1))); y1 = Math.max(y0 + 1, Math.min(p.h, Math.round(y1)));
  return (T[y1 * p.S + x1] - T[y0 * p.S + x1] - T[y1 * p.S + x0] + T[y0 * p.S + x0]) / ((x1 - x0) * (y1 - y0));
}
// Bounding box without plain borders (rows and columns that barely differ from the corner colour).
function trim(p, blackOnly, box) {
  const [L, T, R, B] = box || [0, 0, p.w, p.h], base = mean(p, p.Y, L, T, L + 2, T + 2), ref = blackOnly ? 0 : base, tol = 9;
  const line = (x0, y0, x1, y1, n, hor) => {
    for (let i = 0; i < n; i++) {
      const v = hor ? mean(p, p.Y, x0 + (x1 - x0) * i / n, y0, x0 + (x1 - x0) * (i + 1) / n, y1) : mean(p, p.Y, x0, y0 + (y1 - y0) * i / n, x1, y0 + (y1 - y0) * (i + 1) / n);
      if (Math.abs(v - ref) > tol) return false;
    }
    return true;
  };
  let t = T, b = B, l = L, r = R;
  while (t < b - 1 && line(L, t, R, t + 1, 24, true)) t++;
  while (b > t + 1 && line(L, b - 1, R, b, 24, true)) b--;
  while (l < r - 1 && line(l, t, l + 1, b, 18, false)) l++;
  while (r > l + 1 && line(r - 1, t, r, b, 18, false)) r--;
  if (r - l < (R - L) * .12 || b - t < (B - T) * .12) return [L, T, R, B];
  return [l, t, r, b];
}
function grid(p, T, box, w, h) {
  const o = new Float32Array(w * h), dx = (box[2] - box[0]) / w, dy = (box[3] - box[1]) / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = mean(p, T, box[0] + x * dx, box[1] + y * dy, box[0] + (x + 1) * dx, box[1] + (y + 1) * dy);
  return o;
}
function record(p) {
  const b = trim(p, true), o = new Uint8Array(REC), q = v => Math.max(0, Math.min(255, Math.round(v)));
  o.set(grid(p, p.Y, b, W, H).map(q)); o.set(grid(p, p.U, b, CW, CH).map(v => q(v / 2 + 128)), N); o.set(grid(p, p.V, b, CW, CH).map(v => q(v / 2 + 128)), N + C);
  return o;
}
function unit(a) {
  let m = 0, s = 0; for (const v of a) m += v; m /= a.length;
  for (let i = 0; i < a.length; i++) { a[i] -= m; s += a[i] * a[i]; }
  s = Math.sqrt(s) + a.length * .15; for (let i = 0; i < a.length; i++) a[i] /= s; return a;
}
// Brightness plus edges, each scaled to unit length; the dot product is then a similarity.
function feature(g, w, h) {
  const a = unit(Float32Array.from(g)), e = new Float32Array(2 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; e[i] = x + 1 < w ? g[i + 1] - g[i] : 0; e[w * h + i] = y + 1 < h ? g[i + w] - g[i] : 0;
  }
  for (let i = 0; i < e.length; i++) e[i] = Math.sign(e[i]) * Math.sqrt(Math.abs(e[i]));
  unit(e); const o = new Float32Array(3 * w * h), k = Math.SQRT1_2;
  for (let i = 0; i < a.length; i++) o[i] = a[i] * k; for (let i = 0; i < e.length; i++) o[a.length + i] = e[i] * k;
  return o;
}
function dot(a, ao, b, bo, n) { let s = 0; for (let i = 0; i < n; i++) s += a[ao + i] * b[bo + i]; return s; }
function resample(g, w, h, box, W2, H2) { // box in grid units; area average with fractional edges
  const o = new Float32Array(W2 * H2), dx = (box[2] - box[0]) / W2, dy = (box[3] - box[1]) / H2;
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const x0 = box[0] + x * dx, x1 = x0 + dx, y0 = box[1] + y * dy, y1 = y0 + dy; let s = 0, n = 0;
    for (let j = Math.floor(y0); j < Math.min(h, Math.ceil(y1)); j++) { const wy = Math.min(y1, j + 1) - Math.max(y0, j);
      for (let i = Math.floor(x0); i < Math.min(w, Math.ceil(x1)); i++) { const k = wy * (Math.min(x1, i + 1) - Math.max(x0, i)); if (k > 0) { s += k * g[j * w + i]; n += k; } } }
    o[y * W2 + x] = n ? s / n : 0;
  }
  return o;
}
const c = [12, 9], CN = 3 * c[0] * c[1];
const PARTS = [[0, 0, 1, 1]]; // parts of an archive picture, for when the query itself is a crop
for (const s of [.8, .62]) for (const y of [0, .5, 1]) for (const x of [0, .5, 1]) PARTS.push([x * (1 - s), y * (1 - s), x * (1 - s) + s, y * (1 - s) + s]);
function load(bytes) {
  const n = bytes.length / REC, coarse = new Float32Array(n * PARTS.length * CN), fine = new Float32Array(n * 3 * N), col = new Float32Array(n * 2 * C);
  for (let i = 0; i < n; i++) {
    const g = Float32Array.from(bytes.subarray(i * REC, i * REC + N)); fine.set(feature(g, W, H), i * 3 * N);
    PARTS.forEach((b, k) => coarse.set(feature(resample(g, W, H, [b[0] * W, b[1] * H, b[2] * W, b[3] * H], c[0], c[1]), c[0], c[1]), (i * PARTS.length + k) * CN));
    for (let j = 0; j < 2 * C; j++) col[i * 2 * C + j] = (bytes[i * REC + N + j] - 128) * 2;
  }
  return {n, bytes, coarse, fine, col};
}
function windows(b) { // rectangles of the query to try, as if each had been the converted part
  const w = b[2] - b[0], h = b[3] - b[1], out = [b], full = [[w, h]], ar = w / h;
  for (const r of [4 / 3, 1.6, 1]) if (Math.abs(ar / r - 1) > .04) full.push(ar > r ? [h * r, h] : [w, w / r]);
  for (const [fw, fh] of full) for (const s of [1, .88, .76, .64, .52, .42]) {
    const ww = fw * s, wh = fh * s, nx = Math.min(7, Math.ceil((w - ww) / (ww * .13)) + 1), ny = Math.min(7, Math.ceil((h - wh) / (wh * .13)) + 1);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const X = b[0] + (nx > 1 ? (w - ww) * x / (nx - 1) : 0), Y = b[1] + (ny > 1 ? (h - wh) * y / (ny - 1) : 0); out.push([X, Y, X + ww, Y + wh]);
    }
  }
  return out;
}
function colour(ix, i, p, box) {
  const u = grid(p, p.U, box, CW, CH), v = grid(p, p.V, box, CW, CH); let s = 0;
  for (let j = 0; j < C; j++) s += Math.hypot(u[j] - ix.col[i * 2 * C + j], v[j] - ix.col[i * 2 * C + C + j]);
  return s / C; // average colour distance
}
function search(ix, p, count) {
  const t = trim(p, true, trim(p, false)), P = PARTS.length, boxes = windows([0, 0, p.w, p.h]);
  if (t[0] || t[1] || t[2] < p.w || t[3] < p.h) boxes.push(...windows(t));
  const best = new Float32Array(ix.n).fill(-1), where = new Int32Array(ix.n), part = new Float32Array(ix.n).fill(-1), partOf = new Int32Array(ix.n);
  boxes.forEach((b, k) => { const f = feature(grid(p, p.Y, b, c[0], c[1]), c[0], c[1]);
    for (let i = 0; i < ix.n; i++) { const s = dot(ix.coarse, i * P * CN, f, 0, CN); if (s > best[i]) { best[i] = s; where[i] = k; } } });
  const f = feature(grid(p, p.Y, t, c[0], c[1]), c[0], c[1]);
  for (let i = 0; i < ix.n; i++) for (let k = 1; k < P; k++) { const s = dot(ix.coarse, (i * P + k) * CN, f, 0, CN); if (s > part[i]) { part[i] = s; partOf[i] = k; } }
  const top = (a, n) => Array.from(a.keys()).sort((x, y) => a[y] - a[x]).slice(0, n), res = new Map();
  const put = (i, s, box) => { const v = s - Math.min(.12, colour(ix, i, p, box) * .0015); if (!res.has(i) || res.get(i) < v) res.set(i, v); };
  for (const i of top(best, 160)) { // nudge the window for the best candidates at full detail
    let b = boxes[where[i]], sc = b => dot(ix.fine, i * 3 * N, feature(grid(p, p.Y, b, W, H), W, H), 0, 3 * N), s = sc(b);
    for (const st of [.06, .03, .015]) for (let go = 0; go < 4; go++) { let better = false; const w = b[2] - b[0], h = b[3] - b[1];
      for (let e = 0; e < 4; e++) for (const d of [-st, st]) { const q = b.slice(); q[e] += d * (e % 2 ? h : w);
        if (q[0] < -1 || q[1] < -1 || q[2] > p.w + 1 || q[3] > p.h + 1) continue; const v = sc(q); if (v > s + 1e-4) { s = v; b = q; better = true; } }
      if (!better) break; }
    put(i, s, b);
  }
  for (const i of top(part, 60)) { // the query as a crop of an archive picture
    const g = Float32Array.from(ix.bytes.subarray(i * REC, i * REC + N)), q = feature(grid(p, p.Y, t, 16, 12), 16, 12); let b = PARTS[partOf[i]].slice(), sc = b => dot(q, 0, feature(resample(g, W, H, [b[0] * W, b[1] * H, b[2] * W, b[3] * H], 16, 12), 16, 12), 0, q.length), s = sc(b);
    for (const st of [.08, .04, .02]) for (let go = 0; go < 4; go++) { let better = false;
      for (let e = 0; e < 4; e++) for (const d of [-st, st]) { const r = b.slice(); r[e] += d; if (r[0] < 0 || r[1] < 0 || r[2] > 1 || r[3] > 1 || r[2] - r[0] < .3 || r[3] - r[1] < .3) continue; const v = sc(r); if (v > s + 1e-4) { s = v; b = r; better = true; } }
      if (!better) break; }
    const v = s - .05; if (!res.has(i) || res.get(i) < v) res.set(i, v);
  }
  return [...res].sort((a, b) => b[1] - a[1]).slice(0, count || 60).map(([i, score]) => ({i, score}));
}
function same(ix, a, b) { const d = (x, y) => dot(ix.fine, x * 3 * N, ix.fine, y * 3 * N, 3 * N); return d(a, b) / Math.sqrt(d(a, a) * d(b, b)); }
const api = {REC, prepare, record, load, search, same};
if (typeof module !== 'undefined') module.exports = api; else root.Match = api;
})(this);
