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

/* ---------- rozložení (ruční úpravy) ---------- */

/** Kam s QR kódem: automaticky, ve vlastním sloupci vpravo, v rohu (text nad ním přes celou šířku), dole */
export type QrPoloha = 'auto' | 'vpravo' | 'vpravoDole' | 'vlevoDole' | 'dole';
export type ZarovnaniVolba = 'auto' | 'vlevo' | 'stred';
export type VelikostKlic = 'logo' | 'nazev' | 'velikost' | 'pece' | 'material' | 'vyrobeno' | 'text' | 'kod' | 'qr' | 'podtext';

export interface StitekRozlozeni {
  qr: QrPoloha;
  zarovnani: ZarovnaniVolba;
  /** Velikost prvku proti automatice: 1 = automaticky, 0,6–1,8 */
  velikosti: Partial<Record<VelikostKlic, number>>;
}

export const VYCHOZI_ROZLOZENI: StitekRozlozeni = { qr: 'auto', zarovnani: 'auto', velikosti: {} };

export const QR_POLOHY: { id: QrPoloha; nazev: string; popis: string }[] = [
  { id: 'auto', nazev: 'Automaticky', popis: 'Aplikace zkusí všechna rozložení a vybere to, kde se vejde nejvíc a největším písmem' },
  { id: 'vpravo', nazev: 'Vpravo', popis: 'QR ve vlastním sloupci vpravo, text vedle něj' },
  { id: 'vpravoDole', nazev: 'Vpravo dole', popis: 'QR v pravém dolním rohu — logo a název nad ním přes celou šířku' },
  { id: 'vlevoDole', nazev: 'Vlevo dole', popis: 'QR v levém dolním rohu — logo a název nad ním přes celou šířku' },
  { id: 'dole', nazev: 'Dole', popis: 'QR pod textem uprostřed (na kulatém štítku vždycky)' }
];

export const VELIKOST_NAZVY: Record<VelikostKlic, string> = {
  logo: 'Logo', nazev: 'Název', velikost: 'Velikost', pece: 'Prací symboly', material: 'Materiál',
  vyrobeno: 'Vyrobeno v', text: 'Vlastní text', kod: 'Kód', qr: 'QR kód', podtext: 'Menší text'
};
export const MERITKO_MIN = 0.6;
export const MERITKO_MAX = 1.8;

export function normalizujRozlozeni(v: any): StitekRozlozeni {
  const o = v && typeof v === 'object' ? v : {};
  const velikosti: Partial<Record<VelikostKlic, number>> = {};
  for (const k of Object.keys(VELIKOST_NAZVY) as VelikostKlic[]) {
    const n = Number(o.velikosti?.[k]);
    if (!Number.isFinite(n) || Math.abs(n - 1) < 0.001) continue;
    velikosti[k] = Math.round(Math.min(MERITKO_MAX, Math.max(MERITKO_MIN, n)) * 100) / 100;
  }
  return {
    qr: QR_POLOHY.some(q => q.id === o.qr) ? o.qr : 'auto',
    zarovnani: o.zarovnani === 'vlevo' || o.zarovnani === 'stred' ? o.zarovnani : 'auto',
    velikosti
  };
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
  /** Ruční úpravy rozložení (poloha QR, zarovnání, velikosti) */
  rozlozeni: StitekRozlozeni;
}

export const PRAZDNY_OBSAH: StitekObsah = {
  nazev: '', zobrazNazev: true, velikost: '', material: [], pece: [], vyrobeno: '', text: '', logo: true, qr: true, kod: false,
  rozlozeni: VYCHOZI_ROZLOZENI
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
    kod: !!o.kod,
    rozlozeni: normalizujRozlozeni(o.rozlozeni)
  };
}

/** Volný štítek — jen text a logo („Děkujeme", „Veselé Vánoce") */
export interface VolnyObsah {
  /** Hlavní text (víc řádků) */
  text: string;
  /** Menší text pod ním */
  podtext: string;
  logo: boolean;
  /** Zarovnání a velikosti (logo, text, podtext) — nepovinné */
  rozlozeni?: StitekRozlozeni;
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
  /** Co se na štítek nevešlo vůbec (srozumitelně) */
  vynechano: string[];
  /** Co se vešlo jen zkrácené („…") */
  zkraceno: string[];
  /** Kam se dal QR (u „automaticky" to, co aplikace vybrala); null = bez QR */
  qr: Exclude<QrPoloha, 'auto'> | null;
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
/** Menší QR už čtečka v telefonu z termotisku spolehlivě nepřečte */
const QR_MIN = 8;

/**
 * Měření s pamětí. Šířka textu roste s velikostí písma lineárně, takže se
 * každý řetězec změří jednou (na velikosti 10) a dál se jen násobí —
 * rozvržení zkouší desítky variant a bez toho by se plátno měřilo
 * statisíckrát.
 */
const pameti = new WeakMap<Merka, Map<string, number>>();
function sPameti(m: Merka): Merka {
  let mapa = pameti.get(m);
  if (!mapa) { mapa = new Map(); pameti.set(m, mapa); }
  const p = mapa;
  return (text, vel, vaha, mono) => {
    const klic = `${vaha}${mono ? 'm' : ''}|${text}`;
    let w = p.get(klic);
    if (w === undefined) {
      w = m(text, 10, vaha, mono);
      if (p.size > 50_000) p.clear();
      p.set(klic, w);
    }
    return (w * vel) / 10;
  };
}

/** Zalomení textu do řádků dané šířky; nejvýš `max` řádků (poslední se zkrátí „…") */
export function zalom(text: string, sirka: number, vel: number, vaha: number, merka: Merka, max: number, mono = false): string[] {
  return zalomInfo(text, sirka, vel, vaha, merka, max, mono).radky;
}

function zalomInfo(text: string, sirka: number, vel: number, vaha: number, merka: Merka, max: number, mono = false): { radky: string[]; zkraceno: boolean } {
  const slova = String(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let radky: string[] = [];
  let radek = '';
  let zkraceno = false;
  for (const slovo of slova) {
    const zkus = radek ? `${radek} ${slovo}` : slovo;
    if (merka(zkus, vel, vaha, mono) <= sirka || !radek) radek = zkus;
    else { radky.push(radek); radek = slovo; }
  }
  if (radek) radky.push(radek);
  if (radky.length > max) {
    zkraceno = true;
    const zbytek = radky.slice(max - 1).join(' ');
    radky.length = max - 1;
    let posledni = zbytek;
    while (posledni.length > 1 && merka(`${posledni}…`, vel, vaha, mono) > sirka) posledni = posledni.slice(0, -1).trimEnd();
    radky.push(`${posledni}…`);
  }
  /* Jedno dlouhé slovo širší než řádek: zkrátit */
  radky = radky.map(r => {
    let x = r;
    while (x.length > 1 && merka(x, vel, vaha, mono) > sirka) { x = `${x.slice(0, -2)}…`; zkraceno = true; }
    return x;
  });
  return { radky, zkraceno };
}

/* ---------- bloky ---------- */

interface Mira {
  h: number;
  zkraceno: boolean;
  nejde?: boolean;
  /** Písmo proti tomu, jaké by blok měl při tomhle měřítku (1 = plné; menší = blok se zmenšil sám, aby se vešel) */
  pomer?: number;
}
interface Blok {
  klic: string;
  /** Čím menší, tím důležitější (vyhazuje se od nejméně důležitého) */
  priorita: number;
  nazev: string;
  /** Výška bloku při měřítku k a šířce sloupce w (a jestli se text zkrátil) */
  mer: (k: number, w: number) => Mira;
  vysad: (k: number, x: number, y: number, w: number, zarovnani: 'start' | 'middle') => Prvek[];
}

const RADKOVANI = 1.16;

function textBlok(klic: string, nazev: string, priorita: number, text: string, vel0: number, vaha: 400 | 600 | 700,
  maxRadku: number, m: Merka, prolozeni = 0, barva?: 'seda', mono = false): Blok {
  const slova = String(text).split(/\s+/).filter(Boolean);
  const pamet = new Map<string, { v: number; radky: string[]; zkraceno: boolean; pomer: number }>();
  /*
   * Písmo podle měřítka; nejdelší slovo se musí vejít na řádek. Když by se
   * text musel zkrátit „…", zkusí se nejdřív o kousek menší písmo jen u
   * tohohle bloku (do 78 %) — dlouhý název se tak radši zmenší, než aby
   * z něj zmizel konec.
   */
  const rozloz = (k: number, w: number) => {
    const klicP = `${k}|${Math.round(w * 100)}`;
    const hotovo = pamet.get(klicP);
    if (hotovo) return hotovo;
    const plne = Math.max(MIN_PISMO, vel0 * k);
    let v0 = plne;
    const nejdelsi = Math.max(0, ...slova.map(s => m(s, v0, vaha, mono)));
    if (nejdelsi > w) v0 = Math.max(MIN_PISMO, v0 * (w / nejdelsi) * 0.98);
    let vysledek: { v: number; radky: string[]; zkraceno: boolean; pomer: number } | null = null;
    for (const f of [1, 0.92, 0.85, 0.78]) {
      const v = Math.max(MIN_PISMO, v0 * f);
      if (f < 1 && v >= v0 - 1e-9) break;
      const r = zalomInfo(text, w, v, vaha, m, maxRadku, mono);
      if (!vysledek) vysledek = { v, ...r, pomer: v / plne };
      if (!r.zkraceno) { vysledek = { v, ...r, pomer: v / plne }; break; }
    }
    pamet.set(klicP, vysledek!);
    return vysledek!;
  };
  return {
    klic, priorita, nazev,
    mer: (k, w) => {
      const r = rozloz(k, w);
      return { h: r.v * (1 + (r.radky.length - 1) * RADKOVANI), zkraceno: r.zkraceno, pomer: r.pomer };
    },
    vysad: (k, x, y, w, zarovnani) => {
      const r = rozloz(k, w);
      return r.radky.map((t, i) => ({
        typ: 'text' as const,
        x: zarovnani === 'middle' ? x + w / 2 : x,
        y: y + r.v * (0.78 + i * RADKOVANI),
        text: t, vel: r.v, vaha, zarovnani, prolozeni: prolozeni || undefined, barva, pismo: mono ? 'mono' as const : undefined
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
    mer: (k, w) => ({ h: rozmer(k, w).h, zkraceno: false, nejde: w < 5 }),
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
    mer: (k, w) => { const r = rozmer(k, w); return { h: r.radku * r.vel + (r.radku - 1) * r.mezera, zkraceno: false, nejde: w < 3 }; },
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

/** QR jako blok v toku (poloha „dole" a kulatý štítek) */
function qrBlok(priorita: number, qMax: number): Blok {
  const vel = (k: number) => Math.max(QR_MIN, qMax * Math.min(1, 0.6 + k * 0.4));
  return {
    klic: 'qr', priorita, nazev: 'QR kód',
    mer: (k, w) => ({ h: vel(k), zkraceno: false, nejde: vel(k) > w + 0.01 }),
    vysad: (k, x, y, w, zarovnani) => [{ typ: 'qr', x: zarovnani === 'middle' ? x + (w - vel(k)) / 2 : x, y, vel: vel(k) }]
  };
}

/* ---------- tok bloků v ploše ---------- */

/**
 * Plocha, do které se bloky skládají shora dolů. `pruh(a, b)` řekne, jak
 * široký pruh je volný pro blok mezi výškami a–b: u obdélníku celá šířka,
 * vedle QR v rohu jen to, co zbude, u kruhu tětiva (uprostřed je štítek
 * širší než nahoře a dole).
 */
interface Plocha {
  y0: number;
  y1: number;
  pruh: (a: number, b: number) => { x: number; w: number };
}
interface Umisteni { b: Blok; x: number; y: number; w: number }
interface Tok {
  u: Umisteni[];
  start: number;
  dole: number;
  zkraceno: string[];
  nejde: boolean;
  /** Body za bloky, které se musely samy zmenšit (zúžený sloupec vedle QR apod.) */
  smrsteni: number;
}

function tok(bloky: Blok[], p: Plocha, k: number, start: number, mezera: number, zar: 'start' | 'middle'): Tok {
  let y = start;
  const u: Umisteni[] = [];
  const zkraceno: string[] = [];
  let smrsteni = 0;
  let nejde = start < p.y0 - 0.01;
  for (const b of bloky) {
    let w = p.pruh(y, y).w;
    let m = b.mer(k, w);
    /* Blok může sahat do užšího pruhu (vedle QR, ke kraji kruhu): změřit znovu */
    for (let i = 0; i < 5 && w > 0.5; i++) {
      const r = p.pruh(y, y + m.h);
      if (r.w >= w - 1e-6) break;
      w = r.w;
      m = b.mer(k, w);
    }
    const fin = p.pruh(y, y + m.h);
    if (w <= 0.5 || m.nejde || fin.w < w - 1e-6 || y + m.h > p.y1 + 0.01) nejde = true;
    if (m.zkraceno) zkraceno.push(b.klic);
    /* Zmenšení o 10 % u důležitého bloku ≈ stejně zlé jako menší písmo všude o pár procent */
    if (m.pomer !== undefined && m.pomer < 0.999) smrsteni += (1 - m.pomer) * (POKUTA_ZKRACENI[b.klic] ?? 30) * 1.2;
    u.push({ b, x: zar === 'middle' ? fin.x + (fin.w - w) / 2 : fin.x, y, w });
    y += m.h + mezera;
  }
  return { u, start, dole: bloky.length ? y - mezera : start, zkraceno, nejde, smrsteni };
}

/** Kruh: obsah na střed — začátek se dopočítá, protože šířky závisí na výšce */
function tokNaStred(bloky: Blok[], p: Plocha, k: number, mezera: number, zar: 'start' | 'middle'): Tok {
  const stred = (p.y0 + p.y1) / 2;
  let s = p.y0 + (p.y1 - p.y0) * 0.2;
  let t = tok(bloky, p, k, s, mezera, zar);
  for (let i = 0; i < 5; i++) {
    const s2 = Math.max(p.y0, stred - (t.dole - t.start) / 2);
    if (Math.abs(s2 - s) < 0.05) break;
    s = s2;
    t = tok(bloky, p, k, s, mezera, zar);
  }
  return t;
}

/* ---------- hledání nejlepšího rozvržení ---------- */

type Varianta = Exclude<QrPoloha, 'auto'> | 'bez';

interface Navrh {
  varianta: Varianta;
  bloky: Blok[];
  plocha: Plocha;
  /** QR mimo tok (v rohu / ve sloupci) */
  qr: { x: number; y: number; vel: number } | null;
  /** Podíl QR proti největšímu možnému (větší je lepší, ale až po písmu) */
  qrPodil: number;
  zar: 'start' | 'middle';
  kruh: boolean;
  /** Drobná přednost (pořadí variant) při jinak stejném výsledku */
  prednost: number;
}

/** Jak moc vadí, když se blok zkrátí „…" (proti zmenšení písma o 1 % = 1 bod) */
const POKUTA_ZKRACENI: Record<string, number> = {
  velikost: 80, hlavni: 70, nazev: 60, material: 50, podtext: 30, vyrobeno: 30, text: 25, kod: 20
};
const pokuta = (t: Tok) => t.zkraceno.reduce((n, k) => n + (POKUTA_ZKRACENI[k] ?? 30), 0);

/** Měřítka písma od největšího: nad 1 jen u velkých štítků (obsah pak nejvýš na 80 % výšky) */
const MERITKA = [
  ...Array.from({ length: 18 }, (_, i) => (190 - i * 5) / 100),
  ...Array.from({ length: 26 }, (_, i) => (100 - i * 2) / 100)
];

interface Kandidat { n: Navrh; k: number; t: Tok; skore: number }

function zkusK(n: Navrh, k: number, mezeraZakl: number): Tok | null {
  const mezera = mezeraZakl * Math.max(0.7, Math.min(1.4, k));
  const t = n.kruh ? tokNaStred(n.bloky, n.plocha, k, mezera, n.zar) : tok(n.bloky, n.plocha, k, n.plocha.y0, mezera, n.zar);
  if (t.nejde) return null;
  if (k > 1.001 && t.dole - t.start > (n.plocha.y1 - n.plocha.y0) * 0.8) return null;
  return t;
}

/**
 * Nejlepší měřítko pro návrh: nejdřív největší, při kterém se všechno vejde
 * na výšku; když se tam něco zkrátí, zkusí se menší písmo — a vybere se to,
 * kde je součet „zmenšení + zkrácení" nejmenší. Zkrácený název proto
 * vyhraje jen tehdy, když by se jinak muselo zmenšit úplně všechno.
 */
function nejlepsiK(n: Navrh, mezeraZakl: number): Kandidat | null {
  const ok = (i: number) => zkusK(n, MERITKA[i], mezeraZakl);
  let lo = 0;
  let hi = MERITKA.length - 1;
  if (!ok(hi)) return null;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ok(mid)) hi = mid; else lo = mid + 1;
  }
  let nej: Kandidat | null = null;
  for (let i = lo; i < MERITKA.length; i += (i === lo ? 1 : 2)) {
    const t = ok(i);
    if (!t) continue;
    const k = MERITKA[i];
    const skore = 100 * Math.min(k, 1.3) + 8 * n.qrPodil - pokuta(t) - t.smrsteni + n.prednost;
    if (!nej || skore > nej.skore) nej = { n, k, t, skore };
    if (!t.zkraceno.length) break;
  }
  return nej;
}

/** Volné místo: mezi bloky (nejvýš 3 mm navíc), zbytek nahoru a dolů — pokud se tím nic nezhorší */
function dorovnej(c: Kandidat, mezeraZakl: number): Tok {
  const { n, k, t } = c;
  const mezera = mezeraZakl * Math.max(0.7, Math.min(1.4, k));
  const vyska = n.plocha.y1 - n.plocha.y0;
  const obsah = t.dole - t.start;
  const pocet = n.bloky.length;
  const extraMax = k <= 1.001 && pocet > 1 ? Math.max(0, Math.min(3, (vyska - obsah) / (pocet + 1))) : 0;
  for (const extra of [extraMax, extraMax / 2, 0]) {
    const mz = mezera + extra;
    const t2 = n.kruh
      ? tokNaStred(n.bloky, n.plocha, k, mz, n.zar)
      : tok(n.bloky, n.plocha, k, n.plocha.y0 + Math.max(0, (vyska - obsah - extra * (pocet - 1)) / 2), mz, n.zar);
    if (!t2.nejde && pokuta(t2) <= pokuta(t) && t2.dole <= n.plocha.y1 + 0.01) return t2;
  }
  return t;
}

function vysadit(c: Kandidat, t: Tok): Prvek[] {
  const out: Prvek[] = [];
  for (const u of t.u) out.push(...u.b.vysad(c.k, u.x, u.y, u.w, c.n.zar));
  if (c.n.qr) out.push({ typ: 'qr', ...c.n.qr });
  return out;
}

/**
 * Rozvržení štítku produktu nebo volného štítku.
 *
 * Aplikace zkusí všechna rozumná rozložení (QR ve sloupci vpravo, QR v rohu
 * s názvem přes celou šířku nad ním, QR dole; u kruhu text po tětivách) a
 * u každého největší písmo, při kterém se všechno vejde. Vyhraje to, kde se
 * vejde nejvíc, nic se nezkrátí a písmo je největší. Teprve když se něco
 * nevejde ani při nejmenším čitelném písmu, vypadne nejméně důležitý údaj
 * a řekne se to nahlas („nevešlo se: materiál").
 *
 * Ruční úpravy (obsah.rozlozeni): poloha QR, zarovnání a velikost
 * jednotlivých prvků proti automatice.
 */
export function rozvrhni(f: Pick<StitekFormat, 'sirka' | 'vyska' | 'tvar'>, v: Vstup): Rozvrzeni {
  const W = f.sirka;
  const H = f.vyska;
  const kruh = f.tvar === 'kruh';
  const mensi = Math.min(W, H);
  /* Okraj roste se štítkem: na 100 × 150 by 4 mm působily natěsno */
  const okraj = kruh ? 0 : Math.min(6, Math.max(1, mensi * 0.07));
  const oblast = kruh
    ? { x: W / 2 - (W * 0.72) / 2, y: H / 2 - (H * 0.72) / 2, w: W * 0.72, h: H * 0.72 }
    : { x: okraj, y: okraj, w: W - 2 * okraj, h: H - 2 * okraj };
  const m = sPameti(v.merka);
  const zakl = Math.max(MIN_PISMO, Math.min(5.2, mensi * 0.085));
  const mezeraZakl = Math.max(0.6, Math.min(1.8, (kruh ? H * 0.8 : oblast.h) * 0.035));
  const rozl = v.volny ? normalizujRozlozeni(v.volny.rozlozeni) : v.obsah ? v.obsah.rozlozeni ?? VYCHOZI_ROZLOZENI : VYCHOZI_ROZLOZENI;
  const s = (klic: VelikostKlic) => rozl.velikosti?.[klic] ?? 1;

  /* Plochy */
  const R = W / 2 - Math.max(1.5, W * 0.06);
  const plochaKruh: Plocha = {
    y0: H / 2 - R, y1: H / 2 + R,
    pruh: (a, b) => {
      const d = Math.max(Math.abs(a - H / 2), Math.abs(b - H / 2));
      const pul = d >= R ? 0 : Math.sqrt(R * R - d * d) * 0.97;
      return { x: W / 2 - pul, w: 2 * pul };
    }
  };
  const plochaCela: Plocha = { y0: oblast.y, y1: oblast.y + oblast.h, pruh: () => ({ x: oblast.x, w: oblast.w }) };
  const mezeraQr = Math.max(1.5, mensi * 0.05);
  const naSirku = !kruh && W / H >= 1.25;
  const naVysku = !kruh && H / W >= 1.25;
  const zarovnani = (vychozi: 'start' | 'middle'): 'start' | 'middle' =>
    kruh ? 'middle' : rozl.zarovnani === 'vlevo' ? 'start' : rozl.zarovnani === 'stred' ? 'middle' : vychozi;

  /* ---------- volný štítek ---------- */
  if (v.volny) {
    const o = v.volny;
    const bloky: Blok[] = [];
    if (o.logo && v.logoPomer > 0) bloky.push(logoBlok(4, v.logoPomer, zakl * 1.9 * s('logo')));
    if (o.text.trim()) bloky.push(textBlok('hlavni', 'text', 1, o.text, zakl * 2.2 * s('text'), 700, 3, m, 0.01));
    if (o.podtext.trim()) bloky.push(textBlok('podtext', 'podtext', 2, o.podtext, zakl * 1.05 * s('podtext'), 400, 3, m));
    const vynechano: string[] = [];
    let zbyva = bloky;
    while (zbyva.length) {
      const n: Navrh = { varianta: 'bez', bloky: zbyva, plocha: kruh ? plochaKruh : plochaCela, qr: null, qrPodil: 0, zar: zarovnani('middle'), kruh, prednost: 0 };
      const c = nejlepsiK(n, mezeraZakl);
      if (c) {
        const t = dorovnej(c, mezeraZakl);
        return { prvky: vysadit(c, t), vynechano, zkraceno: t.zkraceno.map(k => zbyva.find(b => b.klic === k)?.nazev ?? k), qr: null, oblast };
      }
      const nejmene = zbyva.reduce((a, b) => (b.priorita > a.priorita ? b : a));
      vynechano.push(nejmene.nazev);
      zbyva = zbyva.filter(b => b !== nejmene);
    }
    return { prvky: [], vynechano, zkraceno: [], qr: null, oblast };
  }

  const o = v.obsah ?? PRAZDNY_OBSAH;
  const pece = seradPece(o.pece);
  const material = o.material.filter(Boolean);

  /* ---------- drobný štítek (20 × 10): jeden řádek ---------- */
  if (mensi < 15 && !kruh) return drobny(o, v, m, oblast, pece, material);

  /* ---------- bloky obsahu (v pořadí shora dolů) ---------- */
  const textove = (naSirkuV: boolean): Blok[] => {
    const b: Blok[] = [];
    if (o.logo && v.logoPomer > 0) b.push(logoBlok(6, v.logoPomer, zakl * (naSirkuV ? 1.25 : 1.7) * s('logo')));
    if (o.zobrazNazev && o.nazev.trim()) b.push(textBlok('nazev', 'název', 2, o.nazev, zakl * 1.15 * s('nazev'), 700, 3, m));
    if (o.velikost.trim()) b.push(textBlok('velikost', 'velikost', 1, o.velikost, zakl * (naSirkuV ? 1.5 : 2.1) * s('velikost'), 700, 1, m, -0.01));
    if (pece.length) b.push(peceBlok(3, pece, zakl * 1.75 * s('pece')));
    if (material.length) b.push(textBlok('material', 'materiál', 4, material.join(' · '), zakl * 0.95 * s('material'), 600, 3, m));
    if (o.vyrobeno.trim()) b.push(textBlok('vyrobeno', 'Vyrobeno v', 7, o.vyrobeno, zakl * 0.82 * s('vyrobeno'), 400, 2, m, 0.04, 'seda'));
    if (o.text.trim()) b.push(textBlok('text', 'vlastní text', 8, o.text, zakl * 0.88 * s('text'), 400, 4, m));
    if (o.kod && v.kod) b.push(textBlok('kod', 'kód', 9, v.kod, zakl * 0.78 * s('kod'), 400, 1, m, 0, 'seda', true));
    return b;
  };

  /* Která rozložení zkusit */
  const chceQr = o.qr && !!v.kod;
  const sQr = s('qr');
  const varianty: Varianta[] = !chceQr ? ['bez']
    : kruh ? ['dole']
    : rozl.qr !== 'auto' ? [rozl.qr]
    : naSirku ? ['vpravo', 'vpravoDole']
    : naVysku ? ['dole', 'vpravoDole']
    : ['vpravo', 'vpravoDole', 'dole'];

  const navrhy = (vyhozene: Set<string>, sQrem: boolean): Navrh[] => {
    const out: Navrh[] = [];
    const filtr = (b: Blok[]) => b.filter(x => !vyhozene.has(x.klic));
    const vars: Varianta[] = sQrem ? varianty : ['bez'];
    vars.forEach((va, poradi) => {
      const prednost = (vars.length - poradi) * 0.3;
      if (va === 'bez') {
        out.push({ varianta: 'bez', bloky: filtr(textove(naSirku)), plocha: kruh ? plochaKruh : plochaCela, qr: null, qrPodil: 0,
          zar: zarovnani(naSirku ? 'start' : 'middle'), kruh, prednost });
        return;
      }
      if (kruh || va === 'dole') {
        const qMax = Math.min(kruh ? R * 0.5 : Math.min(oblast.w * 0.42, oblast.h * 0.3, 40) * sQr, kruh ? R : Math.min(oblast.w, oblast.h * 0.5));
        const qMaxS = kruh ? Math.min(R * 0.5 * sQr, R) : qMax;
        for (const qf of [1, 0.86, 0.72]) {
          const q = qMaxS * qf;
          if (q < QR_MIN) { if (qf === 1) out.push(...[]); continue; }
          out.push({ varianta: 'dole', bloky: [...filtr(textove(false)), qrBlok(5, q)], plocha: kruh ? plochaKruh : plochaCela, qr: null, qrPodil: qf,
            zar: zarovnani('middle'), kruh, prednost });
        }
        return;
      }
      const qMax = va === 'vpravo'
        ? Math.min(Math.min(oblast.h, oblast.w * 0.36, 32) * sQr, oblast.h, oblast.w * 0.5)
        : Math.min(Math.min(oblast.h * 0.7, oblast.w * 0.42, 32) * sQr, oblast.h, oblast.w * 0.55);
      for (const qf of [1, 0.86, 0.72, 0.6]) {
        const q = qMax * qf;
        if (q < QR_MIN) continue;
        let qr: { x: number; y: number; vel: number };
        let plocha: Plocha;
        const uzky = { w: oblast.w - q - mezeraQr };
        if (va === 'vpravo') {
          qr = { x: oblast.x + oblast.w - q, y: oblast.y + (oblast.h - q) / 2, vel: q };
          plocha = { y0: oblast.y, y1: oblast.y + oblast.h, pruh: () => ({ x: oblast.x, w: uzky.w }) };
        } else {
          const qy = oblast.y + oblast.h - q;
          const vlevo = va === 'vlevoDole';
          qr = { x: vlevo ? oblast.x : oblast.x + oblast.w - q, y: qy, vel: q };
          plocha = {
            y0: oblast.y, y1: oblast.y + oblast.h,
            pruh: (_a, b) => (b > qy - mezeraQr * 0.6
              ? { x: vlevo ? oblast.x + q + mezeraQr : oblast.x, w: uzky.w }
              : { x: oblast.x, w: oblast.w })
          };
        }
        out.push({ varianta: va, bloky: filtr(textove(naSirku || va === 'vpravo')), plocha, qr, qrPodil: qf, zar: zarovnani('start'), kruh, prednost });
      }
    });
    return out;
  };

  /* Hledání; když se nevejde nic, vypadne nejméně důležitý údaj */
  const vynechano: string[] = [];
  const vyhozene = new Set<string>();
  let sQrem = chceQr;
  const vsechny = textove(naSirku);
  for (let pokus = 0; pokus < 12; pokus++) {
    let nej: Kandidat | null = null;
    for (const n of navrhy(vyhozene, sQrem)) {
      const c = nejlepsiK(n, mezeraZakl);
      if (c && (!nej || c.skore > nej.skore)) nej = c;
    }
    if (nej) {
      const t = dorovnej(nej, mezeraZakl);
      return {
        prvky: vysadit(nej, t), vynechano,
        zkraceno: t.zkraceno.map(k => vsechny.find(b => b.klic === k)?.nazev ?? k),
        qr: nej.n.varianta === 'bez' ? null : nej.n.varianta, oblast
      };
    }
    /* Nejméně důležitý ze zbylých (QR má prioritu 5) */
    const zbyle = vsechny.filter(b => !vyhozene.has(b.klic)).map(b => ({ klic: b.klic, priorita: b.priorita, nazev: b.nazev }));
    if (sQrem) zbyle.push({ klic: 'qr', priorita: 5, nazev: 'QR kód' });
    if (!zbyle.length) break;
    const nejmene = zbyle.reduce((a, b) => (b.priorita > a.priorita ? b : a));
    vynechano.push(nejmene.nazev);
    if (nejmene.klic === 'qr') sQrem = false; else vyhozene.add(nejmene.klic);
  }
  return { prvky: [], vynechano, zkraceno: [], qr: null, oblast };
}

/** Drobný štítek (20 × 10): QR a jeden hlavní údaj v řádku, ostatní se vyjmenuje */
function drobny(o: StitekObsah, v: Vstup, m: Merka, oblast: Rozvrzeni['oblast'], pece: string[], material: string[]): Rozvrzeni {
  const prvky: Prvek[] = [];
  const vynechano: string[] = [];
  const zkraceno: string[] = [];
  let x = oblast.x;
  const qrVel = Math.min(oblast.h, 8.5);
  const maQr = o.qr && !!v.kod;
  if (maQr && qrVel >= 6) {
    prvky.push({ typ: 'qr', x, y: oblast.y + (oblast.h - qrVel) / 2, vel: qrVel });
    x += qrVel + 1.2;
  } else if (maQr) vynechano.push('QR kód (štítek je moc malý)');
  const zbyva = oblast.x + oblast.w - x;
  const hlavni = o.velikost || (o.zobrazNazev ? o.nazev : '') || (o.kod ? v.kod ?? '' : '');
  if (hlavni) {
    let vel = Math.min(oblast.h * 0.62, 4.2) * (o.rozlozeni?.velikosti?.velikost ?? 1);
    vel = Math.min(vel, oblast.h * 0.8);
    while (vel > MIN_PISMO && m(hlavni, vel, 700) > zbyva) vel -= 0.1;
    const r = zalomInfo(hlavni, zbyva, vel, 700, m, 1);
    if (r.zkraceno) zkraceno.push(o.velikost ? 'velikost' : 'název');
    const druhy = o.velikost && o.kod && v.kod ? v.kod : '';
    const velDruhy = Math.max(MIN_PISMO, vel * 0.55);
    const celkem = vel * 0.8 + (druhy ? velDruhy + 0.6 : 0);
    const y0 = oblast.y + (oblast.h - celkem) / 2 + vel * 0.8;
    prvky.push({ typ: 'text', x, y: y0, text: r.radky[0] ?? '', vel, vaha: 700, zarovnani: 'start' });
    if (druhy) prvky.push({ typ: 'text', x, y: y0 + 0.6 + velDruhy * 0.8, text: zalom(druhy, zbyva, velDruhy, 400, m, 1, true)[0], vel: velDruhy, vaha: 400, zarovnani: 'start', pismo: 'mono', barva: 'seda' });
  }
  for (const [ano, co] of [[pece.length, 'prací symboly'], [material.length, 'materiál'], [!!o.vyrobeno, 'Vyrobeno v'], [!!o.text.trim(), 'vlastní text'],
    [o.logo && v.logoPomer > 0, 'logo'], [o.zobrazNazev && !!o.nazev && !!o.velikost, 'název']] as [unknown, string][]) {
    if (ano) vynechano.push(co);
  }
  return { prvky, vynechano, zkraceno, qr: maQr && qrVel >= 6 ? 'vlevoDole' : null, oblast };
}
