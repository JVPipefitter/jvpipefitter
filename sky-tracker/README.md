# Sky Tracker

Point your phone at the sky: planets, bright stars, the ISS, Tiangong, and Starlink, plus pass predictions and launches.

- Live: [newlenoxworld.pages.dev](https://newlenoxworld.pages.dev/)
- Built with Grok Bot

## Run

```bash
npx --yes serve site
```

Gyro / compass mode needs HTTPS or localhost. Touch-to-look works from a file as well.

The default observer location is the Village of New Lenox, IL (41.5120, -87.9656). Use **Use GPS** or type your own latitude and longitude in Settings.

## Rebuild

```bash
npm install
node build.js
```

This writes `site/index.html` (PWA bundle) and `skytracker.html` (single-file copy). Live satellite elements come from [CelesTrak](https://celestrak.org/) (no API key). Launch listings come from [The Space Devs](https://thespacedevs.com/) public Launch Library API.
