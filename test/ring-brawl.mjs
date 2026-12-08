// Headless checks for the wrestling spinoff. Street Brawler at the repo root must stay unchanged.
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
      city: html.includes('CITY BRAWL') || html.includes('City Brawl') || html.includes('street-brawler'),
      ring: html.includes('RING BRAWL'),
      cache: /const CACHE = '([^']+)'/.exec(sw)?.[1] || ''
    };
  }, base.replace(/\/wrestling\/index\.html$/, ''));
  check('street brawler page is still the brawler', root.city && root.ring === false, root);
  check('street brawler cache name was not replaced', root.cache.startsWith('street-brawler-'), root);
});

test('entrance theme plays and can be skipped', async (page) => {
  const began = await page.evaluate(() => {
    window.__rb.start('brick', 'luna');
    return { state: window.__rb.state, theme: window.__rb.themeOn, who: window.__rb.hero && window.__rb.hero.name };
  });
  check('entrance starts with a theme', began.state === 'enter' && began.theme === true && began.who === 'BRICK MALONE', began);
  await page.evaluate(() => window.__rb.skip());
  const foeIn = await page.evaluate(() => ({ state: window.__rb.state, theme: window.__rb.themeOn }));
  check('the opponent gets an entrance too', foeIn.state === 'enter' && foeIn.theme === true, foeIn);
  await page.evaluate(() => window.__rb.skip());
  const fight = await page.evaluate(() => window.__rb.state);
  check('a second skip starts the match', fight === 'fight', fight);
});

test('each wrestler can trigger their finisher', async (page) => {
  const rows = await page.evaluate(() => {
    const rb = window.__rb;
    return rb.roster.map(w => {
      rb.start(w.id, w.id === 'luna' ? 'brick' : 'luna');
      rb.skip(); rb.skip();
      rb.doFinisher();
      return { id: w.id, fin: rb.hero && rb.hero.fin, st: rb.hero && rb.hero.st, name: w.finName };
    });
  });
  const want = ['elbow', 'superkick', 'jackknife', 'sharp', 'stunner', 'tomb', 'spear', 'moonsault', 'choke', 'figure', 'ddt', 'german', 'splash'];
  check('there are at least 8 wrestlers', rows.length >= 8, rows.length);
  check('every finisher starts', rows.length === want.length && rows.every((r, i) => r.fin === want[i] && r.st === 'finisher'), rows);
});

test('a taunt builds the finisher meter', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.setMeter(10);
    const before = rb.meter;
    rb.press('taunt');
    rb.step(2);
    return { before, after: rb.meter, st: rb.hero.st, open: rb.hero.open };
  });
  check('taunt raises the meter and leaves you posing', out.after > out.before && (out.st === 'taunt' || out.open > 0), out);
});

test('pin counts to three and a mash kicks out', async (page) => {
  const pin = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.foe.cpu = false;
    rb.foe.hp = 20;
    rb.downFoe();
    rb.hero.x = rb.foe.x - 16; rb.hero.y = rb.foe.y; rb.hero.st = 'idle';
    const started = rb.doPin();
    rb.step(150);
    return { started, count: rb.pinCount, result: rb.result, foe: rb.foe.hp };
  });
  check('holding the pin gets a three count', pin.started && pin.count >= 3 && pin.result === 'pin', pin);
  const kick = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.downFoe();
    rb.foe.hp = 80; rb.foe.cpu = true;
    rb.hero.x = rb.foe.x - 16; rb.hero.y = rb.foe.y; rb.hero.st = 'idle';
    rb.doPin();
    rb.mashFoe(30);
    rb.step(8);
    return { count: rb.pinCount, st: rb.hero.st, result: rb.result, foe: rb.foe.st };
  });
  check('mashing kicks out before three', kick.count < 3 && kick.result !== 'pin' && kick.st !== 'pin', kick);
});

test('a weapon comes out from under the ring', async (page) => {
  const got = await page.evaluate(() => {
    const hold = window.__rb.pull();
    return { id: hold && hold.id, name: hold && hold.name, known: !!(hold && window.__rb.weapons[hold.id]) };
  });
  check('reaching under the apron pulls a prop', got.known && ['chair', 'sledge', 'bat', 'sword', 'ladder'].includes(got.id), got);
});

test('double-tap runs and the ropes need a second tap', async (page) => {
  const help = await page.evaluate(async (origin) => {
    const html = await (await fetch(origin + '/wrestling/index.html')).text();
    const sw = await (await fetch(origin + '/wrestling/sw.js')).text();
    return {
      run: html.includes('DOUBLE-TAP TO RUN'),
      ropes: html.includes('DOUBLE-TAP THE ROPES'),
      cache: /const CACHE = '([^']+)'/.exec(sw)?.[1] || ''
    };
  }, page.url().replace(/\/wrestling\/index\.html.*$/, ''));
  check('help text explains the double-tap', help.run && help.ropes, help);
  check('wrestling cache is ring-brawl-v3', help.cache === 'ring-brawl-v3', help.cache);

  const walked = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    const ring = rb.ring();
    rb.hero.x = 230; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false;
    rb.hold('right', true);
    rb.step(8);
    const x = rb.hero.x;
    rb.hold('right', false);
    return { x, run: rb.hero.run, st: rb.hero.st, start: 230 };
  });
  check('holding a direction walks and does not run', !walked.run && walked.x > walked.start && walked.x - walked.start < 20, walked);

  const ran = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.hero.x = 230; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false; rb.hero.tapAt = { left: 0, right: 0 };
    rb.press('right'); rb.step(1);
    rb.press('right'); rb.step(1);
    const started = rb.hero.run === true || rb.hero.st === 'run';
    rb.hold('right', true);
    rb.step(6);
    const moving = rb.hero.x;
    rb.hold('right', false);
    rb.step(2);
    return { started, x: moving, runAfter: rb.hero.run, st: rb.hero.st };
  });
  check('a second tap within the window starts a run', ran.started && ran.x > 245, ran);
  check('letting go of the direction stops the run', ran.runAfter === false, ran);

  const bounced = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    const ring = rb.ring();
    rb.hero.x = 220; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false; rb.hero.didRoll = false; rb.hero.tapAt = { left: 0, right: 0 };
    rb.press('right'); rb.step(1);
    rb.press('right'); rb.step(1);
    rb.hold('right', true);
    rb.step(50);
    rb.hold('right', false);
    return { x: rb.hero.x, rolled: rb.hero.didRoll, ringR: ring.R };
  });
  check('running into the ropes from mid-ring stays inside', bounced.x < bounced.ringR && bounced.rolled === false, bounced);

  const blocked = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    const ring = rb.ring();
    rb.hero.x = ring.R - 20; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false; rb.hero.didRoll = false;
    rb.foe.st = 'down'; rb.foe.downT = 999; rb.foe.hp = 40; rb.foe.x = 180;
    rb.hold('right', true);
    rb.step(20);
    rb.hold('right', false);
    return { x: rb.hero.x, rolled: rb.hero.didRoll, stop: ring.R - ring.in };
  });
  check('a walk stops at the ropes', blocked.x <= blocked.stop + 0.2 && blocked.rolled === false, blocked);

  const left = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    const ring = rb.ring();
    rb.hero.x = ring.R - ring.in; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false; rb.hero.didRoll = false; rb.hero.tapAt = { left: 0, right: 0 };
    rb.press('right'); rb.step(1);
    rb.press('right'); rb.step(1);
    rb.hold('right', true);
    rb.step(20);
    rb.hold('right', false);
    return { x: rb.hero.x, rolled: rb.hero.didRoll, ringR: ring.R, st: rb.hero.st };
  });
  check('a double-tap at the ropes steps out of the ring', left.x > left.ringR && left.rolled === true, left);

  const back = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    const ring = rb.ring();
    rb.hero.x = ring.R + 24; rb.hero.y = 176; rb.hero.st = 'idle'; rb.hero.run = false; rb.hero.didRoll = false; rb.hero.tapAt = { left: 0, right: 0 };
    rb.press('left'); rb.step(1);
    rb.press('left'); rb.step(1);
    rb.hold('left', true);
    rb.step(24);
    rb.hold('left', false);
    return { x: rb.hero.x, rolled: rb.hero.didRoll, ringR: ring.R };
  });
  check('a double-tap toward the ring steps back in', back.x < back.ringR && back.rolled === true, back);

  const hit = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.hero.x = 240; rb.hero.run = true; rb.hero.st = 'run'; rb.hero.runDir = 1;
    rb.foe.cpu = true; rb.foe.x = rb.hero.x + 12; rb.foe.y = rb.hero.y; rb.foe.face = -1; rb.foe.st = 'punch'; rb.foe.tm = 5;
    rb.step(2);
    return { run: rb.hero.run, st: rb.hero.st };
  });
  check('getting hit stops the run', hit.run === false && hit.st !== 'run', hit);

  const ai = await page.evaluate(() => {
    const rb = window.__rb;
    rb.fight();
    rb.sendOut();
    rb.step(50);
    const ring = rb.ring();
    return { x: rb.foe.x, rolled: rb.foe.didRoll, hold: rb.foe.hold && rb.foe.hold.id, ringR: ring.R };
  });
  check('the AI rolls out of the ring for a weapon', ai.rolled === true && !!ai.hold, ai);
});

test('touch layout includes pin and taunt', async (page) => {
  await page.setViewport({ width: 390, height: 780, hasTouch: true, isMobile: true });
  const buttons = await page.evaluate(() => {
    document.body.classList.add('touch');
    window.dispatchEvent(new Event('resize'));
    return window.__rb.layout() && window.__rb.buttons();
  });
  const need = ['punch', 'kick', 'jump', 'rage', 'pin', 'taunt'];
  const sized = Object.fromEntries(buttons.map(b => [b.k, b.w]));
  check('mobile buttons match the brawler plus pin and taunt', need.every(k => sized[k] > 20), sized);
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
