# Architecture

How the code is put together and why. Read this before you change something
that crosses more than one file.

- [Overview](#overview)
- [A page request](#a-page-request)
- [The latency test](#the-latency-test)
- [Saving a run](#saving-a-run)
- [The leaderboard](#the-leaderboard)
- [Sign-in](#sign-in)
- [Payments](#payments)
- [Ads](#ads)
- [Settings](#settings)
- [Admin panel](#admin-panel)
- [Database](#database)
- [Browser code](#browser-code)
- [Caching](#caching)
- [Security](#security)
- [How to extend it](#how-to-extend-it)

## Overview

One Node process runs Express and writes to one SQLite file. The browser loads
server-rendered HTML and plain ES modules. Nothing is compiled.

| Decision | Reason | Cost |
|---|---|---|
| SQLite instead of a database server | One file to back up, nothing to operate | One process per site |
| No frontend framework or bundler | Files are served as written, few dependencies to maintain | Rendering is done by hand |
| Latency measured in the browser | It shows the visitor's own route, not the server's | A result cannot be proven |
| Speed test in a frame | No test traffic on your server | It is a third-party service, and its result is not available to this site |
| Libraries kept in `public/vendor` | The security policy only allows scripts from this site and Pi | They are updated by hand |

## A page request

`server/index.js` puts requests through these steps, in this order:

1. Helmet sets the security headers. `connect-src` is worked out for each
   request, because an administrator can add a service while the site runs.
2. Compression, JSON bodies up to 16 kB, cookies.
3. A limit of 300 API requests per minute per address. Sensitive endpoints have
   their own lower limits.
4. `robots.txt`, the sitemap and the feed.
5. The home page, news and content pages.
6. The admin shell, for `/admin` and every path below it.
7. The JSON API under `/api`.
8. Static files from `public/`, then the 404 page.

Every page shares its header, footer, notice and promoted project through
`server/site-nav.js`. Content pages are fragments in `server/views` or renderers
in `server/content`, wrapped by `server/util/shell.js`. The home page is
`public/index.html`, a template with markers such as `<!--site:header-->` that
`server/routes/home.js` fills in. `server/seo.js` writes the canonical address,
link previews and structured data for all of them.

## The latency test

The engine is `PingRunner` in `public/js/globalping.js`.

For each service, one after another:

1. Send a `no-cors` request with caching off and a unique query string.
2. Measure until the response arrives, or give up after the timeout.
3. Repeat for the configured number of requests, with a short pause.
4. Drop the first timing, which includes DNS, TCP and TLS setup.

| Value | How it is calculated |
|---|---|
| Latency | Lowest remaining timing. Noise only ever adds time |
| Jitter | Average difference between one timing and the next |
| Failed requests | Requests without an answer, as a share of all requests |
| Result of the run | Median latency of the services that answered |

`public/js/quality.js` turns these into a grade: 60% latency, 25% jitter and 15%
failed requests. It also rates browsing, streaming, calls and games. Services
that never answered do not count as failed requests, because they are usually
blocked on the visitor's network. The grade is for display. The server does not
store it, and it does not affect the leaderboard.

`public/js/range.js` draws the chart on the home page from the events that the
engine sends.

## Saving a run

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant D as SQLite
  B->>S: GET /api/runs/token
  S-->>B: signed token with the start time
  B->>B: measure every service
  B->>S: POST /api/runs (samples, token)
  S->>S: clean the samples, check the token
  S->>D: store the run
  S-->>B: 201 Created
```

The server trusts none of the numbers it receives:

- `server/util/samples.js` keeps known services only, each of them once, with a
  latency from 0 to 60 seconds.
- `server/util/run-token.js` checks the signature, that the token belongs to this
  browser, that it was not used before, and that the time since it was issued is
  between the minimum and maximum run duration.
- A run with a latency below the floor (3 ms by default) is treated as made up.

A run that fails the token check or the floor is still saved to the visitor's
history, but without a verified duration, so it never ranks.

Used tokens are remembered in memory. This is one reason why each site must run
as a single process.

IP addresses are not stored. The run keeps a salted hash, the provider, and the
country and city from the lookup. `GEO_PROVIDER=none` turns the lookup off.

## The leaderboard

A run counts for a day when all of this is true:

- the person was signed in, and the account is not excluded
- the run has a verified duration
- enough services answered (6 by default)
- no latency is below the floor

The score of a run is the average latency of the services that answered. Each
person is ranked by their best run of the day, lowest first. The day boundary
can be shifted from UTC in the settings (`server/util/period.js`).

When a reward is paid, the standings of that day are frozen at the time of the
payment.

## Sign-in

`public/js/pi.js` picks one of two ways:

- **Pi Browser:** `Pi.authenticate()` from the SDK.
- **Any other browser:** a redirect to Pi's OAuth page and back to
  `/signin/callback`, which checks the `state` value.

Both end with an access token that the browser posts to `/api/auth/pi`. The
server asks Pi who the token belongs to and ignores any name that the browser
sends. It then creates a session with a random token in an `HttpOnly` cookie. The
database holds only the SHA-256 hash of that token.

Runs that were made in the same browser before signing in move to the account.

## Payments

### Donations: from the visitor to the app

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant P as Pi
  B->>P: Pi.createPayment
  P-->>B: payment id
  B->>S: POST /api/payments/approve
  S->>P: read the payment, check owner and amount
  S->>P: approve
  P-->>B: the visitor signs, transaction id
  B->>S: POST /api/payments/complete
  S->>P: complete
  S-->>B: done
```

The amount and the owner come from Pi, not from the browser. A payment that was
interrupted is finished through `/api/payments/incomplete` the next time the
visitor signs in. A completed donation cannot return to another state.

### Rewards: from the app to the winner

`server/payout.js` pays in the background, because Pi can take longer than a
proxy is willing to wait. The request returns `202` and the page asks for the
status.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing: claim lock taken
  processing --> creating
  creating --> submitting: payment id saved
  submitting --> completing: transaction id saved
  completing --> paid
  processing --> failed
  creating --> failed
  submitting --> failed
  completing --> failed
  failed --> processing: retry
  paid --> [*]
```

What keeps a reward from being paid twice:

- A day can have one reward row. The database enforces it.
- `startPayout()` is the only place that takes the lock.
- The payment id and the transaction id are saved as soon as they are known.
- A retry asks Pi whether the earlier payment already has a transaction. If it
  does, the payout is completed and not sent again.
- Once a payment exists for one person, it is never redirected to another.
- After a restart, payouts that were in progress are marked as failed so that
  they can be retried safely.

There are two modes. With `winner-claims` the winner presses a button. With
`admin-pays` an administrator reviews and pays. The second is the right choice
when the amount is worth cheating for.

## Ads

`runAdGate()` in `public/js/ads.js` can show an interstitial before sign-in and
before a latency test. It works only in a Pi Browser that supports ads. If an ad
is not available, the visitor continues, unless the site is set to block.
Repeated runs from the monitor never show an ad.

Rewarded ads are supported by the same function. The server checks them at
`/api/ads/verify`, but nothing on the site uses one by default.

## Settings

A setting has two sources: the default in `config/site.config.js`, which reads
the environment, and a value saved in the `settings` table. The saved value wins.

`SCHEMA` in `server/settings.js` describes each setting once, with its type,
limits and help text. The admin panel builds its forms from it and the API
checks changes against it. A save is all or nothing: one invalid value stops the
whole change.

Code reads a setting when it needs it, with `get('rewards.amount')`, so changes
apply at once.

## Admin panel

`public/admin/index.html` is a shell. `public/js/admin/main.js` reads the path
and shows the module for that page. Each module exports `title` and
`render(el, ctx)`.

Access depends on the Pi username of the session and the `ADMIN_USERNAMES`
variable. Every endpoint checks it. The list can only be changed on the server,
so nobody can make themselves an administrator through the panel.

Requests that change something must be sent as JSON, which stops forms on other
sites from posting to the API. Every change is written to `audit_log` with the
person, the time and the old and new values.

## Database

The schema is in `server/db.js` and is created at start. New columns are added
there with `ALTER TABLE` when they are missing. The file uses write-ahead
logging, so copy it with `sqlite3 .backup` and not with `cp`.

| Table | Content |
|---|---|
| `users` | Pi uid, username, granted scopes, whether the account is excluded |
| `sessions` | Hashed session tokens and when they expire |
| `runs` | One row per latency test: owner, time, provider, place, verified duration |
| `samples` | One row per service in a run |
| `donations` | Payments from visitors and their state |
| `rewards` | One row per day: winner, score, amount, payment and transaction ids, state |
| `posts` | News |
| `ad_views` | Rewarded ads that were checked with Pi |
| `settings` | Values saved in the admin panel, including the list of services |
| `audit_log` | Changes made in the admin panel |

## Browser code

| File | Role |
|---|---|
| `app.js` | Home page |
| `site.js` | Start-up for every content page |
| `shell.js` | Menu, header, notice, brand text |
| `globalping.js`, `quality.js` | Measuring and grading |
| `range.js`, `chart.js` | Charts, drawn as SVG |
| `pi.js`, `donate.js`, `ads.js` | Pi sign-in, donations, ads |
| `leaderboard.js`, `leaderboard-page.js` | Standings and rewards |
| `account-page.js`, `stats-page.js`, `status-page.js` | One module per page |
| `theme.js`, `fx-preload.js` | Themes, set before the first paint |
| `fx.js` | Motion with GSAP and Lenis |
| `util.js`, `dialog.js` | Shared helpers |

Colours, spacing and type are variables in `public/css/tokens.css`, with one
block per theme. Two colours come from the logo: ultramarine for actions and for
the field behind the chart, coral for the signal. The `--h-*` variables belong to
that field and to the rings of the chart. Motion is an addition: pages work when `fx.js` does not load,
and it does not start for people who ask for reduced motion.

## Caching

| Content | Rule |
|---|---|
| Pages and personal API answers | Not stored |
| CSS, JavaScript and the icon sprite | 1 year, at an address that contains the build: `/v/<build>/js/app.js` |
| Logo and app icons | 1 day; pages add `?v=<build>` |
| Fonts | 1 year |
| PNG icons and the preview image | 1 day |
| Public statistics | 1 minute, also in server memory |

## Security

- **Scripts** are allowed only from this site and the Pi SDK.
- **Frames:** only Pi's own domains may embed the site.
- **Secrets** stay in the environment. The panel shows whether a key is set, never
  its value.
- **Text from people** is escaped. News posts support a small set of markup and no
  raw HTML.
- **SQL** uses prepared statements.
- **CSV exports** neutralise cells that a spreadsheet would run as a formula.
- **Addresses of visitors** come from the trusted proxy chain, so a forged
  `X-Forwarded-For` header has no effect.
- **Service addresses** must be `https` with a normal hostname, because they become
  part of the security policy.

The remaining risk is described under
[Known limits](../README.md#known-limits).

## How to extend it

**Add a service to the test.** Use Admin, Services. For a new default, add it to
`pingTargets` in `config/site.config.js`. Choose a small public file.

**Add a page.** Write a fragment in `server/views/pages`, add an entry to `PAGES`
in `server/routes/pages.js`, and link it in `server/site-nav.js`. The sitemap
picks it up.

**Add a setting.** Put the default in `config/site.config.js`, add one entry to
`SCHEMA` in `server/settings.js`, and read it with `get()`. The form appears by
itself.

**Add an admin page.** Create a module in `public/js/admin`, register it in
`main.js`, and link it in `public/admin/index.html`. Put the endpoint in
`server/routes/admin.js` and call `requireAdminSession` first.

**Add a theme.** Copy a block in `public/css/tokens.css`, then add its id to
`THEMES` in `public/js/theme.js`, to the list in `public/js/fx-preload.js` and to
`appearance.defaultTheme` in `server/settings.js`.
