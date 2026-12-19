// Proves Cal Comet's Titan → alien finale → credits path, and his flight / downward lasers.
// Uses the real character-select + localStorage flow (not only ?aliens=1) plus window.__cb.
import { serve, launchBrowser, boot as bootPage, sleep, pageErrors } from './harness.mjs';

const ONLY = process.argv[2] || '';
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

async function boot(browser, href, storage, origin) {
  const page = await bootPage(browser, href, origin, storage);
  await page.waitForFunction(() => window.__cb, { timeout: 20000 });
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
          e.hp = 20; e.st = 'idle'; e.dead = false; e.z = 0; e.aliI = 0; e.guardT = 0;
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

test('comet punch launches a punk and pops the head off', 'punch', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.clearGang(); cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.heads.splice(0, cb.heads.length);
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.hero.x = 160; cb.hero.y = 170; cb.hero.z = 0; cb.hero.vz = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.testEnemy('punk', 14, 0, true);
  });
  await sleep(40);
  await page.keyboard.press('KeyZ');
  let best = null;
  for (let i = 0; i < 24; i++) {
    await sleep(40);
    const s = await page.evaluate(() => {
      const e = window.__cb.enemies.find(x => !x.boss && !x.alien);
      const hd = window.__cb.heads[0];
      const pop = (window.__cb.fx || []).some(f => f.k === 'text' && f.s === 'POP!');
      return e ? { z: e.z, vz: e.vz, dead: !!e.dead, headless: !!e.headless, heads: window.__cb.heads.length, ang: hd && hd.ang, hz: hd && hd.z, spin: hd && hd.spin, pop } : { missing: true };
    });
    if (!best || (s.z || 0) > (best.z || 0)) best = s;
    if (s.headless && s.z > 20 && s.heads > 0) break;
  }
  if (!(best && best.dead && best.headless)) {
    await page.evaluate(() => {
      const cb = window.__cb;
      cb.objs.splice(0, cb.objs.length);
      cb.hero.hold = null;
      cb.hero.st = 'idle'; cb.hero.z = 0; cb.hero.face = 1;
      const e = cb.enemies.find(x => !x.boss && !x.alien);
      if (e) { e.dead = false; e.hp = e.max; e.headless = false; e.x = cb.hero.x + 14; e.y = cb.hero.y; e.z = 0; e.st = 'idle'; e.frozen = true; }
    });
    await page.keyboard.press('KeyZ');
    for (let i = 0; i < 24; i++) {
      await sleep(40);
      const s = await page.evaluate(() => {
        const e = window.__cb.enemies.find(x => !x.boss && !x.alien);
        const hd = window.__cb.heads[0];
        const pop = (window.__cb.fx || []).some(f => f.k === 'text' && f.s === 'POP!');
        return e ? { z: e.z, vz: e.vz, dead: !!e.dead, headless: !!e.headless, heads: window.__cb.heads.length, ang: hd && hd.ang, hz: hd && hd.z, spin: hd && hd.spin, pop } : { missing: true };
      });
      if (!best || (s.z || 0) > (best.z || 0)) best = s;
      if (s.headless && s.z > 20 && s.heads > 0) break;
    }
  }
  check('a punched punk is launched headless', best && best.dead && best.headless && best.z > 20, best);
  check('the head is a separate spinning piece with a POP', best && best.heads >= 1 && best.pop && Math.abs(best.spin || 0) > 0.1 && (best.hz > 8 || Math.abs(best.ang) > 0.4), best);

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.enemies.splice(0, cb.enemies.length);
    cb.heads.splice(0, cb.heads.length);
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.hero.x = 180; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    const i = cb.testBoss(6, 16, 0);
    const b = cb.enemies[i];
    b.x = cb.hero.x + 18; b.y = cb.hero.y; b.st = 'walk'; b.frozen = true; b.hp = 1;
  });
  await page.keyboard.press('KeyZ');
  await sleep(280);
  const boss = await page.evaluate(() => {
    const b = window.__cb.enemies.find(e => e.boss);
    return b ? { z: b.z, dead: !!b.dead, headless: !!b.headless, heads: window.__cb.heads.length } : null;
  });
  check('a punched boss is launched and keeps his head', boss && boss.dead && !boss.headless && boss.z > 12 && boss.heads === 0, boss);

  await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('hero');
    cb.enemies.splice(0, cb.enemies.length);
    cb.heads.splice(0, cb.heads.length);
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.hero.x = 160; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    const i = cb.testEnemy('punk', 14, 0, true);
    cb.enemies[i].hp = 1;
  });
  await page.keyboard.press('KeyZ');
  await sleep(250);
  const heroKo = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return { char: window.__cb.hero.char, dead: !!(e && e.dead), headless: !!(e && e.headless), heads: window.__cb.heads.length, z: e && e.z };
  });
  check('another fighter does not pop a head', heroKo.char === 'hero' && heroKo.dead && !heroKo.headless && heroKo.heads === 0, heroKo);
});

test('alien finale is a longer fight', 'aliens', async (page) => {
  const stats = await page.evaluate(() => {
    const cb = window.__cb;
    const by = {};
    for (const e of cb.enemies) if (e.alien) by[e.key] = { max: e.max, laser: e.laserDmg, guard: e.guardP };
    const z = cb.enemies.find(e => e.key === 'zeep');
    cb.hero.x = z.x - 40; cb.hero.y = z.y; cb.hero.z = 0; cb.hero.face = 1; cb.hero.st = 'idle';
    z.frozen = true; z.st = 'idle'; z.aliI = 0; z.guardT = 0; z.hp = z.max;
    cb.fireLaser();
    const plain = z.max - z.hp;
    z.hp = z.max; z.aliI = 0; z.guardT = 40;
    cb.fireLaser();
    const guarded = z.max - z.hp;
    z.hp = z.max; z.aliI = 12; z.guardT = 0;
    const before = z.hp;
    cb.fireLaser();
    const duringI = before - z.hp;
    z.hp = 10; z.aliI = 0; z.guardT = 0; z.dead = false;
    cb.fireLaser();
    return { by, plain, guarded, duringI, dead: !!z.dead || z.hp <= 0 };
  });
  check('aliens have a lot more HP', stats.by.zeep.max >= 340 && stats.by.vex.max >= 420 && stats.by.zark.max >= 520, stats.by);
  check('their lasers hit harder than a love tap', stats.by.zeep.laser >= 8 && stats.by.zark.laser >= 12, stats.by);
  check('Comet laser is resisted and a block reduces it further', stats.plain > 0 && stats.plain <= 26 && stats.guarded > 0 && stats.guarded < stats.plain, stats);
  check('a fresh hit gives brief invulnerability', stats.duringI === 0, stats);
  check('they can still be defeated', stats.dead, stats);

  await page.evaluate(() => {
    const cb = window.__cb;
    const z = cb.enemies.find(e => e.key === 'vex');
    for (const e of cb.enemies) { e.frozen = true; e.x = 40; }
    z.dead = false; z.hp = z.max; z.st = 'idle'; z.z = 0; z.vz = 0; z.headless = false; z.aliI = 0; z.guardT = 0;
    z.x = 200; z.y = 170;
    cb.hero.x = 186; cb.hero.y = 170; cb.hero.z = 0; cb.hero.vz = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.objs.splice(0, cb.objs.length);
    cb.hero.hold = null;
    cb.heads.splice(0, cb.heads.length);
    z._tag = 1;
  });
  await page.keyboard.press('KeyZ');
  let launched = null;
  for (let i = 0; i < 20; i++) {
    await sleep(40);
    launched = await page.evaluate(() => {
      const z = window.__cb.enemies.find(e => e._tag);
      const h = window.__cb.hero;
      return z ? { z: z.z, hp: z.hp, max: z.max, headless: !!z.headless, heads: window.__cb.heads.length, dead: !!z.dead, st: z.st, hst: h.st } : null;
    });
    if (launched && launched.z > 8) break;
  }
  check('a Comet punch launches an alien without popping the head', launched && !launched.dead && launched.hp < launched.max && launched.z > 8 && !launched.headless && launched.heads === 0, launched);
});

function feetReport(canvas){
  const w = canvas.width, h = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (a > 180 && r > 160 && g < 110 && b < 120 && r > g + 50 && r > b + 40) pts.push([x, y]);
  }
  const split = (axis) => {
    const xs = [...new Set(pts.map(p => p[axis]))].sort((a, b) => a - b);
    if (!xs.length) return 0;
    let groups = 1;
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] >= 3) groups++;
    return groups;
  };
  return { n: pts.length, xGroups: split(0), yGroups: split(1) };
}

test('comet sprite shows two legs in every pose', 'legs', async (page) => {
  await sleep(50);
  const measured = await page.evaluate(fnSrc => {
    const feetReport = eval('(' + fnSrc + ')');
    const capeCount = (canvas) => {
      const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      let n = 0;
      for (let y = 0; y < h - 16; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
        if (a > 160 && r > 150 && g < 130 && b < 140 && r > g + 40 && r > b + 30) n++;
      }
      return n;
    };
    const poses = ['idle0', 'walk0', 'run0', 'jump', 'punch', 'kick', 'down'];
    const out = { comet: {}, hero: feetReport(SPR.hero.idle0[0]), cape: {} };
    for (const pose of poses) {
      out.comet[pose] = feetReport(SPR.comet[pose][0]);
      out.cape[pose] = capeCount(SPR.comet[pose][0]);
    }
    return out;
  }, feetReport.toString());
  for (const pose of ['idle0', 'walk0', 'run0', 'jump', 'punch', 'kick', 'down']) {
    const r = measured.comet[pose];
    check('comet ' + pose + ' has two separate feet', r && r.n >= 8 && (r.xGroups >= 2 || r.yGroups >= 2), r);
    check('comet ' + pose + ' shows a red cape above the boots', measured.cape[pose] >= 24, measured.cape);
  }
  check('detector sees two feet on Ricky too', measured.hero.n >= 8 && (measured.hero.xGroups >= 2 || measured.hero.yGroups >= 2), measured.hero);
});

test('buying a fighter from the menu spends coins and sticks', 'shop', async (page) => {
  await sleep(80);
  const title = await page.evaluate(() => {
    const c = document.getElementById('game'), d = c.getContext('2d').getImageData(60, 50, 180, 16).data;
    let gold = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 150 && d[i + 2] < 140) gold++;
    return { state: window.__cb.state, wallet: window.__cb.wallet, gold };
  });
  check('main menu shows the coin purse', title.state === 'title' && title.wallet === 30 && title.gold > 12, title);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('new');
    cb.setSelectI(cb.CHAR_IDS.indexOf('moose'));
    cb.confirmSelect();
  });
  const broke = await page.evaluate(() => ({ state: window.__cb.state, unlocked: window.__cb.isUnlocked('moose'), wallet: window.__cb.wallet, comet: window.__cb.isUnlocked('comet') }));
  check('too few coins leaves Moose locked and Comet stays a boss secret', broke.state === 'select' && !broke.unlocked && broke.wallet === 30 && broke.comet === false, broke);
  await page.evaluate(() => { window.__cb.setWallet(200); window.__cb.setSelectI(window.__cb.CHAR_IDS.indexOf('skater')); window.__cb.confirmSelect(); });
  const bought = await page.evaluate(() => ({
    state: window.__cb.state, char: window.__cb.hero && window.__cb.hero.char,
    unlocked: window.__cb.isUnlocked('skater'), wallet: window.__cb.wallet,
    shop: localStorage.getItem('cb2_shop'), purse: localStorage.getItem('cb2_wallet')
  }));
  check('buying Nina starts the game and saves the unlock', bought.state === 'play' && bought.char === 'skater' && bought.unlocked && bought.wallet === 140 && bought.purse === '140' && bought.shop.includes('skater'), bought);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('moose');
    cb.clearGang(); cb.calm(); cb.enemies.splice(0, cb.enemies.length);
    cb.objs.splice(0, cb.objs.length); cb.hero.hold = null;
    cb.hero.x = 150; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.testEnemy('punk', 16, 0, true);
  });
  await page.keyboard.press('KeyZ');
  await sleep(350);
  const moose = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { st: e.st, char: window.__cb.hero.char } : null;
  });
  check('Moose punch is a clothesline', moose && moose.char === 'moose' && (moose.st === 'down' || moose.st === 'hurt'), moose);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('skater');
    cb.enemies.splice(0, cb.enemies.length);
    cb.objs.splice(0, cb.objs.length); cb.hero.hold = null;
    cb.hero.x = 150; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.testEnemy('punk', 18, 0, true);
  });
  await page.keyboard.press('KeyX');
  await sleep(400);
  const nina = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { st: e.st, char: window.__cb.hero.char } : null;
  });
  check('Nina kick is a slide trip', nina && nina.char === 'skater' && nina.st === 'down', nina);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cb);
  const kept = await page.evaluate(() => ({ unlocked: window.__cb.isUnlocked('skater'), wallet: window.__cb.wallet, comet: window.__cb.isUnlocked('comet') }));
  check('the unlock and remaining coins survive a reload', kept.unlocked && kept.wallet === 140 && kept.comet === false, kept);
});

test('coin training and the game over shop spend the purse', 'train', async (page) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('KeyZ');
  await sleep(80);
  const opened = await page.evaluate(() => ({
    state: window.__cb.state,
    punch: window.__cb.statNow().punch,
    wallet: window.__cb.wallet
  }));
  check('the main menu opens the coin shop and punches start weak', opened.state === 'train' && opened.punch <= 3 && opened.wallet === 80, opened);
  const bought = await page.evaluate(() => {
    const cb = window.__cb;
    cb.setTrainSel(0);
    cb.buyTrain();
    return { punch: cb.statNow().punch, lv: cb.train.punch, wallet: cb.wallet, saved: localStorage.getItem('cb2_train') };
  });
  check('buying punch spends coins and raises the stat', bought.lv === 1 && bought.punch > opened.punch && bought.wallet === 70 && bought.saved && bought.saved.includes('"punch":1'), bought);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.closeTrain();
    cb.newGame();
    cb.hero.hp = 0; cb.hero.st = 'down'; cb.hero.z = 0; cb.hero.vz = 0;
  });
  let over = 'play';
  for (let i = 0; i < 20 && over !== 'gameover'; i++) {
    await sleep(50);
    over = await page.evaluate(() => window.__cb.state);
  }
  check('a defeat opens the game over screen', over === 'gameover', over);
  const fighter = await page.evaluate(() => {
    const cb = window.__cb;
    cb.openTrain('over');
    const rows = cb.trainRows();
    cb.setTrainSel(rows.findIndex(r => r.id === 'skater'));
    cb.buyTrain();
    const after = { unlocked: cb.isUnlocked('skater'), wallet: cb.wallet, state: cb.state };
    cb.closeTrain();
    return Object.assign(after, { back: cb.state });
  });
  check('game over can buy Nina with the same purse', fighter.unlocked && fighter.wallet === 10 && fighter.back === 'gameover', fighter);
  await sleep(900);
  await page.keyboard.press('KeyZ');
  await sleep(250);
  const resumed = await page.evaluate(() => ({ state: window.__cb.state, map: window.__cb.mapIdx, char: window.__cb.hero && window.__cb.hero.char }));
  check('continue after the shop puts him back on the stage', resumed.state === 'play' && resumed.map === 0 && resumed.char === 'hero', resumed);
});

test('one energy drink drops mid-level and heals whoever grabs it', 'energy', async (page) => {
  const plan = await page.evaluate(() => {
    const cb = window.__cb;
    cb.clearGang(); cb.calm();
    return { at: cb.energyAt, kos: cb.energyKos, energy: cb.energy };
  });
  check('the drink is scheduled after the first knockout', plan.at >= 2 && plan.at <= 4 && plan.kos === 0 && !plan.energy, plan);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.spawnBoss();
    const b = cb.enemies.find(e => e.boss);
    b.hp = 1; b.st = 'walk'; b.frozen = true;
    cb.beatBoss();
  });
  const afterBoss = await page.evaluate(() => ({ kos: window.__cb.energyKos, energy: window.__cb.energy }));
  check('a boss does not drop the drink', afterBoss.kos === 0 && !afterBoss.energy, afterBoss);
  for (let i = 0; i < plan.at - 1; i++) {
    await page.evaluate(() => {
      const cb = window.__cb;
      cb.hero.x = 40; cb.hero.y = 170;
      cb.koGang(cb.testEnemy('punk', 80, 0, true));
    });
  }
  const early = await page.evaluate(() => ({ kos: window.__cb.energyKos, energy: !!window.__cb.energy }));
  check('earlier gang knockouts leave the drink for later', early.kos === plan.at - 1 && !early.energy, early);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.hero.x = 40; cb.hero.y = 170; cb.hero.st = 'idle';
    cb.koGang(cb.testEnemy('punk', 90, 0, true));
  });
  let drop = null;
  for (let i = 0; i < 20 && !drop; i++) {
    await sleep(80);
    drop = await page.evaluate(() => {
      const cb = window.__cb, e = cb.energy;
      if (!e) return null;
      cb.hero.x = Math.max(24, e.x - 42); cb.hero.y = e.y; cb.hero.st = 'idle';
      const sx = Math.round(e.x * 1.6) - Math.round(cb.cam * 1.6);
      const sy = Math.round(124 + (e.y - 118) * 0.92) - Math.round((e.z || 0) * 1.6) - 16;
      const c = document.getElementById('game');
      const d = c.getContext('2d').getImageData(Math.max(0, sx - 12), Math.max(0, sy - 18), 28, 28).data;
      let pink = 0, green = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] > 70) pink++;
        if (d[i] < 60 && d[i + 1] > 140 && d[i + 2] > 60 && d[i + 2] < 180) green++;
      }
      return { x: e.x, y: e.y, z: e.z, pink, green };
    });
  }
  if (drop && (drop.pink < 4 || drop.green < 4)) {
    await sleep(200);
    drop = await page.evaluate(() => {
      const cb = window.__cb, e = cb.energy;
      if (!e) return null;
      const sx = Math.round(e.x * 1.6) - Math.round(cb.cam * 1.6);
      const sy = Math.round(124 + (e.y - 118) * 0.92) - Math.round((e.z || 0) * 1.6) - 16;
      const c = document.getElementById('game');
      const d = c.getContext('2d').getImageData(Math.max(0, sx - 12), Math.max(0, sy - 18), 28, 28).data;
      let pink = 0, green = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] > 70) pink++;
        if (d[i] < 60 && d[i + 1] > 140 && d[i + 2] > 60 && d[i + 2] < 180) green++;
      }
      return { x: e.x, y: e.y, z: e.z, pink, green };
    });
  }
  check('the drink is on screen as a glowing pickup', drop && drop.pink >= 4 && drop.green >= 4, drop);
  const healed = await page.evaluate(() => {
    const cb = window.__cb, h = cb.hero, e = cb.energy;
    if (!e) return { missing: true };
    h.hp = Math.round(h.max * 0.2); h.x = e.x; h.y = e.y; h.z = 0; h.st = 'idle';
    const before = h.hp, max = h.max;
    return { before, max };
  });
  await sleep(120);
  const after = await page.evaluate(() => ({ hp: window.__cb.hero.hp, max: window.__cb.hero.max, energy: window.__cb.energy }));
  const want = Math.min(healed.max, healed.before + Math.round(healed.max * 0.4));
  check('walking over it restores about 40 percent', after.hp === want && after.hp > healed.before && !after.energy, { healed, after, want });
  await page.evaluate(() => window.__cb.koGang(window.__cb.testEnemy('punk', 20, 0, true)));
  const once = await page.evaluate(() => ({ energy: window.__cb.energy, kos: window.__cb.energyKos }));
  check('a later knockout does not drop a second drink', !once.energy && once.kos >= plan.at, once);
  const reset = await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('moose');
    cb.enterMap(1, 'left');
    cb.clearGang();
    const max = cb.hero.max;
    cb.hero.hp = 40;
    const at = cb.energyAt;
    cb.hero.x = 40; cb.hero.y = 170;
    for (let i = 0; i < at; i++) cb.koGang(cb.testEnemy('punk', 90, i ? 8 : 0, true));
    const e = cb.energy;
    if (e) { cb.hero.x = e.x; cb.hero.y = e.y; cb.hero.z = 0; cb.hero.st = 'idle'; }
    return { at, max, hp: cb.hero.hp, has: !!e };
  });
  await sleep(120);
  const moose = await page.evaluate(() => ({ hp: window.__cb.hero.hp, max: window.__cb.hero.max, char: window.__cb.hero.char, energy: window.__cb.energy }));
  const mooseWant = Math.min(reset.max, 40 + Math.round(reset.max * 0.4));
  check('the next level drops again and heals the new fighter', reset.has && reset.at >= 2 && moose.char === 'moose' && moose.hp === mooseWant && !moose.energy, { reset, moose, mooseWant });
});

test('bought fighters outpunch the starters', 'powers', async (page) => {
  const ranks = await page.evaluate(() => {
    const P = id => window.__cb.statNow && null;
    const ids = window.__cb.CHAR_IDS;
    const hp = {};
    ids.forEach(() => {});
    const read = (id) => {
      window.__cb.setChar(id);
      return window.__cb.hero.max;
    };
    return {
      ricky: read('hero'), tony: read('wrestler'), nina: read('skater'),
      lila: read('spark'), moose: read('moose'), duke: read('duke'), comet: read('comet')
    };
  });
  check('shop fighters have more life than Ricky and less than Comet',
    ranks.nina > ranks.ricky && ranks.lila > ranks.ricky && ranks.moose > ranks.tony && ranks.duke > ranks.ricky && ranks.comet > ranks.moose,
    ranks);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('spark');
    cb.clearGang(); cb.calm();
    cb.enemies.splice(0, cb.enemies.length);
    cb.objs.splice(0, cb.objs.length); cb.hero.hold = null;
    cb.hero.x = 150; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.testEnemy('punk', 16, 0, true);
    cb.testEnemy('punk', 50, 0, true);
  });
  await page.keyboard.press('KeyX');
  await sleep(450);
  const chain = await page.evaluate(() => window.__cb.enemies.filter(e => !e.boss).map(e => ({ st: e.st, hp: e.hp })));
  check('Lila shock chains to a second thug', chain.length === 2 && chain.every(e => e.st === 'dizzy' || e.st === 'stunned' || e.st === 'down' || e.hp < 30), chain);
  await page.evaluate(() => {
    const cb = window.__cb;
    cb.setChar('duke');
    cb.enemies.splice(0, cb.enemies.length);
    cb.objs.splice(0, cb.objs.length); cb.hero.hold = null;
    cb.hero.x = 160; cb.hero.y = 170; cb.hero.z = 0; cb.hero.st = 'idle'; cb.hero.face = 1;
    cb.testEnemy('punk', 50, 0, true);
  });
  await page.keyboard.down('ArrowDown');
  await page.keyboard.press('KeyX');
  await sleep(500);
  await page.keyboard.up('ArrowDown');
  const tornado = await page.evaluate(() => {
    const e = window.__cb.enemies.find(x => !x.boss);
    return e ? { st: e.st, z: e.z, x: e.x, hp: e.hp } : null;
  });
  check('Duke tornado pulls a thug in and launches him', tornado && tornado.z > 4 && tornado.st === 'down', tornado);
});

test('survival waves save the best wave', 'modes', async (page) => {
  const start = await page.evaluate(() => {
    const cb = window.__cb;
    cb.openSelect('survival');
    cb.setSelectI(0);
    cb.confirmSelect();
    return { state: cb.state, wave: cb.wave, n: cb.pump(), survival: cb.survival };
  });
  check('survival starts on wave 1 with a crew', start.state === 'play' && start.survival && start.wave === 1 && start.n >= 2, start);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      const cb = window.__cb;
      cb.pump();
      cb.enemies.forEach((e, idx) => { if (!e.boss && !e.dead) cb.koGang(idx); });
      cb.clearBodies();
    });
    await sleep(200);
  }
  const end = await page.evaluate(() => ({
    wave: window.__cb.wave,
    best: window.__cb.bestWave,
    boss: window.__cb.enemies.some(e => e.boss && !e.dead),
    saved: localStorage.getItem('cb2_surv')
  }));
  check('wave 5 brings a mini-boss and the best wave is saved', end.wave === 5 && end.boss && end.best >= 4 && end.saved && end.saved.includes('bestWave'), end);
});

test('a rewarded ad grants coins only when viewed', 'modes', async (page) => {
  const granted = await page.evaluate(() => {
    const before = window.__cb.wallet;
    window.__cb.requestReward('bonus', () => window.__cb.setWallet(window.__cb.wallet + 15));
    return { before, after: window.__cb.wallet, msg: window.__cb.rewardMsg };
  });
  check('test mode pays the reward', granted.after === granted.before + 15 && granted.msg === 'REWARD!', granted);
});

test('a missing ad does not pay or break the game', 'modes', async (page) => {
  const pending = await page.evaluate(() => {
    const before = window.__cb.wallet;
    window.__cb.requestReward('bonus', () => window.__cb.setWallet(window.__cb.wallet + 15));
    return { before, after: window.__cb.wallet, state: window.__cb.state };
  });
  check('nothing is paid before the ad finishes', pending.after === pending.before && pending.state === 'title', pending);
  await sleep(900);
  const later = await page.evaluate(() => ({ wallet: window.__cb.wallet, msg: window.__cb.rewardMsg, state: window.__cb.state }));
  check('no ad leaves the purse alone and says so', later.wallet === pending.before && /NO AD/i.test(later.msg) && later.state === 'title', later);
});

test('checkpoint continue puts you back at the middle', 'modes', async (page) => {
  await page.evaluate(() => { const h = window.__cb.hero; h.x = 280; h.y = 170; h.z = 0; h.st = 'idle'; });
  await sleep(80);
  await page.evaluate(() => { const h = window.__cb.hero; h.hp = 0; h.st = 'down'; h.z = 0; h.vz = 0; });
  let over = 'play';
  for (let i = 0; i < 20 && over !== 'gameover'; i++) { await sleep(50); over = await page.evaluate(() => window.__cb.state); }
  check('defeat still opens game over', over === 'gameover', over);
  await sleep(800);
  await page.keyboard.press('KeyZ');
  await sleep(200);
  const back = await page.evaluate(() => ({ state: window.__cb.state, x: window.__cb.hero && window.__cb.hero.x, hp: window.__cb.hero && window.__cb.hero.hp, max: window.__cb.hero && window.__cb.hero.max }));
  check('continue restarts at the checkpoint with full life', back.state === 'play' && back.x > 200 && back.hp === back.max, back);
});

test('a flawless boss clear earns a badge', 'modes', async (page) => {
  const got = await page.evaluate(() => {
    const cb = window.__cb;
    cb.enterMap(0, 'left');
    cb.clearGang(); cb.calm();
    cb.spawnBoss();
    cb.beatBoss();
    return { badges: cb.badges, taken: cb.tookDamage };
  });
  check('clearing without a scratch grants Untouched', got.badges && got.badges.flawless && got.taken === false, got);
});

test('new game plus keeps the purse and scales the fight', 'modes', async (page) => {
  const out = await page.evaluate(() => {
    const cb = window.__cb;
    cb.setWallet(80);
    const before = cb.bossPlan(6).hp;
    cb.setTitan();
    cb.startNewGamePlus();
    return { ng: cb.ngPlus, wallet: cb.wallet, after: cb.bossPlan(6).hp, before, state: cb.state, char: cb.hero && cb.hero.char };
  });
  check('NG+ keeps coins and toughens bosses', out.ng === 1 && out.wallet === 80 && out.after > out.before && out.state === 'play', out);
});

test('winter street renders snow', 'modes', async (page) => {
  await page.evaluate(() => { window.__cb.openSelect('snow'); window.__cb.setSelectI(0); window.__cb.confirmSelect(); });
  await sleep(250);
  const snow = await page.evaluate(() => {
    const c = document.getElementById('game');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let white = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230) white++;
    return { snowing: window.__cb.snowing, state: window.__cb.state, white, wave: window.__cb.hero && window.__cb.hero.char };
  });
  check('the winter stage is on screen with falling snow', snow.snowing && snow.state === 'play' && snow.white > 40, snow);
});

test('completed comet save can rematch Titan and the aliens', 'replay', async (page) => {
  await page.evaluate(() => {
    const cb = window.__cb;
    const sv = JSON.parse(localStorage.getItem('cb2_save'));
    cb.openSelect('continue', sv);
    cb.setSelectI(cb.CHAR_IDS.indexOf('comet'));
    cb.confirmSelect();
  });
  const opened = await page.evaluate(() => ({
    char: window.__cb.hero && window.__cb.hero.char,
    map: window.__cb.mapIdx,
    beaten: window.__cb.mapState[6] && window.__cb.mapState[6].beaten,
    finale: window.__cb.finaleDone,
    owed: window.__cb.alienOwed
  }));
  check('a finished save puts Comet back on an unbeaten hideout', opened.char === 'comet' && opened.map === 6 && opened.beaten === false && opened.finale === false, opened);
  await page.evaluate(() => { window.__cb.clearGang(); });
  let spawned = false;
  for (let i = 0; i < 30 && !spawned; i++) {
    await sleep(100);
    spawned = await page.evaluate(() => window.__cb.enemies.some(e => e.boss && !e.dead));
  }
  check('the Titan comes back on his own', spawned, spawned);
  await page.evaluate(() => {
    const b = window.__cb.enemies.find(e => e.boss);
    if (b) { b.frozen = true; b.hp = 1; b.st = 'walk'; }
    window.__cb.beatBoss();
  });
  let fight = await page.evaluate(() => window.__cb.alienFight);
  for (let i = 0; i < 40 && !fight; i++) { await sleep(150); fight = await page.evaluate(() => window.__cb.alienFight); }
  const names = await page.evaluate(() => window.__cb.enemies.filter(e => e.alien && !e.dead).map(e => e.alienName || e.key).sort());
  check('beating the Titan again starts the alien finale', fight && names.join(',') === 'COMMANDER ZARK,VEX,ZEEP', names);
});

async function main() {
  const server = await serve();
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const base = origin + '/index.html';
  const browser = await launchBrowser();
  try {
    for (const t of runs) {
      if (ONLY && t.group !== ONLY && t.name !== ONLY) continue;
      let href = base;
      let storage = null;
      if (t.name.startsWith('debug') || t.name.startsWith('alien finale')) href = base + '?aliens=1';
      else if (t.name.startsWith('ads')) href = base + '?map=1&char=hero';
      else if (t.name.startsWith('comet punch')) href = base + '?map=1&char=comet&god=1';
      else if (t.name.startsWith('comet sprite') || t.name.startsWith('buying a fighter')) storage = { cb2_wallet: '30' };
      else if (t.name.startsWith('coin training')) storage = { cb2_wallet: '80' };
      else if (t.name.startsWith('one energy') || t.name.startsWith('bought fighters') || t.name.startsWith('checkpoint') || t.name.startsWith('a flawless') || t.name.startsWith('winter street')) href = base + '?map=1&char=hero';
      else if (t.name.startsWith('a rewarded ad grants')) href = base + '?adtest=1';
      else if (t.name.startsWith('completed comet')) storage = {
        cb2_secret: 'comet',
        cb2_char: 'comet',
        cb2_save: JSON.stringify({
          map: 6, furthest: 6, money: 40,
          fastP: false, fastK: false, powerT: false, iron: false,
          char: 'comet', rage: 0,
          beaten: [true, true, true, true, true, true, true],
          stats: { frames: 800, kos: 30, bosses: 8, earned: 200, continues: 0 },
          finale: 'done'
        })
      };
      else if (t.name.startsWith('Comet holds') || t.name.startsWith('aerial') || t.name.startsWith('phone')) href = base + '?map=1&char=comet&god=1';
      else if (t.name.startsWith('other fighters still jump')) href = base + '?map=1&char=hero&god=1';
      else if (t.name.startsWith('wrestler')) href = base + '?map=1&char=wrestler&god=1';
      else if (t.group === 'finale' && !t.name.startsWith('debug')) storage = { cb2_secret: 'comet' };
      const page = await boot(browser, href, storage, origin);
      try {
        console.log('\n# ' + t.name);
        await t.fn(page, base);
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
  if (failed) { console.error('\n' + failed + ' check(s) failed'); process.exit(1); }
  console.log('\nAll checks passed');
}

main().catch(err => { console.error(err); process.exit(1); });
