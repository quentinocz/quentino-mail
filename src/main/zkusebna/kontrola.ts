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
}

const SYSTEM = `You are the quality check of a virtual fitting room of a men's accessories
e-shop. A program put the product (tie, wedding cravat, bow tie, braces, pocket square
or a set of them) on a model. Customers choose by this picture, so it must give a TRUE
idea of the real product. Compare the picture on the model with the real product photos.

Check, item by item:
1. every item of the product is on the model, and NOTHING that is not part of the product;
2. kind and shape: a regular necktie vs a wedding cravat (ascot: wide, gathered/pleated
   knot) vs a bow tie (proper bow-tie outline, no pieces of other items in it); braces
   with the right ends (leather tabs and their colour, bottle opener, button loops, clips);
3. colours;
4. pattern: the same motifs (dots, stripes, paisley, animals, beer mugs…), stripe direction;
5. PATTERN SIZE relative to the item: compare how many motifs/stripes fit across the tie
   blade, the bow tie wing or the brace strap on the photo and on the model — more than
   about 30 % off is a problem;
6. defects: leftover white background, holes, seams, a repeated knot, blurred mush, a
   pocket square or bow tie in the fabric of another item.

The model's body, shirt, suit and the drawing style do not matter. Small lighting
differences do not matter. A clean simplified look is fine if kind, colours, pattern
and pattern size are right.

Return ONLY JSON:
{"sedi": true | false,          // would a customer get a correct idea of the product?
 "skore": 0-10,
 "problemy": [{"kus": "kravata" | "regata" | "motylek" | "ksandy" | "kapesnicek" | "celek",
               "co": "short Czech description of what is wrong"}],
 "oprava": "short English instruction for the illustrator what to change; empty when sedi"}`;

type Zeptej = (obrazky: { b64: string; mime: string }[], text: string) => Promise<{ text: string; model: string }>;

let zeptej: Zeptej = async (obrazky, text) => {
  const model = getSetting('zkVisionModel', '') || getSettings().draftModel;
  const res = await client().messages.create({
    model,
    max_tokens: 900,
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

/** Odpověď modelu → kontrola (nečitelná = nesedí, ať to člověk vidí). */
export function rozeberKontrolu(text: string, model: string): ZkKontrolaAi {
  const kdy = new Date().toISOString();
  try {
    const cisty = text.replace(/```json/gi, '').replace(/```/g, '');
    const j = JSON.parse(cisty.slice(cisty.indexOf('{'), cisty.lastIndexOf('}') + 1));
    const skore = Math.max(0, Math.min(10, Number(j.skore) || 0));
    const problemy = (Array.isArray(j.problemy) ? j.problemy : [])
      .map((p: any) => ({ kus: String(p?.kus ?? 'celek').slice(0, 20), co: String(p?.co ?? '').slice(0, 200) }))
      .filter((p: { co: string }) => p.co)
      .slice(0, 6);
    /* „Sedí" jen s rozumným skóre — model občas řekne ano a vypíše vady */
    const sedi = j.sedi === true && skore >= 7;
    return { sedi, skore, problemy, oprava: sedi ? '' : String(j.oprava ?? '').slice(0, 700), model, kdy };
  } catch {
    return { sedi: false, skore: 0, problemy: [{ kus: 'celek', co: 'Kontrola AI nevrátila čitelnou odpověď.' }], oprava: '', model, kdy };
  }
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
    return `${druh}${v ? ` (${v.nazev})` : ''}${s?.sirkaCm ? `, about ${s.sirkaCm} cm wide` : ''}`;
  }).join(' + ');
}

export function ulozenaKontrola(kod: string): ZkKontrolaAi | null {
  try {
    const r = getDb().prepare('SELECT * FROM zk_kontrola WHERE kod = ?').get(kod) as any;
    if (!r) return null;
    return {
      sedi: !!r.sedi, skore: Number(r.skore) || 0,
      problemy: (() => { try { return JSON.parse(r.problemy || '[]'); } catch { return []; } })(),
      oprava: r.oprava || '', model: r.model || '', kdy: r.kdy || ''
    };
  } catch { return null; }
}

export function ulozKontrolu(kod: string, k: ZkKontrolaAi): void {
  getDb().prepare(
    `INSERT INTO zk_kontrola (kod, sedi, skore, problemy, oprava, model, kdy) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(kod) DO UPDATE SET sedi = excluded.sedi, skore = excluded.skore, problemy = excluded.problemy,
       oprava = excluded.oprava, model = excluded.model, kdy = excluded.kdy`
  ).run(kod, k.sedi ? 1 : 0, k.skore, JSON.stringify(k.problemy), k.oprava, k.model, k.kdy);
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
export async function zkontrolujProdukt(kod: string, naModelu: Obraz, fotky?: Obraz[]): Promise<ZkKontrolaAi> {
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
  const text = `Product: "${nazev}"${nadpis && nadpis !== nazev ? ` — "${nadpis}"` : ''}. `
    + `It consists of: ${slozeni(row)}. `
    + (poznamka ? `Note from the shop owner: ${poznamka}. ` : '')
    + `Image 1 is the product on the model (it may show the same model twice — without and with a jacket). `
    + `Images 2–${podklad.length + 1} are the real product photos.`;
  const odpoved = await zeptej([proAi(naModelu, 900), ...podklad.slice(0, 4).map(one => proAi(one))], text);
  const k = rozeberKontrolu(odpoved.text, odpoved.model);
  ulozKontrolu(kod, k);
  return k;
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
