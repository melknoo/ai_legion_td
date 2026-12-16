import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/** Stamps the service worker with a build id, so each deploy replaces the offline cache. */
function swVersion(): Plugin {
  return {
    name: 'sw-version',
    apply: 'build',
    writeBundle(options) {
      const file = path.join(options.dir ?? 'dist', 'sw.js');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('__BUILD__', Date.now().toString(36)));
    },
  };
}

/** Largest clip the dev server accepts (a 58 s Short at 12 Mbit/s is ~90 MB). */
const MAX_CLIP_BYTES = 200 * 1024 * 1024;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Dev only: `?showcase&rec` posts finished clips to `/__clips/<name>.webm` (promo screenshots go to
 * `/__clips/<name>.png`), which lands them in `media/clips/` (gitignored). Browsers block repeated
 * automatic downloads; this needs no prompt. The dev server listens on the LAN, so only this machine may write.
 */
function clipSink(): Plugin {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = path.join(root, 'media', 'clips');
  return {
    name: 'clip-sink',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__clips', (req, res) => {
        const name = decodeURIComponent((req.url ?? '').slice(1));
        if (req.method !== 'POST' || !LOOPBACK.has(req.socket.remoteAddress ?? '') || !/^legion-[\w-]+\.(webm|png)$/.test(name)) {
          res.statusCode = 403;
          return res.end();
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_CLIP_BYTES) req.destroy();
          else chunks.push(c);
        });
        req.on('end', () => {
          fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, name);
          fs.writeFileSync(file, Buffer.concat(chunks));
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ file: path.relative(root, file).replaceAll(path.sep, '/') }));
        });
      });
    },
  };
}

/** The full game's content pack: outside this repo (gitignored `full/`), see `shared/src/campaign/pack.ts`. */
const FULL_ENTRY = fileURLToPath(new URL('../full/index.ts', import.meta.url));
const DEMO_ENTRY = fileURLToPath(new URL('./src/campaign/noFull.ts', import.meta.url));
/** What the full pack carries in its `mark`. Split here so this file never matches a search for it. */
const FULL_MARK = ['LEGION', 'FULL', 'CONTENT'].join('-');

/** Modes that carry the full campaign. Nothing else does: not an env variable, not the folder being there. */
const FULL_MODES = new Set(['full', 'desktop-full']);
const FULL_DIR = path.dirname(FULL_ENTRY);

/**
 * The full campaign is only ever built on purpose: `--mode full` (a dev server to play it in the
 * browser) or `--mode desktop-full` (the paid desktop app). Every other mode is the demo, also
 * with `full/` on disk. A full build for the web (`vite build --mode full`) is refused: that
 * bundle on a web server would be the paid game for free. ALLOW_FULL_WEB_BUILD=1 overrides, for a
 * password-protected test site.
 */
function wantsFull(mode: string, command: 'build' | 'serve'): boolean {
  if (!FULL_MODES.has(mode)) return false;
  if (!fs.existsSync(FULL_ENTRY)) throw new Error(`mode ${mode} needs the full game's content in full/ (private repo), which is not there`);
  if (command === 'build' && mode === 'full' && process.env.ALLOW_FULL_WEB_BUILD !== '1') {
    throw new Error('refusing to build the full game for the web: this bundle must never be served publicly (desktop: --mode desktop-full)');
  }
  return true;
}

/**
 * Fails a demo build that contains full-game content after all: any module from `full/` (a stray
 * import past the alias), or the pack's mark anywhere in the output.
 */
function demoGuard(): Plugin {
  const inFull = (id: string) => path.resolve(id.split('?')[0]!).startsWith(FULL_DIR + path.sep);
  return {
    name: 'demo-guard',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const [name, chunk] of Object.entries(bundle)) {
        const stray = chunk.type === 'chunk' ? Object.keys(chunk.modules).find(inFull) : undefined;
        if (stray) this.error(`demo build contains a module of the full game (${path.relative(FULL_DIR, stray)} in ${name})`);
        const text = chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : '';
        if (text.includes(FULL_MARK)) this.error(`demo build contains full-game content (${name})`);
      }
    },
  };
}

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ mode, command }) => {
  const full = wantsFull(mode, command);
  return {
    // Shown on the title screen, so feedback can name the build.
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    resolve: { alias: { '@legion/full': full ? FULL_ENTRY : DEMO_ENTRY } },
    // Listen on the LAN too, so friends can join a local game server.
    server: { port: 5173, host: true },
    plugins: [swVersion(), clipSink(), ...(full ? [] : [demoGuard()])],
  };
});
