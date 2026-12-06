const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const sz of [180, 192, 512]) {
    const p = await b.newPage({ viewport: { width: sz, height: sz }, deviceScaleFactor: 1 });
    await p.setContent(`<body style="margin:0;background:#000"><canvas id=c width=${sz} height=${sz}></canvas></body>`);
    await p.evaluate((sz) => {
      const c = document.getElementById('c').getContext('2d'); const s = sz;
      c.fillStyle = '#000'; c.fillRect(0, 0, s, s);
      // stars
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.2 + rnd() * 0.6) + ')'; const r = rnd() * s * 0.006 + s * 0.002; c.beginPath(); c.arc(rnd() * s, rnd() * s, r, 0, 7); c.fill(); }
      // horizon dome
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = s * 0.012; c.shadowColor = 'rgba(160,210,255,.8)'; c.shadowBlur = s * 0.04;
      c.beginPath(); c.arc(s / 2, s * 0.78, s * 0.34, Math.PI, 0); c.stroke();
      c.beginPath(); c.moveTo(s * 0.12, s * 0.78); c.lineTo(s * 0.88, s * 0.78); c.stroke();
      // orbit arc
      c.lineWidth = s * 0.008; c.strokeStyle = 'rgba(255,255,255,.7)';
      c.beginPath(); c.ellipse(s / 2, s * 0.86, s * 0.46, s * 0.62, -0.25, Math.PI * 1.12, Math.PI * 1.78); c.stroke();
      // satellite dot
      const x = s * 0.64, y = s * 0.27; const g = c.createRadialGradient(x, y, 0, x, y, s * 0.09); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.shadowBlur = 0; c.fillStyle = g; c.fillRect(x - s * .1, y - s * .1, s * .2, s * .2);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, s * 0.018, 0, 7); c.fill();
    }, sz);
    await p.locator('#c').screenshot({ path: `data/icon${sz}.png` });
  }
  await b.close();
})();
