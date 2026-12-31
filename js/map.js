// The dot-matrix map. Everything is rasterised into a small grid of class numbers, one per dot,
// and a shader draws each grid cell as a round dot. India only: nothing is drawn beyond its boundary.
import { mx, my, metresPerUnit, CITIES } from './geo.js';
import { drawIcon } from './icons.js';

export const Z = { min: 3.6, max: 17.6 };
const T = { sea: 0, land: 2, green: 3, water: 4, street: 5, tertiary: 6, secondary: 7, primary: 8, trunk: 9, motorway: 10, rail: 11, metro: 12, border: 13, alt: 14, route: 15, gap: 16 };
const BY_CLASS = [T.motorway, T.trunk, T.primary, T.secondary, T.tertiary, T.street];
const FROM = [4.9, 6.4, 7.9, 9.4, 11.2, 12.7]; // zoom at which each road class appears
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform vec2 res,org,gs;uniform float pitch,reveal,route,now,ripT;uniform vec3 bg,acc;uniform vec2 rip,mid;
uniform sampler2D grid,pal;
void main(){
  vec2 c=org+vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/pitch,id=floor(c);
  vec4 g=texture2D(grid,(id+.5)/gs);
  float k=floor(g.r*255.+.5),u=(k+.5)/32.;
  vec3 col=texture2D(pal,vec2(u,.25)).rgb;float r=texture2D(pal,vec2(u,.75)).r*.5;
  if(k==15.){ if(g.a>route){col=mix(bg,col,.35);r*=.6;} else r*=.84+.16*smoothstep(.0,.5,abs(fract(g.a*6.-now*.35)-.5)); }
  if(ripT<1.){ float d=distance(id,rip),w=exp(-pow((d-ripT*16.)/1.6,2.))*(1.-ripT); r=min(.5,r+w*.4); col=mix(col,acc,min(1.,w*1.6)); }
  if(reveal<1.) r*=smoothstep(0.,1.,(reveal*1.25-distance(id,mid)/length(gs))*7.);
  float a=clamp((r-distance(fract(c),vec2(.5)))*pitch+.5,0.,1.)*step(.02,r);
  gl_FragColor=vec4(mix(bg,col,a),1.);
}`;

export class DotMap {
  constructor(el, reduced) {
    this.el = el; this.reduced = reduced;
    this.dots = el.querySelector('#dots'); this.over = el.querySelector('#labels'); this.g = this.over.getContext('2d');
    this.cam = { x: mx(82.8), y: my(22.6), z: 4.6 };
    this.base = 6.4; this.layers = { roads: true, rail: false, water: true, borders: true, labels: true }; this.lang = 'en';
    this.states = []; this.rivers = []; this.lakes = []; this.rail = []; this.metro = []; this.nets = []; this.cities = {};
    this.towns = []; this.markers = []; this.routes = []; this.active = 0; this.pin = null; this.pois = []; this.areas = []; this.car = null;
    this.widths = new Map(); document.fonts?.addEventListener?.('loadingdone', () => { this.widths.clear(); this.dirty = true; });
    this.listeners = {}; this.revealT = reduced ? 1 : 0; this.routeT = 1; this.ripple = 1; this.dirty = true; this.pad = { l: 0, r: 0, t: 0, b: 0 };
    this.initGL(); this.theme(); this.resize(); this.bind();
    new ResizeObserver(() => this.resize()).observe(el);
    const loop = t => { this.frame(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
  on(k, f) { (this.listeners[k] ||= []).push(f); } emit(k, v) { this.listeners[k]?.forEach(f => f(v)); }

  // ---- setup ----
  initGL() {
    const gl = this.gl = this.dots.getContext('webgl', { antialias: false, alpha: false }); if (!gl) { this.g2 = this.dots.getContext('2d'); return; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['res', 'org', 'gs', 'pitch', 'reveal', 'route', 'now', 'ripT', 'bg', 'acc', 'rip', 'mid', 'grid', 'pal']) this.u[n] = gl.getUniformLocation(p, n);
    const tex = i => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    tex(0); tex(1); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.uniform1i(this.u.grid, 0); gl.uniform1i(this.u.pal, 1);
    this.dots.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; }); this.dots.addEventListener('webglcontextrestored', () => { this.initGL(); this.stale = this.dirty = true; });
  }
  theme() {
    const s = getComputedStyle(this.el), probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = n => { probe.fillStyle = '#000'; probe.fillStyle = s.getPropertyValue(n).trim(); probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    this.col = {}; for (const n of ['map', 'sea', 'land', 'land-far', 'green', 'street', 'road', 'ink', 'rail', 'metro', 'accent', 'alt', 'panel']) this.col[n] = rgb('--' + n);
    this.css = Object.fromEntries(Object.entries(this.col).map(([k, v]) => [k, `rgb(${v})`])); this.dirty = true;
  }
  resize() {
    const r = this.el.getBoundingClientRect(); this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = Math.min(2.5, devicePixelRatio || 1);
    for (const c of [this.dots, this.over]) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
    this.stale = this.dirty = true; this.emit('resize');
  }

  // ---- camera ----
  get dot() { return this.base * (this.w < 700 ? .78 : 1); }
  get scale() { return 256 * 2 ** this.cam.z; }
  get focus() { const p = this.pad; return [(p.l + this.w - p.r) / 2, (p.t + this.h - p.b) / 2]; }
  px(x, y) { const s = this.scale, f = this.focus; return [(x - this.cam.x) * s + f[0], (y - this.cam.y) * s + f[1]]; }
  world(px, py) { const s = this.scale, f = this.focus; return [this.cam.x + (px - f[0]) / s, this.cam.y + (py - f[1]) / s]; }
  setPad(p) { const o = this.pad; if (['l', 'r', 't', 'b'].every(k => o[k] === p[k])) return; const f0 = this.focus; this.pad = p; const f1 = this.focus; if (!this.anim) { this.cam.x += (f1[0] - f0[0]) / this.scale; this.cam.y += (f1[1] - f0[1]) / this.scale; } this.dirty = true; }
  clamp() { // keep the view on India
    const c = this.cam; c.z = Math.max(this.minZ ?? Z.min, Math.min(Z.max, c.z)); c.x = Math.max(mx(67.5), Math.min(mx(98), c.x)); c.y = Math.max(my(37.6), Math.min(my(6.2), c.y));
  }
  moved() { this.clamp(); this.dirty = true; this.emit('move'); }
  zoomAt(z, px, py) { const a = this.world(px, py); this.cam.z = z; this.clamp(); const b = this.world(px, py); this.cam.x += a[0] - b[0]; this.cam.y += a[1] - b[1]; this.moved(); }
  fly(to, ms = 900) {
    this.vel = null; const a = { ...this.cam }, b = { x: to.x ?? a.x, y: to.y ?? a.y, z: Math.max(this.minZ ?? Z.min, Math.min(Z.max, to.z ?? a.z)) };
    if (this.reduced || !ms) { Object.assign(this.cam, b); this.anim = null; return this.moved(); }
    const d = Math.hypot(b.x - a.x, b.y - a.y) * 256, top = Math.min(a.z, b.z, d > 0 ? Math.log2(this.w / Math.max(d, 1e-9)) : 99);
    this.anim = { a, b, top, t0: performance.now(), ms: ms + Math.min(1100, 160 * Math.max(0, Math.min(a.z, b.z) - top)) };
  }
  fit([x0, y0, x1, y1], ms, max = 16) { const p = this.pad, w = Math.max(60, this.w - p.l - p.r - 90), h = Math.max(60, this.h - p.t - p.b - 90); this.fly({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: Math.min(max, Math.log2(Math.min(w / Math.max(x1 - x0, 1e-9), h / Math.max(y1 - y0, 1e-9)) / 256)) }, ms); }
  fitIndia(ms) { const b = [mx(68), my(37.2), mx(97.5), my(6.6)], p = this.pad, w = this.w - p.l - p.r - 24, h = this.h - p.t - p.b - 24; const z = Math.log2(Math.min(w / (b[2] - b[0]), h / (b[3] - b[1])) / 256); this.minZ = Math.max(2.6, z - .25); this.fly({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, z }, ms); }

  bind() {
    const el = this.over, P = new Map(); let down = null, pinch = null, last = 0;
    const at = e => { const r = this.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); this.anim = this.vel = null; if (P.size === 1) down = { p: at(e), t: e.timeStamp, moved: false, trail: [] }; else { pinch = this.pinchOf(P); if (down) down.moved = true; } this.emit('grab'); });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) { const h = this.hit(at(e)); el.style.cursor = h ? 'pointer' : 'grab'; return; }
      const p = at(e), q = P.get(e.pointerId); P.set(e.pointerId, p);
      if (P.size === 2 && pinch) { const n = this.pinchOf(P); this.cam.x -= (n.c[0] - pinch.c[0]) / this.scale; this.cam.y -= (n.c[1] - pinch.c[1]) / this.scale; this.zoomAt(this.cam.z + Math.log2(n.d / pinch.d), ...n.c); pinch = n; return; }
      if (down && !down.moved && Math.hypot(p[0] - down.p[0], p[1] - down.p[1]) < 6) return;
      if (down) { down.moved = true; down.trail.push([e.timeStamp, ...p]); if (down.trail.length > 6) down.trail.shift(); }
      el.style.cursor = 'grabbing'; this.cam.x -= (p[0] - q[0]) / this.scale; this.cam.y -= (p[1] - q[1]) / this.scale; this.moved();
    });
    const up = e => {
      if (!P.delete(e.pointerId)) return; el.style.cursor = 'grab'; if (P.size < 2) pinch = null; if (P.size || !down) return;
      const d = down; down = null; if (e.type === 'pointercancel') return;
      if (!d.moved) { const now = e.timeStamp; if (now - last < 300) { last = 0; clearTimeout(this.tap); this.fly({ ...this.toward(at(e), 1), z: this.cam.z + 1 }, 260); } else { last = now; const p = at(e); this.tap = setTimeout(() => this.emit('tap', { at: p, hit: this.hit(p), world: this.world(...p) }), 220); } return; }
      const a = d.trail[0], b = d.trail[d.trail.length - 1]; if (!this.reduced && a && b[0] - a[0] > 8 && e.timeStamp - b[0] < 60) this.vel = [(b[1] - a[1]) / (b[0] - a[0]), (b[2] - a[2]) / (b[0] - a[0])];
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); this.anim = this.vel = null; this.emit('grab'); this.zoomAt(this.cam.z - Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .012 : .0022))), ...at(e)); }, { passive: false });
    el.addEventListener('keydown', e => { const k = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[e.key]; if (k) { this.fly({ x: this.cam.x + k[0] / this.scale, y: this.cam.y + k[1] / this.scale }, 180); e.preventDefault(); } if (e.key === '+' || e.key === '=') this.fly({ z: this.cam.z + .7 }, 200); if (e.key === '-') this.fly({ z: this.cam.z - .7 }, 200); });
  }
  toward([px, py], dz) { const w = this.world(px, py), k = 1 - 2 ** -dz; return { x: this.cam.x + (w[0] - this.cam.x) * k, y: this.cam.y + (w[1] - this.cam.y) * k }; }
  pinchOf(P) { const [a, b] = [...P.values()]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])) }; }
  hit([x, y]) { let best = null, bd = 1e9; for (const h of this.hits || []) { const d = Math.max(Math.abs(x - h.x) - h.w, 0) + Math.max(Math.abs(y - h.y) - h.h, 0); if (d < 6 && d < bd) { bd = d; best = h; } } return best?.item; }

  // ---- frame ----
  frame(t) {
    if (document.hidden) return; const dt = Math.min(50, t - (this.t || t)); this.t = t;
    if (this.anim) { const n = this.anim, k = Math.min(1, (performance.now() - n.t0) / n.ms), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, dip = Math.max(0, Math.min(n.a.z, n.b.z) - n.top); this.cam.z = lerp(n.a.z, n.b.z, e) - dip * Math.sin(Math.PI * e) ** 1; const w = dip > .5 ? 1 / (1 + Math.exp(-11 * (e - .5))) : e, w0 = dip > .5 ? 1 / (1 + Math.exp(5.5)) : 0, f = (w - w0) / (1 - 2 * w0); this.cam.x = n.a.x + (n.b.x - n.a.x) * f; this.cam.y = n.a.y + (n.b.y - n.a.y) * f; if (k === 1) this.anim = null; this.moved(); }
    if (this.vel) { this.cam.x -= this.vel[0] * dt / this.scale; this.cam.y -= this.vel[1] * dt / this.scale; const f = .994 ** dt; this.vel[0] *= f; this.vel[1] *= f; if (Math.hypot(...this.vel) < .02) this.vel = null; this.moved(); }
    let live = false;
    if (this.revealT < 1 && this.states.length) { this.revealT = Math.min(1, this.revealT + dt / 1500); live = true; }
    if (this.routeT < 1) { this.routeT = this.reduced ? 1 : Math.min(1, this.routeT + dt / 1300); live = true; }
    if (this.ripple < 1) { this.ripple = this.reduced ? 1 : Math.min(1, this.ripple + dt / 1100); live = true; }
    if (this.routes.length && !this.reduced) live = true;
    if (!this.dirty && !live) return;
    const moved = this.dirty; this.dirty = false; this.paint(t); if (moved || this.car) this.drawLabels();
  }
  redraw() { this.stale = this.dirty = true; }

  paint(t) {
    // The dots are fixed to the ground. When zooming, they grow until the grid doubles in resolution.
    const z = this.cam.z, lv = Math.round(z), pitch = this.dot * 2 ** (z - lv), cell = this.dot / (256 * 2 ** lv), [wx, wy] = this.world(0, 0), ox = wx / cell, oy = wy / cell, nx = Math.ceil(this.w / pitch) + 2, ny = Math.ceil(this.h / pitch) + 2, R = this.R;
    if (this.stale || !R || R.cell !== cell || ox < R.x || oy < R.y || ox + nx > R.x + R.w || oy + ny > R.y + R.h) { // sized for the smallest pitch at this level, so zooming within a level reuses the grid
      const W = Math.ceil(this.w / this.dot * 1.4143) + 30, H = Math.ceil(this.h / this.dot * 1.4143) + 30; this.raster(Math.floor(ox + this.w / pitch / 2 - W / 2), Math.floor(oy + this.h / pitch / 2 - H / 2), W, H, cell);
    }
    const r = this.R, near = (z - 6) / 5, C = this.col, mix = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k)));
    const land = mix(C['land-far'], C.land, near), style = [];
    style[T.sea] = [C.sea, .17]; style[T.land] = [land, lerp(.66, .27, near)]; style[T.green] = [C.green, .5]; style[T.water] = [C.sea, .17]; style[T.border] = [mix(land, C.rail, near), lerp(.36, .5, (z - 5) / 4)];
    style[T.street] = [C.street, lerp(.46, .74, (z - 13) / 2)]; style[T.tertiary] = [C.road, lerp(.55, .8, (z - 12) / 2)]; style[T.secondary] = [C.road, lerp(.55, .86, (z - 9.4) / 3)]; style[T.primary] = [C.ink, lerp(.5, .9, (z - 8) / 3)]; style[T.trunk] = [C.ink, lerp(.6, .96, (z - 6.4) / 3)]; style[T.motorway] = [C.ink, lerp(.8, 1, (z - 5) / 3)];
    style[T.rail] = [C.rail, .55]; style[T.metro] = [C.metro, .74]; style[T.alt] = [C.alt, .9]; style[T.route] = [C.accent, 1]; style[T.gap] = [C.accent, .6];
    const gl = this.gl, k = this.dpr;
    if (!gl) return this.paint2d(r, ox, oy, pitch, style);
    const pal = new Uint8Array(32 * 2 * 3); style.forEach((s, i) => { pal.set(s[0], i * 3); pal[96 + i * 3] = s[1] * 255; });
    gl.viewport(0, 0, this.dots.width, this.dots.height); gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 32, 2, 0, gl.RGB, gl.UNSIGNED_BYTE, pal);
    if (r.fresh) { gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, r.w, r.h, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, r.data); r.fresh = false; }
    const U = this.u, pin = this.pin || this.cam, f = c => c.map(v => v / 255);
    gl.uniform2f(U.res, this.dots.width, this.dots.height); gl.uniform2f(U.org, ox - r.x, oy - r.y); gl.uniform2f(U.gs, r.w, r.h); gl.uniform1f(U.pitch, pitch * k);
    gl.uniform1f(U.reveal, this.revealT); gl.uniform1f(U.route, this.routeT); gl.uniform1f(U.now, this.reduced ? 0 : t / 1000 % 1000); gl.uniform1f(U.ripT, this.ripple); gl.uniform3fv(U.bg, f(C.map)); gl.uniform3fv(U.acc, f(C.accent));
    gl.uniform2f(U.rip, pin.x / cell - r.x - .5, pin.y / cell - r.y - .5); gl.uniform2f(U.mid, mx(80) / cell - r.x, my(22) / cell - r.y); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  paint2d(r, ox, oy, pitch, style) { // same picture without WebGL
    const g = this.g2 ||= this.dots.getContext('2d'); if (!g) return; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = this.css.map; g.fillRect(0, 0, this.w, this.h);
    style.forEach((s, c) => { g.fillStyle = `rgb(${s[0]})`; g.beginPath(); const q = s[1] * pitch / 2; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (r.data[(y * r.w + x) * 2] === c) { const a = (x + r.x + .5 - ox) * pitch, b = (y + r.y + .5 - oy) * pitch; if (a > -9 && b > -9 && a < this.w + 9 && b < this.h + 9) { g.moveTo(a + q, b); g.arc(a, b, q, 0, 7); } } g.fill(); });
  }

  // ---- rasteriser ----
  raster(X, Y, W, H, cell) {
    const d = new Uint8Array(W * H * 2), st = new Uint8Array(W * H), k = 1 / cell, z = this.cam.z, L = this.layers, box = [X * cell, Y * cell, (X + W) * cell, (Y + H) * cell], see = b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1];
    const fill = (poly, put) => {
      const y0 = Math.max(0, Math.floor(poly.box[1] * k - Y)), y1 = Math.min(H - 1, Math.floor(poly.box[3] * k - Y)); if (y1 < y0) return; const rows = Array.from({ length: y1 - y0 + 1 }, () => []);
      for (const q of poly.rings) for (let i = 0, n = q.length / 2, j = n - 1; i < n; j = i++) {
        let ay = q[2 * j + 1] * k - Y - .5, by = q[2 * i + 1] * k - Y - .5; if (ay === by) continue; let ax = q[2 * j] * k - X - .5, bx = q[2 * i] * k - X - .5; if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
        const s = Math.max(y0, Math.ceil(ay)), e = Math.min(y1, Math.ceil(by) - 1), m = (bx - ax) / (by - ay); for (let y = s; y <= e; y++) rows[y - y0].push(ax + (y - ay) * m);
      }
      rows.forEach((r, i) => { r.sort((a, b) => a - b); for (let j = 0; j + 1 < r.length; j += 2) { const a = Math.max(0, Math.ceil(r[j])), b = Math.min(W - 1, Math.floor(r[j + 1])), o = (i + y0) * W; for (let x = a; x <= b; x++) put(o + x); } });
    };
    this.states.forEach((s, i) => s.poly.forEach(p => see(p.box) && fill(p, o => { st[o] = i + 1; d[2 * o] = T.land; })));
    const inCity = z >= 9.5 ? Object.values(this.cities).filter(c => c.water && see(c.rect)) : [];
    if (L.borders) for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const o = y * W + x, a = st[o]; if (a && ((st[o + 1] && st[o + 1] !== a) || (st[o + W] && st[o + W] !== a))) d[2 * o] = T.border; }
    // Lines only light dots that are inside India, except inside city boxes, where bridges cross water.
    let mask = true;
    const seg = (x0, y0, x1, y1, c, dash, prog, wide) => {
      x0 = x0 * k - X; x1 = x1 * k - X; y0 = y0 * k - Y; y1 = y1 * k - Y; let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
      for (const [p, q] of [[-dx, x0], [dx, W - 1.01 - x0], [-dy, y0], [dy, H - 1.01 - y0]]) { if (p === 0) { if (q < 0) return; } else { const r = q / p; if (p < 0) { if (r > t1) return; if (r > t0) t0 = r; } else { if (r < t0) return; if (r < t1) t1 = r; } } }
      const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * (t1 - t0)) || 1;
      for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n, x = x0 + dx * t | 0, y = y0 + dy * t | 0, o = y * W + x; if (dash && (x + y) % 2) continue; if (mask && !st[o]) continue; d[2 * o] = c; if (prog) { const a = Math.round((prog[0] + (prog[1] - prog[0]) * t) * 254); d[2 * o + 1] = a; if (wide) for (const w of [o + 1, o + W, o + W + 1]) { d[2 * w] = c; d[2 * w + 1] = a; } } }
    };
    const line = (q, c, dash) => { for (let i = 2; i < q.length; i += 2) seg(q[i - 2], q[i - 1], q[i], q[i + 1], c, dash); };
    if (L.water) { if (z > 5.4) for (const r of this.rivers) if (see(r.box)) line(r.q, T.water); for (const p of this.lakes) if (see(p.box)) fill(p, o => { if (st[o]) d[2 * o] = T.water; }); }
    for (const c of inCity) {
      const a = Math.max(0, Math.floor(c.rect[0] * k - X)), b = Math.min(W - 1, Math.floor(c.rect[2] * k - X)), e = Math.max(0, Math.floor(c.rect[1] * k - Y)), f = Math.min(H - 1, Math.floor(c.rect[3] * k - Y));
      for (let y = e; y <= f; y++) for (let x = a; x <= b; x++) { st[y * W + x] ||= 255; d[2 * (y * W + x)] = T.land; }
      if (z > 11) for (const p of c.green) if (see(p.box)) fill(p, o => { d[2 * o] = T.green; });
      if (L.water) for (const p of c.water) if (see(p.box)) fill(p, o => { d[2 * o] = T.water; });
    }
    if (L.roads) {
      const nat = this.nets.filter(n => !n.city), cty = this.nets.filter(n => n.city && inCity.includes(this.cities[n.id])), half = cell * .6;
      for (let c = 5; c >= 0; c--) if (z >= FROM[c]) for (const N of c > 3 ? cty : [...nat, ...cty]) {
        if (!N.city && !N.has[c]) continue; const code = BY_CLASS[c], B = N.box, F = N.fl, P = N.pts;
        for (const e of N.by[c]) { const b = e * 4; if (B[b] > box[2] || B[b + 2] < box[0] || B[b + 1] > box[3] || B[b + 3] < box[1] || (F[e] & 8 && z < 13)) continue;
          const s = N.off[e], n = N.off[e + 1]; if (B[b + 2] - B[b] < half && B[b + 3] - B[b + 1] < half) { seg(P[2 * s], P[2 * s + 1], P[2 * s], P[2 * s + 1], code); continue; }
          for (let i = s + 1; i < n; i++) seg(P[2 * i - 2], P[2 * i - 1], P[2 * i], P[2 * i + 1], code); }
      }
    }
    if (L.rail) { if (z > 5.8) for (const r of this.rail) if (see(r.box)) line(r.q, T.rail, true); if (z > 9) for (const r of this.metro) if (see(r.box)) line(r.q, T.metro); }
    mask = false;
    const path = (r, c, wide) => { const p = r.pts, m = r.metres || 1; for (let i = 1; i < p.length; i++) seg(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], c, false, [r.cum[i - 1] / m, r.cum[i] / m], wide); };
    this.routes.forEach((r, i) => i !== this.active && path(r, T.alt)); const r = this.routes[this.active];
    if (r) { for (const [a, b] of r.gaps || []) seg(...a, ...b, T.gap, true); path(r, T.route, pitchWide(this.base)); }
    this.R = { x: X, y: Y, w: W, h: H, cell, data: d, st, fresh: true }; this.stale = false;
  }
  stateAt(x, y) { const R = this.R; if (!R) return null; const c = Math.floor(x / R.cell) - R.x, r = Math.floor(y / R.cell) - R.y; if (c < 0 || r < 0 || c >= R.w || r >= R.h) return null; const s = R.st[r * R.w + c]; return s && s < 255 ? this.states[s - 1].name : null; }
  stateOf(x, y) { for (const s of this.states) for (const p of s.poly) { if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) continue; let h = false; for (const q of p.rings) for (let i = 0, n = q.length / 2, j = n - 1; i < n; j = i++) if ((q[2 * i + 1] > y) !== (q[2 * j + 1] > y) && x < (q[2 * j] - q[2 * i]) * (y - q[2 * i + 1]) / (q[2 * j + 1] - q[2 * i + 1]) + q[2 * i]) h = !h; if (h) return s.name; } return null; }

  // ---- labels and markers ----
  drawLabels() {
    const g = this.g, z = this.cam.z, C = this.css, boxes = []; this.hits = []; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    if (this.revealT < .55) { this.dirty = true; return; }
    const face = "'Familjen Grotesk','Noto Sans Devanagari',system-ui,sans-serif", free = (x, y, w, h) => !boxes.some(b => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < b[3] + h), take = (x, y, w, h) => boxes.push([x, y, w, h]), on = (x, y, m = 20) => x > -m && y > -m && x < this.w + m && y < this.h + m;
    const text = (s, x, y, size, wt, col, al = 'left') => { g.font = `${wt} ${size}px ${face}`; g.textAlign = al; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.map; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
    const wide = (s, size, wt) => { const k = s + size + wt; let w = this.widths.get(k); if (w === undefined) { g.font = `${wt} ${size}px ${face}`; this.widths.set(k, w = g.measureText(s).width); } return w; };
    const disc = (x, y, r, bg) => { g.beginPath(); g.arc(x, y, r + 2, 0, 7); g.fillStyle = C.map; g.fill(); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = bg; g.fill(); };
    const pins = []; if (this.pin) pins.push({ ...this.pin, icon: 'pin' });
    for (const m of this.markers) pins.push(m);
    for (const m of pins) { const [x, y] = this.px(m.x, m.y); if (on(x, y)) take(x, y - (m.icon === 'pin' ? 14 : 0), 18, 20); }
    if (this.car) { const [x, y] = this.px(this.car.x, this.car.y); take(x, y, 20, 20); }
    // chosen category, then general places
    for (const [i, p] of this.pois.entries()) {
      const [x, y] = this.px(p.x ??= mx(p.lon), p.y ??= my(p.lat)); if (!on(x, y)) continue; const r = p.hot ? 12 : 10;
      if (!free(x, y, r - 1, r - 1)) { if (p.hot) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fillStyle = C.accent; g.fill(); } continue; }
      take(x, y, r, r); disc(x, y, r, p.hot ? C.accent : C.ink); drawIcon(g, p.cat, x, y, r * 1.25, p.hot ? '#000' : C.map); this.hits.push({ x, y, w: r, h: r, item: p });
      if (z > (p.hot ? 13 : 15) || (p.hot && i < 12)) { const s = p.name.length > 26 ? p.name.slice(0, 25) + '…' : p.name, w = wide(s, 13, 500); if (free(x + r + 6 + w / 2, y, w / 2, 8)) { text(s, x + r + 6, y, 13, 500, C.ink); take(x + r + 6 + w / 2, y, w / 2, 8); this.hits.push({ x: x + r + 6 + w / 2, y, w: w / 2, h: 8, item: p }); } }
    }
    if (this.layers.labels) {
      const hi = this.lang === 'hi', max = z < 5 ? 14 : z < 7 ? 34 : 60; let n = 0;
      if (z < 13.4) for (const t of this.towns) {
        if (n >= max) break; if (z < t.min) continue; const [x, y] = this.px(t.x, t.y); if (!on(x, y, 60)) continue; const big = t.min < 5.2, size = big ? 15 : t.min < 7 ? 14 : 13, s = (hi && t.hi) || t.name, w = wide(s, size, big ? 700 : 500);
        const spot = [[x + 9, 'left', x + 9 + w / 2], [x - 9, 'right', x - 9 - w / 2]].find(o => free(o[2], y, w / 2 + 3, size / 2 + 2)); if (!spot || !free(x, y, 4, 4)) { if (t.city && free(x, y, 1, 1)) { take(x, y, 5, 5); g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fillStyle = C.map; g.fill(); g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fillStyle = C.accent; g.fill(); this.hits.push({ x, y, w: 8, h: 8, item: t }); } continue; }
        take(spot[2], y, w / 2 + 3, size / 2 + 2); take(x, y, 4, 4); n++; g.beginPath(); g.arc(x, y, t.city ? 6.5 : 4.5, 0, 7); g.fillStyle = C.map; g.fill(); g.beginPath(); g.arc(x, y, t.city ? 4.5 : 2.6, 0, 7); g.fillStyle = t.city ? C.accent : C.ink; g.fill();
        text(s, spot[0], y, size, big ? 700 : 500, C.ink, spot[1]); this.hits.push({ x: spot[2], y, w: w / 2 + 6, h: 9, item: t });
      }
      if (z >= 11.5) { n = 0; for (const a of this.areas) { if (n > 26) break; if (z < (a.r > 1 ? 11.5 : 13)) continue; const [x, y] = this.px(a.x ??= mx(a.lon), a.y ??= my(a.lat)); if (!on(x, y)) continue; const w = wide(a.name, 14, 700); if (!free(x, y, w / 2 + 8, 11)) continue; take(x, y, w / 2 + 8, 11); text(a.name, x, y, 14, 700, C.ink, 'center'); this.hits.push({ x, y, w: w / 2, h: 9, item: a }); n++; } }
      if (this.layers.roads) this.roadLabels(text, wide, free, take, on);
    }
    for (const m of pins) { const [x, y] = this.px(m.x, m.y); if (!on(x, y, 40)) continue; if (m.icon === 'pin') { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = C.ink; g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 16); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); disc(x, y - 26, 15, C.accent); drawIcon(g, m.cat || 'pin', x, y - 26, 18, '#000'); } else { disc(x, y, 12, m.icon === 'start' ? C.ink : C.accent); drawIcon(g, m.icon, x, y, 15, m.icon === 'start' ? C.map : '#000'); this.hits.push({ x, y, w: 12, h: 12, item: m.item }); } }
    if (this.car) { const [x, y] = this.px(this.car.x, this.car.y), a = this.car.a; disc(x, y, 17, C.ink); g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -10); g.lineTo(7.5, 8); g.lineTo(0, 4); g.lineTo(-7.5, 8); g.closePath(); g.fillStyle = C.accent; g.fill(); g.restore(); }
  }
  roadLabels(text, wide, free, take, on) {
    const z = this.cam.z, g = this.g, C = this.css; if (z < 7.2) return; const [x0, y0] = this.world(0, 0), [x1, y1] = this.world(this.w, this.h), seen = []; let n = 0;
    const street = z >= 13.8; for (const N of this.nets) {
      if (street ? !N.city : N.id !== 'major') continue; if (N.city && !(N.box && this.cities[N.id])) continue;
      for (let c = 0; c <= (street ? (z > 15 ? 5 : z > 14.4 ? 4 : 3) : 1); c++) for (const e of N.by[c]) {
        const b = e * 4, B = N.box; if (n > (street ? 40 : 16)) return; if (B[b] > x1 || B[b + 2] < x0 || B[b + 1] > y1 || B[b + 3] < y0) continue; const name = N.names[N.nm[e]]; if (!name || !/[a-z\u0900-\u097f]/i.test(name)) continue;
        const s = N.off[e], m = N.off[e + 1], q = (s + m) >> 1, P = N.pts, [x, y] = this.px((P[2 * q] + P[2 * q - 2]) / 2, (P[2 * q + 1] + P[2 * q - 1]) / 2); if (!on(x, y, -20)) continue; if (seen.some(k => k[0] === name && Math.hypot(k[1] - x, k[2] - y) < (street ? 260 : 330))) continue;
        if (/^(NH|NE|SH) /.test(name)) { const w = wide(name, 13, 600) / 2 + 6; if (!free(x, y, w + 8, 14)) continue; take(x, y, w, 11); seen.push([name, x, y]); n++; g.beginPath(); g.roundRect(x - w - 2, y - 12, 2 * w + 4, 24, 12); g.fillStyle = C.map; g.fill(); g.beginPath(); g.roundRect(x - w, y - 10, 2 * w, 20, 10); g.fillStyle = C.ink; g.fill(); g.font = "600 13px 'Familjen Grotesk',system-ui,sans-serif"; g.textAlign = 'center'; g.fillStyle = C.map; g.fillText(name, x, y + 1); continue; }
        if (!street) continue; const len = (Math.hypot(B[b + 2] - B[b], B[b + 3] - B[b + 1])) * this.scale, w = wide(name, 13, 500); if (len < w * .7) continue;
        let a = Math.atan2(P[2 * q + 1] - P[2 * q - 1], P[2 * q] - P[2 * q - 2]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; const hw = Math.abs(Math.cos(a)) * w / 2 + 8, hh = Math.abs(Math.sin(a)) * w / 2 + 8; if (!free(x, y, hw, hh)) continue;
        take(x, y, hw, hh); seen.push([name, x, y]); n++; g.save(); g.translate(x, y); g.rotate(a); text(name, 0, 0, 13, 500, C.ink, 'center'); g.restore();
      }
    }
  }
  metresPerDot() { return this.dot / 256 / 2 ** Math.round(this.cam.z) * metresPerUnit(this.cam.y); }
  addNet(N, isCity) { // index edges by class once, so each frame only touches visible classes
    N.city = isCity; N.by = [[], [], [], [], [], []]; for (let e = 0; e < N.n; e++) N.by[N.fl[e] & 7].push(e); N.by = N.by.map(l => Uint32Array.from(l)); N.has = N.by.map(l => l.length > 0); this.nets.push(N); this.redraw();
  }
}
const pitchWide = base => base < 9;
