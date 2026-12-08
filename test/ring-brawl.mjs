// Ring Brawl is the Street Brawler engine in one raised ring. The root game must stay unchanged.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONLY = process.argv[2] || '';

function chromePath() {
  for (const p of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
}
function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, path.normalize(rel));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS', name);
  else { failed++; console.error('FAIL', name, detail == null ? '' : (typeof detail === 'string' ? detail : JSON.stringify(detail))); }
}
async function boot(browser, href) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__rb, { timeout: 20000 });
  page.__errors = errors;
  return page;
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('root street brawler is unchanged', async (page, base) => {
  const root = await page.evaluate(async (origin) => {
    const html = await (await fetch(origin + '/index.html')).text();
    const sw = await (await fetch(origin + '/sw.js')).text();
    return {
      city: html.includes('CITY BRAWL') || html.includes('Street Brawler'),
      ringTitle: html.includes('<title>Ring Brawl</title>'),
      cache: /const CACHE = '([^']+)'/.exec(sw)?.[1] || ''
    };
  }, base.replace(/\/wrestling\/index\.html$/, ''));
  check('street brawler page is still the brawler', root.city && root.ringTitle === false, root);
  check('street brawler cache name was not replaced', root.cache.startsWith('street-brawler-'), root);
});

test('ring brawl is the brawler engine in one ring', async (page) => {
  const info = await page.evaluate(async (origin) => {
    const html = await (await fetch(origin + '/wrestling/index.html')).text();
    const sw = await (await fetch(origin + '/wrestling/sw.js')).text();
    return {
      title: html.includes('<title>Ring Brawl</title>'),
      rb2: html.includes("rb2_save"),
      cb2: html.includes('cb2_'),
      oldPin: html.includes('PIN F'),
      cache: /const CACHE = '([^']+)'/.exec(sw)?.[1] || ''
    };
  }, page.url().replace(/\/wrestling\/index\.html.*$/, ''));
  check('the page is titled Ring Brawl', info.title, info);
  check('saves use rb2_ and do not use cb2_', info.rb2 && info.cb2 === false, info);
  check('the old pin-and-finisher game is gone', info.oldPin === false, info);
  check('wrestling cache is ring-brawl-v4', info.cache === 'ring-brawl-v4', info.cache);
});

test('you cannot walk through the ring and a jump lands on the apron', async (page) => {
  const walked = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const mid = (ring.T + ring.B) / 2;
    rb.hero.x = ring.L - 8; rb.hero.y = mid; rb.hero.z = 0; rb.hero.st = 'idle'; rb.hero.vz = 0; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    rb.enemies[0].frozen = true; rb.enemies[0].x = 40; rb.enemies[0].y = 130;
    rb.hold('right', true);
    rb.step(40);
    rb.hold('right', false);
    return { x: rb.hero.x, z: rb.hero.z, zone: rb.zoneOf(rb.hero.x, rb.hero.y), lip: ring.L };
  });
  check('a walk stops at the side of the ring', walked.zone === 'floor' && walked.x <= walked.lip + 0.6, walked);

  const jumped = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const mid = (ring.T + ring.B) / 2;
    rb.hero.x = ring.L - 10; rb.hero.y = mid; rb.hero.z = 0; rb.hero.st = 'idle'; rb.hero.vz = 0; rb.hero.tookOff = null; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    rb.enemies[0].frozen = true; rb.enemies[0].x = 40; rb.enemies[0].y = 130;
    rb.press('jump');
    rb.hold('right', true);
    rb.step(50);
    rb.hold('right', false);
    return { x: rb.hero.x, z: rb.hero.z, zone: rb.zoneOf(rb.hero.x, rb.hero.y), h: ring.H };
  });
  check('a jump from the floor lands on the apron', jumped.zone === 'apron' && jumped.z >= jumped.h - 0.4, jumped);

  const ropes = await page.evaluate(() => {
    const rb = window.__rb;
    const ring = rb.ring;
    const mid = (ring.T + ring.B) / 2;
    rb.hero.x = (ring.L + ring.IL) / 2; rb.hero.y = mid; rb.hero.z = ring.H; rb.hero.st = 'idle'; rb.hero.vz = 0; rb.hero.tookOff = null; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    rb.hold('right', true);
    rb.step(30);
    rb.hold('right', false);
    return { x: rb.hero.x, zone: rb.zoneOf(rb.hero.x, rb.hero.y), inner: ring.IL };
  });
  check('walking on the apron does not cross the ropes', ropes.zone === 'apron' && ropes.x <= ropes.inner + 0.6, ropes);
});

test('a knockout opens the win screen and continue brings the next opponent', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const foe = rb.enemies[0];
    const name = foe.T.name;
    foe.hp = 1; foe.st = 'idle'; foe.dead = false;
    // Street Brawler's hurt path is on window.__cb
    window.__cb && window.__cb.koGang ? window.__cb.koGang(0) : (foe.hp = 0, foe.dead = true, foe.st = 'down', foe.z = 0);
    rb.step(90);
    const won = rb.state === 'result' && rb.result === 'win';
    rb.step(25);
    rb.press('punch');
    rb.step(3);
    const next = rb.enemies[0];
    return { won, state: rb.state, card: rb.card(), name, next: next && next.T.name, hp: next && next.hp };
  });
  check('KO shows the win result', out.won, out);
  check('continue starts the next opponent', out.state === 'play' && out.card === 1 && out.next && out.next !== out.name && out.hp > 0, out);
});

async function main() {
  const server = await serve();
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const base = origin + '/wrestling/index.html';
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const t of tests) {
      if (ONLY && t.name !== ONLY && !t.name.startsWith(ONLY)) continue;
      const page = await boot(browser, base);
      try {
        console.log('\n# ' + t.name);
        await t.fn(page, origin);
        const errs = (page.__errors || []).filter(e => !/adsbygoogle|pagead|googlesyndication|frame-ancestors|Content Security Policy/i.test(e));
        check(t.name + ' (no page errors)', errs.length === 0, errs);
      } catch (err) {
        check(t.name, false, String(err && err.stack || err));
      } finally {
        await page.browserContext().close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) { console.error('\n' + failed + ' check(s) failed'); process.exit(1); }
  console.log('\nAll checks passed');
}
main().catch(err => { console.error(err); process.exit(1); });
