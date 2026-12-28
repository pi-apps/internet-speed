// Versioned addresses for the site's own files.
//
// Every page is sent with /css, /js and /vendor addresses rewritten to
// /v/<build>/css/... where <build> is a hash of those files. A new release
// therefore has new addresses, and a browser or CDN can never combine a new
// page with a stylesheet or script it kept from the last one. Imports between
// modules are relative, so they stay inside the same version by themselves.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

export const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export const IMMUTABLE = 'public, max-age=31536000, immutable';

export function noStore(res) {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
}

const VERSIONED = ['css', 'js', 'vendor', 'assets'];

function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

export const BUILD = (() => {
  try {
    const hash = crypto.createHash('sha256');
    for (const dir of VERSIONED) {
      for (const file of files(path.join(publicDir, dir))) {
        hash.update(path.relative(publicDir, file).replaceAll('\\', '/'));
        hash.update(fs.readFileSync(file));
      }
    }
    hash.update(fs.readFileSync(path.join(publicDir, 'index.html')));
    return hash.digest('hex').slice(0, 8);
  } catch {
    return 'unknown';
  }
})();

/** Point a complete HTML document at this build's files. */
export function versioned(html) {
  return html
    .replace(/((?:href|src)=")\/(css|js|vendor)\//g, `$1/v/${BUILD}/$2/`)
    .replace(/((?:href|src)=")(\/assets\/[^"?#]+|\/manifest\.webmanifest)"/g, `$1$2?v=${BUILD}"`);
}

const pages = new Map();

/** A hand-written HTML file from public/, with this build's addresses. */
export function staticPage(rel, transform = (html) => html) {
  const file = path.join(publicDir, rel);
  const { mtimeMs } = fs.statSync(file);
  const hit = pages.get(file);
  if (hit?.mtimeMs === mtimeMs) return hit.html;
  const html = versioned(transform(fs.readFileSync(file, 'utf8')));
  pages.set(file, { mtimeMs, html });
  return html;
}

const serve = express.static(publicDir, { index: false, cacheControl: false });

/**
 * Handler for /v/:build. This build's files never change, so they are kept for
 * good. A page still open from the previous release gets the current file, but
 * nobody stores it under the old address. During development nothing is stored.
 */
export function buildFiles(req, res) {
  const missing = () => {
    noStore(res);
    res.status(404).type('text/plain').send('Not found.');
  };
  if (!/^\/(css|js|vendor)\//.test(req.path)) return missing();
  if (process.env.NODE_ENV === 'production' && req.params.build === BUILD) res.setHeader('Cache-Control', IMMUTABLE);
  else noStore(res);
  serve(req, res, missing);
}
