const fs = require('fs'), path = require('path');
const _d = new Date(), BUILD = 'b' + _d.getFullYear() + String(_d.getMonth() + 1).padStart(2, '0') + String(_d.getDate()).padStart(2, '0') + '-' + String(_d.getHours()).padStart(2, '0') + String(_d.getMinutes()).padStart(2, '0');
const R = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const b64 = f => fs.readFileSync(path.join(__dirname, f)).toString('base64');
const js = fs.readdirSync('src/js').sort().map(f => R('src/js/' + f)).join('\n');
const app = '(function(){\n"use strict";\n' + js + '\n})();';
// baked TLEs
const mt = fs.statSync('data/stations.tle').mtimeMs;
const clean = s => s.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim() + '\n';
const tles = { t: Math.round(mt), stations: clean(R('data/stations.tle')), visual: clean(R('data/visual.tle')), starship: '', starlink: clean(R('data/starlink.tle')) };
// baked launches
const trim = r => ({ id: r.id, name: r.name, net: r.net, ws: r.window_start, we: r.window_end, st: r.status && r.status.abbrev, stn: r.status && r.status.name, prob: r.probability, pad: r.pad && r.pad.name, loc: r.pad && r.pad.location && r.pad.location.name, desc: r.mission && r.mission.description, mtype: r.mission && r.mission.type, orbit: r.mission && r.mission.orbit && r.mission.orbit.name, rocket: r.rocket && r.rocket.configuration && r.rocket.configuration.name, lsp: r.launch_service_provider && r.launch_service_provider.name, npr: r.net_precision && r.net_precision.name, live: r.webcast_live });
const m = new Map(); let lt = 0;
for (const f of ['data/ll_spacex.json', 'data/ll_starship.json']) { const j = JSON.parse(R(f)); (j.results || []).forEach(r => m.set(r.id, trim(r))); lt = Math.max(lt, fs.statSync(f).mtimeMs); }
const launch = { t: Math.round(lt), list: [...m.values()].sort((a, b) => new Date(a.net) - new Date(b.net)) };
const icon180 = 'data:image/png;base64,' + b64('data/icon180.png'), icon192 = 'data:image/png;base64,' + b64('data/icon192.png');
const manifestObj = { name: 'SkyTracker', short_name: 'SkyTracker', description: 'Satellite & sky tracker with gyro compass mode', display: 'standalone', orientation: 'any', background_color: '#000000', theme_color: '#000000', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }], start_url: './', scope: './' };
const dataManifestObj = Object.assign({}, manifestObj, { icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }] }); delete dataManifestObj.start_url; delete dataManifestObj.scope;
function assemble(manifestLink) {
  let t = R('src/template.html');
  const sub = { '%%CSS%%': R('src/style.css'), '%%VENDOR%%': R('src/vendor.js'), '%%ASTRO%%': R('node_modules/astronomy-engine/astronomy.browser.min.js'), '%%SKYDATA%%': R('src/skydata.json'), '%%TLES%%': JSON.stringify(tles), '%%LAUNCH%%': JSON.stringify(launch), '%%APP%%': app, '%%MANIFEST_LINK%%': manifestLink };
  t = t.replace(/%%ICON180%%/g, () => icon180);
  for (const k in sub) t = t.split(k).join('\u0000' + k.length).replace(/\u0000\d+/, () => sub[k]); // single replace, no $ patterns
  return t;
}
// safer replacement (avoid special $ patterns): do manual
function assemble2(manifestLink, iconHref) {
  let t = R('src/template.html').split('%%ICON180%%').join(iconHref || icon180);
  const sub = { '%%CSS%%': R('src/style.css'), '%%VENDOR%%': R('src/vendor.js'), '%%ASTRO%%': R('node_modules/astronomy-engine/astronomy.browser.min.js'), '%%SKYDATA%%': R('src/skydata.json'), '%%TLES%%': JSON.stringify(tles), '%%LAUNCH%%': JSON.stringify(launch), '%%APP%%': app, '%%MANIFEST_LINK%%': manifestLink, '%%BUILD%%': BUILD };
  for (const k in sub) { const i = t.indexOf(k); if (i < 0) throw new Error('missing ' + k); t = t.slice(0, i) + sub[k] + t.slice(i + k.length); }
  return t;
}
const single = assemble2('<link rel="manifest" href="data:application/manifest+json;base64,' + Buffer.from(JSON.stringify(dataManifestObj)).toString('base64') + '">');
fs.writeFileSync('skytracker.html', single);
const SITE = process.env.SITE_DIR || 'site';
fs.mkdirSync(SITE, { recursive: true });
fs.writeFileSync(SITE + '/index.html', assemble2('<link rel="manifest" href="manifest.webmanifest">', 'apple-touch-icon.png'));
fs.writeFileSync(SITE + '/manifest.webmanifest', JSON.stringify(manifestObj, null, 1));
fs.copyFileSync('data/icon192.png', SITE + '/icon-192.png'); fs.copyFileSync('data/icon512.png', SITE + '/icon-512.png'); fs.copyFileSync('data/icon180.png', SITE + '/apple-touch-icon.png');
const ver = Date.now();
fs.writeFileSync(SITE + '/sw.js', `// SkyTracker service worker: NETWORK-FIRST for everything same-origin (no-store, so refreshes always pick up a new build); cache is offline fallback only
const CACHE='skytracker-${ver}';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{const cp=r.clone();caches.open(CACHE).then(c=>c.put(e.request,cp));return r;}).catch(()=>caches.match(e.request).then(m=>m||caches.match('./index.html'))));});
`);
console.log('build', BUILD, 'sw cache', ver);
console.log('skytracker.html', (fs.statSync('skytracker.html').size / 1024).toFixed(0) + ' KB; launches baked:', launch.list.length);
