// Ring Brawl is the Street Brawler engine in one raised ring. The root game must stay unchanged.
import { serve, launchBrowser, boot as bootPage, pageErrors } from './harness.mjs';

const ONLY = process.argv[2] || '';
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS', name);
  else { failed++; console.error('FAIL', name, detail == null ? '' : (typeof detail === 'string' ? detail : JSON.stringify(detail))); }
}
async function boot(browser, href, origin) {
  const page = await bootPage(browser, href, origin);
  await page.waitForFunction(() => window.__rb, { timeout: 20000 });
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
      help: html.includes('KICK STOMPS A DOWNED FOE') && html.includes('PUNCH LIFTS A CHAIR OR BAT'),
      sledge: /sledge/i.test(html),
      bat: html.includes("name:'BAT'") && html.includes("type:'bat'"),
      modes: html.includes("['SURVIVAL'") && html.includes("['NORMAL'"),
      cache: /const CACHE = '([^']+)'/.exec(sw)?.[1] || ''
    };
  }, page.url().replace(/\/wrestling\/index\.html.*$/, ''));
  check('the page is titled Ring Brawl', info.title, info);
  check('saves use rb2_ and do not use cb2_', info.rb2 && info.cb2 === false, info);
  check('the old pin-and-finisher game is gone', info.oldPin === false, info);
  check('wrestling cache is ring-brawl-v9', info.cache === 'ring-brawl-v9', info.cache);
  check('the title offers survival and normal', info.modes, info);
  check('the sledgehammer is gone and the bat is named', !info.sledge && info.bat, info);
  check('help mentions stomps and chairs', info.help === true, info);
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

test('knockback cannot wedge a fighter under the ropes', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const spots = [
      {x: ring.IR - 1, y: (ring.IT + ring.IB) / 2, name: 'right'},
      {x: ring.IL + 1, y: (ring.IT + ring.IB) / 2, name: 'left'},
      {x: (ring.IL + ring.IR) / 2, y: ring.IT + 1, name: 'back'},
      {x: (ring.IL + ring.IR) / 2, y: ring.IB - 1, name: 'front'},
      {x: ring.IR - 1, y: ring.IB - 1, name: 'corner'}
    ];
    const results = [];
    for (const s of spots) {
      for (const who of ['hero', 'foe']) {
        const f = who === 'hero' ? rb.hero : rb.enemies[0];
        const other = who === 'hero' ? rb.enemies[0] : rb.hero;
        other.x = 40; other.y = 130; other.st = 'idle'; other.frozen = true; other.vx = 0; other.vz = 0;
        f.x = s.x; f.y = s.y; f.z = ring.H; f.vz = 2.2; f.vx = who === 'hero' ? 3.2 : -3.2; f.st = 'down'; f.tm = 80; f.hp = 40; f.dead = false; f.frozen = false;
        f._rx = s.x; f._ry = s.y; f.tookOff = null; f.stuckN = 0; f.seamN = 0;
        rb.step(45);
        const n = (a, b) => Math.abs(a - b) < 3.4;
        const inY = f.y >= ring.IT - 3 && f.y <= ring.IB + 3;
        const inX = f.x >= ring.IL - 3 && f.x <= ring.IR + 3;
        const seam = (inY && (n(f.x, ring.IL) || n(f.x, ring.IR))) || (inX && (n(f.y, ring.IT) || n(f.y, ring.IB)));
        results.push({ who, side: s.name, x: Math.round(f.x), y: Math.round(f.y), z: Math.round(f.z), st: f.st, seam, zone: rb.zoneOf(f.x, f.y) });
      }
    }
    return results;
  });
  check('fighters slide off the rope line at every side', out.every(r => !r.seam && (r.zone === 'in' || r.zone === 'apron' || r.zone === 'floor')), out);
});

test('a kick stomps a downed opponent and a chair hits harder than a punch', async (page) => {
  const stomp = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const foe = rb.enemies[0];
    const ring = rb.ring;
    const mid = (ring.IT + ring.IB) / 2;
    foe.x = (ring.IL + ring.IR) / 2; foe.y = mid; foe.z = ring.H; foe.st = 'down'; foe.tm = 80; foe.hp = 40; foe.dead = false; foe.stomps = 0; foe.stompCD = 0; foe._rx = foe.x; foe._ry = foe.y;
    rb.hero.x = foe.x - 12; rb.hero.y = mid; rb.hero.z = ring.H; rb.hero.st = 'idle'; rb.hero.hold = null; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    rb.press('kick');
    rb.step(12);
    const after = foe.hp;
    const posed = rb.hero.st === 'stomp' || rb.hero.st === 'idle' || rb.hero.st === 'walk';
    rb.press('kick');
    rb.step(4);
    const second = foe.hp;
    rb.step(30);
    foe.st = 'down'; foe.tm = 80; foe.dead = false;
    const before = foe.hp;
    rb.press('kick');
    rb.step(12);
    return { beforeFirst: 40, after, second, later: foe.hp, before, posed, cd: foe.stompCD, stomps: foe.stomps };
  });
  check('the first kick stomps for modest damage', stomp.after < 40 && stomp.after >= 30 && stomp.posed, stomp);
  check('a second kick during the cooldown does not stack', stomp.second === stomp.after, stomp);
  check('a later stomp hits for less', stomp.later < stomp.before && (stomp.before - stomp.later) < (40 - stomp.after), stomp);

  const chair = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const foe = rb.enemies[0];
    const ring = rb.ring;
    foe.frozen = true; foe.x = 100; foe.y = 170; foe.z = 0; foe.st = 'idle'; foe.hp = 80; foe.dead = false; foe.hits = 0; foe._rx = foe.x; foe._ry = foe.y;
    const outside = rb.objs().filter(o => (o.type === 'chair' || o.type === 'bat') && (o.x < ring.L || o.x > ring.R));
    const c = rb.objs().find(o => o.type === 'chair');
    rb.hero.x = c.x; rb.hero.y = c.y; rb.hero.z = 0; rb.hero.st = 'idle'; rb.hero.hold = null; rb.hero._rx = c.x; rb.hero._ry = c.y;
    rb.press('punch');
    rb.step(4);
    const held = rb.hero.hold && rb.hero.hold.type;
    rb.hero.x = foe.x - 14; rb.hero.y = foe.y; rb.hero.face = 1; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    const bare = foe.hp;
    rb.press('punch');
    rb.step(16);
    return { outside: outside.length, held, hp: foe.hp, bare, st: foe.st, seam: Math.abs(foe.x - ring.L) < 3.4 || Math.abs(foe.x - ring.R) < 3.4 };
  });
  check('chairs and bats sit outside the ring and punch picks one up', chair.outside >= 2 && chair.held === 'chair', chair);
  check('a chair swing knocks down and stays off the rope line', chair.hp < chair.bare && (chair.st === 'down' || chair.st === 'hurt') && chair.seam === false, chair);
});

test('a running attack always gives control back', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const mid = (ring.IT + ring.IB) / 2;
    const spots = [
      { name: 'ring', x: (ring.IL + ring.IR) / 2, y: mid, z: ring.H },
      { name: 'apron', x: (ring.L + ring.IL) / 2, y: mid, z: ring.H },
      { name: 'floor', x: ring.L - 30, y: mid, z: 0 }
    ];
    const results = [];
    for (const input of ['hold', 'touch']) {
      const set = (k, v) => input === 'touch' ? rb.touch(k, v) : rb.hold(k, v);
      for (const s of spots) {
        for (const dir of ['right', 'left']) {
          rb.enemies[0].frozen = true; rb.enemies[0].x = 40; rb.enemies[0].y = 130; rb.enemies[0].st = 'idle';
          const h = rb.hero;
          h.x = s.x; h.y = s.y; h.z = s.z; h.st = 'idle'; h.vx = 0; h.vz = 0; h.hold = null; h._rx = s.x; h._ry = s.y; h.hp = 80;
          set('left', false); set('right', false); set('up', false); set('down', false);
          set(dir, true);
          rb.press(dir); rb.step(1); rb.step(6); rb.press(dir); rb.step(1);
          const running = rb.runDir === (dir === 'right' ? 1 : -1);
          rb.press('kick');
          rb.step(2);
          const attacked = h.st === 'dash' || h.st === 'jkick';
          set(dir, false);
          rb.step(50);
          const after = h.st;
          const x0 = h.x;
          set(dir, false);
          const back = dir === 'right' ? 'left' : 'right';
          set(back, true);
          rb.step(12);
          set(back, false);
          results.push({ input, spot: s.name, dir, running, attacked, after, moved: Math.abs(h.x - x0) > 2, zone: rb.zoneOf(h.x, h.y), z: +h.z.toFixed(1) });
        }
      }
    }
    const h = rb.hero;
    h.x = (ring.IL + ring.IR) / 2; h.y = mid; h.z = ring.H; h.st = 'dash'; h.tm = 5; h.dur = 999; h.vx = 0; h.vz = 0; h._rx = h.x; h._ry = h.y;
    rb.step(40);
    return { results, stuckReset: h.st === 'idle' || h.st === 'walk' || h.st === 'run' };
  });
  check('running kick starts in the ring, on the apron, and on the floor', out.results.filter(r => r.spot !== 'air').every(r => r.attacked), out.results);
  check('control returns after the attack on keys and touch', out.results.every(r => (r.after === 'idle' || r.after === 'walk' || r.after === 'run') && r.moved), out.results);
  check('a dash that never finishes is reset to idle', out.stuckReset, out);
});

test('running into the ropes bounces you back inside the ring', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const mid = (ring.IT + ring.IB) / 2;
    const foe = rb.enemies[0];
    foe.frozen = true; foe.x = 50; foe.y = 140; foe.st = 'idle'; foe.hp = 80;
    const h = rb.hero;
    h.x = (ring.IL + ring.IR) / 2; h.y = mid; h.z = ring.H; h.st = 'idle'; h.vx = 0; h.vz = 0; h.hold = null; h._rx = h.x; h._ry = h.y;
    rb.hold('right', true); rb.press('right'); rb.step(1); rb.step(5); rb.press('right'); rb.step(1);
    let sawRope = false, leftRing = false, flipped = false, ropeX = null;
    for (let i = 0; i < 90; i++) {
      rb.step(1);
      if (h.st === 'rope') { sawRope = true; ropeX = h.x; }
      if (rb.zoneOf(h.x, h.y) !== 'in') leftRing = true;
      if (sawRope && h.st !== 'rope' && h.face < 0 && ropeX != null && h.x < ropeX - 6) flipped = true;
    }
    const stillIn = rb.zoneOf(h.x, h.y) === 'in';
    const midX = (ring.IL + ring.IR) / 2;
    h.x = midX; h.y = mid; h.z = ring.H; h.face = 1; h.st = 'idle'; h.vx = 0; h._rx = h.x; h._ry = h.y;
    foe.x = h.x + 16; foe.y = h.y; foe.z = ring.H; foe.st = 'idle'; foe.hp = 80; foe.frozen = true; foe.dead = false; foe.hits = 0; foe._rx = foe.x; foe._ry = foe.y;
    h.bounceDir = 0; h.ropeBoost = 20; h.ropeRun = 12;
    rb.hold('right', false); rb.hold('left', false);
    rb.press('punch'); rb.step(20);
    const boosted = 80 - foe.hp;
    h.x = midX; h.y = mid; h.z = ring.H; h.face = 1; h.st = 'idle'; h.vx = 0; h.bounceDir = 0; h.ropeBoost = 0; h.ropeRun = 0; h._rx = h.x; h._ry = h.y;
    foe.x = h.x + 16; foe.y = h.y; foe.z = ring.H; foe.hp = 80; foe.st = 'idle'; foe.dead = false; foe.hits = 0; foe._rx = foe.x; foe._ry = foe.y;
    rb.hold('right', true); rb.press('right'); rb.step(1); rb.step(5); rb.press('right'); rb.step(1);
    rb.press('punch'); rb.step(20);
    const plain = 80 - foe.hp;
    const air = (() => {
      h.x = ring.L + 8; h.y = mid; h.z = ring.H; h.st = 'idle'; h.vz = 0; h.vx = 0; h._rx = h.x; h._ry = h.y;
      rb.hold('left', true); rb.hold('right', false);
      rb.press('jump'); rb.step(6); rb.press('kick'); rb.step(40);
      const st = h.st, x1 = h.x;
      rb.hold('left', true); rb.step(8);
      return { st, moved: h.x < x1 - 1, zone: rb.zoneOf(h.x, h.y) };
    })();
    return { sawRope, leftRing, flipped, stillIn, boosted, plain, air };
  });
  check('a run into the ropes plays the bounce and turns around', out.sawRope && out.flipped, out);
  check('the bounce stays inside the ring', out.stillIn && out.leftRing === false, out);
  check('a running attack off the rebound hits harder', out.boosted > out.plain && out.plain > 0, out);
  check('a jump kick off the apron still lands in control', (out.air.st === 'idle' || out.air.st === 'walk' || out.air.st === 'run') && out.air.moved, out.air);
});

test('fighters cannot float into the crowd', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const foe = rb.enemies[0];
    foe.x = ring.R - 20; foe.y = 20; foe.z = 180; foe.st = 'hurt'; foe.vx = 0; foe.vz = 4; foe.hp = 40; foe.dead = false; foe._rx = foe.x; foe._ry = 20;
    rb.hero.x = ring.L - 10; rb.hero.y = 8; rb.hero.z = 90; rb.hero.st = 'jump'; rb.hero.vz = 3; rb.hero._rx = rb.hero.x; rb.hero._ry = 8;
    rb.step(3);
    const lane = (f) => f.y >= 118 && f.y <= 214 && f.z <= (rb.gnd(f.x, f.y) + 50);
    return { foe: { x: foe.x, y: foe.y, z: foe.z, st: foe.st }, hero: { x: rb.hero.x, y: rb.hero.y, z: rb.hero.z }, ok: lane(foe) && lane(rb.hero) };
  });
  check('an out-of-bounds fighter is snapped onto the floor', out.ok, out);
});

test('a touch grab can knee and throw on the ring, apron, and floor', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const spots = [
      { name: 'ring', x: (ring.IL + ring.IR) / 2, y: (ring.IT + ring.IB) / 2, z: ring.H },
      { name: 'apron', x: (ring.L + ring.IL) / 2, y: (ring.T + ring.B) / 2, z: ring.H },
      { name: 'floor', x: ring.L - 36, y: (ring.T + ring.B) / 2, z: 0 }
    ];
    const results = [];
    for (const s of spots) {
      const foe = rb.enemies[0];
      const h = rb.hero;
      foe.frozen = true; foe.dead = false; foe.hp = 80; foe.st = 'idle'; foe.x = s.x + 10; foe.y = s.y; foe.z = s.z; foe.vx = 0; foe.vz = 0; foe._rx = foe.x; foe._ry = foe.y;
      h.x = s.x; h.y = s.y; h.z = s.z; h.st = 'idle'; h.vx = 0; h.vz = 0; h.face = 1; h.hp = 80; h.hold = null; h._rx = h.x; h._ry = h.y; h.grabE = null;
      rb.touch('left', false); rb.touch('right', false); rb.touch('punch', false); rb.touch('kick', false);
      rb.touch('right', true); rb.press('right');
      rb.step(14);
      rb.touch('right', false);
      const grabbed = h.st === 'clinch' && foe.st === 'grabbed' && Math.abs(foe.z - rb.gnd(foe.x, foe.y)) < 1.2;
      rb.step(40);
      const held = h.st === 'clinch' && foe.st === 'grabbed';
      rb.touch('punch', true); rb.press('punch'); rb.step(2); rb.touch('punch', false);
      const kneed = h.st === 'knee';
      rb.step(22);
      rb.touch('kick', true); rb.press('kick'); rb.step(12); rb.touch('kick', false);
      const threw = foe.st === 'thrown' || foe.st === 'down' || foe.st === 'idle' || foe.st === 'hurt';
      for (let i = 0; i < 70 && Math.abs(foe.z - rb.gnd(foe.x, foe.y)) > 1.2; i++) rb.step(1);
      const seam = rb.seam(foe.x, foe.y);
      results.push({
        spot: s.name, grabbed, held, kneed, threw, hero: h.st, foe: foe.st,
        z: +foe.z.toFixed(1), g: rb.gnd(foe.x, foe.y), seam, zone: rb.zoneOf(foe.x, foe.y)
      });
    }
    const foe = rb.enemies[0], h = rb.hero, mid = (ring.IT + ring.IB) / 2;
    foe.frozen = true; foe.hp = 4; foe.st = 'idle'; foe.x = (ring.IL + ring.IR) / 2 + 10; foe.y = mid; foe.z = ring.H; foe._rx = foe.x; foe._ry = foe.y;
    h.x = foe.x - 12; h.y = mid; h.z = ring.H; h.st = 'idle'; h.face = 1; h._rx = h.x; h._ry = h.y; h.grabE = null;
    rb.touch('right', true); rb.press('right'); rb.step(12); rb.touch('right', false);
    rb.touch('punch', true); rb.press('punch'); rb.step(10); rb.touch('punch', false);
    const hitBreak = foe.st !== 'grabbed' && h.st !== 'clinch';
    return { results, hitBreak };
  });
  check('touch walking into a foe starts a grab that survives half a second', out.results.every(r => r.grabbed && r.held), out.results);
  check('touch punch knees and touch kick throws', out.results.every(r => r.kneed && r.threw), out.results);
  check('the throw lands on the surface and off the ropes', out.results.every(r => Math.abs(r.z - r.g) < 1.5 && r.seam === false && r.hero !== 'clinch' && r.foe !== 'grabbed'), out.results);
  check('a hit during the grab lets go', out.hitBreak, out);
});

test('a touch double-tap runs and bounces off both ropes', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const foe = rb.enemies[0];
    foe.frozen = true; foe.x = 40; foe.y = 130; foe.st = 'idle';
    const runs = [];
    for (const dir of ['right', 'left']) {
      for (const y of [ring.IT + 8, (ring.IT + ring.IB) / 2, ring.IB - 8]) {
        const h = rb.hero;
        const sign = dir === 'right' ? 1 : -1;
        h.x = sign > 0 ? ring.IR - 40 : ring.IL + 40;
        h.y = y; h.z = ring.H; h.st = 'idle'; h.vx = 0; h.vz = 0; h.face = sign; h.bounceDir = 0; h.ropeRun = 0; h._rx = h.x; h._ry = h.y;
        rb.touch('left', false); rb.touch('right', false);
        rb.touch(dir, true); rb.press(dir); rb.step(1); rb.step(10); rb.press(dir); rb.step(1);
        const started = rb.runDir === sign && h.st !== 'idle';
        let saw = false, turned = false, kept = false;
        const xAt = h.x;
        for (let i = 0; i < 50 && !kept; i++) {
          rb.step(1);
          if (h.st === 'rope') saw = true;
          if (saw && h.face === -sign && h.st === 'run' && (sign > 0 ? h.x < xAt - 4 : h.x > xAt + 4)) { turned = true; kept = rb.runDir === -sign; }
        }
        const inside = rb.zoneOf(h.x, h.y) === 'in';
        rb.touch(dir, false); rb.step(4);
        const released = rb.runDir === 0 || h.face === -sign;
        runs.push({ dir, y: Math.round(y), started, saw, turned, kept, inside, released, st: h.st, face: h.face, run: rb.runDir });
      }
    }
    return runs;
  });
  check('a touch re-press without letting go starts a run', out.every(r => r.started), out);
  check('running into either rope bounces at every depth', out.every(r => r.saw && r.turned && r.inside), out);
  check('after the bounce they keep the new direction while the old one is held', out.every(r => r.kept), out);
});

test('normal mode climbs a ladder, awards titles, and drops three fights on a loss', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const survival = { mode: rb.mode, name: rb.enemies[0].T.name, card: rb.card() };
    rb.normal(2);
    const titleFight = { name: rb.enemies[0].T.name, banner: true, mode: rb.mode, card: rb.card() };
    const foe = rb.enemies[0];
    foe.hp = 0; foe.dead = true; foe.st = 'down'; foe.tm = 90; foe.z = rb.gnd(foe.x, foe.y); foe.vz = 0;
    rb.step(50);
    const wonBelt = { state: rb.state, title: rb.titleName, rank: rb.titleRank };
    rb.step(22);
    rb.press('punch');
    rb.step(3);
    const next = { card: rb.card(), name: rb.enemies[0] && rb.enemies[0].T.name, title: rb.titleName };
    rb.normal(7);
    const pete = rb.enemies[0];
    pete.hp = 0; pete.dead = true; pete.st = 'down'; pete.tm = 90; pete.z = rb.gnd(pete.x, pete.y); pete.vz = 0;
    rb.step(50);
    const mainEvent = { title: rb.titleName, rank: rb.titleRank, card: rb.card() };
    rb.step(22);
    rb.press('punch');
    rb.step(3);
    const after = rb.card();
    rb.hero.hp = 0; rb.hero.st = 'down'; rb.hero.z = rb.gnd(rb.hero.x, rb.hero.y); rb.hero.vz = 0;
    rb.step(3);
    const lost = { state: rb.state, card: rb.card(), title: rb.titleName, rank: rb.titleRank };
    rb.step(22);
    rb.press('punch');
    rb.step(3);
    const resumed = { card: rb.card(), name: rb.enemies[0] && rb.enemies[0].T.name, boss: !!(rb.enemies[0] && rb.enemies[0].boss) };
    rb.normal(0);
    rb.hero.hp = 0; rb.hero.st = 'down'; rb.hero.z = 0; rb.hero.vz = 0;
    rb.step(3);
    const floor = { card: rb.card() };
    rb.normal(3);
    const ring = rb.ring;
    const mid = (ring.IT + ring.IB) / 2;
    rb.hero.x = (ring.IL + ring.IR) / 2; rb.hero.y = mid; rb.hero.z = ring.H; rb.hero.st = 'idle'; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    let bossIn = false;
    const boss = rb.enemies[0];
    for (let i = 0; i < 220 && !bossIn; i++) {
      rb.step(1);
      if (rb.zoneOf(boss.x, boss.y) === 'in') bossIn = true;
    }
    rb.step(40);
    const stuck = rb.seam(boss.x, boss.y) || rb.zoneOf(boss.x, boss.y) !== 'in';
    rb.normal(9);
    const titan = rb.enemies[0];
    rb.hero.x = (ring.IL + ring.IR) / 2 - 20; rb.hero.y = mid; rb.hero.z = ring.H; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    let titanIn = false;
    for (let i = 0; i < 240 && !titanIn; i++) {
      rb.step(1);
      if (rb.zoneOf(titan.x, titan.y) === 'in') titanIn = true;
    }
    titan.hp = 0; titan.dead = true; titan.st = 'down'; titan.tm = 90; titan.z = rb.gnd(titan.x, titan.y); titan.vz = 0;
    rb.step(50);
    return { survival, titleFight, wonBelt, next, mainEvent, after, lost, resumed, floor, bossIn, stuck, titanIn, champ: rb.state, crown: rb.titleName, bossName: boss.T.name, titanName: titan.T.name };
  });
  check('survival is still the punk match loop', out.survival.mode === 'survival' && out.survival.name === 'STREET PUNK' && out.survival.card === 0, out.survival);
  check('fight 3 is a title match against the bruiser', out.titleFight.mode === 'normal' && out.titleFight.card === 2 && out.titleFight.name === 'BRUISER', out.titleFight);
  check('winning that match awards the Alley Belt', out.wonBelt.state === 'result' && out.wonBelt.title === 'ALLEY BELT' && out.wonBelt.rank === 1, out.wonBelt);
  check('the next opponent keeps the belt', out.next.card === 3 && out.next.name === 'NUNCHUCK NICK' && out.next.title === 'ALLEY BELT', out.next);
  check('beating Pistol Pete awards the Main Event Belt', out.mainEvent.title === 'MAIN EVENT BELT' && out.mainEvent.rank === 3, out.mainEvent);
  check('a loss drops three fights and takes the belt', out.after === 8 && out.lost.state === 'result' && out.lost.card === 5 && out.lost.rank === 0 && out.lost.title === '', out.lost);
  check('continue starts the dropped opponent', out.resumed.card === 5 && out.resumed.name === 'DYNAMITE DAN', out.resumed);
  check('a loss on fight 2 does not go before the first opponent', out.floor.card === 0, out.floor);
  check('a boss walks into the ring without sticking on the ropes', out.bossName === 'NUNCHUCK NICK' && out.bossIn && out.stuck === false, out);
  check('titan can enter the ring and winning him crowns the champion', out.titanName === 'THE TITAN' && out.titanIn && out.champ === 'champ' && out.crown === 'TITAN CROWN', out);
});

test('title menu chooses survival or normal, then a fighter', async (page) => {
  const title = await page.evaluate(() => window.__rb.state);
  check('ring brawl boots on the title screen', title === 'title', title);
  await page.keyboard.press('KeyZ');
  await page.waitForFunction(() => window.__rb.state === 'select', { timeout: 8000 });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('KeyZ');
  await page.waitForFunction(() => window.__rb.state === 'play', { timeout: 8000 });
  const surv = await page.evaluate(() => ({
    state: window.__rb.state,
    mode: window.__rb.mode,
    char: window.__rb.hero && window.__rb.hero.char,
    foe: window.__rb.enemies[0] && window.__rb.enemies[0].T.name,
    card: window.__rb.card()
  }));
  check('survival starts with Big Tony against the street punk', surv.state === 'play' && surv.mode === 'survival' && surv.char === 'wrestler' && surv.foe === 'STREET PUNK' && surv.card === 0, surv);

  await page.evaluate(() => localStorage.clear());
  await page.goto(page.url().split('?')[0], { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__rb);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('KeyZ');
  await page.waitForFunction(() => window.__rb.state === 'select', { timeout: 8000 });
  await page.keyboard.press('KeyZ');
  await page.waitForFunction(() => window.__rb.state === 'play', { timeout: 8000 });
  const normal = await page.evaluate(() => ({
    mode: window.__rb.mode,
    card: window.__rb.card(),
    foe: window.__rb.enemies[0] && window.__rb.enemies[0].T.name,
    char: window.__rb.hero && window.__rb.hero.char
  }));
  check('normal mode starts fight 1 of the ladder', normal.mode === 'normal' && normal.card === 0 && normal.foe === 'STREET PUNK' && normal.char === 'hero', normal);
});

test('keyboard grab, throw, and a baseball bat all work', async (page) => {
  const grab = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const ring = rb.ring;
    const mid = (ring.IT + ring.IB) / 2;
    const foe = rb.enemies[0];
    foe.frozen = true; foe.hp = 80; foe.st = 'idle'; foe.x = (ring.IL + ring.IR) / 2 + 10; foe.y = mid; foe.z = ring.H; foe._rx = foe.x; foe._ry = foe.y;
    rb.hero.x = foe.x - 12; rb.hero.y = mid; rb.hero.z = ring.H; rb.hero.st = 'idle'; rb.hero.face = 1; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    rb.hold('right', true);
    rb.press('right');
    rb.step(16);
    rb.hold('right', false);
    const grabbed = rb.hero.st === 'clinch' && foe.st === 'grabbed';
    rb.press('kick');
    rb.step(16);
    return { grabbed, hero: rb.hero.st, foe: foe.st, thrown: foe.st === 'thrown' || foe.st === 'down' || foe.st === 'hurt' || foe.st === 'idle' };
  });
  check('keyboard walk grabs and kick throws', grab.grabbed && grab.thrown && grab.hero !== 'clinch', grab);

  const bat = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const foe = rb.enemies[0];
    foe.frozen = true; foe.x = 100; foe.y = 170; foe.z = 0; foe.st = 'idle'; foe.hp = 80; foe.dead = false; foe._rx = foe.x; foe._ry = foe.y;
    const b = rb.objs().find(o => o.type === 'bat');
    rb.hero.x = b.x; rb.hero.y = b.y; rb.hero.z = 0; rb.hero.st = 'idle'; rb.hero.hold = null; rb.hero._rx = b.x; rb.hero._ry = b.y;
    rb.press('punch');
    rb.step(4);
    const held = rb.hero.hold && rb.hero.hold.type;
    rb.hero.x = foe.x - 16; rb.hero.y = foe.y; rb.hero.face = 1; rb.hero._rx = rb.hero.x; rb.hero._ry = rb.hero.y;
    const before = foe.hp;
    rb.press('punch');
    rb.step(18);
    return { held, before, hp: foe.hp, st: foe.st };
  });
  check('punch lifts a bat and the swing hurts', bat.held === 'bat' && bat.hp < bat.before, bat);
});

test('the normal ladder lists ten fights and all four titles', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const names = [];
    const titles = [];
    for (let i = 0; i < 10; i++) {
      rb.normal(i);
      const foe = rb.enemies[0];
      names.push(foe && foe.T && foe.T.name);
      foe.hp = 0; foe.dead = true; foe.st = 'down'; foe.tm = 90; foe.z = rb.gnd(foe.x, foe.y); foe.vz = 0;
      rb.step(50);
      titles.push({ i, state: rb.state, title: rb.titleName, rank: rb.titleRank, card: rb.card() });
      if (rb.state === 'result') { rb.step(22); rb.press('punch'); rb.step(3); }
    }
    return { names, titles };
  });
  const want = ['STREET PUNK', 'FRAT BOY', 'BRUISER', 'NUNCHUCK NICK', 'SWITCHBLADE SAL', 'DYNAMITE DAN', 'BOOM BOOM BRUNO', 'PISTOL PETE', 'BUCKSHOT BUBBA', 'THE TITAN'];
  check('normal mode is a 10-fight ladder through every boss', out.names.join('|') === want.join('|'), out.names);
  check('fight 3 awards the Alley Belt', out.titles[2].title === 'ALLEY BELT' && out.titles[2].rank === 1, out.titles[2]);
  check('fight 6 awards the Rumble Belt', out.titles[5].title === 'RUMBLE BELT' && out.titles[5].rank === 2, out.titles[5]);
  check('fight 8 awards the Main Event Belt', out.titles[7].title === 'MAIN EVENT BELT' && out.titles[7].rank === 3, out.titles[7]);
  check('fight 10 awards the Titan Crown and the champion screen', out.titles[9].title === 'TITAN CROWN' && out.titles[9].rank === 4 && out.titles[9].state === 'champ', out.titles[9]);
});

test('losing a title drops three fights and the loss screen says so', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    rb.normal(2);
    const foe = rb.enemies[0];
    foe.hp = 0; foe.dead = true; foe.st = 'down'; foe.tm = 90; foe.z = rb.gnd(foe.x, foe.y); foe.vz = 0;
    rb.step(50);
    const held = { title: rb.titleName, rank: rb.titleRank, state: rb.state };
    rb.step(22);
    rb.press('punch');
    rb.step(3);
    rb.hero.hp = 0; rb.hero.st = 'down'; rb.hero.z = rb.gnd(rb.hero.x, rb.hero.y); rb.hero.vz = 0;
    rb.step(8);
    const canvas = document.getElementById('game');
    const d = canvas.getContext('2d').getImageData(70, 18, 180, 70).data;
    let red = 0, gold = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90) red++;
      if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 90) gold++;
    }
    const saved = localStorage.getItem('rb2_normal');
    return {
      held,
      state: rb.state,
      result: rb.result,
      card: rb.card(),
      title: rb.titleName,
      rank: rb.titleRank,
      red, gold, saved
    };
  });
  check('the alley belt is held before the loss', out.held.title === 'ALLEY BELT' && out.held.rank === 1, out.held);
  check('the loss screen is up, the belt is gone, and the ladder dropped three fights', out.state === 'result' && out.result === 'lose' && out.card === 0 && out.rank === 0 && out.title === '', out);
  check('the loss screen paints the red lose banner', out.red > 20, out);
  check('the dropped fight is saved', out.saved && out.saved.includes('"fight":0') && out.saved.includes('"title":0'), out.saved);
});

test('survival continues to the next opponent after a knockout', async (page) => {
  const out = await page.evaluate(() => {
    const rb = window.__rb;
    rb.start();
    window.__paused = true;
    const first = rb.enemies[0].T.name;
    rb.enemies[0].hp = 0; rb.enemies[0].dead = true; rb.enemies[0].st = 'down'; rb.enemies[0].tm = 90;
    rb.step(50);
    const won = rb.state === 'result' && rb.result === 'win' && rb.mode === 'survival';
    rb.step(22);
    rb.press('punch');
    rb.step(3);
    return { first, won, card: rb.card(), next: rb.enemies[0] && rb.enemies[0].T.name, mode: rb.mode, state: rb.state };
  });
  check('survival win advances to the next card fighter', out.won && out.card === 1 && out.next && out.next !== out.first && out.mode === 'survival' && out.state === 'play', out);
});

test('ring brawl serves its manifest and service worker', async (page, origin) => {
  const man = await page.evaluate(async origin => {
    const res = await fetch(origin + '/wrestling/manifest.webmanifest');
    const json = await res.json();
    const sw = await fetch(origin + '/wrestling/sw.js');
    const icon = await fetch(origin + '/icons/icon-192.png');
    return { ok: res.ok, name: json.name, sw: sw.ok, cache: await sw.text(), icon: icon.ok };
  }, origin);
  check('ring manifest, worker, and icon are served', man.ok && man.sw && man.icon && man.name === 'Ring Brawl' && /ring-brawl-v/.test(man.cache), man);
});

async function main() {
  const server = await serve();
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const base = origin + '/wrestling/index.html';
  const browser = await launchBrowser();
  try {
    for (const t of tests) {
      if (ONLY && t.name !== ONLY && !t.name.startsWith(ONLY)) continue;
      const page = await boot(browser, base, origin);
      try {
        console.log('\n# ' + t.name);
        await t.fn(page, origin);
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
