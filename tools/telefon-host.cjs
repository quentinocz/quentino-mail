/**
 * Napodobenina iPhonu pro zkoušky společného jádra.
 *
 * Jádro běží v prázdném prostoru `vm` — bez `require`, `Buffer`, `fetch`
 * a časovačů, stejně jako v JavaScriptCore. Co mu na telefonu dává Swift
 * (Jadro.swift), dělá tady Node. Databáze má schéma telefonu, vytažené
 * přímo ze `Schema.swift`.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const KOREN = path.join(__dirname, '..');
const JADRO = path.join(os.tmpdir(), `jadro-${process.pid}.js`);
let kod = null;
function sestav() {
  if (kod) return kod;
  execFileSync(process.execPath, [path.join(KOREN, 'scripts/telefon-bundle.mjs'), JADRO]);
  kod = fs.readFileSync(JADRO, 'utf8');
  fs.unlinkSync(JADRO);
  return kod;
}

function schemaTelefonu() {
  const s = fs.readFileSync(path.join(KOREN, 'ios/QuentinoApp/Services/Schema.swift'), 'utf8');
  const sql = s.match(/static let sql = """\n([\s\S]*?)\n\s*"""/)[1];
  const migrace = [...s.slice(s.indexOf('static let migrations')).matchAll(/^\s*"((?:[^"\\]|\\.)*)",?$/gm)].map(m => m[1]);
  return { sql, migrace };
}

function telefon({ slozka = '', nahrady = {}, id = 'telefon-0001', data } = {}) {
  const db = new DatabaseSync(':memory:');
  const { sql, migrace } = schemaTelefonu();
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(sql);
  for (const m of migrace) { try { db.exec(m); } catch { /* sloupec už je */ } }
  const klicenka = new Map();
  const udalosti = [];
  const okna = [];
  const datadir = data ?? fs.mkdtempSync(path.join(os.tmpdir(), 'telefon-'));
  const cekaji = new Map();
  let citac = 0;

  const obal = fn => { try { return JSON.stringify({ data: fn() ?? null }); } catch (e) { return JSON.stringify({ chyba: String(e.message) }); } };
  const b64 = b => Buffer.from(b).toString('base64');
  const z64 = s => Buffer.from(s ?? '', 'base64');
  const host = {
    sqlAll: (q, p) => obal(() => db.prepare(q).all(...JSON.parse(p))),
    sqlRun: (q, p) => obal(() => { const r = db.prepare(q).run(...JSON.parse(p)); return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) }; }),
    sqlExec: q => { try { db.exec(q); return true; } catch { return false; } },
    tajneCti: k => klicenka.get(k) ?? '',
    tajneUloz: (k, v) => { if (v) klicenka.set(k, v); else klicenka.delete(k); },
    tajneKlice: () => JSON.stringify([...klicenka.keys()]),
    soubor: (akce, p, d) => obal(() => {
      switch (akce) {
        case 'je': return fs.existsSync(p);
        case 'cti': return b64(fs.readFileSync(p));
        case 'pis': fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, z64(d)); return true;
        case 'slozka': fs.mkdirSync(p, { recursive: true }); return true;
        case 'vypis': return fs.readdirSync(p);
        case 'smaz': fs.rmSync(p, { recursive: true }); return true;
        case 'presun': fs.renameSync(p, d); return true;
        case 'kopie': fs.copyFileSync(p, d); return true;
        case 'stav': { const s = fs.statSync(p); return { velikost: s.size, zmeneno: s.mtimeMs, slozka: s.isDirectory() }; }
      }
      throw new Error(`Neznámá akce ${akce}`);
    }),
    slozka: () => slozka,
    sifra: (akce, vstup) => obal(() => {
      const v = JSON.parse(vstup);
      if (akce === 'otisk') return b64((v.klic ? crypto.createHmac(v.alg, z64(v.klic)) : crypto.createHash(v.alg)).update(z64(v.data)).digest());
      // Stejně jako Swift: klíč přijde v PKCS#1
      if (akce === 'podpis') return b64(crypto.createSign('RSA-SHA256').update(z64(v.data)).sign({ key: z64(v.klic), format: 'der', type: 'pkcs1' }));
      if (akce === 'nahoda') return b64(crypto.randomBytes(v.n));
      if (akce === 'scrypt') return b64(crypto.scryptSync(v.heslo, z64(v.sul), v.delka));
      if (akce === 'zamkni') { const c = crypto.createCipheriv('aes-256-gcm', z64(v.klic), z64(v.iv)); const d = Buffer.concat([c.update(z64(v.data)), c.final()]); return { data: b64(d), znacka: b64(c.getAuthTag()) }; }
      const c = crypto.createDecipheriv('aes-256-gcm', z64(v.klic), z64(v.iv)); c.setAuthTag(z64(v.znacka));
      return { data: b64(Buffer.concat([c.update(z64(v.data)), c.final()])) };
    }),
    zarizeni: () => JSON.stringify({ id, nazev: 'iPhone', data: datadir, docasne: os.tmpdir(), verze: '8.8.0' }),
    udalost: (k, d) => udalosti.push([k, JSON.parse(d)]),
    zapis: t => { if (process.env.JADRO_VYPIS) console.log('    [jádro]', t); },
    casovac: (n, ms) => { setTimeout(() => prostor.__casovac(n), Math.min(ms, 20)); },
    volej: (n, co, args) => {
      Promise.resolve().then(() => {
        const fn = nahrady[co];
        if (!fn) throw new Error(`Zkouška neumí ${co}`);
        return fn(...JSON.parse(args), { okno: (...a) => prostor.__okno(...a) });
      }).then(d => prostor.__hotovo(n, JSON.stringify({ data: d ?? null })), e => prostor.__hotovo(n, JSON.stringify({ chyba: e.message })));
    },
    vysledek: (n, json) => { const c = cekaji.get(n); cekaji.delete(n); const v = JSON.parse(json); if (v.chyba !== undefined) c.ne(new Error(v.chyba)); else c.ok(v.data); }
  };
  const prostor = vm.createContext({ host });
  vm.runInContext(sestav(), prostor, { filename: 'jadro.js' });
  const volej = (kanal, ...args) => new Promise((ok, ne) => { const n = ++citac; cekaji.set(n, { ok, ne }); prostor.__zavolej(n, kanal, JSON.stringify(args)); });
  return { db, klicenka, udalosti, okna, datadir, volej, kanaly: () => JSON.parse(prostor.__kanaly()) };
}

module.exports = { telefon, sestav };
