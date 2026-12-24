# Contributing

Thank you for helping. For anything larger than a small fix, open an issue first
and describe the change and the reason. It avoids work on something that does not
fit the project.

## Set up

```bash
npm install
cp .env.example .env
npm run dev
```

The site runs without any Pi configuration. To test sign-in, payments or ads, see
"Running locally" in [DEPLOY.md](DEPLOY.md). To find your way around the code, read
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Rules

- **No build step.** Browser code is plain ES modules, served as written. A new
  frontend library needs a good reason and has to be stored in `public/vendor`.
- **Comments say why, not what.** Write one where the reason is not visible in the
  code.
- **Keep the privacy policy true.** If you change what is stored or sent, update
  `server/views/legal/privacy.html` in the same change.
- **Check both Pi paths.** Ordinary browsers and the Pi Browser use different code
  for sign-in. Payments and ads exist only in the Pi Browser.
- **Respect everyone who visits.** Test with a keyboard, at 320 px width, in a light
  and a dark theme, and with reduced motion.
- **Write plainly.** The interface uses short sentences and everyday words.

## Before you open a pull request

- `npm test` passes.
- New behaviour on the server has a test.
- `.env.example`, the README, `docs/` and `CHANGELOG.md` match the change.
- Visible changes come with a screenshot.

## Reporting a bug

Say what you expected, what happened, and whether it was in the Pi Browser, another
browser, or both. Add the relevant lines of `docker compose logs web` and remove
personal data first. For a payout or an ad, the System page of the admin panel and
"Check now" under Rewards usually point to the cause.

For security problems, follow [SECURITY.md](SECURITY.md).

## License

Contributions are released under the [PiOS License](LICENSE).
