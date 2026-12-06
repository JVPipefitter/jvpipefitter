/* ===================== NOW LIST, TARGETING, CALIBRATION UI ===================== */
function hideCard() { $('#card').classList.remove('on'); clearInterval(cardTimer); }
function setTarget(kind, ref) { // select an object as the guidance target WITHOUT opening the info card
  SEL.kind = kind; SEL.sat = kind === 'sat' ? ref : null; SEL.body = kind === 'body' ? ref.id : null; SEL.star = kind === 'star' ? ref : null; SEL.cluster = kind === 'cluster' ? ref : null;
  if (kind === 'sat' && (!ref.ok || !ref.vis)) { try { refreshSat(ref, simNow()); } catch (e) { } }
  hideCard();
}
const BRIGHT_IDX = (() => { const a = []; for (let i = 0; i < NS; i++) if (SD.stars[i][2] / 100 < 2.3 && SD.stars[i][4]) a.push(i); return a; })();
function dirText(az, el) {
  if (SKY.mode !== 'sensor' && SKY.mode !== 'drag') return '';
  const dA = wrap180(az - SKY.camAz), dE = el - SKY.camAlt, ang = Math.hypot(dA * Math.cos(clamp(el, -85, 85) * D2R), dE);
  if (ang < 4) return '● ON TARGET';
  const parts = [];
  if (Math.abs(dA) >= 3) parts.push((dA < 0 ? '◀ ' : '▶ ') + Math.round(Math.abs(dA)) + '°');
  if (Math.abs(dE) >= 3) parts.push((dE > 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(dE)) + '°');
  return parts.join('  ');
}
/* everything worth looking at, right now */
function nowItems(includeStars) {
  const t = simNow(), items = [], night = sunAlt(t) < -3;
  for (const b of EPH.list) {
    if (b.alt == null || b.e == null) continue;
    if (b.id === 'Sun') { if (b.alt > -2) items.push({ id: 'Sun', nm: 'Sun', sub: 'do not look directly', az: b.az, el: b.alt, rank: 90, kind: 'body', ref: b, noAlign: true }); continue; }
    if (b.alt < 0) continue;
    if (b.id !== 'Moon' && b.mag != null && b.mag > 3.5) continue;
    items.push({ id: b.id, nm: b.nm, sub: b.id === 'Moon' ? Math.round((b.phaseFrac || 0) * 100) + '% lit' : 'planet · mag ' + (b.mag != null ? b.mag.toFixed(1) : '—'), az: b.az, el: b.alt, rank: b.id === 'Moon' ? 1 : 3 + (b.mag || 3), kind: 'body', ref: b });
  }
  for (const s of [SAT.iss, SAT.css]) {
    if (!s) continue; const nm = s.grp === 'iss' ? 'ISS' : 'Tiangong';
    if (s.vis && s.el > 0 && s.e !== undefined) {
      const x = night && s.sunlit ? 'VISIBLE NOW' : s.sunlit ? 'sunlit, sky too bright' : 'in Earth’s shadow';
      items.push({ id: s.id, nm, sub: x + ' · ' + Math.round(s.rng) + ' km', az: s.az, el: s.el, rank: night && s.sunlit ? 0 : 5, kind: 'sat', ref: s, hot: night && s.sunlit });
    } else items.push({ id: s.id, nm, sub: 'below horizon', az: null, el: null, rank: 60, kind: 'sat', ref: s, later: true });
  }
  for (const c of CLUST.list) items.push({ id: 'cl' + c.launch + Math.round(c.az), nm: 'Starlink ' + (c.frac >= 0.6 ? 'train? ' : 'group ') + '×' + c.n_, sub: (c.frac >= 0.6 ? 'launch ' + c.launch + ' · ' : '') + 'spread ' + c.spread.toFixed(0) + '° · sunlit', az: c.az, el: c.el, rank: 2, kind: 'cluster', ref: c, hot: true, noAlign: true });
  const oth = PRIO.filter(s => (s.grp === 'other' || s.grp === 'bright') && s.vis && s.el > 5 && s.sunlit && night && s.e !== undefined).sort((a, b) => b.el - a.el).slice(0, 5);
  for (const s of oth) items.push({ id: s.id, nm: s.name, sub: (GRP_NAME[s.grp] || s.grp) + ' · sunlit', az: s.az, el: s.el, rank: 20, kind: 'sat', ref: s });
  if (includeStars !== false) {
    const lst = SKY.lst || (gmst(t) + OBS.lonR), e = new Float64Array(3), st = [];
    for (const i of BRIGHT_IDX) { eqToEnu(starPos[i * 3], starPos[i * 3 + 1], starPos[i * 3 + 2], lst, e); const d = enuToAzAlt(e[0], e[1], e[2]); if (d[1] > 8) st.push({ id: 's' + i, nm: SD.stars[i][4], sub: 'star · mag ' + (SD.stars[i][2] / 100).toFixed(1), az: d[0], el: d[1], rank: 30 + SD.stars[i][2] / 100, kind: 'star', ref: i }); }
    st.sort((a, b) => a.rank - b.rank); items.push(...st.slice(0, 8));
  }
  items.sort((a, b) => a.rank - b.rank);
  return items;
}
/* ---- NOW sheet ---- */
let nowTimer = 0, nowSig = '';
function openNow() {
  const c = $('#sheet-now'); $$('.sheet').forEach(s => { if (s !== c) s.classList.remove('on'); }); hideCard();
  c.classList.add('on'); nowSig = ''; renderNow(); clearInterval(nowTimer); nowTimer = setInterval(() => { if (!c.classList.contains('on')) { clearInterval(nowTimer); return; } renderNow(); }, 500);
}
function closeNow() { $('#sheet-now').classList.remove('on'); clearInterval(nowTimer); }
function chooseItem(it) {
  if (it.later) { selectSat(it.ref); closeNow(); return; }
  setTarget(it.kind, it.ref); closeNow(); updateAlignBar();
  if (SKY.mode !== 'sensor') lookAtSel(); else toast('Follow the arrow to ' + it.nm, 2600);
}
function rowFor(it, onTap, rightTxt) {
  return h('button', { class: 'nrow' + (it.hot ? ' hot' : ''), onclick: () => onTap(it) },
    h('div', { class: 'nl' }, h('b', null, it.nm), h('span', null, it.sub)),
    h('div', { class: 'nr' }, rightTxt != null ? rightTxt : nowRight(it)));
}
const nowRows = new Map();
function nowRight(it) { return it.az != null ? [h('b', null, Math.round(it.el) + '° up'), h('span', null, compass8(it.az) + ' · ' + dirText(it.az, it.el))] : ''; }
function renderNow() {
  const c = $('#sheet-now'); const items = nowItems(true);
  const sig = items.map(i => i.id).join(',') + '|' + (SKY.mode);
  if (sig === nowSig && nowRows.size) { // update in place so taps are never lost to a rebuild
    for (const it of items) { const nr = nowRows.get(it.id); if (nr && !it.later) { nr.innerHTML = ''; nr.append(...[].concat(nowRight(it))); } }
    return;
  }
  nowSig = sig; nowRows.clear();
  c.innerHTML = '';
  c.append(h('button', { class: 'x', onclick: closeNow, 'aria-label': 'Close' }, '×'), h('h3', null, 'Up now'), h('div', { class: 'sub' }, 'tap one → arrow guides you to it'));
  const list = h('div', { class: 'nlist' });
  const sl = STARLINK.filter(s => s.vis && s.el > 0), sun = sl.filter(s => s.sunlit).length;
  for (const it of items) {
    const row = rowFor(it, chooseItem); list.append(row); nowRows.set(it.id, row.querySelector('.nr'));
    if (it.later) {
      const slot = row.querySelector('.nr'); const sat = it.ref; slot.textContent = '…';
      setTimeout(() => { try { const r = nextPassFor(sat, simNow()), p = r.vis || r.first; slot.textContent = p ? 'next ' + fD(p.rise) + ' ' + fT(p.rise) + (r.vis ? ' ★' : '') : 'none in 48 h'; } catch (e) { slot.textContent = ''; } }, 20);
    }
  }
  list.append(h('div', { class: 'note', style: 'margin:10px 0 2px' }, 'Starlink above horizon: ' + sl.length.toLocaleString('en-US') + ' (' + sun + ' sunlit' + (sunAlt(simNow()) < -3 ? '' : ' — sky too bright to see them') + '). ' + (CLUST.list.length ? 'Tight groups are circled in gold on the sky view.' : 'No tight Starlink group is overhead right now.')));
  c.append(list);
}
/* ---- ALIGN bar ---- */
function startAlign(fromSheet) {
  if (SKY.mode !== 'sensor') { toast('Align needs gyro mode — tap ENABLE first'); return; }
  const sel = selENU(); if (!sel) { openCal(); toast('Pick an object to align on'); return; }
  ALIGN.on = true; hideCard(); $('#sheet-cal').classList.remove('on'); closeNow(); updateAlignBar();
}
function cancelAlign() { ALIGN.on = false; updateAlignBar(); }
function updateAlignBar() {
  const bar = $('#alignbar'); if (!bar) return;
  const sel = ALIGN.on ? selENU() : null;
  if (!ALIGN.on || !sel) { bar.classList.remove('on'); if (ALIGN.on && !sel) ALIGN.on = false; return; }
  bar.classList.add('on');
  const ang = angSepTo(sel), txt = ang < 1.2 ? 'Centered ✓ — tap ALIGN NOW' : 'Put it in the ring · ' + Math.round(ang) + '° away';
  if (bar.dataset.k !== sel.name) { bar.dataset.k = sel.name; bar.innerHTML = ''; bar.append(h('div', { class: 'at' }, h('small', null, 'ALIGN ON'), h('b', { id: 'alName' }, sel.name.toUpperCase()), h('span', { id: 'alTxt' }, '')), h('div', { class: 'ab' }, h('button', { class: 'btn go', onclick: alignNow }, 'ALIGN NOW'), h('button', { class: 'btn ghost', onclick: cancelAlign }, 'CANCEL'))); }
  const t_ = $('#alTxt'); if (t_) t_.textContent = txt;
}
/* ---- HUD pill ---- */
function updateCalPill() {
  const p = $('#calpill'); if (!p) return; const st = sensorStatus();
  if (!st) { p.style.display = 'none'; return; }
  p.style.display = ''; p.textContent = st.txt; p.className = 'chip pill ' + st.cls;
}
/* ---- calibration sheet ---- */
let calTimer = 0;
function openCal() {
  const c = $('#sheet-cal'); $$('.sheet').forEach(s => { if (s !== c) s.classList.remove('on'); }); hideCard(); closeNow();
  c.classList.add('on'); buildCal(); clearInterval(calTimer); calTimer = setInterval(() => { if (!c.classList.contains('on')) { clearInterval(calTimer); return; } updateCalLive(); }, 300);
}
function closeCal() { $('#sheet-cal').classList.remove('on'); clearInterval(calTimer); }
function buildCal() {
  const c = $('#sheet-cal'); c.innerHTML = '';
  c.append(h('button', { class: 'x', onclick: closeCal, 'aria-label': 'Close' }, '×'), h('h3', null, 'Calibrate compass'), h('div', { class: 'sub', id: 'calState' }, ''));
  const live = h('div', { class: 'kv', id: 'calLive' }); c.append(live);
  c.append(h('div', { class: 'note', id: 'calWhy' }, ''));
  // step 1
  c.append(h('div', { class: 'sec' }, '1 · Figure-8'));
  const svg = '<svg viewBox="0 0 200 90" class="f8"><path id="f8p" d="M100 45 C130 5 190 5 190 45 C190 85 130 85 100 45 C70 5 10 5 10 45 C10 85 70 85 100 45Z" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="2.5" stroke-dasharray="3 5"/><circle r="7" fill="#fff"><animateMotion dur="3.6s" repeatCount="indefinite"><mpath href="#f8p"/></animateMotion></circle></svg>';
  const f8 = h('div', { class: 'f8w' }); f8.innerHTML = svg; c.append(f8);
  c.append(h('div', { class: 'note' }, 'Hold the phone and sweep it slowly through a big figure-8 in the air, rolling your wrist so every edge points up and down, for ~10 seconds. Stay away from the car, metal railings and magnets. Then hold it upright and still: “accuracy” above should drop to ±15° or better.'));
  // step 2
  c.append(h('div', { class: 'sec' }, '2 · Align to an object'));
  c.append(h('div', { class: 'note' }, 'Best done on the Moon, a bright planet or a bright star you can positively identify. Pick it, find the real thing by eye, center it in the ring, hold steady, then tap ALIGN NOW. The correction is saved and the compass is locked to it; if the sky drifts later, repeat.'));
  const lst = h('div', { class: 'nlist short' });
  nowItems(true).filter(i => !i.later && !i.noAlign && i.el > 8 && i.el < 70).slice(0, 7).forEach(it => lst.append(rowFor(it, x => { setTarget(x.kind, x.ref); startAlign(); }, it.az != null ? [h('b', null, Math.round(it.el) + '° up'), h('span', null, compass8(it.az))] : '')));
  if (!lst.children.length) lst.append(h('div', { class: 'note' }, 'Nothing bright is between 8° and 70° up right now.'));
  c.append(lst);
  c.append(h('div', { class: 'sec' }, 'Adjust'));
  const nud = h('div', { class: 'chips' });
  nud.append(h('button', { class: 'btn sm', onclick: () => { S.trim = wrap180(S.trim + 1); saveSettings(); } }, 'ROTATE VIEW ◀ 1°'), h('button', { class: 'btn sm', onclick: () => { S.trim = wrap180(S.trim - 1); saveSettings(); } }, '1° ▶'),
    h('button', { class: 'btn sm', onclick: () => { resyncCompass(); } }, 'RE-SYNC TO COMPASS'), h('button', { class: 'btn sm', onclick: () => { resetAlign(); } }, 'CLEAR SAVED ALIGNMENT'));
  c.append(nud);
  c.append(h('div', { class: 'note' }, 'How it works: the sky follows the phone’s gyro for fast, smooth motion. The compass is used only to find which way is north: it is averaged over still, upright moments, ignored while you are turning or when it reports poor accuracy, and never allowed to jump the view. “Δ” is how far the compass now disagrees with the locked view — a slowly growing Δ means the gyro is drifting.'));
  updateCalLive();
}
function updateCalLive() {
  const kv = $('#calLive'); if (!kv) return; kv.innerHTML = '';
  const st = sensorStatus(); const stateEl = $('#calState');
  if (stateEl) stateEl.textContent = SKY.mode !== 'sensor' ? 'touch mode — enable gyro first' : SNS.abs ? 'absolute compass (Android-style)' : SNS.locked ? 'ALIGNED · compass locked' + (S.alignAt ? ' · aligned ' + fT(S.alignAt) : '') : SNS.psiInit ? 'following compass' : 'waiting for a steady compass reading';
  const acc = SNS.acc, q = acc == null ? '—' : acc < 0 ? 'UNCALIBRATED' : acc <= 15 ? 'GOOD ±' + Math.round(acc) + '°' : acc <= 30 ? 'FAIR ±' + Math.round(acc) + '°' : 'POOR ±' + Math.round(acc) + '°';
  const age = SNS.candAt ? (performance.now() - SNS.candAt) / 1000 : null;
  kv.append(kvBox('HEADING', Math.round(SKY.camAz), '° ' + compass8(SKY.camAz)), kvBox('COMPASS', q), kvBox('TURN RATE', Math.round(SNS.rate), '°/s'),
    kvBox('Δ COMPASS', SNS.psiInit && age != null ? (SNS.drift >= 0 ? '+' : '') + SNS.drift.toFixed(1) : '—', '°'), kvBox('SPREAD σ', SNS.stdLast != null ? SNS.stdLast.toFixed(1) : '—', '°'), kvBox('SAVED OFFSET', (S.trim >= 0 ? '+' : '') + S.trim.toFixed(1), '°'));
  const why = $('#calWhy'); if (why) why.textContent = SKY.mode === 'sensor' ? (SNS.why ? 'Compass paused: ' + SNS.why + '.' : SNS.psiInit ? 'Compass is being read (' + (SNS.chosen || '—') + ' axis, ' + SNS.nUpd + ' updates).' : '') : '';
}
function bootNowCal() {
  $('#calpill').onclick = openCal;
  $('#zin').onclick = () => zoomBy(0.8); $('#zout').onclick = () => zoomBy(1.25);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && SNS.got && !SNS.abs) reacquireHeading('Welcome back — re-acquiring compass. Hold steady upright for a second.'); });
}
function zoomBy(k) { SKY.fov = clamp(SKY.fov * k, 8, 110); S.fov = SKY.fov; saveSettings(); $('#zval').textContent = Math.round(SKY.fov) + '°'; }
