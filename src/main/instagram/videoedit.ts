/**
 * Střih videa s titulky pro každý trh.
 *
 * ## Co to řeší
 *
 * Z jednoho natočeného záběru (nebo z několika kratších) má vzniknout reel
 * pro každý trh — stejný obraz, titulky v jazyce toho trhu, případně jiný
 * zvuk. Dělat to v cizím editoru znamená pětkrát ručně přepsat titulky,
 * pětkrát vyrenderovat a pětkrát si pohlídat, že se nespletl jazyk. Tohle
 * je přesně ta opakovaná práce, kterou má dělat program: časová osa se
 * nastaví jednou, texty se přeloží a videa se vykreslí na jeden klik.
 *
 * ## Proč se titulky kreslí v okně a ne ve ffmpegu
 *
 * ffmpeg umí vypálit titulky filtrem `subtitles` z `.ass`. Má to dvě
 * potíže, které se v praxi ukážou hned: **emoji** libass nakreslí jako
 * prázdné čtverečky (barevná emoji písma neumí spolehlivě dohledat) a
 * **náhled se rozchází s výsledkem**, protože okno kreslí titulek v CSS
 * a libass po svém. Kdo si v náhledu srovná text na dva řádky, dostane
 * ve videu tři.
 *
 * Proto titulky kreslí **okno na plátno** (Chromium umí barevná emoji
 * i lámání řádků) a sem přijdou hotové průhledné obrázky, které ffmpeg
 * jen přiloží na obraz filtrem `overlay`. Náhled a výsledek pak kreslí
 * tentýž kód, takže se nemohou rozejít.
 *
 * ## Jak se skládá obraz
 *
 * Záběry spojené střihem se slepí `concat`em, přechody mezi skupinami
 * dělá `xfade`. Zvuk se spojuje stejně (`acrossfade` tam, kde má obraz
 * přechod), jinak by po každém přechodu odešel o jeho délku napřed.
 * Časy titulků počítá `osa()` ze společného modulu — týž výpočet, jaký
 * v okně kreslí časovou osu.
 */
import { BrowserWindow, dialog, shell, app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, execFile } from 'child_process';
import { getDb, getSetting, setSetting } from '../db';
import { findFfmpeg } from '../media';
import { ask } from '../ai';
import { getSettings } from '../settings';
import * as store from './store';
import { galerie, pridejDoGalerie, upravGalerii } from './galerie';
import { doPng } from './obraz';
import {
  osa, delkaVidea, hlasitostOriginalu, klipyTrhu, zvukTrhu, textTitulku, potize, vyrez,
  POMERY, PRECHODY, prazdnyProjekt, MIN_KLIP, formatDef, VSTUPNI_PRIPONY
} from '../../shared/videoedit';
import type {
  VidProjekt, VidKlip, VidTitulek, VidZvuk, VidZnelka, VidPomer, VidFormat, VidGalerie, VidHudba
} from '../../shared/videoedit';

/* ---------- uložení projektu ---------- */

/**
 * Projekt se ukládá jako JSON k příspěvku.
 *
 * Rozepsat časovou osu do sloupců by znamenalo tři tabulky a migraci při
 * každé nové vlastnosti přechodu. Nic se v tom nevyhledává — vždycky se
 * čte celý projekt jednoho příspěvku — takže sloupce by nebyly k ničemu.
 */
export function projekt(postId: number): VidProjekt {
  const row = getDb().prepare('SELECT json FROM ig_video WHERE post_id = ?').get(postId) as any;
  if (!row?.json) return prazdnyProjekt(postId, zdrojovyJazyk());
  try {
    const p = JSON.parse(row.json) as VidProjekt;
    return { ...prazdnyProjekt(postId, zdrojovyJazyk()), ...p, postId };
  } catch {
    // Poškozený JSON nesmí zavřít celou obrazovku — radši prázdný projekt
    return prazdnyProjekt(postId, zdrojovyJazyk());
  }
}

export function saveProjekt(p: VidProjekt): VidProjekt {
  const cely: VidProjekt = { ...p, zmeneno: new Date().toISOString() };
  getDb().prepare(
    `INSERT INTO ig_video (post_id, json, updated_at) VALUES (?,?,datetime('now'))
     ON CONFLICT(post_id) DO UPDATE SET json = excluded.json, updated_at = datetime('now')`
  ).run(p.postId, JSON.stringify(cely));
  return cely;
}

function zdrojovyJazyk(): string {
  try {
    return store.sourceAccount()?.lang ?? 'CS';
  } catch {
    return 'CS';
  }
}

/* ---------- znělky ---------- */

/**
 * Videa, která se opakují u každého příspěvku — logo na začátek, odkaz na
 * e-shop na konec. Jsou součást galerie, takže je má i telefon.
 */
export function znelky(): VidZnelka[] {
  return galerie('video').map(z => ({ id: z.id, nazev: z.nazev, soubor: z.soubor, delka: z.delka, kam: z.kam ?? 'kamkoli' }));
}

export async function addZnelka(kam: VidZnelka['kam'] = 'kamkoli'): Promise<VidZnelka[]> {
  const okno = BrowserWindow.getFocusedWindow();
  const pick = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: 'Video na začátek nebo na konec',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videa', extensions: VSTUPNI_PRIPONY }]
  });
  for (const soubor of pick.canceled ? [] : pick.filePaths) pridejZnelku(await popis(soubor), kam);
  return znelky();
}

/** Vybrané video uloží mezi znělky. */
export function pridejZnelku(info: VidPopis, kam: VidZnelka['kam'] = 'kamkoli'): VidZnelka[] {
  povol(pridejDoGalerie('video', info.soubor, { delka: info.delka, kam }).soubor);
  return znelky();
}

export function saveZnelka(id: string, patch: Partial<VidZnelka>): VidZnelka[] {
  upravGalerii(id, patch);
  return znelky();
}

export function removeZnelka(id: string): VidZnelka[] {
  upravGalerii(id, { smazano: true });
  return znelky();
}

/** Přidá do galerie samolepky (PNG) nebo hudbu z počítače. Vrací celou galerii. */
export async function addDoGalerie(druh: 'nalepka' | 'hudba'): Promise<{ galerie: VidGalerie[]; potiz: string }> {
  const okno = BrowserWindow.getFocusedWindow();
  const pick = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: druh === 'nalepka' ? 'Obrázky PNG s průhledným pozadím' : 'Hudba pod video',
    properties: ['openFile', 'multiSelections'],
    filters: druh === 'nalepka' ? [{ name: 'PNG', extensions: ['png'] }]
      : [{ name: 'Zvuk', extensions: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg'] }]
  });
  const neprusvitne: string[] = [];
  for (const soubor of pick.canceled ? [] : pick.filePaths) {
    if (druh === 'hudba') { povol(pridejDoGalerie('hudba', soubor, { delka: (await popis(soubor)).delka }).soubor); continue; }
    const cil = path.join(app.getPath('temp'), path.basename(soubor));
    if (!await doPng(soubor, cil)) neprusvitne.push(path.basename(soubor));
    pridejDoGalerie('nalepka', cil);
    if (cil !== soubor) fs.rmSync(cil, { force: true });
  }
  return { galerie: galerie(), potiz: neprusvitne.length ? `${neprusvitne.join(', ')}: obrázek nemá průhledné pozadí, na videu bude vidět celý obdélník.` : '' };
}

/* ---------- výběr souborů a jejich vlastnosti ---------- */

/**
 * Soubory, které se smí posílat do okna k přehrání.
 *
 * Okno si video nemůže přečíst samo (nemá přístup k disku) a posílat
 * padesátimegabajtové video přes IPC jako base64 by sežralo paměť.
 * Servíruje se proto vlastním protokolem — a ten smí vydat jen soubor,
 * který si uživatel v aplikaci sám vybral. Jinak by stačila chyba
 * v okně a šel by přes něj přečíst kterýkoli soubor v počítači.
 */
const povolene = new Set<string>();

export function povol(soubor: string): void {
  if (soubor) povolene.add(path.resolve(soubor));
}

export function jePovolen(soubor: string): boolean {
  return povolene.has(path.resolve(soubor));
}

/** Po otevření projektu se povolí, co v něm už je — jinak by náhled zůstal prázdný. */
export function povolProjekt(p: VidProjekt): void {
  for (const k of p.klipy) povol(k.soubor);
  for (const t of Object.values(p.trhy ?? {})) {
    for (const k of t.klipy ?? []) povol(k.soubor);
    if (t.zvuk?.soubor) povol(t.zvuk.soubor);
  }
  for (const h of Object.values(p.hotovo ?? {})) povol(h.soubor);
  if (p.hudba?.soubor) povol(p.hudba.soubor);
  for (const z of galerie()) povol(z.soubor);
}

export interface VidPopis {
  soubor: string;
  delka: number;
  sirka: number;
  vyska: number;
  /** Má soubor zvukovou stopu? Bez toho by `atrim` spadl na neexistující stopě. */
  zvuk: boolean;
  /** Kodek obrazu, jak ho hlásí ffmpeg: `h264`, `hevc`, `prores`… */
  kodek?: string;
  /** Kodek zvuku. */
  kodekZvuku?: string;
  /**
   * Přehraje si tenhle soubor okno samo?
   *
   * Ffmpeg přečte skoro cokoli, ale **okno je prohlížeč** a ten umí jen
   * pár kodeků v pár schránkách. Video z iPhonu (HEVC v MOV), záznam
   * z kamery (.mts), ProRes ze střižny ani cokoli v .avi nebo .mkv se
   * v náhledu nepřehraje — zůstane černá plocha a vypadá to, že
   * aplikace nefunguje. Pro takové soubory se udělá náhledová kopie.
   */
  prehratelne?: boolean;
}

/**
 * Co si okno přehraje samo.
 *
 * Schránka i kodek musí sedět obojí: H.264 v `.mkv` prohlížeč nepřehraje,
 * i když kodek zná. Seznam je schválně úzký — co v něm není, dostane
 * náhledovou kopii, a ta vždycky funguje.
 */
export const PREHRATELNE_SCHRANKY = ['mp4', 'm4v', 'mov', 'webm'];
export const PREHRATELNE_OBRAZ = ['h264', 'vp8', 'vp9', 'av1'];
export const PREHRATELNE_ZVUK = ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le'];

export function umiOknoPrehrat(
  soubor: string,
  kodek: string | undefined,
  kodekZvuku: string | undefined
): boolean {
  const pripona = (/\.([a-z0-9]+)$/i.exec(soubor)?.[1] ?? '').toLowerCase();
  if (!PREHRATELNE_SCHRANKY.includes(pripona)) return false;
  if (kodek && !PREHRATELNE_OBRAZ.includes(kodek)) return false;
  if (kodekZvuku && !PREHRATELNE_ZVUK.includes(kodekZvuku)) return false;
  return true;
}

/**
 * Vlastnosti souboru se čtou z výpisu `ffmpeg -i`, ne z ffprobe.
 *
 * ffprobe bývá vedle ffmpegu, ale ne vždycky — a spolehnout se na druhý
 * program znamená, že polovina funkce spadne u někoho, kdo má jen ffmpeg.
 * Výpis `-i` obsahuje všechno potřebné a formát se nemění.
 */
async function popisFfmpeg(soubor: string): Promise<VidPopis> {
  const tool = await findFfmpeg();
  if (!tool.ok) throw new Error(tool.note);

  const text = await new Promise<string>(resolve => {
    execFile(tool.path, ['-hide_banner', '-i', soubor], { timeout: 20_000, maxBuffer: 4 << 20 },
      (_err, _out, stderr) => resolve(String(stderr ?? '')));
  });

  const d = /Duration:\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(text);
  const delka = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const v = /Stream #\d+:\d+[^\n]*: Video:[^\n]*?,\s*(\d{2,5})x(\d{2,5})/.exec(text);
  if (!v && delka === 0) {
    throw new Error(`Soubor „${path.basename(soubor)}" se nepodařilo přečíst jako video.`);
  }
  const kodek = /Stream #\d+:\d+[^\n]*: Video:\s*([a-z0-9_]+)/i.exec(text)?.[1]?.toLowerCase();
  const kodekZvuku = /Stream #\d+:\d+[^\n]*: Audio:\s*([a-z0-9_]+)/i.exec(text)?.[1]?.toLowerCase();
  return {
    soubor,
    delka,
    sirka: v ? Number(v[1]) : 0,
    vyska: v ? Number(v[2]) : 0,
    zvuk: /Stream #\d+:\d+[^\n]*: Audio:/.test(text),
    kodek,
    kodekZvuku,
    prehratelne: umiOknoPrehrat(soubor, kodek, kodekZvuku)
  };
}

/* ---------- kdo čte a vykresluje ---------- */

/**
 * Motor střihu. Na Macu ffmpeg, na iPhonu AVFoundation (`VideoStrih.swift`).
 *
 * Všechno ostatní — projekt, časy, překlad, znělky, co patří ke kterému
 * trhu — je společné; motor dostane hotový plán a cestu k výsledku.
 */
export interface VidMotor {
  popis(soubor: string): Promise<VidPopis>;
  vykresli(plan: VidPlan, cil: string, hlasPostup: (percent: number) => void): Promise<void>;
  stop(): void;
  /** Jen zvuk výsledku do souboru. Potřebuje ho náhled v iPhonu, kde okno neumí měnit hlasitost. */
  smichej?(plan: VidPlan, cil: string): Promise<boolean>;
}
let motor: VidMotor = { popis: popisFfmpeg, vykresli: vykresliFfmpeg, stop: stopFfmpeg };
export function nastavMotor(m: VidMotor): void { motor = m; }

export async function popis(soubor: string): Promise<VidPopis> {
  povol(soubor);
  return motor.popis(soubor);
}

/* ---------- náhledová kopie ---------- */

function nahledyDir(): string {
  const dir = path.join(nahravkyDir(), '..', 'nahledy');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Kopie souboru, kterou si okno přehraje.
 *
 * ## Proč vůbec
 *
 * Ffmpeg přečte skoro cokoli — HEVC z iPhonu, ProRes ze střižny, .mts
 * z kamery, .avi i .mkv. Okno je ale prohlížeč a ten z toho neumí nic.
 * Soubor se načetl, do střihu šel, jenže náhled zůstal černý a nešlo
 * nastavit ani začátek záběru. Vypadalo to, že aplikace video nebere.
 *
 * ## Co se s tím dělá
 *
 * Udělá se **náhledová kopie** v H.264: jednou, do mezipaměti, a vrací
 * se znovu, dokud se původní soubor nezmění. Střih i vykreslení pracují
 * dál s originálem — do výsledku jde plná kvalita, ne tahle kopie.
 *
 * Velikost se shora omezí na 1280 bodů. Náhled v okně je menší a
 * překódovat 4K z telefonu v plné velikosti trvá desítky vteřin, které
 * by se jen čekalo.
 */
export async function nahledVidea(soubor: string): Promise<string> {
  const stat = fs.existsSync(soubor) ? fs.statSync(soubor) : null;
  if (!stat) return soubor;

  let info: VidPopis;
  try { info = await popis(soubor); } catch { return soubor; }
  if (info.prehratelne) return soubor;

  const otisk = crypto.createHash('sha1')
    .update(`${path.resolve(soubor)}|${stat.size}|${Math.round(stat.mtimeMs)}`)
    .digest('hex').slice(0, 16);
  const cil = path.join(nahledyDir(), `${otisk}.mp4`);
  if (fs.existsSync(cil) && fs.statSync(cil).size > 0) { povol(cil); return cil; }

  const tool = await findFfmpeg();
  if (!tool.ok) return soubor;

  const args = [
    '-y', '-hide_banner', '-v', 'error',
    '-i', soubor,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
    /* Poměr stran zůstává — náhled se podle něj v okně měří */
    '-vf', "scale='min(1280,iw)':-2",
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    cil
  ];
  const hotovo = await new Promise<boolean>(resolve => {
    const proc = spawn(tool.path, args);
    proc.on('error', () => resolve(false));
    proc.on('close', code => resolve(code === 0));
  });
  if (!hotovo || !fs.existsSync(cil)) {
    /* Když se kopie nepovede, ať si okno zkusí originál — hůř už nebude */
    try { fs.rmSync(cil, { force: true }); } catch { /* nic */ }
    return soubor;
  }
  povol(cil);
  return cil;
}

export async function pickKlipy(): Promise<VidPopis[]> {
  const okno = BrowserWindow.getFocusedWindow();
  const pick = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: 'Vyber videa',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videa', extensions: VSTUPNI_PRIPONY }]
  });
  if (pick.canceled) return [];
  const out: VidPopis[] = [];
  for (const soubor of pick.filePaths) {
    try { out.push(await popis(soubor)); } catch { /* co nejde přečíst, se přeskočí */ }
  }
  return out;
}

export async function pickZvuk(): Promise<VidPopis | null> {
  const okno = BrowserWindow.getFocusedWindow();
  const pick = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: 'Vyber zvuk',
    properties: ['openFile'],
    filters: [{
      name: 'Zvuk a video',
      extensions: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', ...VSTUPNI_PRIPONY]
    }]
  });
  if (pick.canceled || pick.filePaths.length === 0) return null;
  return popis(pick.filePaths[0]);
}

/**
 * Nahrávka z mikrofonu. Okno nahrává (přístup k mikrofonu má prohlížeč,
 * ne hlavní proces) a sem posílá hotové bajty — tady se jen uloží pod
 * jménem, které nepřepíše předchozí pokus.
 */
export function saveNahravka(postId: number, lang: string, bytes: Uint8Array, pripona = 'webm'): VidPopis | null {
  const dir = path.join(nahravkyDir(), String(postId));
  fs.mkdirSync(dir, { recursive: true });
  const soubor = path.join(dir, `${lang}-${Date.now()}.${pripona}`);
  fs.writeFileSync(soubor, bytes);
  povol(soubor);
  return { soubor, delka: 0, sirka: 0, vyska: 0, zvuk: true };
}

function nahravkyDir(): string {
  if (process.platform === 'ios' as string) {
    const dir = path.join(app.getPath('userData'), 'videozvuk');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  const base = path.join(os.homedir(), 'Library', 'Application Support');
  const dir = fs.existsSync(base)
    ? path.join(base, 'Quentino App', 'videozvuk')
    : path.join(os.tmpdir(), 'quentino-videozvuk');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/* ---------- překlad titulků ---------- */

/**
 * Přeloží titulky do jazyků trhů.
 *
 * Titulek není věta v článku: musí se vejít do dvou řádků na telefonu
 * a přečíst se za dvě sekundy. Doslovný překlad bývá o třetinu delší
 * (němčina spolehlivě), přeteče přes obraz a nikdo ho nedočte. Proto se
 * v zadání říká, že **délka je součást zadání** a smí se kvůli ní
 * přeformulovat.
 *
 * Posílají se všechny titulky naráz a v jednom volání na jazyk — po
 * jednom by model neviděl souvislost a druhý titulek by nevěděl, že
 * navazuje na první.
 */
export async function prelozTitulky(postId: number, langs: string[]): Promise<VidProjekt> {
  const p = projekt(postId);
  const zdroj = p.zdroj;
  const zdrojoveTexty = p.titulky.map(t => textTitulku(t, zdroj, zdroj));
  if (zdrojoveTexty.every(t => !t)) throw new Error('Není co překládat — titulky jsou bez textu.');

  const trhy = store.listMarkets();
  const kam = langs.filter(l => l !== zdroj);
  if (kam.length === 0) throw new Error('Není kam překládat — vyber aspoň jeden další trh.');

  const model = getSettings().draftModel;
  for (const lang of kam) {
    const trh = trhy.find(t => t.lang === lang);
    const system = [
      'Překládáš titulky do krátkého videa pro e-shop s kravatami a pánskými doplňky.',
      `Cílový jazyk: ${trh?.label || lang}.`,
      trh?.note ? `Tón toho trhu: ${trh.note}` : '',
      'Pravidla:',
      '— Titulek se čte dvě sekundy na telefonu. Délka je součást zadání:',
      '  drž se počtu znaků originálu, i za cenu jiné formulace.',
      '— Emoji ponech tam, kde jsou, a ve stejném počtu.',
      '— Nepřidávej hashtagy, tečky na konci ani uvozovky.',
      '— Vrať JSON: {"texty":["…","…"]} se stejným počtem prvků jako vstup,',
      '  ve stejném pořadí. Prázdný vstup zůstane prázdný.'
    ].filter(Boolean).join('\n');

    const user = JSON.stringify({ texty: zdrojoveTexty });
    const raw = await ask(model, system, user, 2000);
    const json = vytahniJson(raw);
    const texty: string[] = Array.isArray(json?.texty) ? json.texty.map((t: any) => String(t ?? '')) : [];
    if (texty.length !== zdrojoveTexty.length) {
      throw new Error(`Překlad do ${lang} se vrátil v jiném počtu titulků (${texty.length} místo ${zdrojoveTexty.length}).`);
    }
    p.titulky.forEach((t, i) => {
      // Prázdný zdroj se nedoplňuje — jinak by se do prázdného titulku
      // vlila výplň, kterou model vymyslel
      if (!zdrojoveTexty[i]) return;
      t.texty = { ...t.texty, [lang]: texty[i] };
    });
  }
  return saveProjekt(p);
}

function vytahniJson(raw: string): any {
  const zacatek = raw.indexOf('{');
  const konec = raw.lastIndexOf('}');
  if (zacatek === -1 || konec <= zacatek) throw new Error('Odpověď nešla přečíst jako JSON.');
  return JSON.parse(raw.slice(zacatek, konec + 1));
}

/* ---------- stavba příkazu pro ffmpeg ---------- */

export interface VidOverlay {
  /** Cesta k průhlednému obrázku s titulkem, vykreslenému v okně. */
  soubor: string;
  od: number;
  do: number;
}

export interface VidPlan {
  klipy: { soubor: string; od: number; do: number; zvuk: boolean; zoom?: number; x?: number; y?: number; start?: number }[];
  /** Přechody a časy — spočítané `osa()`, ať se náhled a výsledek shodují. */
  prechody: { xfade: string; delka: number }[];
  overlays: VidOverlay[];
  sirka: number;
  vyska: number;
  delka: number;
  zvuk: VidZvuk;
  /** Má nahrazující zvuk vlastní vstup? Pak je to index v `-i`. */
  zvukVstup: number;
  /** Hlasitost zvuku ze záběrů; bez ní platí `zvuk.druh`. */
  original?: number;
  hudba?: VidHudba;
  /** V čem se vykresluje — rozhoduje o kodeku i o schránce. */
  format?: VidFormat;
}

/**
 * Filtr pro ffmpeg. Vrací se zvlášť, aby se dal zkoušet bez ffmpegu —
 * tady se totiž dělají chyby, které se na hotovém videu poznají pozdě
 * (posunutý titulek, zvuk odešlý o délku přechodů napřed).
 */
export function stavbaFiltru(plan: VidPlan): { filtr: string; video: string; audio: string } {
  const casti: string[] = [];
  const { sirka, vyska } = plan;

  /*
   * Každý záběr se nejdřív srovná na jeden formát. Bez toho `concat`
   * ani `xfade` nespojí dva soubory z různých telefonů — liší se
   * rozlišením, poměrem pixelu i počtem snímků a ffmpeg to odmítne
   * hláškou o neshodných vstupech.
   *
   * `increase` + `crop` je záměrně ořez, ne černé pruhy: reel s pruhy
   * vypadá jako omyl, kdežto ořez ze středu je to, co by člověk udělal
   * sám.
   */
  plan.klipy.forEach((k, i) => {
    /*
     * Přiblížení a posun výřezu. Dělá se **až po** srovnání na formát:
     * nejdřív se záběr ořízne na výsledný poměr ze středu (to je totéž,
     * co v okně dělá `object-fit: cover`), teprve pak se přiblíží a
     * posune. V opačném pořadí by se výřez u záběru na šířku a u záběru
     * na výšku choval pokaždé jinak a náhled by se s výsledkem rozešel.
     */
    const zoom = Math.max(1, Math.min(3, k.zoom ?? 1));
    const blizko = zoom > 1 || (k.x ?? 0) !== 0 || (k.y ?? 0) !== 0
      ? `scale=${Math.round(sirka * zoom)}:${Math.round(vyska * zoom)},`
        + `crop=${sirka}:${vyska}:`
        + `${Math.round(((sirka * zoom - sirka) / 2) * (1 + (k.x ?? 0)))}:`
        + `${Math.round(((vyska * zoom - vyska) / 2) * (1 + (k.y ?? 0)))},`
      : '';
    casti.push(
      `[${i}:v]trim=start=${k.od.toFixed(3)}:end=${k.do.toFixed(3)},setpts=PTS-STARTPTS,`
      + `scale=${sirka}:${vyska}:force_original_aspect_ratio=increase,crop=${sirka}:${vyska},`
      + blizko
      /*
       * `settb=AVTB` není kosmetika: `xfade` odmítne spojit dva proudy
       * s jiným časovým základem hláškou „First input link main timebase
       * do not match" a celý převod skončí bez jediného snímku. Rozejde
       * se to hned, jak jedna strana projde `concat`em (ten si základ
       * nastaví po svém) a druhá ne — tedy u prvního přechodu za tvrdým
       * střihem. Srovnáním na jeden základ u každého záběru i u každé
       * slepené skupiny to nemůže nastat.
       */
      + `fps=30,settb=AVTB,format=yuv420p,setsar=1[v${i}]`
    );
  });

  // Skupiny záběrů spojených střihem
  const grp: number[][] = [];
  plan.klipy.forEach((_k, i) => {
    const p = plan.prechody[i];
    if (i === 0 || (p && p.xfade && p.delka > 0)) grp.push([i]);
    else grp[grp.length - 1].push(i);
  });

  const labely: string[] = [];
  grp.forEach((g, gi) => {
    if (g.length === 1) { labely.push(`v${g[0]}`); return; }
    const vstupy = g.map(i => `[v${i}]`).join('');
    casti.push(`${vstupy}concat=n=${g.length}:v=1:a=0,settb=AVTB[g${gi}]`);
    labely.push(`g${gi}`);
  });

  /*
   * Přechody se řetězí: každý bere dosud slepený proud a další skupinu.
   * `offset` je čas v **dosavadním proudu**, kde přechod začne — tedy
   * přesně místo, kde nová skupina vstupuje do výsledku. Stejné číslo
   * spočítá `osa()` pro časovou osu v okně, takže se titulky s obrazem
   * nerozejdou.
   */
  let video = labely[0];
  let běh = delkaSkupiny(plan, grp[0]);
  for (let gi = 1; gi < grp.length; gi++) {
    const prechod = plan.prechody[grp[gi][0]];
    const d = prechod.delka;
    const offset = běh - d;
    const out = `x${gi}`;
    casti.push(
      `[${video}][${labely[gi]}]xfade=transition=${prechod.xfade}:duration=${d.toFixed(3)}`
      + `:offset=${Math.max(0, offset).toFixed(3)}[${out}]`
    );
    video = out;
    běh = offset + delkaSkupiny(plan, grp[gi]);
  }

  /*
   * Titulky. Obrázek je na celý formát, takže se přiloží na nulu —
   * o umístění a lámání řádků se postaralo okno, které ho kreslilo.
   */
  const prvniObrazek = plan.klipy.length;
  plan.overlays.forEach((o, i) => {
    const vstup = prvniObrazek + i;
    const out = `o${i}`;
    casti.push(
      `[${video}][${vstup}:v]overlay=0:0:eof_action=repeat`
      + `:enable='between(t,${o.od.toFixed(3)},${o.do.toFixed(3)})'[${out}]`
    );
    video = out;
  });

  /* Zvuk: až tři vrstvy — ze záběrů, vlastní (hlas) a hudba pod tím */
  const vrstvy: string[] = [];
  const original = plan.original ?? (plan.zvuk.druh === 'original' ? 1 : 0);
  if (original > 0) {
    /*
     * Zvuk ze záběrů. Kde má obraz přechod, musí se zvuk prolnout stejně
     * dlouho (`acrossfade`) — jinak je výsledný zvuk o součet všech
     * přechodů delší než obraz a od prvního přechodu jde slovo napřed.
     */
    plan.klipy.forEach((k, i) => {
      if (k.zvuk) {
        casti.push(
          `[${i}:a]atrim=start=${k.od.toFixed(3)}:end=${k.do.toFixed(3)},asetpts=PTS-STARTPTS,`
          + `aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${i}]`
        );
      } else {
        // Záběr bez zvuku (třeba znělka) by na neexistující stopě spadl
        const d = (k.do - k.od).toFixed(3);
        casti.push(
          `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`
        );
      }
    });
    const aLabely: string[] = [];
    grp.forEach((g, gi) => {
      if (g.length === 1) { aLabely.push(`a${g[0]}`); return; }
      casti.push(`${g.map(i => `[a${i}]`).join('')}concat=n=${g.length}:v=0:a=1[ag${gi}]`);
      aLabely.push(`ag${gi}`);
    });
    let audio = aLabely[0];
    for (let gi = 1; gi < grp.length; gi++) {
      const d = plan.prechody[grp[gi][0]].delka;
      const out = `ax${gi}`;
      casti.push(`[${audio}][${aLabely[gi]}]acrossfade=d=${d.toFixed(3)}:c1=tri:c2=tri[${out}]`);
      audio = out;
    }
    if (original !== 1) { casti.push(`[${audio}]volume=${original.toFixed(2)}[avol]`); audio = 'avol'; }
    vrstvy.push(audio);
  }
  if (plan.zvuk.druh === 'soubor' && plan.zvukVstup >= 0) {
    const od = Math.max(0, plan.zvuk.od ?? 0);
    const do_ = plan.zvuk.do && plan.zvuk.do > od ? plan.zvuk.do : od + plan.delka;
    const hlas = plan.zvuk.hlasitost ?? 1;
    /*
     * `apad` je tu kvůli krátké hudbě: bez něj by se video zkrátilo na
     * délku zvuku (`-shortest` platí pro celý výstup) a z osmnácti sekund
     * by zůstalo pět. Doplněné ticho je menší zlo než uříznutý obraz.
     */
    casti.push(
      `[${plan.zvukVstup}:a]atrim=start=${od.toFixed(3)}:end=${do_.toFixed(3)},asetpts=PTS-STARTPTS,`
      + `volume=${hlas.toFixed(2)},apad,atrim=duration=${plan.delka.toFixed(3)},`
      + `afade=t=out:st=${Math.max(0, plan.delka - 0.4).toFixed(3)}:d=0.4[a]`
    );
    vrstvy.push('a');
  }
  if (plan.hudba) {
    /* Vstup se opakuje dokola (`-stream_loop`), takže krátká skladba vystačí na celé video */
    const vstup = plan.klipy.length + plan.overlays.length + (plan.zvukVstup >= 0 ? 1 : 0);
    const konec = Math.min(1.5, plan.delka / 3);
    casti.push(
      `[${vstup}:a]atrim=start=${Math.max(0, plan.hudba.od).toFixed(3)},asetpts=PTS-STARTPTS,atrim=duration=${plan.delka.toFixed(3)},`
      + `aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${plan.hudba.hlasitost.toFixed(2)},`
      + `afade=t=in:d=${Math.min(0.4, plan.delka / 3).toFixed(3)},afade=t=out:st=${(plan.delka - konec).toFixed(3)}:d=${konec.toFixed(3)}[ah]`
    );
    vrstvy.push('ah');
  }

  let audio = vrstvy[0] ?? '';
  if (vrstvy.length > 1) {
    /*
     * `amix` každou vrstvu ztiší podle jejich počtu a po skončení jedné
     * zbytek zesílí. Všechny se proto doplní na stejnou délku a výsledek
     * se vrátí na původní hlasitost; přebuzení zachytí omezovač.
     */
    vrstvy.forEach((v, i) => casti.push(`[${v}]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad,atrim=duration=${plan.delka.toFixed(3)}[m${i}]`));
    casti.push(`${vrstvy.map((_v, i) => `[m${i}]`).join('')}amix=inputs=${vrstvy.length}:duration=longest:dropout_transition=0,`
      + `volume=${vrstvy.length},alimiter=limit=0.95:level=disabled[amix]`);
    audio = 'amix';
  }

  return { filtr: casti.join(';'), video, audio };
}

function delkaSkupiny(plan: VidPlan, g: number[]): number {
  return g.reduce((s, i) => s + (plan.klipy[i].do - plan.klipy[i].od), 0);
}

/**
 * Přepínače kodeku podle zvoleného formátu.
 *
 * Tři věci, na kterých to padá, když se odbydou:
 *
 *  * **`-tag:v hvc1` u HEVC** — bez téhle značky Apple soubor přehrát
 *    odmítne; QuickTime ukáže černou plochu a vypadá to na rozbité video,
 *  * **`faststart` jen u MP4 a MOV** — WebM ho nezná a ffmpeg by na něm
 *    skončil chybou,
 *  * **zvuk podle schránky** — AAC do MP4 a MOV, Opus do WebM. AAC ve
 *    WebM přehrávače tiše mlčí, takže by vyšlo video beze zvuku.
 */
export function kodekArgy(format: string | undefined): string[] {
  const def = formatDef(format);
  if (def.id === 'webm-vp9') {
    return [
      '-c:v', 'libvpx-vp9',
      /* Nulový bitrate znamená „řiď se jen kvalitou"; bez něj VP9 crf ignoruje */
      '-b:v', '0', '-crf', '32',
      /* Bez vláken na řádky trvá VP9 na dlouhém videu násobně déle */
      '-row-mt', '1',
      '-pix_fmt', 'yuv420p'
    ];
  }
  if (def.id === 'mp4-hevc' || def.id === 'mov-hevc') {
    return [
      '-c:v', 'libx265',
      '-tag:v', 'hvc1',
      '-preset', 'medium',
      '-crf', '24',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart'
    ];
  }
  /*
   * H.264 v `high` s `yuv420p`: Instagram si cokoli jiného převede sám
   * a obvykle hůř. `faststart` přesune hlavičku na začátek — bez ní
   * Meta u videa hlásí chyby řady 22070xx, protože si ho nedokáže
   * přehrát bez stažení celého souboru.
   */
  return [
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart'
  ];
}

/** Celý příkaz. Oddělené od spouštění, ať se dá zkoušet bez ffmpegu. */
export function ffmpegArgy(plan: VidPlan, cil: string): string[] {
  const args = ['-y', '-hide_banner'];
  for (const k of plan.klipy) args.push('-i', k.soubor);
  for (const o of plan.overlays) args.push('-i', o.soubor);
  if (plan.zvuk.druh === 'soubor' && plan.zvukVstup >= 0 && plan.zvuk.soubor) {
    args.push('-i', plan.zvuk.soubor);
  }
  if (plan.hudba) args.push('-stream_loop', '-1', '-i', plan.hudba.soubor);

  const { filtr, video, audio } = stavbaFiltru(plan);
  args.push('-filter_complex', filtr, '-map', `[${video}]`);
  if (audio) {
    const doWebm = formatDef(plan.format).id === 'webm-vp9';
    args.push('-map', `[${audio}]`,
      ...(doWebm
        ? ['-c:a', 'libopus', '-b:a', '128k']
        : ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000']));
  } else {
    args.push('-an');
  }

  args.push(
    ...kodekArgy(plan.format),
    '-r', '30',
    '-t', plan.delka.toFixed(3),
    cil
  );
  return args;
}

/* ---------- vykreslení ---------- */

export interface VidObrazek {
  /** Který titulek to je — kvůli času, který se bere z projektu. */
  id: string;
  /** PNG z plátna v okně, jako base64 bez hlavičky `data:`. */
  png: string;
}

let bezi: ReturnType<typeof spawn> | null = null;

export function stopRender(): void { motor.stop(); }

function stopFfmpeg(): void {
  try { bezi?.kill('SIGTERM'); } catch { /* už doběhlo */ }
  bezi = null;
}

function hlas(payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:videoStep', payload);
}

async function vykresliFfmpeg(plan: VidPlan, cil: string, hlasPostup: (percent: number) => void): Promise<void> {
  const tool = await findFfmpeg();
  if (!tool.ok) throw new Error(tool.note);
  const args = ffmpegArgy(plan, cil);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(tool.path, args);
    bezi = proc;
    let posledni = '';
    proc.stderr.on('data', chunk => {
      const text = String(chunk);
      posledni = text.trim().split('\n').pop() ?? posledni;
      const at = /time=\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(text);
      if (at) {
        const kde = Number(at[1]) * 3600 + Number(at[2]) * 60 + Number(at[3]);
        hlasPostup(Math.min(99, Math.round((kde / plan.delka) * 100)));
      }
    });
    proc.on('error', err => { bezi = null; reject(err); });
    proc.on('close', code => {
      bezi = null;
      if (code === 0) return resolve();
      /*
       * Hláška ffmpegu je konkrétnější než cokoli, co bychom vymysleli —
       * jen se zkrátí, aby se vešla do okna.
       */
      reject(new Error(`ffmpeg skončil s chybou (${code}): ${posledni.slice(0, 240)}`));
    });
  });
}

/**
 * Vykreslí video pro jeden trh a přiloží ho k příspěvku jako médium
 * toho trhu.
 *
 * Obrázky s titulky posílá okno — pro každý trh jiné, protože je v nich
 * přeložený text. Ukládají se do složky, která se po dokončení uklidí.
 */
export async function vykresli(
  postId: number,
  lang: string,
  obrazky: VidObrazek[]
): Promise<VidProjekt> {
  const p = projekt(postId);
  const chyby = potize(p, [lang]);
  if (chyby.length > 0) throw new Error(chyby[0]);

  const klipy = klipyTrhu(p, lang);
  const rozmer = POMERY[p.pomer as VidPomer] ?? POMERY['9:16'];
  const { místa, delka } = osa(klipy);
  if (delka < MIN_KLIP) throw new Error('Video by nemělo žádnou délku.');

  const dir = path.join(nahravkyDir(), `titulky-${crypto.randomUUID()}`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    /* Obrázky s titulky na disk — ffmpeg je bere jako vstupy */
    const overlays: VidOverlay[] = [];
    for (const [i, obr] of obrazky.entries()) {
      const t = p.titulky.find(x => x.id === obr.id) ?? p.nalepky?.find(x => x.id === obr.id);
      if (!t || t.od >= delka) continue;
      const soubor = path.join(dir, `titulek-${i}.png`);
      fs.writeFileSync(soubor, Buffer.from(obr.png, 'base64'));
      overlays.push({ soubor, od: Math.max(0, t.od), do: Math.min(delka, t.do) });
    }

    /* Vlastnosti záběrů — hlavně jestli mají zvuk */
    const popisy = new Map<string, VidPopis>();
    for (const k of klipy) {
      if (!popisy.has(k.soubor)) popisy.set(k.soubor, await popis(k.soubor));
    }

    const zvuk = zvukTrhu(p, lang);
    const plan: VidPlan = {
      klipy: klipy.map((k, i) => {
        const v = vyrez(k);
        return {
          start: místa[i].start,
          soubor: k.soubor,
          od: Math.max(0, k.od),
          do: Math.max(k.od + MIN_KLIP, k.do),
          zvuk: !k.ticho && !!popisy.get(k.soubor)?.zvuk,
          zoom: v.zoom, x: v.x, y: v.y
        };
      }),
      prechody: klipy.map((k, i) => ({
        xfade: PRECHODY[k.prechod]?.xfade ?? '',
        delka: místa[i].prechod
      })),
      overlays,
      sirka: rozmer.sirka,
      vyska: rozmer.vyska,
      delka,
      zvuk,
      zvukVstup: zvuk.druh === 'soubor' && zvuk.soubor ? klipy.length + overlays.length : -1,
      original: hlasitostOriginalu(p, lang),
      hudba: p.hudba?.soubor ? p.hudba : undefined,
      format: p.format
    };

    const cil = vystup(postId, lang, p.format);
    await motor.vykresli(plan, cil, percent => hlas({ lang, percent }));

    povol(cil);
    p.hotovo = { ...p.hotovo, [lang]: { soubor: cil, kdy: new Date().toISOString(), delka } };
    const ulozeny = saveProjekt(p);
    /* Hotové video se hned stane médiem toho trhu, ať se dá publikovat */
    store.setPostMedia(postId, [{
      path: cil,
      mime: formatDef(p.format).mime,
      isVideo: true,
      width: rozmer.sirka,
      height: rozmer.vyska
    }], lang);
    hlas({ lang, percent: 100, hotovo: true });
    return ulozeny;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* úklid není kritický */ }
  }
}

/**
 * Zvuk hotového videa bez obrazu, pro náhled v iPhonu. Skládá ho tatáž
 * mašina, takže poměr hudby a řeči je slyšet přesně tak, jak vyjde.
 * Projekt se bere z okna — poslední tah posuvníkem ještě nemusí být uložený.
 */
export async function zvukNahledu(p: VidProjekt, lang: string): Promise<string> {
  if (!motor.smichej) return '';
  const klipy = klipyTrhu(p, lang);
  const { místa, delka } = osa(klipy);
  const zvuk = zvukTrhu(p, lang);
  const plan: VidPlan = {
    klipy: klipy.map((k, i) => ({ start: místa[i].start, soubor: k.soubor, od: Math.max(0, k.od), do: Math.max(k.od + MIN_KLIP, k.do), zvuk: !k.ticho })),
    prechody: klipy.map((k, i) => ({ xfade: PRECHODY[k.prechod]?.xfade ?? '', delka: místa[i].prechod })),
    overlays: [], sirka: 2, vyska: 2, delka, zvuk, zvukVstup: zvuk.druh === 'soubor' && zvuk.soubor ? 0 : -1,
    original: hlasitostOriginalu(p, lang), hudba: p.hudba?.soubor ? p.hudba : undefined
  };
  const otisk = crypto.createHash('sha1').update(JSON.stringify(plan)).digest('hex').slice(0, 16);
  const dir = path.join(nahravkyDir(), 'nahled');
  fs.mkdirSync(dir, { recursive: true });
  const cil = path.join(dir, `${otisk}.m4a`);
  if (fs.existsSync(cil)) return cil;
  for (const j of fs.readdirSync(dir)) { try { fs.unlinkSync(path.join(dir, j)); } catch { /* příště */ } }
  return await motor.smichej(plan, cil) ? cil : '';
}

function vystup(postId: number, lang: string, format?: string): string {
  const dir = path.join(nahravkyDir(), '..', 'videa', String(postId));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${lang}-${Date.now()}.${formatDef(format).pripona}`);
}

/* ---------- písma ---------- */

/**
 * Písma nainstalovaná v počítači.
 *
 * Titulky kreslí okno na plátno, takže písmo musí umět načíst **prohlížeč**,
 * ne ffmpeg. Vypisují se proto soubory z míst, kam systém písma ukládá, a
 * okno si z nich vyrobí `FontFace`. Sbírky (`.ttc`) se vynechávají — je
 * v nich víc řezů naráz a prohlížeč je takhle načíst neumí; kdo chce
 * zrovna takové písmo, nahraje si jeho `.otf` nebo `.ttf` sám.
 */
const pismaMista = () => process.platform === 'darwin'
  ? ['/System/Library/Fonts', '/Library/Fonts', path.join(os.homedir(), 'Library', 'Fonts')]
  : process.platform === 'win32'
    ? ['C:\\Windows\\Fonts', path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'Windows', 'Fonts')]
    : ['/usr/share/fonts', '/usr/local/share/fonts', path.join(os.homedir(), '.local', 'share', 'fonts')];

const PISMA_PRIPONY = ['.otf', '.ttf', '.woff2', '.woff'];

export interface VidPismo {
  /** Název rodiny, jak se ukáže v nabídce i jak se zaregistruje v okně. */
  nazev: string;
  soubor: string;
  /** Vlastní nahrané písmo se v seznamu drží navrchu. */
  vlastni?: boolean;
}

const VLASTNI_PISMA = 'igVideoPisma';

function projdiPisma(dir: string, hloubka = 0): string[] {
  if (hloubka > 2) return [];
  let polozky: string[] = [];
  try { polozky = fs.readdirSync(dir); } catch { return []; }
  const out: string[] = [];
  for (const jmeno of polozky) {
    const cela = path.join(dir, jmeno);
    let stat: fs.Stats;
    try { stat = fs.statSync(cela); } catch { continue; }
    if (stat.isDirectory()) { out.push(...projdiPisma(cela, hloubka + 1)); continue; }
    if (PISMA_PRIPONY.includes(path.extname(jmeno).toLowerCase())) out.push(cela);
  }
  return out;
}

/** Z „Montserrat-SemiBold.ttf" udělá „Montserrat SemiBold". */
function nazevPisma(soubor: string): string {
  return path.basename(soubor, path.extname(soubor))
    .replace(/[_]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function vlastniPisma(): VidPismo[] {
  try {
    const list = JSON.parse(getSetting(VLASTNI_PISMA, '[]') ?? '[]');
    return Array.isArray(list) ? list.filter((f: any) => f?.soubor).map((f: any) => ({ ...f, vlastni: true })) : [];
  } catch { return []; }
}

export function pisma(): VidPismo[] {
  const vlastni = vlastniPisma();

  const systemove: VidPismo[] = [];
  const videno = new Set(vlastni.map(f => f.nazev));
  for (const dir of pismaMista()) {
    for (const soubor of projdiPisma(dir)) {
      const nazev = nazevPisma(soubor);
      if (!nazev || videno.has(nazev)) continue;
      videno.add(nazev);
      systemove.push({ nazev, soubor });
    }
  }
  systemove.sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs'));
  for (const f of [...vlastni, ...systemove]) povol(f.soubor);
  return [...vlastni, ...systemove];
}

/** Nahrání vlastního písma — třeba firemního, které v systému není. */
export async function addPismo(): Promise<VidPismo[]> {
  const okno = BrowserWindow.getFocusedWindow();
  const pick = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: 'Vyber soubor s písmem',
    properties: ['openFile'],
    filters: [{ name: 'Písma', extensions: ['otf', 'ttf', 'woff2', 'woff'] }]
  });
  if (pick.canceled || pick.filePaths.length === 0) return pisma();
  pridejPismo(pick.filePaths[0]);
  return pisma();
}

export function pridejPismo(soubor: string): void {
  const list = vlastniPisma();
  if (!list.some(f => f.soubor === soubor)) {
    list.unshift({ nazev: nazevPisma(soubor), soubor, vlastni: true });
    setSetting(VLASTNI_PISMA, JSON.stringify(list));
  }
  povol(soubor);
}

/** Adresa, pod kterou si okno písmo načte vlastním protokolem. */
export function pismoSoubor(soubor: string): string {
  povol(soubor);
  return soubor;
}

/* ---------- uložení na disk ---------- */

/**
 * Hotové video k sobě na disk, bez publikování.
 *
 * Ne všechno, co se sestříhá, jde na Instagram. Stejné video se hodí do
 * e-shopu, do newsletteru nebo ho chce někdo jen vidět dřív, než se
 * zveřejní. Dostat ho z aplikace ven by jinak znamenalo hledat ho
 * v datech aplikace — cesta, kterou nikdo nezná a znát nemá.
 */
/**
 * Jméno souboru i s příponou podle toho, **čím se vykreslilo**.
 *
 * Přípona se bere z hotového souboru, ne z nastavení projektu: kdo
 * vykreslil v MP4 a pak přepnul na WebM, má na disku pořád to MP4 — a
 * uložit ho pod jménem `.webm` by znamenalo soubor, který se nikde
 * neotevře.
 */
export function nazevSouboru(postId: number, lang: string, pripona = 'mp4'): string {
  let zaklad = '';
  try {
    const post = store.getPost(postId);
    zaklad = String(post?.planTitle || '').trim() || String(post?.brief || '').split('\n')[0].trim();
  } catch { /* název je jen pohodlí, bez něj se použije číslo */ }
  /*
   * Diakritika a mezery se ze jména vyhodí. Takový soubor se dá poslat,
   * nahrát i zabalit bez uvozovek a nerozbije se cestou přes web ani
   * přes příkazovou řádku — totéž pravidlo jako u balíčků aplikace.
   */
  const cisty = zaklad
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${cisty || `prispevek-${postId}`}-${lang}.${pripona}`;
}

/** Přípona hotového souboru — ta skutečná, ne ta zamýšlená. */
function priponaHotoveho(soubor: string): string {
  const m = /\.([a-z0-9]{2,5})$/i.exec(String(soubor || ''));
  return m ? m[1].toLowerCase() : 'mp4';
}

/** Uloží video jednoho trhu tam, kam uživatel ukáže. */
export async function ulozVideo(postId: number, lang: string): Promise<string> {
  const hotovo = projekt(postId).hotovo?.[lang];
  if (!hotovo?.soubor || !fs.existsSync(hotovo.soubor)) {
    throw new Error(`Pro trh ${lang} zatím žádné vykreslené video není.`);
  }
  const okno = BrowserWindow.getFocusedWindow();
  const pripona = priponaHotoveho(hotovo.soubor);
  const kam = await dialog.showSaveDialog(okno ?? undefined as any, {
    title: `Uložit video pro ${lang}`,
    defaultPath: path.join(app.getPath('downloads'), nazevSouboru(postId, lang, pripona)),
    filters: [{ name: 'Video', extensions: [pripona] }]
  });
  if (kam.canceled || !kam.filePath) return '';
  fs.copyFileSync(hotovo.soubor, kam.filePath);
  return kam.filePath;
}

/**
 * Uloží všechna vykreslená videa do jedné složky.
 *
 * Po jednom by to u pěti trhů znamenalo pětkrát projít dialogem a
 * pětkrát vymyslet jméno — přitom jde pokaždé o totéž video v jiném
 * jazyce. Jména se proto odvodí od názvu příspěvku a jazyka.
 */
export async function ulozVidea(postId: number, langs?: string[]): Promise<string[]> {
  const hotovo = projekt(postId).hotovo ?? {};
  const kandidati = (langs && langs.length ? langs : Object.keys(hotovo))
    .filter(lang => hotovo[lang]?.soubor && fs.existsSync(hotovo[lang].soubor));
  if (kandidati.length === 0) throw new Error('Zatím není vykreslené žádné video.');

  const okno = BrowserWindow.getFocusedWindow();
  const kam = await dialog.showOpenDialog(okno ?? undefined as any, {
    title: 'Kam uložit videa',
    defaultPath: app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (kam.canceled || kam.filePaths.length === 0) return [];

  const out: string[] = [];
  for (const lang of kandidati) {
    const pripona = priponaHotoveho(hotovo[lang].soubor);
    const jmeno = nazevSouboru(postId, lang, pripona);
    let cil = path.join(kam.filePaths[0], jmeno);
    // Starší soubor se nepřepíše — nikdo nečeká, že uložení něco smaže
    for (let i = 2; fs.existsSync(cil); i++) {
      cil = path.join(kam.filePaths[0], jmeno.replace(new RegExp(`\\.${pripona}$`), `-${i}.${pripona}`));
    }
    fs.copyFileSync(hotovo[lang].soubor, cil);
    out.push(cil);
  }
  return out;
}

/** Ukáže hotové video ve správci souborů. */
export function ukazVideo(postId: number, lang: string): boolean {
  const hotovo = projekt(postId).hotovo?.[lang];
  if (!hotovo?.soubor || !fs.existsSync(hotovo.soubor)) return false;
  shell.showItemInFolder(hotovo.soubor);
  return true;
}

/**
 * Příspěvek založený rovnou ze střihu.
 *
 * Projekt se ukládá k číslu příspěvku, takže nějaký existovat musí —
 * ale nutit člověka, aby ho nejdřív založil a teprve pak hledal tlačítko
 * v médiích, je práce navíc za nic. Název se vyplní, aby se takový
 * příspěvek dal v seznamu poznat; bez něj by v plánu stálo „Bez názvu".
 */
export function novyVideoPrispevek(): number {
  return store.createPost({
    kind: 'new',
    origin: 'hand',
    planTitle: 'Video s titulky'
  });
}

/** Přepínač „reel jen do reelů, nebo i do mřížky profilu". */
export function setDoMrizky(postId: number, on: boolean): VidProjekt {
  const p = projekt(postId);
  p.doMrizky = on;
  store.setPostFeed(postId, on);
  return saveProjekt(p);
}

export const __test = {
  stavbaFiltru, ffmpegArgy, kodekArgy, vytahniJson, nazevSouboru, priponaHotoveho, umiOknoPrehrat
};

export type { VidProjekt, VidKlip, VidTitulek, VidZvuk, VidZnelka };
export { delkaVidea };
