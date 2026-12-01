// Proves Cal Comet's Titan → alien finale → credits path, and his flight / downward lasers.
// Uses the real character-select + localStorage flow (not only ?aliens=1) plus window.__cb.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONLY = process.argv[2] || '';
const WORLD = 512;

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error('Chrome not found. Set CHROME_PATH.');
}

function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = path.join(ROOT, path.normalize(rel));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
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

async function snap(page) {
  return page.evaluate(() => {
    const cb = window.__cb;
    const h = cb.hero;
    const aliens = (cb.enemies || []).filter(e => e.alien && !e.remove);
    return {
      state: cb.state,
      alienFight: !!cb.alienFight,
      char: h && h.char,
      st: h && h.st,
      x: h && h.x,
      y: h && h.y,
      z: h && h.z,
      hp: h && h.hp,
      map: cb.mapIdx,
      aliens: aliens.filter(a => !a.dead).map(a => a.alienName || a.key),
      alienHp: aliens.map(a => ({ name: a.alienName, hp: a.hp, dead: !!a.dead })),
      secret: cb.secretUnlocked,
      adBusy: cb.adBusy,
      save: localStorage.getItem('cb2_save'),
      secretLs: localStorage.getItem('cb2_secret'),
      owed: cb.alienOwed,
      finale: cb.finaleDone,
      lines: (Array.isArray(cb.creditsEntries) ? cb.creditsEntries : []).map(r => r.line || r.name || '').filter(Boolean)
    };
  });
}

async function boot(browser, href, storage) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  if (storage) {
    await page.evaluate(s => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
    await page.goto(href, { waitUntil: 'domcontentloaded' });
  }
  await page.waitForFunction(() => window.__cb, { timeout: 20000 });
  page.__errors = errors;
  return page;
}

async function pickComet(page, mode, sv) {
  await page.evaluate((mode, sv) => {
    const cb = window.__cb;
    cb.openSelect(mode, sv || null);
    cb.setSelectI(cb.CHAR_IDS.indexOf('comet'));
    cb.confirmSelect();
  }, mode, sv);
  const s = await snap(page);
  if (s.char !== 'comet' || s.state !== 'play') throw new Error('comet select failed ' + JSON.stringify(s));
}

async function armHideout(page) {
  await page.evaluate(() => {
    const cb = window.__cb;
    for (let i = 0; i < 6; i++) cb.mapState[i].beaten = cb.mapState[i].cleared = cb.mapState[i].visited = true;
    cb.enterMap(6, 'left');
    cb.clearGang();
    cb.calm();
    cb.spawnBoss();
    const b = cb.enemies.find(e => e.boss);
    b.x = cb.hero.x + 24; b.y = cb.hero.y; b.st = 'walk'; b.frozen = true; b.hp = 1;
    cb.beatBoss();
  });
}

async function hold(page, key, ms) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
}

async function walkEast(page) {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.clearGang(); cb.calm();
    const h = cb.hero;
    h.x = 490; h.y = 170; h.z = 0; h.vz = 0; h.st = 'idle'; h.hp = h.max;
  });
  await hold(page, 'ArrowRight', 700);
}

const runs = [];
function test(name, group, fn) { runs.push({ name, group, fn }); }

test('same session: walking east off map 7 after the Titan KO starts the alien fight', 'finale', async (page) => {
  await pickComet(page, 'new');
  await armHideout(page);
  const just = await snap(page);
  check('titan KO does not skip straight into the fight', just.state === 'play' && !just.alienFight && just.char === 'comet', just);
  await walkEast(page);
  const s = await snap(page);
  check('east exit reaches Zeep, Vex, and Commander Zark', s.alienFight && s.aliens.slice().sort().join(',') === 'COMMANDER ZARK,VEX,ZEEP', s);
});

test('auto timer still starts the finale if Comet waits on the hideout', 'finale', async (page) => {
  await pickComet(page, 'new');
  await armHideout(page);
  let s = await snap(page);
  for (let i = 0; i < 40 && !s.alienFight; i++) { await sleep(150); s = await snap(page); }
  check('waiting after the Titan KO starts the alien fight', s.alienFight && s.aliens.length === 3, s);
});

test('shop, then save/load, still reaches aliens and the credits roll', 'finale', async (page, base) => {
  await pickComet(page, 'new');
  await armHideout(page);
  await page.evaluate(() => window.__cb.openShop());
  let inShop = await snap(page);
  check('shop opens after the Titan falls', inShop.state === 'shop' && !inShop.alienFight, inShop);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowDown'); await sleep(30); }
  await page.keyboard.press('KeyZ');
  await sleep(200);
  inShop = await snap(page);
  // Leave may resume the timer; reload immediately so the test is the saved game, not the live timer.
  const save = inShop.save;
  check('KO wrote a comet save on map 7', !!save && save.includes('"char":"comet"') && save.includes('true'), save);
  // Stuck saves from before this fix have no finale field: char comet + map 7 beaten must still recover.
  await page.evaluate(() => {
    const sv = JSON.parse(localStorage.getItem('cb2_save'));
    delete sv.finale;
    localStorage.setItem('cb2_save', JSON.stringify(sv));
  });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cb);
  await page.evaluate(() => {
    const sv = JSON.parse(localStorage.getItem('cb2_save'));
    const cb = window.__cb;
    cb.openSelect('continue', sv);
    cb.setSelectI(cb.CHAR_IDS.indexOf('comet'));
    cb.confirmSelect();
  });
  await walkEast(page);
  let s = await snap(page);
  check('continued comet save can walk into the alien fight', s.alienFight && s.aliens.length === 3, s);
  if (s.alienFight) {
    await page.evaluate(() => {
      const cb = window.__cb;
      for (let n = 0; n < 4; n++) {
        for (const e of cb.enemies) {
          if (!e.alien || e.dead) continue;
          e.hp = 20; e.st = 'idle'; e.dead = false; e.z = 0;
          cb.hero.x = e.x - 36; cb.hero.y = e.y; cb.hero.z = 0; cb.hero.vz = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
          cb.fireLaser();
        }
      }
    });
    for (let i = 0; i < 40 && s.state !== 'credits'; i++) { await sleep(150); s = await snap(page); }
    const lines = s.lines || [];
    const need = ['RICKY', 'BIG TONY', 'OFFICER DEX', 'KAI', 'CAL COMET', 'NUNCHUCK NICK', 'SWITCHBLADE SAL', 'DYNAMITE DAN', 'BOOM BOOM BRUNO', 'PISTOL PETE', 'BUCKSHOT BUBBA', 'THE TITAN', 'STREET PUNK', 'FRAT BOY', 'BRUISER', 'ZEEP', 'VEX', 'COMMANDER ZARK', 'MADE BY MATT KENNEDY', 'TO BE CONTINUED...?'];
    const missing = need.filter(n => !lines.includes(n));
    check('credits list every fighter and the sign-off', s.state === 'credits' && missing.length === 0, { state: s.state, missing, lines });
  }
});

test('other fighters still end on the victory screen, and beating 7 bosses unlocks Comet', 'finale', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
    for (let i = 0; i < 6; i++) cb.mapState[i].beaten = cb.mapState[i].cleared = cb.mapState[i].visited = true;
    cb.enterMap(6, 'left');
    cb.clearGang(); cb.calm(); cb.spawnBoss();
    const b = cb.enemies.find(e => e.boss);
    b.frozen = true; b.hp = 1; b.st = 'walk'; b.x = cb.hero.x + 20; b.y = cb.hero.y;
    cb.beatBoss();
  });
  const mid = await snap(page);
  check('a normal fighter unlocks Cal Comet', mid.secret && mid.secretLs === 'comet' && mid.char === 'hero', mid);
  await walkEast(page);
  let s = await snap(page);
  for (let i = 0; i < 40 && s.state !== 'victory'; i++) { await sleep(150); s = await snap(page); }
  check('a normal fighter gets victory, not aliens', s.state === 'victory' && !s.alienFight, s);
});

test('ads still arm when walking to a later map', 'finale', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.mapState[0].beaten = true;
    cb.clearGang(); cb.calm();
    cb.hero.x = 508; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle';
  });
  await hold(page, 'ArrowRight', 250);
  const s = await snap(page);
  check('next-map ad break starts', s.adBusy === true, s);
  await page.evaluate(() => window.__cb.finishAdBreak());
});

test('debug ?aliens=1 still opens the finale', 'finale', async (page) => {
  const s = await snap(page);
  check('aliens query spawns the three aliens', s.alienFight && s.aliens.length === 3 && s.char === 'comet', s);
});

test('Comet holds jump to fly, steers, then lands and walks', 'fly', async (page) => {
  await page.evaluate(() => { window.__cb.clearGang(); window.__cb.calm(); window.__cb.hero.x = 80; window.__cb.hero.y = 170; window.__cb.hero.z = 0; window.__cb.hero.st = 'idle'; });
  await page.keyboard.down('KeyC');
  await sleep(800);
  const up = await snap(page);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await sleep(350);
  const moved = await snap(page);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('KeyC');
  let landed = moved;
  for (let i = 0; i < 30; i++) { await sleep(100); landed = await snap(page); if (landed.z <= 0 && landed.st !== 'fly') break; }
  check('holding jump keeps Comet airborne', up.char === 'comet' && up.st === 'fly' && up.z > 50, up);
  check('D-pad / arrows steer him while flying', moved.x > up.x + 40 && moved.y < up.y - 10, { up, moved });
  check('releasing jump lets him land', landed.z <= 0 && landed.st !== 'fly', landed);
  await hold(page, 'ArrowRight', 250);
  const walked = await snap(page);
  check('after landing he walks again', walked.z <= 0 && walked.x > landed.x + 4 && (walked.st === 'walk' || walked.st === 'idle' || walked.st === 'run'), { landed, walked });
});

test('other fighters still jump and come back down while jump is held', 'fly', async (page) => {
  await page.evaluate(() => { window.__cb.clearGang(); window.__cb.calm(); window.__cb.hero.z = 0; window.__cb.hero.st = 'idle'; });
  let maxZ = 0, sawJump = false;
  await page.keyboard.down('KeyC');
  for (let i = 0; i < 16; i++) {
    await sleep(50);
    const s = await snap(page);
    if (s.z > maxZ) maxZ = s.z;
    if (s.st === 'jump' || s.st === 'jkick') sawJump = true;
  }
  await sleep(700);
  const end = await snap(page);
  await page.keyboard.up('KeyC');
  check('a normal jump leaves the ground', sawJump && maxZ > 8 && maxZ < 55, { maxZ, sawJump, end });
  check('holding jump does not make other fighters hover', end.char !== 'comet' && end.z <= 0 && end.st !== 'fly', end);
});

test('wrestler air kick is still a jump kick', 'fly', async (page) => {
  await page.evaluate(() => { window.__cb.clearGang(); window.__cb.calm(); window.__cb.hero.z = 0; window.__cb.hero.st = 'idle'; });
  await page.keyboard.press('KeyC');
  await sleep(80);
  await page.keyboard.press('KeyX');
  let saw = false;
  for (let i = 0; i < 10; i++) {
    const s = await snap(page);
    if (s.st === 'jkick') saw = true;
    await sleep(30);
  }
  check('wrestler airborne kick stays a jump kick', saw, await snap(page));
});

test('phone jump button and D-pad both fly and walk Comet', 'fly', async (page) => {
  await page.setViewport({width: 960, height: 540, hasTouch: true, isMobile: true});
  await page.evaluate(() => {
    window.__cb.clearGang(); window.__cb.calm();
    window.__cb.hero.x = 120; window.__cb.hero.y = 170; window.__cb.hero.z = 0; window.__cb.hero.st = 'idle';
    document.body.classList.add('touch');
    window.dispatchEvent(new Event('resize'));
  });
  await sleep(80);
  const jump = await page.$eval('.btn[data-k="jump"]', el => {
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width};
  });
  const pad = await page.$eval('#dpad', el => {
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width * 0.86, y: r.top + r.height / 2, w: r.width};
  });
  check('touch jump and D-pad are on screen', jump.w > 20 && pad.w > 40, {jump, pad});
  await page.touchscreen.touchStart(jump.x, jump.y);
  await sleep(600);
  const up = await snap(page);
  await page.touchscreen.touchEnd();
  let landed = up;
  for (let i = 0; i < 25; i++) { await sleep(80); landed = await snap(page); if (landed.z <= 0 && landed.st !== 'fly') break; }
  await page.touchscreen.touchStart(pad.x, pad.y);
  await sleep(300);
  await page.touchscreen.touchEnd();
  const walked = await snap(page);
  check('holding the jump button makes Comet fly', up.st === 'fly' && up.z > 40, up);
  check('D-pad walks him after he lands', walked.z <= 0 && walked.x > landed.x + 4, {landed, walked});
});

test('aerial eye lasers fire 45 degrees down the way Comet is facing', 'fly', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.clearGang(); cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 140; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
  });
  await page.keyboard.down('KeyC');
  await sleep(700);
  const flying = await snap(page);
  await page.evaluate(() => {
    const cb = window.__cb, h = cb.hero;
    cb.enemies.splice(0, cb.enemies.length);
    const zEye = h.z + 26, on = zEye - 18;
    cb.testEnemy('punk', 0, 0, true);
    cb.testEnemy('punk', on * h.face, 0, true);
    cb.testEnemy('punk', on * h.face * 0.35, 0, true);
    h._aim = { x: h.x, z: h.z, face: h.face, on };
  });
  await page.keyboard.press('KeyX');
  await sleep(100);
  const after = await page.evaluate(() => {
    const cb = window.__cb, h = cb.hero, aim = h._aim;
    const punks = cb.enemies.filter(e => !e.boss && !e.alien);
    const beam = (cb.fx || []).find(f => f.k === 'laser' && f.down);
    const run = beam ? (beam.x2 - beam.x) * beam.face : null;
    const drop = beam ? beam.z - beam.z2 : null;
    const at = (fwd) => punks.find(e => Math.abs((e.x - aim.x) * aim.face - fwd) < 14);
    return {
      z: h.z, st: h.st, face: h.face,
      under: at(0), on: at(aim.on), off: at(aim.on * 0.35),
      beam: beam && { run, drop, face: beam.face }
    };
  });
  check('the air shot is a 45 degree beam while he is flying', flying.z > 40 && flying.st === 'fly' && after.beam && after.beam.face === 1 && Math.abs(after.beam.run - after.beam.drop) < 0.01 && after.beam.run > 40, { flying, after });
  check('a punk on the 45 degree line is K.O.ed', after.on && (after.on.dead || after.on.hp <= 0), after);
  check('a punk directly underneath is not hit', after.under && !after.under.dead && after.under.hp > 0, after);
  check('a punk off the 45 degree line is not hit', after.off && !after.off.dead && after.off.hp > 0, after);

  await page.keyboard.up('KeyC');
  await sleep(400);
  await page.evaluate(() => {
    const h = window.__cb.hero;
    h.face = -1; h.x = 360; h.y = 170; h.z = 0; h.vz = 0; h.st = 'idle';
    window.__cb.enemies.splice(0, window.__cb.enemies.length);
  });
  await page.keyboard.down('KeyC');
  await sleep(700);
  await page.evaluate(() => {
    const cb = window.__cb, h = cb.hero;
    cb.enemies.splice(0, cb.enemies.length);
    h.face = -1;
    const on = (h.z + 26 - 18) * h.face;
    cb.testEnemy('punk', 0, 0, true);
    cb.testEnemy('punk', on, 0, true);
    h._aim = { x: h.x, face: h.face, onFwd: (h.z + 26 - 18) };
  });
  await page.keyboard.press('KeyX');
  await sleep(100);
  const left = await page.evaluate(() => {
    const cb = window.__cb, aim = cb.hero._aim;
    const punks = cb.enemies.filter(e => !e.boss);
    const beam = (cb.fx || []).find(f => f.k === 'laser' && f.down);
    const at = (fwd) => punks.find(e => Math.abs((e.x - aim.x) * aim.face - fwd) < 14);
    return {
      face: beam && beam.face,
      run: beam ? (beam.x2 - beam.x) * beam.face : null,
      drop: beam ? beam.z - beam.z2 : null,
      under: at(0), on: at(aim.onFwd)
    };
  });
  await page.keyboard.up('KeyC');
  check('facing left, the beam goes down-left at 45 degrees', left.face === -1 && left.run > 40 && Math.abs(left.run - left.drop) < 0.01, left);
  check('the punk on that left-hand beam is K.O.ed', left.on && (left.on.dead || left.on.hp <= 0), left);
  check('a punk directly underneath is still safe when he faces left', left.under && !left.under.dead && left.under.hp > 0, left);

  await sleep(400);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 180; cb.hero.y = 175; cb.hero.z = 0; cb.hero.vz = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    const i = cb.testBoss(6, 0, 0);
    const b = cb.enemies[i];
    b.st = 'walk'; b.frozen = true; b.hp = b.max; b.x = cb.hero.x; b.y = cb.hero.y;
  });
  await page.keyboard.down('KeyC');
  await sleep(600);
  const before = await page.evaluate(() => {
    const cb = window.__cb, h = cb.hero, b = cb.enemies.find(e => e.boss);
    const fwd = (h.z + 26) - 32 * (b.sc || 1);
    b.x = h.x + h.face * fwd; b.y = h.y; b.st = 'walk'; b.frozen = true; b.hp = b.max; b.dead = false;
    cb.testEnemy('punk', 0, 0, true);
    h._aim = { x: h.x, fwd };
    return b.hp;
  });
  await page.keyboard.press('KeyX');
  await sleep(100);
  const boss = await page.evaluate(() => {
    const cb = window.__cb, aim = cb.hero._aim;
    const b = cb.enemies.find(e => e.boss);
    const under = cb.enemies.find(e => !e.boss && Math.abs(e.x - aim.x) < 14);
    return { hp: b && b.hp, max: b && b.max, dead: !!(b && b.dead), underDead: !!(under && (under.dead || under.hp <= 0)), bossX: b && b.x, heroX: aim.x };
  });
  await page.keyboard.up('KeyC');
  check('a boss on the 45 degree line is chipped and stays up', before > 0 && boss.hp < before && boss.hp > 0 && !boss.dead, { before, boss });
  check('a punk directly under him is not hit by the boss shot', boss.underDead === false, boss);

  // Ground eye laser is unchanged: a punk in front is still an instant K.O.
  await sleep(800);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.z = 0; cb.hero.vz = 0; cb.hero.st = 'idle'; cb.hero.x = 200; cb.hero.y = 170; cb.hero.face = 1;
    cb.testEnemy('punk', 36, 0, true);
  });
  await page.keyboard.press('KeyX');
  await sleep(400);
  const ground = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { hp: e.hp, dead: !!e.dead } : null;
  });
  check('ground eye laser still K.O.s a punk in front', ground && (ground.dead || ground.hp <= 0), ground);
});

async function main() {
  const server = await serve();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/index.html`;
  const browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    for (const t of runs) {
      if (ONLY && t.group !== ONLY && t.name !== ONLY) continue;
      let href = base;
      let storage = null;
      if (t.name.startsWith('debug')) href = base + '?aliens=1';
      else if (t.name.startsWith('ads')) href = base + '?map=1&char=hero';
      else if (t.name.startsWith('Comet holds') || t.name.startsWith('aerial') || t.name.startsWith('phone')) href = base + '?map=1&char=comet&god=1';
      else if (t.name.startsWith('other fighters still jump')) href = base + '?map=1&char=hero&god=1';
      else if (t.name.startsWith('wrestler')) href = base + '?map=1&char=wrestler&god=1';
      else if (t.group === 'finale' && !t.name.startsWith('debug')) storage = { cb2_secret: 'comet' };
      const page = await boot(browser, href, storage);
      try {
        console.log('\n# ' + t.name);
        await t.fn(page, base);
        const errs = (page.__errors || []).filter(e => !/adsbygoogle|pagead|googlesyndication/i.test(e));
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
