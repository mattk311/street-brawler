// Static checks for both games: manifests, service workers, icons, and PG-13 copy.
import { createReporter, read, exists } from './harness.mjs';

const { check, summary } = createReporter();

const PG13_BAN = /\b(blood|gore|gory|murder|dismember|decapitat|corpse|severed|kill him|kill her)\b/i;

function parseManifest(rel) {
  const raw = read(rel);
  return JSON.parse(raw);
}

function cacheName(sw) {
  const m = /const CACHE = '([^']+)'/.exec(sw);
  return m ? m[1] : '';
}

function listedAssets(sw) {
  const m = /const ASSETS = \[([\s\S]*?)\]/.exec(sw);
  if (!m) return [];
  return [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
}

console.log('\n# Street Brawler manifest, service worker, and icons');
{
  const man = parseManifest('manifest.webmanifest');
  check('street manifest is valid JSON with a name', man.name === 'Street Brawler' && man.short_name, man);
  check('street manifest is landscape fullscreen', man.display === 'fullscreen' && man.orientation === 'landscape', man);
  check('street manifest lists three icons', Array.isArray(man.icons) && man.icons.length >= 3, man.icons);
  for (const icon of man.icons || []) {
    check('street icon exists: ' + icon.src, exists(icon.src), icon);
  }
  const sw = read('sw.js');
  check('street service worker cache is named', cacheName(sw).startsWith('street-brawler-'), cacheName(sw));
  const assets = listedAssets(sw);
  check('street service worker lists the game shell', assets.includes('./index.html') && assets.includes('./manifest.webmanifest'), assets);
  for (const asset of assets) {
    const rel = asset.replace(/^\.\//, '') || 'index.html';
    check('street cached asset exists: ' + asset, exists(rel === '' ? 'index.html' : rel), asset);
  }
}

console.log('\n# Ring Brawl manifest, service worker, and icons');
{
  const man = parseManifest('wrestling/manifest.webmanifest');
  check('ring manifest is valid JSON with a name', man.name === 'Ring Brawl' && man.short_name, man);
  check('ring manifest is landscape fullscreen', man.display === 'fullscreen' && man.orientation === 'landscape', man);
  check('ring manifest lists icons', Array.isArray(man.icons) && man.icons.length >= 3, man.icons);
  for (const icon of man.icons || []) {
    const rel = icon.src.startsWith('../') ? icon.src.slice(3) : 'wrestling/' + icon.src.replace(/^\.\//, '');
    check('ring icon exists: ' + icon.src, exists(rel), { icon, rel });
  }
  const sw = read('wrestling/sw.js');
  check('ring service worker cache is named', cacheName(sw).startsWith('ring-brawl-'), cacheName(sw));
  const assets = listedAssets(sw);
  check('ring service worker lists the game shell', assets.includes('./index.html') && assets.includes('./manifest.webmanifest'), assets);
  for (const asset of assets) {
    const rel = 'wrestling/' + asset.replace(/^\.\//, '');
    check('ring cached asset exists: ' + asset, exists(asset === './' ? 'wrestling/index.html' : rel), asset);
  }
}

console.log('\n# PG-13 copy');
{
  const files = ['index.html', 'wrestling/index.html', 'manifest.webmanifest', 'wrestling/manifest.webmanifest'];
  for (const file of files) {
    const text = read(file);
    const hit = text.match(PG13_BAN);
    check(file + ' stays free of blood, gore, and kill language', !hit, hit && hit[0]);
  }
  const privacy = read('privacy.html');
  check('privacy policy says the games are cartoon PG-13 with no blood or gore', /PG-13/.test(privacy) && /no blood or gore/i.test(privacy), privacy.slice(0, 200));
  const street = read('index.html');
  const ring = read('wrestling/index.html');
  check('street brawler uses K.O. language', street.includes('K.O.') || street.includes('GANG K.O.S'), true);
  check('ring brawl help stays cartoony', ring.includes('KICK STOMPS A DOWNED FOE') && ring.includes('PUNCH LIFTS A CHAIR OR BAT'), true);
  check('comet head-pop is labeled as a toy POP, not gore', street.includes('POP!'), true);
}

console.log('\n# both games keep separate saves and pages');
{
  const street = read('index.html');
  const ring = read('wrestling/index.html');
  check('street page is Street Brawler', street.includes('<title>Street Brawler</title>') && street.includes('cb2_save'), true);
  check('ring page is Ring Brawl', ring.includes('<title>Ring Brawl</title>') && ring.includes('rb2_save') && !ring.includes('cb2_'), true);
  check('street page does not embed Ring Brawl', !street.includes('<title>Ring Brawl</title>'), true);
}

process.exit(summary('assets'));
