// The home page is a hand-written file (public/index.html). It is served
// through here, rather than straight from express.static, so it gets the same
// header, footer, canonical URL, social tags and structured data as every
// other page.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { site } from '../../config/site.config.js';
import { injectSeo, organization, website, webApplication } from '../seo.js';
import { versioned } from '../assets.js';
import { header, footer, headAssets, htmlAttrs, promo } from '../site-nav.js';

const router = Router();
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'index.html');

let cached = null;
function render() {
  const { mtimeMs } = fs.statSync(file);
  if (cached?.mtimeMs !== mtimeMs) {
    cached = {
      mtimeMs,
      html: injectSeo(fs.readFileSync(file, 'utf8'), {
        path: '/',
        social: {
          title: `${site.brand.name} — Speed & Latency Test`,
          description: 'Measure your speed, then see how far you really are from the services you use every day.',
        },
        jsonLd: [organization(), website(), webApplication()],
      }),
    };
  }
  // The shared parts depend on settings, so they are filled in per request.
  return versioned(cached.html
    .replace(/<!-- The home page\.[\s\S]*?-->\n/, '')
    .replace(/<html [^>]*>/, () => `<html ${htmlAttrs()}>`)
    .replace('<!--site:head-->', () => headAssets('/js/app.js'))
    .replace('<!--site:header-->', () => header({ onHome: true }))
    .replace('<!--site:promo-->', () => promo())
    .replace('<!--site:footer-->', () => footer({ onHome: true })));
}

export function homeModified() {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

router.get('/', (req, res) => {
  res.set({
    'Cache-Control': 'no-store, must-revalidate',
    'CDN-Cache-Control': 'no-store',
  });
  res.type('html').send(render());
});

router.get('/index.html', (req, res) => res.redirect(301, '/'));

export default router;
