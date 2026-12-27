/**
 * Štítky produktů — formáty, prací symboly, obsah a rozvržení.
 *
 * Patrik (26. 12.): „zruš tisk štítků v katalogu produktů, udělej ho
 * samostatně… pro termotiskárnu i na štítky na A4… prací symboly, materiál,
 * velikost, libovolný text, Vyrobeno v…, logo e-shopu a QR kód podle
 * produktu a varianty… na všech rozměrech uhledné, designově čisté
 * a čitelné… možnost nastavit další rozměry s automatickým rozložením".
 *
 * Tady je všechno, co musí sedět stejně v okně (náhled) i při tisku:
 * rozměry, symboly a hlavně **rozvržení** — jedna funkce, která z rozměru
 * štítku a obsahu spočítá, kde co bude. Kreslí se pak na plátno v okně;
 * hlavní proces dostane hotové obrázky.
 */

/* ---------- formáty ---------- */

export interface StitekFormat {
  id: string;
  nazev: string;
  /** Termotiskárna (role), nebo arch A4 do běžné tiskárny */
  druh: 'termo' | 'a4';
  /** Rozměr jednoho štítku v mm */
  sirka: number;
  vyska: number;
  tvar: 'obdelnik' | 'kruh';
  /** Arch A4: mřížka a okraje (mm) */
  a4?: { sloupcu: number; radku: number; okrajX: number; okrajY: number; mezeraX: number; mezeraY: number };
  /** Vlastní formát (dá se upravit a smazat) */
  vlastni?: boolean;
  /** Poznámka k formátu („Gigaprint 24 ks/A4") */
  popis?: string;
}

/**
 * Archy z Gigaprintu na stránce produktu neuvádějí okraje ani rozteč —
 * 3 × 70 mm i 5 × 42 mm ale vyplní šířku A4 přesně (210 mm) a 8 × 37 mm,
 * 13 × 22,84 mm výšku skoro přesně (296 mm, 296,9 mm). Jsou to tedy archy
 * „na spad" bez mezer; zbytek výšky se rozdělí nahoru a dolů. Kdyby
 * tiskárna tiskla posunutě, srovná to posun A4 v Tiskárně štítků.
 */
export const FORMATY: StitekFormat[] = [
  { id: 't-40x30', nazev: '40 × 30 mm', druh: 'termo', sirka: 40, vyska: 30, tvar: 'obdelnik' },
  { id: 't-50x30', nazev: '50 × 30 mm', druh: 'termo', sirka: 50, vyska: 30, tvar: 'obdelnik' },
  { id: 't-20x10', nazev: '20 × 10 mm', druh: 'termo', sirka: 20, vyska: 10, tvar: 'obdelnik' },
  { id: 't-45x70', nazev: '45 × 70 mm', druh: 'termo', sirka: 45, vyska: 70, tvar: 'obdelnik' },
  { id: 't-100x150', nazev: '100 × 150 mm', druh: 'termo', sirka: 100, vyska: 150, tvar: 'obdelnik' },
  { id: 't-50kruh', nazev: '50 mm kulatý', druh: 'termo', sirka: 50, vyska: 50, tvar: 'kruh' },
  { id: 'a4-4', nazev: '4 na A4', popis: '105 × 148,5 mm', druh: 'a4', sirka: 105, vyska: 148.5, tvar: 'obdelnik',
    a4: { sloupcu: 2, radku: 2, okrajX: 0, okrajY: 0, mezeraX: 0, mezeraY: 0 } },
  { id: 'a4-8', nazev: '8 na A4', popis: '105 × 74,25 mm', druh: 'a4', sirka: 105, vyska: 74.25, tvar: 'obdelnik',
    a4: { sloupcu: 2, radku: 4, okrajX: 0, okrajY: 0, mezeraX: 0, mezeraY: 0 } },
  { id: 'a4-16', nazev: '16 na A4', popis: '105 × 37,1 mm', druh: 'a4', sirka: 105, vyska: 37.125, tvar: 'obdelnik',
    a4: { sloupcu: 2, radku: 8, okrajX: 0, okrajY: 0, mezeraX: 0, mezeraY: 0 } },
  { id: 'a4-24', nazev: '24 na A4', popis: '70 × 37 mm (Gigaprint)', druh: 'a4', sirka: 70, vyska: 37, tvar: 'obdelnik',
    a4: { sloupcu: 3, radku: 8, okrajX: 0, okrajY: 0.5, mezeraX: 0, mezeraY: 0 } },
  { id: 'a4-65', nazev: '65 na A4', popis: '42 × 22,84 mm (Gigaprint)', druh: 'a4', sirka: 42, vyska: 22.84, tvar: 'obdelnik',
    a4: { sloupcu: 5, radku: 13, okrajX: 0, okrajY: 0.04, mezeraX: 0, mezeraY: 0 } }
];

export const A4 = { sirka: 210, vyska: 297 };

export function policekNaArchu(f: StitekFormat): number {
  return f.a4 ? f.a4.sloupcu * f.a4.radku : 1;
}

/** Levý horní roh políčka (0 = první) na archu A4, v mm */
export function poziceNaArchu(f: StitekFormat, index: number): { x: number; y: number } {
  const a = f.a4!;
  const s = index % a.sloupcu;
  const r = Math.floor(index / a.sloupcu) % a.radku;
  return { x: a.okrajX + s * (f.sirka + a.mezeraX), y: a.okrajY + r * (f.vyska + a.mezeraY) };
}

/** Vlastní formát z formuláře → platný formát (rozumné meze, mřížka se vejde na A4) */
export function normalizujFormat(v: Partial<StitekFormat>): StitekFormat {
  const cislo = (x: unknown, min: number, max: number, vych: number) => {
    const n = Number(String(x ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : vych;
  };
  const druh = v.druh === 'a4' ? 'a4' : 'termo';
  const sirka = cislo(v.sirka, 10, druh === 'a4' ? 210 : 120, 50);
  const vyska = cislo(v.vyska, 8, druh === 'a4' ? 297 : 200, 30);
  const f: StitekFormat = {
    id: String(v.id || `v-${Date.now().toString(36)}`),
    nazev: String(v.nazev || '').trim() || `${String(sirka).replace('.', ',')} × ${String(vyska).replace('.', ',')} mm`,
    druh, sirka, vyska, tvar: v.tvar === 'kruh' ? 'kruh' : 'obdelnik', vlastni: true,
    popis: v.popis ? String(v.popis) : undefined
  };
  if (druh === 'a4') {
    const a = v.a4 ?? {} as NonNullable<StitekFormat['a4']>;
    const mezeraX = cislo(a.mezeraX, 0, 30, 0) || 0;
    const mezeraY = cislo(a.mezeraY, 0, 30, 0) || 0;
    const vejdeSeX = Math.max(1, Math.floor((A4.sirka + mezeraX + 0.01) / (sirka + mezeraX)));
    const vejdeSeY = Math.max(1, Math.floor((A4.vyska + mezeraY + 0.01) / (vyska + mezeraY)));
    const sloupcu = Math.min(vejdeSeX, Math.max(1, Math.round(Number(a.sloupcu) || vejdeSeX)));
    const radku = Math.min(vejdeSeY, Math.max(1, Math.round(Number(a.radku) || vejdeSeY)));
    const zbyvaX = A4.sirka - (sloupcu * sirka + (sloupcu - 1) * mezeraX);
    const zbyvaY = A4.vyska - (radku * vyska + (radku - 1) * mezeraY);
    /* Okraj neuvedený = mřížka na střed archu */
    const okrajX = a.okrajX !== undefined && String(a.okrajX) !== '' ? Math.min(Math.max(0, Number(a.okrajX) || 0), Math.max(0, zbyvaX)) : Math.max(0, zbyvaX / 2);
    const okrajY = a.okrajY !== undefined && String(a.okrajY) !== '' ? Math.min(Math.max(0, Number(a.okrajY) || 0), Math.max(0, zbyvaY)) : Math.max(0, zbyvaY / 2);
    f.a4 = { sloupcu, radku, okrajX, okrajY, mezeraX, mezeraY };
  }
  return f;
}

/* ---------- prací symboly ---------- */

export type PeceSkupina = 'prani' | 'beleni' | 'buben' | 'suseni' | 'zehleni' | 'cisteni';

export const SKUPINY_PECE: { id: PeceSkupina; nazev: string }[] = [
  { id: 'prani', nazev: 'Praní' },
  { id: 'beleni', nazev: 'Bělení' },
  { id: 'buben', nazev: 'Sušení v bubnu' },
  { id: 'suseni', nazev: 'Přirozené sušení' },
  { id: 'zehleni', nazev: 'Žehlení' },
  { id: 'cisteni', nazev: 'Profesionální čištění' }
];

/**
 * Symbol jako tahy v poli 24 × 24: `d` = cesty (obrys), `plne` = vyplněné
 * cesty (tečky), `text` = písmeno nebo teplota uprostřed. Kreslí se na plátno
 * i do SVG ze stejných dat, takže náhled a tisk vypadají stejně.
 */
export interface PeceSymbol {
  id: string;
  skupina: PeceSkupina;
  nazev: string;
  /** Vysvětlivka v aplikaci (na štítku je jen symbol) */
  popis: string;
  d: string[];
  plne?: string[];
  text?: { t: string; x: number; y: number; vel: number };
}

const VANA = 'M2.6 7.4 L5.2 19.2 H18.8 L21.4 7.4';
const VLNA = 'M2.6 7.4 Q4.5 5.6 6.4 7.4 T10.2 7.4 T14 7.4 T17.8 7.4 T21.4 7.4';
const KRIZ = 'M3 3.5 L21 21.5 M21 3.5 L3 21.5';
const TROJUHELNIK = 'M12 3.2 L21.6 20.2 H2.4 Z';
const CTVEREC = 'M3.2 3.2 H20.8 V20.8 H3.2 Z';
const KRUH_V_CTVERCI = 'M19 12 A7 7 0 1 1 5 12 A7 7 0 1 1 19 12 Z';
const KRUH = 'M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z';
const ZEHLICKA = 'M2.6 18.6 H21.4 L20.4 11.4 Q19.9 8.6 17.2 8.6 H8.4 Q5.4 8.6 4.2 12 Z M10.4 8.6 Q10.4 5.4 13.2 5.4 H18.6';
const tecka = (x: number, y: number, r = 1.15) => `M${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} A${r} ${r} 0 1 1 ${x + r} ${y} Z`;
const pruhy = (n: number) => n === 1 ? ['M5 21.8 H19'] : n === 2 ? ['M5 21.2 H19', 'M5 23.2 H19'] : [];

const prani = (t: number, setrne = 0): PeceSymbol => ({
  id: `prani-${t}${setrne ? `-${setrne}` : ''}`, skupina: 'prani',
  nazev: `Praní ${t} °C${setrne === 1 ? ', šetrně' : setrne === 2 ? ', velmi šetrně' : ''}`,
  popis: `Pračka, nejvýš ${t} °C${setrne === 1 ? ' — šetrný program (nižší otáčky)' : setrne === 2 ? ' — velmi šetrný program (vlna, hedvábí)' : ' — běžný program'}.`,
  d: [VANA, VLNA, ...pruhy(setrne)], text: { t: String(t), x: 12, y: 15.6, vel: 6.6 }
});

export const PECE: PeceSymbol[] = [
  prani(95), prani(60), prani(40), prani(40, 1), prani(30), prani(30, 1), prani(30, 2),
  { id: 'prani-rucni', skupina: 'prani', nazev: 'Ruční praní', popis: 'Jen ruční praní ve vlažné vodě (nejvýš 40 °C), nemačkat, neždímat.',
    d: [VANA, VLNA, 'M8.4 17.6 V12.6 Q8.4 11.6 9.4 11.6 Q10.4 11.6 10.4 12.6 V15 M10.4 12.2 Q10.4 11.2 11.4 11.2 Q12.4 11.2 12.4 12.2 V15 M12.4 12.6 Q12.4 11.6 13.4 11.6 Q14.4 11.6 14.4 12.6 V16 Q14.4 17.6 12.6 17.6 H8.4'] },
  { id: 'prani-ne', skupina: 'prani', nazev: 'Neprat', popis: 'Neprat ve vodě — jen profesionální čištění.', d: [VANA, VLNA, KRIZ] },

  { id: 'beleni-ano', skupina: 'beleni', nazev: 'Bělit lze', popis: 'Lze použít jakékoli bělidlo.', d: [TROJUHELNIK] },
  { id: 'beleni-kyslik', skupina: 'beleni', nazev: 'Bělit jen bez chloru', popis: 'Jen kyslíková bělidla, žádný chlor.',
    d: [TROJUHELNIK, 'M9.2 18.6 L13.6 9.8', 'M12.8 18.6 L16.2 12'] },
  { id: 'beleni-ne', skupina: 'beleni', nazev: 'Nebělit', popis: 'Nepoužívat žádná bělidla.', d: [TROJUHELNIK, KRIZ] },

  { id: 'buben-2', skupina: 'buben', nazev: 'Sušička, normální teplota', popis: 'Lze sušit v sušičce na normální teplotu.',
    d: [CTVEREC, KRUH_V_CTVERCI], plne: [tecka(9.8, 12), tecka(14.2, 12)] },
  { id: 'buben-1', skupina: 'buben', nazev: 'Sušička, nízká teplota', popis: 'Lze sušit v sušičce jen na nízkou teplotu (šetrně).',
    d: [CTVEREC, KRUH_V_CTVERCI], plne: [tecka(12, 12)] },
  { id: 'buben-ne', skupina: 'buben', nazev: 'Nesušit v sušičce', popis: 'Nesušit v bubnové sušičce.', d: [CTVEREC, KRUH_V_CTVERCI, KRIZ] },

  { id: 'suseni-snura', skupina: 'suseni', nazev: 'Sušit na šňůře', popis: 'Pověsit a nechat uschnout na šňůře.', d: [CTVEREC, 'M3.4 4.2 Q12 12.6 20.6 4.2'] },
  { id: 'suseni-nalezato', skupina: 'suseni', nazev: 'Sušit naležato', popis: 'Sušit rozložené naležato (nepověšené) — drží tvar.', d: [CTVEREC, 'M6.2 12 H17.8'] },
  { id: 'suseni-odkapat', skupina: 'suseni', nazev: 'Nechat okapat', popis: 'Neždímat, pověsit mokré a nechat okapat.', d: [CTVEREC, 'M8.4 7 V17', 'M12 7 V17', 'M15.6 7 V17'] },
  { id: 'suseni-stin', skupina: 'suseni', nazev: 'Sušit ve stínu', popis: 'Sušit mimo přímé slunce.', d: [CTVEREC, 'M3.2 9.2 L9.2 3.2', 'M3.2 13.2 L13.2 3.2'] },

  { id: 'zehleni-3', skupina: 'zehleni', nazev: 'Žehlit do 200 °C', popis: 'Žehlit na vysokou teplotu (bavlna, len).', d: [ZEHLICKA], plne: [tecka(8.6, 14.6, 1), tecka(12.4, 14.6, 1), tecka(16.2, 14.6, 1)] },
  { id: 'zehleni-2', skupina: 'zehleni', nazev: 'Žehlit do 150 °C', popis: 'Žehlit na střední teplotu (vlna, polyester).', d: [ZEHLICKA], plne: [tecka(10.4, 14.6, 1), tecka(14.4, 14.6, 1)] },
  { id: 'zehleni-1', skupina: 'zehleni', nazev: 'Žehlit do 110 °C', popis: 'Žehlit na nízkou teplotu bez páry (hedvábí, syntetika).', d: [ZEHLICKA], plne: [tecka(12.4, 14.6, 1)] },
  { id: 'zehleni-ne', skupina: 'zehleni', nazev: 'Nežehlit', popis: 'Nežehlit ani nenapařovat.', d: [ZEHLICKA, KRIZ] },

  { id: 'cisteni-p', skupina: 'cisteni', nazev: 'Chemické čištění (P)', popis: 'Profesionální chemické čištění v běžných rozpouštědlech.', d: [KRUH], text: { t: 'P', x: 12, y: 15.9, vel: 11 } },
  { id: 'cisteni-f', skupina: 'cisteni', nazev: 'Chemické čištění (F)', popis: 'Profesionální čištění jen v uhlovodíkových rozpouštědlech (šetrné).', d: [KRUH], text: { t: 'F', x: 12, y: 15.9, vel: 11 } },
  { id: 'cisteni-w', skupina: 'cisteni', nazev: 'Profesionální mokré čištění (W)', popis: 'Profesionální mokré čištění.', d: [KRUH], text: { t: 'W', x: 12, y: 15.9, vel: 10 } },
  { id: 'cisteni-ne', skupina: 'cisteni', nazev: 'Nečistit chemicky', popis: 'Nedávat do chemické čistírny.', d: [KRUH, KRIZ] }
];

export const peceId = (id: string) => PECE.find(p => p.id === id) ?? null;

/** Výběr symbolů v pořadí podle normy (praní → bělení → sušení → žehlení → čištění), z každé skupiny nejvýš jeden */
export function seradPece(ids: string[]): string[] {
  const out: string[] = [];
  for (const s of SKUPINY_PECE) {
    const v = ids.map(peceId).filter((p): p is PeceSymbol => !!p && p.skupina === s.id);
    if (v.length) out.push(v[v.length - 1].id);
  }
  return out;
}

/** SVG jednoho symbolu (pro rozhraní i pro tisk) */
export function peceSvg(id: string, tah = 1.6): string {
  const p = peceId(id);
  if (!p) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${tah}" stroke-linejoin="round" stroke-linecap="round">`
    + p.d.map(d => `<path d="${d}"/>`).join('')
    + (p.plne ?? []).map(d => `<path d="${d}" fill="currentColor" stroke="none"/>`).join('')
    + (p.text ? `<text x="${p.text.x}" y="${p.text.y}" text-anchor="middle" font-size="${p.text.vel}" font-weight="700" font-family="Helvetica, Arial, sans-serif" fill="currentColor" stroke="none">${p.text.t}</text>` : '')
    + '</svg>';
}

/* ---------- obsah štítku ---------- */

export interface StitekObsah {
  /** Název produktu (předvyplní se, dá se zkrátit) */
  nazev: string;
  zobrazNazev: boolean;
  /** Velikost / varianta („150 cm", „M") */
  velikost: string;
  /** Materiál — řádky ze seznamu („100 % hedvábí") */
  material: string[];
  /** Prací symboly (id z PECE) */
  pece: string[];
  /** „Vyrobeno v …" — jedna z nastavených možností */
  vyrobeno: string;
  /** Libovolný další text */
  text: string;
  logo: boolean;
  qr: boolean;
  /** Kód produktu / varianty drobně na štítek */
  kod: boolean;
}

export const PRAZDNY_OBSAH: StitekObsah = {
  nazev: '', zobrazNazev: true, velikost: '', material: [], pece: [], vyrobeno: '', text: '', logo: true, qr: true, kod: false
};

export function normalizujObsah(v: any): StitekObsah {
  const o = { ...PRAZDNY_OBSAH, ...(v && typeof v === 'object' ? v : {}) };
  return {
    nazev: String(o.nazev ?? '').slice(0, 120),
    zobrazNazev: o.zobrazNazev !== false,
    velikost: String(o.velikost ?? '').slice(0, 40),
    material: (Array.isArray(o.material) ? o.material : []).map((m: unknown) => String(m).trim()).filter(Boolean).slice(0, 6),
    pece: seradPece(Array.isArray(o.pece) ? o.pece.map(String) : []),
    vyrobeno: String(o.vyrobeno ?? '').slice(0, 60),
    text: String(o.text ?? '').slice(0, 400),
    logo: o.logo !== false,
    qr: o.qr !== false,
    kod: !!o.kod
  };
}

/** Volný štítek — jen text a logo („Děkujeme", „Veselé Vánoce") */
export interface VolnyObsah {
  /** Hlavní text (víc řádků) */
  text: string;
  /** Menší text pod ním */
  podtext: string;
  logo: boolean;
}

export const VYCHOZI_VOLNE: { nazev: string; obsah: VolnyObsah }[] = [
  { nazev: 'Děkujeme', obsah: { text: 'Děkujeme', podtext: 'že jste nakoupili u nás', logo: true } },
  { nazev: 'Veselé Vánoce', obsah: { text: 'Veselé Vánoce', podtext: 'a šťastný nový rok', logo: true } },
  { nazev: 'S láskou zabaleno', obsah: { text: 'S láskou zabaleno', podtext: '', logo: true } }
];

/* ---------- rozvržení ---------- */

/** Prvek štítku v mm (souřadnice od levého horního rohu) */
export type Prvek =
  | { typ: 'text'; x: number; y: number; text: string; vel: number; vaha: 400 | 600 | 700; zarovnani: 'start' | 'middle' | 'end'; pismo?: 'mono'; prolozeni?: number; barva?: 'seda' }
  | { typ: 'logo'; x: number; y: number; w: number; h: number }
  | { typ: 'qr'; x: number; y: number; vel: number }
  | { typ: 'pece'; x: number; y: number; vel: number; id: string }
  | { typ: 'cara'; x1: number; y1: number; x2: number; y2: number };

export interface Rozvrzeni {
  prvky: Prvek[];
  /** Co se na štítek nevešlo (srozumitelně) */
  vynechano: string[];
  /** Bezpečná oblast (kam se tiskne) — pro náhled */
  oblast: { x: number; y: number; w: number; h: number };
}

/** Šířka textu v mm pro velikost písma `vel` (mm) — v okně se měří plátnem */
export type Merka = (text: string, vel: number, vaha: number, mono?: boolean) => number;

/** Hrubý odhad šířky textu (pro testy a hlavní proces bez plátna) */
export const odhadMerka: Merka = (text, vel, vaha, mono) =>
  text.length * vel * (mono ? 0.6 : vaha >= 700 ? 0.58 : vaha >= 600 ? 0.55 : 0.52);

interface Vstup {
  obsah?: StitekObsah;
  volny?: VolnyObsah;
  /** Kód (produktu/varianty) pro QR a drobný kód */
  kod?: string;
  /** Poměr stran loga (šířka / výška); 0 = logo není */
  logoPomer: number;
  merka: Merka;
}

/** Nejmenší písmo, které je z termotiskárny (203 dpi) ještě čitelné: ~5 bodů */
const MIN_PISMO = 1.75;

/** Zalomení textu do řádků dané šířky; nejvýš `max` řádků (poslední se zkrátí „…") */
export function zalom(text: string, sirka: number, vel: number, vaha: number, merka: Merka, max: number, mono = false): string[] {
  const slova = String(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const radky: string[] = [];
  let radek = '';
  for (const slovo of slova) {
    const zkus = radek ? `${radek} ${slovo}` : slovo;
    if (merka(zkus, vel, vaha, mono) <= sirka || !radek) radek = zkus;
    else { radky.push(radek); radek = slovo; }
  }
  if (radek) radky.push(radek);
  if (radky.length > max) {
    const zbytek = radky.slice(max - 1).join(' ');
    radky.length = max - 1;
    let posledni = zbytek;
    while (posledni.length > 1 && merka(`${posledni}…`, vel, vaha, mono) > sirka) posledni = posledni.slice(0, -1).trimEnd();
    radky.push(`${posledni}…`);
  }
  /* Jedno dlouhé slovo širší než řádek: zkrátit */
  return radky.map(r => {
    let x = r;
    while (x.length > 1 && merka(x, vel, vaha, mono) > sirka) x = `${x.slice(0, -2)}…`;
    return x;
  });
}

interface Blok {
  klic: string;
  /** Čím menší, tím důležitější (vyhazuje se od nejméně důležitého) */
  priorita: number;
  nazev: string;
  /** Výška bloku při měřítku k a šířce sloupce w; prvky se vysází od y */
  vyska: (k: number, w: number) => number;
  vysad: (k: number, x: number, y: number, w: number, zarovnani: 'start' | 'middle') => Prvek[];
}

/**
 * Rozvržení štítku produktu nebo volného štítku.
 *
 * Postup: podle tvaru a rozměru se zvolí kostra (na šířku s QR vpravo, na
 * výšku pod sebou, kruh s textem uprostřed, nebo drobný štítek v jednom
 * řádku). Do ní se skládají bloky od nejdůležitějšího; když se při
 * nejmenším čitelném písmu nevejdou, vypadne ten nejméně důležitý a řekne
 * se to nahlas („nevešlo se: materiál"). Volné místo se rozdělí mezi bloky,
 * ať štítek nevypadá nalepený nahoru.
 */
export function rozvrhni(f: Pick<StitekFormat, 'sirka' | 'vyska' | 'tvar'>, v: Vstup): Rozvrzeni {
  const W = f.sirka;
  const H = f.vyska;
  const kruh = f.tvar === 'kruh';
  const mensi = Math.min(W, H);
  /* Okraj roste se štítkem: na 100 × 150 by 4 mm působily natěsno */
  const okraj = kruh ? 0 : Math.min(6, Math.max(1, mensi * 0.07));
  /* Kruh: vepsaný čtverec (to, co se vejde) */
  const oblast = kruh
    ? { x: W / 2 - (W * 0.72) / 2, y: H / 2 - (H * 0.72) / 2, w: W * 0.72, h: H * 0.72 }
    : { x: okraj, y: okraj, w: W - 2 * okraj, h: H - 2 * okraj };
  const m = v.merka;
  const zakl = Math.max(MIN_PISMO, Math.min(5.2, mensi * 0.085));

  const prvky: Prvek[] = [];
  const vynechano: string[] = [];

  /* ---------- volný štítek ---------- */
  if (v.volny) {
    const o = v.volny;
    const bloky: Blok[] = [];
    if (o.logo && v.logoPomer > 0) bloky.push(logoBlok(4, v.logoPomer, zakl * 1.9));
    if (o.text.trim()) bloky.push(textBlok('text', 'text', 1, o.text, zakl * 2.2, 700, 3, m, 0.01));
    if (o.podtext.trim()) bloky.push(textBlok('podtext', 'podtext', 2, o.podtext, zakl * 1.05, 400, 3, m));
    if (!bloky.length) return { prvky: [], vynechano: [], oblast };
    const out = sloupec(bloky, oblast, 'middle', vynechano);
    return { prvky: out, vynechano, oblast };
  }

  const o = v.obsah ?? PRAZDNY_OBSAH;
  const pece = seradPece(o.pece);
  const material = o.material.filter(Boolean);
  const maQr = o.qr && !!v.kod;

  /* ---------- drobný štítek (20 × 10): jeden řádek ---------- */
  if (mensi < 15 && !kruh) {
    let x = oblast.x;
    const qrVel = Math.min(oblast.h, 8.5);
    if (maQr && qrVel >= 6) {
      prvky.push({ typ: 'qr', x, y: oblast.y + (oblast.h - qrVel) / 2, vel: qrVel });
      x += qrVel + 1.2;
    } else if (o.qr && v.kod) vynechano.push('QR kód (štítek je moc malý)');
    const zbyva = oblast.x + oblast.w - x;
    const hlavni = o.velikost || (o.zobrazNazev ? o.nazev : '') || (o.kod ? v.kod ?? '' : '');
    if (hlavni) {
      let vel = Math.min(oblast.h * 0.62, 4.2);
      while (vel > MIN_PISMO && m(hlavni, vel, 700) > zbyva) vel -= 0.1;
      const t = zalom(hlavni, zbyva, vel, 700, m, 1)[0] ?? '';
      const druhy = o.velikost && o.kod && v.kod ? v.kod : '';
      const velDruhy = Math.max(MIN_PISMO, vel * 0.55);
      const celkem = vel * 0.8 + (druhy ? velDruhy + 0.6 : 0);
      const y0 = oblast.y + (oblast.h - celkem) / 2 + vel * 0.8;
      prvky.push({ typ: 'text', x, y: y0, text: t, vel, vaha: 700, zarovnani: 'start' });
      if (druhy) prvky.push({ typ: 'text', x, y: y0 + 0.6 + velDruhy * 0.8, text: zalom(druhy, zbyva, velDruhy, 400, m, 1, true)[0], vel: velDruhy, vaha: 400, zarovnani: 'start', pismo: 'mono', barva: 'seda' });
    }
    for (const [ano, co] of [[pece.length, 'prací symboly'], [material.length, 'materiál'], [!!o.vyrobeno, 'Vyrobeno v'], [!!o.text.trim(), 'vlastní text'],
      [o.logo && v.logoPomer > 0, 'logo'], [o.zobrazNazev && !!o.nazev && !!o.velikost, 'název']] as [unknown, string][]) {
      if (ano) vynechano.push(co);
    }
    return { prvky, vynechano, oblast };
  }

  /* ---------- bloky obsahu ---------- */
  const bloky: Blok[] = [];
  const naSirku = !kruh && W / H >= 1.25;
  if (o.logo && v.logoPomer > 0) bloky.push(logoBlok(6, v.logoPomer, zakl * (naSirku ? 1.25 : 1.7)));
  if (o.zobrazNazev && o.nazev.trim()) bloky.push(textBlok('nazev', 'název', 2, o.nazev, zakl * 1.15, 700, 2, m));
  if (o.velikost.trim()) bloky.push(textBlok('velikost', 'velikost', 1, o.velikost, zakl * (naSirku ? 1.5 : 2.1), 700, 1, m, -0.01));
  if (pece.length) bloky.push(peceBlok(3, pece, zakl * 1.75));
  if (material.length) bloky.push(textBlok('material', 'materiál', 4, material.join(' · '), zakl * 0.95, 600, 3, m));
  if (o.vyrobeno.trim()) bloky.push(textBlok('vyrobeno', 'Vyrobeno v', 7, o.vyrobeno, zakl * 0.82, 400, 2, m, 0.04, 'seda'));
  if (o.text.trim()) bloky.push(textBlok('text', 'vlastní text', 8, o.text, zakl * 0.88, 400, 4, m));
  if (o.kod && v.kod) bloky.push(textBlok('kod', 'kód', 9, v.kod, zakl * 0.78, 400, 1, m, 0, 'seda', true));

  if (naSirku) {
    /* QR vpravo přes celou výšku (nejvýš třetina šířky), vlevo sloupec */
    let sloupecW = oblast.w;
    if (maQr) {
      const qrVel = Math.min(oblast.h, oblast.w * 0.36, 32);
      if (qrVel >= 7) {
        prvky.push({ typ: 'qr', x: oblast.x + oblast.w - qrVel, y: oblast.y + (oblast.h - qrVel) / 2, vel: qrVel });
        sloupecW = oblast.w - qrVel - Math.max(1.5, mensi * 0.05);
      } else vynechano.push('QR kód');
    }
    prvky.push(...sloupec(bloky, { x: oblast.x, y: oblast.y, w: sloupecW, h: oblast.h }, 'start', vynechano));
    return { prvky, vynechano, oblast };
  }

  /* Na výšku a kruh: pod sebou na střed, QR dole */
  if (maQr) {
    const qrMax = kruh ? oblast.w * 0.3 : Math.min(oblast.w * 0.42, oblast.h * 0.26, 40);
    bloky.push({
      klic: 'qr', priorita: 5, nazev: 'QR kód',
      vyska: k => Math.max(7, qrMax * Math.min(1, 0.6 + k * 0.4)),
      vysad: (k, x, y, w) => {
        const vel = Math.max(7, qrMax * Math.min(1, 0.6 + k * 0.4));
        return [{ typ: 'qr', x: x + (w - vel) / 2, y, vel }];
      }
    });
  }
  prvky.push(...sloupec(bloky, oblast, 'middle', vynechano));
  return { prvky, vynechano, oblast };
}

/* ---------- bloky ---------- */

function textBlok(klic: string, nazev: string, priorita: number, text: string, vel0: number, vaha: 400 | 600 | 700,
  maxRadku: number, m: Merka, prolozeni = 0, barva?: 'seda', mono = false): Blok {
  /*
   * Velikost písma: podle měřítka, ale nejdelší slovo se musí vejít na
   * řádek — jinak by se „Děkujeme" na kulatém štítku useklo. Velké nápisy
   * se proto zmenší na šířku, malé texty se zalomí.
   */
  const slova = String(text).split(/\s+/).filter(Boolean);
  const vel = (k: number, w: number) => {
    let v = Math.max(MIN_PISMO, vel0 * k);
    const nejdelsi = Math.max(0, ...slova.map(s => m(s, v, vaha, mono)));
    if (nejdelsi > w) v = Math.max(MIN_PISMO, v * (w / nejdelsi) * 0.98);
    return v;
  };
  const radky = (k: number, w: number) => zalom(text, w, vel(k, w), vaha, m, maxRadku, mono);
  const radkovani = 1.16;
  return {
    klic, priorita, nazev,
    vyska: (k, w) => {
      const n = radky(k, w).length;
      const v = vel(k, w);
      return v * (0.78 + (n - 1) * radkovani) + v * 0.22;
    },
    vysad: (k, x, y, w, zarovnani) => {
      const v = vel(k, w);
      return radky(k, w).map((t, i) => ({
        typ: 'text' as const,
        x: zarovnani === 'middle' ? x + w / 2 : x,
        y: y + v * (0.78 + i * radkovani),
        text: t, vel: v, vaha, zarovnani, prolozeni: prolozeni || undefined, barva, pismo: mono ? 'mono' as const : undefined
      }));
    }
  };
}

function logoBlok(priorita: number, pomer: number, vyska0: number): Blok {
  const rozmer = (k: number, w: number) => {
    let h = Math.max(2.4, vyska0 * k);
    let sirka = h * pomer;
    if (sirka > w * 0.8) { sirka = w * 0.8; h = sirka / pomer; }
    return { h, sirka };
  };
  return {
    klic: 'logo', priorita, nazev: 'logo',
    vyska: (k, w) => rozmer(k, w).h,
    vysad: (k, x, y, w, zarovnani) => {
      const r = rozmer(k, w);
      return [{ typ: 'logo', x: zarovnani === 'middle' ? x + (w - r.sirka) / 2 : x, y, w: r.sirka, h: r.h }];
    }
  };
}

function peceBlok(priorita: number, ids: string[], vel0: number): Blok {
  const rozmer = (k: number, w: number) => {
    let vel = Math.max(3, vel0 * k);
    const mezera = () => vel * 0.28;
    /* Řada se vejde, nebo se symboly zmenší (ne pod 3 mm), nebo se zalomí do dvou */
    while (vel > 3 && ids.length * vel + (ids.length - 1) * mezera() > w) vel -= 0.1;
    const naRadek = Math.max(1, Math.floor((w + mezera()) / (vel + mezera())));
    const radku = Math.ceil(ids.length / naRadek);
    return { vel, mezera: mezera(), naRadek, radku };
  };
  return {
    klic: 'pece', priorita, nazev: 'prací symboly',
    vyska: (k, w) => { const r = rozmer(k, w); return r.radku * r.vel + (r.radku - 1) * r.mezera; },
    vysad: (k, x, y, w, zarovnani) => {
      const r = rozmer(k, w);
      const out: Prvek[] = [];
      for (let radek = 0; radek < r.radku; radek++) {
        const kusy = ids.slice(radek * r.naRadek, (radek + 1) * r.naRadek);
        const sirka = kusy.length * r.vel + (kusy.length - 1) * r.mezera;
        let px = zarovnani === 'middle' ? x + (w - sirka) / 2 : x;
        for (const id of kusy) {
          out.push({ typ: 'pece', x: px, y: y + radek * (r.vel + r.mezera), vel: r.vel, id });
          px += r.vel + r.mezera;
        }
      }
      return out;
    }
  };
}

/**
 * Bloky pod sebou do oblasti. Měřítko písma se zmenšuje, dokud se všechno
 * nevejde; při nejmenším čitelném písmu vypadne nejméně důležitý blok.
 * Volné místo se rozdělí do mezer (nejvýš 3 mm), zbytek nahoru a dolů.
 */
function sloupec(vstup: Blok[], ob: { x: number; y: number; w: number; h: number }, zarovnani: 'start' | 'middle', vynechano: string[]): Prvek[] {
  let bloky = [...vstup];
  const mezeraZakl = Math.max(0.6, Math.min(1.8, ob.h * 0.035));
  /*
   * Velké štítky (100 × 150, 4 na A4) by se základním písmem vyplnily jen
   * z poloviny a obsah by se ztratil uprostřed. Měřítko proto smí růst až
   * na 1,9 — ale jen dokud obsah zabere nejvýš čtyři pětiny výšky, ať
   * kolem zůstane vzduch a štítek nepůsobí přeplácaně.
   */
  /* Měřítka po krocích celých čísel, ať 1 a 0,5 opravdu padnou (žádné 0,4999…) */
  const meritka = [...Array.from({ length: 18 }, (_, i) => (190 - i * 5) / 100), ...Array.from({ length: 26 }, (_, i) => (100 - i * 2) / 100)];
  while (bloky.length) {
    for (const k of meritka) {
      const vysky = bloky.map(b => b.vyska(k, ob.w));
      const mezera = mezeraZakl * Math.max(0.7, Math.min(1.4, k));
      const celkem = vysky.reduce((a, b) => a + b, 0) + mezera * (bloky.length - 1);
      if (celkem <= (k > 1.001 ? ob.h * 0.8 : ob.h + 0.01)) {
        const volno = ob.h - celkem;
        const navic = bloky.length > 1 && k <= 1 ? Math.min(3, volno / (bloky.length + 1)) : 0;
        let y = ob.y + (volno - navic * (bloky.length - 1)) / 2;
        const out: Prvek[] = [];
        bloky.forEach((b, i) => {
          out.push(...b.vysad(k, ob.x, y, ob.w, zarovnani));
          y += vysky[i] + mezera + navic;
        });
        return out;
      }
    }
    /* Nevejde se ani při nejmenším písmu: pryč s nejméně důležitým */
    const nejmene = bloky.reduce((a, b) => (b.priorita > a.priorita ? b : a));
    vynechano.push(nejmene.nazev);
    bloky = bloky.filter(b => b !== nejmene);
  }
  return [];
}
