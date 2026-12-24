# Security

## Reporting a problem

Please do not open a public issue. Use **Report a vulnerability** under the
repository's Security tab if it is available, or write to the contact address on
the [About page](https://internetspeed.top/about).

Include what you did, what happened, and what an attacker could gain. If money or
other people's data is involved, use Testnet and your own account to show it.

## Supported version

Fixes go into the latest version on `main`.

## Known and accepted

Latency is measured in the visitor's browser, so a determined person can send
made-up results. The README explains the checks and the recommended payout mode
under [Known limits](README.md#known-limits). A way around the run token, the
leaderboard rules or the payout lock is still worth reporting.

## If you run this site

- Keep `.env` out of the repository. `.gitignore` already excludes it.
- Use a separate wallet for rewards, holding only what you plan to pay out.
- If the wallet seed or the API key may have leaked, move the funds first and
  replace the key afterwards.
- Set `HASH_SALT` to a long random value.
