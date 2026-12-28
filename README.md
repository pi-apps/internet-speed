<div align="center">

<img src="public/assets/icon-192.png" width="88" height="88" alt="">

# Internet Speed

A speed and latency test for the Pi Network, with Pi sign-in, a daily leaderboard that pays its winner, donations, news and a full admin panel.

[![License: PiOS](https://img.shields.io/badge/license-PiOS-2130e0)](LICENSE)
[![Node 18+](https://img.shields.io/badge/node-18%2B-0b7347)](https://nodejs.org)
[![Pi Network](https://img.shields.io/badge/Pi-Testnet%20%26%20Mainnet-ff7a4f)](https://minepi.com)

[Mainnet](https://internetspeed.top) · [Testnet](https://test.internetspeed.top) · [Architecture](docs/ARCHITECTURE.md) · [HTTP API](docs/API.md) · [Deployment](DEPLOY.md)

</div>

![Home page after a latency run: every service drawn on a chart, closer to the centre means a shorter wait](docs/images/home.png)

## Contents

- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [How it works](#how-it-works)
- [Project layout](#project-layout)
- [Tests](#tests)
- [Deployment](#deployment)
- [Pi integration notes](#pi-integration-notes)
- [Known limits](#known-limits)
- [Contributing](#contributing)
- [License and credits](#license-and-credits)

## What it does

The site measures two things.

**Speed.** Download and upload come from the [OpenSpeedTest](https://openspeedtest.com) widget. It runs on their servers, so the test traffic never touches yours and a small VPS is enough.

**Latency.** The browser makes real HTTPS round trips to ten well-known services, one after another. The first request to each is thrown away because it also pays for DNS and TLS. A service that does not answer is shown as unreachable instead of being left out.

### For visitors

- A live chart of every service, with jitter, failed requests, a grade, and what the connection is good enough for
- A monitor that repeats the test every 1, 5 or 15 minutes
- A page for their own results, with a trend, a comparison with everyone else and CSV export
- Public statistics, and a status page for the last 24 hours
- A calculator for how much speed a household needs, a troubleshooting guide and a glossary
- Four themes, phone layouts from 320 px, installable as an app, and support for reduced motion

### On the Pi Network

- Sign-in with Pi, both in the Pi Browser and in ordinary browsers
- A daily leaderboard with a reward paid from the app wallet
- Donations in Pi with a message
- Optional ads before sign-in and before the latency test

### For whoever runs it

- An admin panel at `/admin`: overview, services, runs, accounts, rewards, donations, news, settings, activity log and system check
- Settings that apply at once, without a restart
- News with drafts, pinning, live preview and an RSS feed
- A home page section for another project of yours
- Clean URLs, sitemap, structured data and link previews

| Admin overview | Leaderboard | Phone, night theme |
|---|---|---|
| ![Admin overview](docs/images/admin.png) | ![Leaderboard](docs/images/leaderboard.png) | ![Home page on a phone](docs/images/mobile.png) |

<sub>The screenshots use sample data.</sub>

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/sepehrrostami/internet-speed.git
cd internet-speed
npm install
cp .env.example .env
npm run dev
```

Open <http://localhost:8080>. The database is created on the first start in `data/`.

Nothing has to be configured to try it. Without `PI_CLIENT_ID` there is no sign-in in ordinary browsers, and without `PI_API_KEY` there are no donations or rewards. The rest works.

With Docker:

```bash
cp .env.example .env
docker compose up -d --build
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it when a file changes |
| `npm start` | Starts the server |
| `npm test` | Runs the tests |
| `npm run fonts` | Downloads the font again. It is already in the repository |

## Configuration

Settings come from environment variables. [`.env.example`](.env.example) lists all of them with an explanation. These matter most:

| Variable | Purpose |
|---|---|
| `SITE_URL` | Public address. Canonical links, the sitemap and the sign-in address are built from it |
| `HASH_SALT` | Secret used to hash IP addresses and sign run tokens. Set it once and keep it |
| `ADMIN_USERNAMES` | Pi usernames that may open `/admin`, separated by commas |
| `TRUST_PROXY` | `1` behind Nginx. Without it, secure cookies and visitor addresses are wrong |
| `PI_NETWORK` | `testnet` or `mainnet` |
| `PI_CLIENT_ID` | OAuth client ID from the Pi Developer Portal |
| `PI_API_KEY` | Server API key, for payments and ad checks |
| `PI_WALLET_PRIVATE_SEED` | Seed of the app wallet, only for paying rewards |
| `ALT_NETWORK_URL` | Address of the same site on the other network |

Amounts, limits, ads, the notice bar, the list of services and the texts of the promoted project can also be changed in the admin panel. A value saved there wins over the environment until it is reset.

`PI_WALLET_PRIVATE_SEED` controls real money. Use a separate wallet that holds only what you plan to pay out, and never commit `.env`.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    UI[Pages and ES modules]
    Engine[Latency engine]
    Widget[OpenSpeedTest frame]
  end
  subgraph Server[Node and Express]
    Pages[Page renderer]
    API[JSON API]
    Payout[Payout worker]
  end
  DB[(SQLite)]
  Pi[Pi Platform API]
  Services[Google, Cloudflare, ...]
  OST[OpenSpeedTest servers]

  UI --> Pages
  UI --> API
  Engine --> Services
  Widget --> OST
  Pages --> DB
  API --> DB
  API --> Pi
  Payout --> Pi
  Payout --> DB
```

The server is one Express process with one SQLite file. Pages are rendered on the server, and the browser loads plain ES modules exactly as they are in this repository. There is no bundler and no frontend framework, so a stack trace points at a real line and a deploy is a file copy.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains each part: the latency engine, how a run is checked, how the winner is chosen, both payment flows, the database, the admin panel, caching and security. [docs/API.md](docs/API.md) lists every endpoint.

## Project layout

```
config/site.config.js   defaults, read from the environment
server/
  index.js              Express app: security headers, limits, routes, caching
  db.js, db-admin.js    schema and queries
  settings.js           settings that the admin panel can change
  targets.js            services that the latency test measures
  payout.js             reward payments in the background
  seo.js                metadata, structured data
  assets.js             versioned addresses for CSS and JavaScript
  site-nav.js           header, footer, notice and promoted project
  routes/               one file per area of the site
  util/                 Pi API, run tokens, sample checks, markup, layout
  views/, content/      text of the pages
public/
  index.html            home page template
  admin/index.html      shell of the admin panel
  css/                  tokens, layout, content pages, motion, admin
  js/                   one module per feature
  js/admin/             one module per admin page
  vendor/               GSAP, Lenis and Lucide, served locally
test/                   tests on Node's built-in runner
nginx/                  reverse proxy configuration
```

## Tests

```bash
npm test
```

The tests start the real routes on a temporary database. They cover how runs are checked, reward claims and payouts, donations, admin permissions, settings, services, metadata and links. No Pi account or network access is needed. Calls to Pi are replaced in the payout tests.

## Deployment

[DEPLOY.md](DEPLOY.md) goes from an empty server to a running site: DNS, Docker, Nginx, certificates, the Pi Developer Portal, CDN caching, backups and troubleshooting.

Testnet and Mainnet run the same code with different settings. Each needs its own copy and its own database:

```bash
cp .env.testnet.example .env    # Testnet
cp .env.mainnet.example .env    # Mainnet
```

## Pi integration notes

Things that are easy to get wrong when you build a Pi app.

**Sign-in**

- There are two mechanisms. OAuth sign-in does not run inside the Pi Browser, and `Pi.authenticate()` works only there.
- Detect the Pi Browser by its user agent. `window.Pi` exists in every browser that loads the SDK script.
- Wait for `Pi.init()` to settle before you call anything else.
- Ask for at least `username` and `payments`. With `username` alone, Pi answers "Authentication failed".
- The SDK session does not survive a page load. Call `Pi.authenticate()` again before `Pi.createPayment()`, or the payment never starts and no error appears.

**Payments**

- An app-to-user payment goes to a `uid`, not to a wallet address. Pi looks up the destination.
- It needs the user's `wallet_address` scope, otherwise Pi answers `401 missing_scope`. People who signed in before you asked for that scope have to sign in again.
- Pi allows one open app-to-user payment at a time. An unfinished one blocks the next.
- `pi-backend` sets no timeouts. Run payouts outside the HTTP request.
- `pi-backend` depends on `sodium-native`, which has prebuilt files for glibc only. It crashes on Alpine.

**Ads**

- A rewarded ad needs a signed-in user. Use an interstitial before sign-in.
- Check every rewarded view on the server. Only `mediator_ack_status === "granted"` counts.

**Frames and cookies**

- Pi shows the app inside a frame. Do not send `X-Frame-Options`. Use `frame-ancestors` instead.
- Allow `https://socialchain.app` in `connect-src`. The SDK calls it from the Pi Browser.
- Cookies need `SameSite=None` and `Secure`, so the server must know the request came over HTTPS. That is what `TRUST_PROXY` is for.

## Known limits

Latency is measured in the visitor's browser and sent to the server, so nobody can prove that a result is real. The server makes cheating harder: each run needs a signed token that works once, has to take a believable time, must reach enough services, and cannot be faster than a set floor. Keep the reward small. If you run it on Mainnet, set the payout mode to `admin-pays` and look at the winner before you pay.

Browser latency reads higher than `ping` in a terminal, because every sample is a full HTTPS request.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. For a security problem, follow [SECURITY.md](SECURITY.md) and do not open a public issue. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License and credits

Copyright (C) 2026 Sepehr Rostami. Released under the [PiOS License](LICENSE): you may use, change and distribute it, also commercially, for applications on the official Pi Network. You may not use it against Pi Network's intellectual property or systems, or to build something that competes with Pi Network. The [LICENSE](LICENSE) file is the binding text.

The speed test is [OpenSpeedTest](https://openspeedtest.com). Keep its credit under the widget if you reuse this project. The font is Archivo, the icons are Lucide, and motion uses GSAP and Lenis. Their licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Pi, Pi Network and the Pi logo are trademarks of the Pi Community Company. This project is independent and not endorsed by them.
