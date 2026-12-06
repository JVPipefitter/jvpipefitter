/* ===================== MAP VIEW ===================== */
const MAP = { cv: null, ctx: null, W: 0, H: 0, dpr: 1, scale: 1, cLon: -88, cLat: 30, follow: null, pick: [], tracks: new Map(), init: false };
const LAND = SD.land.map(p => p.map(q => [q[0] / 10, q[1] / 10]));
function resizeMap() {
  const cv = MAP.cv, r = cv.getBoundingClientRect(); MAP.dpr = Math.min(window.devicePixelRatio || 1, 2);
  MAP.W = Math.max(1, Math.round(r.width)); MAP.H = Math.max(1, Math.round(r.height));
  cv.width = Math.round(MAP.W * MAP.dpr); cv.height = Math.round(MAP.H * MAP.dpr); MAP.ctx.setTransform(MAP.dpr, 0, 0, MAP.dpr, 0, 0);
  if (!MAP.init && MAP.W > 50) { mapPreset('home'); MAP.init = true; }
}
function mapPreset(m) {
  MAP.follow = null;
  if (m === 'world') { MAP.scale = MAP.W / 360; MAP.cLon = 0; MAP.cLat = 15; }
  else if (m === 'home') { MAP.scale = MAP.W / 80; MAP.cLon = S.lon; MAP.cLat = S.lat; }
  else if (m === 'iss' || m === 'css') { MAP.follow = m; MAP.scale = MAP.W / 110; }
  clampMap();
}
function clampMap() {
  const minS = MAP.W / 360; MAP.scale = clamp(MAP.scale, minS, 40);
  MAP.cLat = clamp(MAP.cLat, -85, 85); MAP.cLon = wrap180(MAP.cLon);
}
const mx = lon => MAP.W / 2 + wrap180(lon - MAP.cLon) * MAP.scale;
const my = lat => MAP.H / 2 - (lat - MAP.cLat) * MAP.scale;
function trackFor(s, t) {
  let c = MAP.tracks.get(s.id);
  if (c && Math.abs(t - c.t) < 20000 && c.rate === T.rate) return c;
  const pts = [];
  for (let k = -45; k <= 100; k += 1) { // minutes, 60 s steps
    const tt = t + k * 60000, r = sgpAt(s.rec, tt); if (!r) continue; const g = gmst(tt), p = r.position;
    const ex = p.x * Math.cos(g) + p.y * Math.sin(g), ey = -p.x * Math.sin(g) + p.y * Math.cos(g);
    pts.push([Math.atan2(ey, ex) * R2D, Math.atan2(p.z, Math.hypot(ex, ey)) * R2D, k]);
  }
  c = { t, pts, rate: T.rate }; MAP.tracks.set(s.id, c); return c;
}
function drawMap(t) {
  const ctx = MAP.ctx, W = MAP.W, H = MAP.H, sc = MAP.scale;
  if (MAP.follow) { const s = MAP.follow === 'iss' ? SAT.iss : SAT.css; if (s && s.vis) { MAP.cLon = s.lon; MAP.cLat = s.lat; clampMap(); } }
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // ocean tint
  const offs = []; for (let k = -2; k <= 2; k++) { const x0 = W / 2 + (-180 - MAP.cLon + 360 * k) * sc, x1 = x0 + 360 * sc; if (x1 > -10 && x0 < W + 10) offs.push(360 * k); }
  const X = (lon, off) => W / 2 + (lon + off - MAP.cLon) * sc;
  // sea rect
  for (const off of offs) { ctx.fillStyle = '#04070d'; ctx.fillRect(X(-180, off), my(90), 360 * sc, 180 * sc); }
  // graticule
  if (S.map.grat) {
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1; ctx.beginPath();
    const step = sc > 6 ? 10 : 30;
    for (const off of offs) for (let lo = -180; lo <= 180; lo += step) { const x = X(lo, off); ctx.moveTo(x, my(90)); ctx.lineTo(x, my(-90)); }
    for (let la = -90; la <= 90; la += step) { ctx.moveTo(0, my(la)); ctx.lineTo(W, my(la)); }
    ctx.stroke();
  }
  // land
  ctx.fillStyle = '#0d1118'; ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 0.7;
  for (const off of offs) {
    ctx.beginPath();
    for (const poly of LAND) { for (let i = 0; i < poly.length; i++) { const x = X(poly[i][0], off), y = my(poly[i][1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); }
    ctx.fill(); ctx.stroke();
  }
  // terminator
  const sv = sunVec(t, SUNF), g = gmst(t); const sLon = wrap180((sv.ra - g) * R2D), sLat = sv.dec * R2D;
  if (S.map.term) {
    const dec = Math.abs(sv.dec) < 0.005 ? 0.005 : sv.dec; const pts = [];
    for (let lo = -180; lo <= 180; lo += 3) pts.push([lo, Math.atan(-Math.cos((lo - sLon) * D2R) / Math.tan(dec)) * R2D]);
    const edge = dec > 0 ? -90 : 90;
    ctx.fillStyle = 'rgba(0,0,10,.52)';
    for (const off of offs) {
      ctx.beginPath(); pts.forEach((p, i) => { const x = X(p[0], off), y = my(p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.lineTo(X(180, off), my(edge)); ctx.lineTo(X(-180, off), my(edge)); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.8; ctx.beginPath(); pts.forEach((p, i) => { const x = X(p[0], off), y = my(p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke();
    }
    // sun marker
    const sx = mx(sLon), sy = my(sLat); ctx.strokeStyle = 'rgba(255,240,190,.9)'; ctx.fillStyle = 'rgba(255,240,190,.9)';
    ctx.beginPath(); ctx.arc(sx, sy, 4, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(sx, sy, 8, 0, TAU); ctx.stroke();
  }
  MAP.pick.length = 0;
  // starlink dots
  if (LY().starlink) {
    for (let i = 0; i < STARLINK.length; i++) {
      const s = STARLINK[i]; if (!s.vis) continue;
      const x = mx(s.lon), y = my(s.lat); if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      ctx.fillStyle = s.sunlit ? 'rgba(200,225,255,.85)' : 'rgba(150,170,200,.4)'; ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
      if (sc > 4) MAP.pick.push({ x, y, w: 1.4, ref: s });
    }
  }
  // home
  { const x = mx(S.lon), y = my(S.lat); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 11, y); ctx.lineTo(x - 7, y); ctx.moveTo(x + 7, y); ctx.lineTo(x + 11, y); ctx.moveTo(x, y - 11); ctx.lineTo(x, y - 7); ctx.moveTo(x, y + 7); ctx.lineTo(x, y + 11); ctx.stroke(); drawMapLabel(ctx, 'HOME', x + 10, y - 8, 'rgba(255,255,255,.8)', 9); }
  // other & bright dots
  for (const s of PRIO) {
    if (!s.vis || s === SAT.iss || s === SAT.css) continue;
    const x = mx(s.lon), y = my(s.lat); if (x < -6 || x > W + 6 || y < -6 || y > H + 6) continue;
    ctx.strokeStyle = 'rgba(' + satColor(s) + ',.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, s.grp === 'other' ? 3 : 2, 0, TAU); ctx.stroke();
    if (s.grp === 'other' && sc > 2.5) drawMapLabel(ctx, s.name, x + 6, y + 3, 'rgba(' + satColor(s) + ',.8)', 9);
    MAP.pick.push({ x, y, w: 0.8, ref: s });
  }
  // ISS / CSS: footprint, track, marker
  for (const s of [SAT.css, SAT.iss]) {
    if (!s || !s.vis) continue; const col = satColor(s);
    if (S.map.track) {
      const tr = trackFor(s, t); let prev = null; ctx.lineWidth = 1.2;
      for (const off of offs) {
        prev = null;
        for (const p of tr.pts) {
          const x = X(p[0], off), y = my(p[1]);
          if (prev && Math.abs(p[0] - prev[0]) < 180) {
            ctx.strokeStyle = 'rgba(' + col + ',' + (p[2] <= 0 ? 0.35 : 0.85) + ')'; ctx.setLineDash(p[2] <= 0 ? [] : [5, 4]);
            ctx.beginPath(); ctx.moveTo(X(prev[0], off), my(prev[1])); ctx.lineTo(x, y); ctx.stroke();
          }
          prev = p;
        }
      }
      ctx.setLineDash([]);
    }
    if (S.map.foot && s.alt > 100) {
      const ang = Math.acos(RE / (RE + s.alt)), sl = Math.sin(s.lat * D2R), cl = Math.cos(s.lat * D2R), sa = Math.sin(ang), ca = Math.cos(ang);
      const fp = [];
      for (let b = 0; b <= 360; b += 4) {
        const br = b * D2R, lat2 = Math.asin(sl * ca + cl * sa * Math.cos(br)), dl = Math.atan2(Math.sin(br) * sa * cl, ca - sl * Math.sin(lat2));
        fp.push([s.lon + dl * R2D, lat2 * R2D]);
      }
      for (const off of offs) {
        ctx.beginPath(); fp.forEach((p, i) => { const x = W / 2 + (wrap180(s.lon - MAP.cLon) + (p[0] - s.lon) + off) * sc, y = my(p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath();
        ctx.fillStyle = 'rgba(' + col + ',.07)'; ctx.fill(); ctx.strokeStyle = 'rgba(' + col + ',.55)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    const x = mx(s.lon), y = my(s.lat);
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 22); gr.addColorStop(0, 'rgba(' + col + ',.5)'); gr.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = gr; ctx.fillRect(x - 22, y - 22, 44, 44);
    ctx.strokeStyle = 'rgba(' + col + ',1)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    drawMapLabel(ctx, (s.grp === 'iss' ? 'ISS' : 'TIANGONG') + '  ' + Math.round(s.alt) + ' km', x + 11, y - 9, '#fff', 11, 600);
    MAP.pick.push({ x, y, w: 0.35, ref: s });
    if (SEL.sat === s) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.stroke(); }
  }
  if (SEL.sat && SEL.sat.grp !== 'iss' && SEL.sat.grp !== 'css' && SEL.sat.vis) { const x = mx(SEL.sat.lon), y = my(SEL.sat.lat); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 10, 0, TAU); ctx.stroke(); drawMapLabel(ctx, SEL.sat.name, x + 12, y + 4, '#fff', 10); }
  // legend
  drawMapLabel(ctx, fDT(t) + ' ' + tzAbbr(t) + (T.live ? '' : '  (SIM)'), 12, H - 74 - (OBS.sinP * 0), 'rgba(255,255,255,.55)', 10);
}
function drawMapLabel(ctx, text, x, y, col, size, weight) {
  ctx.font = (weight || 400) + ' ' + (size || 10) + 'px -apple-system,Helvetica,Arial,sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y); ctx.fillStyle = col || '#fff'; ctx.fillText(text, x, y);
}
function initMapInput() {
  const cv = MAP.cv, ptrs = new Map(); let moved = false, start = null, pd = 0, ps = 1;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { moved = false; start = { x: e.clientX, y: e.clientY }; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pd = Math.hypot(a.x - b.x, a.y - b.y); ps = MAP.scale; moved = true; MAP.follow = null; }
  });
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pd > 0) { MAP.scale = ps * d / pd; clampMap(); } return; }
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) moved = true;
    if (moved) { MAP.follow = null; MAP.cLon -= dx / MAP.scale; MAP.cLat += dy / MAP.scale; clampMap(); }
  });
  cv.addEventListener('pointerup', e => {
    const had = ptrs.delete(e.pointerId);
    if (had && ptrs.size === 0 && !moved && start) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 1e9;
      for (const p of MAP.pick) { const d = Math.hypot(p.x - x, p.y - y) * p.w; if (d < bd && d < 26) { bd = d; best = p; } }
      if (best) selectSat(best.ref);
    }
    if (ptrs.size === 0) start = null;
  });
  cv.addEventListener('pointercancel', e => ptrs.delete(e.pointerId));
  cv.addEventListener('wheel', e => { e.preventDefault(); MAP.follow = null; MAP.scale *= (1 - e.deltaY * 0.001); clampMap(); }, { passive: false });
}
