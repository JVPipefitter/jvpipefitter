/* ===================== ASTRONOMY HELPERS ===================== */
const SATJS = window.satellite;
const RE = 6378.137, FLAT = 1 / 298.257223563, E2 = FLAT * (2 - FLAT);
function jdMs(ms) { return ms / 86400000 + 2440587.5; }
function gmst(ms) {
  const t = (jdMs(ms) - 2451545.0) / 36525.0;
  let s = -6.2e-6 * t * t * t + 0.093104 * t * t + (876600.0 * 3600 + 8640184.812866) * t + 67310.54841;
  s = ((s * D2R) / 240.0) % TAU; return s < 0 ? s + TAU : s;
}
/* Observer */
const OBS = { lat: 0, lon: 0, x: 0, y: 0, z: 0, E: [0, 0, 0], N: [0, 0, 0], U: [0, 0, 0], sinP: 0, cosP: 1, decl: 0 };
function setObserver(latDeg, lonDeg, elevM) {
  const p = latDeg * D2R, l = lonDeg * D2R, sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
  const N = RE / Math.sqrt(1 - E2 * sp * sp), hk = (elevM || 0) / 1000;
  OBS.lat = latDeg; OBS.lon = lonDeg; OBS.sinP = sp; OBS.cosP = cp; OBS.lonR = l;
  OBS.x = (N + hk) * cp * cl; OBS.y = (N + hk) * cp * sl; OBS.z = (N * (1 - E2) + hk) * sp;
  OBS.E = [-sl, cl, 0]; OBS.N = [-sp * cl, -sp * sl, cp]; OBS.U = [cp * cl, cp * sl, sp];
  try { OBS.decl = window.WMMDecl(latDeg, lonDeg, new Date()); } catch (e) { OBS.decl = -3.9; }
}
function declination() { return S.declOverride != null ? S.declOverride : OBS.decl; }

/* Sun (Meeus low-precision, ~0.01 deg) -> unit vector in mean equator/equinox of date */
const SUNV = { x: 0, y: 0, z: 0, ra: 0, dec: 0 };
function sunVec(ms, o) {
  o = o || SUNV;
  const n = jdMs(ms) - 2451545.0;
  const L = wrap360(280.460 + 0.9856474 * n), g = wrap360(357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  o.ra = ra; o.dec = dec; o.x = Math.cos(dec) * Math.cos(ra); o.y = Math.cos(dec) * Math.sin(ra); o.z = Math.sin(dec);
  return o;
}
function sunAlt(ms) {
  const s = sunVec(ms, {}); const H = gmst(ms) + OBS.lonR - s.ra;
  return Math.asin(OBS.sinP * Math.sin(s.dec) + OBS.cosP * Math.cos(s.dec) * Math.cos(H)) * R2D;
}
function inShadow(px, py, pz, s) {
  const d = px * s.x + py * s.y + pz * s.z;
  if (d >= 0) return false;
  const r2 = px * px + py * py + pz * pz;
  return (r2 - d * d) < 6371 * 6371;
}

/* Precession J2000 -> date; produce unit vectors */
function precessionAngles(ms) {
  const T_ = (jdMs(ms) - 2451545.0) / 36525.0;
  return {
    zeta: (2306.2181 * T_ + 0.30188 * T_ * T_ + 0.017998 * T_ * T_ * T_) / 3600 * D2R,
    z: (2306.2181 * T_ + 1.09468 * T_ * T_ + 0.018203 * T_ * T_ * T_) / 3600 * D2R,
    th: (2004.3109 * T_ - 0.42665 * T_ * T_ - 0.041833 * T_ * T_ * T_) / 3600 * D2R
  };
}
function precessVec(raDeg, decDeg, P, out, i) {
  const a0 = raDeg * D2R, d0 = decDeg * D2R;
  const cd = Math.cos(d0), sd = Math.sin(d0), ct = Math.cos(P.th), st = Math.sin(P.th);
  const A = cd * Math.sin(a0 + P.zeta), B = ct * cd * Math.cos(a0 + P.zeta) - st * sd, C = st * cd * Math.cos(a0 + P.zeta) + ct * sd;
  const ra = Math.atan2(A, B) + P.z, dec = Math.asin(C > 1 ? 1 : C < -1 ? -1 : C), cdd = Math.cos(dec);
  out[i * 3] = cdd * Math.cos(ra); out[i * 3 + 1] = cdd * Math.sin(ra); out[i * 3 + 2] = Math.sin(dec);
}
/* equatorial-of-date vector -> ENU given LST */
function eqToEnu(x, y, z, lst, o) {
  const cT = Math.cos(lst), sT = Math.sin(lst);
  const xp = x * cT + y * sT, yp = -x * sT + y * cT;
  o[0] = yp; o[1] = -xp * OBS.sinP + z * OBS.cosP; o[2] = xp * OBS.cosP + z * OBS.sinP; return o;
}
function enuToAzAlt(e, n, u) { return [wrap360(Math.atan2(e, n) * R2D), Math.asin(clamp(u, -1, 1)) * R2D]; }

/* Magnitude of a diffuse sphere satellite. M = magnitude at 1000 km range, 50% phase (90 deg) */
function satMagnitude(M, rangeKm, phaseRad) {
  const F_ = Math.sin(phaseRad) + (Math.PI - phaseRad) * Math.cos(phaseRad);
  return M + 5 * Math.log10(rangeKm / 1000) - 2.5 * Math.log10(Math.max(F_, 1e-4));
}

/* ---- Solar system via astronomy-engine ---- */
const BODIES = [
  { id: 'Sun', nm: 'Sun', col: '#fff3c4', r: 9 }, { id: 'Moon', nm: 'Moon', col: '#e8ecf4', r: 9 },
  { id: 'Mercury', nm: 'Mercury', col: '#d6cfc4', r: 2.6 }, { id: 'Venus', nm: 'Venus', col: '#fff6d8', r: 3.6 },
  { id: 'Mars', nm: 'Mars', col: '#ff8a5c', r: 3.2 }, { id: 'Jupiter', nm: 'Jupiter', col: '#ffe9c7', r: 3.8 },
  { id: 'Saturn', nm: 'Saturn', col: '#f3dca1', r: 3.4 }, { id: 'Uranus', nm: 'Uranus', col: '#a8f0f0', r: 2.2 },
  { id: 'Neptune', nm: 'Neptune', col: '#8aa8ff', r: 2.0 }
];
const EPH = { t: -1e18, list: [] };
function updateEphemeris(ms) {
  if (Math.abs(ms - EPH.t) < 1000) return;
  EPH.t = ms;
  const A = window.Astronomy; if (!A) return;
  const date = new Date(ms), obs = new A.Observer(OBS.lat, OBS.lon, S.elev || 0);
  const out = [];
  for (const b of BODIES) {
    try {
      const eq = A.Equator(b.id, date, obs, true, true);
      const ra = eq.ra * 15 * D2R, dec = eq.dec * D2R;
      let mag = null, extra = {};
      try {
        const il = A.Illumination(b.id, date); mag = il.mag; extra.phaseFrac = il.phase_fraction; extra.phaseAngle = il.phase_angle; extra.dist = il.helio_dist;
      } catch (e) { }
      if (b.id === 'Sun') mag = -26.7;
      if (b.id === 'Moon') { try { extra.phaseDeg = A.MoonPhase(date); } catch (e) { } }
      out.push({ ...b, ra, dec, x: Math.cos(dec) * Math.cos(ra), y: Math.cos(dec) * Math.sin(ra), z: Math.sin(dec), mag, distAu: eq.dist, ...extra });
    } catch (e) { }
  }
  EPH.list = out;
}
