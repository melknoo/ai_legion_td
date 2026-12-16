// Checks that desktop/app is the edition about to be started or packaged: `demo` must not contain
// the full game's content, `full` must. Run by the build scripts right after the client build, so a
// free installer can never be made from a full build (or the other way round).
const fs = require('node:fs');
const path = require('node:path');

const want = process.argv[2];
if (want !== 'demo' && want !== 'full') {
  console.error('usage: check-edition.cjs demo|full');
  process.exit(2);
}
// What the full pack carries in its `mark` (client/vite.config.ts searches for the same).
const MARK = ['LEGION', 'FULL', 'CONTENT'].join('-');
const dir = path.join(__dirname, '..', 'app', 'assets');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')) : [];
if (!files.length) {
  console.error(`no client build in ${dir}`);
  process.exit(1);
}
const full = files.some((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes(MARK));
if (full !== (want === 'full')) {
  console.error(`desktop/app is the ${full ? 'FULL game' : 'demo'}, but this is the ${want} build. Stopping.`);
  process.exit(1);
}
console.log(`desktop/app: ${want} edition, as expected`);
