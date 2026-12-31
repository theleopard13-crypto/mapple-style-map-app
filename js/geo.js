// Coordinates, formatting and DIGIPIN. World space is Web Mercator scaled to 0..1.
export const mx = lon => lon / 360 + .5;
export const my = lat => { const s = Math.sin(lat * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
export const lonOf = x => (x - .5) * 360;
export const latOf = y => 360 / Math.PI * Math.atan(Math.exp((.5 - y) * 2 * Math.PI)) - 90;
export const EARTH = 40075016.7;
export const metresPerUnit = y => EARTH * Math.cos(latOf(y) * Math.PI / 180);
export function dist(a, b) {
  const r = Math.PI / 180, p = (b.lat - a.lat) * r, l = (b.lon - a.lon) * r;
  const h = Math.sin(p / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(l / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const km = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 99500 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000).toLocaleString('en-IN')} km`;
export const mins = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };

// DIGIPIN, India Post's national address grid: ten characters, each one splitting the last cell 4 by 4.
// Ported from github.com/INDIAPOST-gov/digipin.
const GRID = ['FC98', 'J327', 'K456', 'LMPT'], BOX = [63.5, 2.5, 99.5, 38.5];
export function digipin(lat, lon) {
  let [x0, y0, x1, y1] = BOX, out = '';
  if (lon < x0 || lon > x1 || lat < y0 || lat > y1) return '';
  for (let i = 0; i < 10; i++) {
    const w = (x1 - x0) / 4, h = (y1 - y0) / 4;
    const r = Math.max(0, Math.min(3, 3 - Math.floor((lat - y0) / h))), c = Math.max(0, Math.min(3, Math.floor((lon - x0) / w)));
    out += GRID[r][c];
    y1 = y0 + h * (4 - r); y0 = y0 + h * (3 - r); x0 = x0 + w * c; x1 = x0 + w;
  }
  return out;
}
export function fromDigipin(text) {
  const s = text.toUpperCase().replace(/[\s-]/g, '');
  if (!/^[FC98J327K456LMPT]{10}$/.test(s)) return null;
  let [x0, y0, x1, y1] = BOX;
  for (const ch of s) {
    const r = GRID.findIndex(g => g.includes(ch)), c = GRID[r].indexOf(ch), w = (x1 - x0) / 4, h = (y1 - y0) / 4;
    y1 = y0 + h * (4 - r); y0 = y0 + h * (3 - r); x0 = x0 + w * c; x1 = x0 + w;
  }
  return { lat: (y0 + y1) / 2, lon: (x0 + x1) / 2, code: s };
}

export const STATES = { AN: 'Andaman and Nicobar Islands', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam', BR: 'Bihar', CH: 'Chandigarh', CG: 'Chhattisgarh', CT: 'Chhattisgarh', DH: 'Dadra and Nagar Haveli and Daman and Diu', DN: 'Dadra and Nagar Haveli', DD: 'Daman and Diu', DL: 'Delhi', GA: 'Goa', GJ: 'Gujarat', HR: 'Haryana', HP: 'Himachal Pradesh', JK: 'Jammu and Kashmir', JH: 'Jharkhand', KA: 'Karnataka', KL: 'Kerala', LA: 'Ladakh', LD: 'Lakshadweep', MP: 'Madhya Pradesh', MH: 'Maharashtra', MN: 'Manipur', ML: 'Meghalaya', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha', OR: 'Odisha', PY: 'Puducherry', PB: 'Punjab', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu', TS: 'Telangana', TG: 'Telangana', TR: 'Tripura', UP: 'Uttar Pradesh', UK: 'Uttarakhand', UT: 'Uttarakhand', WB: 'West Bengal' };

export const CITIES = {
  delhi: ['Delhi', 77.02, 28.46, 77.36, 28.74, 77.2167, 28.6315], mumbai: ['Mumbai', 72.77, 18.88, 73.05, 19.28, 72.8347, 18.9402],
  bengaluru: ['Bengaluru', 77.48, 12.86, 77.74, 13.08, 77.5946, 12.9716], hyderabad: ['Hyderabad', 78.33, 17.30, 78.58, 17.53, 78.4747, 17.3616],
  chennai: ['Chennai', 80.14, 12.92, 80.31, 13.17, 80.2707, 13.0827], kolkata: ['Kolkata', 88.26, 22.45, 88.46, 22.66, 88.3520, 22.5626],
  pune: ['Pune', 73.74, 18.44, 73.97, 18.62, 73.8553, 18.5195], ahmedabad: ['Ahmedabad', 72.48, 22.95, 72.68, 23.12, 72.5800, 23.0260],
  jaipur: ['Jaipur', 75.70, 26.78, 75.90, 27.00, 75.8190, 26.9180], lucknow: ['Lucknow', 80.86, 26.78, 81.05, 26.93, 80.9400, 26.8520],
};
export const cityAt = (lon, lat, pad = 0) => Object.keys(CITIES).find(k => { const c = CITIES[k]; return lon >= c[1] - pad && lon <= c[3] + pad && lat >= c[2] - pad && lat <= c[4] + pad; });
