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

/**
 * Builds with the full campaign: the desktop app, or any build with FULL=1 (a dev server to play
 * it in the browser). DEMO=1 forces the demo, e.g. for a desktop demo. The public web build never
 * sets FULL, and its Docker image has no `full/` folder to begin with.
 */
function wantsFull(mode: string): boolean {
  if (process.env.DEMO === '1' || !fs.existsSync(FULL_ENTRY)) return false;
  return mode === 'desktop' || process.env.FULL === '1';
}

/** Fails a demo build that contains full-game content after all (a stray import past the alias). */
function demoGuard(): Plugin {
  return {
    name: 'demo-guard',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const [name, chunk] of Object.entries(bundle)) {
        const text = chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : '';
        if (text.includes(FULL_MARK)) this.error(`demo build contains full-game content (${name})`);
      }
    },
  };
}

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ mode }) => {
  const full = wantsFull(mode);
  return {
    // Shown on the title screen, so feedback can name the build.
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    resolve: { alias: { '@legion/full': full ? FULL_ENTRY : DEMO_ENTRY } },
    // Listen on the LAN too, so friends can join a local game server.
    server: { port: 5173, host: true },
    plugins: [swVersion(), clipSink(), ...(full ? [] : [demoGuard()])],
  };
});
