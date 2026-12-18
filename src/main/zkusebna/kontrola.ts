import { client, recordUsage } from '../ai';
import { getDb, getSetting } from '../db';
import { getSettings } from '../settings';
import { ZkVrstvaTyp, sablonaPro, vrstvaDef } from '../../shared/zkusebna';
import { Obraz, uloz } from './png';
import * as px from './pixely';
import * as store from './store';
import { fotkyProduktu, nadpisProduktu, nazevProduktu, stahniFotku } from './produkty';

/**
 * Kontrola výsledku — AI s viděním porovná výrobek na modelu s fotkami.
 *
 * Patrik (5. 12.): „stále to není vůbec spolehlivé… chci se co nejvíce
 * vyhnout ruční kontrole a dolaďování, jen rychle schvalování". Každý
 * způsob kreslení (výřez z fotky, šablona s látkou, kresba AI) má
 * výrobky, kde selže — a dosud to poznal až člověk. Tady se to pozná
 * hned: model s viděním dostane hotový náhled na modelu a fotky výrobku
 * a řekne, jestli by si podle toho zákazník udělal správnou představu
 * (druh a tvar, barvy, vzor, **velikost vzoru**, kůže a kov kšand,
 * kapesníček, zbytky pozadí, kus, který do výrobku nepatří).
 *
 * Co nesedí, se jednou zkusí nakreslit znovu s konkrétní výtkou (viz
 * `vykresliVse`); co sedí, jde do „ověřeno AI" a schvaluje se jedním
 * tlačítkem. Stojí to jedno čtení obrázků (pár haléřů), ne kresbu.
 */

export interface ZkKontrolaAi {
  sedi: boolean;
  skore: number;
  problemy: { kus: string; co: string }[];
  oprava: string;
  model: string;
  kdy: string;
  /**
   * Velikost vzoru kusu na modelu proti fotce (motivů napříč na modelu ÷ na
   * fotce): 0,33 = na modelu třikrát méně motivů, tedy vzor třikrát větší.
   * Jen kde to šlo spočítat. Podle toho se vzorek sám zmenší/zvětší.
   */
  meritka?: { cast: number; pomer: number; foto: number; model: number }[];
}

/*
 * Patrik (5. 12. odpoledne): „pořád to nehlídá a nedodržuje jemnost
 * vzoru, přece AI ví, jak je široká kravata, a dokáže tedy sama změřit
 * přibližnou velikost vzoru". První verze kontroly odpovídala jen
 * „sedí/nesedí" — a u drobného vzoru kresleného třikrát větší řekla
 * „sedí", u motýlku bez kytiček taky. Teď AI **počítá** (kolik motivů
 * napříč kusem na fotce a na modelu, jaký vzor je kde) a o tom, jestli
 * výrobek sedí, rozhoduje program: vzor jiný, motivů o třetinu jinak,
 * jiný druh nebo barva = nesedí. Každý kus se posílá i zvlášť zvětšený,
 * aby byl vzor vidět (na celém modelu je motýlek pár bodů).
 */
const SYSTEM = `You are the quality inspector of a virtual fitting room of a men's accessories
e-shop. A program drew the product (necktie, wedding cravat, bow tie, braces, pocket square
or a set of them) on a model. Customers buy by this picture, so it must match the real
product EXACTLY in kind, colours, pattern and pattern size. Be strict and literal — you are
measuring, not judging style.

You get: image 1 = the whole model; then one enlarged image per item as drawn on the model
(in the order given in the text); then the real product photos.

For EACH item of the product fill one entry:
- "druh_sedi": is it the right kind and shape (necktie vs wedding cravat with a stacked,
  pleated knot vs bow tie with a proper bow-tie outline; braces with the right ends: leather
  tabs and their colour, bottle opener, button loops, plain clips)? Pieces of other items or
  background inside the outline = false.
- "barvy_sedi": main colours the same?
- "vzor_fotka", "vzor_model": the pattern in a few words (e.g. "drobné modré rozetky s červenou
  tečkou", "jednobarevný", "šikmé proužky"), in Czech.
- "vzor_sedi": the same motifs and arrangement? Plain vs patterned, flowers vs dots = false.
- "motivu_fotka": COUNT how many pattern repeats (motifs, dots, stripes) fit across the item
  at its widest flat part on the product photo — across the tie blade just above the tip, across
  one bow-tie wing, across one brace strap. Use the real width of the item given in the text
  to judge it. POCKET SQUARE: the photo shows the whole square, the model only its folded tip —
  so for the pocket square count the repeats across 5 cm of real fabric on BOTH images (use the
  sizes given in the text), never across the whole square. null for plain fabric.
- "motivu_model": the same count on the enlarged model image of that item. null for plain.
- "vady": defects in Czech (white background left, holes, seams, a repeated knot, blur,
  missing part), empty list if none.
Also list items drawn on the model that are NOT part of the product ("navic") and product
items missing on the model ("chybi"), in Czech.

Return ONLY JSON:
{"kusy":[{"kus":"kravata"|"regata"|"motylek"|"ksandy"|"kapesnicek","obrazek":n,
  "druh_sedi":bool,"barvy_sedi":bool,"vzor_fotka":"…","vzor_model":"…","vzor_sedi":bool,
  "motivu_fotka":number|null,"motivu_model":number|null,"vady":["…"]}],
 "navic":["…"],"chybi":["…"]}`;

type Zeptej = (obrazky: { b64: string; mime: string }[], text: string) => Promise<{ text: string; model: string }>;

let zeptej: Zeptej = async (obrazky, text) => {
  const model = getSetting('zkVisionModel', '') || getSettings().draftModel;
  const res = await client().messages.create({
    model,
    /* U sady se třemi kusy a výčtem vad se 2000 tokenů nevešlo — uříznutá odpověď byla „nečitelná" */
    max_tokens: 4000,
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        ...obrazky.map(one => ({
          type: 'image' as const,
          source: { type: 'base64' as const, media_type: one.mime as 'image/png', data: one.b64 }
        })),
        { type: 'text' as const, text }
      ]
    }]
  });
  recordUsage(model, res.usage as any);
  return { text: res.content.filter(b => b.type === 'text').map(b => (b as any).text).join('').trim(), model };
};

/** Pro zkoušky: podvržená odpověď místo modelu. */
export function nastavZeptani(fn: Zeptej | null): void {
  if (fn) zeptej = fn;
}

/** Zapnutá? (nastavení „AI kontrola po vykreslení", výchozí ano) */
export function zapnuta(): boolean {
  return getSetting('zkAiKontrola', '1') !== '0';
}

function proAi(o: Obraz, strana = 768): { b64: string; mime: string } {
  const k = Math.min(1, strana / Math.max(o.sirka, o.vyska));
  const m = k < 1 ? px.prevzorkuj(o, Math.max(1, Math.round(o.sirka * k)), Math.max(1, Math.round(o.vyska * k))) : o;
  return { b64: uloz(m).toString('base64'), mime: 'image/png' };
}

export const NECITELNA = 'Kontrola AI nevrátila čitelnou odpověď.';

/**
 * JSON z odpovědi modelu. Patrik (5. 12.): „Kontrola AI nevrátila
 * čitelnou odpověď" — model občas před JSON napíše větu se závorkou,
 * přidá komentář nebo čárku navíc. Hledá se vyvážený objekt (s ohledem
 * na řetězce) a zkouší se i po odstranění komentářů a koncových čárek.
 */
export function najdiJson(text: string): any {
  const t = String(text ?? '').replace(/```json/gi, '').replace(/```/g, '');
  const kandidati: string[] = [];
  for (let start = t.indexOf('{'); start >= 0; start = t.indexOf('{', start + 1)) {
    let hloubka = 0; let vRetezci = false; let unik = false;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (vRetezci) { if (unik) unik = false; else if (c === '\\') unik = true; else if (c === '"') vRetezci = false; continue; }
      if (c === '"') vRetezci = true;
      else if (c === '{') hloubka += 1;
      else if (c === '}') { hloubka -= 1; if (hloubka === 0) { kandidati.push(t.slice(start, i + 1)); break; } }
    }
    if (kandidati.length > 6) break;
  }
  /* Uříznutá odpověď: i zbytek od první závorky, s doplněnými závorkami */
  if (t.indexOf('{') >= 0) kandidati.push(t.slice(t.indexOf('{')));
  /* Napřed ty, které mluví o kusech, pak delší */
  kandidati.sort((a, b) => Number(/"kusy"/.test(b)) - Number(/"kusy"/.test(a)) || b.length - a.length);
  const oprav = (x: string) => x.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1');
  const dovri = (x: string) => {
    /* Odřízne nedopsaný poslední prvek a zavře závorky v pořadí, v jakém byly otevřené */
    let y = x.replace(/,\s*"[^"]*$/, '').replace(/,\s*"[^"]*"\s*:\s*("[^"]*)?$/, '').replace(/,\s*$/, '');
    const zasobnik: string[] = []; let vRetezci = false; let unik = false;
    for (const c of y) {
      if (vRetezci) { if (unik) unik = false; else if (c === '\\') unik = true; else if (c === '"') vRetezci = false; continue; }
      if (c === '"') vRetezci = true;
      else if (c === '{') zasobnik.push('}');
      else if (c === '[') zasobnik.push(']');
      else if (c === '}' || c === ']') zasobnik.pop();
    }
    if (vRetezci) y += '"';
    return oprav(y.replace(/,\s*$/, '') + zasobnik.reverse().join(''));
  };
  for (const k of kandidati) {
    for (const varianta of [k, oprav(k), dovri(k)]) {
      try { return JSON.parse(varianta); } catch { /* další */ }
    }
  }
  return null;
}

/** Jak moc smí počet motivů na modelu a na fotce nesedět (víc = nesedí). */
const ODCHYLKA_VZORU = 1.35;

const KUS_CESKY: Record<string, string> = {
  kravata: 'Kravata', regata: 'Regata', motylek: 'Motýlek', ksandy: 'Kšandy', kapesnicek: 'Kapesníček'
};
const KUS_ANGLICKY: Record<string, string> = {
  kravata: 'necktie blade', regata: 'cravat blade', motylek: 'bow tie wing', ksandy: 'brace strap', kapesnicek: 'pocket square'
};

/**
 * Odpověď modelu → kontrola. Rozhoduje program podle toho, co AI
 * spočítala; nečitelná odpověď = nesedí, ať to člověk vidí.
 * `kusy` = co se poslalo jako zvětšený obrázek (pořadí odpovídá `obrazek`).
 */
export function rozeberKontrolu(text: string, model: string, kusy: { cast: number; kus: string }[] = []): ZkKontrolaAi {
  const kdy = new Date().toISOString();
  const j: any = najdiJson(text);
  if (!j) {
    return { sedi: false, skore: 0, problemy: [{ kus: 'celek', co: NECITELNA }], oprava: '', model, kdy };
  }
  /* Starší tvar odpovědi (sedi/skore) — jen pro jistotu, nový se ptá na kusy */
  if (!Array.isArray(j?.kusy)) {
    const skore = Math.max(0, Math.min(10, Number(j?.skore) || 0));
    const problemy = (Array.isArray(j?.problemy) ? j.problemy : [])
      .map((p: any) => ({ kus: String(p?.kus ?? 'celek').slice(0, 20), co: String(p?.co ?? '').slice(0, 200) }))
      .filter((p: { co: string }) => p.co).slice(0, 6);
    const sedi = j?.sedi === true && skore >= 7 && !problemy.length;
    return { sedi, skore, problemy, oprava: sedi ? '' : String(j?.oprava ?? '').slice(0, 700), model, kdy };
  }
  const problemy: { kus: string; co: string }[] = [];
  const oprava: string[] = [];
  const meritka: NonNullable<ZkKontrolaAi['meritka']> = [];
  let body = 10;
  const cislo = (v: unknown) => (Number(v) > 0 && Number(v) < 200 ? Number(v) : null);
  for (const [i, k] of (j.kusy as any[]).entries()) {
    const druh = String(k?.kus ?? '').toLowerCase();
    const nazev = KUS_CESKY[druh] ?? 'Kus';
    /* Ke kterému kusu výrobku: podle čísla obrázku, jinak podle druhu */
    const poslany = kusy[(Number(k?.obrazek) || 0) - 2] ?? kusy.find(one => one.kus === druh) ?? kusy[i];
    if (k?.druh_sedi === false) {
      body -= 4; problemy.push({ kus: druh || 'celek', co: `${nazev}: jiný druh nebo tvar než na fotce.` });
      oprava.push(`The ${druh || 'item'} has the wrong kind or outline — match the product photo exactly.`);
    }
    if (k?.barvy_sedi === false) {
      body -= 3; problemy.push({ kus: druh || 'celek', co: `${nazev}: barvy nesedí k fotce.` });
      oprava.push(`The ${druh || 'item'} colours differ from the photo — use exactly the photo colours.`);
    }
    if (k?.vzor_sedi === false) {
      body -= 4;
      problemy.push({ kus: druh || 'celek', co: `${nazev}: vzor nesedí — na fotce ${String(k?.vzor_fotka ?? '?').slice(0, 80)}, na modelu ${String(k?.vzor_model ?? '?').slice(0, 80)}.` });
      oprava.push(`The ${druh || 'item'} pattern is wrong: the photo shows "${String(k?.vzor_fotka ?? '').slice(0, 80)}", copy that pattern.`);
    }
    const foto = cislo(k?.motivu_fotka); const naModelu = cislo(k?.motivu_model);
    if (foto && naModelu) {
      const pomer = naModelu / foto;
      if (poslany) meritka.push({ cast: poslany.cast, pomer, foto, model: naModelu });
      if (pomer > ODCHYLKA_VZORU || pomer < 1 / ODCHYLKA_VZORU) {
        body -= 4;
        const vetsi = pomer < 1;
        problemy.push({
          kus: druh || 'celek',
          co: `${nazev}: vzor je ${vetsi ? 'větší' : 'menší'} než na fotce — napříč je ${String(Math.round(naModelu * 10) / 10).replace('.', ',')} motivů, na fotce ${String(Math.round(foto * 10) / 10).replace('.', ',')}.`
        });
        oprava.push(`PATTERN SIZE of the ${druh || 'item'} is wrong: about ${Math.round(foto * 10) / 10} pattern repeats must fit across the ${KUS_ANGLICKY[druh] ?? 'item'} (you drew ${Math.round(naModelu * 10) / 10}). Draw the motifs ${vetsi ? 'SMALLER' : 'LARGER'}, ${Math.round((vetsi ? 1 / pomer : pomer) * 10) / 10}× ${vetsi ? 'smaller' : 'larger'}.`);
      }
    }
    for (const v of (Array.isArray(k?.vady) ? k.vady : []).slice(0, 3)) {
      const t = String(v ?? '').trim();
      if (!t) continue;
      body -= 2; problemy.push({ kus: druh || 'celek', co: `${nazev}: ${t.slice(0, 160)}` });
      oprava.push(`Fix on the ${druh || 'item'}: ${t.slice(0, 160)}`);
    }
  }
  for (const n of (Array.isArray(j.navic) ? j.navic : []).slice(0, 3)) {
    if (!String(n ?? '').trim()) continue;
    body -= 4; problemy.push({ kus: 'celek', co: `Na modelu je navíc: ${String(n).slice(0, 120)}.` });
    oprava.push(`Remove: ${String(n).slice(0, 120)} — it is not part of the product.`);
  }
  for (const n of (Array.isArray(j.chybi) ? j.chybi : []).slice(0, 3)) {
    if (!String(n ?? '').trim()) continue;
    body -= 4; problemy.push({ kus: 'celek', co: `Na modelu chybí: ${String(n).slice(0, 120)}.` });
  }
  /* Uříznutá nebo neúplná odpověď nesmí projít jako „sedí" */
  if (kusy.length && j.kusy.length < kusy.length) {
    problemy.push({ kus: 'celek', co: 'Kontrola AI neposoudila všechny kusy — zkontroluj ručně, nebo spusť kontrolu znovu.' });
  }
  const sedi = !problemy.length && j.kusy.length > 0;
  return {
    sedi, skore: Math.max(0, Math.min(10, body)), problemy: problemy.slice(0, 8),
    oprava: oprava.join(' ').slice(0, 900), model, kdy, ...(meritka.length ? { meritka } : {})
  };
}

/** Co výrobek obsahuje, slovy pro model (druh, šířka). */
function slozeni(row: store.ZkProduktRow): string {
  const kusy = [{ typ: row.typ as ZkVrstvaTyp, varianta: row.varianta }, ...(row.casti ?? [])];
  return kusy.map(k => {
    const def = vrstvaDef(k.typ);
    const v = def.varianty.find(one => one.id === k.varianta);
    const s = sablonaPro(k.typ, k.varianta);
    const anglicky: Record<string, string> = { kravata: 'necktie / bow tie / cravat', ksandy: 'braces', kapesnicek: 'pocket square' };
    const druh = k.typ === 'kravata'
      ? (k.varianta.startsWith('motylek') ? 'bow tie' : k.varianta === 'regata' ? 'wedding cravat (ascot)' : 'necktie')
      : anglicky[k.typ] ?? k.typ;
    /*
     * Kapesníček: na fotce je celý čtverec (kolem 25 cm), na modelu jen
     * špička kolem 8 cm. Počítat motivy „napříč kusem" pak dávalo na modelu
     * vždycky méně a kontrola hlásila „vzor je větší" i u správného
     * (LXS120V89, Patrik 6. 12.) — počítá se proto na 5 cm látky.
     */
    if (k.typ === 'kapesnicek') {
      return `pocket square — the whole square on the photo is about 25 cm wide, on the model only the folded tip about ${s?.sirkaCm ?? 8} cm wide shows; count pattern repeats per 5 cm`;
    }
    return `${druh}${v ? ` (${v.nazev})` : ''}${s?.sirkaCm ? `, ${druh === 'bow tie' ? 'about ' + s.sirkaCm + ' cm from wing tip to wing tip' : druh === 'braces' ? 'straps ' + s.sirkaCm + ' cm wide' : 'about ' + s.sirkaCm + ' cm wide'}` : ''}`;
  }).join(' + ');
}

export function ulozenaKontrola(kod: string): ZkKontrolaAi | null {
  try {
    const r = getDb().prepare('SELECT * FROM zk_kontrola WHERE kod = ?').get(kod) as any;
    if (!r) return null;
    return {
      sedi: !!r.sedi, skore: Number(r.skore) || 0,
      ...(() => {
        try {
          const p = JSON.parse(r.problemy || '[]');
          /* Nový zápis: {problemy, meritka}; starý: jen pole problémů */
          return Array.isArray(p) ? { problemy: p } : { problemy: p.problemy ?? [], ...(p.meritka ? { meritka: p.meritka } : {}) };
        } catch { return { problemy: [] }; }
      })(),
      oprava: r.oprava || '', model: r.model || '', kdy: r.kdy || ''
    };
  } catch { return null; }
}

export function ulozKontrolu(kod: string, k: ZkKontrolaAi): void {
  getDb().prepare(
    `INSERT INTO zk_kontrola (kod, sedi, skore, problemy, oprava, model, kdy) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(kod) DO UPDATE SET sedi = excluded.sedi, skore = excluded.skore, problemy = excluded.problemy,
       oprava = excluded.oprava, model = excluded.model, kdy = excluded.kdy`
  ).run(kod, k.sedi ? 1 : 0, k.skore, JSON.stringify({ problemy: k.problemy, ...(k.meritka ? { meritka: k.meritka } : {}) }), k.oprava, k.model, k.kdy);
}

/**
 * Platná kontrola: novější než všechna vykreslení výrobku (po „Vykreslit
 * znovu" stará kontrola neplatí, dokud neproběhne nová).
 */
export function platnaKontrola(kod: string): ZkKontrolaAi | null {
  const k = ulozenaKontrola(kod);
  if (!k) return null;
  /* Přenos na další postavy se nepočítá — je to tatáž kresba */
  const posledni = store.vykresleni(kod).filter(one => one.soubor && one.model !== 'přenos').map(one => one.kdy).sort().pop() ?? '';
  return posledni && k.kdy >= posledni ? k : null;
}

/**
 * Zkontroluje výrobek na modelu. `naModelu` = náhled tak, jak ho vidí
 * zákazník (všechny kusy sady, u kšand se sakem i bez).
 */
export async function zkontrolujProdukt(
  kod: string, naModelu: Obraz, fotky?: Obraz[], kusy: { cast: number; obraz: Obraz }[] = []
): Promise<ZkKontrolaAi> {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row || !row.typ) throw new Error('Produkt není v kabině zařazený.');
  let podklad = fotky;
  if (!podklad) {
    podklad = (await Promise.all(fotkyProduktu(kod, 4).map(url => stahniFotku(url)))).filter((one): one is Obraz => !!one);
  }
  if (!podklad.length) throw new Error('Produkt nemá fotku, se kterou by se dal porovnat.');
  const nazev = nazevProduktu(kod) || kod;
  const nadpis = nadpisProduktu(kod);
  const poznamka = store.poznamka(kod);
  const vsechny = [{ cast: -1, typ: row.typ as ZkVrstvaTyp, varianta: row.varianta }, ...(row.casti ?? []).map((c, i) => ({ cast: i, typ: c.typ, varianta: c.varianta }))];
  const poslane = kusy.slice(0, 4).map(k => {
    const v = vsechny.find(one => one.cast === k.cast) ?? vsechny[0];
    return { cast: k.cast, kus: druhKusu(v.typ, v.varianta), obraz: k.obraz };
  });
  const text = `Product: "${nazev}"${nadpis && nadpis !== nazev ? ` — "${nadpis}"` : ''}. `
    + `It consists of: ${slozeni(row)}. `
    + (poznamka ? `Note from the shop owner: ${poznamka}. ` : '')
    + `Image 1: the whole model. `
    + poslane.map((one, i) => `Image ${i + 2}: the ${one.kus} as drawn on the model, enlarged. `).join('')
    + `Images ${poslane.length + 2}–${poslane.length + 1 + Math.min(4, podklad.length)}: the real product photos.`;
  const obrazky = [proAi(naModelu, 900), ...poslane.map(one => proAi(one.obraz, 700)), ...podklad.slice(0, 4).map(one => proAi(one))];
  let odpoved = await zeptej(obrazky, text);
  let k = rozeberKontrolu(odpoved.text, odpoved.model, poslane.map(one => ({ cast: one.cast, kus: one.kus })));
  /* Nečitelná odpověď: ještě jednou, s důrazem na čistý JSON */
  if (k.problemy.length === 1 && k.problemy[0].co === NECITELNA) {
    odpoved = await zeptej(obrazky, text + ' Your previous answer was not valid JSON. Answer with the JSON object ONLY — no text before or after it.');
    k = rozeberKontrolu(odpoved.text, odpoved.model, poslane.map(one => ({ cast: one.cast, kus: one.kus })));
    if (k.problemy.length === 1 && k.problemy[0].co === NECITELNA) {
      console.warn(`[kabina] ${kod}: kontrola AI (${odpoved.model}) nevrátila JSON:`, String(odpoved.text ?? '').slice(0, 400) || '(prázdná odpověď)');
    }
  }
  ulozKontrolu(kod, k);
  return k;
}

function druhKusu(typ: ZkVrstvaTyp | string, varianta: string): string {
  if (typ === 'kravata') return varianta.startsWith('motylek') ? 'motylek' : varianta === 'regata' ? 'regata' : 'kravata';
  return String(typ);
}

/** Kterých kusů (pořadí v sadě, −1 hlavní) se výtky týkají. */
export function kusySProblemem(row: store.ZkProduktRow, k: ZkKontrolaAi): number[] {
  const kusy = [{ cast: -1, typ: row.typ, varianta: row.varianta }, ...(row.casti ?? []).map((c, i) => ({ cast: i, typ: c.typ, varianta: c.varianta }))];
  const druh = (typ: string, varianta: string) => (typ === 'kravata'
    ? (varianta.startsWith('motylek') ? 'motylek' : varianta === 'regata' ? 'regata' : 'kravata')
    : typ);
  const out = new Set<number>();
  for (const p of k.problemy) {
    if (p.kus === 'celek') { kusy.forEach(one => out.add(one.cast)); continue; }
    const shoda = kusy.filter(one => druh(one.typ, one.varianta) === p.kus
      || (p.kus === 'kravata' && one.typ === 'kravata') || (p.kus === 'regata' && one.typ === 'kravata'));
    shoda.forEach(one => out.add(one.cast));
  }
  if (!out.size && !k.sedi) kusy.forEach(one => out.add(one.cast));
  return [...out].sort((a, b) => a - b);
}
