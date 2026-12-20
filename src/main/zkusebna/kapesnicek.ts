/**
 * Kapesníček bez AI: špička z fotky výrobku ve skutečné velikosti.
 *
 * Patrik (3. 12.): „některé kapesníčky s lemem to pozná a jiné ne,
 * některé co to pozná, tak je lem moc silný… neodpovídá realitě".
 * Lem se dřív hledal jako druhá barva látky — šalvějový nebo pudrový lem
 * na bílé splynul s látkou, vzorovaný kapesníček s lemem (KAPV, KAPT)
 * nevyšel vůbec a tloušťka lemu se jen odhadovala.
 *
 * Produktové fotky kapesníčků jsou ale skoro všechny stejné: rozložený
 * čtverec postavený na špičku (kosočtverec) na bílém pozadí. Z kapsy
 * kouká právě horní špička — tedy přesně to, co je na fotce nahoře.
 * Tady se proto:
 *
 *  1. na fotce najdou dvě horní hrany kosočtverce (přímky proložené
 *     horním okrajem výrobku) a z nich špička a délka strany v bodech,
 *  2. ze známé velikosti kapesníčku (katalog, jinak 23 cm) se spočítá,
 *     kolik bodů fotky je centimetr,
 *  3. šablona v kapse se vyplní fotkou afinně podle hran: špička na
 *     špičku, hrany na hrany, centimetr na centimetr. Lem, vzor
 *     i potisk jsou na svém místě a ve své skutečné šíři,
 *  4. světlo (záhyby) se vezme ze šablony.
 *
 * Když fotka kosočtverec není (krabička, složený kapesníček, sada),
 * vrátí se null a kreslí se jinak.
 */
import { Obraz, novyObraz } from './png';
import * as px from './pixely';

/** Kapesníček na fotce výrobku je složený na čtvrtinu: strana na fotce = polovina. */
export const SLOZENI = 2;
/** Kolik cm od špičky se bere z místa těsně pod ní (zaoblený roh na fotce). */
const SPICKA_CM = 0.8;
/** Obvyklá šíře lemu kapesníčků Quentino (změřeno na fotkách řady KAPL a na modelu) */
const LEM_OBVYKLY = 0.65;

interface Prima { a: number; b: number; rms: number; n: number }

/** y = a·x + b nejmenšími čtverci. */
function prolozPrimku(xs: number[], ys: number[]): Prima | null {
  const n = xs.length;
  if (n < 6) return null;
  let sx = 0; let sy = 0; let sxx = 0; let sxy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
  const d = n * sxx - sx * sx;
  if (Math.abs(d) < 1e-9) return null;
  const a = (n * sxy - sx * sy) / d;
  const b = (sy - a * sx) / n;
  let e = 0;
  for (let i = 0; i < n; i++) { const r = ys[i] - (a * xs[i] + b); e += r * r; }
  return { a, b, rms: Math.sqrt(e / n), n };
}

export interface Kosoctverec {
  /** Špička nahoře (v bodech fotky) */
  spicka: { x: number; y: number };
  /**
   * Skutečné (srovnané) směry horních hran — jednotkové, v rovině
   * kapesníčku. Fotka je focená šikmo shora: svisle je zkrácená
   * o `c` (kolmý pohled = 1).
   */
  smerL: { x: number; y: number };
  smerR: { x: number; y: number };
  c: number;
  /** Bodů fotky na centimetr (vodorovně) při dané velikosti kapesníčku */
  naCm: number;
  /** Jak dobře hrany sedí na přímky (0–1) */
  jistota: number;
  /** Čistší hrana (méně odchylek od přímky — bez druhé vrstvy látky) */
  cistsi: 'L' | 'R';
  /** Druhá hrana je o hodně horší (vrstvy) — zrcadlit z čistší */
  zrcadlit: boolean;
}

/** Maska výrobku: pozadí zaplavené od okraje, největší kus. */
function maskaVyrobku(f: Obraz, tolerance: number): Uint8Array {
  const pozadi = px.pozadiOdKraje(f, tolerance);
  let m: Uint8Array = new Uint8Array(pozadi.length);
  for (let i = 0; i < m.length; i++) m[i] = pozadi[i] ? 0 : 255;
  m = px.jenVelke(m, f.sirka, f.vyska, 0.99);
  return px.vyplnDiry(m, f.sirka, f.vyska, f.sirka * f.vyska);
}

/**
 * Horní špička kapesníčku na fotce. Zkouší několik citlivostí zaplavení
 * pozadí (bílý kapesníček na bílém pozadí potřebuje malou) a bere tu,
 * kde horní hrany nejlíp sedí na přímky.
 */
export function najdiKosoctverec(f: Obraz, stranaCm = 23): Kosoctverec | null {
  let nej: Kosoctverec | null = null;
  for (const tol of [26, 14, 8, 40]) {
    const k = kosoctverecZMasky(maskaVyrobku(f, tol), f.sirka, f.vyska, stranaCm);
    if (k && (!nej || k.jistota > nej.jistota)) nej = k;
    if (nej && nej.jistota > 0.9) break;
  }
  return nej;
}

/*
 * Fotky kapesníčků (prohlédnuto 3. 12. na celém katalogu): kapesníček
 * leží, focený šikmo shora — kosočtverec je nižší než širší, často
 * pootočený (špička vpravo od středu) a boční rohy bývají uříznuté
 * okrajem fotky. U bílých s lemem je vidět jen lem na horních hranách,
 * spodek splývá s pozadím. Proto se bere jen horní obrys výrobku:
 *  - dvě přímky z horních hran a jejich průsečík = špička,
 *  - zkrácení pohledem `c` z toho, že hrany jsou ve skutečnosti kolmé
 *    (c² = |sklon L| · |sklon P|),
 *  - měřítko z vodorovné šíře kapesníčku (uříznutý = aspoň šíře fotky).
 */
export function kosoctverecZMasky(m: Uint8Array, w: number, h: number, stranaCm = 23): Kosoctverec | null {
  const o = px.okraje(m, w, h);
  if (o.w < w * 0.25 || o.h < 40) return null;
  if (o.y <= 1) return null;
  const horni = new Float64Array(o.w).fill(-1);
  for (let x = 0; x < o.w; x++) {
    for (let y = o.y; y < o.y + o.h; y++) if (m[y * w + o.x + x]) { horni[x] = y; break; }
  }
  /* Špička: sloupce s nejmenším y (střed, kdyby byla plochá) */
  let min = Infinity;
  for (let x = 0; x < o.w; x++) if (horni[x] >= 0 && horni[x] < min) min = horni[x];
  let sx = 0; let sn = 0;
  for (let x = 0; x < o.w; x++) if (horni[x] >= 0 && horni[x] <= min + 1) { sx += x; sn += 1; }
  const ax = sx / Math.max(1, sn);
  if (ax < o.w * 0.15 || ax > o.w * 0.85) return null;
  /* Hrany se prokládají jen blízko špičky (do 60 % ke kraji) — dál bývá druhá vrstva látky */
  const hrana = (od: number, doX: number) => {
    const xs: number[] = []; const ys: number[] = [];
    const a = od + (doX - od) * 0.06; const b = od + (doX - od) * 0.6;
    for (let x = Math.round(Math.min(a, b)); x <= Math.round(Math.max(a, b)); x++) {
      if (x < 0 || x >= o.w || horni[x] < 0) continue;
      xs.push(x + o.x); ys.push(horni[x]);
    }
    return prolozPrimku(xs, ys);
  };
  const L = hrana(ax, 0); const R = hrana(ax, o.w - 1);
  if (!L || !R) return null;
  /* Levá hrana stoupá ke špičce, pravá klesá */
  if (!(L.a < -0.12 && L.a > -3 && R.a > 0.12 && R.a < 3)) return null;
  const tol = Math.max(1.2, o.w * 0.008);
  if (L.rms > tol * 2 || R.rms > tol * 2) return null;
  const x0 = (R.b - L.b) / (L.a - R.a);
  const y0 = L.a * x0 + L.b;
  if (Math.abs(x0 - (o.x + ax)) > o.w * 0.05) return null;
  const c = Math.sqrt(Math.abs(L.a) * Math.abs(R.a));
  if (c < 0.25 || c > 1.4) return null;
  const jed = (x: number, y: number) => { const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d }; };
  /* Ve fotce jde levá hrana (−1, |aL|), pravá (1, aR); srovnáno: y / c */
  const smerL = jed(-1, Math.abs(L.a) / c);
  const smerR = jed(1, R.a / c);
  /*
   * Strana kapesníčku na fotce v bodech: z vodorovné šíře (uříznutý =
   * aspoň šíře fotky) a ze svislé výšky špička–spodní roh. U bílého na
   * bílém bývá vidět jen lem nahoře a spodek splyne — obě čísla jsou
   * spodní odhady, bere se větší.
   */
  const uriznuty = o.x <= 1 || o.x + o.w >= w - 1;
  const zeSire = (uriznuty ? Math.max(o.w, w) * 1.03 : o.w) / (Math.abs(smerL.x) + Math.abs(smerR.x));
  const zVysky = (o.y + o.h - y0) / (c * (smerL.y + smerR.y));
  const stranaPx = Math.max(zeSire, zVysky);
  /*
   * Na fotkách e-shopu je kapesníček složený na čtvrtinu (vrstvy na
   * bočních rozích) — strana na fotce je polovina skutečné. Ověřeno
   * na fotkách na modelu (KAPLSG): lem ~0,7 cm, stejně jako takhle.
   */
  const naCm = stranaPx / (stranaCm / SLOZENI);
  const jistota = Math.max(0, 1 - (L.rms + R.rms) / (4 * tol)) * (uriznuty ? 0.85 : 1);
  return { spicka: { x: x0, y: y0 }, smerL, smerR, c, naCm, jistota, cistsi: L.rms <= R.rms ? 'L' : 'R',
    zrcadlit: Math.max(L.rms, R.rms) > 1.6 * Math.min(L.rms, R.rms) + 0.3 };
}

function vzorkuj(f: Obraz, x: number, y: number, out: number[]): void {
  const x0 = Math.max(0, Math.min(f.sirka - 2, Math.floor(x))); const y0 = Math.max(0, Math.min(f.vyska - 2, Math.floor(y)));
  const tx = Math.max(0, Math.min(1, x - x0)); const ty = Math.max(0, Math.min(1, y - y0));
  const i00 = (y0 * f.sirka + x0) * 4; const i10 = i00 + 4; const i01 = i00 + f.sirka * 4; const i11 = i01 + 4;
  for (let c = 0; c < 3; c++) {
    out[c] = (f.body[i00 + c] * (1 - tx) + f.body[i10 + c] * tx) * (1 - ty) + (f.body[i01 + c] * (1 - tx) + f.body[i11 + c] * tx) * ty;
  }
}

/** Špička šablony: nejvyšší bod a krajní body vlevo a vpravo. */
export function spickaSablony(tvar: Obraz): { spicka: { x: number; y: number }; levy: { x: number; y: number }; pravy: { x: number; y: number } } | null {
  const { sirka: W, vyska: H, body } = tvar;
  let top = -1; let sx = 0; let sn = 0;
  for (let y = 0; y < H && top < 0; y++) {
    for (let x = 0; x < W; x++) if (body[(y * W + x) * 4 + 3] > 128) { top = y; sx += x; sn += 1; }
  }
  if (top < 0) return null;
  let levy = { x: W, y: 0 }; let pravy = { x: -1, y: 0 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (body[(y * W + x) * 4 + 3] <= 128) continue;
    if (x < levy.x) levy = { x, y };
    if (x > pravy.x) pravy = { x, y };
  }
  if (pravy.x < 0) return null;
  return { spicka: { x: sx / sn, y: top }, levy, pravy };
}

/**
 * Šablona kapesníčku vyplněná špičkou z fotky. `naCm` = bodů šablony na
 * centimetr, `stranaCm` = velikost kapesníčku (čtverec).
 */
export function kapesnicekZRohu(tvar: Obraz, fotky: Obraz[], naCm: number, stranaCm = 23, sLemem = false, prisne = false): { obraz: Obraz; jistota: number; foto: number; lemCm: number } | null {
  const t = spickaSablony(tvar);
  if (!t) return null;
  const kandidati: { k: Kosoctverec; f: Obraz; i: number; skore: number }[] = [];
  fotky.forEach((f0, i) => {
    if (f0.sirka < 120 || f0.vyska < 120) return;
    /* Hledá se na zmenšené fotce, vzorkuje z plné */
    const krok = Math.max(1, Math.round(Math.max(f0.sirka, f0.vyska) / 700));
    const male = krok > 1 ? px.zmensi(f0, krok) : f0;
    const k0 = najdiKosoctverec(male, stranaCm);
    if (!k0) return;
    const s = f0.sirka / male.sirka;
    const k: Kosoctverec = { ...k0, spicka: { x: (k0.spicka.x + 0.5) * s - 0.5, y: (k0.spicka.y + 0.5) * s - 0.5 }, naCm: k0.naCm * s };
    /* První fotka má přednost — bývá to hlavní fotka výrobku */
    kandidati.push({ k, f: f0, i, skore: k.jistota - i * 0.3 });
  });
  if (!kandidati.length) return null;
  kandidati.sort((a, b) => b.skore - a.skore);
  const jed = (a: { x: number; y: number }, b: { x: number; y: number }) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };
  const tL = jed(t.spicka, t.levy); const tR = jed(t.spicka, t.pravy);
  /* Šablona: bod q = T + (a·tL + b·tR)·naCm (a, b v cm podél hran) */
  const det = tL.x * tR.y - tL.y * tR.x;
  if (Math.abs(det) < 0.2) return null;
  /* Fotka: bod = špička + naCmF·(x, c·y) ze skutečného posunu a·sL + b·sR */
  const prevod = (kk: Kosoctverec) => (a: number, b: number) => {
    const rx = a * kk.smerL.x + b * kk.smerR.x; const ry = a * kk.smerL.y + b * kk.smerR.y;
    return { x: kk.spicka.x + rx * kk.naCm, y: kk.spicka.y + ry * kk.c * kk.naCm };
  };
  /*
   * Jednobarevná látka s lemem (bílý s barevným lemem — řada KAPL):
   * lem se změří na fotce kolmo k čistší hraně ve skutečných cm a nakreslí
   * se čistě, bez druhé vrstvy a zaoblené špičky z fotky. Vzorované
   * kapesníčky se berou z fotky bod po bodu.
   *
   * Patrik (20. 12.: KAPL33 „světlounce růžový" lem „nevýrazný
   * a roztřepený"): na hlavní fotce (matná, kapesníček víc přes okraj)
   * vyšlo měřítko asi poloviční a lem se nezměřil — špička se pak brala
   * z fotky bod po bodu i s druhou vrstvou. Lem se proto zkouší na všech
   * fotkách s kosočtvercem a bere se první, kde jde změřit.
   */
  let vybrany = kandidati[0];
  let lem: { lem: number[]; telo: number[]; cm: number } | null = null;
  if (sLemem) {
    for (const kand of kandidati) {
      const l = zmerLem(kand.f, kand.k, prevod(kand.k));
      if (l) { vybrany = kand; lem = l; break; }
    }
  }
  const { k, f, i: foto } = vybrany;
  const doFotky = prevod(k);
  /* O kousek dovnitř, ať se nebere vyhlazený kraj fotky (směs s pozadím) */
  const odsaz = Math.max(1.3 / k.naCm, 0.1);
  const { sirka: W, vyska: H, body } = tvar;
  let svetlo = 0; let n = 0;
  for (let j = 0; j < W * H; j++) if (body[j * 4 + 3] > 200) { svetlo += body[j * 4]; n += 1; }
  const prumer = n ? svetlo / n : 128;
  const out = novyObraz(W, H);
  const c = [0, 0, 0];
  /*
   * Přísně (kapesníček v sadě): na fotce sady je víc věcí a „špička" bývá
   * vršek motýlku nebo kravaty. Vzorkovaná plocha musí ležet celá na
   * výrobku — padne-li víc než pár procent na pozadí, fotka se nebere.
   */
  if (prisne) {
    if (k.jistota < 0.8) return null;
    const m = maskaVyrobku(f, 14);
    let mimo = 0; let vse = 0;
    for (let y = 0; y < tvar.vyska; y += 3) for (let x = 0; x < tvar.sirka; x += 3) {
      if (tvar.body[(y * tvar.sirka + x) * 4 + 3] < 128) continue;
      const qx = x + 0.5 - t.spicka.x; const qy = y + 0.5 - t.spicka.y;
      const a0 = Math.max(0, (qx * tR.y - qy * tR.x) / det / naCm) + odsaz;
      const b0 = Math.max(0, (tL.x * qy - tL.y * qx) / det / naCm) + odsaz;
      const p = doFotky(a0, b0);
      vse += 1;
      const ix = Math.round(p.x); const iy = Math.round(p.y);
      if (ix < 0 || iy < 0 || ix >= f.sirka || iy >= f.vyska || !m[iy * f.sirka + ix]) mimo += 1;
    }
    if (!vse || mimo / vse > 0.03) return null;
  }
  const sinT = Math.abs(det);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4;
      const al = body[j + 3];
      if (!al) continue;
      const qx = x + 0.5 - t.spicka.x; const qy = y + 0.5 - t.spicka.y;
      let a = Math.max(0, (qx * tR.y - qy * tR.x) / det / naCm) + odsaz;
      let b = Math.max(0, (tL.x * qy - tL.y * qx) / det / naCm) + odsaz;
      /*
       * Úplná špička: roh látky bývá na fotce zaoblený nebo z více vrstev
       * a průsečík hran leží kousek v pozadí (bílý bod na špičce). Prvních
       * pár milimetrů se bere z místa těsně pod ní.
       */
      if (a + b < SPICKA_CM) { const k2 = SPICKA_CM / Math.max(1e-6, a + b); a *= k2; b *= k2; }
      /*
       * Složený kapesníček má na jedné boční hraně víc vrstev (dvojitý lem,
       * proužek spodní vrstvy). Špička je souměrná, tak se ta půlka vezme
       * zrcadlově z čistší hrany.
       */
      if (lem) {
        /* Kolmá vzdálenost od hran šablony v cm (hrany šablony nejsou kolmé) */
        const qa = Math.max(0, (qx * tR.y - qy * tR.x) / det / naCm); const qb = Math.max(0, (tL.x * qy - tL.y * qx) / det / naCm);
        const d = Math.min(qa, qb) * sinT;
        const tt = Math.max(0, Math.min(1, (d - lem.cm) * naCm + 0.5));
        for (let ch = 0; ch < 3; ch++) c[ch] = lem.lem[ch] * (1 - tt) + lem.telo[ch] * tt;
      } else {
        if (k.zrcadlit && (k.cistsi === 'R' ? b < a : a < b)) { const z = a; a = b; b = z; }
        const p = doFotky(a, b);
        vzorkuj(f, p.x, p.y, c);
      }
      const sv = Math.max(0.55, Math.min(1.35, 1 + (body[j] / prumer - 1) * 0.9));
      for (let ch = 0; ch < 3; ch++) out.body[j + ch] = Math.max(0, Math.min(255, Math.round(c[ch] * sv)));
      out.body[j + 3] = al;
    }
  }
  return { obraz: out, jistota: k.jistota, foto, lemCm: lem?.cm ?? 0 };
}

/**
 * Lem jednobarevné látky: barva lemu, barva látky a šíře lemu v cm,
 * změřené kolmo k čistší hraně (ve skutečné rovině kapesníčku jsou hrany
 * kolmé, takže posun podél druhé hrany je kolmá vzdálenost). Null, když
 * látka není jednobarevná nebo lem není zřetelný.
 */
export function zmerLem(f: Obraz, k: Kosoctverec, doFotky: (a: number, b: number) => { x: number; y: number }, ladit = false): { lem: number[]; telo: number[]; cm: number } | null {
  const c = [0, 0, 0];
  /* Bod ve vzdálenosti `dovnitr` od čistší hrany, `podel` cm od špičky */
  const bod = (dovnitr: number, podel: number) => (k.cistsi === 'R' ? doFotky(dovnitr, podel) : doFotky(podel, dovnitr));
  const profily: number[][][] = [];
  const KROK = 0.02; const HLOUBKA = 2.2;
  for (let podel = 1.2; podel <= 4.2; podel += 0.25) {
    const radek: number[][] = [];
    for (let d = 0.04; d <= HLOUBKA; d += KROK) { const p = bod(d, podel); vzorkuj(f, p.x, p.y, c); radek.push([c[0], c[1], c[2]]); }
    profily.push(radek);
  }
  const median = (pole: number[][]) => [0, 1, 2].map(ch => pole.map(v => v[ch]).sort((x, y) => x - y)[pole.length >> 1]);
  const okraj = median(profily.flatMap(r => r.slice(1, 6)));
  const vnitr = profily.flatMap(r => r.slice(Math.round(1.3 / KROK)));
  const telo = median(vnitr);
  const roz = (x: number[], y: number[]) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
  /* Látka jednobarevná: vnitřek blízko mediánu skoro všude */
  /* Stín a záhyby mění jas, ne odstín — jinou látkou je jen jiný odstín nebo velký skok jasu */
  const jas = (v: number[]) => v[0] + v[1] + v[2] + 1;
  const odstin = (x: number[], y: number[]) => { const a = jas(x); const b = jas(y); return 100 * (Math.abs(x[0] / a - y[0] / b) + Math.abs(x[1] / a - y[1] / b) + Math.abs(x[2] / a - y[2] / b)); };
  const jine = (v: number[]) => odstin(v, telo) > 5 || jas(v) / jas(telo) < 0.62 || jas(v) / jas(telo) > 1.2;
  const mimo = vnitr.filter(jine).length / Math.max(1, vnitr.length);
  const kontrast = roz(okraj, telo);
  if (ladit) console.log('lem', { okraj, telo, mimo, kontrast });
  if (mimo > 0.08 || kontrast < 24) return null;
  /* Šíře: kde se profil přehoupne z lemu do látky (polovina rozdílu) */
  const sire: number[] = [];
  for (const r of profily) {
    let i = 0;
    while (i < r.length && roz(r[i], telo) > kontrast * 0.5) i++;
    if (i > 0 && i < r.length * 0.7) sire.push(0.04 + i * KROK);
  }
  if (ladit) console.log('sire', sire);
  if (sire.length < profily.length * 0.4) return null;
  sire.sort((x, y) => x - y);
  let cm = sire[Math.floor(sire.length / 4)];
  if (cm < 0.25) return null;
  /*
   * Přes 0,9 cm to na fotce bývá lem dvou vrstev složeného kapesníčku
   * vedle sebe (KAPL10, KAPLRF). Řada s lemem má lem stejný — na
   * ostatních fotkách 0,55–0,7 cm, na fotkách na modelu (KAPLSG) taky.
   */
  if (cm > 0.9) cm = LEM_OBVYKLY;
  return { lem: okraj, telo, cm };
}

/**
 * Kapesníček složený na kartičce (řada „do saka", KKDS): na fotce stojí
 * hotově složený (korunka, obláček) v bílé kartičce, která dělá kapsu.
 * Z fotky se vyřízne, co kouká nad kartičkou, a posadí se do kapsy —
 * tvar je skutečný, ne trojúhelník šablony. Null, když fotka kartičku
 * nemá.
 */
export function kapesnicekNaKarte(tvar: Obraz, fotky: Obraz[]): { obraz: Obraz } | null {
  const t = spickaSablony(tvar);
  if (!t) return null;
  const f0 = fotky[0];
  if (!f0 || f0.sirka < 120) return null;
  const krok = Math.max(1, Math.round(Math.max(f0.sirka, f0.vyska) / 600));
  const f = krok > 1 ? px.zmensi(f0, krok) : f0;
  /* Bílá kartička na bílém pozadí se od něj liší jen o pár odstínů */
  for (const tol of [10, 5, 3]) {
    const v = naKarte(t, f, maskaVyrobku(f, tol), tvar);
    if (v) return v;
  }
  return null;
}

function naKarte(t: NonNullable<ReturnType<typeof spickaSablony>>, f: Obraz, m: Uint8Array, tvar: Obraz): { obraz: Obraz } | null {
  const { sirka: w, vyska: h, body } = f;
  const o = px.okraje(m, w, h);
  if (o.w < w * 0.2 || o.h < h * 0.3 || o.y <= 1 || o.y + o.h >= h - 1) return null;
  /*
   * Kartička stojí celá ve fotce. Bílý kapesníček s lemem na bílém
   * pozadí (KAPL08, Patrik 20. 12.) dá při malé citlivosti jen horní
   * trojúhelník mezi lemem — boční rohy uříznuté okrajem fotky vypadaly
   * jako rovné boky kartičky a „nad kartičkou" zbyl jen proužek lemu.
   */
  if (o.x <= 1 || o.x + o.w >= w - 1) return null;
  /* Kartička: spodní řádky výrobku stejně široké, světlé a jednolité */
  const radek = (y: number) => {
    let x0 = -1; let x1 = -1; let r = 0; let g = 0; let b = 0; let n = 0;
    for (let x = o.x; x < o.x + o.w; x++) if (m[y * w + x]) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 < 0) return null;
    const od = Math.round(x0 + (x1 - x0) * 0.2); const doX = Math.round(x1 - (x1 - x0) * 0.2);
    for (let x = od; x <= doX; x++) { const i = (y * w + x) * 4; r += body[i]; g += body[i + 1]; b += body[i + 2]; n += 1; }
    return { x0, x1, barva: [r / n, g / n, b / n] };
  };
  const dno = radek(o.y + o.h - 3);
  if (!dno) return null;
  const sireKarty = dno.x1 - dno.x0;
  if ((dno.barva[0] + dno.barva[1] + dno.barva[2]) / 3 < 205 || sireKarty < o.w * 0.5) return null;
  /*
   * Horní hrana kartičky: nejnižší řádek, nad kterým už je souvisle
   * (aspoň 3 % výšky) něco jiného než kartička. Tečkované prošití
   * kartičky je jen pár řádků — přes ně se jde dál.
   */
  const jeKarta = (y: number) => {
    const r = radek(y);
    if (!r) return false;
    const roz = Math.abs(r.barva[0] - dno.barva[0]) + Math.abs(r.barva[1] - dno.barva[1]) + Math.abs(r.barva[2] - dno.barva[2]);
    return roz <= 24 && Math.abs((r.x1 - r.x0) - sireKarty) <= sireKarty * 0.06;
  };
  const souvisle = Math.max(3, Math.round(o.h * 0.03));
  let yc = -1;
  for (let y = o.y + o.h - 3; y > o.y + souvisle; y--) {
    let jine = true;
    for (let d = 0; d < souvisle && jine; d++) if (jeKarta(y - d)) jine = false;
    if (jine) { yc = y; break; }
  }
  /* Kartička aspoň 15 % výšky a nad ní ještě aspoň třetina */
  if (yc < 0 || (o.y + o.h - yc) < o.h * 0.15 || (yc - o.y) < o.h * 0.3) return null;
  /* Výřez nad kartičkou (o kousek níž, ať nevznikne mezera nad kapsou) */
  /* Těsně nad horní hranou kartičky (její okraj s tečkami prošití do kapsy nepatří) */
  const vys = yc - Math.round(o.h * 0.012) - o.y;
  if (vys < 10) return null;
  const kus = novyObraz(o.w, vys);
  for (let y = 0; y < vys; y++) for (let x = 0; x < o.w; x++) {
    const zi = ((o.y + y) * w + o.x + x) * 4; const ci = (y * o.w + x) * 4;
    kus.body[ci] = body[zi]; kus.body[ci + 1] = body[zi + 1]; kus.body[ci + 2] = body[zi + 2];
    kus.body[ci + 3] = m[(o.y + y) * w + o.x + x];
  }
  /* Bod z okraje pryč — světlý lem z pozadí by na tmavém saku svítil */
  const ma = new Uint8Array(o.w * vys);
  for (let i = 0; i < ma.length; i++) ma[i] = kus.body[i * 4 + 3];
  const mz = px.zuz(ma, o.w, vys, 1);
  for (let i = 0; i < ma.length; i++) kus.body[i * 4 + 3] = mz[i];
  const hladky = px.vyhladObrys(kus, 1.2);
  /* Šíře: o desetinu přes základnu šablony (kartička je kapsa) */
  const zakladna = t.pravy.x - t.levy.x;
  const s = (zakladna * 1.1) / sireKarty;
  const dw = Math.max(1, Math.round(o.w * s)); const dh = Math.max(1, Math.round(vys * s));
  let mensi = hladky;
  while (mensi.sirka > dw * 2 && mensi.vyska > dh * 2) mensi = px.zmensi(mensi, 2);
  mensi = px.prevzorkuj(mensi, dw, dh);
  const dnoT = Math.max(t.levy.y, t.pravy.y);
  const cx = (t.levy.x + t.pravy.x) / 2;
  const out = px.vlozObdelnik(novyObraz(tvar.sirka, tvar.vyska), mensi, { x: Math.round(cx - dw / 2), y: Math.round(dnoT - dh), w: dw, h: dh });
  zasunDoKapsy(out, t.levy, t.pravy);
  return { obraz: out };
}

/**
 * Kapesníček zasunutý do kapsy (Patrik, 20. 12.: kapesníčky na kartičce
 * „to nedává do kapsy"): spodek výřezu z fotky je rovný (horní hrana
 * kartičky), kapsa saka je ale šikmá. Co je pod linkou kapsy (spojnice
 * rohů šablony), je v kapse a nevidí se; okraj se vyhladí na jeden bod.
 */
export function zasunDoKapsy(o: Obraz, levy: { x: number; y: number }, pravy: { x: number; y: number }): void {
  const { sirka: w, vyska: h, body } = o;
  const sklon = pravy.x !== levy.x ? (pravy.y - levy.y) / (pravy.x - levy.x) : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4 + 3;
    if (!body[i]) continue;
    const d = y - (levy.y + (x - levy.x) * sklon);
    if (d >= 0.5) body[i] = 0;
    else if (d > -0.5) body[i] = Math.round(body[i] * (0.5 - d));
  }
}
