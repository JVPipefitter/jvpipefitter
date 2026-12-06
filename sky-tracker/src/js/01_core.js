/* ===================== CORE ===================== */
const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
const TZ = 'America/Chicago';
const $ = (q, r) => (r || document).querySelector(q);
const $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(2)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const wrap360 = a => ((a % 360) + 360) % 360;
const wrap180 = a => { a = wrap360(a); return a > 180 ? a - 360 : a; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pad2 = n => (n < 10 ? '0' : '') + n;
const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass16 = az => CARD[Math.round(wrap360(az) / 22.5) % 16];
const compass8 = az => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(wrap360(az) / 45) % 8];

const F = {
  t: new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }),
  ts: new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', second: '2-digit' }),
  d: new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }),
  dl: new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' }),
  key: new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }),
  tz: new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'short', hour: 'numeric' }),
  dt: new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
};
const fT = ms => F.t.format(ms), fTS = ms => F.ts.format(ms), fD = ms => F.d.format(ms), fDL = ms => F.dl.format(ms), fDT = ms => F.dt.format(ms);
const dayKey = ms => F.key.format(ms);
function tzAbbr(ms) { const p = F.tz.formatToParts(ms).find(x => x.type === 'timeZoneName'); return p ? p.value : 'CT'; }
function ago(ms) {
  const s = Math.max(0, ms) / 1000;
  if (s < 90) return Math.round(s) + 's';
  if (s < 5400) return Math.round(s / 60) + ' min';
  if (s < 172800) return (s / 3600).toFixed(1) + ' h';
  return (s / 86400).toFixed(1) + ' d';
}
function dur(ms) { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + pad2(s % 60); }
function cdText(ms) {
  const neg = ms < 0; ms = Math.abs(ms); let s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400); s -= d * 86400; const hh = Math.floor(s / 3600); s -= hh * 3600; const m = Math.floor(s / 60); s -= m * 60;
  return (neg ? 'T+' : 'T–') + (d ? d + 'd ' : '') + pad2(hh) + ':' + pad2(m) + ':' + pad2(s);
}

/* ---- storage ---- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};
const idb = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      try {
        const r = indexedDB.open('skytracker', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { this.db = r.result; res(r.result); };
        r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
  },
  async get(k) { const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }); }
};
async function bigGet(k) {
  try { const v = await idb.get(k); if (v) return v; } catch (e) { }
  return LS.get('skt.big.' + k, null);
}
async function bigSet(k, v) {
  let ok = false;
  try { ok = await idb.set(k, v); } catch (e) { }
  if (!ok) ok = LS.set('skt.big.' + k, v);
  return ok;
}

/* ---- settings ---- */
const DEF = {
  lat: 41.5120, lon: -87.9656, elev: 200, trim: 0, alignAt: 0, alignDelta: 0, alignNoCompass: false, textScale: 1.3, density: 1, declOverride: null, fov: 65, night: false, camera: false,
  view: { full: false, planets: true, major: true, starlink: false, iss: true },
  layers: { iss: true, css: true, starlink: true, other: true, bright: false },
  sky: { stars: true, lines: true, names: true, mw: true, planets: true, grid: false, trails: true, labels: true, horizon: true },
  map: { track: true, foot: true, term: true, grat: true },
  passFilter: { iss: true, css: true, trains: true, sl: true, visOnly: false }
};
const S = (() => {
  const saved = LS.get('skt.settings.v2', {});
  const o = JSON.parse(JSON.stringify(DEF));
  for (const k in saved) { if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) && saved[k] && typeof saved[k] === 'object') Object.assign(o[k], saved[k]); else o[k] = saved[k]; }
  return o;
})();
const LYC = { iss: true, css: true, starlink: false, other: false, bright: false };
/* effective satellite layers: CLEAN mode follows the four big chips; ALL DETAILS follows the Layers sheet */
function LY() { if (S.view.full) return S.layers; const v = S.view; LYC.iss = v.iss; LYC.css = v.iss; LYC.starlink = v.starlink; return LYC; }
function saveSettings() { LS.set('skt.settings.v2', S); }

/* ---- sim time ---- */
const T = { anchorSim: Date.now(), anchorReal: Date.now(), rate: 1, live: true };
function simNow() { return T.live && T.rate === 1 ? Date.now() : T.anchorSim + (Date.now() - T.anchorReal) * T.rate; }
function setSim(ms, rate) { T.anchorSim = ms; T.anchorReal = Date.now(); if (rate != null) T.rate = rate; T.live = false; onTimeJump(); }
function setLive() { T.live = true; T.rate = 1; T.anchorSim = Date.now(); T.anchorReal = Date.now(); onTimeJump(); }
const timeListeners = [];
function onTimeJump() { timeListeners.forEach(f => f()); }

let toastTimer = 0;
function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms || 2600);
}
