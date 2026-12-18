/*
 * Zmenší skript Textů na webu a zapíše ho do src/main/webscript.min.ts.
 *
 * Proč: pole pro vlastní kódy v administraci Upgates má strop a čitelný
 * skript (přes 56 000 znaků, většinou komentáře) ho s ostatními kódy
 * přetekl. Postup je stejný jako u bannerů (scripts/banner-min.mjs):
 *
 *  1. čitelný skript se vezme ze zdroje (esbuild ho přeloží v paměti),
 *  2. zmenší se kód; značky, na jejichž místo se za běhu dosazuje adresa
 *     plánu, platnost kopie a CSS akčního boxu, zůstanou celé,
 *  3. zapíše se i otisk zdroje — aplikace zmenšenou podobu použije, jen
 *     když k němu patří.
 *
 * Adresa plánu je ve skriptu řetězec; zmenšovač by o něm věděl, že je
 * vždycky pravdivý, a mohl by zahodit kontrolu „bez adresy". Před
 * zmenšením se proto vymění za jméno, o kterém neví nic, a pak zpátky.
 *
 *   node scripts/texty-min.mjs          zapíše zmenšenou podobu
 *   node scripts/texty-min.mjs --check  jen řekne, jestli je aktuální
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIL = path.join(ROOT, 'src/main/webscript.min.ts');
const require = createRequire(import.meta.url);

let esbuild;
try { esbuild = require('esbuild'); }
catch { console.log('esbuild není — zmenšená podoba se nevyrobí (npm install ho přinese)'); process.exit(1); }

const slozeno = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/main/webscript.ts')],
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
});
const modul = { exports: {} };
// eslint-disable-next-line no-new-func
new Function('module', 'exports', 'require', slozeno.outputFiles[0].text)(modul, modul.exports, require);
const { __test, otiskSkriptu } = modul.exports;
const zdroj = __test.TEMPLATE;
const otisk = otiskSkriptu(zdroj);

if (process.argv.includes('--check')) {
  const ted = fs.existsSync(CIL) ? fs.readFileSync(CIL, 'utf8') : '';
  const plati = ted.includes(`'${otisk}'`);
  console.log(plati ? '✓ zmenšený skript textů je aktuální'
    : '✗ zmenšený skript textů je zastaralý — spusť node scripts/texty-min.mjs');
  process.exit(plati ? 0 : 1);
}

const kod = /<script>([\s\S]*?)<\/script>/.exec(zdroj);
if (!kod || zdroj.split('<script>').length !== 2) { console.log('✗ ve skriptu má být právě jeden <script>'); process.exit(1); }

const ZNACKY = [['"__QUENTINO_PLAN_URL__"', '__QTX_URL__']];
let kPrevodu = kod[1];
for (const [znacka, jmeno] of ZNACKY) {
  if (kPrevodu.split(znacka).length !== 2) { console.log(`✗ značka ${znacka} má být ve skriptu právě jednou`); process.exit(1); }
  kPrevodu = kPrevodu.split(znacka).join(jmeno);
}
const maly = await esbuild.transform(kPrevodu, { minify: true, target: 'es2015', charset: 'utf8' });
let vysledek = maly.code.trim();
for (const [znacka, jmeno] of ZNACKY) {
  if (vysledek.split(jmeno).length !== 2) { console.log(`✗ značka ${znacka} se při zmenšování ztratila nebo zdvojila`); process.exit(1); }
  vysledek = vysledek.split(jmeno).join(znacka);
}
for (const znacka of ['__QUENTINO_PLAN_TTL__', '__QUENTINO_PROMO_CSS__', '__QUENTINO_BADGE_CSS__']) {
  if (vysledek.split(znacka).length !== 2) { console.log(`✗ značka ${znacka} se při zmenšování ztratila nebo zdvojila`); process.exit(1); }
}
if (/<\/script/i.test(vysledek)) { console.log('✗ ve zmenšeném kódu je uzavírací značka bloku'); process.exit(1); }

const cely = `<script>${vysledek}</script>`;
fs.writeFileSync(CIL, [
  '/* Vyrobeno skriptem scripts/texty-min.mjs — neupravovat ručně. */',
  `export const MIN_OF = '${otisk}';`,
  `export const MIN = ${JSON.stringify(cely)};`,
  ''
].join('\n'));
console.log(`✓ zmenšeno: ${zdroj.length} → ${cely.length} znaků (${Math.round((1 - cely.length / zdroj.length) * 100)} % dolů)`);
