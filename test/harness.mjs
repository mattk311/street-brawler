// Shared Puppeteer harness. Every suite fails on pageerror, console.error, or a failed local asset.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.json': 'application/json'
};

export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium'
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error('Chrome not found. Set CHROME_PATH.');
}

export function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, path.normalize(rel));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('no');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function createReporter() {
  let failed = 0;
  let passed = 0;
  function check(name, cond, detail) {
    if (cond) {
      passed++;
      console.log('PASS', name);
    } else {
      failed++;
      console.error('FAIL', name, detail == null ? '' : (typeof detail === 'string' ? detail : JSON.stringify(detail)));
    }
  }
  function summary(label) {
    if (failed) {
      console.error('\n' + failed + ' check(s) failed' + (label ? ' in ' + label : ''));
      return 1;
    }
    console.log('\nAll checks passed' + (label ? ' in ' + label : '') + ' (' + passed + ')');
    return 0;
  }
  return {
    check,
    summary,
    get failed() { return failed; },
    get passed() { return passed; }
  };
}

const AD_NOISE = /adsbygoogle|pagead|googlesyndication|doubleclick|googleadservices|frame-ancestors|Content Security Policy/i;

export function localAssetProblem(url, origin) {
  if (!url) return false;
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return false;
  try {
    const u = new URL(url);
    return u.origin === origin;
  } catch {
    return false;
  }
}

export function attachWatchers(page, origin) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + String(e)));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push('console.error: ' + msg.text());
  });
  page.on('requestfailed', req => {
    const url = req.url();
    if (!localAssetProblem(url, origin)) return;
    const err = req.failure() && req.failure().errorText;
    errors.push('requestfailed: ' + url + (err ? ' (' + err + ')' : ''));
  });
  page.on('response', res => {
    const url = res.url();
    if (!localAssetProblem(url, origin)) return;
    if (res.status() >= 400) errors.push('HTTP ' + res.status() + ' ' + url);
  });
  page.__errors = errors;
  return errors;
}

export function pageErrors(page) {
  return (page.__errors || []).filter(e => !AD_NOISE.test(e));
}

export async function launchBrowser() {
  return puppeteer.launch({
    executablePath: chromePath(),
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
}

export async function boot(browser, href, origin, storage) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  attachWatchers(page, origin);
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  if (storage) {
    await page.evaluate(s => {
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }, storage);
    await page.goto(href, { waitUntil: 'domcontentloaded' });
  }
  return page;
}

export async function waitFor(page, fn, timeout = 20000) {
  await page.waitForFunction(fn, { timeout });
}

export async function hold(page, key, ms) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
}

export function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

export function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}
