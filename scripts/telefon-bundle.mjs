/**
 * Sestaví společné jádro pro iPhone (`src/telefon/jadro.ts` → jadro.js).
 *
 *   node scripts/telefon-bundle.mjs [kam]
 *
 * Moduly, které na telefonu nejsou (Electron, databáze, soubory…), se
 * vymění za ty ze `src/telefon/nahrady`. Co se nemá na telefonu spouštět
 * vůbec, dostane prázdnou náhradu — ať se do balíčku netahá půlka aplikace.
 */
import { build } from 'esbuild';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = path.join(KOREN, 'src/main');
const NAHRADY = path.join(KOREN, 'src/telefon/nahrady');
const kam = path.resolve(process.argv[2] ?? path.join(KOREN, 'ios/QuentinoApp/Resources/jadro.js'));

/** Vestavěné moduly Node a knihovny */
const VESTAVENE = { electron: 'electron.ts', fs: 'fs.ts', path: 'path.ts', crypto: 'crypto.ts' };
/** Soubory z Macu s vlastní podobou pro telefon */
const VLASTNI = ['db', 'secure', 'hesla', 'device', 'ai', 'voucher', 'ordercard', 'orderfeed', 'appsync'];
/** Celé moduly, bez kterých se jádro obejde */
const BEZ = ['digest', 'products', 'imap', 'accounts', 'ordertrack', 'shipphase', 'packeta', 'pplapi', 'cpostapi', 'balikovna',
  'ppl', 'upgatesImport', 'stitky', 'postup', 'tisk', 'caller', 'media', 'webtexts', 'live', 'ptrans/index', 'articles/index',
  'instagram/graph', 'instagram/media', 'instagram/captions', 'instagram/publish', 'instagram/oauth',
  'instagram/produkty', 'instagram/videoedit', 'ads/google', 'ads/sklik', 'ads/meta'];
const BEZ_KNIHOVEN = ['better-sqlite3', 'imapflow', 'mailparser', 'nodemailer', '@anthropic-ai/sdk', 'os', 'child_process',
  'http', 'https', 'net', 'tls', 'zlib', 'vm', 'async_hooks', 'stream', 'util', 'url'];

const prazdne = path.join(NAHRADY, 'prazdne.js');
const nahrady = {
  name: 'nahrady',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => {
      if (a.kind === 'entry-point') return;
      const jmeno = a.path.replace(/^node:/, '');
      if (jmeno === 'buffer/') return { path: path.join(KOREN, 'node_modules/buffer/index.js') };
      if (VESTAVENE[jmeno]) return { path: path.join(NAHRADY, VESTAVENE[jmeno]) };
      if (BEZ_KNIHOVEN.includes(jmeno)) return { path: prazdne };
      if (!a.path.startsWith('.')) return;
      let cil = path.resolve(a.resolveDir, a.path.replace(/\?mac$/, ''));
      if (fs.existsSync(path.join(cil, 'index.ts'))) cil = path.join(cil, 'index');
      const rel = path.relative(MAIN, cil);
      if (rel.startsWith('..')) return;
      if (a.path.endsWith('?mac')) return { path: `${cil}.ts` };
      if (VLASTNI.includes(rel)) return { path: path.join(NAHRADY, `${rel}.ts`) };
      if (BEZ.includes(rel)) return { path: prazdne };
    });
  }
};

const vysledek = await build({
  entryPoints: [path.join(KOREN, 'src/telefon/jadro.ts')],
  outfile: kam, bundle: true, format: 'iife', platform: 'neutral', target: 'safari16',
  mainFields: ['main'], legalComments: 'none', charset: 'utf8', logLevel: 'error', metafile: true,
  plugins: [nahrady]
});
const kb = Math.round(fs.statSync(kam).size / 1024);
if (process.env.PODROBNE) {
  const o = Object.values(vysledek.metafile.outputs)[0];
  console.log(Object.entries(o.inputs).map(([k, v]) => [k, v.bytesInOutput]).sort((x, y) => y[1] - x[1]).slice(0, 40).map(([k, n]) => `${Math.round(n / 1024)} kB ${k}`).join('\n'));
}
console.log(`  ✓ jádro pro telefon: ${kb} kB`);
