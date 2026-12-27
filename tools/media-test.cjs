/**
 * Zkouška konvertoru médií — bez ffmpegu a bez plátna.
 *
 * Samotný převod dělá Chromium v okně aplikace a ten se odsud vyzkoušet
 * nedá. Zkouší se proto to, co rozhoduje o výsledku a co se okem nepozná:
 *
 *  1. **parametry pro ffmpeg** — jeden překlep a video je bez zvuku nebo
 *     v liché výšce, kterou kodér odmítne,
 *  2. **čtení postupu** z jeho výpisu,
 *  3. **ukládání vedle originálu** — hlídaná složka běží na pozadí a nikdy
 *     nesmí přepsat, co už jednou vzniklo,
 *  4. **nastavení hlídané složky** — vlastní hodnoty u každé, výchozí tam,
 *     kde nic není.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function ok(label, value, note = '') {
  check(label + (value || !note ? '' : ` (${note})`), !!value, true);
}

const media = require(path.join(DIST, 'media.js'));
const { __test } = media;

console.log('\nkonvertor médií:\n');

/* ---------- ffmpeg ---------- */

{
  const setup = { ...__test.DEFAULTS };
  const args = __test.ffmpegArgs('/in/a.mov', '/out/a.webm', setup);
  const at = name => args.indexOf(name);

  ok('vstup i výstup jsou na svém místě',
    args[0] === '-y' && args[2] === '/in/a.mov' && args[args.length - 1] === '/out/a.webm', args.join(' '));
  check('VP9 je výchozí kodek', args[at('-c:v') + 1], 'libvpx-vp9');
  /*
   * `-crf` s `-b:v 0` je režim konstantní kvality: bitrate si ffmpeg zvolí
   * podle obsahu. Kdyby `-b:v 0` chybělo, chová se `-crf` jako strop a
   * výsledek je znatelně horší při stejné velikosti.
   */
  check('kvalita jede na konstantní kvalitu', args[at('-b:v') + 1], '0');
  ok('a běží na víc jádrech', at('-row-mt') > 0);
  /*
   * `scale=…:-2` dopočítá výšku a zaokrouhlí ji na sudé číslo. Liché
   * rozměry kodéry videa odmítají a převod spadne až po minutách práce.
   */
  ok('výška se dopočítá na sudé číslo', args[at('-vf') + 1].endsWith(':-2'), args[at('-vf') + 1]);
  ok('a šířka se nikdy nezvětšuje', args[at('-vf') + 1].includes('min(1280,iw)'));

  const bezZvuku = __test.ffmpegArgs('/in/a.mov', '/out/a.webm', { ...setup, videoAudio: 0 });
  ok('nula znamená bez zvuku', bezZvuku.includes('-an') && !bezZvuku.includes('libopus'));
  const seZvukem = __test.ffmpegArgs('/in/a.mov', '/out/a.webm', { ...setup, videoAudio: 128 });
  check('a jinak se zvuk překóduje', seZvukem[seZvukem.indexOf('-b:a') + 1], '128k');
  // Zachovat rozlišení znamená žádné škálování, ne škálování na nulu
  ok('nulová šířka nechá rozlišení být',
    !__test.ffmpegArgs('/in/a.mov', '/o.webm', { ...setup, videoWidth: 0 }).includes('-vf'));
  check('VP8 se dá zvolit',
    __test.ffmpegArgs('/i', '/o', { ...setup, videoCodec: 'vp8' })[at('-c:v') + 1], 'libvpx');
}

/* ---------- postup z výpisu ffmpegu ---------- */

check('délka videa se přečte', __test.secondsOf('Duration: 00:01:23.45, start:'), 83.45);
check('i aktuální čas', __test.secondsOf('time=00:00:41.72 bitrate='), 41.72);
check('bez času vyjde nula', __test.secondsOf('nic tu není'), 0);

/* ---------- které soubory se berou ---------- */

check('fotka je fotka', __test.kindOf('IMG_1234.JPG'), 'image');
check('video je video', __test.kindOf('klip.MOV'), 'video');
// Do konvertoru se dá přetáhnout cokoli; textový soubor se prostě přeskočí
check('ostatní se přeskočí', __test.kindOf('poznamky.txt'), 'other');

/* ---------- ukládání vedle originálu ---------- */

console.log('\nhlídaná složka:');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));
  const source = path.join(dir, 'motylek.jpg');
  fs.writeFileSync(source, 'původní fotka');

  const first = __test.writeBeside(source, 'web', new Uint8Array([1, 2, 3]));
  check('výsledek jde do podsložky vedle originálu',
    path.relative(dir, first.file), path.join('web', 'motylek.webp'));
  ok('podsložka se založí sama', fs.existsSync(path.join(dir, 'web')));
  ok('originál zůstane nedotčený', fs.readFileSync(source, 'utf8') === 'původní fotka');

  /*
   * Hlídaná složka běží na pozadí. Přepsat v ní bez ptaní něco, co už
   * jednou vzniklo — třeba ručně doladěný ořez — je způsob, jak tiše
   * přijít o práci.
   */
  const again = __test.writeBeside(source, 'web', new Uint8Array([9, 9, 9, 9, 9]));
  ok('podruhé se hotový soubor nepřepíše', again.skipped);
  check('a zůstane ten původní', fs.statSync(first.file).size, 3);

  fs.rmSync(dir, { recursive: true, force: true });
}

/* ---------- nastavení složky ---------- */

{
  const prazdna = __test.normalizeWatch({ path: '/foto' });
  ok('nová složka dostane identifikátor', prazdna.id.length > 10);
  check('a hlídá se hned', prazdna.enabled, true);
  check('podsložka má výchozí název', prazdna.subfolder, 'web');
  // Bez ořezu se jen převádí — to je platný stav, ne chybějící nastavení
  check('bez ořezu je ořez prázdný', prazdna.crop, null);
  check('kvalita se vezme z obecného nastavení', prazdna.quality, __test.DEFAULTS.quality);

  const vlastni = __test.normalizeWatch({
    path: '/foto', quality: 92, resize: 'exact', exactWidth: 1200, subfolder: '  ',
    crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 }
  });
  check('vlastní kvalita přebije obecnou', vlastni.quality, 92);
  check('i způsob zmenšení', [vlastni.resize, vlastni.exactWidth], ['exact', 1200]);
  // Prázdný název podsložky by uložil webp mezi originály
  check('prázdná podsložka se vrátí na výchozí', vlastni.subfolder, 'web');
  check('ořez se zachová', vlastni.crop, { x: 0.1, y: 0.2, w: 0.5, h: 0.5 });
  // Nesmysl v nastavení nesmí shodit hlídání celé složky
  check('nesmyslný způsob zmenšení se opraví',
    __test.normalizeWatch({ path: '/f', resize: 'nesmysl' }).resize, __test.DEFAULTS.resize);
}

/*
 * Kde začne výběr souboru (Patrik, 23. 12.: výběr se zasekl s beachballem).
 * Nikdy ne ve sdílené složce (iCloud s archivem pošty) — tam se výběr
 * načítal tak dlouho, až to vzdal.
 */
console.log('\nzačátek výběru souboru:');
(async () => {
  const { db } = require('./ptrans/harness.cjs');
  const nastav = (k, v) => db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
  const koren = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-pick-'));
  const sync = path.join(koren, 'sync');
  const fotky = path.join(koren, 'fotky');
  fs.mkdirSync(path.join(sync, 'archive'), { recursive: true });
  fs.mkdirSync(fotky);
  nastav('syncFolder', sync);
  /*
   * 26. 12. (Patrik: „otevírat picker globálně třeba na plochu"): výběr
   * začíná vždycky ve složce z nastavení, nic se nepamatuje — pamatování
   * vracelo výběr do pomalé složky a ten se pak zasekával.
   */
  nastav('mediaPickDir', path.join(sync, 'archive'));
  const plocha = require('electron').app.getPath('desktop');
  check('bez nastavení začne výběr na Ploše (stará paměť se ignoruje)', media.startDir(), plocha);
  nastav('vyberZacatek', 'vlastni');
  nastav('vyberZacatekCesta', fotky);
  check('vlastní složka z nastavení', media.startDir(), fotky);
  nastav('vyberZacatekCesta', path.join(koren, 'neni'));
  check('neexistující vlastní složka → Plocha', media.startDir(), plocha);
  nastav('vyberZacatek', 'vlastni');
  nastav('vyberZacatekCesta', fotky);
  nastav('mediaPickDir', '');

  /*
   * Pojistka všech dialogů (Patrik, 25. 12.: „rozbité tlačítko na nahrání
   * z PC" u bannerů — oprava u článků byla jen u jednoho tlačítka).
   */
  console.log('\npojistka dialogů v celé aplikaci:');
  const electron = require('electron');
  const volani = [];
  let vrat = { canceled: false, filePaths: [] };
  electron.dialog.showOpenDialog = async (...args) => { volani.push(['open', ...args]); return vrat; };
  electron.dialog.showSaveDialog = async (...args) => { volani.push(['save', ...args]); return { canceled: false, filePath: path.join(fotky, 'x.json') }; };
  electron.systemPreferences = { setUserDefault: () => {} };
  const dialogy = require(path.join(DIST, 'dialogy.js'));
  /*
   * Skutečný osascript se v testu nespouští nikdy (27. 12.). Na Macu by
   * jinak otevřel opravdové okno Finderu a odpověď by šla mimo atrapu
   * Electronu — test pak spadl na „undefined is not iterable". Atrapa se
   * chová jako stroj bez osascriptu (ENOENT → Electronův panel), tedy na
   * Macu stejně jako na Linuxu; samostatný proces se zkouší níž s vlastní
   * atrapou.
   */
  const bezOsascriptu = () => dialogy.__test.setSpoustec((argv, hotovo) => {
    const e = new Error('spawn /usr/bin/osascript ENOENT (v testu se nespouští)');
    e.code = 'ENOENT';
    setTimeout(() => hotovo(e, '', ''), 0);
    return { kill() {} };
  });
  bezOsascriptu();
  dialogy.pojistDialogy();
  dialogy.pojistDialogy();   // podruhé nic neobalí znovu
  nastav('mediaPickDir', fotky);
  const okno = { isDestroyed: () => false };
  await electron.dialog.showOpenDialog(okno, { properties: ['openFile'] });
  const [, w1, v1] = volani.at(-1);
  check('výběr bez výchozí složky začne v bezpečné', v1?.defaultPath ?? w1?.defaultPath, fotky);
  check(process.platform === 'darwin' ? 'na Macu bez přivěšení k oknu' : 'mimo Mac zůstane přivěšený k oknu',
    process.platform === 'darwin' ? volani.at(-1).length === 2 : w1 === okno, true);
  {
    const puvodni = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    await electron.dialog.showOpenDialog(okno, { properties: ['openFile'] });
    Object.defineProperty(process, 'platform', puvodni);
    const mac = volani.at(-1);
    check('na Macu se dialog k oknu nepřivěsí (list zahazoval odpověď)', [mac.length, mac[1]?.defaultPath], [2, fotky]);
  }
  await electron.dialog.showOpenDialog(null, { properties: ['openFile'], filters: [{ name: 'X', extensions: ['xml'] }] });
  const posledni = volani.at(-1);
  const volbyBezOkna = posledni[posledni.length - 1];
  check('  (null, volby) neztratí volby', [volbyBezOkna.filters?.[0]?.extensions, volbyBezOkna.defaultPath], [['xml'], fotky]);
  await electron.dialog.showSaveDialog(okno, { defaultPath: 'quentino-zaloha.json' });
  const ulozit = volani.at(-1);
  check('uložení s holým jménem → totéž jméno v bezpečné složce', ulozit[ulozit.length - 1].defaultPath, path.join(fotky, 'quentino-zaloha.json'));
  await electron.dialog.showSaveDialog({ defaultPath: path.join(sync, 'vlastni.json') });
  check('  celá cesta zůstane, jak je', volani.at(-1)[1].defaultPath, path.join(sync, 'vlastni.json'));

  const jinde = path.join(koren, 'jinde');
  fs.mkdirSync(jinde);
  fs.writeFileSync(path.join(jinde, 'kravata.JPG'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  vrat = { canceled: false, filePaths: [path.join(jinde, 'kravata.JPG')] };
  const vybrane = await dialogy.vyberSoubory({ accept: 'image/*,.json', nazev: 'Fotky' });
  const posl = volani.at(-1);
  check('výběr pro okno vrátí obsah, jméno a typ', vybrane.map(f => [f.name, f.type, f.data.length]), [['kravata.JPG', 'image/jpeg', 4]]);
  check('  filtr z accept (image/* + .json)', ['jpg', 'png', 'heic', 'json'].every(p => posl[posl.length - 1].filters[0].extensions.includes(p)), true);
  check('  a NEpamatuje si složku, odkud se vybíralo (začíná pořád stejně)', dialogy.startDir(), fotky);
  vrat = { canceled: false, filePaths: [path.join(sync, 'archive', 'a.json')] };
  await electron.dialog.showOpenDialog({ properties: ['openFile'] });
  check('  ani po výběru ze sdílené složky', dialogy.startDir(), fotky);
  const ulozene = dialogy.ulozVyberNastaveni({ zacatek: 'vlastni', cesta: jinde, rezim: 'samostatne' });
  check('nastavení výběru se uloží a řekne, kde výběr začne', [ulozene.zacatek, ulozene.slozka, ulozene.rezim], ['vlastni', jinde, 'samostatne']);
  dialogy.ulozVyberNastaveni({ cesta: fotky });
  vrat = { canceled: true, filePaths: [] };
  check('zrušený výběr → nic', (await dialogy.vyberSoubory({})).length, 0);
  check('accept s MIME typy', dialogy.priponyZAccept('application/json,image/svg+xml,video/*').filter(p => ['json', 'svg', 'mp4', 'mov'].includes(p)).sort(), ['json', 'mov', 'mp4', 'svg']);

  /*
   * Mac (26. 12.): výběr v samostatném procesu (osascript). Na Patrikově
   * Macu si systémový panel vzal klávesnici, ale neukázal se, a Electron pak
   * hlásil „reply was never sent". Tady se zkouší, že se volby převedou
   * správně, zrušení je zrušení, nové kliknutí starý výběr zavře a když
   * osascript nejde, jede se postaru přes Electron.
   */
  console.log('\nvýběr v samostatném procesu (Mac):');
  {
    const puvodni = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    const spusteno = [];
    let odpoved = null;
    const cekajici = [];
    dialogy.__test.setSpoustec((argv, hotovo) => {
      spusteno.push(JSON.parse(argv[0]));
      const proc = { kill: () => { const e = new Error('Command failed'); e.signal = 'SIGTERM'; e.killed = true; hotovo(e, '', ''); } };
      if (odpoved) { const o = odpoved; odpoved = null; setTimeout(() => o(hotovo), 5); } else cekajici.push(hotovo);
      return proc;
    });
    const pred = volani.length;
    odpoved = hotovo => hotovo(null, JSON.stringify({ zruseno: false, cesty: [path.join(jinde, 'kravata.JPG')] }) + '\n', '');
    const r1 = await electron.dialog.showOpenDialog(okno, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fotky', extensions: ['jpg', '.PNG'] }] });
    check('vybraný soubor se vrátí jako z Electronu', [r1.canceled, r1.filePaths], [false, [path.join(jinde, 'kravata.JPG')]]);
    check('  Electronův panel se vůbec neotevřel', volani.length, pred);
    check('  volby: soubor, víc najednou, přípony, začátek ve složce z nastavení',
      [spusteno[0].druh, spusteno[0].vice, spusteno[0].pripony, spusteno[0].slozka], ['soubor', true, ['jpg', 'png', 'public.jpeg', 'public.png'], fotky]);

    odpoved = hotovo => hotovo(null, JSON.stringify({ zruseno: false, cesty: [fotky] }), '');
    await electron.dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    check('výběr složky → „choose folder" bez přípon', [spusteno[1].druh, spusteno[1].pripony], ['slozka', []]);

    odpoved = hotovo => { const e = new Error('Command failed'); e.code = 1; hotovo(e, '', 'execution error: User canceled. (-128)'); };
    const zrus = await electron.dialog.showOpenDialog({ properties: ['openFile'] });
    check('zrušení (-128) je zrušení, ne chyba', [zrus.canceled, zrus.filePaths], [true, []]);

    /* Nové kliknutí, zatímco první výběr pořád visí: první se zavře jako zrušený */
    const prvni = electron.dialog.showOpenDialog({ properties: ['openFile'] });
    await new Promise(r => setTimeout(r, 10));
    odpoved = hotovo => hotovo(null, JSON.stringify({ zruseno: false, cesty: [path.join(jinde, 'kravata.JPG')] }), '');
    const druhy = await electron.dialog.showOpenDialog({ properties: ['openFile'] });
    const r0 = await prvni;
    check('nové kliknutí starý výběr zavře (nikdy nevisí dva)', [r0.canceled, druhy.filePaths.length], [true, 1]);

    odpoved = hotovo => hotovo(null, JSON.stringify({ zruseno: false, cesty: [path.join(fotky, 'zaloha')] }), '');
    const ul = await electron.dialog.showSaveDialog(okno, { defaultPath: 'quentino-zaloha.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    const posl = spusteno[spusteno.length - 1];
    check('ukládání → „choose file name" s navrženým jménem', [posl.druh, posl.jmeno], ['ulozit', 'quentino-zaloha.json']);
    check('  chybějící přípona se doplní z filtru', ul.filePath, path.join(fotky, 'zaloha.json'));

    /* osascript nejde spustit → postaru přes Electron */
    const predE = volani.length;
    odpoved = hotovo => { const e = new Error('spawn /usr/bin/osascript ENOENT'); e.code = 'ENOENT'; hotovo(e, '', ''); };
    vrat = { canceled: false, filePaths: [path.join(jinde, 'kravata.JPG')] };
    const zalozni = await electron.dialog.showOpenDialog({ properties: ['openFile'] });
    check('bez osascript se otevře Electron a výběr projde', [volani.length - predE, zalozni.filePaths.length], [1, 1]);

    const vyberOsa = await (async () => { dialogy.__test.setSpoustec((argv, hotovo) => { spusteno.push(JSON.parse(argv[0])); setTimeout(() => hotovo(null, JSON.stringify({ zruseno: false, cesty: [path.join(jinde, 'kravata.JPG')] }), ''), 5); return { kill() {} }; });
      return dialogy.vyberSoubory({ accept: 'image/*', nazev: 'Fotky' }); })();
    check('výběr pro okno (bannery, kabina) jde touž cestou a vrátí obsah', vyberOsa.map(f => [f.name, f.data.length]), [['kravata.JPG', 4]]);
    Object.defineProperty(process, 'platform', puvodni);
    bezOsascriptu();
  }
  /*
   * Skript pro osascript (JavaScript for Automation) se tu spustí s atrapou
   * „Standard Additions": na Linuxu osascript není, ale chyba v samotném
   * skriptu by se jinak poznala až na Macu.
   */
  {
    const vm = require('vm');
    const spust = (o, chooser) => {
      const volane = [];
      const appka = { includeStandardAdditions: false, activate() { volane.push(['activate']); },
        chooseFile(v) { volane.push(['file', v]); return chooser(v); },
        chooseFolder(v) { volane.push(['folder', v]); return chooser(v); },
        chooseFileName(v) { volane.push(['name', v]); return chooser(v); } };
      const ctx = { Application: { currentApplication: () => appka }, Path: p => ({ toString: () => p, cesta: p }), JSON };
      vm.runInNewContext(dialogy.OSA_SKRIPT + '\n;vysledek = run([' + JSON.stringify(JSON.stringify(o)) + ']);', ctx);
      return { vysledek: JSON.parse(ctx.vysledek), volane, appka };
    };
    const a = spust({ druh: 'soubor', vice: true, pripony: ['jpg', 'png'], slozka: '/Users/x/Downloads', vyzva: 'Fotky' },
      () => [{ toString: () => '/Users/x/Downloads/a.jpg' }, { toString: () => '/Users/x/Downloads/b.png' }]);
    check('skript: aktivuje se, víc souborů, přípony, začátek', [a.volane[0][0], a.volane[1][1].multipleSelectionsAllowed, a.volane[1][1].ofType, a.volane[1][1].defaultLocation.cesta, a.appka.includeStandardAdditions],
      ['activate', true, ['jpg', 'png'], '/Users/x/Downloads', true]);
    check('  vrátí cesty', a.vysledek, { zruseno: false, cesty: ['/Users/x/Downloads/a.jpg', '/Users/x/Downloads/b.png'] });
    const b = spust({ druh: 'soubor' }, () => { const e = new Error('Error: User canceled.'); e.errorNumber = -128; throw e; });
    check('skript: zrušení → zruseno', b.vysledek, { zruseno: true, cesty: [] });
    const c = spust({ druh: 'ulozit', jmeno: 'faktury.pdf', slozka: '/Users/x/Downloads' }, () => ({ toString: () => '/Users/x/Downloads/faktury.pdf' }));
    check('skript: uložení s navrženým jménem', [c.volane[1][0], c.volane[1][1].defaultName, c.vysledek.cesty], ['name', 'faktury.pdf', ['/Users/x/Downloads/faktury.pdf']]);
    const d = spust({ druh: 'slozka' }, () => ({ toString: () => '/Users/x/Fotky' }));
    check('skript: složka bez „ofType"', [d.volane[1][0], 'ofType' in d.volane[1][1]], ['folder', false]);
  }
  let chybaCteni = '';
  try { await dialogy.nactiVybrany(path.join(jinde, 'neni.jpg')); } catch (e) { chybaCteni = e.message; }
  check('chybějící soubor → srozumitelná věta', chybaCteni, 'Soubor „neni.jpg" se nepodařilo najít.');
  check('čtení vybraného souboru na pozadí', (await dialogy.nactiVybrany(path.join(jinde, 'kravata.JPG'))).length, 4);

  nastav('mediaPickDir', '');
  nastav('syncFolder', '');

  console.log(failed === 0 ? '\nvše sedí\n' : `\n${failed} nesedí\n`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
