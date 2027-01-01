/**
 * Vydání naplánované v telefonu.
 *
 * iPhone aplikaci na pozadí uspí, takže příspěvek naplánovaný na večer by
 * odešel, až ji někdo otevře. Telefon proto jen řekne, kdy a kam má vyjít
 * (sloupec `vydat`, jede s příspěvkem), a zařadí ho Mac, který běží.
 *
 * Mac odpovídá **vlastním souborem** `igposts/vydani/<zařízení>.json`, ne
 * zápisem do příspěvku: u příspěvku vyhrává novější razítko a odpověď by
 * přepsala text, který zrovna někdo v telefonu upravuje.
 *
 * Maců může být víc a vydat smí jen jeden. Každý se nejdřív přihlásí,
 * počká, až se soubory rozešlou, a zařadí jen ten, kdo byl první.
 */
import fs from 'fs';
import path from 'path';
import { getDb, getSetting, setSetting } from '../db';
import { deviceId, deviceName } from '../device';
import * as store from './store';
import { publishPost } from './index';
import type { IgPost, IgVydani } from '../../shared/types';

const POCKAT = 4 * 60_000;
/** Co mělo vyjít dřív, už se samo nevydá — rozhodne člověk. */
const POZDE = 12 * 3600_000;
const STAV = 'igVydaniZde';

const cas = (at: string) => new Date(at.replace(' ', 'T')).getTime();
type Odpovedi = Record<string, IgVydani>;

/** Přání z telefonu. Prázdné `at` ho ruší. */
export function naplanuj(id: number, at: string, channels?: string): IgPost {
  const post = store.getPost(id);
  if (!post) throw new Error('Příspěvek nenalezen.');
  if (!at) { store.setVydat(id, null); return store.getPost(id)!; }
  if (!Number.isFinite(cas(at))) throw new Error('Neplatný termín.');
  if (!post.approved) throw new Error('Nejdřív příspěvek schval.');
  store.setVydat(id, { at, channels: channels || 'ig' });
  if (post.planAt !== at) store.setPlanAt(id, at);
  return store.getPost(id)!;
}

function nacti(slozka: string): { zarizeni: string; odpovedi: Odpovedi }[] {
  let jmena: string[] = [];
  try { jmena = fs.readdirSync(slozka).filter(j => j.endsWith('.json')); } catch { return []; }
  return jmena.flatMap(j => {
    try { return [{ zarizeni: j.slice(0, -5), odpovedi: JSON.parse(fs.readFileSync(path.join(slozka, j), 'utf8')) as Odpovedi }]; } catch { return []; }
  });
}

const slozkaVydani = (dir: string) => path.join(dir, 'igposts', 'vydani');

/** Co k přáním odpověděly Macy — pro telefon. Platí jen odpověď na současný termín. */
export function odpovediMacu(dir: string): (post: IgPost) => IgVydani | null {
  const vse = nacti(slozkaVydani(dir));
  return post => {
    const moje = vse.map(x => x.odpovedi[post.shareId ?? '']).filter(o => o && o.at === post.vydat?.at);
    return moje.find(o => o.zarazeno) ?? moje.find(o => o.chyba) ?? moje[0] ?? null;
  };
}

/** Srovná frontu tohohle Macu s tím, co je naplánované v telefonu. Vrací, zda se něco změnilo. */
export function srovnejVydani(dir: string, ted = Date.now()): boolean {
  const ja = deviceId();
  let moje: Odpovedi = {};
  try { moje = JSON.parse(getSetting(STAV, '{}') || '{}'); } catch { /* od začátku */ }
  const pred = JSON.stringify(moje);
  const ostatni = nacti(slozkaVydani(dir)).filter(x => x.zarizeni !== ja);

  const radky = getDb().prepare("SELECT id, share_id FROM ig_posts WHERE vydat != '' AND archived = 0").all() as { id: number; share_id: string }[];
  const prani = new Map(radky.map(r => [r.share_id, store.getPost(r.id)!]));

  /* Zrušené, neschválené nebo přesunuté jde z fronty pryč */
  for (const [klic, o] of Object.entries(moje)) {
    const post = prani.get(klic);
    if (post?.approved && post.vydat?.at === o.at) continue;
    for (const j of o.zarazeno ? store.cekajiciVydani(klic) : []) store.cancelJob(j.id);
    delete moje[klic];
  }

  for (const [klic, post] of prani) {
    const v = post.vydat!;
    const mam = moje[klic];
    if (mam?.zarazeno) {
      const chyba = store.chybaVydani(post.id);
      if (chyba && chyba !== mam.chyba) mam.chyba = chyba;
      continue;
    }
    if (!post.approved || ted - cas(v.at) > POZDE || post.captions.every(c => c.status === 'published')) continue;
    if (!mam) {
      if (muze(post) && !ostatni.some(x => x.odpovedi[klic]?.at === v.at)) {
        moje[klic] = { at: v.at, od: new Date(ted).toISOString(), kdo: deviceName() };
      }
      continue;
    }
    if (mam.chyba || ted - Date.parse(mam.od) < POCKAT) continue;
    const drive = ostatni.some(({ zarizeni, odpovedi }) => {
      const o = odpovedi[klic];
      return o?.at === v.at && (o.od < mam.od || (o.od === mam.od && zarizeni < ja));
    });
    if (drive) { delete moje[klic]; continue; }
    try {
      const { skipped } = publishPost(post.id, new Date(cas(v.at)).toISOString(), false, v.channels as any);
      moje[klic] = { ...mam, zarazeno: true, chyba: skipped.join(' · ') || undefined };
    } catch (e: any) {
      moje[klic] = { ...mam, chyba: String(e?.message ?? e).slice(0, 300) };
    }
  }

  const po = JSON.stringify(moje);
  if (po === pred) return false;
  setSetting(STAV, po);
  fs.mkdirSync(slozkaVydani(dir), { recursive: true });
  fs.writeFileSync(path.join(slozkaVydani(dir), `${ja}.json`), po);
  return true;
}

/** Přihlásí se jen Mac, který má čím vydat a komu fotky dorazily. */
function muze(post: IgPost): boolean {
  const mediaJsou = post.media.length > 0 || (post.videoLangs ?? []).length > 0;
  return mediaJsou && !post.mediaJinde && post.captions.some(c => c.text.trim() && store.accountForLang(c.lang));
}
