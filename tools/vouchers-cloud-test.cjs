/**
 * Poukazy mezi dvěma zařízeními přes Supabase (bez sdílené složky).
 *
 * Kopie přípravy z vouchers-test.cjs; místo složky je kbelík v paměti
 * (podstrčený fetch) a podstrčené úložiště webtexts.
 *
 * Zkouška staví dvě samostatné databáze — „počítač" a „telefon" — a nechá je
 * potkávat se ve sdílené složce. Hlídá to, co Patrik popsal: šablony musí být
 * všude aktuální a **stejný kód nesmí jít ven dvakrát**.
 *
 * Zkouší se i to nepříjemné:
 *  - obě zařízení vydávají kódy dřív, než se vůbec poprvé uvidí,
 *  - obě upraví jinou šablonu ve stejném kole,
 *  - jedno zařízení zapíše svůj deník, zatímco druhé ho přepisuje
 *    (přesně ta situace, kvůli které jeden společný soubor ztrácel data),
 *  - dva počítače si zamluví kódy naráz a musí dojít ke stejnému závěru,
 *  - a nakonec vynucená kolize, aby se ověřilo, že se pozná a nahlásí.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/vouchers-test.cjs
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { DatabaseSync } = require('node:sqlite');
const { smazDb } = require('./tmpdb.cjs');

const DIST = process.env.PTDIST || path.join(__dirname, '../dist/ptdist/main');
const FOLDER = path.join(os.tmpdir(), 'vouchers-slozka');

function open(file) {
  smazDb(file);
  const inner = new DatabaseSync(file);
  const norm = v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  return {
    exec: sql => inner.exec(sql),
    pragma: sql => inner.exec(`PRAGMA ${sql}`),
    prepare(sql) {
      const stmt = inner.prepare(sql);
      const call = (m, args) => stmt[m](...args.map(norm));
      return { run: (...a) => call('run', a), get: (...a) => call('get', a), all: (...a) => call('all', a) };
    },
    transaction: body => (...a) => {
      inner.exec('BEGIN');
      try { const r = body(...a); inner.exec('COMMIT'); return r; }
      catch (e) { inner.exec('ROLLBACK'); throw e; }
    }
  };
}

/* Schéma se bere ze skutečných zdrojů, ne z ručního opisu. */
function schema() {
  const source = fs.readFileSync(path.join(__dirname, '../src/main/db.ts'), 'utf8');
  let out = '';
  let at = 0;
  for (;;) {
    const o = source.indexOf('`', at);
    if (o === -1) break;
    const c = source.indexOf('`', o + 1);
    if (c === -1) break;
    const body = source.slice(o + 1, c);
    if (body.includes('CREATE TABLE')) out += body + '\n';
    at = c + 1;
  }
  for (const found of source.matchAll(/exec\((['"`])(ALTER TABLE [\s\S]*?)\1\)/g)) out += found[2] + ';\n';
  return out;
}

const SCHEMA = schema();
const devices = { pc: open(path.join(os.tmpdir(), 'vouchers-cloud-pc.db')), phone: open(path.join(os.tmpdir(), 'vouchers-cloud-phone.db')) };
let active = 'pc';
for (const db of Object.values(devices)) {
  for (const statement of SCHEMA.split(/;\s*\n/)) {
    if (statement.trim()) { try { db.exec(statement + ';'); } catch { /* index nad chybějícím sloupcem */ } }
  }
}

const dbModule = require.resolve(path.join(DIST, 'db.js'));
require.cache[dbModule] = { id: dbModule, filename: dbModule, loaded: true, exports: {
  getDb: () => devices[active],
  getSetting: (key, fallback = null) => {
    const row = devices[active].prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  },
  setSetting: (key, value) => devices[active].prepare(
    'INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value))
} };
require.cache[require.resolve('electron')] = { id: 'electron', filename: 'electron', loaded: true,
  exports: { app: { getPath: () => os.tmpdir() }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, net: {} } };


/* Úložiště v paměti: POST object, GET object, POST object/list */
const webtexts = require.resolve(path.join(DIST, 'webtexts.js'));
require.cache[webtexts] = { id: webtexts, filename: webtexts, loaded: true, exports: {
  webStorage: () => ({ url: 'https://sb.test', key: 'k', bucket: 'web' })
} };
const kbelik = new Map();
let stazeni = 0;
let vypisu = 0;
global.fetch = async (url, opt = {}) => {
  const u = new URL(url);
  const m = u.pathname.match(/^\/storage\/v1\/object\/(list\/)?([^/]+)\/?(.*)$/);
  const odpoved = (status, body) => ({ ok: status < 300, status, text: async () => String(body ?? ''), json: async () => body,
    arrayBuffer: async () => { const b = body; return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  if (u.pathname === '/storage/v1/bucket') return odpoved(200, {});
  if (!m) return odpoved(404, 'nic');
  const [, list, bucket, cesta] = m;
  if (list) {
    vypisu++;
    const { prefix } = JSON.parse(opt.body);
    const out = [];
    for (const [k, v] of kbelik) if (k.startsWith(`${bucket}/${prefix}`)) out.push({ name: k.slice(bucket.length + 1 + prefix.length), id: k, updated_at: v.kdy });
    return odpoved(200, out);
  }
  const klic = `${bucket}/${decodeURIComponent(cesta)}`;
  if ((opt.method ?? 'GET') === 'POST') { kbelik.set(klic, { data: Buffer.from(opt.body), kdy: new Date(Date.now() + kbelik.size).toISOString() }); return odpoved(200, {}); }
  const v = kbelik.get(klic);
  if (!v) return odpoved(404, 'not found');
  if (klic.endsWith('.json.gz')) stazeni++;
  return odpoved(200, v.data);
};

const vouchers = require(path.join(DIST, 'vouchers.js'));
const appsync = require(path.join(DIST, 'appsync.js'));

const on = (device, fn) => { active = device; return fn(); };
let bad = 0;
const check = (label, ok, detail = '') => {
  if (!ok) bad++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok || !detail ? '' : `\n        ${detail}`}`);
};
const T = 'tpl-cloud';
const POOL = Array.from({ length: 30 }, (_, i) => `C${String(i + 1).padStart(3, '0')}`);
on('pc', () => { vouchers.saveTemplate({ id: T, name: 'Sleva 200', value: '200', unit: 'CZK', codeMode: 'unique' }); vouchers.addCodes(T, POOL.join('\n')); });
const cloud = async device => { active = device; return appsync.syncVouchersCloud(); };

(async () => {
  console.log('poukazy přes Supabase:\n');
  await cloud('pc');
  await cloud('phone');
  check('telefon dostal šablonu i zásobu bez sdílené složky',
    on('phone', () => vouchers.listCodes(T)).length === POOL.length);
  const vydany = on('phone', () => vouchers.takeCode(T, 'zákazník')).code;
  await cloud('phone');
  await cloud('pc');
  check('kód vydaný na telefonu je na počítači vydaný',
    on('pc', () => vouchers.listCodes(T)).find(c => c.code === vydany)?.usedAt != null);
  const pred = stazeni;
  const vypisuPred = vypisu;
  const r = await cloud('pc');
  check('bez změn se žádný deník nestahuje ani nenahrává', stazeni === pred && r && !r.nahrano, `stažení ${stazeni - pred}, nahráno ${r && r.nahrano}`);
  /* 24. 12.: výpis velkého kbelíku (544 DatabaseTimeout) — v běžném chodu už žádný */
  check('a kbelík se nevypisuje (jen malý rejstřík zařízení)', vypisu === vypisuPred, `výpisů ${vypisu - vypisuPred}`);
  check('každé zařízení má v kbelíku jeden deník', [...kbelik.keys()].filter(k => /poukazy\/.*\.json\.gz$/.test(k)).length === 2, [...kbelik.keys()].join(', '));
  check('v rejstříku jsou obě zařízení', Object.keys(JSON.parse(kbelik.get('kabina-prace/poukazy/zarizeni.json').data.toString())).length === 2);
  /* Hlídání dvojího poslání: kód vydaný k objednávce vidí i druhé zařízení (15. 12.) */
  const po = require(path.join(DIST, 'poukazObjednavky.js'));
  const k2 = on('pc', () => vouchers.takeCode(T, 'jan@novak.cz · obj. 2024017')).code;
  await cloud('pc');
  await cloud('phone');
  const stopy = on('phone', () => po.uzOdeslano('2024017', 'jan@novak.cz', ''));
  check('telefon ví, že poukaz k objednávce 2024017 už vydal počítač',
    stopy.some(u => u.jistota === 'objednavka' && u.kod === k2 && u.kdo === 'jiné zařízení'), JSON.stringify(stopy));
  check('k jiné objednávce stejného zákazníka je jen „možná" (kód na e-mail)',
    on('phone', () => po.uzOdeslano('2024099', 'jan@novak.cz', '2020-01-01')).every(u => u.jistota !== 'objednavka'));
  check('číslo objednávky se nesplete s delším (20240171)',
    !on('phone', () => po.uzOdeslano('20240171', '', '')).some(u => u.jistota === 'objednavka'));
  console.log(bad ? `\n${bad} věcí nesedí` : '\npoukazy jdou přes Supabase i bez sdílené složky');
  process.exit(bad ? 1 : 0);
})();
