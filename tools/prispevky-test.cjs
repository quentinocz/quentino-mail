/**
 * Plánování příspěvků a střih videa na iPhonu.
 *
 * Patrik (1. 1. 2027): „dodělej kompletně plánování příspěvků na mobilu,
 * včetně možnosti tam fotit fotky a schvalovat, vše jako na PC". Projde se
 * celá cesta: návrh měsíce → texty → vyfocení → Mac dostane fotku → Mac
 * opraví text → telefon schválí → video s titulky → Mac dostane video.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/prispevky-test.cjs
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { telefon } = require('./telefon-host.cjs');
const DIST = process.env.PTDIST || path.join(__dirname, '../dist/ptdist/main');

let bad = 0;
const ok = (co, plati, pozn = '') => { if (!plati) bad++; console.log(`  ${plati ? '✓' : '✗'} ${co}${plati ? '' : `   ${typeof pozn === 'string' ? pozn : JSON.stringify(pozn)}`}`); };

/* ---------- Mac ---------- */
const macDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-'));
const norm = v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
class Db {
  constructor(s) { this.d = new DatabaseSync(s); this.h = 0; }
  exec(s) { this.d.exec(s); return this; }
  pragma() { return []; }
  prepare(s) { const st = this.d.prepare(s); const v = m => (...a) => st[m](...a.map(norm)); return { run: v('run'), get: v('get'), all: v('all') }; }
  transaction(f) { return (...a) => { const m = this.h++ === 0; if (m) this.d.exec('BEGIN'); try { const r = f(...a); if (m) this.d.exec('COMMIT'); return r; } catch (e) { if (m) this.d.exec('ROLLBACK'); throw e; } finally { this.h--; } }; }
}
const podstrc = (jmeno, exports) => { const id = require.resolve(jmeno); require.cache[id] = { id, filename: id, loaded: true, exports }; };
podstrc('better-sqlite3', Db);
let vyrez = null;
const obr = (w, h) => ({ isEmpty: () => false, getSize: () => ({ width: w, height: h }), toJPEG: () => Buffer.from('jpeg'), crop: r => { vyrez = r; return obr(r.width, r.height); } });
podstrc('electron', { app: { getPath: () => macDir, getName: () => 'x', getVersion: () => '8.10.0' }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, net: {}, shell: {},
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }), createFromBuffer: () => obr(1024, 1536) },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() } });
const M = m => require(path.join(DIST, `${m}.js`));
const mdb = M('db'); mdb.getDb(); mdb.setSetting('deviceId', 'mac-0001');
const mig = M('instagram/index'); const mstore = M('instagram/store'); const { srovnejMedia } = M('instagram/mediaSdileni');

const S = fs.mkdtempSync(path.join(os.tmpdir(), 'sdilena-'));
/** Totéž, co dělá `syncIgPosts` na Macu */
const macSync = () => {
  const f = path.join(S, 'igposts.json');
  let cizi = []; try { cizi = JSON.parse(fs.readFileSync(f, 'utf8')).posts; } catch { /* poprvé */ }
  const n = mstore.applyPostsShare(cizi);
  fs.writeFileSync(f, JSON.stringify({ posts: mstore.postsForShare() }));
  return { n, media: srovnejMedia(S) };
};
const chvili = () => new Promise(r => setTimeout(r, 30));

(async () => {
  /* ---------- telefon ---------- */
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x05, 0x46, 0x04, 0x38, 3]), Buffer.alloc(40)]);
  const volani = []; const vykreslene = []; let foceni = 0; let stop = 1;
  const nahrady = {
    aiProud: (_m, _s, zpravy) => {
      volani.push(['proud', zpravy.length]);
      const posts = JSON.stringify({ posts: Array.from({ length: 6 }, (_, i) => ({ kind: i % 2 ? 'lezak' : 'bestseller', title: `Téma ${i + 1}`, text: `Text příspěvku ${i + 1}.`, idea: 'Detail kravaty na dřevě', code: 'KR-1', tags: ['#kravaty'] })) });
      /* Poprvé se odpověď usekne uprostřed — telefon si řekne o zbytek */
      if (stop-- > 0) return { text: posts.slice(0, 400), stop: 'max_tokens' };
      return { text: zpravy.length > 1 ? posts.slice(400) : posts, stop: 'end_turn' };
    },
    ai: () => JSON.stringify({ posts: [{ kind: 'sezona', title: 'Ples', text: 'Plesová sezóna.', idea: 'Motýlek', code: '', tags: [] }] }),
    aiVytvor: body => { volani.push(['vytvor', body]); return { content: [{ type: 'text', text: '{"CS":["Český text","Druhá varianta"],"DE":["Deutscher Text"],"EN":["English"],"PL":["Polski"]}' }], usage: {} }; },
    fotkyVyber: odkud => { const f = path.join(t.datadir, 'ig-media', `foto-${++foceni}.jpg`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat([jpeg, Buffer.from(`${odkud}${foceni}`)])); return [f]; },
    videoPopis: soubor => ({ soubor, delka: 10, sirka: 1080, vyska: 1920, zvuk: true, prehratelne: true }),
    videoVykresli: (plan, cil) => { vykreslene.push(plan); fs.mkdirSync(path.dirname(cil), { recursive: true }); fs.writeFileSync(cil, `video ${plan.delka}`); },
    videoStop: () => true, pisma: () => ['Georgia', 'Helvetica Neue'],
    videoUloz: soubory => soubory[0].nazev, obrazUprav: () => true
  };
  const t = telefon({ slozka: S, nahrady });
  t.db.prepare("INSERT INTO settings(key,value) VALUES('syncEnabled','1') ON CONFLICT(key) DO UPDATE SET value='1'").run();
  const V = (k, ...a) => t.volej(k, ...a);
  await V('jadro:priprav');
  t.db.exec("INSERT INTO products (code, title_cz) VALUES ('KR-1', 'Hedvábná kravata')");

  console.log('\nplán na telefonu');
  await V('ig:savePlanSetup', { count: 6, days: [1, 3, 5], hour: 17, mixBest: 50, note: 'plesy' });
  const navrh = await V('ig:planPropose');
  ok('návrh měsíce vznikne i z odpovědi dopsané nadvakrát', navrh.length === 6 && navrh[5].title === 'Téma 6' && navrh.every(n => n.day && n.hour === 17), navrh);
  ok('a ukazuje se, jak přibývá', t.udalosti.filter(([k]) => k === 'ig:planStep').length >= 2);
  ok('zařadí se do plánu', await V('ig:planAccept', navrh) === 6);
  let posty = await V('ig:drafts');
  ok('jsou vidět i bez textů a podle termínu', posty.length === 6 && posty[0].planAt <= posty[5].planAt && posty[0].planTitle === 'Téma 1', posty.length);
  const trhy = (await V('ig:drafts'))[0];
  ok('chybějící texty doplní jedním klepnutím', (await V('ig:doplnTexty', [trhy.id])).hotovo === 1);
  const id = trhy.id;
  let p = await V('ig:post', id);
  ok('každý trh má svůj text, čeština i varianty', p.captions.find(c => c.lang === 'CS')?.variants.length === 2 && p.captions.length >= 2, p.captions);
  const jeden = await V('ig:acceptOne', await V('ig:proposeOne', 'na ples'));
  ok('jeden příspěvek podle přání', (await V('ig:post', jeden)).planTitle === 'Ples');
  ok('volné termíny obsazené dny přeskočí', (await V('ig:volneTerminy', 2)).every(x => !posty.some(q => q.planAt.slice(0, 10) === x.slice(0, 10))));
  const [a1, a2] = posty.slice(1, 3);
  await V('ig:planSwap', a1.id, a2.id);
  ok('dva termíny se prohodí', (await V('ig:post', a1.id)).planAt === a2.planAt);

  console.log('\nfocení a schválení');
  ok('bez fotky schválit nejde', /Bez fotky/.test(await V('ig:approve', id, true).catch(e => e.message)));
  const [f1] = await V('ig:vyfot', 'fotak'); const [f2] = await V('ig:vyfot', 'knihovna');
  p = await V('ig:updateDraft', id, { files: [f1, f2] });
  ok('vyfocené je u příspěvku, i s rozměry', p.media.length === 2 && p.media[0].width === 1080 && p.media[0].height === 1350, p.media);
  p = await V('ig:updateDraft', id, { files: [f2, f1] });
  ok('pořadí jde změnit', p.media[0].path === f2);
  await V('ig:approve', id, true);
  ok('schváleno', (await V('ig:post', id)).approved === true);

  console.log('\nMac a telefon mají totéž');
  await V('jadro:sync'); let r = macSync();
  const naMacu = () => mig.listDrafts().find(q => q.shareId === p.shareId);
  let m = naMacu();
  ok('Mac má příspěvek i s fotkami', r.media === 1 && m?.media.length === 2 && m.media.every(x => fs.existsSync(x.path)) && fs.readFileSync(m.media[0].path).equals(fs.readFileSync(f2)), { r, m: m?.media });
  ok('a schválený', m.approved === true);
  await chvili(); macSync(); const pred = fs.readdirSync(path.join(S, 'igposts/media')).length;
  await V('jadro:sync'); macSync(); await V('jadro:sync');
  ok('fotky se neposílají dokola', pred === 2 && fs.readdirSync(path.join(S, 'igposts/media')).length === 2 && (await V('ig:post', id)).media[0].path === f2);
  await chvili();
  mig.editCaption(m.captions.find(c => c.lang === 'CS').id, 'Opraveno na Macu'); macSync(); await V('jadro:sync');
  p = await V('ig:post', id);
  ok('oprava textu z Macu dorazí a schválení padne', p.captions.find(c => c.lang === 'CS').text === 'Opraveno na Macu' && !p.approved && p.media.length === 2, p);
  await chvili();
  await V('ig:editCaption', p.captions.find(c => c.lang === 'CS').id, 'Opraveno v telefonu'); await V('jadro:sync'); macSync();
  ok('i opačně, třebaže schválený není', naMacu().captions.find(c => c.lang === 'CS').text === 'Opraveno v telefonu');
  await chvili();
  const zMacu = path.join(macDir, 'z-macu.jpg'); fs.writeFileSync(zMacu, Buffer.concat([jpeg, Buffer.from('mac')]));
  mig.updateDraft(naMacu().id, { files: [zMacu] }); macSync(); await V('jadro:sync');
  p = await V('ig:post', id);
  ok('fotka z Macu nahradí tu z telefonu', p.media.length === 1 && fs.readFileSync(p.media[0].path).equals(fs.readFileSync(zMacu)) && p.media[0].path.startsWith(t.datadir), p.media);
  await chvili();
  mig.updateDraft(naMacu().id, { files: [] }); macSync(); await V('jadro:sync');
  ok('smazaná fotka zmizí i v telefonu', (await V('ig:post', id)).media.length === 0);

  console.log('\nnaplánované v telefonu vydá Mac');
  {
    const { srovnejVydani } = M('instagram/vydani');
    const ulohy = () => mdb.getDb().prepare("SELECT j.scheduled_at AS kdy, j.state FROM ig_jobs j JOIN ig_captions c ON c.id = j.caption_id JOIN ig_posts q ON q.id = c.post_id WHERE q.share_id = ? AND j.state = 'scheduled'").all(p.shareId);
    mdb.getDb().prepare("INSERT INTO ig_accounts (ig_user_id, username, lang, token_enc) VALUES ('1','q','CS','x')").run();
    await chvili();
    const [f3] = await V('ig:vyfot', 'fotak'); await V('ig:updateDraft', id, { files: [f3] });
    const zitra = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
    ok('neschválené naplánovat nejde', /schval/.test(await V('ig:naplanuj', id, `${zitra} 18:00`, 'ig').catch(e => e.message)));
    await V('ig:approve', id, true);
    await V('ig:naplanuj', id, `${zitra} 18:00`, 'ig'); await V('jadro:sync'); macSync();
    const t0 = Date.now();
    srovnejVydani(S, t0);
    ok('Mac se přihlásí, ale ještě počká', ulohy().length === 0 && (await V('ig:post', id)).vydani?.kdo !== undefined, await V('ig:post', id));
    srovnejVydani(S, t0 + 60e3); ok('ani po minutě nic', ulohy().length === 0);
    srovnejVydani(S, t0 + 5 * 60e3);
    ok('pak ho zařadí na správný čas a telefon to ví', ulohy().length === 1 && ulohy()[0].kdy === new Date(`${zitra}T18:00`).toISOString() && (await V('ig:post', id)).vydani.zarazeno === true, ulohy());
    srovnejVydani(S, t0 + 6 * 60e3); ok('jen jednou', ulohy().length === 1);
    await chvili(); await V('ig:planMove', id, `${zitra} 20:00`); await V('jadro:sync'); macSync();
    srovnejVydani(S, t0 + 7 * 60e3); srovnejVydani(S, t0 + 12 * 60e3);
    ok('posunutý termín se posune i ve frontě', ulohy().length === 1 && ulohy()[0].kdy === new Date(`${zitra}T20:00`).toISOString(), ulohy());
    await chvili(); const cs = (await V('ig:post', id)).captions.find(c => c.lang === 'CS'); await V('ig:editCaption', cs.id, 'Ještě jinak'); await V('jadro:sync'); macSync(); srovnejVydani(S, t0 + 13 * 60e3);
    ok('změna textu shodí schválení a z fronty zmizí', ulohy().length === 0);
    await chvili(); await V('ig:approve', id, true); await V('jadro:sync'); macSync();
    fs.writeFileSync(path.join(S, 'igposts/vydani/mac-9999.json'), JSON.stringify({ [p.shareId]: { at: `${zitra} 20:00`, od: new Date(t0).toISOString(), kdo: 'Druhý Mac' } }));
    srovnejVydani(S, t0 + 14 * 60e3); srovnejVydani(S, t0 + 20 * 60e3);
    ok('když se přihlásil jiný Mac, tenhle nevydá', ulohy().length === 0);
    fs.rmSync(path.join(S, 'igposts/vydani/mac-9999.json'));
    await chvili(); await V('ig:naplanuj', id, ''); await V('jadro:sync'); macSync(); srovnejVydani(S, t0 + 30 * 60e3);
    ok('zrušené naplánování zmizí', ulohy().length === 0 && !(await V('ig:post', id)).vydat);
    mstore.updateCaption(naMacu().captions.find(c => c.lang === 'CS').id, { status: 'published' }); await chvili(); mstore.touchPost(naMacu()?.id ?? mdb.getDb().prepare('SELECT id FROM ig_posts WHERE share_id = ?').get(p.shareId).id);
    macSync(); await V('jadro:sync');
    ok('co vyšlo na Macu, telefon už nenabízí', !(await V('ig:drafts')).some(q => q.id === id));
  }

  console.log('\nvideo s titulky');
  const vid = await V('ig:videoNew');
  const pr = await V('ig:video', vid);
  const klip = (i, od, doo, prechod) => ({ id: `k${i}`, soubor: path.join(t.datadir, `klip${i}.mov`), zdrojDelka: 10, od, do: doo, prechod, prechodDelka: 0.5 });
  await V('ig:videoSave', { ...pr, klipy: [klip(1, 1, 4, 'zadny'), klip(2, 0, 3, 'prolinacka')], titulky: [{ id: 't1', od: 0.5, do: 2, styl: 'klasik', pozice: 'dole', texty: { CS: 'Ahoj' } }] });
  nahrady.ai = () => '{"texty":["Hallo"]}';
  const prelozeny = await V('ig:videoTranslate', vid, ['DE']);
  ok('titulky se přeloží', prelozeny.titulky[0].texty.DE === 'Hallo');
  const hotovy = await V('ig:videoRender', vid, 'DE', [{ id: 't1', png: Buffer.from('png').toString('base64') }]);
  const plan = vykreslene[0];
  ok('telefon dostane stejný plán jako ffmpeg', Math.abs(plan.delka - 5.5) < 1e-6 && plan.klipy[1].start === 2.5 && plan.prechody[1].xfade === 'fade' && plan.sirka === 1080 && plan.overlays[0].do === 2, plan);
  ok('titulky jsou průhledné obrázky a po vykreslení se uklidí', !fs.existsSync(plan.overlays[0].soubor));
  ok('hotové video je u příspěvku pro svůj trh', hotovy.hotovo.DE && (await V('ig:post', vid)).videoLangs.join() === 'DE');
  await V('ig:videoFeed', vid, false);
  await V('jadro:sync'); macSync();
  const v2 = mig.listDrafts().find(q => q.planTitle === 'Video s titulky');
  ok('Mac dostane video i volbu „jen v reelech"', v2?.videoLangs.join() === 'DE' && v2.reelFeed === false && fs.readFileSync(mstore.postMedia(v2.id, 'DE')[0].path, 'utf8') === 'video 5.5', v2);
  await V('ig:videoSave', { ...hotovy, format: 'webm-vp9' });
  ok('WebM telefon poctivě odmítne', /jen Mac/.test(await V('ig:videoRender', vid, 'DE', []).catch(e => e.message)));
  ok('hotové video se nabídne k uložení pod srozumitelným jménem', await V('ig:videoExport', vid, 'DE') === 'Video-s-titulky-DE.mp4');
  ok('písma ze systému', (await V('ig:fonts')).some(f => f.nazev === 'Georgia'));
  ok('adresa videa pro přehrávač', /^quentino:\/\/soubor\/\?p=/.test(await V('ig:videoUrl', '/a b/č.mov')));

  console.log('\núklid');
  mig.hromadne([v2.id], 'smazat');
  for (const j of fs.readdirSync(path.join(S, 'igposts/media'))) fs.utimesSync(path.join(S, 'igposts/media', j), new Date(Date.now() - 9 * 86400e3), new Date(Date.now() - 9 * 86400e3));
  macSync();
  ok('média smazaných příspěvků ze složky zmizí', fs.readdirSync(path.join(S, 'igposts/media')).length === 0, fs.readdirSync(path.join(S, 'igposts/media')));
  await V('jadro:sync');
  ok('a smazaný příspěvek i z telefonu', !(await V('ig:drafts')).some(q => q.id === vid));

  {
    const d = path.join(t.datadir, 'ig-media'); const stary = new Date(Date.now() - 60 * 86400e3);
    const novy = await V('ig:videoNew'); const pr2 = await V('ig:video', novy);
    for (const j of ['stare.mov', 'pouzite.mov', 'logo.jpg', 'nove.mov']) { fs.writeFileSync(path.join(d, j), 'x'); if (j !== 'nove.mov') fs.utimesSync(path.join(d, j), stary, stary); }
    await V('ig:videoSave', { ...pr2, klipy: [{ id: 'a', soubor: path.join(d, 'pouzite.mov'), zdrojDelka: 3, od: 0, do: 3, prechod: 'zadny', prechodDelka: 0 }] });
    t.db.prepare("DELETE FROM settings WHERE key = 'uklidVidea'").run();
    await V('jadro:uklid');
    ok('stará nepoužitá videa se z telefonu uklidí, ostatní zůstanou', ['stare.mov', 'pouzite.mov', 'logo.jpg', 'nove.mov'].map(j => fs.existsSync(path.join(d, j))).join() === 'false,true,true,true');
  }

  {
    const g = M('instagram/galerie'); const src = path.join(macDir, 'logo-leto.png'); fs.writeFileSync(src, 'PNGDATA');
    const pisen = path.join(macDir, 'pisen.mp3'); fs.writeFileSync(pisen, 'MP3'); const staraZ = path.join(macDir, 'outro.mp4'); fs.writeFileSync(staraZ, 'VID');
    M('db').setSetting('igVideoZnelky', JSON.stringify([{ id: 'z-1', nazev: 'Odkaz', soubor: staraZ, delka: 2.5, kam: 'konec' }, { id: 'z-2', nazev: 'Ztracená', soubor: '/neni.mp4', delka: 1 }]));
    ok('znělky ze starší verze zůstanou', mig.znelky().length === 1 && mig.znelky()[0].nazev === 'Odkaz' && mig.znelky()[0].kam === 'konec', mig.znelky());
    const logo = g.pridejDoGalerie('nalepka', src); g.pridejDoGalerie('hudba', pisen, { delka: 90 });
    fs.unlinkSync(src);
    g.srovnejGalerii(S); await V('jadro:sync');
    const tg = await V('ig:galerie');
    ok('galerie z Macu je v telefonu', tg.map(x => x.druh).sort().join() === 'hudba,nalepka,video' && tg.every(x => fs.readFileSync(x.soubor).length > 2), tg);
    ok('obrázek se dá nakreslit', await V('ig:galerieObrazek', logo.id) === `data:image/png;base64,${Buffer.from('PNGDATA').toString('base64')}`);
    ok('závěrečné video je i mezi znělkami telefonu', (await V('ig:stings'))[0]?.nazev === 'Odkaz');
    await new Promise(r => setTimeout(r, 5));
    await V('ig:galerieUprav', logo.id, { nazev: 'Léto' }); await V('jadro:sync'); g.srovnejGalerii(S);
    ok('přejmenování z telefonu dojde na Mac', g.galerie('nalepka')[0].nazev === 'Léto');
    await new Promise(r => setTimeout(r, 5));
    g.upravGalerii(logo.id, { smazano: true }); g.srovnejGalerii(S); await V('jadro:sync'); g.srovnejGalerii(S);
    ok('smazané zmizí všude a nevrátí se', !(await V('ig:galerie')).some(x => x.id === logo.id) && !g.galerie('nalepka').length && !fs.existsSync(path.join(S, 'igposts/galerie', `${logo.id}.png`)));
    ok('ale rozdělané video ho pořád nakreslí', (await V('ig:galerieObrazek', logo.id)).length > 30);
  }

  await M('instagram/obraz').ulozObrazek(Buffer.from('x'), path.join(macDir, 'o.jpg'), 1280 / 1024);
  ok('obrázek od modelu se na 4:5 ořízne ze středu', JSON.stringify(vyrez) === '{"x":0,"y":128,"width":1024,"height":1280}', vyrez);

  console.log(bad ? `\n${bad} věcí nesedí` : '\npříspěvky na telefonu sedí');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
