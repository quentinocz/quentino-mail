/**
 * Modely AI na jednom místě — který model dělá kterou práci, a hlídání,
 * jestli nevyšel novější.
 *
 * Patrik (18. 12.): „obecně v celé aplikaci by mělo jít nějak přenastavit,
 * které modely použít, a nějak hlídat vydání nových verzí a nabídnout je
 * začít používat". Dosud byly modely ve třech políčkách na psaní (Nastavení),
 * zvlášť v Článcích, v Překladech a v Kabině — a o novém modelu se člověk
 * dozvěděl jen náhodou.
 *
 * ## Úlohy
 *
 * Každá úloha má vlastní nastavení (klíč v settings), které už aplikace
 * používá — tady se jen čte a zapisuje, nic se nepřesouvá. Prázdná úloha
 * („jako psaní") dědí model pro psaní, jak to bylo doteď.
 *
 * ## Nové verze
 *
 * Seznam modelů se bere přímo od poskytovatelů (Anthropic `GET /v1/models`,
 * OpenAI `GET /v1/models`) s klíči, které aplikace má. Jednou denně se
 * porovná s tím, co už aplikace viděla; nový model ze **stejné řady** jako
 * model některé úlohy (Sonnet → Sonnet, gpt-image Sunburst → Sunburst),
 * který je novější, se nabídne k přepnutí. Nic se nepřepíná samo — nový
 * model umí psát jinak a člověk má mít možnost ho vyzkoušet a vrátit.
 */
import { BrowserWindow, Notification } from 'electron';
import { getSetting, setSetting } from './db';
import { client } from './ai';
import * as obrazky from './zkusebna/obrazky';
import { getArticleSettings, saveArticleSettings } from './articles/store';
import { getPtransSettings, savePtransSettings } from './ptrans/store';

import type { ModelInfo, Poskytovatel, StavModelu, UlohaModelu } from '../shared/types';
export type { ModelInfo, StavModelu, UlohaModelu };

interface DefUlohy {
  id: string;
  nazev: string;
  popis: string;
  poskytovatel: Poskytovatel;
  zdedi?: string;
  cti: () => string;
  zapis: (id: string) => void;
}

const setting = (klic: string, vychozi = '') => ({
  cti: () => getSetting(klic, vychozi) || '',
  zapis: (id: string) => setSetting(klic, id)
});

const ULOHY: DefUlohy[] = [
  {
    id: 'psani', nazev: 'Psaní a překlady', poskytovatel: 'anthropic',
    popis: 'Odpovědi na e-maily, překlady, texty na web, popisky na Instagram, rozpoznání fotek kabiny.',
    ...setting('draftModel', 'claude-sonnet-5')
  },
  {
    id: 'rychly', nazev: 'Rychlé úlohy', poskytovatel: 'anthropic',
    popis: 'Shrnutí a třídění pošty, krátké klasifikace — hodně volání, má být rychlý a levný.',
    ...setting('fastModel', 'claude-haiku-4-5-20251001')
  },
  {
    id: 'rozbor', nazev: 'Rozbor čísel (AI Přehled)', poskytovatel: 'anthropic',
    popis: 'Hledá souvislosti v číslech, ptá se jednou denně — vyplatí se nejsilnější.',
    ...setting('insightModel', 'claude-opus-4-5')
  },
  {
    id: 'clanky', nazev: 'Články', poskytovatel: 'anthropic', zdedi: 'psani',
    popis: 'Psaní a překlad článků na blog. Prázdné = jako psaní.',
    cti: () => getArticleSettings().model || '',
    zapis: id => { saveArticleSettings({ model: id }); }
  },
  {
    id: 'produkty', nazev: 'Překlady produktů', poskytovatel: 'anthropic', zdedi: 'psani',
    popis: 'Překlady a SEO popisů produktů do SK a EN. Prázdné = jako psaní.',
    cti: () => getPtransSettings().model || '',
    zapis: id => { savePtransSettings({ model: id }); }
  },
  {
    id: 'kabinaOko', nazev: 'Kabina — čtení fotek a kontrola', poskytovatel: 'anthropic', zdedi: 'psani',
    popis: 'Co je na fotce výrobku a jestli kresba na modelu sedí. Prázdné = jako psaní.',
    ...setting('zkVisionModel', '')
  },
  {
    id: 'obrazky', nazev: 'Kreslení obrázků (kabina)', poskytovatel: 'openai',
    popis: 'Kresby výrobků a postav, kde to nejde z fotky. OpenAI.',
    cti: () => obrazky.model().id,
    zapis: id => setSetting('obrazkovyModel', id)
  }
];

/* ---------------------------------------------------------- seznam modelů */

const CACHE = 'modely:dostupne';
const ZNAME = 'modely:zname';
const ODLOZENE = 'modely:odlozene';

function nactiCache(): { kdy: string; modely: ModelInfo[]; chyba: string } {
  try {
    const c = JSON.parse(getSetting(CACHE, '') || '{}');
    return { kdy: String(c.kdy ?? ''), modely: Array.isArray(c.modely) ? c.modely : [], chyba: String(c.chyba ?? '') };
  } catch { return { kdy: '', modely: [], chyba: '' }; }
}

async function anthropicModely(): Promise<ModelInfo[]> {
  const out: ModelInfo[] = [];
  for await (const m of client().models.list({ limit: 100 })) {
    out.push({ id: m.id, nazev: (m as any).display_name || m.id, poskytovatel: 'anthropic', vydano: String((m as any).created_at ?? '') });
  }
  return out;
}

async function openaiModely(): Promise<ModelInfo[]> {
  const klic = obrazky.klic();
  if (!klic) return [];
  const zaklad = getSetting('openaiBase', 'https://api.openai.com/v1') || 'https://api.openai.com/v1';
  const res = await fetch(`${zaklad.replace(/\/+$/, '')}/models`, { headers: { Authorization: `Bearer ${klic}` } });
  if (!res.ok) throw new Error(`OpenAI: HTTP ${res.status}`);
  const data = await res.json() as any;
  return (Array.isArray(data?.data) ? data.data : [])
    /* Z OpenAI jen modely na obrázky — ostatní aplikace nepoužívá */
    .filter((m: any) => /^gpt-image|^dall-e/i.test(String(m?.id ?? '')))
    .map((m: any) => ({
      id: String(m.id), nazev: String(m.id), poskytovatel: 'openai' as const,
      vydano: Number(m.created) ? new Date(Number(m.created) * 1000).toISOString() : ''
    }));
}

/** Zeptá se poskytovatelů na modely a uloží to. Chyba jednoho nezastaví druhého. */
export async function obnovSeznam(): Promise<{ modely: ModelInfo[]; chyba: string }> {
  const chyby: string[] = [];
  const modely: ModelInfo[] = [];
  try { modely.push(...await anthropicModely()); } catch (e: any) { chyby.push(`Anthropic: ${String(e?.message ?? e).slice(0, 140)}`); }
  try { modely.push(...await openaiModely()); } catch (e: any) { chyby.push(String(e?.message ?? e).slice(0, 140)); }
  /* Když se nepovedlo nic, nechá se starý seznam */
  const stary = nactiCache();
  const vysledek = modely.length ? modely : stary.modely;
  setSetting(CACHE, JSON.stringify({ kdy: new Date().toISOString(), modely: vysledek, chyba: chyby.join(' · ') }));
  return { modely: vysledek, chyba: chyby.join(' · ') };
}

/* --------------------------------------------------------- řady a verze */

/**
 * Řada modelu: jméno bez verze a data. „claude-sonnet-4-5-20250929" →
 * „claude-sonnet", „gpt-image-2.6-sunburst" → „gpt-image-sunburst".
 */
export function rada(id: string): string {
  const s = id.toLowerCase();
  const claude = /^claude-(?:\d+(?:-\d+)*-)?(opus|sonnet|haiku)\b/.exec(s);
  if (claude) return `claude-${claude[1]}`;
  if (s.startsWith('gpt-image')) {
    const varianta = /(sunburst|flare|mini)/.exec(s)?.[1] ?? '';
    return `gpt-image${varianta ? `-${varianta}` : ''}`;
  }
  return s.replace(/[-_.]?\d{8}$/, '').replace(/[-_.]?\d+([.-]\d+)*/g, '');
}

/** Číselná verze z názvu: „claude-sonnet-4-5" → [4,5], „claude-opus-5" → [5], „gpt-image-2.6-…" → [2,6]. */
export function verze(id: string): number[] {
  const s = id.toLowerCase().replace(/-\d{8}$/, '');
  const claude = /^claude-(?:(\d+(?:-\d+)*)-)?(?:opus|sonnet|haiku)(?:-(\d+(?:-\d+)*))?/.exec(s);
  if (claude) return (claude[2] ?? claude[1] ?? '0').split('-').map(Number);
  const cisla = /(\d+(?:\.\d+)*)/.exec(s.replace(/^gpt-image-?/, ''));
  return cisla ? cisla[1].split('.').map(Number) : [0];
}

function porovnej(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Novější model ze stejné řady (vyšší verze, při shodě pozdější vydání). */
export function novejsiZRady(soucasny: string, dostupne: ModelInfo[]): ModelInfo | undefined {
  if (!soucasny) return undefined;
  const r = rada(soucasny);
  const ted = dostupne.find(one => one.id === soucasny);
  let nej: ModelInfo | undefined;
  for (const m of dostupne) {
    if (m.id === soucasny || rada(m.id) !== r) continue;
    /* Datované snímky téhož modelu („…-20251001") nejsou novější verze */
    if (m.id.replace(/-\d{8}$/, '') === soucasny.replace(/-\d{8}$/, '')) continue;
    const v = porovnej(verze(m.id), verze(soucasny));
    const novejsi = v > 0 || (v === 0 && !!ted?.vydano && !!m.vydano && m.vydano > ted.vydano);
    if (!novejsi) continue;
    if (!nej || porovnej(verze(m.id), verze(nej.id)) > 0 || (porovnej(verze(m.id), verze(nej.id)) === 0 && m.vydano > nej.vydano)) nej = m;
  }
  return nej;
}

/* ---------------------------------------------------------------- stav */

function odlozene(): Set<string> {
  try { return new Set(JSON.parse(getSetting(ODLOZENE, '[]') || '[]')); } catch { return new Set(); }
}

export function stav(): StavModelu {
  const c = nactiCache();
  const precteno = new Map(ULOHY.map(u => [u.id, u.cti()]));
  const pouzity = (u: DefUlohy): string => precteno.get(u.id) || (u.zdedi ? precteno.get(u.zdedi) || '' : '');
  const odl = odlozene();
  const ulohy = ULOHY.map(u => {
    const p = pouzity(u);
    const dostupne = c.modely.filter(m => m.poskytovatel === u.poskytovatel);
    const n = novejsiZRady(p, dostupne);
    return {
      id: u.id, nazev: u.nazev, popis: u.popis, poskytovatel: u.poskytovatel,
      model: precteno.get(u.id) || '', zdedi: u.zdedi, pouzity: p,
      novejsi: n && !odl.has(`${u.id}:${n.id}`) ? n : undefined
    };
  });
  let zname: string[] = [];
  try { zname = JSON.parse(getSetting(ZNAME, '[]') || '[]'); } catch { zname = []; }
  const nove = zname.length ? c.modely.filter(m => !zname.includes(m.id)) : [];
  return { ulohy, dostupne: c.modely, zkontrolovano: c.kdy, chyba: c.chyba, nove };
}

export function nastav(uloha: string, model: string): StavModelu {
  const u = ULOHY.find(one => one.id === uloha);
  if (!u) throw new Error('Neznámá úloha.');
  const id = String(model ?? '').trim();
  if (!id && !u.zdedi) throw new Error('Tahle úloha potřebuje model.');
  u.zapis(id);
  return stav();
}

/** „Teď ne" u nabídky novějšího modelu pro úlohu. */
export function odloz(uloha: string, model: string): StavModelu {
  const s = odlozene();
  s.add(`${uloha}:${model}`);
  setSetting(ODLOZENE, JSON.stringify([...s]));
  return stav();
}

/** Nové modely viděny — zmizí z „Nové". */
export function videno(): StavModelu {
  setSetting(ZNAME, JSON.stringify(nactiCache().modely.map(m => m.id)));
  return stav();
}

/* ------------------------------------------------------- hlídání denně */

const DEN = 24 * 3600_000;
let casovac: NodeJS.Timeout | null = null;

/**
 * Jednou denně (a chvíli po startu) se zeptá poskytovatelů. Když se pro
 * některou úlohu objeví novější model ze stejné řady, dá vědět — systémovou
 * notifikací a událostí pro okno.
 */
export async function zkontroluj(upozornit = true): Promise<StavModelu> {
  const pred = new Set(stav().ulohy.filter(u => u.novejsi).map(u => `${u.id}:${u.novejsi!.id}`));
  await obnovSeznam();
  /* Poprvé: všechno, co existuje, je „známé" — nehlásit celý katalog jako novinky */
  if (!getSetting(ZNAME, '')) setSetting(ZNAME, JSON.stringify(nactiCache().modely.map(m => m.id)));
  const ted = stav();
  const nabidky = ted.ulohy.filter(u => u.novejsi && !pred.has(`${u.id}:${u.novejsi.id}`));
  if (upozornit && nabidky.length) {
    const text = nabidky.map(u => `${u.nazev}: ${u.novejsi!.nazev}`).join(' · ');
    try { if (Notification.isSupported()) new Notification({ title: 'Vyšel novější model AI', body: text }).show(); } catch { /* bez notifikace */ }
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('modely:nove', { text });
  }
  return ted;
}

export function spustHlidani(): void {
  if (casovac) return;
  const posledni = Date.parse(nactiCache().kdy || '') || 0;
  const za = Math.max(60_000, posledni + DEN - Date.now());
  const kolo = () => { void zkontroluj().catch(() => undefined); };
  setTimeout(() => { kolo(); casovac = setInterval(kolo, DEN); }, za);
}

export const __test = { rada, verze, novejsiZRady, porovnej };
