// Street Brawler menus, fighters, controls, combat, maps, saves, and runtime errors.
import {
  serve, launchBrowser, boot, createReporter, sleep, hold, waitFor, pageErrors
} from './harness.mjs';

const ONLY = process.argv[2] || '';
const { check, summary } = createReporter();
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

async function waitState(page, state, timeout = 8000) {
  await page.waitForFunction(s => window.__cb && window.__cb.state === s, { timeout }, state);
}

test('title menu opens start, coins, and survival', async (page) => {
  await waitFor(page, () => window.__cb);
  const title = await page.evaluate(() => window.__cb.state);
  check('the game boots on the title screen', title === 'title', title);

  await page.keyboard.press('KeyZ');
  await waitState(page, 'select');
  const select = await page.evaluate(() => ({ state: window.__cb.state, i: window.__cb.selectI, ids: window.__cb.CHAR_IDS }));
  check('start game opens fighter select', select.state === 'select' && select.ids[0] === 'hero', select);

  await page.keyboard.press('KeyX');
  await waitState(page, 'title');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('KeyZ');
  await waitState(page, 'train');
  check('spend coins opens the training shop', (await page.evaluate(() => window.__cb.state)) === 'train');
  await page.keyboard.press('KeyX');
  await waitState(page, 'title');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('KeyZ');
  await waitState(page, 'select');
  await page.keyboard.press('KeyZ');
  await waitState(page, 'play');
  const surv = await page.evaluate(() => ({ survival: window.__cb.survival, wave: window.__cb.wave, state: window.__cb.state }));
  check('survival from the menu starts wave 1', surv.state === 'play' && surv.survival && surv.wave === 1, surv);
});

test('fighter select lets the four starters play and keeps shop and secret fighters locked', async (page) => {
  await waitFor(page, () => window.__cb);
  const locked = await page.evaluate(() => ({
    hero: window.__cb.isUnlocked('hero'),
    wrestler: window.__cb.isUnlocked('wrestler'),
    cop: window.__cb.isUnlocked('cop'),
    karate: window.__cb.isUnlocked('karate'),
    comet: window.__cb.isUnlocked('comet'),
    nina: window.__cb.isUnlocked('skater'),
    moose: window.__cb.isUnlocked('moose')
  }));
  check('starters are unlocked and shop plus Comet stay locked', locked.hero && locked.wrestler && locked.cop && locked.karate && !locked.comet && !locked.nina && !locked.moose, locked);

  const played = [];
  for (const id of ['hero', 'wrestler', 'cop', 'karate']) {
    await page.evaluate(id => {
      const cb = window.__cb;
      cb.openSelect('new');
      cb.setSelectI(cb.CHAR_IDS.indexOf(id));
      cb.confirmSelect();
    }, id);
    const s = await page.evaluate(() => ({ state: window.__cb.state, char: window.__cb.hero && window.__cb.hero.char, map: window.__cb.mapIdx }));
    played.push(s);
  }
  check('each starter can start a new game on downtown', played.every((s, i) => s.state === 'play' && s.char === ['hero', 'wrestler', 'cop', 'karate'][i] && s.map === 0), played);

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(cb.CHAR_IDS.indexOf('comet'));
    cb.confirmSelect();
  });
  const comet = await page.evaluate(() => ({ state: window.__cb.state, unlocked: window.__cb.isUnlocked('comet') }));
  check('locked Comet cannot start a run', comet.state === 'select' && comet.unlocked === false, comet);
});

test('keyboard and touch controls walk, punch, kick, and jump', async (page) => {
  await page.setViewport({ width: 960, height: 540, hasTouch: true, isMobile: true });
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
    cb.clearGang();
    cb.calm();
    cb.hero.x = 80;
    cb.hero.y = 170;
    cb.hero.z = 0;
    cb.hero.st = 'idle';
    document.body.classList.add('touch');
    window.dispatchEvent(new Event('resize'));
  });
  const x0 = await page.evaluate(() => window.__cb.hero.x);
  await hold(page, 'ArrowRight', 280);
  const walked = await page.evaluate(() => ({ x: window.__cb.hero.x, st: window.__cb.hero.st }));
  check('arrow keys walk Ricky to the right', walked.x > x0 + 8, { x0, walked });

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 140;
    cb.hero.y = 170;
    cb.hero.z = 0;
    cb.hero.st = 'idle';
    cb.hero.face = 1;
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.testEnemy('punk', 16, 0, true);
  });
  await page.keyboard.press('KeyZ');
  await sleep(220);
  const punched = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { hp: e.hp, max: e.max, st: e.st } : null;
  });
  check('Z punch hits a nearby punk', punched && punched.hp < punched.max, punched);

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.st = 'idle';
    cb.hero.z = 0;
    cb.hero.face = 1;
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.testEnemy('punk', 18, 0, true);
  });
  await page.keyboard.press('KeyX');
  await sleep(260);
  const kicked = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { hp: e.hp, max: e.max, st: e.st } : null;
  });
  check('X kick hits a nearby punk', kicked && kicked.hp < kicked.max, kicked);

  await page.evaluate(() => {
    window.__cb.hero.z = 0;
    window.__cb.hero.st = 'idle';
    window.__cb.hero.vz = 0;
  });
  await page.keyboard.press('KeyC');
  let maxZ = 0;
  for (let i = 0; i < 12; i++) {
    await sleep(40);
    const z = await page.evaluate(() => window.__cb.hero.z);
    if (z > maxZ) maxZ = z;
  }
  check('C jump leaves the ground', maxZ > 6, { maxZ });

  await page.evaluate(() => {
    document.body.classList.add('touch');
    window.dispatchEvent(new Event('resize'));
    const cb = window.__cb;
    cb.clearGang();
    cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 150;
    cb.hero.y = 170;
    cb.hero.z = 0;
    cb.hero.st = 'idle';
    cb.hero.face = 1;
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.testEnemy('punk', 16, 0, true);
  });
  await sleep(80);
  const punchBtn = await page.$eval('.btn[data-k="punch"]', el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
  check('the touch punch button is on screen', punchBtn.w > 20, punchBtn);
  await page.touchscreen.tap(punchBtn.x, punchBtn.y);
  await sleep(240);
  const touchHit = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { hp: e.hp, max: e.max } : null;
  });
  check('the touch punch button hits a punk', touchHit && touchHit.hp < touchHit.max, touchHit);
});

test('walking into a thug grabs him and kick throws', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
    cb.clearGang();
    cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 140;
    cb.hero.y = 170;
    cb.hero.z = 0;
    cb.hero.st = 'idle';
    cb.hero.face = 1;
    cb.hero.hp = cb.hero.max;
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    const i = cb.testEnemy('punk', 12, 0, true);
    cb.enemies[i].st = 'idle';
    cb.enemies[i].hp = 40;
  });
  await page.keyboard.down('ArrowRight');
  let grabbed = false;
  for (let i = 0; i < 20 && !grabbed; i++) {
    await sleep(40);
    grabbed = await page.evaluate(() => window.__cb.hero.st === 'clinch');
  }
  await page.keyboard.up('ArrowRight');
  check('walking into a thug starts a grab', grabbed, await page.evaluate(() => window.__cb.hero.st));
  await page.keyboard.press('KeyX');
  await sleep(280);
  const thrown = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return { hero: window.__cb.hero.st, foe: e && e.st, x: e && e.x, hx: window.__cb.hero.x };
  });
  check('kick throws the grabbed thug', thrown.hero !== 'clinch' && thrown.foe && thrown.foe !== 'grabbed', thrown);
});

test('a ground weapon can be picked up and swung', async (page) => {
  const held = await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
    cb.clearGang();
    cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.hero.x = 160;
    cb.hero.y = 170;
    cb.hero.z = 0;
    cb.hero.st = 'idle';
    cb.hero.face = 1;
    cb.groundWeapon('pistol', 0, 0);
    return { objs: cb.objs.filter(o => o.weapon).length };
  });
  await page.keyboard.press('KeyZ');
  await sleep(80);
  const after = await page.evaluate(() => ({
    hold: window.__cb.hero.hold && window.__cb.hero.hold.type,
    st: window.__cb.hero.hold && window.__cb.hero.hold.st
  }));
  check('punch picks up a pistol on the ground', held.objs >= 1 && after.hold === 'pistol' && after.st === 'held', { held, after });
});

test('all seven maps load and each boss can spawn, including the Titan', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
  });
  const names = [];
  for (let i = 0; i < 7; i++) {
    const row = await page.evaluate(i => {
      const cb = window.__cb;
      cb.enterMap(i, 'left');
      cb.clearGang();
      cb.calm();
      cb.spawnBoss();
      const b = cb.enemies.find(e => e.boss);
      return {
        map: cb.mapIdx,
        state: cb.state,
        boss: b && (b.T && b.T.name || b.boss && b.boss.name),
        plan: cb.bossPlan(i).name,
        hp: b && b.hp
      };
    }, i);
    names.push(row);
  }
  const want = ['NUNCHUCK NICK', 'SWITCHBLADE SAL', 'DYNAMITE DAN', 'BOOM BOOM BRUNO', 'PISTOL PETE', 'BUCKSHOT BUBBA', 'THE TITAN'];
  check('every map can spawn its named boss', names.every((r, i) => r.map === i && r.state === 'play' && r.plan === want[i] && r.hp > 0), names);
  check('the last boss is The Titan', names[6] && names[6].plan === 'THE TITAN', names[6]);
});

test('a saved run can continue from the title menu', async (page, _base, origin) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(cb.CHAR_IDS.indexOf('wrestler'));
    cb.confirmSelect();
    cb.enterMap(2, 'left');
    cb.setMoney(25);
  });
  await sleep(80);
  const saved = await page.evaluate(() => localStorage.getItem('cb2_save'));
  check('progress writes a cb2_save', !!saved && saved.includes('"char":"wrestler"') && saved.includes('"map":2'), saved);

  await page.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => window.__cb);
  await page.keyboard.press('KeyZ');
  await waitState(page, 'select');
  await page.keyboard.press('KeyZ');
  await waitState(page, 'play');
  const cont = await page.evaluate(() => ({
    state: window.__cb.state,
    char: window.__cb.hero && window.__cb.hero.char,
    map: window.__cb.mapIdx
  }));
  check('continue restores Big Tony on the saved map', cont.state === 'play' && cont.char === 'wrestler' && cont.map === 2, cont);
});

test('badges and boards screens open from the title menu', async (page) => {
  await waitFor(page, () => window.__cb);
  // START, SPEND COINS, SURVIVAL, BADGES
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
    await sleep(40);
  }
  await page.keyboard.press('KeyZ');
  await waitState(page, 'badges');
  check('badges screen opens', (await page.evaluate(() => window.__cb.state)) === 'badges');
  await page.keyboard.press('KeyX');
  await waitState(page, 'title');
  await page.keyboard.press('ArrowDown');
  await sleep(40);
  await page.keyboard.press('KeyZ');
  await waitState(page, 'boards');
  check('boards screen opens', (await page.evaluate(() => window.__cb.state)) === 'boards');
});

test('winter street and a map shop stay playable', async (page) => {
  await page.evaluate(() => {
    window.__cb.openSelect('snow');
    window.__cb.setSelectI(0);
    window.__cb.confirmSelect();
  });
  await sleep(200);
  const snow = await page.evaluate(() => ({ snowing: window.__cb.snowing, state: window.__cb.state }));
  check('winter street starts from select', snow.snowing && snow.state === 'play', snow);

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(0);
    cb.confirmSelect();
    cb.clearGang();
    cb.calm();
    cb.setMoney(80);
    cb.openShop();
  });
  const shop = await page.evaluate(() => window.__cb.state);
  check('the downtown shop opens', shop === 'shop', shop);
});

test('the page registers a service worker and loads its manifest', async (page, _base, origin) => {
  const man = await page.evaluate(async origin => {
    const res = await fetch(origin + '/manifest.webmanifest');
    const json = await res.json();
    const sw = await fetch(origin + '/sw.js');
    return { ok: res.ok, name: json.name, sw: sw.ok, cache: await sw.text() };
  }, origin);
  check('street manifest and service worker are served', man.ok && man.sw && man.name === 'Street Brawler' && man.cache.includes('street-brawler-'), man);
});

async function main() {
  const server = await serve();
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const base = origin + '/index.html';
  const browser = await launchBrowser();
  try {
    for (const t of tests) {
      if (ONLY && t.name !== ONLY && !t.name.startsWith(ONLY)) continue;
      const page = await boot(browser, base, origin);
      try {
        console.log('\n# ' + t.name);
        await t.fn(page, base, origin);
        const errs = pageErrors(page);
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
  process.exit(summary('street-brawler'));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
