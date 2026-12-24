# HTTP API

Everything under `/api` speaks JSON unless noted. The site itself is the only
intended client, so paths may change between major versions.

**Limits.** 300 requests per minute per address for all of `/api`, plus the lower
limits listed below. A blocked request gets `429`.

**Errors** look like `{ "error": "What went wrong." }` with a matching status.

**Access**

| Mark | Meaning |
|---|---|
| Public | No sign-in |
| Visitor | Uses the visitor's browser cookie, or the account when signed in |
| Pi user | Needs a session from `/api/auth/pi` |
| Admin | Needs a session whose username is in `ADMIN_USERNAMES` |
| Token | Needs `?token=` with the value of `ADMIN_TOKEN`. For scripts |

## General

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/config` | Public | Settings the browser needs: brand, services, limits, features |
| `GET /api/ipinfo` | Public | Address, provider and approximate place of the caller |
| `GET /api/health` | Public | `ok`, build id and uptime. Used by Docker's health check |
| `GET /api/news` | Public | Published posts |

## Sign-in

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/auth/pi` | Public | Exchanges `{ accessToken }` for a session. 30 per 10 minutes |
| `GET /api/auth/me` | Public | Whether the caller is signed in, and as whom |
| `POST /api/auth/logout` | Public | Ends the session |
| `GET /api/auth/diagnose` | Token | Checks the Pi configuration, cookies and proxy |

## Latency runs

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/runs/token` | Visitor | Signed token. Ask for it before measuring |
| `POST /api/runs` | Visitor | Saves a run. 30 per 10 minutes |
| `GET /api/runs/mine` | Visitor | The caller's runs. `?limit=`, 100 at most |
| `GET /api/runs/mine.csv` | Visitor | The same as CSV |
| `DELETE /api/runs/mine` | Visitor | Deletes the caller's runs |
| `GET /api/runs/export.csv` | Token | All runs as CSV |

```http
POST /api/runs
Content-Type: application/json

{
  "token": "<from /api/runs/token>",
  "platform": "Windows",
  "browser": "Chrome",
  "samples": [
    { "target": "google", "latency": 24.6, "ok": true },
    { "target": "telegram", "latency": null, "ok": false }
  ]
}
```

The answer is `201` with `{ "id": 42, "saved": true, "isp": "...", "signedIn": true }`.
Without a valid token the run is saved but does not rank.

## Statistics

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/stats` | Public | Totals, averages per service and provider for 30 days, and by hour for 7 days |
| `GET /api/stats/status` | Public | How often each service answered in the last 24 hours |

## Leaderboard and rewards

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/rewards/leaderboard` | Public | Standings of `?day=YYYY-MM-DD`, today by default. Includes the caller's place when signed in |
| `GET /api/rewards/archive` | Public | Winners of the last 14 days |
| `GET /api/rewards/status` | Public | State of the payout for `?day=` |
| `POST /api/rewards/claim` | Pi user | The winner claims `{ day }`. 10 per hour. Answers `202` and pays in the background |
| `GET /api/rewards/history` | Token | The last 60 rewards |

## Donations

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/payments/approve` | Pi user | Approves `{ paymentId }` after checking its owner and amount |
| `POST /api/payments/complete` | Public | Completes `{ paymentId, txid }`. Pi checks the transaction |
| `POST /api/payments/incomplete` | Public | Finishes a payment that was interrupted |
| `POST /api/payments/cancel` | Pi user | Marks the caller's own open donation as cancelled |
| `GET /api/payments/recent` | Public | Recent donations and totals |
| `GET /api/payments/export.csv` | Token | All donations as CSV |

The four `POST` endpoints share a limit of 40 per 10 minutes.

## Ads

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/ads/verify` | Public | Checks a rewarded view, `{ adId, placement }`, with Pi. 60 per 10 minutes |

## Admin

All of these need an administrator, except `GET /api/admin/session`, which only
says whether the caller is one. Requests that change something must have
`Content-Type: application/json`. Lists accept `limit`, `offset` and `q`.

| Method and path | Purpose |
|---|---|
| `GET /api/admin/session` | Whether the caller may enter |
| `GET /api/admin/state` | All settings with their limits, and server state |
| `GET /api/admin/overview` | Figures for `?days=7`, `30` or `90`, and what needs attention |
| `PUT /api/admin/settings` | Saves `{ settings: { "rewards.amount": 0.2 } }`. All or nothing |
| `POST /api/admin/settings/reset` | Returns `{ key }` to its default |
| `GET`, `PUT /api/admin/services` | The list of measured services |
| `POST /api/admin/services/reset` | Restores the default list |
| `GET /api/admin/runs`, `GET /api/admin/runs.csv` | Saved runs |
| `DELETE /api/admin/runs/:id` | Deletes a run |
| `GET /api/admin/users`, `GET /api/admin/users/:id` | Accounts |
| `POST /api/admin/users/:id/exclude` | Takes an account off the leaderboard, `{ excluded, reason }` |
| `POST /api/admin/users/:id/sign-out` | Ends all sessions of an account |
| `GET /api/admin/leaderboard` | Standings with account ids, `?day=` |
| `POST /api/admin/rewards/pay` | Pays the winner of `{ day, amount }` |
| `GET /api/admin/rewards/status` | State of a payout |
| `POST /api/admin/rewards/release` | Unlocks a payout that is stuck |
| `POST /api/admin/rewards/settle-pending` | Settles open payments on the Pi side |
| `GET /api/admin/payout-check` | Tests the payout connection without paying |
| `GET /api/admin/donations`, `GET /api/admin/donations.csv` | Donations |
| `GET`, `POST /api/admin/news` | Lists and creates posts |
| `PUT`, `DELETE /api/admin/news/:id` | Changes and deletes a post |
| `POST /api/admin/news/preview` | Renders a post without saving it |
| `GET /api/admin/activity` | Log of changes, `?area=` and `?before=` |
| `GET /api/admin/system` | Environment check, memory and storage. Never shows secrets |
| `POST /api/admin/system/clear-sessions` | Removes expired sessions |

## Other addresses

| Path | Content |
|---|---|
| `/robots.txt`, `/sitemap.xml` | For search engines |
| `/news/feed.xml` | RSS |
| `/validation-key.txt` | Domain check for the Pi Developer Portal |
| `/signin/callback` | Where Pi returns after OAuth sign-in |
