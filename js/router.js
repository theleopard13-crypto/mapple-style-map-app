// Directions: A* over the road graph, in the browser. Times come from road class; there is no live traffic.
import { G, nets, netOf, city, loadCity, loadAllRoads } from './data.js';
import { mx, my, metresPerUnit, cityAt, dist } from './geo.js';

//                 motorway trunk primary secondary tertiary street   (km/h)
const SPEED = {
  car: { open: [88, 62, 48, 40, 30, 20], urban: [58, 34, 27, 23, 19, 14], wait: 3, max: 88 },
  bike: { open: [62, 52, 44, 38, 30, 20], urban: [48, 32, 27, 24, 21, 16], wait: 2, max: 62 },
  walk: { open: [0, 4.8, 4.8, 4.8, 4.8, 4.8], urban: [0, 4.8, 4.8, 4.8, 4.8, 4.8], wait: 0, max: 4.8 },
};
const kmh = (f, m) => (f & 128 ? SPEED[m].urban : SPEED[m].open)[f & 7] * (f & 8 && m !== 'walk' ? .7 : 1);
const allowed = (f, m) => m === 'walk' ? (f & 7) > 0 : !(f & 256) && !(m === 'bike' && f & 32);

// Nearest point on the network. Returns the edge, metres along it, and how far away it is.
function snap(p, mode) {
  const X = mx(p.lon), Y = my(p.lat), mpu = metresPerUnit(Y), k = cityAt(p.lon, p.lat);
  const tryNets = (list, radii) => {
    for (const R of radii) {
      const r = R / mpu; let best = null, bd = r;
      for (const N of list) for (let e = 0; e < N.n; e++) {
        const b = e * 4, B = N.box, f = N.fl[e];
        if (!(f & 64) || B[b] > X + bd || B[b + 2] < X - bd || B[b + 1] > Y + bd || B[b + 3] < Y - bd || (mode === 'walk' && !(f & 7)) || (mode === 'bike' && f & 32)) continue;
        let run = 0; const P = N.pts;
        for (let i = N.off[e]; i < N.off[e + 1] - 1; i++) {
          const ax = P[2 * i], ay = P[2 * i + 1], dx = P[2 * i + 2] - ax, dy = P[2 * i + 3] - ay, L = dx * dx + dy * dy;
          const t = L ? Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / L)) : 0, qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(qx - X, qy - Y), l = Math.sqrt(L);
          if (d < bd) { bd = d; best = { N, e: N.base + e, i, x: qx, y: qy, at: run + l * t }; }
          run += l;
        }
        if (best && best.e === N.base + e) best.total = run;
      }
      if (best) return { ...best, frac: best.total ? best.at / best.total : 0, gap: bd * mpu };
    }
    return null;
  };
  return (k && city[k] && tryNets([city[k].net], [250, 2500])) || tryNets(nets.filter(n => !city[n.id]), [2000, 15000, 120000]);
}

const halfOf = (e, back) => { // find the two half-edges of edge e by walking the start node's list
  const N = netOf(e), i = e - N.base, a = N.off[i], b = N.off[i + 1] - 1, q = (x, y) => Math.round((x - .5) * 360e5) * 1e7;
  return { N, i, a, b, back, q };
};
function ends(s) { // node ids at each end of a snapped edge
  const { N, i, a, b } = halfOf(s.e), id = p => { const lon = Math.round((N.pts[2 * p] - .5) * 360e5), y = N.pts[2 * p + 1], lat = Math.round((360 / Math.PI * Math.atan(Math.exp((.5 - y) * 2 * Math.PI)) - 90) * 1e5); return G.ids.get(lon * 1e7 + lat); };
  return { u: id(a), v: id(b), len: N.len[i] / N.ease[i], f: N.fl[i] | (N !== nets.find(n => n.id === 'major') && city[N.id] ? 128 : 0) };
}

let gs, from, stamp, run = 0;
function search(A, B, mode, avoid) {
  const n = G.x.n; run++;
  if (!gs || gs.length < n) { gs = new Float64Array(n); from = new Int32Array(n); stamp = new Int32Array(n); run = 1; }
  const S = ends(A), T = ends(B), tx = B.x, ty = B.y, vmax = SPEED[mode].max / 3.6, two = f => mode === 'walk' || !(f & 16);
  const cT = metresPerUnit(ty), lat = y => metresPerUnit(y), wait = SPEED[mode].wait;
  const h = i => Math.hypot(G.x.a[i] - tx, G.y.a[i] - ty) * Math.min(cT, lat(G.y.a[i])) / vmax * .995;
  const secs = (l, f) => l / kmh(f, mode) * 3.6;
  // heap
  let hk = new Float64Array(1 << 15), hv = new Int32Array(1 << 15), hn = 0;
  const push = (k, v) => { if (hn === hk.length) { const a = new Float64Array(hn * 2), b = new Int32Array(hn * 2); a.set(hk); b.set(hv); hk = a; hv = b; } let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => { const r = hv[0], k = hk[--hn], v = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; return r; };
  const relax = (v, g, e) => { if (stamp[v] === run && gs[v] <= g) return; stamp[v] = run; gs[v] = g; from[v] = e; push(g + h(v), v); };
  let best = Infinity, end = null;
  if (A.e === B.e && (B.frac >= A.frac || two(S.f))) { best = secs(Math.abs(B.frac - A.frac) * S.len, S.f); end = { same: true, back: B.frac < A.frac }; }
  relax(S.v, secs((1 - A.frac) * S.len, S.f), -1); if (two(S.f)) relax(S.u, secs(A.frac * S.len, S.f), -2);
  const tU = secs(B.frac * T.len, T.f), tV = two(T.f) ? secs((1 - B.frac) * T.len, T.f) : Infinity;
  const done = new Set();
  while (hn) {
    const top = hk[0], u = pop(); if (top >= best) break;
    if (done.has(u)) continue; done.add(u);
    const g = gs[u];
    if (u === T.u && g + tU < best) { best = g + tU; end = { node: u, back: false }; }
    if (u === T.v && g + tV < best) { best = g + tV; end = { node: u, back: true }; }
    for (let k = G.head.a[u]; k >= 0; k = G.next.a[k]) {
      const f = G.fl.a[k]; if (!allowed(f, mode)) continue;
      let c = secs(G.eff.a[k], f) + (f & 128 ? wait : wait / 6);
      if (avoid?.has(G.edge.a[k])) c *= 1.6;
      relax(G.to.a[k], g + c, k);
    }
  }
  if (!end) return null;
  const legs = [];
  if (end.same) legs.push({ e: A.e, back: end.back, a: A.frac, b: B.frac });
  else {
    legs.push({ e: B.e, back: end.back, a: end.back ? 1 : 0, b: B.frac });
    let v = end.node, k;
    while ((k = from[v]) >= 0) {
      const e = G.edge.a[k], E = netOf(e), i = e - E.base, s = E.off[i], back = !(E.pts[2 * E.off[i + 1] - 2] === G.x.a[v] && E.pts[2 * E.off[i + 1] - 1] === G.y.a[v]);
      // which end did we come from?
      let u = -1; const px = back ? E.pts[2 * E.off[i + 1] - 2] : E.pts[2 * s], py = back ? E.pts[2 * E.off[i + 1] - 1] : E.pts[2 * s + 1];
      for (let q = G.head.a[v]; q >= 0; q = G.next.a[q]) if (G.edge.a[q] === e && G.x.a[G.to.a[q]] === px && G.y.a[G.to.a[q]] === py) { u = G.to.a[q]; break; }
      if (u < 0) for (let q = G.head.a[v]; q >= 0; q = G.next.a[q]) if (G.edge.a[q] === e) { u = G.to.a[q]; break; }
      legs.push({ e, back, a: back ? 1 : 0, b: back ? 0 : 1, f: G.fl.a[k] }); v = u;
    }
    legs.push({ e: A.e, back: k === -2, a: A.frac, b: k === -2 ? 0 : 1 }); legs.reverse();
  }
  return legs;
}

function slice(leg) { // points of one leg, trimmed at a snapped end
  const N = netOf(leg.e), i = leg.e - N.base, s = N.off[i], n = N.off[i + 1] - s, P = N.pts, lo = Math.min(leg.a, leg.b), hi = Math.max(leg.a, leg.b), out = [];
  let tot = 0; const d = [0]; for (let j = 1; j < n; j++) d.push(tot += Math.hypot(P[2 * (s + j)] - P[2 * (s + j) - 2], P[2 * (s + j) + 1] - P[2 * (s + j) - 1]));
  const at = t => { const r = t * tot; let j = 1; while (j < n - 1 && d[j] < r) j++; const w = d[j] - d[j - 1], f = w ? (r - d[j - 1]) / w : 0; return [P[2 * (s + j - 1)] + (P[2 * (s + j)] - P[2 * (s + j - 1)]) * f, P[2 * (s + j) - 1] + (P[2 * (s + j) + 1] - P[2 * (s + j) - 1]) * f]; };
  out.push(at(lo)); for (let j = 1; j < n - 1; j++) if (d[j] > lo * tot && d[j] < hi * tot) out.push([P[2 * (s + j)], P[2 * (s + j) + 1]]); out.push(at(hi));
  if (leg.back) out.reverse();
  return { pts: out, len: N.len[i] * (hi - lo), ease: N.ease[i], f: leg.f ?? (N.fl[i] | (city[N.id] ? 128 : 0)), name: N.names[N.nm[i]] };
}

const bearing = (a, b) => (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI + 360) % 360;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const CLASS = ['the expressway', 'the highway', 'the main road', 'the road', 'the road', 'the street'];

function describe(legs, mode, A, B, to) {
  const pts = [], cum = [0], when = [0], parts = legs.map(slice), steps = []; let m = 0, t = 0;
  const ahead = (list, back) => { // a point about 25 m from the junction
    const L = back ? [...list].reverse() : list; let d = 0; const k = metresPerUnit(L[0][1]);
    for (let i = 1; i < L.length; i++) { d += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]) * k; if (d > 25) return L[i]; } return L[L.length - 1];
  };
  let used = new Set(legs.map(l => l.e)), prev = null;
  for (const p of parts) {
    const s0 = pts.length, geo = p.pts.reduce((s, q, i) => i ? s + Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) : 0, 0) || 1, secs = p.len / p.ease / kmh(p.f, mode) * 3.6 + (p.f & 128 ? SPEED[mode].wait : SPEED[mode].wait / 6);
    if (p.len < .5 && parts.length > 1) continue;
    let turn = 0, first = !prev;
    if (prev) { const j = p.pts[0]; turn = ((bearing(j, ahead(p.pts)) - bearing(ahead(prev.pts, true), j) + 540) % 360) - 180; }
    const label = p.name || '', same = prev && (label === prev.label || !label), big = Math.abs(turn) > 40;
    const ramp = (p.f & 8) && !label, onRamp = ramp && prev?.ramp;
    if (first || (!onRamp && !same && (label || big || (ramp && Math.abs(turn) > 8))) || (!onRamp && big && Math.abs(turn) > (label === prev?.label && label ? 60 : 40))) {
      const T = Math.abs(turn), side = turn > 0 ? 'right' : 'left', on = label || CLASS[p.f & 7], onto = label ? ` onto ${label}` : '';
      const s = first ? { icon: 'start', text: `Head ${COMPASS[Math.round(bearing(p.pts[0], ahead(p.pts)) / 45) % 8]} on ${on}` }
        : T > 155 ? { icon: 'uturn', text: `Make a U-turn${onto}` } : ramp ? { icon: 's' + side, text: `Take the ramp on the ${side}` } : T > 50 ? { icon: side, text: `Turn ${side}${onto}` } : T > 20 ? { icon: 's' + side, text: `Keep ${side}${onto}` } : { icon: 'straight', text: `Continue on ${on}` };
      steps.push({ ...s, at: m, i: Math.max(0, s0 - 1), road: label });
    }
    let g = 0; p.pts.forEach((q, i) => { if (i) g += Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]); if (i || !pts.length) { pts.push(q); cum[pts.length - 1] = m + p.len * g / geo; when[pts.length - 1] = t + secs * g / geo; } });
    m += p.len; t += secs; prev = { pts: p.pts, ramp, label: ramp ? '' : label || prev?.label || '' };
  }
  // fold very short steps into the next so the list reads like spoken directions
  const list = steps.filter((s, i) => i === 0 || (steps[i + 1]?.at ?? m) - s.at > (/^(left|right|uturn)$/.test(s.icon) ? 12 : 60));
  // a flyover or bridge along the same road is not a step of its own
  for (let i = 1; i < list.length - 1; i++) if (list[i].icon === 'straight' && list[i + 1].icon === 'straight' && list[i + 1].road === list[i - 1].road) list.splice(i--, 2);
  const joined = list.filter((s, i) => !i || s.icon !== 'straight' || s.road !== list[i - 1].road);
  joined.push({ icon: 'end', text: `Arrive at ${to.name}`, at: m, i: pts.length - 1 });
  joined.forEach((s, i) => s.len = (joined[i + 1]?.at ?? m) - s.at);
  const via = {}; joined.forEach(s => s.road && (via[s.road] = (via[s.road] || 0) + s.len));
  return { pts, cum, when, metres: m, secs: t, steps: joined, used, mode, via: Object.entries(via).sort((a, b) => b[1] - a[1]).slice(0, 2).map(v => v[0]), gapA: A.gap, gapB: B.gap };
}

export async function directions(a, b, mode) {
  const line = dist(a, b), ca = cityAt(a.lon, a.lat), cb = cityAt(b.lon, b.lat);
  if (line < 15) throw new Error('Start and destination are the same place.');
  if (mode === 'walk' && line > 40000) throw new Error('Walking directions work up to 40 km. Choose car or two-wheeler for this trip.');
  await Promise.all([ca && loadCity(ca), cb && loadCity(cb), !(ca && ca === cb) && loadAllRoads()]);
  await new Promise(r => setTimeout(r, 30));
  const A = snap(a, mode), B = snap(b, mode);
  if (!A || !B) throw new Error(`There is no mapped road near ${(A ? b : a).name}.`);
  const first = search(A, B, mode);
  if (!first) throw new Error('These two places are not connected by road.');
  const routes = [describe(first, mode, A, B, b)];
  if (routes[0].metres > 1500) {
    const other = search(A, B, mode, routes[0].used);
    if (other) {
      const r = describe(other, mode, A, B, b); let shared = 0;
      for (const l of other) if (routes[0].used.has(l.e)) { const N = netOf(l.e); shared += N.len[l.e - N.base] * Math.abs(l.b - l.a); }
      if (shared < r.metres * .75 && r.secs < routes[0].secs * 1.5) routes.push(r);
    }
  }
  return routes;
}

// Closest named street to a point, for dropped pins.
export function streetAt(p) {
  const k = cityAt(p.lon, p.lat); if (!k || !city[k]) return '';
  const s = snap(p, 'car'); if (!s || s.gap > 120) return '';
  return s.N.names[s.N.nm[s.e - s.N.base]] || '';
}
