# JVPipefitter

Union pipefitter. All-in on Grok since day one.

I don't write code for a living. I build tools I actually need — on the job and at home — with Grok Build, Grok Bot, and Grok Imagine.

- Live showcase: [jvpipefitter.pages.dev](https://jvpipefitter.pages.dev/)
- X: [@JVPipefitter](https://x.com/JVPipefitter)

## Projects

### Showcase (`showcase/`)

The portfolio site itself. Field apps, a sky tracker, a 3D town, a puzzle game, and a product ad, all in one place.

- Live: [jvpipefitter.pages.dev](https://jvpipefitter.pages.dev/)
- Built with Grok Bot and Grok Imagine

### Sky Tracker (`sky-tracker/`)

Point your phone at the sky to find planets, bright stars, the ISS, Tiangong, and Starlink. Pass predictions and upcoming launches are built in. Compass and gyro mode work on a phone over HTTPS.

- Live: [newlenoxworld.pages.dev](https://newlenoxworld.pages.dev/)
- Built with Grok Bot
- Default location is the Village of New Lenox, Illinois. Tap **Use GPS** to use your own position.

### New Lenox World (`new-lenox-world/`)

A 3D miniature of my hometown. Spin the globe, fly in, and walk around the village — Christmas edition.

- Live: [newlenoxworld.pages.dev/world/](https://newlenoxworld.pages.dev/world/)
- Built with Grok Bot
- 3D models are shipped as `.glb.gz`. The app decompresses them in the browser, so serve the folder over HTTP (`npx serve`) rather than opening the file directly.

### Obelisk (`obelisk/`)

A 3D stacking puzzle — Tower of Hanoi with 100 boards. Move the discs, beat the clock, hit the move target.

- Live: [obelisk-game.pages.dev](https://obelisk-game.pages.dev/)
- Built with Grok Build

## Run locally

Every project is static. From this repo:

```bash
# Showcase
npx --yes serve showcase

# Sky Tracker
npx --yes serve sky-tracker/site

# New Lenox World (needs a local server so the models can load)
npx --yes serve new-lenox-world

# Obelisk
npx --yes serve obelisk
```

You can also open `showcase/index.html` or `sky-tracker/site/index.html` directly. Sky Tracker's gyro compass and New Lenox World's models need a local server (or HTTPS).

## Rebuild Sky Tracker

The `site/` folder is already built and ready to serve. To regenerate it from source:

```bash
cd sky-tracker
npm install
node build.js
```

`node build_data.js` rebuilds `src/skydata.json` from the npm data packages.

## License

MIT © 2026 James Vanderlaan
