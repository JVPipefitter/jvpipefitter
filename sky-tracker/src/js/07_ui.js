/* ===================== UI ===================== */
let TAB = 'sky';
const GRP_NAME = { iss: 'International Space Station', css: 'Tiangong (CSS)', starlink: 'Starlink', other: 'Station-group / other', bright: 'Bright object (visual group)' };
function showTab(t) {
  TAB = t;
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + t));
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $$('.sheet').forEach(s => s.classList.remove('on'));
  $('#top').style.display = '';
  if (t === 'sky') resizeSky(); if (t === 'map') resizeMap();
  if (t === 'passes') renderPasses(); if (t === 'launch') renderLaunches(); if (t === 'more') renderMore(true);
  if (t !== 'sky' && t !== 'map') { /* keep selection but hide card */ }
}
/* ---- info card ---- */
let cardTimer = 0;
function closeCard() { $('#card').classList.remove('on'); clearInterval(cardTimer); SEL.kind = null; SEL.sat = null; SEL.body = null; SEL.star = null; SEL.cluster = null; ALIGN.on = false; updateAlignBar(); }
function fmtRange(k) { return Math.round(k).toLocaleString('en-US') + ' km'; }
function kvBox(label, val, unit) { return h('div', null, h('small', null, label), h('b', null, val, unit ? h('i', null, ' ' + unit) : null)); }
function showCard() {
  const c = $('#card'); c.innerHTML = ''; c.classList.add('on');
  const x = h('button', { class: 'x', onclick: closeCard, 'aria-label': 'Close' }, '×'); c.append(x);
  if (SEL.kind === 'sat' && SEL.sat) {
    const s = SEL.sat;
    const title = s.grp === 'iss' ? 'ISS · Zarya' : s.grp === 'css' ? 'Tiangong · Tianhe' : s.name;
    c.append(h('h3', null, title), h('div', { class: 'sub' }, (GRP_NAME[s.grp] || s.grp) + ' · NORAD ' + s.id + ' · TLE ' + ago(Date.now() - s.epoch) + ' old'));
    c.append(h('div', { class: 'kv', id: 'cardkv' }));
    c.append(h('div', { id: 'cardnext', class: 'note' }, 'Computing next pass…'));
    const row = h('div', { style: 'margin-top:10px' });
    row.append(h('button', { class: 'btn sm', onclick: () => { if (TAB === 'sky') { if (!lookAtSel() || SKY.mode === 'sensor') toast('Follow the arrow to find it'); } else { showTab('sky'); } } }, 'FIND IN SKY'));
    row.append(h('button', { class: 'btn sm', onclick: () => { setTarget('sat', s); startAlign(); } }, 'ALIGN COMPASS HERE'));
    row.append(h('button', { class: 'btn sm', onclick: () => { showTab('map'); MAP.follow = null; if (SEL.sat && SEL.sat.vis) { MAP.cLon = SEL.sat.lon; MAP.cLat = SEL.sat.lat; MAP.scale = Math.max(MAP.scale, MAP.W / 110); clampMap(); } } }, 'SHOW ON MAP'));
    c.append(row);
    setTimeout(() => {
      const nx = $('#cardnext'); if (!nx || SEL.sat !== s) return;
      const r = nextPassFor(s, simNow()); nx.innerHTML = '';
      const p = r.vis || r.first;
      if (!p) { nx.textContent = 'No pass above 5° in the next 48 h.'; return; }
      nx.append(h('b', { style: 'color:#fff;letter-spacing:.14em;font-size:10px' }, (r.vis ? 'NEXT VISIBLE PASS' : 'NEXT PASS (NOT VISIBLE)') + ' '), fD(p.rise) + ' ' + fT(p.rise) + ' → peak ' + Math.round(p.maxEl) + '° ' + compass8(p.peakAz) + ' at ' + fT(p.peak) + ' → ' + fT(p.set) + ' ' + tzAbbr(p.set) + (p.mag != null ? ' · est. mag ' + p.mag.toFixed(1) : '') + (p.visible ? '' : ' · ' + p.why));
      nx.append(h('div', null, h('button', { class: 'btn sm', onclick: () => { setSim(p.peak - 90000, 1); showTab('sky'); toast('Time set to this pass — tap the clock to return to live'); } }, 'JUMP TO PASS')));
    }, 30);
  } else if (SEL.kind === 'body') {
    const b = EPH.list.find(o => o.id === SEL.body); if (!b) return;
    c.append(h('h3', null, b.nm), h('div', { class: 'sub' }, b.id === 'Sun' ? 'Star' : b.id === 'Moon' ? 'Natural satellite' : 'Planet'));
    c.append(h('div', { class: 'kv', id: 'cardkv' }));
    c.append(h('div', { class: 'note' }, 'Positions from astronomy-engine (topocentric, apparent).'));
    c.append(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn sm', onclick: () => { if (!lookAtSel() || SKY.mode === 'sensor') toast('Follow the arrow to find it'); } }, 'FIND IN SKY'),
      h('button', { class: 'btn sm', onclick: () => { setTarget('body', b); startAlign(); } }, 'ALIGN COMPASS HERE')));
  } else if (SEL.kind === 'star') {
    const st = SD.stars[SEL.star], si = SEL.star; c.append(h('h3', null, st[4] || 'Star'), h('div', { class: 'sub' }, 'Hipparcos catalog · mag ' + (st[2] / 100).toFixed(2)));
    c.append(h('div', { class: 'kv', id: 'cardkv' }));
    c.append(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn sm', onclick: () => { if (!lookAtSel() || SKY.mode === 'sensor') toast('Follow the arrow to find it'); } }, 'FIND IN SKY'), h('button', { class: 'btn sm', onclick: () => { setTarget('star', si); startAlign(); } }, 'ALIGN COMPASS HERE')));
  } else if (SEL.kind === 'cluster' && SEL.cluster) {
    const cl = SEL.cluster;
    c.append(h('h3', null, 'Starlink ' + (cl.frac >= 0.6 ? 'train? ' : 'group ') + '×' + cl.n_), h('div', { class: 'sub' }, cl.frac >= 0.6 ? 'mostly launch ' + cl.launch : 'mixed launches'));
    c.append(h('div', { class: 'kv', id: 'cardkv' }));
    c.append(h('div', { class: 'note' }, 'Sunlit Starlinks within a few degrees of each other. A freshly launched train looks like a string of 2nd–4th magnitude “pearls” moving together; older, spread-out groups are usually too faint for the naked eye.'));
    c.append(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn sm', onclick: () => { if (!lookAtSel() || SKY.mode === 'sensor') toast('Follow the arrow to find it'); } }, 'FIND IN SKY')));
  }
  updateCard(); clearInterval(cardTimer); cardTimer = setInterval(updateCard, 400);
}
function updateCard() {
  const kv = $('#cardkv'); if (!kv || !$('#card').classList.contains('on')) return; kv.innerHTML = '';
  const t = simNow();
  if (SEL.kind === 'sat' && SEL.sat) {
    const s = SEL.sat; const x = satExact(s, t); if (!x) { kv.append(h('div', null, 'Propagation failed (decayed / stale TLE)')); return; }
    const up = x.el > 0, night = sunAlt(t) < -6;
    const mag = (s.M != null && x.sunlit && up) ? satMagnitude(s.M, x.rng, phaseAngle(x.p, x.g, x.sv)) : null;
    kv.append(kvBox('ELEVATION', (x.el >= 0 ? '+' : '') + x.el.toFixed(1), '°'), kvBox('AZIMUTH', x.az.toFixed(0), '° ' + compass16(x.az)), kvBox('RANGE', Math.round(x.rng).toLocaleString('en-US'), 'km'),
      kvBox('ALTITUDE', Math.round(x.alt).toLocaleString('en-US'), 'km'), kvBox('SPEED', x.speed.toFixed(2), 'km/s'), kvBox('SUNLIT', x.sunlit ? 'YES' : 'ECLIPSED'));
    const stat = !up ? 'BELOW HORIZON' : (x.sunlit && night) ? 'VISIBLE NOW' : x.sunlit ? 'SUNLIT · SKY TOO BRIGHT' : 'IN EARTH SHADOW';
    kv.append(kvBox('STATUS', stat), kvBox('EST. MAG', mag != null ? mag.toFixed(1) : '—'), kvBox('SUB-POINT', x.lat.toFixed(1) + '°, ' + x.lon.toFixed(1) + '°'));
  } else if (SEL.kind === 'body') {
    const b = EPH.list.find(o => o.id === SEL.body); if (!b) return;
    kv.append(kvBox('ELEVATION', (b.alt >= 0 ? '+' : '') + b.alt.toFixed(1), '°'), kvBox('AZIMUTH', b.az.toFixed(0), '° ' + compass16(b.az)), kvBox('MAGNITUDE', b.mag != null ? b.mag.toFixed(1) : '—'));
    if (b.id === 'Moon') kv.append(kvBox('ILLUMINATED', Math.round((b.phaseFrac || 0) * 100), '%'), kvBox('DISTANCE', Math.round(b.distAu * 149597870.7).toLocaleString('en-US'), 'km'));
    else if (b.id !== 'Sun') kv.append(kvBox('ILLUMINATED', Math.round((b.phaseFrac || 0) * 100), '%'), kvBox('DISTANCE', b.distAu.toFixed(2), 'AU'));
  } else if (SEL.kind === 'cluster' && SEL.cluster) {
    const cl = SEL.cluster; kv.append(kvBox('ELEVATION', '+' + cl.el.toFixed(0), '°'), kvBox('AZIMUTH', cl.az.toFixed(0), '° ' + compass16(cl.az)), kvBox('SATELLITES', cl.n_), kvBox('SPREAD', cl.spread.toFixed(1), '°'));
  } else if (SEL.kind === 'star') {
    const i = SEL.star, e = new Float64Array(3); eqToEnu(starPos[i * 3], starPos[i * 3 + 1], starPos[i * 3 + 2], gmst(t) + OBS.lonR, e);
    const d = enuToAzAlt(e[0], e[1], e[2]);
    kv.append(kvBox('ELEVATION', (d[1] >= 0 ? '+' : '') + d[1].toFixed(1), '°'), kvBox('AZIMUTH', d[0].toFixed(0), '° ' + compass16(d[0])), kvBox('MAGNITUDE', (SD.stars[i][2] / 100).toFixed(2)));
  }
}
/* ---- find bar ---- */
let findSig = '';
const VIEW_CHIPS = [['planets', 'PLANETS'], ['major', 'MAJOR STARS'], ['starlink', 'STARLINK'], ['iss', 'ISS / TIANGONG']];
function applyViewClass() {
  document.body.classList.toggle('clean', !S.view.full); document.body.classList.toggle('full', !!S.view.full);
  const d = $('#detailbtn'); if (d) { d.textContent = S.view.full ? 'CLEAN VIEW' : 'ALL DETAILS'; d.classList.toggle('on', !!S.view.full); }
  findSig = ''; buildFindBar();
}
function toggleDetails() { S.view.full = !S.view.full; saveSettings(); applyViewClass(); toast(S.view.full ? 'All details: constellations, Milky Way, grid, every layer from the Layers sheet' : 'Clean view: only what you pick below', 2600); }
function buildFindBar() {
  const fb = $('#findbar');
  if (!S.view.full) { // CLEAN: four big toggle chips
    const sig = 'clean|' + VIEW_CHIPS.map(([k]) => +S.view[k]).join('');
    if (sig === findSig) return; findSig = sig; fb.innerHTML = '';
    for (const [k, label] of VIEW_CHIPS) {
      const b_ = h('button', { class: 'vchip' + (S.view[k] ? ' on' : ''), 'aria-pressed': S.view[k] ? 'true' : 'false' }, h('i', null, S.view[k] ? '●' : '○'), label);
      b_.onclick = () => { S.view[k] = !S.view[k]; saveSettings(); findSig = ''; buildFindBar(); if (k === 'starlink' && S.view[k]) toast('Starlink on — only sunlit ones are drawn at night; rings = tight groups', 3000); };
      fb.append(b_);
    }
    return;
  }
  const items = [];
  const base = [{ k: 'now', label: 'UP NOW ▴' }, { k: 'cal', label: 'CALIBRATE' }];
  if (SAT.iss) items.push({ k: 'sat', ref: SAT.iss, label: 'ISS' });
  if (SAT.css) items.push({ k: 'sat', ref: SAT.css, label: 'TIANGONG' });
  for (const b of EPH.list) if (b.id === 'Moon' || b.id === 'Venus' || b.id === 'Mars' || b.id === 'Jupiter' || b.id === 'Saturn') items.push({ k: 'body', ref: b, label: b.nm.toUpperCase() });
  const sig = SKY.mode + '|' + items.map(i => i.label + (i.k === 'sat' ? (i.ref.vis ? Math.round(i.ref.el) : 'x') : Math.round(i.ref.alt || 0))).join('|');
  if (sig === findSig) return; findSig = sig; fb.innerHTML = '';
  fb.append(h('button', { class: 'chip strong', onclick: openNow }, 'UP NOW ▴'));
  if (SKY.mode === 'sensor') fb.append(h('button', { class: 'chip strong', onclick: openCal }, 'CALIBRATE'));
  for (const it of items) {
    const el_ = it.k === 'sat' ? (it.ref.vis ? it.ref.el : null) : it.ref.alt;
    const chip = h('button', { class: 'chip' + (el_ != null && el_ > 0 ? '' : ''), style: 'opacity:' + (el_ != null && el_ > 0 ? 1 : 0.5) }, it.label + (el_ != null ? ' ' + (el_ > 0 ? '↑' + Math.round(el_) + '°' : '↓') : ''));
    chip.onclick = () => { if (ALIGN.on) { setTarget(it.k, it.k === 'sat' ? it.ref : it.ref); updateAlignBar(); return; } if (it.k === 'sat') selectSat(it.ref); else { SEL.kind = 'body'; SEL.body = it.ref.id; SEL.sat = null; showCard(); } if (SKY.mode === 'drag') lookAtSel(); };
    fb.append(chip);
  }
}
/* ---- layers sheet ---- */
function toggleRow(label, sub, getter, setter) {
  const tg = h('div', { class: 'tg' + (getter() ? ' on' : '') });
  const row = h('div', { class: 'sw', onclick: () => { setter(!getter()); tg.classList.toggle('on', getter()); saveSettings(); if (TAB === 'more') { } } }, h('div', null, label, sub ? h('small', null, sub) : null), tg);
  return row;
}
function openLayers() {
  const c = $('#sheet-layers'); c.innerHTML = ''; c.append(h('button', { class: 'x', onclick: () => c.classList.remove('on') }, '×'), h('h3', null, 'Layers'), h('div', { class: 'sub' }, 'what to draw'));
  const cnt = g => (g === 'iss' ? (SAT.iss ? 1 : 0) : g === 'css' ? (SAT.css ? 1 : 0) : PRIO.filter(s => s.grp === g).length);
  c.append(h('div', { class: 'note' }, S.view.full ? 'ALL DETAILS is on: these switches control the sky.' : 'CLEAN view is on: the four big chips on the sky screen control what is shown. Switch to ALL DETAILS to use the switches below.'), h('button', { class: 'btn sm', onclick: () => { toggleDetails(); openLayers(); } }, S.view.full ? 'BACK TO CLEAN VIEW' : 'SHOW ALL DETAILS'));
  c.append(toggleRow('ISS', '', () => S.layers.iss, v => S.layers.iss = v),
    toggleRow('Tiangong', SAT.css ? 'Chinese Space Station (CSS/Tianhe)' : 'not in current catalog pull', () => S.layers.css, v => S.layers.css = v),
    toggleRow('Starlink', STARLINK.length.toLocaleString('en-US') + ' satellites in catalog', () => S.layers.starlink, v => S.layers.starlink = v),
    toggleRow('Starship / other', (GS.starship.length ? GS.starship.length + ' Starship object(s) in catalog' : 'No Starship in public catalog') + ' · ' + cnt('other') + ' visiting vehicles & small sats', () => S.layers.other, v => S.layers.other = v),
    toggleRow('Other bright objects', cnt('bright') + ' brightest (CelesTrak "visual": rocket bodies, big sats)', () => S.layers.bright, v => S.layers.bright = v));
  c.append(h('div', { class: 'sec' }, 'View'));
  const fovRow = h('div', null, h('label', { class: 'f', id: 'fovLbl' }, 'FIELD OF VIEW ' + Math.round(SKY.fov) + '°  (smaller = zoomed in)'), h('input', { type: 'range', min: 10, max: 110, step: 1, value: Math.round(SKY.fov), oninput: e => { SKY.fov = +e.target.value; S.fov = SKY.fov; $('#fovLbl').textContent = 'FIELD OF VIEW ' + Math.round(SKY.fov) + '°  (smaller = zoomed in)'; }, onchange: saveSettings }));
  c.append(fovRow);
  const seg = (label, opts, get, set) => { const row = h('div', { class: 'chips' }, h('span', { class: 'note', style: 'align-self:center;min-width:92px' }, label)); const btns = []; opts.forEach(([l, v]) => { const b_ = h('button', { class: 'btn sm' + (get() === v ? ' on' : ''), onclick: () => { set(v); saveSettings(); btns.forEach(x => x.classList.remove('on')); b_.classList.add('on'); } }, l); btns.push(b_); row.append(b_); }); return row; };
  c.append(seg('TEXT SIZE', [['NORMAL', 1.1], ['LARGE', 1.3], ['XL', 1.6], ['XXL', 1.9]], () => S.textScale, v => S.textScale = v), seg('LABELS', [['FEWER', 0], ['MEDIUM', 1], ['MORE', 2]], () => S.density, v => S.density = v));
  c.append(h('div', { class: 'sec' }, 'Sky'));
  [['stars', 'Constellation lines', 'lines'], ['names', 'Star & constellation names', 'names'], ['mw', 'Milky Way', 'mw'], ['planets', 'Sun · Moon · planets', 'planets'], ['grid', 'Alt-az grid', 'grid'], ['trails', 'Satellite trails', 'trails'], ['labels', 'Satellite labels', 'labels'], ['horizon', 'Horizon & ground', 'horizon']].forEach(([_, l, k]) => c.append(toggleRow(l, '', () => S.sky[k], v => S.sky[k] = v)));
  c.append(h('div', { class: 'sec' }, 'Map'));
  [['Ground tracks', 'track'], ['Footprints', 'foot'], ['Day/night terminator', 'term'], ['Graticule', 'grat']].forEach(([l, k]) => c.append(toggleRow(l, '', () => S.map[k], v => S.map[k] = v)));
  c.append(h('p', { class: 'note' }, 'Honest note: Starship test flights are mostly suborbital and are not in the public orbital catalog, so nothing is drawn for them. If an orbital Starship object ever appears in CelesTrak it will show up here automatically. Starship flights are tracked in the LAUNCH tab as countdowns only.'));
  c.classList.add('on');
}
/* ---- time sheet ---- */
function openTime() {
  const c = $('#sheet-time'); c.innerHTML = ''; c.append(h('button', { class: 'x', onclick: () => c.classList.remove('on') }, '×'), h('h3', { id: 'tsBig' }, ''), h('div', { class: 'sub', id: 'tsSub' }, ''));
  const off = Math.round((simNow() - Date.now()) / 60000);
  const sl = h('input', { type: 'range', min: -1440, max: 10080, step: 5, value: clamp(off, -1440, 10080), id: 'tsRange' });
  sl.oninput = () => { setSim(Date.now() + (+sl.value) * 60000, T.rate); updateTimeSheet(); };
  c.append(sl, h('div', { class: 'row', style: 'justify-content:space-between;font-size:10px;color:var(--dim);letter-spacing:.15em' }, h('span', null, '−24 H'), h('span', null, 'NOW'), h('span', null, '+7 DAYS')));
  const r1 = h('div', { class: 'chips' });
  r1.append(h('button', { class: 'btn sm', onclick: () => { setLive(); updateTimeSheet(); } }, 'NOW'),
    h('button', { class: 'btn sm', onclick: () => { gotoTonight(); updateTimeSheet(); } }, 'TONIGHT'),
    h('button', { class: 'btn sm', onclick: () => { setSim(simNow() - 3600e3, T.rate); updateTimeSheet(); } }, '−1 H'),
    h('button', { class: 'btn sm', onclick: () => { setSim(simNow() + 3600e3, T.rate); updateTimeSheet(); } }, '+1 H'),
    h('button', { class: 'btn sm', onclick: () => { setSim(simNow() + 86400e3, T.rate); updateTimeSheet(); } }, '+1 D'));
  c.append(r1);
  const r2 = h('div', { class: 'chips' }); r2.append(h('span', { class: 'note', style: 'align-self:center' }, 'SPEED'));
  [[0, '⏸'], [1, '×1'], [10, '×10'], [60, '×60'], [600, '×600']].forEach(([r, l]) => r2.append(h('button', { class: 'btn sm' + (T.rate === r && !T.live ? '' : ''), onclick: () => { if (r === 1 && Math.abs(simNow() - Date.now()) < 2000) { setLive(); } else setSim(simNow(), r); updateTimeSheet(); } }, l)));
  c.append(r2); c.classList.add('on'); updateTimeSheet();
}
function updateTimeSheet() {
  const c = $('#sheet-time'); if (!c.classList.contains('on')) return; const t = simNow();
  $('#tsBig').textContent = fD(t) + ' · ' + fTS(t) + ' ' + tzAbbr(t);
  $('#tsSub').textContent = (T.live ? 'LIVE' : 'SIMULATED' + (T.rate !== 1 ? ' · ×' + T.rate : '')) + ' · Sun ' + sunAlt(t).toFixed(1) + '° · America/Chicago';
  const sl = $('#tsRange'); if (sl && document.activeElement !== sl) sl.value = clamp(Math.round((t - Date.now()) / 60000), -1440, 10080);
}
function gotoTonight() {
  const now = Date.now(); const w = nextNightWindow(now);
  if (!w) { toast('No darkness found in next 36 h'); return; }
  if (w[0] <= now) { setLive(); toast('It is already dark — showing now'); } else { setSim(w[0] + 10 * 60000, 1); toast('Jumped to dusk +10 min'); }
}
function updateClock() {
  const t = simNow(); const chip = $('#clockchip');
  $('#clockTxt').textContent = (T.live ? '' : 'SIM ') + (T.live ? fT(t) : fDT(t)) + ' ' + tzAbbr(t) + (!T.live && T.rate !== 1 ? ' ×' + T.rate : '');
  chip.classList.toggle('sim', !T.live);
}

/* ---- passes tab ---- */
function miniPass(canvas, p) {
  const c = canvas.getContext('2d'), s = canvas.width, r = s / 2 - 6; c.clearRect(0, 0, s, s);
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1;
  for (const f of [1, 0.66, 0.33]) { c.beginPath(); c.arc(s / 2, s / 2, r * f, 0, TAU); c.stroke(); }
  c.beginPath(); c.moveTo(s / 2, s / 2 - r); c.lineTo(s / 2, s / 2 + r); c.moveTo(s / 2 - r, s / 2); c.lineTo(s / 2 + r, s / 2); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '9px sans-serif'; c.textAlign = 'center'; c.fillText('N', s / 2, 8);
  const pt = (az, el) => { const rr = r * (90 - el) / 90, a = az * D2R; return [s / 2 + rr * Math.sin(a), s / 2 - rr * Math.cos(a)]; };
  c.strokeStyle = p.visible ? '#fff' : 'rgba(255,255,255,.55)'; c.lineWidth = p.visible ? 2 : 1.2; c.beginPath();
  p.track.forEach((q, i) => { const xy = pt(q[0], Math.max(0, q[1])); if (i) c.lineTo(xy[0], xy[1]); else c.moveTo(xy[0], xy[1]); }); c.stroke();
  const e = p.track[p.track.length - 1]; if (e) { const xy = pt(e[0], Math.max(0, e[1])); c.fillStyle = '#fff'; c.beginPath(); c.arc(xy[0], xy[1], 2.5, 0, TAU); c.fill(); }
}
function passCard(p, best) {
  const nm = p.key === 'iss' ? 'ISS' : p.key === 'css' ? 'Tiangong' : (p.label || p.name);
  const cv = h('canvas', { class: 'mini', width: 156, height: 156 }); setTimeout(() => miniPass(cv, p), 0);
  const el = h('div', { class: 'card pass' + (best ? ' best' : ''), onclick: () => { const sat = SAT.byId.get(p.satId); setSim(p.peak - 90000, 1); if (sat) { SEL.kind = 'sat'; SEL.sat = sat; } showTab('sky'); toast('Time set to pass · tap the clock chip to go back to live', 3500); } },
    h('div', null,
      h('div', { class: 'nm' }, nm, h('small', null, p.key === 'trains' ? 'TRAIN' : p.key === 'sl' ? 'STARLINK' : ''), p.visible ? h('span', { class: 'badge vis' }, 'VISIBLE') : h('span', { class: 'badge' }, p.why || 'not visible'), best ? h('span', { class: 'badge best' }, 'BEST TONIGHT') : null),
      h('div', { class: 'times' },
        h('div', null, h('small', null, 'RISE ' + compass8(p.riseAz)), h('b', null, fT(p.rise))),
        h('div', null, h('small', null, 'PEAK ' + compass8(p.peakAz)), h('b', null, fT(p.peak), ' ', h('i', null, Math.round(p.maxEl) + '°'))),
        h('div', null, h('small', null, 'SET ' + compass8(p.setAz)), h('b', null, fT(p.set)))),
      h('div', { class: 'note', style: 'margin-top:8px' }, 'Duration ' + dur(p.set - p.rise) + (p.mag != null ? ' · est. mag ' + p.mag.toFixed(1) : '') + (p.visible ? ' · visible ' + fT(p.visStart) + '–' + fT(p.visEnd) : '') + (p.ongoing ? ' · in progress' : '') + ' · ' + tzAbbr(p.peak))),
    cv);
  return el;
}
function renderPasses() {
  const root = $('#passes'); if (!root) return; if (TAB !== 'passes' && root.dataset.once) return; root.dataset.once = '1';
  root.innerHTML = '';
  root.append(h('h2', { class: 'title' }, 'Pass predictions'), h('div', { class: 'note' }, 'Next 7 days · ' + S.lat.toFixed(3) + '°, ' + S.lon.toFixed(3) + '° · Chicago time. VISIBLE = sun below −6° at your location, satellite sunlit, ≥5° up. Magnitudes are rough estimates (diffuse-sphere model).'));
  const f = h('div', { class: 'chips' });
  [['iss', 'ISS'], ['css', 'TIANGONG'], ['trains', 'STARLINK TRAINS'], ['sl', 'STARLINK TONIGHT'], ['visOnly', 'VISIBLE ONLY']].forEach(([k, l]) => f.append(h('button', { class: 'chip' + (S.passFilter[k] ? ' on' : ''), onclick: () => { S.passFilter[k] = !S.passFilter[k]; saveSettings(); pickBestTonight(); renderPasses(); } }, l)));
  root.append(f);
  if (PASSES.busy) { root.append(h('div', { class: 'note' }, 'Computing passes… ' + Math.round(PASSES.progress * 100) + '%'), h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.round(PASSES.progress * 100) + '%' }))); }
  const list = PASSES.list.filter(p => S.passFilter[p.key] && (!S.passFilter.visOnly || p.visible) && p.set > simNow() - 60000);
  if (PASSES.best && (S.passFilter[PASSES.best.key])) {
    root.append(h('div', { class: 'sec' }, 'Best tonight'), passCard(PASSES.best, true));
  } else if (!PASSES.busy) root.append(h('div', { class: 'sec' }, 'Best tonight'), h('div', { class: 'note' }, 'No visible pass in the coming night window. Check the list below, or the next nights.'));
  if (PASSES.trains.length) root.append(h('div', { class: 'note' }, 'Starlink trains detected in catalog right now: ' + PASSES.trains.map(t => t.label + ', ~' + Math.round(t.alt) + ' km, spread ~' + Math.round(t.spreadKm) + ' km').join(' · ') + '. Trains disperse and raise their orbits within days, so those times are approximate. Isolated Starlinks are rarely naked-eye.'));
  else if (!PASSES.busy && STARLINK.length) root.append(h('div', { class: 'note' }, 'No tight fresh Starlink “train” (newly launched string) is in the public catalog right now — all recent launches are already spread around their orbits. Instead, STARLINK TONIGHT lists the best individual Starlink passes (>25° up, sunlit, dark sky) in the next dark window; these are typically mag 4–6 and need a dark sky.'));
  let lastDay = '';
  list.forEach(p => {
    const dk = dayKey(p.peak);
    if (dk !== lastDay) { lastDay = dk; root.append(h('div', { class: 'daysep' }, fDL(p.peak))); }
    root.append(passCard(p, PASSES.best && PASSES.best === p ? false : false));
  });
  if (!list.length && !PASSES.busy) root.append(h('div', { class: 'note' }, 'No passes match the filters.'));
}

/* ---- launches ---- */
const LL = { list: [], t: 0, src: 'baked', err: null, loading: false };
const LL_URLS = ['https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=10&search=SpaceX', 'https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=10&search=Starship'];
function trimLaunch(r) {
  return {
    id: r.id, name: r.name, net: r.net, ws: r.window_start, we: r.window_end, st: r.status && r.status.abbrev, stn: r.status && r.status.name, prob: r.probability,
    pad: r.pad && r.pad.name, loc: r.pad && r.pad.location && r.pad.location.name, desc: r.mission && r.mission.description, mtype: r.mission && r.mission.type,
    orbit: r.mission && r.mission.orbit && r.mission.orbit.name, rocket: r.rocket && r.rocket.configuration && r.rocket.configuration.name, lsp: r.launch_service_provider && r.launch_service_provider.name,
    npr: r.net_precision && r.net_precision.name, live: r.webcast_live
  };
}
function initLaunches() {
  const base = window.__BAKED_LAUNCH; LL.list = base.list; LL.t = base.t; LL.src = 'baked';
  const c = LS.get('skt.launch', null);
  if (c && c.list && c.t > LL.t) { LL.list = c.list; LL.t = c.t; LL.src = 'cache'; }
  if (Date.now() - LL.t > 20 * 60000) fetchLaunches(false);
}
async function fetchLaunches(manual) {
  if (LL.loading) return; LL.loading = true; LL.err = null; if (TAB === 'launch') renderLaunches();
  try {
    const merged = new Map(); let ok = 0, lastErr = ''; const failed = [];
    for (let qi = 0; qi < LL_URLS.length; qi++) {
      try {
        const txt = await fetchText(LL_URLS[qi], 20000), j = JSON.parse(txt);
        if (j.detail) { lastErr = j.detail; failed.push(qi); continue; }
        (j.results || []).forEach(r => merged.set(r.id, trimLaunch(r))); ok++;
      } catch (e) { lastErr = String(e.message || e); failed.push(qi); }
    }
    // keep previously known entries for any query that failed (e.g. API throttling), so partial updates don't lose data
    const isSS = l => /starship|super heavy/i.test(l.name + ' ' + (l.rocket || ''));
    for (const qi of failed) LL.list.forEach(l => { if ((qi === 1) === isSS(l) && !merged.has(l.id)) merged.set(l.id, l); });
    if (ok > 0) {
      const list = [...merged.values()].sort((a, b) => new Date(a.net) - new Date(b.net));
      LL.list = list; LL.t = Date.now(); LL.src = 'live'; LS.set('skt.launch', { t: LL.t, list });
      if (ok < LL_URLS.length) LL.err = 'Partial update: ' + lastErr;
    } else LL.err = lastErr || 'fetch failed';
  } finally { LL.loading = false; if (TAB === 'launch') renderLaunches(); }
}
function statusBadge(l) {
  const a = l.st || '?'; const cls = a === 'Go' ? 'go' : (a === 'Hold' || a === 'TBC') ? 'hold' : (a === 'Failure' ? 'bad' : '');
  return h('span', { class: 'badge ' + cls }, a === 'Go' ? 'GO' : (l.stn || a));
}
function renderLaunches() {
  const root = $('#launches'); root.innerHTML = '';
  root.append(h('h2', { class: 'title' }, 'Upcoming launches'));
  root.append(h('div', { class: 'note' }, 'Source: Launch Library 2 (thespacedevs.com) · ' + (LL.src === 'live' ? 'LIVE, fetched ' + ago(Date.now() - LL.t) + ' ago' : LL.src === 'cache' ? 'CACHED, fetched ' + ago(Date.now() - LL.t) + ' ago' : 'BUILT-IN SNAPSHOT from ' + fDT(LL.t) + ' ' + tzAbbr(LL.t) + ' (' + ago(Date.now() - LL.t) + ' old) — will update when online') + (LL.err ? ' · ' + LL.err : '') + '. Free API is limited to ~15 requests/hour.'));
  root.append(h('div', { class: 'chips' }, h('button', { class: 'btn sm', onclick: () => fetchLaunches(true), disabled: LL.loading }, LL.loading ? 'LOADING…' : 'REFRESH')));
  const now = Date.now();
  const list = LL.list.filter(l => new Date(l.net).getTime() > now - 6 * 3600e3);
  const ss = list.filter(l => /starship|super heavy/i.test(l.name + ' ' + (l.rocket || '')));
  root.append(h('div', { class: 'sec' }, 'Starship'));
  if (ss.length) ss.forEach(l => root.append(launchCard(l, true)));
  else root.append(h('div', { class: 'card note' }, 'No upcoming Starship flight is listed by Launch Library 2 in this data right now. (Starship test flights are suborbital or short-lived, so they are not in the public orbital catalog and cannot be tracked in the sky view — only counted down here when scheduled.)'));
  root.append(h('div', { class: 'sec' }, 'SpaceX · next ' + list.filter(l => !ss.includes(l)).length));
  list.filter(l => !ss.includes(l)).forEach(l => root.append(launchCard(l, false)));
  tickCountdowns();
}
function launchCard(l, star) {
  const net = new Date(l.net).getTime(); const tbd = /day|month|quarter|year|hour/i.test(l.npr || '') && !/minute|second/i.test(l.npr || '');
  return h('div', { class: 'card' + (star ? ' best' : '') },
    h('div', null, h('b', { style: 'font-weight:500;letter-spacing:.04em' }, l.name), statusBadge(l)),
    h('div', { class: 'cd', 'data-net': net }, ''),
    h('div', { class: 'note' }, 'NET ' + fD(net) + ' ' + fT(net) + ' ' + tzAbbr(net) + (tbd ? ' (date approximate: ' + (l.npr || '') + ')' : '') + (l.prob != null && l.prob >= 0 ? ' · ' + l.prob + '% go' : '')),
    h('div', { class: 'note' }, [l.pad, l.loc].filter(Boolean).join(' · ') + (l.orbit ? ' · ' + l.orbit : '')),
    l.desc ? h('div', { class: 'note', style: 'margin-top:6px;opacity:.8' }, l.desc.length > 220 ? l.desc.slice(0, 217) + '…' : l.desc) : null);
}
function tickCountdowns() {
  $$('.cd').forEach(e => { const net = +e.dataset.net; const d = net - Date.now(); e.textContent = cdText(d); e.style.opacity = d < 0 ? .6 : 1; });
}

/* ---- settings / more ---- */
function inputField(label, id, val, step) { return h('div', null, h('label', { class: 'f', for: id }, label), h('input', { type: 'number', id, value: val, step: step || 'any', inputmode: 'decimal' })); }
function renderMore(force) {
  const root = $('#more'); if (!root) return;
  if (!force && (TAB !== 'more' || (document.activeElement && root.contains(document.activeElement) && document.activeElement.tagName === 'INPUT'))) return;
  root.innerHTML = '';
  root.append(h('h2', { class: 'title' }, 'Settings & status'));
  // sensors
  root.append(h('div', { class: 'sec' }, 'Sky compass'));
  const sec = window.isSecureContext, hasPerm = window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function';
  root.append(h('div', { class: 'note' }, 'Secure context (HTTPS): ' + (sec ? 'YES — sensors can work' : 'NO — iOS will not give a file:// / http page motion or compass access. Use the hosted HTTPS link or Add to Home Screen from it.') + ' · Motion permission API: ' + (hasPerm ? 'iOS-style (needs tap)' : (window.DeviceOrientationEvent ? 'no prompt needed' : 'unavailable'))));
  root.append(h('div', { class: 'note' }, 'Mode: ' + (SKY.mode === 'sensor' ? 'GYRO' : 'TOUCH') + (SNS.got ? ' · ' + SNS.evts + ' events' : '') + (SNS.haveHeading ? ' · heading ref: ' + (SNS.abs ? 'absolute (magnetic)' : 'iOS compass (' + (SNS.chosen || '—') + '-axis)') + (SNS.acc != null && SNS.acc >= 0 ? ' ±' + Math.round(SNS.acc) + '°' : '') + (SNS.locked ? ' · LOCKED by alignment' : '') : SNS.got ? ' · NO NORTH REFERENCE (use Calibrate → Align)' : '')));
  root.append(h('div', { class: 'chips' }, h('button', { class: 'btn sm', onclick: () => { $('#enable').classList.add('on'); showTab('sky'); } }, 'ENABLE MOTION & COMPASS'), h('button', { class: 'btn sm', onclick: () => { stopSensors(); setSkyMode('drag'); toast('Touch mode'); } }, 'TOUCH ONLY'), h('button', { class: 'btn sm', onclick: () => { showTab('sky'); openCal(); } }, 'CALIBRATE')));
  root.append(h('div', { class: 'sw', style: 'cursor:default' }, h('div', null, 'Magnetic declination', h('small', null, 'WMM2025 at your location: ' + OBS.decl.toFixed(2) + '° (' + (OBS.decl < 0 ? 'west' : 'east') + '). True north = magnetic + declination.')), h('div', { style: 'width:90px' }, h('input', { type: 'number', id: 'declOv', step: '0.1', placeholder: 'auto', value: S.declOverride == null ? '' : S.declOverride }))));
  root.append(h('div', null, h('label', { class: 'f' }, 'Compass trim ' + S.trim.toFixed(1) + '°'), h('input', { type: 'range', min: -45, max: 45, step: 0.5, value: clamp(S.trim, -45, 45), oninput: e => { S.trim = +e.target.value; saveSettings(); e.target.previousSibling.textContent = 'COMPASS TRIM ' + S.trim.toFixed(1) + '°'; } })));
  root.append(h('div', { class: 'note' }, 'Trim fine-tunes heading if the sky looks rotated vs. reality. Quick calibrate: aim at the Moon/a bright planet/ISS, tap it, then “ALIGN COMPASS HERE”.'));
  root.append(toggleRow('Camera background', 'Show the rear camera behind the sky (needs camera permission)', () => S.camera, v => setCamera(v)));
  root.append(toggleRow('Night mode (red)', 'Preserves dark adaptation', () => S.night, v => setNight(v)));
  // location
  root.append(h('div', { class: 'sec' }, 'Location'));
  const g = h('div', { class: 'g3' }, inputField('LATITUDE', 'inLat', S.lat, '0.001'), inputField('LONGITUDE', 'inLon', S.lon, '0.001'), inputField('ELEV (m)', 'inElev', S.elev, '1'));
  root.append(g, h('div', { class: 'chips' },
    h('button', { class: 'btn sm', onclick: applyLocation }, 'APPLY'),
    h('button', { class: 'btn sm', onclick: () => { $('#inLat').value = 41.5120; $('#inLon').value = -87.9656; $('#inElev').value = 200; applyLocation(); } }, 'NEW LENOX, IL'),
    h('button', { class: 'btn sm', onclick: useGeo }, 'USE GPS')));
  // time
  root.append(h('div', { class: 'sec' }, 'Time'));
  root.append(h('div', { class: 'chips' }, h('button', { class: 'btn sm', onclick: openTime }, 'TIME CONTROLS'), h('button', { class: 'btn sm', onclick: () => { setLive(); toast('Live'); } }, 'NOW'), h('button', { class: 'btn sm', onclick: gotoTonight }, 'TONIGHT')));
  // data
  root.append(h('div', { class: 'sec' }, 'Orbital data (TLE / SGP4)'));
  const tb = h('table', { class: 'tbl' });
  for (const g_ of ['stations', 'visual', 'starship', 'starlink']) {
    const d = DATA[g_]; if (!d) continue;
    tb.append(h('tr', null, h('td', null, GROUPS[g_].label, h('div', { class: 'note' }, (d.src === 'live' ? 'LIVE from CelesTrak' : d.src === 'cache' ? 'CACHED (localStorage/IndexedDB)' : 'BAKED snapshot') + ' · fetched ' + ago(Date.now() - d.t) + ' ago' + (d.epochNewest ? ' · newest TLE epoch ' + ago(Date.now() - d.epochNewest) + ' old' : '') + (d.err ? ' · fetch error: ' + d.err : ''))), h('td', null, (d.n || 0).toLocaleString('en-US'))));
  }
  root.append(tb, h('div', { class: 'note' }, 'Baked snapshot taken ' + fDT(BAKED.t) + ' ' + tzAbbr(BAKED.t) + '. Orbit accuracy degrades with TLE age (ISS: ~1–3 km/day along-track error typical).'));
  root.append(h('div', { class: 'chips' }, h('button', { class: 'btn sm', onclick: async () => { await refreshData(true); toast('Refresh attempted'); renderMore(true); } }, DSTAT.fetching ? 'UPDATING…' : 'REFRESH FROM CELESTRAK'),
    h('button', { class: 'btn sm', onclick: () => { try { LS.del('skt.big.tle.starlink'); ['stations', 'visual', 'starship'].forEach(g => LS.del('skt.tle.' + g)); idb.open().then(db => db.transaction('kv', 'readwrite').objectStore('kv').clear()); } catch (e) { } toast('Cache cleared'); } }, 'CLEAR CACHE')));
  // about
  root.append(h('div', { class: 'sec' }, 'About'));
  root.append(h('div', { class: 'note' }, 'Build ' + (window.__BUILD || '?') + ' · ' + location.protocol + '//' + location.host));
  root.append(h('p', { class: 'note' }, 'SkyTracker runs entirely in your device: SGP4 (satellite.js 7.1, MIT) for satellites, astronomy-engine (MIT) for Sun/Moon/planets, Hipparcos stars (~1,600 to mag 5.0) with d3-celestial constellation lines. No account, no server, nothing is sent anywhere except public data requests to CelesTrak and Launch Library 2.'));
  root.append(h('p', { class: 'note' }, 'Honest limits: Starship suborbital flights are not in the orbital catalog — no orbital data is ever invented here. Magnitudes are estimates. Phone compasses are ±5–15°; use trim/align. Atmospheric refraction is not applied to the sky view.'));
  root.append(h('p', { class: 'note' }, 'To install on iPhone: open the HTTPS link in Safari → Share → Add to Home Screen. Launching from the Home Screen icon gives full-screen mode and motion access (after you tap Enable).'));
}
function applyLocation() {
  const la = parseFloat($('#inLat').value), lo = parseFloat($('#inLon').value), el = parseFloat($('#inElev').value) || 0;
  const dv = $('#declOv').value; S.declOverride = dv === '' || isNaN(parseFloat(dv)) ? null : parseFloat(dv);
  if (!(la >= -90 && la <= 90 && lo >= -180 && lo <= 180)) { toast('Invalid coordinates'); return; }
  S.lat = la; S.lon = lo; S.elev = el; saveSettings(); setObserver(S.lat, S.lon, S.elev); nextPassCache.clear(); EPH.t = -1e18; MAP.tracks.clear();
  toast('Location set: ' + la.toFixed(3) + ', ' + lo.toFixed(3)); computeAllPasses(); mapPreset('home'); renderMore(true);
}
function useGeo() {
  if (!navigator.geolocation) { toast('Geolocation unavailable'); return; }
  navigator.geolocation.getCurrentPosition(p => { $('#inLat').value = p.coords.latitude.toFixed(4); $('#inLon').value = p.coords.longitude.toFixed(4); $('#inElev').value = Math.round(p.coords.altitude || 0); applyLocation(); }, err => toast('GPS: ' + err.message), { enableHighAccuracy: true, timeout: 10000 });
}
function setNight(v) { S.night = v; document.body.classList.toggle('night', v); $('#nightBtn').classList.toggle('on', v); saveSettings(); }
async function setCamera(v) {
  if (!v) { S.camera = false; SKY.cam = false; document.body.classList.remove('cam'); const vid = $('#cam'); if (vid.srcObject) { vid.srcObject.getTracks().forEach(t => t.stop()); vid.srcObject = null; } saveSettings(); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const vid = $('#cam'); vid.srcObject = st; await vid.play().catch(() => { }); S.camera = true; SKY.cam = true; document.body.classList.add('cam'); saveSettings();
  } catch (e) { S.camera = false; SKY.cam = false; toast('Camera unavailable: ' + (e.message || e)); renderMore(true); }
}

/* ---- main loop & boot ---- */
let lastTs = 0, frames = 0, fpsT = 0, fps = 0, uiT = 0, lastLocKey = '';
function frame(ts) {
  requestAnimationFrame(frame);
  if (document.hidden) { lastTs = ts; return; }
  const dt = Math.min(0.1, (ts - lastTs) / 1000 || 0.016); lastTs = ts;
  const t = simNow();
  const sky = TAB === 'sky', map = TAB === 'map';
  if (sky || map || SEL.sat) { stepSats(t, 3.5); }
  if (sky) { projectSats(t, false, true); drawSky(t, dt); updateHud(ts); }
  else if (map) { projectSats(t, true, false); drawMap(t); }
  frames++; if (ts - fpsT > 1000) { fps = frames * 1000 / (ts - fpsT); frames = 0; fpsT = ts; window.__skt.fps = fps; }
  if (ts - uiT > 1000) {
    uiT = ts; updateClock(); updateTimeSheet(); if (TAB === 'launch') tickCountdowns();
    if (sky) { updateEphemerisBodies(t); buildFindBar(); }
    if (TAB === 'more' && SNS.got) { /* light refresh of status skipped to avoid input disruption */ }
  }
}
function updateEphemerisBodies(t) { /* EPH is refreshed in drawSky */ }
function onResize() { resizeSky(); resizeMap(); }
function bootUI() {
  SKY.cv = $('#skycv'); SKY.ctx = SKY.cv.getContext('2d'); MAP.cv = $('#mapcv'); MAP.ctx = MAP.cv.getContext('2d');
  SKY.fov = S.fov || 65;
  setObserver(S.lat, S.lon, S.elev);
  $$('#tabbar button').forEach(b => b.onclick = () => showTab(b.dataset.t));
  $('#layersBtn').onclick = openLayers; $('#nightBtn').onclick = () => setNight(!S.night); $('#clockchip').onclick = openTime;
  $('#agepill').onclick = () => { showTab('more'); };
  $('#skymode').onclick = () => { if (SKY.mode === 'sensor') { stopSensors(); setSkyMode('drag'); toast('Touch mode'); } else { SNS.listening = false; $('#enable').classList.add('on'); } };
  $$('#mapctl .chip').forEach(c => c.onclick = () => mapPreset(c.dataset.m));
  $('#enbtn').onclick = requestSensors; $('#enskip').onclick = () => { hideEnable(); setSkyMode('drag'); };
  window.addEventListener('resize', onResize); window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', () => setTimeout(onResize, 100));
  if (S.alignNoCompass) { S.trim = 0; S.alignNoCompass = false; }
  bootNowCal(); $('#detailbtn').onclick = toggleDetails; $('#upnow').onclick = openNow; applyViewClass();
  initSkyInput(); initMapInput(); onResize();
  document.body.classList.toggle('night', !!S.night); $('#nightBtn').classList.toggle('on', !!S.night);
  setSkyMode('drag');
  // enable overlay
  const touchy = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const hasPerm = window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function';
  if (!window.isSecureContext) $('#ensec').textContent = '⚠ This page is not running in a secure context (HTTPS). iOS blocks motion & compass here. Open the HTTPS hosted copy / home-screen app for gyro mode — touch mode still works.';
  if (hasPerm) $('#enable').classList.add('on');
  else if (window.DeviceOrientationEvent && touchy && window.isSecureContext) startSensors();
  else if (touchy && !window.isSecureContext) $('#enable').classList.add('on');
  if (S.camera) setCamera(true);
  timeListeners.push(() => { SATTRAIL.clear(); MAP.tracks.clear(); nextPassCache.clear(); EPH.t = -1e18; });
  requestAnimationFrame(frame);
  initLaunches(); updateClock(); buildFindBar();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { try { reg.update(); } catch (e) { } }).catch(() => { }); let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { const t_ = $('#toast'); toast('New version downloaded — tap here to reload', 12000); t_.style.pointerEvents = 'auto'; t_.onclick = () => location.reload(); } had = true; }); }
}
