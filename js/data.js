// Loads the packed map files and keeps the road graph used for directions.
import { mx, my, CITIES, cityAt, metresPerUnit } from './geo.js';

const AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', VAL = new Uint8Array(128);
[...AB].forEach((c, i) => VAL[c.charCodeAt(0)] = i);
// Integers are packed as signed variable-length numbers, 5 bits per character, coordinates as deltas in 1e-5 degrees.
function reader(s) {
  let i = 0;
  return () => { let r = 0, sh = 0, b; do { b = VAL[s.charCodeAt(i++)]; r |= (b & 31) << sh; sh += 5; } while (b & 32); return r & 1 ? -((r + 1) >>> 1) : r >>> 1; };
}
const cache = new Map();
export const progress = { fn: null };
export function getJSON(path) {
  if (!cache.has(path)) cache.set(path, (async () => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    if (!res.body || !progress.fn) return res.json();
    const rd = res.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress.fn?.(path, n); }
    progress.fn?.(path, -1);
    return JSON.parse(await new Blob(parts).text());
  })().catch(e => { cache.delete(path); progress.fn?.(path, -1); throw e; }));
  return cache.get(path);
}

export function readPolys(s) {
  const v = reader(s), out = []; let x = 0, y = 0;
  for (let p = v(); p > 0; p--) {
    const rings = []; let a = 9, b = 9, c = -9, d = -9;
    for (let r = v(); r > 0; r--) {
      const n = v(), q = new Float64Array(n * 2);
      for (let i = 0; i < n; i++) {
        x += v(); y += v();
        const X = q[2 * i] = mx(x / 1e5), Y = q[2 * i + 1] = my(y / 1e5);
        if (X < a) a = X; if (X > c) c = X; if (Y < b) b = Y; if (Y > d) d = Y;
      }
      rings.push(q);
    }
    out.push({ rings, box: [a, b, c, d] });
  }
  return out;
}
export function readLines(s) {
  const v = reader(s), out = []; let x = 0, y = 0;
  for (let p = v(); p > 0; p--) {
    const n = v(), q = new Float64Array(n * 2); let a = 9, b = 9, c = -9, d = -9;
    for (let i = 0; i < n; i++) {
      x += v(); y += v();
      const X = q[2 * i] = mx(x / 1e5), Y = q[2 * i + 1] = my(y / 1e5);
      if (X < a) a = X; if (X > c) c = X; if (Y < b) b = Y; if (Y > d) d = Y;
    }
    out.push({ q, box: [a, b, c, d] });
  }
  return out;
}

// ---- road graph ----
const grow = (T, n = 1 << 16) => ({ a: new T(n), n: 0, push(v) { if (this.n === this.a.length) { const b = new T(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; } });
export const G = { ids: new Map(), x: grow(Float64Array), y: grow(Float64Array), head: grow(Int32Array), to: grow(Int32Array), next: grow(Int32Array), edge: grow(Int32Array), len: grow(Float32Array), eff: grow(Float32Array), fl: grow(Uint16Array), edges: 0 };
export const nets = [];
// Edge flags: 0-2 class (0 motorway .. 5 street), 8 link, 16 one-way, 32 no motorcycles, 64 routable; added here: 128 urban, 256 against a one-way.
const node = (x, y, X, Y) => { const k = x * 1e7 + y; let i = G.ids.get(k); if (i === undefined) { i = G.x.n; G.ids.set(k, i); G.x.push(X); G.y.push(Y); G.head.push(-1); } return i; };
const half = (u, v, e, l, f, k) => { G.eff.push(l / k); G.to.push(v); G.edge.push(e); G.len.push(l); G.fl.push(f); G.next.push(G.head.a[u]); G.head.a[u] = G.to.n - 1; };

function readNet(j, id) {
  const v = reader(j.edges), n = j.n, N = { id, n, names: j.names, base: G.edges, fl: new Uint8Array(n), nm: new Uint32Array(n), len: new Float32Array(n), ease: new Float32Array(n), off: new Uint32Array(n + 1), pts: new Float64Array(j.pts * 2), box: new Float64Array(n * 4) };
  let x = 0, y = 0, o = 0; const Y0 = s => N.pts[2 * s + 1];
  for (let e = 0; e < n; e++) {
    const f = N.fl[e] = v(); N.nm[e] = v(); const c = v(), L = N.len[e] = v();
    let a = 9, b = 9, p = -9, d = -9, x0, y0; const s = o;
    for (let i = 0; i < c; i++) {
      x += v(); y += v(); if (!i) { x0 = x; y0 = y; }
      const X = N.pts[2 * o] = mx(x / 1e5), Y = N.pts[2 * o + 1] = my(y / 1e5); o++;
      if (X < a) a = X; if (X > p) p = X; if (Y < b) b = Y; if (Y > d) d = Y;
    }
    N.box.set([a, b, p, d], e * 4); N.off[e + 1] = o;
    // Winding roads are slower: compare the road's length with the straight line between its ends.
    const dx = N.pts[2 * o - 2] - N.pts[2 * s], dy = N.pts[2 * o - 1] - N.pts[2 * s + 1], bend = L > 400 && !j.box ? Math.hypot(dx, dy) * metresPerUnit(Y0(s)) / L : 1, ease = N.ease[e] = bend > .92 ? 1 : Math.max(.42, 1 - (.92 - bend) * 1.7);
    if (f & 64) {
      const urban = j.box || cityAt(x0 / 1e5, y0 / 1e5) ? 128 : 0, u = node(x0, y0, N.pts[2 * s], N.pts[2 * s + 1]), w = node(x, y, N.pts[2 * o - 2], N.pts[2 * o - 1]);
      half(u, w, G.edges + e, L, f | urban, ease); half(w, u, G.edges + e, L, f | urban | (f & 16 ? 256 : 0), ease);
    }
  }
  G.edges += n; nets.push(N); return N;
}
export const netOf = e => nets.find(n => e >= n.base && e < n.base + n.n);

const loading = new Map(), once = (k, f) => { if (!loading.has(k)) loading.set(k, f().catch(e => { loading.delete(k); throw e; })); return loading.get(k); };
export const net = { major: null, minor: null, secondary: null }, city = {};
export const loadRoads = k => once(k, async () => net[k] = readNet(await getJSON(`data/roads-${k}.json`), k));
export const loadAllRoads = () => Promise.all(['major', 'minor', 'secondary'].map(loadRoads));
export const loadCity = k => once('c-' + k, async () => {
  const j = await getJSON(`data/city-${k}.json`);
  return city[k] = { ...city[k], key: k, name: CITIES[k][0], net: readNet(j, k), water: readPolys(j.water), green: readPolys(j.green), rect: [mx(CITIES[k][1]), my(CITIES[k][4]), mx(CITIES[k][3]), my(CITIES[k][2])] };
});
export const pois = {};
export const loadPois = k => once('p-' + k, async () => {
  const j = await getJSON(`data/pois-${k}.json`), list = [];
  for (const cat in j.pois) for (const [name, lon, lat, addr] of j.pois[cat]) list.push({ kind: 'poi', cat, name, lon, lat, addr, city: k });
  return pois[k] = { list, areas: j.areas.map(([name, lon, lat, r]) => ({ kind: 'area', name, lon, lat, r, city: k })).sort((a, b) => b.r - a.r) };
});
