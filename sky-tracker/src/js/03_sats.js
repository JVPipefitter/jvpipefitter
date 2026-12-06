/* ===================== SATELLITE DATABASE ===================== */
const SEL = { sat: null, obj: null, kind: null };
const { twoline2satrec, sgp4 } = SATJS;
const BAKED = window.__BAKED;
const GROUPS = {
  stations: { url: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle', maxAge: 2 * 3600e3, label: 'Stations' },
  visual: { url: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=tle', maxAge: 6 * 3600e3, label: 'Bright (visual)' },
  starship: { url: 'https://celestrak.org/NORAD/elements/gp.php?NAME=STARSHIP&FORMAT=tle', maxAge: 6 * 3600e3, label: 'Starship (name search)' },
  starlink: { url: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=tle', maxAge: 3 * 3600e3, label: 'Starlink' }
};
const DATA = {}; // group -> {t, src, text, n, epochNewest, epochOldest}
const GS = { stations: [], visual: [], starship: [], starlink: [] };
const SAT = { iss: null, css: null, byId: new Map() };
let PRIO = [], STARLINK = [], ALLSATS = [];
const ISS_HIDE = /^(POISK|ISS \(NAUKA\)|CSS \(WENTIAN\)|CSS \(MENGTIAN\)|ISS \(ZARYA\)|CSS \(TIANHE\))$/;
const STD_MAG = { iss: -1.8, css: -0.5, starlink: 6.8, other: 4.5, bright: null };

function parseTLE(text) {
  const L = (text || '').split(/\r?\n/), out = [];
  for (let i = 0; i + 2 < L.length; i++) {
    if (L[i + 1] && L[i + 2] && L[i + 1].charCodeAt(0) === 49 && L[i + 1].charCodeAt(1) === 32 && L[i + 2].charCodeAt(0) === 50 && L[i + 2].charCodeAt(1) === 32) {
      out.push([L[i].trim(), L[i + 1], L[i + 2]]); i += 2;
    }
  }
  return out;
}
const tick = () => new Promise(r => setTimeout(r, 0));
async function buildGroup(g, text) {
  const trip = parseTLE(text), out = [];
  let t0 = performance.now(), newest = 0, oldest = 1e18;
  for (let i = 0; i < trip.length; i++) {
    const [name, l1, l2] = trip[i];
    try {
      const rec = twoline2satrec(l1, l2);
      if (rec.error) continue;
      const epoch = (rec.jdsatepoch - 2440587.5) * 86400000;
      if (epoch > newest) newest = epoch; if (epoch < oldest) oldest = epoch;
      out.push({
        id: l1.substring(2, 7).trim(), name, rec, epoch, intl: l1.substring(9, 17).trim(), grp: g === 'starlink' ? 'starlink' : g,
        t0: -1e18, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ok: false, az: 0, el: -90, rng: 0, lat: 0, lon: 0, alt: 0, sunlit: false
      });
    } catch (e) { }
    if (i % 1500 === 1499 && performance.now() - t0 > 12) { await tick(); t0 = performance.now(); }
  }
  GS[g] = out;
  DATA[g] = Object.assign(DATA[g] || {}, { n: out.length, epochNewest: newest || null, epochOldest: oldest < 1e17 ? oldest : null });
  return out;
}
function classify() {
  const seen = new Set(); SAT.iss = SAT.css = null;
  const prio = [];
  const add = (s, grp) => { if (seen.has(s.id)) return; seen.add(s.id); s.grp = grp; s.M = STD_MAG[grp]; prio.push(s); };
  for (const s of GS.stations) {
    if (s.name === 'ISS (ZARYA)') { add(s, 'iss'); SAT.iss = s; }
    else if (s.name === 'CSS (TIANHE)') { add(s, 'css'); SAT.css = s; }
  }
  for (const s of GS.starship) { s.starship = true; add(s, 'other'); }
  for (const s of GS.stations) { if (!ISS_HIDE.test(s.name)) add(s, 'other'); }
  for (const s of GS.visual) add(s, 'bright');
  PRIO = prio; STARLINK = GS.starlink;
  // flag vehicles docked to a station (within 40 km of ISS/CSS right now) so they do not clutter picks/labels
  const t_ = Date.now(); const hosts = [SAT.iss, SAT.css].filter(Boolean).map(h_ => sgpAt(h_.rec, t_));
  for (const s of prio) { s.docked = false; if (s.grp !== 'other' && s.grp !== 'bright') continue; const r = sgpAt(s.rec, t_); if (!r) continue;
    for (const hp of hosts) if (hp && Math.hypot(r.position.x - hp.position.x, r.position.y - hp.position.y, r.position.z - hp.position.z) < 40) s.docked = true; }
  for (const s of STARLINK) { s.grp = 'starlink'; s.M = STD_MAG.starlink; }
  ALLSATS = PRIO.concat(STARLINK);
  SAT.byId = new Map(); for (const s of ALLSATS) SAT.byId.set(s.id, s);
}
const layerOn = s => LY()[s.grp];

function sgpAt(rec, t) {
  const r = sgp4(rec, (t / 86400000 + 2440587.5 - rec.jdsatepoch) * 1440);
  return (r && r.position && typeof r.position === 'object') ? r : null;
}
function refreshSat(s, t) {
  const r = sgpAt(s.rec, t);
  if (!r) { s.ok = false; s.t0 = t; return false; }
  const p = r.position, v = r.velocity;
  s.t0 = t; s.x = p.x; s.y = p.y; s.z = p.z; s.vx = v.x; s.vy = v.y; s.vz = v.z; s.ok = true; return true;
}
let slPtr = 0;
function stepSats(t, budgetMs) {
  for (const s of PRIO) if (Math.abs(t - s.t0) > 700 && (layerOn(s) || SEL.sat === s)) refreshSat(s, t);
  if (SEL.sat && SEL.sat.grp === 'starlink') refreshSat(SEL.sat, t);
  if (!LY().starlink) return;
  const n = STARLINK.length; if (!n) return;
  const deadline = performance.now() + budgetMs; let cnt = 0;
  while (cnt < n) {
    const s = STARLINK[slPtr]; slPtr = (slPtr + 1) % n; cnt++;
    if (Math.abs(t - s.t0) > 6000) { refreshSat(s, t); if ((cnt & 63) === 0 && performance.now() > deadline) break; }
  }
}
/* Per-frame projection of all enabled sats: ENU look angles + sub-point + sunlit */
const SUNF = { x: 0, y: 0, z: 0 };
function projectSats(t, needMap, needSky) {
  const g = gmst(t), cg = Math.cos(g), sg = Math.sin(g); sunVec(t, SUNF);
  const ox = OBS.x, oy = OBS.y, oz = OBS.z, E = OBS.E, N = OBS.N, U = OBS.U;
  const arr = ALLSATS;
  for (let i = 0; i < arr.length; i++) {
    const s = arr[i];
    if (!s.ok || !LY()[s.grp] || (s.docked && SEL.sat !== s)) { s.vis = false; continue; }
    const dt = (t - s.t0) / 1000;
    if (dt > 120 || dt < -120) { s.vis = false; continue; }
    s.vis = true;
    const x = s.x + s.vx * dt, y = s.y + s.vy * dt, z = s.z + s.vz * dt;
    const ex = x * cg + y * sg, ey = -x * sg + y * cg;
    const rx = ex - ox, ry = ey - oy, rz = z - oz;
    const rng = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const u = rx * U[0] + ry * U[1] + rz * U[2];
    s.rng = rng; s.sinEl = u / rng; s.el = Math.asin(s.sinEl) * R2D;
    if (s.el > -2 && needSky) {
      s.e = (rx * E[0] + ry * E[1]) / rng; s.n = (rx * N[0] + ry * N[1] + rz * N[2]) / rng; s.u = s.sinEl;
      s.az = wrap360(Math.atan2(s.e, s.n) * R2D);
    }
    if (needMap) {
      const r = Math.sqrt(ex * ex + ey * ey + z * z);
      s.lat = Math.asin(z / r) * R2D; s.lon = Math.atan2(ey, ex) * R2D; s.alt = r - 6371;
    }
    s.sunlit = !inShadow(x, y, z, SUNF);
    s.cx = x; s.cy = y; s.cz = z;
  }
}
function satSpeed(s) { return Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz); }
/* exact (non-extrapolated) state for one sat, for details */
function satExact(s, t) {
  const r = sgpAt(s.rec, t); if (!r) return null;
  const g = gmst(t), cg = Math.cos(g), sg = Math.sin(g), p = r.position, v = r.velocity;
  const ex = p.x * cg + p.y * sg, ey = -p.x * sg + p.y * cg, ez = p.z;
  const rx = ex - OBS.x, ry = ey - OBS.y, rz = ez - OBS.z, rng = Math.hypot(rx, ry, rz);
  const e = rx * OBS.E[0] + ry * OBS.E[1], n = rx * OBS.N[0] + ry * OBS.N[1] + rz * OBS.N[2], u = rx * OBS.U[0] + ry * OBS.U[1] + rz * OBS.U[2];
  const r0 = Math.hypot(ex, ey, ez);
  // geodetic lat (iterative) for alt
  let lat = Math.atan2(ez, Math.hypot(ex, ey)); for (let i = 0; i < 4; i++) { const sl = Math.sin(lat), Nn = RE / Math.sqrt(1 - E2 * sl * sl); lat = Math.atan2(ez + Nn * E2 * sl, Math.hypot(ex, ey)); }
  const sl = Math.sin(lat), Nn = RE / Math.sqrt(1 - E2 * sl * sl), alt = Math.hypot(ex, ey) / Math.cos(lat) - Nn;
  const sv = sunVec(t, {});
  return {
    az: wrap360(Math.atan2(e, n) * R2D), el: Math.asin(u / rng) * R2D, rng, speed: Math.hypot(v.x, v.y, v.z),
    lat: lat * R2D, lon: Math.atan2(ey, ex) * R2D, alt, sunlit: !inShadow(p.x, p.y, p.z, sv), p, v, g, sv
  };
}
function phaseAngle(p, g, sv) {
  const cg = Math.cos(g), sg = Math.sin(g);
  const ox = OBS.x * cg - OBS.y * sg, oy = OBS.x * sg + OBS.y * cg, oz = OBS.z;
  const dx = ox - p.x, dy = oy - p.y, dz = oz - p.z, d = Math.hypot(dx, dy, dz);
  return Math.acos(clamp((dx * sv.x + dy * sv.y + dz * sv.z) / d, -1, 1));
}

/* ===================== PASS PREDICTION ===================== */
const LK = { az: 0, el: 0, rng: 0 };
function lookAt(rec, t) {
  const r = sgpAt(rec, t); if (!r) return null;
  const g = gmst(t), cg = Math.cos(g), sg = Math.sin(g), p = r.position;
  const rx = p.x * cg + p.y * sg - OBS.x, ry = -p.x * sg + p.y * cg - OBS.y, rz = p.z - OBS.z;
  const rng = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const u = rx * OBS.U[0] + ry * OBS.U[1] + rz * OBS.U[2];
  LK.el = Math.asin(u / rng) * R2D; LK.rng = rng; LK.p = p; LK.g = g;
  LK.e = rx * OBS.E[0] + ry * OBS.E[1]; LK.n = rx * OBS.N[0] + ry * OBS.N[1] + rz * OBS.N[2];
  return LK;
}
function elAt(rec, t) { const l = lookAt(rec, t); return l ? l.el : -90; }
function azAt(rec, t) { const l = lookAt(rec, t); return l ? wrap360(Math.atan2(l.e, l.n) * R2D) : 0; }
function bisect(rec, a, b, rising) {
  for (let i = 0; i < 12 && b - a > 400; i++) { const m = (a + b) / 2, up = elAt(rec, m) > 0; if (up === rising) b = m; else a = m; }
  return (a + b) / 2;
}
function buildPass(sat, rise, set, ongoing) {
  const dur_ = set - rise, step = Math.max(3000, Math.min(10000, dur_ / 60));
  let maxEl = -90, tPeak = rise, visFirst = 0, visLast = 0, anyVis = false, bestMag = 99, bestMagEl = 0, darkPeak = false, sunlitAny = false, darkAny = false;
  const track = [], tkStep = dur_ / 22; let nextTk = rise;
  const sv = {};
  for (let t = rise; t <= set + 1; t += step) {
    const l = lookAt(sat.rec, t); if (!l) continue;
    if (l.el > maxEl) { maxEl = l.el; tPeak = t; }
    if (t >= nextTk) { track.push([Math.round(wrap360(Math.atan2(l.e, l.n) * R2D) * 10) / 10, Math.round(l.el * 10) / 10]); nextTk += tkStep; }
    sunVec(t, sv); const dark = sunAlt(t) < -6; const lit = !inShadow(l.p.x, l.p.y, l.p.z, sv);
    if (dark) darkAny = true; if (lit) sunlitAny = true;
    if (dark && lit && l.el >= 5) {
      if (!anyVis) { visFirst = t; anyVis = true; } visLast = t;
      if (sat.M != null) { const m = satMagnitude(sat.M, l.rng, phaseAngle(l.p, l.g, sv)); if (m < bestMag) { bestMag = m; bestMagEl = l.el; } }
    }
  }
  const lp = lookAt(sat.rec, tPeak); const peakAz = lp ? wrap360(Math.atan2(lp.e, lp.n) * R2D) : 0;
  const sunPeak = sunAlt(tPeak);
  const peakLit = lp ? !inShadow(lp.p.x, lp.p.y, lp.p.z, sunVec(tPeak, {})) : false;
  let why = '';
  if (!anyVis) why = sunPeak >= -6 ? (sunPeak > 0 ? 'Daylight' : 'Twilight (sun above −6°)') : (!peakLit ? 'In Earth\'s shadow' : 'Too low (<5°)');
  return {
    satId: sat.id, name: sat.name, grp: sat.grp, label: sat.label || sat.name, rise, set, peak: tPeak, maxEl, ongoing: !!ongoing,
    riseAz: azAt(sat.rec, rise + 500), setAz: azAt(sat.rec, set - 500), peakAz, visible: anyVis, visStart: visFirst, visEnd: visLast,
    mag: anyVis && bestMag < 90 ? bestMag : null, sunPeak, why, track
  };
}
function findPasses(sat, t0, t1, minEl, step) {
  step = step || 30000; const out = [];
  let prevT = t0, prevEl = elAt(sat.rec, t0), inPass = prevEl > 0, rise = inPass ? t0 : 0, ongoing = inPass;
  for (let t = t0 + step; t <= t1 + step; t += step) {
    const el = elAt(sat.rec, t);
    if (!inPass && prevEl <= 0 && el > 0) { rise = bisect(sat.rec, prevT, t, true); inPass = true; ongoing = false; }
    else if (inPass && prevEl > 0 && el <= 0) {
      const set = bisect(sat.rec, prevT, t, false), p = buildPass(sat, rise, set, ongoing);
      if (p.maxEl >= minEl) out.push(p); inPass = false;
    }
    prevT = t; prevEl = el;
  }
  return out;
}
/* Starlink train detection: tight clusters (by launch id) at the current instant */
function detectTrains(t) {
  const groups = new Map();
  for (const s of STARLINK) { const k = s.intl.substring(0, 5); let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(s); }
  const trains = [];
  for (const [k, arr] of groups) {
    if (arr.length < 6) continue;
    const pts = [];
    for (const s of arr) { const r = sgpAt(s.rec, t); if (r) { const p = r.position, m = Math.hypot(p.x, p.y, p.z); pts.push({ s, x: p.x / m, y: p.y / m, z: p.z / m, r: m }); } }
    if (pts.length < 6) continue;
    let mx = 0, my = 0, mz = 0; pts.forEach(p => { mx += p.x; my += p.y; mz += p.z; });
    const mm = Math.hypot(mx, my, mz); mx /= mm; my /= mm; mz /= mm;
    let sum = 0; pts.forEach(p => { p.a = Math.acos(clamp(p.x * mx + p.y * my + p.z * mz, -1, 1)); sum += p.a * p.a; });
    const rms = Math.sqrt(sum / pts.length) * R2D;
    const medAlt = pts.map(p => p.r - 6371).sort((a, b) => a - b)[pts.length >> 1];
    if (rms < 20) { // tight string
      pts.sort((a, b) => a.a - b.a);
      const rep = pts[0].s;
      trains.push({ key: k, n: pts.length, rms, alt: medAlt, rep, name: rep.name, label: 'Starlink train ' + k.replace(/^(\d\d)(\d+)$/, (m, y, n) => '20' + y + '-' + n) + ' (' + pts.length + ' sats)', spreadKm: rms * D2R * 6371 * 1.0 });
    }
  }
  trains.sort((a, b) => a.rms - b.rms);
  return trains.slice(0, 4);
}
const PASSES = { computedFor: '', t0: 0, list: [], trains: [], busy: false, progress: 0, best: null };
let passJob = 0;
async function computeAllPasses() {
  const job = ++passJob; PASSES.busy = true; PASSES.progress = 0; renderPasses();
  const t0 = Date.now(), t1 = t0 + 7 * 86400000, out = [];
  const targets = [];
  if (SAT.iss) targets.push({ sat: SAT.iss, key: 'iss', min: 10 });
  if (SAT.css) targets.push({ sat: SAT.css, key: 'css', min: 10 });
  const trains = STARLINK.length ? detectTrains(t0) : [];
  PASSES.trains = trains;
  for (const tr of trains) { tr.rep.label = tr.label; targets.push({ sat: tr.rep, key: 'trains', min: 10, train: tr }); }
  for (let i = 0; i < targets.length; i++) {
    await tick(); if (job !== passJob) return;
    const tg = targets[i]; const ps = findPasses(tg.sat, t0, t1, tg.min, 30000);
    ps.forEach(p => { p.key = tg.key; if (tg.train) { p.label = tg.train.label; p.train = tg.train; } });
    out.push(...ps); PASSES.progress = 0.5 * (i + 1) / targets.length;
  }
  if (job !== passJob) return;
  try { const sl = await computeStarlinkTonight(job); if (job !== passJob) return; out.push(...sl); PASSES.slCount = sl.length; } catch (e) { console.error('starlink scan', e); }
  out.sort((a, b) => a.peak - b.peak);
  PASSES.list = out; PASSES.t0 = t0; PASSES.busy = false;
  PASSES.computedFor = S.lat + ',' + S.lon;
  pickBestTonight();
  renderPasses();
}
function nextNightWindow(t) {
  // returns [start,end] of the current/next astronomical-ish night (sun < -6) from time t
  let a = t, step = 600000;
  const dark = x => sunAlt(x) < -6;
  let s = dark(a) ? a : null;
  if (s == null) { for (let x = a; x < a + 36 * 3600e3; x += step) if (dark(x)) { s = x; break; } }
  if (s == null) return null;
  let e = s; for (let x = s; x < s + 20 * 3600e3; x += step) { if (!dark(x)) break; e = x; }
  return [s, e];
}
function pickBestTonight() {
  const now = Date.now(); const w = nextNightWindow(now); PASSES.best = null; PASSES.night = w;
  if (!w) return;
  let best = null, bs = -1e9;
  for (const p of PASSES.list) {
    if (!p.visible || p.visEnd < now || p.visStart > w[1]) continue;
    if (p.key === 'trains' && !S.passFilter.trains) continue;
    const sc = (p.mag != null ? -p.mag : -6) * 1.0 + p.maxEl / 30 + (p.key === 'iss' ? 0.3 : 0);
    if (p.peak > w[1] + 3600e3 || p.peak < w[0] - 3600e3) continue;
    if (sc > bs) { bs = sc; best = p; }
  }
  PASSES.best = best;
}

/* Brightest Starlink passes in the next dark window: orbital-plane prefilter + coarse scan */
async function computeStarlinkTonight(job) {
  const now = Date.now(); const w = nextNightWindow(now); if (!w || !STARLINK.length) return [];
  const t0 = Math.max(now, w[0]), t1 = w[1]; if (t1 - t0 < 600000) return [];
  const tm = (t0 + t1) / 2, found = [];
  // observer inertial direction samples
  const NS_ = Math.max(8, Math.ceil((t1 - t0) / 300000)), obsDir = [];
  for (let k = 0; k <= NS_; k++) { const t = t0 + (t1 - t0) * k / NS_, th = gmst(t) + OBS.lonR; obsDir.push([OBS.cosP * Math.cos(th), OBS.cosP * Math.sin(th), OBS.sinP, t]); }
  let tstart = performance.now(), done = 0;
  for (const s of STARLINK) {
    if (job !== passJob) return [];
    done++;
    if (performance.now() - tstart > 25) { PASSES.progress = 0.5 + 0.5 * done / STARLINK.length; await tick(); tstart = performance.now(); }
    const r = sgpAt(s.rec, tm); if (!r) continue; const p = r.position, v = r.velocity;
    let nx = p.y * v.z - p.z * v.y, ny = p.z * v.x - p.x * v.z, nz = p.x * v.y - p.y * v.x; const nm = Math.hypot(nx, ny, nz); nx /= nm; ny /= nm; nz /= nm;
    const rr = Math.hypot(p.x, p.y, p.z), lam = Math.acos(clamp(6378 * Math.cos(10 * D2R) / rr, -1, 1)) - 10 * D2R, lim = Math.sin(lam);
    // contiguous intervals where observer is near the orbital plane
    let a = -1; const ivs = [];
    for (let k = 0; k <= NS_; k++) {
      const o = obsDir[k], near = Math.abs(o[0] * nx + o[1] * ny + o[2] * nz) <= lim;
      if (near && a < 0) a = Math.max(t0, o[3] - 300000); if (!near && a >= 0) { ivs.push([a, Math.min(t1, o[3] + 300000)]); a = -1; }
    }
    if (a >= 0) ivs.push([a, t1]);
    for (const [ia, ib] of ivs) {
      // coarse scan for el>25 (needs fine step because passes are short): 20 s
      let prev = elAt(s.rec, ia), maxEl = -90, tPk = ia;
      for (let t = ia + 20000; t <= ib; t += 20000) { const e = elAt(s.rec, t); if (e > maxEl) { maxEl = e; tPk = t; } prev = e; }
      if (maxEl < 25) continue;
      const lk = lookAt(s.rec, tPk); if (!lk) continue; const sv = sunVec(tPk, {});
      if (sunAlt(tPk) > -6 || inShadow(lk.p.x, lk.p.y, lk.p.z, sv)) continue;
      found.push({ s, tPk, maxEl, mag: satMagnitude(s.M, lk.rng, phaseAngle(lk.p, lk.g, sv)) });
    }
  }
  found.sort((a, b) => (b.maxEl - a.maxEl));
  // build full passes for the best 12 distinct
  const out = []; const seen = new Set();
  const buckets = new Set();
  for (const f of found) {
    if (out.length >= 12) break; if (seen.has(f.s.id)) continue;
    const bk = Math.floor(f.tPk / 1800000); if (buckets.has(bk) && found.length > 40) continue; buckets.add(bk); seen.add(f.s.id);
    const ps = findPasses(f.s, f.tPk - 600000, f.tPk + 600000, 20, 20000).filter(p => p.visible);
    if (ps.length) { ps[0].key = 'sl'; ps[0].label = f.s.name; out.push(ps[0]); }
  }
  return out;
}
const nextPassCache = new Map();
function nextPassFor(sat, t) {
  const key = sat.id + ':' + Math.floor(t / 600000);
  if (nextPassCache.has(key)) return nextPassCache.get(key);
  const ps = findPasses(sat, t, t + 48 * 3600e3, 5, 30000);
  const res = { first: ps[0] || null, vis: ps.find(p => p.visible) || null, upNow: elAt(sat.rec, t) > 0 };
  nextPassCache.set(key, res); if (nextPassCache.size > 60) nextPassCache.delete(nextPassCache.keys().next().value);
  return res;
}
