/* ===================== DATA LOADING (CelesTrak + cache + baked) ===================== */
const DSTAT = { fetching: false, errors: {}, lastTry: 0 };
function setGroupData(g, text, t, src) {
  DATA[g] = { t, src, text };
}
async function fetchText(url, ms) {
  const ctl = ('AbortController' in window) ? new AbortController() : null;
  const to = setTimeout(() => ctl && ctl.abort(), ms || 25000);
  try {
    const r = await fetch(url, { signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
    if (!r.ok) {
      let detail = ''; try { const tx = await r.text(); try { detail = JSON.parse(tx).detail || ''; } catch (e) { detail = tx.slice(0, 80); } } catch (e) { }
      const err = new Error('HTTP ' + r.status + (detail ? ' — ' + detail : '')); err.status = r.status; throw err;
    }
    return await r.text();
  } finally { clearTimeout(to); }
}
async function initData() {
  // 1) baked snapshot + cache; use whichever is newer
  for (const g of Object.keys(GROUPS)) {
    let best = { t: BAKED.t, src: 'baked', text: BAKED[g] || '' };
    let c = null; try { c = await bigGet('tle.' + g); } catch (e) { }
    if (!c) c = LS.get('skt.tle.' + g, null);
    if (c && c.text && c.t > best.t) best = { t: c.t, src: 'cache', text: c.text };
    setGroupData(g, best.text, best.t, best.src);
    DATA[g].err = null;
  }
  for (const g of ['stations', 'visual', 'starship', 'starlink']) { await buildGroup(g, DATA[g].text); }
  classify(); afterDataChange();
  // 2) refresh stale groups
  refreshData(false);
}
async function refreshData(force) {
  if (DSTAT.fetching) return; DSTAT.fetching = true; updateAgePill();
  let changed = false;
  for (const g of ['stations', 'visual', 'starship', 'starlink']) {
    const d = DATA[g]; const age = Date.now() - d.t;
    if (!force && age < GROUPS[g].maxAge) continue;
    const lastTry = LS.get('skt.lasttry.' + g, 0);
    if (!force && Date.now() - lastTry < 3600e3) continue; // CelesTrak asks clients not to re-download the same file more than every ~2 h
    LS.set('skt.lasttry.' + g, Date.now());
    try {
      const txt = await fetchText(GROUPS[g].url, g === 'starlink' ? 45000 : 25000);
      if (g === 'starship' && !/^\S[\s\S]*\n1 /.test(txt)) { // "No GP data found"
        setGroupData(g, '', Date.now(), 'live'); d.err = null; DATA[g].n = 0;
        await buildGroup(g, ''); changed = true; continue;
      }
      if (!/\n1 \d{5}/.test(txt)) throw new Error('bad payload');
      const t = Date.now();
      await buildGroup(g, txt);
      DATA[g].text = txt; DATA[g].t = t; DATA[g].src = 'live'; DATA[g].err = null;
      const rec = { t, text: txt };
      bigSet('tle.' + g, rec); if (g !== 'starlink') LS.set('skt.tle.' + g, rec);
      changed = true;
    } catch (e) {
      if (g === 'starship' && e && e.status === 404) { DATA[g].err = null; DATA[g].t = Date.now(); DATA[g].src = 'live'; continue; } // "No GP data found" = nothing to show
      DATA[g].err = e && e.status === 403 ? 'CelesTrak: unchanged since last download (rate-limited) — keeping current data' : String(e && e.message || e);
    }
    updateAgePill();
  }
  DSTAT.fetching = false; DSTAT.lastTry = Date.now();
  if (changed) { classify(); afterDataChange(); }
  updateAgePill(); if (typeof renderMore === 'function') renderMore();
}
function dataSummary() {
  // overall worst-case source & age (stations is what matters most; starlink for dots)
  const gs = Object.keys(GROUPS).filter(g => g !== 'starship');
  let worst = 'live', oldest = 0;
  const rank = { live: 0, cache: 1, baked: 2 };
  for (const g of gs) {
    const d = DATA[g]; if (!d) continue;
    if (rank[d.src] > rank[worst]) worst = d.src;
    oldest = Math.max(oldest, Date.now() - d.t);
  }
  return { worst, oldest };
}
function updateAgePill() {
  const p = $('#agepill'); if (!p || !DATA.stations) return;
  const d = dataSummary(); const ep = DATA.stations.epochNewest ? Date.now() - DATA.stations.epochNewest : null;
  let cls = 'ok', txt;
  if (DSTAT.fetching && d.worst !== 'live') { txt = 'UPDATING…'; cls = 'cache'; }
  else if (d.worst === 'live') { txt = 'LIVE · ' + ago(d.oldest); }
  else if (d.worst === 'cache') { txt = 'CACHED · ' + ago(d.oldest); cls = 'cache'; }
  else { txt = 'BAKED · ' + ago(d.oldest); cls = d.oldest > 7 * 86400e3 ? 'stale' : 'cache'; }
  if (ep != null && ep > 5 * 86400e3) { cls = 'stale'; }
  p.className = 'chip ' + cls; p.innerHTML = '<span class="dot"></span>' + txt;
}
function afterDataChange() {
  // restore selection by id
  if (SEL.sat) { const s = SAT.byId.get(SEL.sat.id); SEL.sat = s || null; }
  nextPassCache.clear();
  updateAgePill();
  computeAllPasses();
  if (typeof renderMore === 'function') renderMore();
  if (typeof buildFindBar === 'function') buildFindBar();
}
