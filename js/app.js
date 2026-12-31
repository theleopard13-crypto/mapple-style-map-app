// Interface: search, places, directions, layers, saved places.
import { mx, my, lonOf, latOf, dist, esc, km, mins, digipin, fromDigipin, STATES, CITIES, cityAt } from './geo.js';
import { ic, DOTS } from './icons.js';
import { getJSON, readPolys, readLines, loadRoads, loadAllRoads, loadCity, loadPois, city, pois, net } from './data.js';
import { DotMap, Z } from './map.js';
import { directions, streetAt } from './router.js';

const $ = id => document.getElementById(id), body = $('body'), q = $('q'), sheet = $('sheet');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(max-width: 760px)');
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('bindu.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('bindu.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const CATS = { fuel: 'Fuel', food: 'Food', hotel: 'Hotels', hospital: 'Hospitals', atm: 'ATMs', pharmacy: 'Pharmacy', transit: 'Transit', ev: 'EV charging', sight: 'Sights', cafe: 'Cafes', worship: 'Worship', park: 'Parks', mall: 'Malls', cinema: 'Cinemas', police: 'Police', college: 'Colleges' };
const ONE = { fuel: 'Fuel station', food: 'Restaurant', hotel: 'Hotel', hospital: 'Hospital', atm: 'Bank or ATM', pharmacy: 'Pharmacy', transit: 'Station', ev: 'EV charging', sight: 'Sight', cafe: 'Cafe', worship: 'Place of worship', park: 'Park', mall: 'Shopping mall', cinema: 'Cinema', police: 'Police station', college: 'College' };

const map = new DotMap($('map'), reduced);
const S = { view: 'home', back: [], place: null, from: null, to: null, field: null, mode: mem.get('mode', 'car'), routes: [], cat: null, more: false, saved: mem.get('saved', []), recent: mem.get('recent', []) };
Object.assign(map.layers, mem.get('layers', {})); map.lang = mem.get('lang', 'en'); map.base = mem.get('base', 6.4);

$('lead').innerHTML = ic('search'); $('clear').innerHTML = ic('close'); $('go').innerHTML = ic('route'); $('layers').innerHTML = ic('layers'); $('locate').innerHTML = ic('locate'); $('zin').innerHTML = ic('plus'); $('zout').innerHTML = ic('minus');

let toastT; const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); };
const busy = (s, on = true) => { $('load').classList.toggle('done', !on); if (on) $('load').lastElementChild.textContent = s; };

// ---- places ----
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').trim();
const here = () => { const [x, y] = [map.cam.x, map.cam.y]; return { lon: lonOf(x), lat: latOf(y) }; };
const nearTown = (p, big) => { let b = null, bd = 1e9; for (const t of towns) { if (big && t.min > 7.5) continue; const d = (t.lon - p.lon) ** 2 + (t.lat - p.lat) ** 2; if (d < bd) { bd = d; b = t; } } return b; };
const sub = p => p.kind === 'town' ? `${p.big ? 'City' : 'Town'} in ${STATES[p.st] || 'India'}` : p.kind === 'village' ? `Village near ${nearTown(p)?.name}, ${STATES[p.st] || 'India'}` : p.kind === 'state' ? 'State or union territory' : p.kind === 'area' ? `Neighbourhood in ${CITIES[p.city][0]}` : p.kind === 'street' ? `Street in ${CITIES[p.city][0]}` : p.kind === 'poi' ? [ONE[p.cat], p.addr || (CITIES[p.city]?.[0] ?? p.city)].filter(Boolean).join(', ') : p.sub || '';
const iconOf = p => p.kind === 'poi' ? p.cat : p.kind === 'state' ? 'area' : ({ town: 'town', village: 'village', area: 'area', street: 'street' }[p.kind] || 'pin');
const slim = p => ({ kind: p.kind, name: p.name, hi: p.hi, st: p.st, big: p.big, lon: p.lon, lat: p.lat, cat: p.cat, city: p.city, addr: p.addr, sub: p.sub });
const zoomFor = p => ({ town: p.big ? 11.6 : 12.4, village: 13, state: 6.6, area: 14.3, street: 15.2 }[p.kind] || 15.6);

let towns = [], landmarks = [], states = [], roads = [];
const loadStreets = () => getJSON('data/streets.json').then(l => { roads = roads.length ? roads : l.map(([name, lon, lat, c, len]) => ({ kind: 'street', name, lon, lat, city: c, len, n: norm(name) })); }).catch(() => {});
const METRO = new Set(Object.values(CITIES).map(c => c[0]));
const CAPITAL = new Set('Srinagar,Guwahati,Bhopal,Nagpur,Patna,Thiruvananthapuram,Bhubaneshwar,Chandigarh,Leh,Port Blair,Sri Vijaya Puram,Panaji,Raipur,Ranchi,Dehradun,Shimla,Visakhapatnam,Kochi,Indore,Surat,Jodhpur,Varanasi,Imphal,Itanagar,Aizawl,Kohima,Agartala,Shillong,Gangtok,Amritsar,Coimbatore'.split(','));
const HILL = new Set('Manali HP,Shimla HP,Dharamshala HP,Mussoorie UK,Nainital UK,Rishikesh UK,Haridwar UK,Pushkar RJ,Mount Abu RJ,Udaipur RJ,Jaisalmer RJ,Munnar KL,Alappuzha KL,Udhagamandalam TN,Kodaikanal TN,Darjeeling WB,Hampi KA,Leh LA,Khajuraho MP,Bodh Gaya BR,Puri OD,Ayodhya UP,Mathura UP,Vrindavan UP,Tirupati AP,Shirdi MH,Lonavala MH,Mahabaleshwar MH'.split(','));
async function boot() {
  busy('Loading India');
  const [ind, tw] = await Promise.all([getJSON('data/india.json'), getJSON('data/towns.json')]);
  map.states = ind.states.map(s => ({ name: s.name, poly: readPolys(s.poly) }));
  map.rivers = readLines(ind.rivers); map.lakes = readPolys(ind.lakes); map.rail = readLines(ind.rail); map.metro = readLines(ind.metro);
  states = ind.states.map(s => ({ kind: 'state', name: s.name, lon: s.at[0], lat: s.at[1], n: norm(s.name) }));
  for (const [name, hi, st, lon, lat, pop, cls, alt] of tw) {
    if (/metropolitan|district|division/i.test(name)) continue;
    const p = cls === 2 ? pop : Math.min(pop, 150000), hub = METRO.has(name) && cls === 2 && cityAt(lon, lat);
    towns.push({ kind: 'town', name, hi, st, lon, lat, x: mx(lon), y: my(lat), pop: p, big: cls === 2, city: !!hub, min: hub ? 0 : CAPITAL.has(name) && cls === 2 ? 4.4 : p > 1e6 ? 5.6 : p > 3e5 ? 6.6 : cls === 2 ? 7.4 : p > 5e4 ? 8.6 : 9.6, n: norm(name), alt: norm(alt || '') });
  }
  towns.sort((a, b) => a.min - b.min || b.pop - a.pop); map.towns = towns; map.cities = city;
  map.redraw(); busy('Loading highways'); render();
  await loadRoads('major').then(n => map.addNet(n, false)).catch(() => toast('Highways did not load. Reload the page to try again.')); busy('', false);
  getJSON('data/landmarks.json').then(l => landmarks = l.map(([name, lon, lat, cat, c]) => ({ kind: 'poi', cat, name, lon, lat, city: c, n: norm(name) }))).catch(() => {});
  need();
}
// Load detail as the view needs it
const added = new Set(); let needT;
const attach = async (k, isCity) => { const n = isCity ? (await loadCity(k)).net : await loadRoads(k); if (!added.has(k)) { added.add(k); if (k !== 'major') map.addNet(n, isCity); } };
const need = () => { clearTimeout(needT); needT = setTimeout(async () => {
  const z = map.cam.z, p = here(), jobs = [];
  if (z > 7.3 && !added.has('minor')) jobs.push(attach('minor')); if (z > 8.6 && !added.has('secondary')) jobs.push(attach('secondary'));
  const c = z > 9.6 && cityAt(p.lon, p.lat, z > 12 ? .02 : .12);
  if (c && !added.has(c)) jobs.push(attach(c, true)); if (c && z > 10.5 && !pois[c]) jobs.push(loadPois(c));
  if (jobs.length) { busy(c && !added.has(c) ? `Loading streets of ${CITIES[c][0]}` : 'Loading roads'); await Promise.all(jobs).catch(() => toast('Some map detail did not load. Move the map to try again.')); busy('', false); }
  showPois();
}, 180); };
function showPois() {
  const p = here(), c = cityAt(p.lon, p.lat, .05), d = c && pois[c]; map.areas = d ? d.areas : [];
  if (S.cat && S.catList) map.pois = S.catList; else map.pois = d && map.cam.z > 14.4 && !S.routes.length ? (d.mix ||= [...d.list].filter(x => 'sight transit mall hospital college park cinema hotel worship'.includes(x.cat)).sort((a, b) => 'sight transit mall hospital college park cinema hotel worship'.indexOf(a.cat) - 'sight transit mall hospital college park cinema hotel worship'.indexOf(b.cat))) : [];
  map.dirty = true;
}

// ---- search ----
const villages = {};
const fetchVillages = c => villages[c] ||= getJSON(`data/villages/${/[a-z]/.test(c) ? c : 'other'}.json`).then(l => l.map(s => { const [name, st, x, y] = s.split(';'); return { kind: 'village', name, st, lon: x / 1e3, lat: y / 1e3, n: norm(name) }; })).catch(() => { delete villages[c]; return []; });
const score = (n, s) => n === s ? 100 : n.startsWith(s) ? 78 - Math.min(18, n.length - s.length) : n.includes(' ' + s) ? 56 : s.length > 3 && n.includes(s) ? 34 : 0;
function near1(a, b) { // one typo: a wrong, missing, extra or swapped letter
  if (Math.abs(a.length - b.length) > 1) return false; if (a.length === b.length) { const d = [...a].map((c, i) => c === b[i] ? -1 : i).filter(i => i >= 0); if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true; }
  let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } } return e + (a.length - i) + (b.length - j) <= 1; }
const streets = k => city[k].streets ||= (() => { const N = city[k].net, seen = new Map(); for (let e = 0; e < N.n; e++) { const nm = N.names[N.nm[e]]; if (nm && (!seen.has(nm) || N.len[e] > N.len[seen.get(nm)])) seen.set(nm, e); } return [...seen].map(([name, e]) => { const m = (N.off[e] + N.off[e + 1]) >> 1; return { kind: 'street', name, city: k, lon: lonOf(N.pts[2 * m]), lat: latOf(N.pts[2 * m + 1]), n: norm(name) }; }); })();
async function lookup(text) {
  const raw = text.trim(), s = norm(raw), s2 = s.replace(/^mg road/, 'mahatma gandhi road'); if (!s) return [];
  const code = fromDigipin(raw); if (code) return [pinAt(code.lon, code.lat)];
  const co = raw.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{2,3}(?:\.\d+)?)$/); if (co && map.stateOf(mx(+co[2]), my(+co[1]))) return [pinAt(+co[2], +co[1])];
  await loadStreets(); const out = [], c = here(), add = (p, v) => { if (v > 0) out.push([v, p]); }, local = p => Math.max(0, 14 - dist(c, p) / 4000);
  for (const t of towns) { const v = Math.max(score(t.n, s), t.alt ? score(t.alt, s) - 4 : 0, t.hi?.startsWith(raw) ? 80 : 0) || (s.length > 4 && near1(t.n, s) ? 48 : 0); if (v) add(t, v + Math.log10(t.pop + 10) * 4 + (HILL.has(`${t.name} ${t.st}`) ? 12 : 0)); }
  for (const t of states) add(t, score(t.n, s) && score(t.n, s) + 14);
  for (const l of landmarks) { const v = score(l.n, s); if (v) add(l, v + (l.cat === 'sight' ? 14 : 5) + local(l)); }
  for (const k in pois) { for (const a of pois[k].areas) { a.n ??= norm(a.name); const v = score(a.n, s); if (v) add(a, v + 6 + local(a)); } for (const a of pois[k].list) { a.n ??= norm(a.name); const v = score(a.n, s); if (v) add(a, v + local(a)); } }
  for (const a of roads) { const v = Math.max(score(a.n, s), s2 !== s ? score(a.n, s2) : 0); if (v) add(a, v + local(a) + Math.min(6, a.len / 2000)); }
  for (const k of added) if (city[k]?.net) for (const a of streets(k)) { const v = score(a.n, s); if (v) add(a, v + local(a) - 2); }
  if (s.length > 2 && /^[a-z]/.test(s)) for (const v of await fetchVillages(s[0])) { const x = score(v.n, s); if (x > 60) add(v, x - 6 + local(v) * .5); }
  out.sort((a, b) => b[0] - a[0]); const seen = [], res = [];
  for (const [, p] of out) { if (res.length === 14) break; if (p.kind === 'village' && res.filter(o => o.kind === 'village' && o.n === p.n).length > 4) continue; if (seen.some(o => o.n === p.n && Math.abs(o.lon - p.lon) + Math.abs(o.lat - p.lat) < .02)) continue; seen.push(p); res.push(p); }
  return res;
}
function pinAt(lon, lat) {
  const st = map.stateOf(mx(lon), my(lat)), k = cityAt(lon, lat), t = nearTown({ lon, lat }); let name = 'Dropped pin', where = '';
  if (k && pois[k]) { let b, bd = 1e9; for (const a of pois[k].areas) { const d = dist(a, { lon, lat }); if (d < bd) { bd = d; b = a; } } if (bd < 2500) where = `${b.name}, ${CITIES[k][0]}`; }
  const s = streetAt({ lon, lat }); if (s) name = s; if (!where && t) { const d = dist(t, { lon, lat }); where = d < 4000 ? t.name : `${km(d)} from ${t.name}`; }
  return { kind: 'pin', name, lon, lat, sub: [where, st].filter((v, i, a) => v && a.indexOf(v) === i && !(i && where.endsWith(v))).join(', ') };
}

// ---- views ----
const row = (p, act, i, right = '') => `<li><button type="button" class="item" data-act="${act}" data-i="${i}"><i>${ic(iconOf(p))}</i><span><b>${esc(map.lang === 'hi' && p.hi ? p.hi : p.name)}</b><small>${esc(sub(p))}</small></span><em>${right}</em></button></li>`;
let list = []; // whatever rows are on screen
const code = (s, n = 10) => [...s].map((c, i) => `<span class="${i < n ? '' : 'off'}">${i < n ? c : '.'}</span>`).join('');
const VIEW = {
  home() {
    list = S.saved; const cats = Object.keys(CATS).slice(0, S.more ? 16 : 7);
    return `<div class="pin10" id="centre"></div>
      <div class="cats">${cats.map(c => `<button type="button" data-act="cat" data-c="${c}"><i>${ic(c)}</i>${CATS[c]}</button>`).join('')}${S.more ? '' : `<button type="button" data-act="more"><i>${ic('plus')}</i>More</button>`}</div>
      <h3>Saved places</h3>${S.saved.length ? `<ul class="rows">${S.saved.map((p, i) => row(p, 'pick', i)).join('')}</ul>` : '<p class="note">Open any place and choose Save to keep it here.</p>'}
      <h3>Cities with every street</h3><div class="chips">${Object.keys(CITIES).map(k => `<button type="button" class="chip" data-act="city" data-c="${k}">${CITIES[k][0]}</button>`).join('')}</div>
      <h3>Try a trip</h3><div class="chips"><button type="button" class="chip" data-act="trip" data-a="Delhi" data-b="Jaipur">Delhi to Jaipur</button><button type="button" class="chip" data-act="trip" data-a="Mumbai" data-b="Pune">Mumbai to Pune</button><button type="button" class="chip" data-act="trip" data-a="Bengaluru" data-b="Mysuru">Bengaluru to Mysuru</button></div>`;
  },
  search() {
    const t = q.value.trim(); if (!t) { list = [...S.recent]; const pick = S.field ? `<button type="button" class="btn wide" data-act="centre-pin" style="width:100%;margin-bottom:8px">${ic('pin')}Use the map centre</button>` : ''; return pick + (S.recent.length ? `<h3 style="margin-top:4px">Recent</h3><ul class="rows">${list.map((p, i) => row(p, 'pick', i)).join('')}</ul>` : '<p class="note">Type a city, village, street, landmark, coordinates or a 10-character DIGIPIN. "Delhi to Agra" gives directions.</p>'); }
    if (S.trip) return `<ul class="rows"><li><button type="button" class="item on" data-act="go-trip"><i>${ic('route')}</i><span><b>${esc(S.trip[0].name)} to ${esc(S.trip[1].name)}</b><small>Get directions</small></span><em></em></button></li></ul>`;
    list = S.results || []; const c = here();
    return S.searching && !list.length ? '<div class="wait"><i></i><i></i><i></i><span>Searching</span></div>' : list.length ? `<ul class="rows">${list.map((p, i) => row(p, 'pick', i, dist(c, p) < 3e6 && map.cam.z > 7 ? km(dist(c, p)) : '')).join('')}</ul>` : `<p class="note">Nothing in India matches "${esc(t)}". Check the spelling, or try a nearby town.</p>`;
  },
  place() {
    const p = S.place, on = S.saved.some(s => digipin(s.lat, s.lon) === digipin(p.lat, p.lon)), d = digipin(p.lat, p.lon);
    return `<div class="top"><h2>${esc(p.name)}</h2><button type="button" class="round plain" data-act="home" aria-label="Close">${ic('close')}</button></div>${p.hi ? `<p class="hi" lang="hi">${esc(p.hi)}</p>` : ''}<p class="sub">${esc(sub(p))}</p>
      <div class="acts"><button type="button" class="btn accent wide" data-act="dir-to">${ic('route')}Directions</button><button type="button" class="btn" data-act="save" aria-pressed="${on}">${ic(on ? 'saved' : 'save')}${on ? 'Saved' : 'Save'}</button></div>
      ${p.kind === 'state' ? '' : `<div class="pin10"><div class="row"><b>DIGIPIN</b><span>about 4 m square</span></div><div class="code dot" aria-label="${d}">${code(d)}</div></div>
      <div class="acts" style="margin:8px 0 0"><button type="button" class="btn wide" data-act="copy-pin">${ic('copy')}Copy DIGIPIN</button><button type="button" class="btn wide" data-act="dir-from">Start here</button></div>`}
      <dl class="facts"><div><dt>Coordinates</dt><dd>${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</dd></div>${p.pop > 1 && p.big ? `<div><dt>Population</dt><dd>about ${Math.round(p.pop / 1000).toLocaleString('en-IN')},000</dd></div>` : ''}</dl>`;
  },
  dir() {
    const f = (p, k, t) => `<button type="button" class="field ${k} ${S.field === k ? 'on' : ''}" data-act="field" data-f="${k}"><span class="${p ? '' : 'none'}">${p ? esc(p.name) : t}</span></button>`, r = S.routes[map.active];
    let out = `<div class="top" style="margin-bottom:10px"><h2>Directions</h2><button type="button" class="round plain" data-act="home" aria-label="Close directions">${ic('close')}</button></div><div class="ends"><div class="fields">${f(S.from, 'from', 'Choose a start')}${f(S.to, 'to', 'Choose a destination')}</div><button type="button" class="round plain" data-act="swap" aria-label="Swap start and destination">${ic('swap')}</button></div>
      <div class="modes" role="radiogroup" aria-label="Travel by">${[['car', 'Car'], ['bike', 'Bike'], ['walk', 'Walk']].map(([k, n]) => `<button type="button" class="chip" role="radio" aria-checked="${S.mode === k}" data-act="mode" data-m="${k}"${k === 'bike' ? ' aria-label="Two-wheeler"' : ''}>${ic(k)}${n}</button>`).join('')}</div>`;
    if (S.finding) return out + '<div class="wait"><i></i><i></i><i></i><span>Finding the best road</span></div>';
    if (S.error) return out + `<p class="warn">${esc(S.error)}</p>`;
    if (!r) return out + '<p class="note">Pick two places, or tap the map.</p>';
    const now = Date.now(), arr = s => new Date(now + s * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    out += `<div role="radiogroup" aria-label="Routes">${S.routes.map((x, i) => `<button type="button" class="trip" role="radio" aria-checked="${i === map.active}" data-act="route" data-i="${i}"><span class="big dot">${mins(x.secs)}</span><p>${km(x.metres)}, arrive ${arr(x.secs)}</p><small>${x.via.length ? `Via ${esc(x.via.join(' and '))}` : i ? 'Another way' : 'Best route'}</small></button>`).join('')}</div>`;
    const gap = (r.gapA > 400 || r.gapB > 400) ? `<p class="warn">The dashed part uses local roads that are not in this map: ${[r.gapA > 400 && `${km(r.gapA)} at the start`, r.gapB > 400 && `${km(r.gapB)} at the end`].filter(Boolean).join(' and ')}. That time is not counted.</p>` : '';
    return out + gap + `<button type="button" class="btn accent" style="width:100%" data-act="drive">${ic('play')}Preview this trip</button><p class="note" style="margin-top:10px">Times are estimated from road type, without live traffic.</p><ol class="steps">${r.steps.map((s, i) => `<li><button type="button" class="item" data-act="step" data-i="${i}"><i>${ic(s.icon)}</i><span><b>${esc(s.text)}</b></span><em>${s.len > 5 ? km(s.len) : ''}</em></button></li>`).join('')}</ol>`;
  },
  cat() {
    const c = S.catCity; let out = `<div class="top" style="margin-bottom:8px"><h2>${CATS[S.cat]}</h2><button type="button" class="round plain" data-act="home" aria-label="Close">${ic('close')}</button></div>`;
    if (S.finding) return out + '<div class="wait"><i></i><i></i><i></i><span>Looking nearby</span></div>';
    if (!c) { const k = S.nearest; return out + `<p class="note" style="margin-bottom:12px">Places like these are mapped in ${Object.keys(CITIES).length} cities. The nearest one is ${CITIES[k][0]}, ${km(S.nearestD)} away.</p><button type="button" class="btn accent" style="width:100%" data-act="cat-city" data-c="${k}">Show ${CATS[S.cat].toLowerCase()} in ${CITIES[k][0]}</button>`; }
    list = S.catList.slice(0, 40); return out + (list.length ? `<p class="note">Closest to the middle of the map, ${CITIES[c][0]}</p><ul class="rows" style="margin-top:8px">${list.map((p, i) => `<li><button type="button" class="item" data-act="pick" data-i="${i}"><i>${ic(p.cat)}</i><span><b>${esc(p.name)}</b><small>${esc(p.addr || ONE[p.cat])}</small></span><em>${km(p.d)}</em></button></li>`).join('')}</ul>` : `<p class="note">None are listed in ${CITIES[c][0]} yet.</p>`);
  },
  layers() {
    const sw = (k, n) => `<button type="button" class="sw" role="switch" aria-checked="${map.layers[k]}" data-act="layer" data-k="${k}">${n}<i></i></button>`, pick = (act, v, o) => `<div class="chips" role="radiogroup">${o.map(([k, n]) => `<button type="button" class="chip" role="radio" aria-checked="${v === k}" data-act="${act}" data-v="${k}">${n}</button>`).join('')}</div>`;
    return `<div class="top"><h2>Layers</h2><button type="button" class="round plain" data-act="home" aria-label="Close">${ic('close')}</button></div><div style="margin-top:8px">${sw('roads', 'Roads and highways')}${sw('rail', 'Railways and metro lines')}${sw('water', 'Rivers and lakes')}${sw('borders', 'State borders')}${sw('labels', 'Place names')}</div>
      <h3>Dot size</h3>${pick('base', map.base, [[5, 'Fine'], [6.4, 'Regular'], [9, 'Bold']])}<h3>Place names in</h3>${pick('lang', map.lang, [['en', 'English'], ['hi', 'हिन्दी']])}
      <h3>About this map</h3><p class="note">Roads and places come from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> and <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a> (December 2026). State outlines are from <a href="https://github.com/datameet/maps" target="_blank" rel="noopener">DataMeet</a>, CC BY 4.0. Rivers are from Natural Earth. DIGIPIN is India Post's address grid.</p>`;
  },
};
function render() {
  body.innerHTML = VIEW[S.view](); $('clear').hidden = !q.value; $('lead').innerHTML = ic(S.view === 'search' ? 'back' : 'search'); $('lead').setAttribute('aria-label', S.view === 'search' ? 'Back' : 'Search');
  sheet.classList.toggle('tall', S.view === 'search'); sheet.classList.toggle('trip-open', S.view === 'dir'); if (S.view === 'home') centre(); requestAnimationFrame(pad);
}
function show(v) { const same = S.view === v; S.view = v; if (v !== 'cat') { S.cat = null; S.catList = null; } if (v !== 'dir' && v !== 'search') { S.routes = []; map.routes = []; S.field = null; map.redraw(); } if (v !== 'place') map.pin = null; marks(); sheet.classList.remove('low'); render(); if (!same) body.scrollTop = 0; showPois(); }
function marks() { map.markers = []; if (S.view === 'dir' || (S.view === 'search' && S.field)) for (const [p, icon] of [[S.from, 'start'], [S.to, 'end']]) if (p) map.markers.push({ x: mx(p.lon), y: my(p.lat), icon, item: p }); map.dirty = true; }
function centre() { // the DIGIPIN of the map centre; more characters light up as you zoom in
  const el = $('centre'); if (!el || !map.states.length) return; const p = here(), st = map.stateAt(map.cam.x, map.cam.y) || map.stateOf(map.cam.x, map.cam.y), t = nearTown(p, map.cam.z < 9), n = Math.max(1, Math.min(10, Math.round((map.cam.z + 2) / 2)));
  const ck = cityAt(p.lon, p.lat), where = !st && !ck ? 'Outside India' : ck && map.cam.z > 9 ? CITIES[ck][0] : map.cam.z > 7 && t && dist(t, p) < 60000 ? t.name : st || 'India'; el.innerHTML = `<div class="row"><b>${esc(where)}</b><span>DIGIPIN at map centre</span></div><div class="code dot" aria-label="DIGIPIN ${digipin(p.lat, p.lon).slice(0, n)}">${where === 'Outside India' ? code('----------', 0) : code(digipin(p.lat, p.lon), n)}</div>`;
}
function pad() { const r = sheet.getBoundingClientRect(); document.body.style.setProperty('--sheet', `${phone.matches ? Math.min(innerHeight * .46, Math.max(0, innerHeight - r.top)) : 0}px`); map.setPad(document.body.classList.contains('driving') ? { l: 0, r: 0, t: 130, b: 0 } : phone.matches ? { l: 0, r: 0, t: 76, b: Math.min(innerHeight * .46, Math.max(0, innerHeight - r.top)) } : { l: 392, r: 0, t: 0, b: 0 }); }

function open(p, fly = true) {
  p = towns.find(t => t.kind === p.kind && t.name === p.name && t.lon === p.lon) || p; q.value = ''; q.blur();
  S.recent = [slim(p), ...S.recent.filter(r => r.name !== p.name || Math.abs(r.lon - p.lon) > .001)].filter(r => r.kind !== 'pin').slice(0, 6); mem.set('recent', S.recent);
  if (S.field) { S[S.field] = p; S.field = null; show('dir'); return S.from && S.to ? find() : aim(S.from || S.to); }
  S.place = p; const keep = S.view === 'cat' ? S.cat : null; show('place'); S.backCat = keep; map.pin = p.kind === 'state' ? null : { x: mx(p.lon), y: my(p.lat), cat: p.kind === 'poi' ? p.cat : null }; map.ripple = 0; map.dirty = true; if (fly) aim(p);
}
const aim = p => { const s = p.kind === 'state' && map.states.find(s => s.name === p.name); if (s) { const b = s.poly.reduce((a, x) => [Math.min(a[0], x.box[0]), Math.min(a[1], x.box[1]), Math.max(a[2], x.box[2]), Math.max(a[3], x.box[3])], [9, 9, -9, -9]); requestAnimationFrame(() => map.fit(b)); } else requestAnimationFrame(() => map.fly({ x: mx(p.lon), y: my(p.lat), z: zoomFor(p) }, 1000)); };

// ---- directions ----
let job = 0;
const fitSoon = (b, ms, max) => requestAnimationFrame(() => { pad(); map.fit(b, ms, max); });
async function find() {
  if (!S.from || !S.to) { S.routes = []; map.routes = []; map.redraw(); return show('dir'); }
  const me = ++job; S.finding = true; S.error = null; S.routes = []; map.routes = []; map.active = 0; S.view = 'dir'; marks(); map.redraw(); render(); showPois();
  const box = (a, b) => [Math.min(mx(a.lon), mx(b.lon)), Math.min(my(a.lat), my(b.lat)), Math.max(mx(a.lon), mx(b.lon)), Math.max(my(a.lat), my(b.lat))]; fitSoon(box(S.from, S.to), 900);
  try {
    const r = await directions(S.from, S.to, S.mode); if (me !== job) return;
    for (const x of r) { const a = x.pts[0], b = x.pts[x.pts.length - 1]; x.gaps = [x.gapA > 60 && [[mx(S.from.lon), my(S.from.lat)], a], x.gapB > 60 && [b, [mx(S.to.lon), my(S.to.lat)]]].filter(Boolean); }
    S.routes = map.routes = r; map.routeT = 0;
    for (const k of ['minor', 'secondary', ...Object.keys(CITIES)]) if ((net[k] || city[k]?.net) && !added.has(k)) attach(k, !!CITIES[k]);
    const b = r[0].pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [9, 9, -9, -9]); S.finding = false; render(); fitSoon(b, 700);
  } catch (e) { if (me !== job) return; S.error = /fetch|: \d{3}|network/i.test(e.message) ? 'The road data did not load. Check your connection and try again.' : e.message; }
  S.finding = false; map.redraw(); render(); body.scrollTop = 0;
}
// ---- trip preview ----
let drive = null;
function startDrive() {
  $('hud').innerHTML = `<span id="h-ic"></span><div><span class="big dot" id="h-d"></span><p id="h-t"></p></div><div class="bar"><span id="h-l"></span><button type="button" class="btn" id="h-p" data-act="d-pause"></button><button type="button" class="btn" id="h-s" data-act="d-speed" aria-label="Preview speed"></button><button type="button" class="btn accent" data-act="d-end">End</button></div>`;
  const r = S.routes[map.active]; if (!r) return; const far = r.metres > 150000 ? 9.6 : r.metres > 25000 ? 12 : 15.2;
  drive = { r, t: 0, i: 0, rate: Math.max(8, r.secs / 75), k: 1, on: true, z: far, last: performance.now() }; document.body.classList.add('driving'); $('hud').hidden = false; pad(); map.pois = []; tick();
}
function stopDrive() { drive = null; map.car = null; document.body.classList.remove('driving'); $('hud').hidden = true; pad(); const r = S.routes[map.active]; if (r) map.fit(r.pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [9, 9, -9, -9]), 700); }
function tick() {
  const d = drive; if (!d) return; const now = performance.now(), dt = Math.min(100, now - d.last) / 1000; d.last = now; const { r } = d;
  if (d.on) d.t = Math.min(r.secs, d.t + dt * d.rate * d.k); while (d.i < r.pts.length - 2 && r.when[d.i + 1] < d.t) d.i++;
  const a = r.pts[d.i], b = r.pts[d.i + 1] || a, w = r.when[d.i + 1] - r.when[d.i], f = w > 0 ? Math.max(0, Math.min(1, (d.t - r.when[d.i]) / w)) : 0, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, m = r.cum[d.i] + ((r.cum[d.i + 1] ?? r.cum[d.i]) - r.cum[d.i]) * f;
  const ang = Math.atan2(b[0] - a[0], a[1] - b[1]); d.a = d.a === undefined ? ang : d.a + (((ang - d.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 7); map.car = { x, y, a: d.a };
  if (d.on) { const e = 1 - .02 ** dt; map.anim = null; map.cam.x += (x - map.cam.x) * (d.t < d.rate ? 1 : Math.max(e, .3)); map.cam.y += (y - map.cam.y) * (d.t < d.rate ? 1 : Math.max(e, .3)); map.cam.z += (d.z - map.cam.z) * e; map.moved(); }
  const next = r.steps.find(s => s.at > m + 1) || r.steps[r.steps.length - 1], done = d.t >= r.secs, key = [next.at, Math.round(m / 50), d.on, d.k, done].join();
  if (key !== d.key) { // the buttons stay put; only their contents change
    d.key = key; const set = (id, h) => { const e = $(id); if (e.dataset.v !== h) { e.dataset.v = h; e.innerHTML = h; } };
    set('h-ic', ic(done ? 'end' : next.icon)); $('h-d').textContent = done ? 'Arrived' : km(next.at - m); $('h-t').textContent = done ? S.to.name : next.text; $('h-l').textContent = done ? `${km(r.metres)} in\n${mins(r.secs)}` : `${km(r.metres - m)} left\n${mins(r.secs - d.t)}`;
    set('h-p', ic(d.on ? 'pause' : 'play')); $('h-p').setAttribute('aria-label', d.on ? 'Pause' : 'Play'); $('h-s').textContent = `${d.k}x`; $('h-p').hidden = $('h-s').hidden = done;
  }
  requestAnimationFrame(tick);
}

// ---- nearby ----
async function nearby(c, at) {
  S.cat = c; S.view = 'cat'; S.routes = []; map.routes = []; map.pin = null; S.finding = true; const p = at || here(); let k = cityAt(p.lon, p.lat, .03); if (map.cam.z < 8.5 && !at) k = null;
  if (!k) { let bd = 1e12; for (const j in CITIES) { const d = dist(p, { lon: CITIES[j][5], lat: CITIES[j][6] }); if (d < bd) { bd = d; S.nearest = j; } } S.nearestD = bd; S.catCity = null; S.catList = []; S.finding = false; marks(); map.redraw(); return render(); }
  marks(); render(); try { await loadPois(k); } catch { toast('Places did not load. Check your connection.'); S.finding = false; return show('home'); }
  if (S.cat !== c) return; S.catCity = k; S.catList = pois[k].list.filter(x => x.cat === c).map(x => ({ ...x, d: dist(p, x), hot: true })).sort((a, b) => a.d - b.d).slice(0, 120); S.finding = false; map.redraw(); render(); showPois();
  const n = S.catList.slice(0, 12); if (n.length) { const xs = n.map(o => mx(o.lon)), ys = n.map(o => my(o.lat)); fitSoon([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 800, 15.5); }
}

// ---- saved places: kept in this browser, and in the artifact's private store when there is one ----
let remote = null;
const idOf = p => digipin(p.lat, p.lon);
function toggleSave(p) {
  const id = idOf(p), i = S.saved.findIndex(s => idOf(s) === id); if (i >= 0) { S.saved.splice(i, 1); remote?.doc(id).delete().catch(() => toast('Could not remove it from your account. It is removed here.')); toast(`Removed ${p.name}`); } else { const s = JSON.parse(JSON.stringify({ ...slim(p), t: Date.now() })); S.saved.unshift(s); remote?.doc(id).set(s).catch(() => toast('Saved in this browser only.')); toast(`Saved ${p.name}`); } mem.set('saved', S.saved); render();
}
(async () => { try {
  const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]), id = await user?.id?.(); if (!db || !id) return; const path = `data/users/${id}`; remote = { doc: k => db.doc(`${path}/${k}`) };
  db.collection(path).onSnapshot(snap => { if (snap.metadata?.fromCache) return; const got = snap.docs.map(d => d.data()).filter(d => typeof d.lat === 'number' && typeof d.lon === 'number' && d.name), ids = new Set(got.map(idOf)); if (!mem.get('synced', false)) { for (const s of S.saved) if (!ids.has(idOf(s))) { got.push(s); remote.doc(idOf(s)).set(JSON.parse(JSON.stringify(s))).catch(() => {}); } mem.set('synced', true); } S.saved = got.sort((a, b) => (b.t || 0) - (a.t || 0)); mem.set('saved', S.saved); if (S.view === 'home' || S.view === 'place') render(); }, () => {});
} catch { /* stays local */ } })();

// ---- events ----
const copy = async s => { try { await navigator.clipboard.writeText(s); toast(`Copied ${s}`); } catch { toast(`Copying is blocked here. The code is ${s}`); } };
const ACT = {
  lead() { if (S.view === 'search') { q.value = ''; const f = S.field; S.field = null; show(f ? 'dir' : 'home'); q.blur(); } else q.focus(); },
  clear() { q.value = ''; S.trip = null; S.results = []; q.focus(); render(); },
  home() { job++; S.finding = false; S.error = null; if (S.view === 'place' && S.backCat) { const c = S.backCat; S.backCat = null; return nearby(c); } show('home'); },
  more() { S.more = true; render(); }, cat: b => nearby(b.dataset.c),
  'cat-city'(b) { const c = CITIES[b.dataset.c], k = S.cat; map.fly({ x: mx(c[5]), y: my(c[6]), z: 13.5 }, 900); nearby(k, { lon: c[5], lat: c[6] }); },
  city(b) { const c = CITIES[b.dataset.c]; map.fly({ x: mx(c[5]), y: my(c[6]), z: 13.4 }, 1300); sheet.classList.toggle('low', phone.matches); body.scrollTop = 0; setTimeout(pad, 260); },
  pick: b => open(list[+b.dataset.i]), 'open-dir'() { if (S.place && S.view === 'place') return ACT['dir-to'](); S.view = 'dir'; S.from = S.to = null; S.error = null; S.field = null; show('dir'); },
  'dir-to'() { S.to = S.place; if (S.from === S.to) S.from = null; S.error = null; show('dir'); if (S.from) find(); else ACT.field({ dataset: { f: 'from' } }); },
  'dir-from'() { S.from = S.place; if (S.to === S.from) S.to = null; S.error = null; show('dir'); if (S.to) find(); else ACT.field({ dataset: { f: 'to' } }); },
  field(b) { S.field = b.dataset.f; q.value = ''; S.results = []; S.trip = null; q.placeholder = S.field === 'from' ? 'Where from?' : 'Where to?'; S.view = 'search'; q.focus(); render(); },
  'centre-pin'() { const p = here(); if (!map.stateOf(map.cam.x, map.cam.y)) return toast('The map centre is outside India.'); open(pinAt(p.lon, p.lat)); },
  swap() { [S.from, S.to] = [S.to, S.from]; marks(); if (S.from && S.to) find(); else render(); }, mode(b) { S.mode = b.dataset.m; mem.set('mode', S.mode); if (S.from && S.to) find(); else render(); },
  route(b) { map.active = +b.dataset.i; map.routeT = 0; map.redraw(); render(); }, step(b) { const r = S.routes[map.active], s = r.steps[+b.dataset.i], p = r.pts[Math.min(s.i, r.pts.length - 1)]; map.fly({ x: p[0], y: p[1], z: cityAt(lonOf(p[0]), latOf(p[1])) ? 16 : 13 }, 700); },
  trip(b) { S.from = towns.find(t => t.name === b.dataset.a); S.to = towns.find(t => t.name === b.dataset.b); find(); }, 'go-trip'() { [S.from, S.to] = S.trip; S.trip = null; q.value = ''; q.blur(); S.field = null; find(); },
  drive: startDrive, 'd-pause'() { drive.on = !drive.on; }, 'd-speed'() { drive.k = drive.k === 4 ? 1 : drive.k * 2; }, 'd-end': stopDrive,
  save() { toggleSave(S.place); }, 'copy-pin'() { copy(digipin(S.place.lat, S.place.lon)); }, layers() { show(S.view === 'layers' ? 'home' : 'layers'); },
  layer(b) { const k = b.dataset.k; map.layers[k] = !map.layers[k]; mem.set('layers', map.layers); map.redraw(); render(); }, base(b) { map.base = +b.dataset.v; mem.set('base', map.base); map.redraw(); render(); }, lang(b) { map.lang = b.dataset.v; mem.set('lang', map.lang); map.dirty = true; render(); },
  zin() { map.fly({ z: map.cam.z + 1 }, 260); }, zout() { map.fly({ z: map.cam.z - 1 }, 260); }, grip() { const low = sheet.classList.toggle('low'); body.scrollTop = 0; $('grip').setAttribute('aria-expanded', !low); setTimeout(pad, 260); },
  locate() { navigator.geolocation.getCurrentPosition(g => { const { longitude: lon, latitude: lat } = g.coords; if (!map.stateOf(mx(lon), my(lat))) return toast('You are outside India, so this map cannot show you.'); open({ ...pinAt(lon, lat), name: 'Your location' }); }, () => toast('Location is turned off for this page.')); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act]?.(b); });
let typeT, typed = 0;
q.addEventListener('focus', () => { if (S.view !== 'search') { S.field = null; S.view = 'search'; S.results = []; q.placeholder = 'Search India or enter a DIGIPIN'; render(); } });
q.addEventListener('input', () => { S.searching = true; S.trip = null; clearTimeout(typeT); typeT = setTimeout(async () => {
  const me = ++typed, text = q.value, m = !S.field && text.match(/^(?:from\s+)?(.{3,}?)\s+(?:to|se)\s+(.{3,})$/i); if (m) { const [a, b] = await Promise.all([lookup(m[1]), lookup(m[2])]); if (me === typed && a[0] && b[0]) S.trip = [a[0], b[0]]; }
  const r = await lookup(text); if (me !== typed || S.view !== 'search') return; S.results = r; S.searching = false; render(); }, 140); render(); });
$('find').addEventListener('submit', e => { e.preventDefault(); if (S.trip) ACT['go-trip'](); else if (list[0] && q.value.trim()) open(list[0]); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (drive) stopDrive(); else if (S.view !== 'home') S.view === 'search' ? ACT.lead() : ACT.home(); } if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); } });
map.on('tap', ({ hit, world }) => { if (drive) return; if (hit) { if (hit.city && hit.kind === 'town' && map.cam.z < 9 && !S.field) { open(hit); return; } return open(hit, map.cam.z < zoomFor(hit) - 2.5); } const [x, y] = world, lon = lonOf(x), lat = latOf(y); if (!map.stateOf(x, y) && !cityAt(lon, lat)) return S.view === 'home' ? toast('This map covers India only.') : null; open(pinAt(lon, lat), false); });
let mv; map.on('move', () => { dialSync(); if (drive) return; need(); if (S.view === 'home') { cancelAnimationFrame(mv); mv = requestAnimationFrame(centre); } mem.cam = { ...map.cam }; clearTimeout(mem.t); mem.t = setTimeout(() => mem.set('cam', mem.cam), 600); });
map.on('grab', () => { if (document.activeElement === q) q.blur(); });
map.on('resize', () => pad?.());

// ---- the zoom dial ----
const dial = $('dial'), knob = $('knob'), TURN = 40; // degrees per zoom level
knob.innerHTML = Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180, m = i === 0; return `<circle class="${m ? 'mark' : ''}" cx="${(Math.sin(a) * 50).toFixed(2)}" cy="${(-Math.cos(a) * 50).toFixed(2)}" r="${m ? 5.4 : i % 3 ? 1.5 : 2.4}"/>`; }).join('');
function dialSync() { knob.setAttribute('transform', `rotate(${(map.cam.z * TURN).toFixed(1)})`); const m = map.metresPerDot(), t = m >= 1000 ? [(m / 1000).toFixed(m < 1e4 ? 1 : 0), 'km a dot'] : [m < 10 ? m.toFixed(1) : Math.round(m), 'm a dot']; if ($('perdot').textContent !== String(t[0])) { $('perdot').textContent = t[0]; $('perunit').textContent = t[1]; dial.setAttribute('aria-valuenow', map.cam.z.toFixed(1)); dial.setAttribute('aria-valuetext', t.join(' ')); } }
{ let last = null; const ang = e => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); last = ang(e); map.anim = null; });
  dial.addEventListener('pointermove', e => { if (last === null) return; const a = ang(e), d = ((a - last + 540) % 360) - 180; last = a; map.zoomAt(map.cam.z + d / TURN, ...map.focus); });
  for (const n of ['pointerup', 'pointercancel']) dial.addEventListener(n, () => last = null);
  dial.addEventListener('wheel', e => { e.preventDefault(); map.zoomAt(map.cam.z - Math.sign(e.deltaY) * .15, ...map.focus); }, { passive: false });
  dial.addEventListener('keydown', e => { const k = { ArrowUp: .5, ArrowRight: .5, ArrowDown: -.5, ArrowLeft: -.5, PageUp: 2, PageDown: -2 }[e.key]; if (k) { e.preventDefault(); map.fly({ z: map.cam.z + k }, 160); } }); }

new MutationObserver(() => map.theme()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => map.theme()); document.fonts?.ready.then(() => map.dirty = true); document.fonts?.addEventListener?.('loadingdone', () => map.dirty = true);
if (self === top && 'geolocation' in navigator && isSecureContext) $('locate').hidden = false;

const hot = window.claude?.hot, start = async d => {
  render(); pad(); map.fitIndia(0); dialSync(); if (d?.cam) { Object.assign(map.cam, d.cam); map.moved(); }
  try { await boot(); } catch { busy('India did not load. Check your connection and reload.'); return; }
  if (d?.from && d?.to) { S.from = d.from; S.to = d.to; find(); } else if (d?.place) open(d.place, false);
};
hot?.snapshot?.(() => ({ cam: { ...map.cam }, place: S.view === 'place' && S.place ? slim(S.place) : null, from: S.view === 'dir' && S.from ? slim(S.from) : null, to: S.view === 'dir' && S.to ? slim(S.to) : null }));
hot?.ready ? hot.ready(start) : start(hot?.data);
