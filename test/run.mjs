// Runs every automated suite. Any failure, page error, or missing Chrome exits non-zero.
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromePath } from './harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SUITES = [
  'test/assets.mjs',
  'test/street-brawler.mjs',
  'test/ring-brawl.mjs',
  'test/comet-finale.mjs'
];

function run(file) {
  return new Promise(resolve => {
    console.log('\n======== ' + file + ' ========');
    const child = spawn(process.execPath, [path.join(ROOT, file)], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env
    });
    child.on('exit', code => resolve(code == null ? 1 : code));
  });
}

async function main() {
  try {
    chromePath();
  } catch (err) {
    console.error(String(err && err.message || err));
    process.exit(1);
  }
  const only = process.argv[2];
  const files = only ? SUITES.filter(f => f.includes(only)) : SUITES;
  if (!files.length) {
    console.error('No suite matched', only);
    process.exit(1);
  }
  let failed = 0;
  for (const file of files) {
    const code = await run(file);
    if (code) {
      failed++;
      console.error('SUITE FAIL', file, 'exit', code);
    } else {
      console.log('SUITE PASS', file);
    }
  }
  if (failed) {
    console.error('\n' + failed + ' suite(s) failed');
    process.exit(1);
  }
  console.log('\nAll suites passed');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
