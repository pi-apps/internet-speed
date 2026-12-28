import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import site, { safeOrigin } from '../config/site.config.js';
import { targetOrigins } from './targets.js';
import { BUILD, IMMUTABLE, buildFiles, noStore, publicDir, staticPage } from './assets.js';
import { brandMark } from './site-nav.js';
import core from './routes/core.js';
import runs from './routes/runs.js';
import auth from './routes/auth.js';
import payments from './routes/payments.js';
import rewards from './routes/rewards.js';
import { recoverInterruptedPayouts } from './payout.js';
import admin from './routes/admin.js';
import ads from './routes/ads.js';
import news from './routes/news.js';
import pages from './routes/pages.js';
import home from './routes/home.js';
import discovery from './routes/discovery.js';
import { shell as notFoundPage, lostPage } from './util/shell.js';
import stats from './routes/stats.js';

const STARTED_AT = Date.now();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', site.server.trustProxy);

const widgetOrigin = safeOrigin(site.widget.url);
const frameSrc = ["'self'", 'https://openspeedtest.com'];
if (widgetOrigin && !frameSrc.includes(widgetOrigin)) frameSrc.push(widgetOrigin);

const PI_ORIGINS = [
  'https://sdk.minepi.com',
  'https://api.minepi.com',
  'https://accounts.pinet.com',
  'https://socialchain.app',
  'https://*.minepi.com',
  'https://*.pinet.com',
  'https://*.socialchain.app',
];

const piSources = site.pi.enabled ? PI_ORIGINS : [];

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': [
          "'self'",
          ...(site.pi.enabled ? ['https://sdk.minepi.com'] : []),
          ...site.csp.scriptSrc,
        ],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:'],
        'font-src': ["'self'", 'data:'],

        // Looked up per request: an administrator can add a service while the
        // site is running, and the browser must be allowed to reach it.
        'connect-src': ["'self'", () => targetOrigins().join(' '), ...piSources, ...site.csp.connectSrc],
        'frame-src': [...frameSrc, ...piSources],
        'child-src': [...frameSrc, ...piSources],

        'frame-ancestors': [
          "'self'",
          'https://*.minepi.com',
          'https://*.pinet.com',
          'https://*.socialchain.app',
        ],
        'upgrade-insecure-requests': null,
      },
    },

    frameguard: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

app.use(compression());

app.use((req, res, next) => {
  res.set('X-App-Build', BUILD);
  next();
});

app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());

app.use(
  '/api',
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  })
);

app.get('/validation-key.txt', (req, res) => {
  if (!site.pi.validationKey) return res.status(404).type('text/plain').send('');
  res.type('text/plain').set('Cache-Control', 'no-cache').send(site.pi.validationKey);
});

app.get('/signin/callback', (req, res) => {
  noStore(res);
  res.set('X-Robots-Tag', 'noindex');
  res.type('html').send(staticPage('signin/callback.html'));
});

// Discovery (robots, sitemap, feed) goes first: /news/feed.xml must not be
// taken for a post slug by the news router.
app.use(discovery);
app.use(home);
app.use(news);
app.use(pages);

// One page; public/js/admin/ decides what to show for the rest of the path.
app.get(/^\/admin(\/.*)?$/, (req, res) => {
  noStore(res);
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.type('html').send(staticPage('admin/index.html', (html) => html.replaceAll('<!--site:mark-->', () => brandMark())));
});

app.use('/api', (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex');
  next();
});
app.use('/api', core);
app.use('/api/auth', auth);
app.use('/api/runs', runs);
app.use('/api/payments', payments);
app.use('/api/rewards', rewards);
app.use('/api/admin', admin);
app.use('/api/ads', ads);
app.use('/api/stats', stats);

const REVALIDATED = 'no-cache';

app.use('/v/:build', buildFiles);

app.use(
  express.static(publicDir, {
    index: false,
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        // Pages are served from their clean URLs; a raw .html address that
        // is still reachable (tools, test pages) should not be indexed.
        res.setHeader('X-Robots-Tag', 'noindex');
        return noStore(res);
      }
      if (/[\\/]fonts[\\/]/.test(filePath)) return res.setHeader('Cache-Control', IMMUTABLE);
      // Pages ask for icons with ?v=<build>; link previews and the manifest do not.
      if (/[\\/]assets[\\/]/.test(filePath)) return res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cache-Control', REVALIDATED);
    },
  })
);

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  noStore(res);
  res.status(404).send(
    notFoundPage({
      title: `Not found — ${site.brand.name}`,
      description: 'That page does not exist.',
      active: '',
      path: req.path,
      noindex: true,
      main: lostPage({
        title: 'Off the edge of the chart',
        text: 'There is no page at this address. It may be mistyped, or the page may have moved.',
      }),
    })
  );
});

app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

app.use((err, req, res, _next) => {
  console.error('[error]', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

export { BUILD, STARTED_AT };

recoverInterruptedPayouts();

process.on('unhandledRejection', (reason) => {
  console.error('[unhandled rejection]', reason?.stack || reason);
});

process.on('uncaughtException', (err) => {
  console.error('[uncaught exception] the process will exit and be restarted:', err?.stack || err);
  process.exit(1);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`[shutdown] received ${signal}`);
    process.exit(0);
  });
}

app.listen(site.server.port, site.server.host, () => {
  console.log(`▲ ${site.brand.name} listening on http://${site.server.host}:${site.server.port}`);
  console.log(`  build: ${BUILD}`);
  console.log(`  widget: ${site.widget.url}`);
});
