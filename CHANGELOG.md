# Changelog

Versions follow [Semantic Versioning](https://semver.org).

## 2.0.0 - 2026-12-24

### Added

- Pages for the leaderboard, personal results, service status, a glossary and
  using the site with Pi.
- A live chart of the latency test, jitter, failed requests, a grade and what the
  connection is good enough for.
- Admin panel with a page for each area, an activity log, a system check, search
  with `Ctrl+K`, and export and import of settings.
- The list of measured services can be changed in the admin panel.
- A notice bar, and a section that presents another project.
- Clean URLs, sitemap, RSS feed, structured data and link previews.
- Automated tests.

### Changed

- New design for every page, with four themes.
- The ad before the latency test is now an interstitial.
- Libraries and the font are served from the site itself.

### Fixed

- A winner could not claim the reward, because the payout lock was taken twice.
- A payout that was retried after a timeout could be sent a second time.
- One service sent several times counted as several services on the leaderboard.
- Visitor addresses could be forged with `X-Forwarded-For`.
- Anyone could cancel a donation, and a completed donation could change state.

### Security

- `.gitignore` and `.dockerignore` keep `.env` and the database out of the
  repository and the image.
- CSV exports neutralise cells that a spreadsheet would run as a formula.

### Upgrading from 1.0

Copy the new files over the old ones and keep `.env` and `data/`. New columns and
tables are created at the first start. Make a backup of the database first.

## 1.0.0

First public version.
