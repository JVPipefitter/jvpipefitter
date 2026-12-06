/* ===================== SKY VIEW ===================== */
const SD = window.__SKYDATA;
const NS = SD.stars.length;
const starPos = new Float64Array(NS * 3), starC = new Float64Array(NS * 3);
const starCol = [], starRad = new Float32Array(NS);
function bvColor(bv) {
  const T_ = [[-0.3, 155, 176, 255], [0, 202, 215, 255], [0.3, 248, 247, 255], [0.6, 255, 244, 234], [0.9, 255, 210, 161], [1.5, 255, 204, 111], [2.0, 255, 157, 77]];
  bv = clamp(bv, -0.3, 2.0); let i = 0; while (i < T_.length - 2 && bv > T_[i + 1][0]) i++;
  const a = T_[i], b = T_[i + 1], f = (bv - a[0]) / (b[0] - a[0]);
  return [Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f), Math.round(a[3] + (b[3] - a[3]) * f)];
}
SD.stars.forEach((s, i) => { const c = bvColor(s[3] / 100); starCol.push(c.join(',')); starRad[i] = 0.55 + (5.4 - s[2] / 100) * 0.5; });
// constellation points
const conRaDec = [], CONS = SD.cons.map(c => ({
  id: c.id, name: c.name, c: c.c, polys: c.l.map(line => line.map(p => { conRaDec.push(p); return conRaDec.length - 1; }))
}));
const conPos = new Float64Array(conRaDec.length * 3), conC = new Float64Array(conRaDec.length * 3);
const conNamePos = new Float64Array(CONS.length * 3), conNameC = new Float64Array(CONS.length * 3);
// milky way
const MW = SD.mw.map(rings => rings.map(r => r.map(p => [p[0] / 10 < 0 ? p[0] / 10 + 360 : p[0] / 10, p[1] / 10])));
let mwN = 0; MW.forEach(rs => rs.forEach(r => mwN += r.length));
const mwPos = new Float64Array(mwN * 3), mwC = new Float64Array(mwN * 3);
let precT = -1e18;
function updatePrecession(ms) {
  if (Math.abs(ms - precT) < 2 * 86400e3) return; precT = ms;
  const P = precessionAngles(ms);
  for (let i = 0; i < NS; i++) precessVec(SD.stars[i][0] / 100, SD.stars[i][1] / 100, P, starPos, i);
  for (let i = 0; i < conRaDec.length; i++) precessVec(conRaDec[i][0] / 100, conRaDec[i][1] / 100, P, conPos, i);
  CONS.forEach((c, i) => { if (c.c) precessVec(c.c[0], c.c[1], P, conNamePos, i); });
  let k = 0; MW.forEach(rs => rs.forEach(r => r.forEach(p => { precessVec(p[0], p[1], P, mwPos, k++); })));
}

const SKY = {
  cv: null, ctx: null, W: 0, H: 0, dpr: 1, fov: S.fov, mode: 'drag', az: 180, alt: 35,
  Rt: [1, 0, 0], Up: [0, 0, 1], F: [0, 1, 0], fpx: 700, cx: 0, cy: 0, camAz: 0, camAlt: 0,
  lst: 0, cam: false, pick: [], needs: true, lastFrame: 0, target: null
};
const SNS = { // sensor state
  on: false, listening: false, got: false, abs: false, q: null, qd: null, R: null, psi: 0, psiInit: false, haveHeading: false, locked: false,
  chosen: '', acc: null, lastEvt: 0, rawHdg: null, noNorth: false, evts: 0, rate: 0, stillSince: 0, why: '', win: { n: 0, t0: 0, v: [] }, cand: null, candAt: 0, drift: 0,
  stdLast: null, outN: 0, outC: 0, outS: 0, nUpd: 0, nWin: 0, reinit: 0, winSrc: ''
};

function resizeSky() {
  const cv = SKY.cv, r = cv.getBoundingClientRect();
  SKY.dpr = Math.min(window.devicePixelRatio || 1, 2);
  SKY.W = Math.max(1, Math.round(r.width)); SKY.H = Math.max(1, Math.round(r.height));
  cv.width = Math.round(SKY.W * SKY.dpr); cv.height = Math.round(SKY.H * SKY.dpr);
  SKY.ctx.setTransform(SKY.dpr, 0, 0, SKY.dpr, 0, 0);
}
/* ---- orientation math ---- */
function matFromEuler(aDeg, bDeg, gDeg) {
  const a = aDeg * D2R, b = bDeg * D2R, g = gDeg * D2R;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  return [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg, sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg, -cb * sg, sb, cb * cg];
}
function qFromMat(m) {
  const t = m[0] + m[4] + m[8]; let w, x, y, z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; x = s / 4; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = s / 4; z = (m[5] + m[7]) / s; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = s / 4; }
  const n = Math.hypot(w, x, y, z); return [w / n, x / n, y / n, z / n];
}
function matFromQ(q) {
  const [w, x, y, z] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}
function qNlerp(a, b, k) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1;
  const r = [a[0] + (s * b[0] - a[0]) * k, a[1] + (s * b[1] - a[1]) * k, a[2] + (s * b[2] - a[2]) * k, a[3] + (s * b[3] - a[3]) * k];
  const n = Math.hypot(r[0], r[1], r[2], r[3]); return [r[0] / n, r[1] / n, r[2] / n, r[3] / n];
}
function screenAngle() {
  if (window.screen && screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}
/* camera basis (ENU) from device->ENU matrix, screen angle and true-north yaw correction psi (deg, CCW) */
function basisFromDeviceMatrix(R, scrDeg, psiDeg) {
  const th = scrDeg * D2R, c = Math.cos(th), s = Math.sin(th);
  const col = (m, j) => [m[j], m[3 + j], m[6 + j]];
  const X = col(R, 0), Y = col(R, 1), Z = col(R, 2);
  const Rt = [c * X[0] - s * Y[0], c * X[1] - s * Y[1], c * X[2] - s * Y[2]];
  const Up = [s * X[0] + c * Y[0], s * X[1] + c * Y[1], s * X[2] + c * Y[2]];
  const Fw = [-Z[0], -Z[1], -Z[2]];
  const p = psiDeg * D2R, cp = Math.cos(p), sp = Math.sin(p);
  const rot = v => [v[0] * cp - v[1] * sp, v[0] * sp + v[1] * cp, v[2]];
  return { Rt: rot(Rt), Up: rot(Up), F: rot(Fw) };
}
function basisFromAzAlt(azDeg, altDeg) {
  const a = azDeg * D2R, l = altDeg * D2R, sa = Math.sin(a), ca = Math.cos(a), sl = Math.sin(l), cl = Math.cos(l);
  return { F: [sa * cl, ca * cl, sl], Rt: [ca, -sa, 0], Up: [-sa * sl, -ca * sl, cl] };
}
/* ---- sensor handling (v2: gyro-relative rotation + gated, slowly-updated compass yaw correction) ----
   Orientation always comes from alpha/beta/gamma (a full rotation matrix, no Euler/yaw mixing).
   The ONLY thing the compass does is estimate one number: psi = yaw offset between the gyro's arbitrary reference
   frame and true north. psi is updated from circular-mean windows of webkitCompassHeading, and only when:
     - the reported accuracy is valid (not -1) and reasonable,
     - the phone is nearly still (angular rate small: iOS compass heading lags/low-passes while turning),
     - the phone is held upright (camera axis within ~35 deg of the horizon; the top-edge heading is only used when ~flat),
     - the window is tight (circular std small).
   Outlier windows are rejected; a persistent large disagreement (3 windows) re-initialises psi.
   After 'Align to object' psi is frozen (LOCK) and the user's correction lives in S.trim (persisted). */
const CAL = { roughUp: 0.45, settleMs: 1300, settleInitMs: 600, trendDeg: 2.5, maxAcc: 35, rateMax: 10, upright: 0.82, flat: 0.92, winMin: 16, winMs: 280, stdMax: 8, gain: 0.12, outlierDeg: 25, outlierN: 3 };
function circMean(c, s, n) { return { m: Math.atan2(s, c) * R2D, r: Math.hypot(c, s) / Math.max(1, n) }; }
function sensorReset(full) {
  SNS.win = { n: 0, t0: 0, v: [] }; SNS.outN = 0; SNS.outC = 0; SNS.outS = 0;
  if (full) { SNS.psiInit = false; SNS.locked = false; SNS.cand = null; SNS.drift = 0; SNS.nUpd = 0; SNS.stdLast = null; }
}
function sensorHeadingUpdate(R, H, acc, now) {
  const dec = declination();
  const bv = [-R[2], -R[5], -R[8]], tv = [R[1], R[4], R[7]];
  const bh = Math.hypot(bv[0], bv[1]), th = Math.hypot(tv[0], tv[1]);
  let why = '', src = '', val = 0;
  if (typeof acc === 'number' && acc < 0) why = 'compass uncalibrated (acc −1)';
  else if (typeof acc === 'number' && acc > CAL.maxAcc) why = 'compass accuracy poor (±' + Math.round(acc) + '°)';
  else if (SNS.rate > CAL.rateMax) why = 'moving';
  else if (now - SNS.stillSince < (SNS.psiInit ? CAL.settleMs : CAL.settleInitMs)) why = 'settling (compass lags the gyro after a turn)';
  else if (bh > CAL.upright) { src = 'back'; val = Math.atan2(bv[0], bv[1]) * R2D - H - dec; }
  else if (th > CAL.flat && R[8] > 0) { src = 'top'; val = Math.atan2(tv[0], tv[1]) * R2D - H - dec; }
  else if (!SNS.psiInit && bh > CAL.roughUp) { src = 'back'; val = Math.atan2(bv[0], bv[1]) * R2D - H - dec; SNS.rough = true; } // bootstrap only: phone tilted up 35-63 deg and no heading yet
  else why = 'tilted (compass not used)';
  SNS.why = why;
  if (why) { SNS.win.n = 0; SNS.win.v = []; return; }
  const w = SNS.win; if (w.n === 0) { w.t0 = now; w.v = []; }
  if (SNS.winSrc !== src && w.n > 0) { w.n = 0; w.v = []; w.t0 = now; }
  SNS.winSrc = src; SNS.chosen = src;
  w.v.push(val); w.n++;
  if (w.n < CAL.winMin || now - w.t0 < CAL.winMs) return;
  // robust circular mean: drop spikes (>20 deg from the first-pass mean), then recompute; std of the kept samples
  const vs = w.v; w.n = 0; w.v = [];
  const mean = a => { let c = 0, s_ = 0; for (const x of a) { c += Math.cos(x * D2R); s_ += Math.sin(x * D2R); } return circMean(c, s_, a.length); };
  let cm = mean(vs); const kept = vs.filter(x => Math.abs(wrap180(x - cm.m)) < 20);
  if (kept.length < vs.length * 0.7) { SNS.why = 'compass spiky'; return; }
  { const h = kept.length >> 1, a1 = mean(kept.slice(0, h)).m, a2 = mean(kept.slice(h)).m; if (Math.abs(wrap180(a2 - a1)) > (SNS.psiInit ? CAL.trendDeg : 4)) { SNS.why = 'compass still settling'; return; } }
  cm = mean(kept); const std = Math.sqrt(Math.max(0, -2 * Math.log(Math.max(1e-6, cm.r)))) * R2D; SNS.stdLast = std;
  if (std > CAL.stdMax) { SNS.why = 'compass noisy (σ ' + std.toFixed(1) + '°)'; return; }
  const m = wrap180(cm.m);
  if (src === 'back' && SNS.rough && SNS.psiInit && bh <= CAL.upright) return;
  if (src === 'top' && SNS.psiInit && Math.abs(wrap180(m - SNS.psi)) > 20) { SNS.why = 'top-edge heading disagrees; ignored'; return; }
  SNS.cand = m; SNS.candAt = now; SNS.nWin = (SNS.nWin || 0) + 1;
  if (!SNS.psiInit) { SNS.psi = m; SNS.psiInit = true; SNS.rough = bh <= CAL.upright && !(th > CAL.flat && R[8] > 0); SNS.drift = 0; SNS.nUpd = 1; SNS.initAt = now; return; }
  const d = wrap180(m - SNS.psi); SNS.drift = d;
  if (SNS.rough && (bh > CAL.upright || (th > CAL.flat && R[8] > 0)) && !SNS.locked) { SNS.psi = m; SNS.rough = false; SNS.drift = 0; return; } // first upright reading replaces a rough bootstrap
  if (SNS.locked) return; // user alignment wins; drift is only reported
  if (Math.abs(d) > CAL.outlierDeg) {
    SNS.outC += Math.cos(m * D2R); SNS.outS += Math.sin(m * D2R); SNS.outN++;
    if (SNS.outN >= CAL.outlierN) { // persistent disagreement (e.g. gyro frame reset): re-initialise from their circular mean
      const om = circMean(SNS.outC, SNS.outS, SNS.outN); if (om.r > 0.97) { SNS.psi = wrap180(om.m); SNS.drift = 0; SNS.reinit = (SNS.reinit || 0) + 1; }
      SNS.outN = 0; SNS.outC = 0; SNS.outS = 0;
    }
    return;
  }
  SNS.outN = 0; SNS.outC = 0; SNS.outS = 0;
  SNS.psi = wrap180(SNS.psi + d * CAL.gain); SNS.nUpd++;
}
function onOrient(e) {
  if (e.type === 'deviceorientation' && SNS.abs) return; // absolute stream wins
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  const now = performance.now();
  const isAbs = e.type === 'deviceorientationabsolute' || e.absolute === true;
  const R = matFromEuler(e.alpha, e.beta, e.gamma), q = qFromMat(R);
  // angular rate from the previous sample (smoothed)
  if (SNS.q && SNS.lastEvt) {
    const dt = (now - SNS.lastEvt) / 1000;
    if (dt > 0.002 && dt < 0.5) {
      const dot = Math.min(1, Math.abs(SNS.q[0] * q[0] + SNS.q[1] * q[1] + SNS.q[2] * q[2] + SNS.q[3] * q[3]));
      const inst = 2 * Math.acos(dot) * R2D / dt; SNS.rate = SNS.rate * 0.6 + inst * 0.4;
    }
  }
  if (SNS.rate > CAL.rateMax) SNS.stillSince = now;
  SNS.R = R; SNS.q = q; if (!SNS.qd) SNS.qd = q.slice();
  SNS.evts++; SNS.lastEvt = now;
  const H = e.webkitCompassHeading;
  if (typeof H === 'number' && isFinite(H) && H >= 0 && H <= 360) {
    SNS.rawHdg = H; SNS.acc = typeof e.webkitCompassAccuracy === 'number' ? e.webkitCompassAccuracy : null; SNS.haveHeading = true; SNS.noNorth = false;
    sensorHeadingUpdate(R, H, SNS.acc, now);
  } else if (isAbs) {
    SNS.abs = true; SNS.haveHeading = true; SNS.noNorth = false; SNS.psi = -declination(); SNS.psiInit = true; SNS.why = '';
  } else if (!SNS.haveHeading) { SNS.noNorth = true; }
  if (!SNS.got) { SNS.got = true; setSkyMode('sensor'); }
}
/* current total yaw applied to the gyro frame (deg, CCW) */
function yawTotal() { return SNS.psi + S.trim; }
/* heading status for the HUD pill: {txt, cls} */
function sensorStatus() {
  if (SKY.mode !== 'sensor') return null;
  if (SNS.abs) return { txt: 'ABS COMPASS', cls: 'ok' };
  if (!SNS.psiInit) return { txt: SNS.haveHeading ? 'HOLD STEADY' : 'NO NORTH', cls: 'bad' };
  const d = Math.abs(SNS.drift || 0), age = performance.now() - (SNS.candAt || 0);
  if (SNS.locked) return { txt: 'ALIGNED' + (age < 20000 && d >= 1 ? ' · Δ' + Math.round(d) + '°' : ''), cls: d > 8 && age < 20000 ? 'warn' : 'ok' };
  return { txt: (SNS.rough ? 'ROUGH · ' : '') + 'COMPASS' + (SNS.acc != null && SNS.acc >= 0 ? ' ±' + Math.round(SNS.acc) + '°' : ''), cls: SNS.rough || (SNS.acc != null && SNS.acc > 25) || d > 10 ? 'warn' : 'ok' };
}
function startSensors() {
  if (SNS.listening) return;
  SNS.listening = true; sensorReset(false);
  try { if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').catch(() => { }); } catch (e) { }
  if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient, true);
  window.addEventListener('deviceorientation', onOrient, true);
  setTimeout(() => { if (!SNS.got) { setSkyMode('drag'); toast('No motion sensor data — using touch to look around'); } }, 2500);
}
function stopSensors() {
  window.removeEventListener('deviceorientationabsolute', onOrient, true); window.removeEventListener('deviceorientation', onOrient, true);
  SNS.listening = false; SNS.got = false; SNS.qd = null; SNS.q = null; sensorReset(true);
}
function requestSensors() {
  const DOE = window.DeviceOrientationEvent;
  const secure = window.isSecureContext;
  if (DOE && typeof DOE.requestPermission === 'function') {
    DOE.requestPermission().then(r => {
      if (r === 'granted') { startSensors(); hideEnable(); }
      else { $('#enmsg').textContent = 'Motion access was denied. Close the app and reopen it (or Settings → Safari → Advanced/Privacy → Motion & Orientation Access), then try again. You can still look around by dragging.'; }
    }).catch(err => {
      $('#enmsg').textContent = 'Could not get motion permission: ' + (err && err.message || err) + (secure ? '' : ' (This page is not served over HTTPS, so iOS blocks the sensors.)');
    });
  } else if (DOE) { startSensors(); hideEnable(); }
  else { $('#enmsg').textContent = 'This browser exposes no motion sensors. Drag to look around.'; }
}
function hideEnable() { $('#enable').classList.remove('on'); LS.set('skt.enableSeen', true); }
function setSkyMode(m) {
  SKY.mode = m;
  const c = $('#skymode'); c.textContent = m === 'sensor' ? 'GYRO' : 'TOUCH'; c.classList.toggle('on', m === 'sensor');
  if (m === 'drag' && SNS.qd) { SKY.az = SKY.camAz; SKY.alt = SKY.camAlt; }
}
/* ---- alignment / calibration actions ---- */
const ALIGN = { on: false };
function alignNow() {
  if (SKY.mode !== 'sensor') { toast('Gyro mode needed to align'); return false; }
  const sel = selENU(); if (!sel) { toast('Pick a target to align on first'); return false; }
  if (Math.abs(SKY.camAlt) > 80) { toast('Tilt the phone down from straight up, then align'); return false; }
  const d = enuToAzAlt(sel.e, sel.n, sel.u), dAz = wrap180(d[0] - SKY.camAz), dAlt = d[1] - SKY.camAlt;
  S.trim = wrap180(S.trim - dAz); S.alignAt = Date.now(); S.alignDelta = +dAz.toFixed(1);
  S.alignNoCompass = !(SNS.psiInit || SNS.abs); // without a compass reference the offset is relative to a throw-away gyro frame: don't persist it
  if (!SNS.psiInit && !SNS.abs) SNS.psiInit = true;
  SNS.locked = true; SNS.lockAt = performance.now();
  saveSettings(); ALIGN.on = false; SNS.qd = SNS.q ? SNS.q.slice() : SNS.qd; // snap (no smoothing glide) to the corrected view
  const warn = Math.abs(dAlt) > 6 ? ' · pitch differs by ' + dAlt.toFixed(0) + '° (not centered?)' : '';
  toast('Aligned on ' + sel.name + ': turned view ' + (dAz >= 0 ? '+' : '') + dAz.toFixed(1) + '°' + warn + ' · compass locked', 4200);
  return true;
}
function resyncCompass() { SNS.locked = false; SNS.outN = 0; SNS.win = { n: 0, t0: 0, v: [] }; SNS.stillSince = performance.now(); toast('Compass unlocked — following the compass again'); }
function resetAlign() { S.trim = 0; S.alignAt = 0; S.alignDelta = 0; SNS.locked = false; saveSettings(); toast('Saved alignment cleared'); }
function reacquireHeading(why) { // gyro reference frames can reset when the page is backgrounded
  SNS.locked = false; SNS.psiInit = false; sensorReset(false); SNS.stillSince = performance.now(); SNS.qd = SNS.q ? SNS.q.slice() : null;
  if (SKY.mode === 'sensor') toast(why || 'Re-acquiring compass — hold the phone upright and steady for a moment', 3500);
}
/* ---- projection helpers ---- */
let PX = 0, PY = 0;
function camXYZ(e, n, u, o) {
  const R = SKY.Rt, U = SKY.Up, Fw = SKY.F;
  o[0] = e * R[0] + n * R[1] + u * R[2]; o[1] = e * U[0] + n * U[1] + u * U[2]; o[2] = e * Fw[0] + n * Fw[1] + u * Fw[2]; return o;
}
const TMP3 = [0, 0, 0], TMP3b = [0, 0, 0];
function projEnu(e, n, u) { // sets PX,PY; returns false if behind camera
  const x = e * SKY.Rt[0] + n * SKY.Rt[1] + u * SKY.Rt[2], y = e * SKY.Up[0] + n * SKY.Up[1] + u * SKY.Up[2], z = e * SKY.F[0] + n * SKY.F[1] + u * SKY.F[2];
  if (z <= 0.03) return false;
  PX = SKY.cx + SKY.fpx * x / z; PY = SKY.cy - SKY.fpx * y / z; return true;
}
const EPSZ = 0.04;
function segPath(ctx, ax, ay, az, bx, by, bz) {
  if (az < EPSZ && bz < EPSZ) return;
  if (az < EPSZ) { const t = (EPSZ - az) / (bz - az); ax += (bx - ax) * t; ay += (by - ay) * t; az = EPSZ; }
  else if (bz < EPSZ) { const t = (EPSZ - bz) / (az - bz); bx += (ax - bx) * t; by += (ay - by) * t; bz = EPSZ; }
  const f = SKY.fpx, cx = SKY.cx, cy = SKY.cy, x1 = cx + f * ax / az, y1 = cy - f * ay / az, x2 = cx + f * bx / bz, y2 = cy - f * by / bz;
  const W = SKY.W, H = SKY.H;
  if ((x1 < -50 && x2 < -50) || (x1 > W + 50 && x2 > W + 50) || (y1 < -50 && y2 < -50) || (y1 > H + 50 && y2 > H + 50)) return;
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
}
function polyClipPath(ctx, arr, start, n) { // polygon from cam coords arr[start*3..]
  const pts = []; let px_ = arr[(start + n - 1) * 3], py_ = arr[(start + n - 1) * 3 + 1], pz_ = arr[(start + n - 1) * 3 + 2];
  for (let i = 0; i < n; i++) {
    const x = arr[(start + i) * 3], y = arr[(start + i) * 3 + 1], z = arr[(start + i) * 3 + 2];
    const inC = z >= EPSZ, inP = pz_ >= EPSZ;
    if (inC !== inP) { const t = (EPSZ - pz_) / (z - pz_); pts.push([px_ + (x - px_) * t, py_ + (y - py_) * t, EPSZ]); }
    if (inC) pts.push([x, y, z]);
    px_ = x; py_ = y; pz_ = z;
  }
  if (pts.length < 3) return false;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], sx = SKY.cx + SKY.fpx * p[0] / p[2], sy = SKY.cy - SKY.fpx * p[1] / p[2];
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.closePath(); return true;
}
function eqMatrixToCam(lst, out) {
  const cT = Math.cos(lst), sT = Math.sin(lst), sp = OBS.sinP, cp = OBS.cosP;
  const Er = [-sT, cT, 0], Nr = [-sp * cT, -sp * sT, cp], Ur = [cp * cT, cp * sT, sp];
  const R = SKY.Rt, U = SKY.Up, Fw = SKY.F, rows = [R, U, Fw];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = rows[i][0] * Er[j] + rows[i][1] * Nr[j] + rows[i][2] * Ur[j];
  return out;
}
const MC = new Float64Array(9);
function transformArr(src, dst, n) {
  for (let i = 0; i < n; i++) {
    const x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2];
    dst[i * 3] = MC[0] * x + MC[1] * y + MC[2] * z; dst[i * 3 + 1] = MC[3] * x + MC[4] * y + MC[5] * z; dst[i * 3 + 2] = MC[6] * x + MC[7] * y + MC[8] * z;
  }
}
/* ---- label placement ---- */
let LBL = [];
function labelOK(x, y, w, hh) {
  for (let i = 0; i < LBL.length; i++) { const b = LBL[i]; if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + hh > b[1]) return false; }
  LBL.push([x, y, w, hh]); return true;
}
const TSC = () => S.textScale || 1.3;
const DENS = () => (S.density == null ? 1 : S.density);
function drawLabel(ctx, text, x, y, opts) {
  opts = opts || {}; const size = (opts.size || 11) * TSC(); ctx.font = (opts.weight || 500) + ' ' + size + 'px ' + (opts.mono ? 'ui-monospace,Menlo,monospace' : '-apple-system,Helvetica,Arial,sans-serif');
  const w = ctx.measureText(text).width, lx = opts.center ? x - w / 2 : x, ly = y;
  if (!opts.force && !labelOK(lx - 3, ly - size, w + 6, size + 5)) return false;
  if (opts.force) LBL.push([lx - 3, ly - size, w + 6, size + 5]);
  ctx.lineWidth = Math.max(3.5, size * 0.3); ctx.strokeStyle = 'rgba(0,0,0,.92)'; ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.strokeText(text, lx, ly);
  ctx.fillStyle = opts.color || '#fff'; ctx.fillText(text, lx, ly); return true;
}
function pick(kind, x, y, w, name, ref, extra) { SKY.pick.push({ kind, x, y, w, name, ref, extra }); }

/* ---- main sky render ---- */
const SATTRAIL = new Map();
function trailPoints(s, t) {
  const key = s.id; const c = SATTRAIL.get(key);
  if (c && Math.abs(t - c.t) < 1500 && c.rate === T.rate) return c.pts;
  const pts = []; const g0 = gmst(t);
  for (let k = -6; k <= 20; k++) {
    const tt = t + k * 15000, r = sgpAt(s.rec, tt); if (!r) continue;
    const g = gmst(tt), cg = Math.cos(g), sg = Math.sin(g), p = r.position;
    const rx = p.x * cg + p.y * sg - OBS.x, ry = -p.x * sg + p.y * cg - OBS.y, rz = p.z - OBS.z, rng = Math.hypot(rx, ry, rz);
    pts.push([(rx * OBS.E[0] + ry * OBS.E[1]) / rng, (rx * OBS.N[0] + ry * OBS.N[1] + rz * OBS.N[2]) / rng, (rx * OBS.U[0] + ry * OBS.U[1] + rz * OBS.U[2]) / rng, k]);
  }
  SATTRAIL.set(key, { t, pts, rate: T.rate }); return pts;
}
function drawSky(t, dt) {
  const ctx = SKY.ctx, W = SKY.W, H = SKY.H; LBL = []; SKY.pick.length = 0;
  if (!isFinite(SKY.az) || !isFinite(SKY.alt)) { SKY.az = 180; SKY.alt = 35; }
  // camera
  let scr = screenAngle();
  if (SKY.mode === 'sensor' && SNS.qd) {
    const k = 1 - Math.exp(-dt / 0.045); SNS.qd = qNlerp(SNS.qd, SNS.q, k);
    const B = basisFromDeviceMatrix(matFromQ(SNS.qd), scr, yawTotal());
    SKY.Rt = B.Rt; SKY.Up = B.Up; SKY.F = B.F;
  } else {
    const B = basisFromAzAlt(SKY.az, SKY.alt);
    // landscape/portrait irrelevant for drag mode
    SKY.Rt = B.Rt; SKY.Up = B.Up; SKY.F = B.F;
  }
  SKY.fpx = 0.5 * Math.max(W, H) / Math.tan(SKY.fov * D2R / 2); SKY.cx = W / 2; SKY.cy = H / 2;
  const F_ = SKY.F; SKY.camAz = wrap360(Math.atan2(F_[0], F_[1]) * R2D); SKY.camAlt = Math.asin(clamp(F_[2], -1, 1)) * R2D;
  const lst = gmst(t) + OBS.lonR; SKY.lst = lst;
  updatePrecession(t); updateEphemeris(t); eqMatrixToCam(lst, MC);
  const zf = clamp(1 + (65 / SKY.fov - 1) * 0.3, 0.85, 1.7);

  // background
  if (SKY.cam) ctx.clearRect(0, 0, W, H);
  else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
  // horizon half-plane coefficients: up-comp = a*(px-cx) + b*(cy-py) + c
  const ha = SKY.Rt[2] / SKY.fpx, hb = SKY.Up[2] / SKY.fpx, hc = SKY.F[2];

  // Milky Way
  const CL = !S.view.full; // CLEAN mode
  if (S.sky.mw && !SKY.cam && !CL) {
    transformArr(mwPos, mwC, mwN);
    let off = 0, lvl = 0; const alphas = [0.035, 0.03, 0.04, 0.05, 0.07];
    ctx.fillStyle = 'rgba(150,175,230,0.04)';
    MW.forEach((rings, fi) => {
      ctx.fillStyle = 'rgba(' + (140 + fi * 8) + ',' + (165 + fi * 6) + ',225,' + alphas[fi % 5] + ')';
      ctx.beginPath();
      rings.forEach(r => { polyClipPath(ctx, mwC, off, r.length); off += r.length; });
      ctx.fill('evenodd');
    });
  }
  // grid
  if (S.sky.grid && !CL) {
    ctx.strokeStyle = 'rgba(120,170,255,.16)'; ctx.lineWidth = 1; ctx.beginPath();
    const ring = (alt) => { let prev = null; for (let a = 0; a <= 360; a += 5) { const cl = Math.cos(alt * D2R), v = camXYZ(Math.sin(a * D2R) * cl, Math.cos(a * D2R) * cl, Math.sin(alt * D2R), [0, 0, 0]); if (prev) segPath(ctx, prev[0], prev[1], prev[2], v[0], v[1], v[2]); prev = v; } };
    ring(30); ring(60);
    for (let a = 0; a < 360; a += 30) { let prev = null; for (let al = 0; al <= 90; al += 5) { const cl = Math.cos(al * D2R), v = camXYZ(Math.sin(a * D2R) * cl, Math.cos(a * D2R) * cl, Math.sin(al * D2R), [0, 0, 0]); if (prev) segPath(ctx, prev[0], prev[1], prev[2], v[0], v[1], v[2]); prev = v; } }
    ctx.stroke();
  }
  // constellation lines
  transformArr(starPos, starC, NS);
  if (S.sky.lines && !CL) {
    transformArr(conPos, conC, conRaDec.length);
    ctx.strokeStyle = 'rgba(140,185,255,.46)'; ctx.lineWidth = 1.3; ctx.beginPath();
    for (const c of CONS) for (const poly of c.polys) for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1] * 3, b = poly[i] * 3; segPath(ctx, conC[a], conC[a + 1], conC[a + 2], conC[b], conC[b + 1], conC[b + 2]);
    }
    ctx.stroke();
  }
  // stars
  const f = SKY.fpx, cx = SKY.cx, cy = SKY.cy; const nameList = [];
  const starIter = CL ? (S.view.major ? MAJOR_IDX : []) : null, nStarIter = CL ? starIter.length : NS;
  for (let ii = 0; ii < nStarIter; ii++) {
    const i = CL ? starIter[ii] : ii;
    const z = starC[i * 3 + 2]; if (z < 0.05) continue;
    const x = cx + f * starC[i * 3] / z, y = cy - f * starC[i * 3 + 1] / z;
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
    const m = SD.stars[i][2] / 100, r = starRad[i] * zf * (CL ? 1.35 : 1), col = starCol[i];
    const a = clamp(0.5 + (5.3 - m) * 0.2, 0.45, 1);
    if (m < 1.6) { const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 5); gr.addColorStop(0, 'rgba(' + col + ',.35)'); gr.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = gr; ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10); }
    ctx.fillStyle = 'rgba(' + col + ',' + a + ')'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    const lab = SD.stars[i][4];
    if (lab && (CL || S.sky.names)) nameList.push([m, i, x, y, r, lab]);
    if (m < 3.6) pick('star', x, y, m < 2 ? 1 : 1.25, lab || ('Star (mag ' + m.toFixed(1) + ')'), i);
    else pick('star', x, y, 1.9, 'Star (mag ' + m.toFixed(1) + ')', i);
  }
  nameList.sort((a, b) => a[0] - b[0]);
  { // reserve space for high-priority labels (bodies, ISS/CSS, crosshair readout) so star names never collide with them
    for (const b of EPH.list) { if (b.e == null || b.alt < -3) continue; if (projEnu(b.e, b.n, b.u)) LBL.push([PX - 8, PY - 18, 130, 30]); }
    for (const s_ of [SAT.iss, SAT.css]) if (s_ && s_.vis && s_.el > -2 && s_.e !== undefined && projEnu(s_.e, s_.n, s_.u)) LBL.push([PX - 8, PY - 18, 120, 30]);
    LBL.push([cx - 30, cy - 30, 60, 60]); LBL.push([cx + 36, cy + 24, 240, 50]);
  }
  {
    const dn = DENS(), fv = SKY.fov;
    const magLim = (fv > 100 ? 1.3 : fv > 75 ? 2.0 : fv > 50 ? 2.7 : fv > 32 ? 3.4 : fv > 20 ? 4.0 : 5.5) + (dn - 1) * 0.7;
    const maxN = Math.round((W * H / 26000) * (0.55 + 0.45 * dn) + 2);
    let nDrawn = 0;
    for (const [m, i, x, y, r, lab] of nameList) {
      if (!CL && (m > magLim || nDrawn >= maxN)) continue;
      if (x < 6 || x > W - 30 || y < 60 || y > H - 70) continue;
      if (drawLabel(ctx, lab, x + r + 6, y + 6, { size: CL ? 15 : 12, weight: CL ? 700 : 600, color: m < 1.5 ? '#fff' : '#eaf1ff' })) nDrawn++;
    }
  }
  // constellation names (lowest priority label, drawn after star names so they never cover them)
  if (!CL && S.sky.lines && S.sky.names && SKY.fov < 110 && DENS() > 0) {
    transformArr(conNamePos, conNameC, CONS.length);
    for (let i = 0; i < CONS.length; i++) {
      const z = conNameC[i * 3 + 2]; if (z < 0.1 || !CONS[i].c) continue;
      const x = cx + f * conNameC[i * 3] / z, y = cy - f * conNameC[i * 3 + 1] / z;
      if (x < 30 || x > W - 30 || y < 70 || y > H - 80) continue;
      drawLabel(ctx, CONS[i].name.toUpperCase(), x, y, { size: 10.5, center: true, weight: 500, color: 'rgba(175,205,255,.92)' });
    }
  }
  // solar system
  const bodyXY = {};
  const planetsOn = CL ? S.view.planets : S.sky.planets;
  if (!planetsOn) for (const b of EPH.list) { const e = new Float64Array(3); eqToEnu(b.x, b.y, b.z, lst, e); b.e = e[0]; b.n = e[1]; b.u = e[2]; b.az = wrap360(Math.atan2(b.e, b.n) * R2D); b.alt = Math.asin(clamp(b.u, -1, 1)) * R2D; }
  if (planetsOn) {
    for (const b of EPH.list) {
      const e = new Float64Array(3); eqToEnu(b.x, b.y, b.z, lst, e); b.e = e[0]; b.n = e[1]; b.u = e[2];
      b.az = wrap360(Math.atan2(b.e, b.n) * R2D); b.alt = Math.asin(clamp(b.u, -1, 1)) * R2D;
      if (b.mag != null && b.mag > 6 && b.id !== 'Uranus' && b.id !== 'Neptune') continue;
      if (!projEnu(b.e, b.n, b.u)) continue;
      const x = PX, y = PY; bodyXY[b.id] = [x, y];
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) { pick('body', x, y, 0.6, b.nm, b); continue; }
      const below = b.alt < 0; ctx.globalAlpha = below ? 0.45 : 1;
      if (b.id === 'Sun') {
        const r = Math.max(8, 0.267 * D2R * SKY.fpx * 1.0);
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 6); gr.addColorStop(0, 'rgba(255,240,190,.55)'); gr.addColorStop(1, 'rgba(255,240,190,0)'); ctx.fillStyle = gr; ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
        ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      } else if (b.id === 'Moon') {
        const r = Math.max(7, 0.259 * D2R * SKY.fpx);
        drawMoon(ctx, x, y, r, b);
      } else {
        const r = clamp(1.8 + (2.2 - (b.mag == null ? 3 : b.mag)) * 0.55, 1.8, 5.5) * zf * (CL ? 1.5 : 1);
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 5); gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      drawLabel(ctx, b.nm.toUpperCase() + (b.mag != null && b.id !== 'Sun' && b.id !== 'Moon' ? '  ' + b.mag.toFixed(1) : ''), x + 12, y + 4, { size: CL ? 16 : 13, weight: 700, color: below ? 'rgba(255,255,255,.7)' : '#fff', force: true });
      pick('body', x, y, 0.5, b.nm, b);
    }
  }
  // ground shade + horizon
  if (S.sky.horizon) drawGround(ctx, ha, hb, hc, CL);
  if (CL) drawCompassStrip();
  // satellites
  if (layerCount() > 0) { computeClusters(t); drawSats(ctx, t, zf); }
  // crosshair + target id
  drawCrosshair(ctx);
  return bodyXY;
}
function layerCount() { return 1; }
function drawMoon(ctx, x, y, r, b) {
  const k = b.phaseFrac == null ? 1 : b.phaseFrac; const ph = (b.phaseAngle == null ? 0 : b.phaseAngle) * D2R;
  // direction to sun on screen
  let ang = 0; const sun = EPH.list.find(o => o.id === 'Sun');
  if (sun) {
    const m = camXYZ(b.e, b.n, b.u, [0, 0, 0]), s = camXYZ(sun.e || 0, sun.n || 0, sun.u || 0, [0, 0, 0]);
    // need sun ENU: compute
    const se = new Float64Array(3); eqToEnu(sun.x, sun.y, sun.z, SKY.lst, se); const sc = camXYZ(se[0], se[1], se[2], [0, 0, 0]);
    const d = m[0] * sc[0] + m[1] * sc[1] + m[2] * sc[2]; const px_ = sc[0] - d * m[0], py_ = sc[1] - d * m[1];
    ang = Math.atan2(-py_, px_);
  }
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const gr = ctx.createRadialGradient(0, 0, r, 0, 0, r * 4); gr.addColorStop(0, 'rgba(220,230,255,' + (0.25 * k) + ')'); gr.addColorStop(1, 'rgba(220,230,255,0)'); ctx.fillStyle = gr; ctx.fillRect(-r * 4, -r * 4, r * 8, r * 8);
  ctx.fillStyle = '#20242e'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#eef1f8'; ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
  const rx = Math.max(0.01, r * Math.abs(Math.cos(ph)));
  if (Math.cos(ph) >= 0) ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, 1.5 * Math.PI, false); else ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  ctx.restore();
}
function drawGround(ctx, ha, hb, hc, CL) {
  const W = SKY.W, H = SKY.H, cx = SKY.cx, cy = SKY.cy;
  // value(px,py) = ha*(px-cx) + hb*(cy-py) + hc ; below horizon when < 0
  const val = (px, py) => ha * (px - cx) + hb * (cy - py) + hc;
  const corners = [[0, 0], [W, 0], [W, H], [0, H]]; const poly = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4], va = val(a[0], a[1]), vb = val(b[0], b[1]);
    if (va < 0) poly.push(a);
    if ((va < 0) !== (vb < 0)) { const t = va / (va - vb); poly.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  if (poly.length >= 3) {
    ctx.fillStyle = SKY.cam ? 'rgba(0,0,0,.25)' : 'rgba(2,4,8,.74)'; ctx.beginPath(); poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
  }
  // horizon line + ticks + cardinals
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath();
  let prev = null;
  for (let a = 0; a <= 360; a += 2) { const v = camXYZ(Math.sin(a * D2R), Math.cos(a * D2R), 0, [0, 0, 0]); if (prev) segPath(ctx, prev[0], prev[1], prev[2], v[0], v[1], v[2]); prev = v; }
  ctx.stroke();
  if (CL) return; // clean mode: just the horizon line; compass strip replaces ticks/cardinals
  ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath();
  for (let a = 0; a < 360; a += 10) {
    const len = a % 30 === 0 ? 0.035 : 0.018, s = Math.sin(a * D2R), c = Math.cos(a * D2R);
    const v1 = camXYZ(s, c, 0, [0, 0, 0]), v2 = camXYZ(s * Math.cos(len * 3), c * Math.cos(len * 3), Math.sin(len * 3), [0, 0, 0]);
    segPath(ctx, v1[0], v1[1], v1[2], v2[0], v2[1], v2[2]);
  }
  ctx.stroke();
  for (let a = 0; a < 360; a += 15) {
    const card = a % 90 === 0, mid = a % 45 === 0;
    if (!card && !mid && !(a % 30 === 0 && SKY.fov < 70)) continue;
    const alt = 1.2, ca = Math.cos(alt * D2R); if (!projEnu(Math.sin(a * D2R) * ca, Math.cos(a * D2R) * ca, Math.sin(alt * D2R))) continue;
    if (PX < 10 || PX > SKY.W - 10) continue;
    const txt = card ? ['N', 'E', 'S', 'W'][a / 90] : mid ? compass8(a) : a + '°';
    ctx.font = (card ? '600 16px' : '400 11px') + ' -apple-system,Helvetica,sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(txt, PX, PY - 8);
    ctx.fillStyle = card ? (a === 0 ? '#fff' : 'rgba(255,255,255,.9)') : 'rgba(255,255,255,.6)'; ctx.fillText(txt, PX, PY - 8); ctx.textAlign = 'left';
  }
  // zenith marker
  if (projEnu(0, 0, 1)) { ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.moveTo(PX - 6, PY); ctx.lineTo(PX + 6, PY); ctx.moveTo(PX, PY - 6); ctx.lineTo(PX, PY + 6); ctx.stroke(); drawLabel(ctx, 'ZENITH', PX + 8, PY - 4, { size: 10, color: 'rgba(255,255,255,.8)' }); }
}
function satColor(s) { return s.grp === 'iss' ? '255,255,255' : s.grp === 'css' ? '255,226,160' : s.grp === 'other' ? '190,255,215' : s.grp === 'bright' ? '255,200,255' : '200,225,255'; }
function drawSats(ctx, t, zf) {
  const W = SKY.W, H = SKY.H, f = SKY.fpx, cx = SKY.cx, cy = SKY.cy;
  const night = sunAlt(t) < -3;
  // starlink dots w/ short velocity trails
  const CL = !S.view.full, SLN = [];
  if (LY().starlink) {
    ctx.lineWidth = 1;
    let nAbove = 0;
    for (let i = 0; i < STARLINK.length; i++) {
      const s = STARLINK[i]; if (!s.vis || s.el < 0) continue; nAbove++;
      const z = s.e * SKY.F[0] + s.n * SKY.F[1] + s.u * SKY.F[2]; if (z < 0.05) continue;
      const x = cx + f * (s.e * SKY.Rt[0] + s.n * SKY.Rt[1] + s.u * SKY.Rt[2]) / z, y = cy - f * (s.e * SKY.Up[0] + s.n * SKY.Up[1] + s.u * SKY.Up[2]) / z;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      const lit = s.sunlit && night, a = lit ? 0.95 : 0.35;
      if (CL && night && !s.sunlit) continue; // clean mode: only Starlinks you could actually see
      if (CL) SLN.push([Math.hypot(x - cx, y - cy), x, y, s]);
      if (S.sky.trails) {
        // velocity-based short trail (+-12 s) using ECI extrapolation
        const dt = (t - s.t0) / 1000;
        const g = gmst(t), cg = Math.cos(g), sg = Math.sin(g);
        const pr = (k) => { const d = dt + k, X = s.x + s.vx * d, Y = s.y + s.vy * d, Z = s.z + s.vz * d; const gk = g + 7.2921159e-5 * k; const c2 = Math.cos(gk), s2 = Math.sin(gk); const rx = X * c2 + Y * s2 - OBS.x, ry = -X * s2 + Y * c2 - OBS.y, rz = Z - OBS.z; const rg = Math.hypot(rx, ry, rz); return [(rx * OBS.E[0] + ry * OBS.E[1]) / rg, (rx * OBS.N[0] + ry * OBS.N[1] + rz * OBS.N[2]) / rg, (rx * OBS.U[0] + ry * OBS.U[1] + rz * OBS.U[2]) / rg]; };
        const a0 = pr(-4), a1 = pr(4);
        const c0 = camXYZ(a0[0], a0[1], a0[2], [0, 0, 0]), c1 = camXYZ(a1[0], a1[1], a1[2], [0, 0, 0]);
        ctx.strokeStyle = 'rgba(190,220,255,' + (a * 0.55) + ')'; ctx.beginPath(); segPath(ctx, c0[0], c0[1], c0[2], c1[0], c1[1], c1[2]); ctx.stroke();
      }
      if (s.cl) { ctx.fillStyle = 'rgba(255,236,190,1)'; ctx.fillRect(x - 2, y - 2, 4, 4); } else { const z_ = lit ? (CL ? 2.3 : 1.6) : 1.3; ctx.fillStyle = 'rgba(205,228,255,' + a + ')'; ctx.fillRect(x - z_, y - z_, z_ * 2, z_ * 2); }
      pick('sat', x, y, 1.15, s.name, s);
    }
    SKY.nStarlinkUp = nAbove;
    if (CL && SLN.length) { // highlight the nearest few (to the crosshair) with rings + names; cap = 4
      SLN.sort((p, q) => p[0] - q[0]);
      for (let k = 0; k < Math.min(4, SLN.length); k++) { const [d, x, y, s] = SLN[k]; if (d > Math.min(W, H) * 0.55) break; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.stroke(); ctx.strokeStyle = '#cfe6ff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.stroke(); drawLabel(ctx, s.name.replace('STARLINK-', 'SL-'), x + 13, y + 5, { size: 11.5, weight: 700, color: '#cfe6ff', force: k < 2 }); }
    }
    // clusters / probable trains: dashed ring + count label
    for (const c of CLUST.list) {
      if (!projEnu(c.e, c.n, c.u)) continue;
      const x = PX, y = PY, rr = Math.max(22, c.spread * D2R * f + 14);
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#ffe9b8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke(); ctx.restore();
      drawLabel(ctx, (c.frac >= 0.6 ? 'STARLINK TRAIN? ' : 'STARLINK GROUP ') + '×' + c.n_ + (c.frac >= 0.6 ? ' · ' + c.launch : ''), x, y - rr - 7, { size: 12, weight: 700, center: true, force: true, color: '#ffe9b8' });
      pick('cluster', x, y, 0.45, 'Starlink ×' + c.n_, c);
    }
  }
  // other sats
  for (const s of PRIO) {
    if (!s.vis || s.el < 0) continue; const isSel = SEL.sat === s;
    if (!projEnuCam(s)) { continue; }
    const x = PX, y = PY, col = satColor(s);
    const big = s.grp === 'iss' || s.grp === 'css';
    if (S.sky.trails && (big || isSel || s.grp === 'other')) {
      const pts = trailPoints(s, t); ctx.lineWidth = big ? 1.4 : 1; let prev = null;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], v = camXYZ(p[0], p[1], p[2], [0, 0, 0]);
        if (prev) { ctx.strokeStyle = 'rgba(' + col + ',' + (p[3] < 0 ? 0.35 : 0.8) + ')'; ctx.setLineDash(p[3] < 0 ? [] : [4, 4]); ctx.beginPath(); segPath(ctx, prev[0], prev[1], prev[2], v[0], v[1], v[2]); ctx.stroke(); }
        prev = v;
      }
      ctx.setLineDash([]);
    }
    if (x < -30 || x > W + 30 || y < -30 || y > H + 30) { pick('sat', x, y, 0.6, s.name, s); continue; }
    const lit = s.sunlit && sunAlt(t) < -3; const alpha = (lit || big) ? 1 : 0.55;
    if (big) {
      const r = (s.grp === 'iss' ? 5.5 : 4.5);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 4); gr.addColorStop(0, 'rgba(' + col + ',' + (0.4 * alpha) + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = gr; ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
      ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    } else {
      ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(x, y, s.grp === 'bright' ? 2.4 : 3, 0, TAU); ctx.stroke();
    }
    const lab = (s.grp === 'iss' ? 'ISS' : s.grp === 'css' ? 'TIANGONG' : s.name) + (big ? ' · ' + Math.round(s.el) + '°' : '');
    if (S.sky.labels || big || isSel) drawLabel(ctx, lab, x + 12, y + 5, { size: big ? (CL ? 17 : 14) : 10.5, weight: big ? 700 : 500, color: 'rgba(' + col + ',' + (lit || big ? 1 : 0.85) + ')', force: big || isSel });
    pick('sat', x, y, big ? 0.45 : 0.8, s.name, s);
    if (isSel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 13, 0, TAU); ctx.stroke(); }
  }
  // selected starlink ring
  if (SEL.sat && SEL.sat.grp === 'starlink' && SEL.sat.vis && SEL.sat.el > -1 && projEnuCam(SEL.sat)) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(PX, PY, 11, 0, TAU); ctx.stroke(); drawLabel(ctx, SEL.sat.name, PX + 15, PY + 5, { size: 13, weight: 700, force: true });
  }
}
const CLUST = { list: [], t: -1e18 };
function computeClusters(t) {
  if (Math.abs(t - CLUST.t) < 700) return; CLUST.t = t;
  for (let i = 0; i < STARLINK.length; i++) STARLINK[i].cl = false;
  CLUST.list = [];
  if (!LY().starlink || sunAlt(t) > -3) { if (SEL.kind === 'cluster') { SEL.kind = null; SEL.cluster = null; } return; }
  const P = []; for (const s of STARLINK) if (s.vis && s.el > 3 && s.sunlit && s.e !== undefined) P.push(s);
  const n = P.length, cosT = Math.cos(4 * D2R), nb = new Int32Array(n);
  for (let i = 0; i < n; i++) { const a = P[i]; for (let j = i + 1; j < n; j++) { const b = P[j]; if (a.e * b.e + a.n * b.n + a.u * b.u > cosT) { nb[i]++; nb[j]++; } } }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => nb[b] - nb[a]), used = new Uint8Array(n), out = [];
  for (const i of order) {
    if (used[i] || nb[i] < 4) continue; const a = P[i], mem = [i];
    for (let j = 0; j < n; j++) if (j !== i && !used[j]) { const b = P[j]; if (a.e * b.e + a.n * b.n + a.u * b.u > cosT) mem.push(j); }
    if (mem.length < 5) continue;
    let ce = 0, cn = 0, cu = 0; for (const j of mem) { used[j] = 1; ce += P[j].e; cn += P[j].n; cu += P[j].u; }
    const L = Math.hypot(ce, cn, cu); ce /= L; cn /= L; cu /= L;
    let spread = 0; const cnt = {}; for (const j of mem) { const b = P[j]; spread = Math.max(spread, Math.acos(clamp(b.e * ce + b.n * cn + b.u * cu, -1, 1)) * R2D); b.cl = true; const k = (b.intl || '').slice(0, 5); cnt[k] = (cnt[k] || 0) + 1; }
    let bk = '', bv = 0; for (const k in cnt) if (cnt[k] > bv) { bv = cnt[k]; bk = k; }
    const az = wrap360(Math.atan2(ce, cn) * R2D), el = Math.asin(clamp(cu, -1, 1)) * R2D;
    if (!((bv >= 5 && bv / mem.length >= 0.6) || mem.length >= 10)) { for (const j of mem) P[j].cl = false; continue; } // keep: same-launch strings, or very dense groups
    out.push({ e: ce, n: cn, u: cu, az, el, n_: mem.length, spread, frac: bv / mem.length, launch: bk ? (parseInt(bk.slice(0, 2), 10) < 57 ? '20' : '19') + bk.slice(0, 2) + '-' + bk.slice(2) : '', members: mem.map(j => P[j]) });
  }
  out.sort((a, b) => b.n_ * (b.frac >= 0.6 ? 2 : 1) - a.n_ * (a.frac >= 0.6 ? 2 : 1)); CLUST.list = out.slice(0, 6);
  if (SEL.kind === 'cluster' && SEL.cluster) { let best = null, bd = 9; for (const c of CLUST.list) { const d = Math.acos(clamp(c.e * SEL.cluster.e + c.n * SEL.cluster.n + c.u * SEL.cluster.u, -1, 1)) * R2D; if (d < bd) { bd = d; best = c; } } if (best) SEL.cluster = best; }
}
function projEnuCam(s) { return projEnu(s.e, s.n, s.u); }

/* ---- CLEAN mode helpers ---- */
const MAJOR_IDX = (() => { const a = []; for (let i = 0; i < NS; i++) if (SD.stars[i][4]) a.push(i); a.sort((p, q) => SD.stars[p][2] - SD.stars[q][2]); return a.slice(0, 25); })();
function drawCompassStrip() {
  const cv = $('#cstrip'); if (!cv) return; const w = cv.clientWidth, hh = cv.clientHeight; if (!w) return;
  const dpr = SKY.dpr; if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, hh);
  const ppd = 3.4, hdg = SKY.camAz; // pixels per degree
  c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, w, hh); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.strokeRect(.5, .5, w - 1, hh - 1);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let a = Math.floor((hdg - w / 2 / ppd) / 5) * 5; a <= hdg + w / 2 / ppd; a += 5) {
    const x = w / 2 + wrap180(a - hdg) * ppd + (Math.abs(wrap180(a - hdg)) > 90 ? 0 : 0); const aa = wrap360(a);
    if (Math.abs(a - hdg) > 180) continue;
    const card = aa % 90 === 0, mid = aa % 45 === 0, ten = aa % 10 === 0;
    c.strokeStyle = card ? '#fff' : 'rgba(255,255,255,.6)'; c.lineWidth = card ? 2 : 1; c.beginPath(); c.moveTo(x, hh); c.lineTo(x, hh - (card ? 11 : ten ? 7 : 4)); c.stroke();
    if (card || mid) { const t_ = card ? ['N', 'E', 'S', 'W'][aa / 90] : compass8(aa); c.font = (card ? '700 17px' : '600 12px') + ' -apple-system,Helvetica,sans-serif'; c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeText(t_, x, hh / 2 - 3); c.fillStyle = card ? (aa === 0 ? '#ff8a8a' : '#fff') : 'rgba(255,255,255,.85)'; c.fillText(t_, x, hh / 2 - 3); }
  }
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w / 2 - 6, 0); c.lineTo(w / 2 + 6, 0); c.lineTo(w / 2, 7); c.closePath(); c.fill();
}
/* selection / pointing */
function selENU() {
  if (SEL.kind === 'sat' && SEL.sat && SEL.sat.vis && SEL.sat.el > -2 && SEL.sat.e !== undefined) return { e: SEL.sat.e, n: SEL.sat.n, u: SEL.sat.u, el: SEL.sat.el, name: SEL.sat.name };
  if (SEL.kind === 'body' && SEL.body) { const b = EPH.list.find(o => o.id === SEL.body); if (b && b.e != null) return { e: b.e, n: b.n, u: b.u, el: b.alt, name: b.nm }; }
  if (SEL.kind === 'star' && SEL.star != null) { const i = SEL.star, e = new Float64Array(3); eqToEnu(starPos[i * 3], starPos[i * 3 + 1], starPos[i * 3 + 2], SKY.lst, e); const d = enuToAzAlt(e[0], e[1], e[2]); return { e: e[0], n: e[1], u: e[2], el: d[1], name: SD.stars[i][4] || 'Star' }; }
  if (SEL.kind === 'cluster' && SEL.cluster) { const c = SEL.cluster; return { e: c.e, n: c.n, u: c.u, el: c.el, name: 'Starlink ×' + c.n_ }; }
  return null;
}
function angSepTo(sel) { const F = SKY.F; const d = F[0] * sel.e + F[1] * sel.n + F[2] * sel.u; return Math.acos(clamp(d, -1, 1)) * R2D; }
function drawCrosshair(ctx) {
  const cx = SKY.cx, cy = SKY.cy;
  // nearest pick to center
  let best = null, bd = 1e9; const thr = 40;
  for (const p of SKY.pick) { const d = Math.hypot(p.x - cx, p.y - cy) * p.w; if (d < bd && d < thr) { bd = d; best = p; } }
  SKY.target = best;
  const r = best ? 20 : 15;
  const chPath = () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.moveTo(cx - r - 10, cy); ctx.lineTo(cx - r + 4, cy); ctx.moveTo(cx + r - 4, cy); ctx.lineTo(cx + r + 10, cy); ctx.moveTo(cx, cy - r - 10); ctx.lineTo(cx, cy - r + 4); ctx.moveTo(cx, cy + r - 4); ctx.lineTo(cx, cy + r + 10); };
  chPath(); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 4; ctx.stroke(); chPath(); ctx.strokeStyle = best ? '#fff' : 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.8; ctx.stroke();
  if (false) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - r - 8, cy); ctx.lineTo(cx - r + 3, cy); ctx.moveTo(cx + r - 3, cy); ctx.lineTo(cx + r + 8, cy); ctx.moveTo(cx, cy - r - 8); ctx.lineTo(cx, cy - r + 3); ctx.moveTo(cx, cy + r - 3); ctx.lineTo(cx, cy + r + 8); ctx.stroke(); }
  if (best) {
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(cx + r * 0.7, cy + r * 0.7); ctx.lineTo(cx + 34, cy + 34); ctx.lineTo(cx + 40, cy + 34); ctx.stroke();
    let txt = best.name; const ex = best.extra;
    if (best.kind === 'sat') txt += '  ·  ' + Math.round(best.ref.rng) + ' km';
    else if (best.kind === 'star') { if (txt.indexOf('(mag') < 0) txt += '  ·  mag ' + (SD.stars[best.ref][2] / 100).toFixed(1); }
    else if (best.kind === 'body' && best.ref.mag != null && best.ref.id !== 'Sun') txt += '  ·  mag ' + best.ref.mag.toFixed(1);
    { const fs_ = 15 * TSC() / 1.3 * 1.0; ctx.font = '700 ' + fs_ + 'px -apple-system,Helvetica,Arial,sans-serif'; const T_ = txt.toUpperCase(), w_ = ctx.measureText(T_).width, bx = Math.min(cx + 40, SKY.W - w_ - 18), by = cy + 30;
      ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(bx, by, w_ + 14, fs_ + 26); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.strokeRect(bx + .5, by + .5, w_ + 13, fs_ + 25);
      ctx.fillStyle = '#fff'; ctx.fillText(T_, bx + 7, by + fs_ + 1); ctx.font = '500 ' + (11 * TSC() / 1.3) + 'px -apple-system,Helvetica,Arial,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('TAP FOR DETAILS', bx + 7, by + fs_ + 17); }
  }
  // guidance arrow to selected object
  const sel = selENU();
  if (sel) {
    const v = camXYZ(sel.e, sel.n, sel.u, [0, 0, 0]);
    const onScreen = projEnu(sel.e, sel.n, sel.u) && PX > 20 && PX < SKY.W - 20 && PY > 80 && PY < SKY.H - 90;
    if (onScreen && sel.el > -2) { const pulse = 1 + 0.12 * Math.sin(performance.now() / 260); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(PX, PY, 24 * pulse, 0, TAU); ctx.stroke(); ctx.strokeStyle = ALIGN.on ? '#9ff0b6' : '#fff'; ctx.lineWidth = 2.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(PX, PY, 24 * pulse, 0, TAU); ctx.stroke(); ctx.setLineDash([]); drawLabel(ctx, sel.name.toUpperCase().slice(0, 18), PX, PY - 32, { size: 12, weight: 700, center: true, force: true, color: ALIGN.on ? '#9ff0b6' : '#fff' }); }
    if (!onScreen && sel.el > -2) {
      let ang = Math.atan2(-v[1], v[0]); if (v[2] < 0) ang = Math.atan2(-v[1], v[0]);
      const m = 44, ex = clamp(cx + Math.cos(ang) * 1000, m, SKY.W - m), ey = clamp(cy + Math.sin(ang) * 1000, 110, SKY.H - 110);
      const a2 = Math.atan2(ey - cy, ex - cx);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a2); ctx.scale(1.5, 1.5); ctx.strokeStyle = '#fff'; ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -10); ctx.lineTo(-4, 0); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      { const lx = clamp(ex - Math.cos(a2) * 46, 56, SKY.W - 56), ly = clamp(ey - Math.sin(a2) * 34, 100, SKY.H - 100); const ang_ = Math.round(angSepTo(sel)); drawLabel(ctx, sel.name.toUpperCase().slice(0, 16) + '  ' + ang_ + '°', lx, ly, { size: 12, weight: 700, center: true, force: true }); }
    }
  }
}
/* ---- DOM HUD ---- */
let hudT = 0;
function updateHud(now) {
  if (now - hudT < 100) return; hudT = now;
  $('#hdgNum').textContent = (Math.round(SKY.camAz) % 360) + '°';
  $('#hdgDir').textContent = compass16(SKY.camAz);
  $('#hdgAlt').textContent = 'ALT ' + (SKY.camAlt >= 0 ? '+' : '') + Math.round(SKY.camAlt) + '°';
  updateCalPill(); if (ALIGN.on) updateAlignBar(); $('#zval').textContent = Math.round(SKY.fov) + '°';
}
/* ---- input ---- */
function initSkyInput() {
  const cv = SKY.cv, ptrs = new Map(); let moved = false, startPt = null, pinchD = 0, pinchFov = 0;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { moved = false; startPt = { x: e.clientX, y: e.clientY }; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); pinchFov = SKY.fov; moved = true; }
  });
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinchD > 0) { SKY.fov = clamp(pinchFov * pinchD / d, 8, 100); S.fov = SKY.fov; } return; }
    if (startPt && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) > 7) moved = true;
    if (moved && SKY.mode === 'drag') {
      const k = SKY.fov / Math.max(SKY.W, SKY.H);
      SKY.az = wrap360(SKY.az - dx * k); SKY.alt = clamp(SKY.alt + dy * k, -89, 89);
    }
  });
  const up = e => {
    const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
    if (had && ptrs.size === 0 && !moved && startPt) tapAt(e.clientX - cv.getBoundingClientRect().left, e.clientY - cv.getBoundingClientRect().top);
    if (ptrs.size === 0) { startPt = null; saveSettings(); }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); });
  cv.addEventListener('wheel', e => { e.preventDefault(); SKY.fov = clamp(SKY.fov * (1 + e.deltaY * 0.001), 8, 100); S.fov = SKY.fov; }, { passive: false });
}
function tapAt(x, y) {
  let best = null, bd = 1e9;
  for (const p of SKY.pick) { const d = Math.hypot(p.x - x, p.y - y) * p.w; if (d < bd && d < 48) { bd = d; best = p; } }
  if (best) selectPick(best); else if (SEL.kind && !ALIGN.on) { /* keep */ closeCard(); }
}
function selectPick(p) {
  if (ALIGN.on) { const k = p.kind; if (k === 'sat' || k === 'body' || k === 'star') { setTarget(k, k === 'body' ? p.ref : p.ref); updateAlignBar(); return; } }
  if (p.kind === 'sat') selectSat(p.ref);
  else if (p.kind === 'body') { SEL.kind = 'body'; SEL.body = p.ref.id; SEL.sat = null; showCard(); }
  else if (p.kind === 'cluster') { SEL.kind = 'cluster'; SEL.cluster = p.ref; SEL.sat = null; SEL.body = null; showCard(); }
  else if (p.kind === 'star') { SEL.kind = 'star'; SEL.star = p.ref; SEL.sat = null; showCard(); }
}
function selectSat(s) { SEL.kind = 'sat'; SEL.sat = s; SEL.body = null; if (!s.ok || !s.vis) { try { refreshSat(s, simNow()); } catch (e) { } } showCard(); }
function lookAtSel() {
  const sel = selENU(); if (!sel) { toast('Below the horizon right now — see PASSES for when it rises'); return false; }
  const d = enuToAzAlt(sel.e, sel.n, sel.u); SKY.az = d[0]; SKY.alt = clamp(d[1], -80, 85); return true;
}
